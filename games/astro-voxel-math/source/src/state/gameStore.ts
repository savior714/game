import { generatePlanetProblems } from '../math/problemGenerator';
import type { MathProblem, MulRange } from '../math/types';
import { PLANETS } from './planets';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type Phase = 'playing' | 'finale' | 'cleared';

export interface SaveData {
  v: 1;
  /** 플레이 가능한 행성 수 (1~PLANETS.length). */
  unlocked: number;
  /** 클리어한 행성 id 목록. */
  cleared: string[];
  sound: boolean;
  mulRange: MulRange;
}

export interface GameState {
  planetIndex: number;
  problems: MathProblem[];
  /** 맞힌 문제 수이자 현재 문제 인덱스 (0-based). */
  correctCount: number;
  attemptsOnCurrent: number;
  /** 행성 안에서 조절되는 난이도 단계 (1~5, 기본 3). */
  difficultyStep: number;
  correctStreak: number;
  wrongStreak: number;
  input: string;
  phase: Phase;
  /** 마지막 제출 결과. UI가 애니메이션을 1회 트리거하는 데 사용. */
  lastResult: 'correct' | 'wrong' | null;
  resultNonce: number;
  shakeNonce: number;
  hintNonce: number;
  feedback: string;
  save: SaveData;
  museumOpen: boolean;
  museumPlanet: number;
}

const SAVE_KEY = 'astrovoxel.save.v1';
const DEFAULT_SAVE: SaveData = { v: 1, unlocked: 1, cleared: [], sound: true, mulRange: '2-5' };
const MAX_INPUT_LENGTH = 3;

// 행성 안 자기 조절 난이도: 3단계가 행성의 기본 난이도다.
const DIFFICULTY_SCALES = [0.4, 0.7, 1, 1.25, 1.5] as const;
const DEFAULT_DIFFICULTY_STEP = 3;
const MIN_DIFFICULTY_STEP = 1;
const MAX_DIFFICULTY_STEP = 5;
const STEP_UP_STREAK = 3;
const STEP_DOWN_STREAK = 2;

function memoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => (map.has(key) ? map.get(key)! : null),
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  };
}

function defaultStorage(): StorageLike {
  try {
    if (typeof localStorage !== 'undefined') {
      const probe = '__astrovoxel_probe__';
      localStorage.setItem(probe, '1');
      localStorage.removeItem(probe);
      return localStorage;
    }
  } catch {
    // private mode 등 — 메모리 저장으로 대체
  }
  return memoryStorage();
}

function sanitizeSave(raw: unknown): SaveData {
  const fallback: SaveData = { ...DEFAULT_SAVE, cleared: [] };
  if (typeof raw !== 'object' || raw === null) return fallback;
  const data = raw as Partial<SaveData>;
  const unlocked =
    typeof data.unlocked === 'number' && Number.isFinite(data.unlocked)
      ? Math.max(1, Math.min(PLANETS.length, Math.floor(data.unlocked)))
      : 1;
  const cleared = Array.isArray(data.cleared)
    ? data.cleared.filter(
        (id): id is string => typeof id === 'string' && PLANETS.some((p) => p.id === id),
      )
    : [];
  const sound = typeof data.sound === 'boolean' ? data.sound : true;
  const mulRange: MulRange = data.mulRange === '2-9' ? '2-9' : '2-5';
  return { v: 1, unlocked, cleared, sound, mulRange };
}

export class GameStore {
  private listeners = new Set<(state: GameState) => void>();
  private readonly storage: StorageLike;
  /** 한 번의 실행 동안 문제 시드를 고정해, 난이도가 바뀌어도 같은 규칙으로 다시 만든다. */
  private readonly planetSeed =
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  /** 지금 problems 목록을 만든 난이도 단계. */
  private problemsStep = DEFAULT_DIFFICULTY_STEP;
  private state: GameState;

  constructor(storage?: StorageLike) {
    this.storage = storage ?? defaultStorage();
    const save = this.readSave();
    const planetIndex = Math.min(save.unlocked - 1, PLANETS.length - 1);
    this.state = {
      planetIndex,
      problems: this.regenerateProblems(planetIndex, save.mulRange, DEFAULT_DIFFICULTY_STEP),
      correctCount: 0,
      attemptsOnCurrent: 0,
      difficultyStep: DEFAULT_DIFFICULTY_STEP,
      correctStreak: 0,
      wrongStreak: 0,
      input: '',
      phase: 'playing',
      lastResult: null,
      resultNonce: 0,
      shakeNonce: 0,
      hintNonce: 0,
      feedback: '',
      save,
      museumOpen: false,
      museumPlanet: planetIndex,
    };
  }

  // ---------- 구독 ----------

  subscribe(listener: (state: GameState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  getState(): Readonly<GameState> {
    return this.state;
  }

  private emit(): void {
    const snapshot = {
      ...this.state,
      save: { ...this.state.save, cleared: [...this.state.save.cleared] },
    };
    for (const listener of this.listeners) listener(snapshot);
  }

  private setState(patch: Partial<GameState>): void {
    this.state = { ...this.state, ...patch };
    this.emit();
  }

  // ---------- 저장 ----------

  private readSave(): SaveData {
    try {
      const raw = this.storage.getItem(SAVE_KEY);
      if (!raw) return { ...DEFAULT_SAVE, cleared: [] };
      return sanitizeSave(JSON.parse(raw));
    } catch {
      return { ...DEFAULT_SAVE, cleared: [] };
    }
  }

  private writeSave(): void {
    try {
      this.storage.setItem(SAVE_KEY, JSON.stringify(this.state.save));
    } catch {
      // 저장 실패해도 플레이는 계속 진행
    }
  }

  private makeProblems(planetIndex: number, mulRange: MulRange, step: number): MathProblem[] {
    const index = Math.max(
      0,
      Math.min(DIFFICULTY_SCALES.length - 1, (Number(step) || DEFAULT_DIFFICULTY_STEP) - 1),
    );
    return generatePlanetProblems({
      planetIndex,
      mulRange,
      difficultyScale: DIFFICULTY_SCALES[index],
      seed: `${this.planetSeed}-${index}`,
    });
  }

  /** 문제 목록을 다시 만들고, 그 목록이 어느 단계로 만들어졌는지 기억한다. */
  private regenerateProblems(planetIndex: number, mulRange: MulRange, step: number): MathProblem[] {
    this.problemsStep = step;
    return this.makeProblems(planetIndex, mulRange, step);
  }

  // ---------- 진행 ----------

  selectPlanet(index: number): void {
    const clamped = Math.max(0, Math.min(PLANETS.length - 1, Math.floor(index)));
    if (clamped >= this.state.save.unlocked) return;
    this.setState({
      planetIndex: clamped,
      problems: this.regenerateProblems(clamped, this.state.save.mulRange, DEFAULT_DIFFICULTY_STEP),
      correctCount: 0,
      attemptsOnCurrent: 0,
      difficultyStep: DEFAULT_DIFFICULTY_STEP,
      correctStreak: 0,
      wrongStreak: 0,
      input: '',
      phase: 'playing',
      lastResult: null,
      feedback: '',
      museumOpen: false,
      museumPlanet: clamped,
    });
  }

  currentProblem(): MathProblem {
    const clamped = Math.min(this.state.correctCount, this.state.problems.length - 1);
    return this.state.problems[clamped]!;
  }

  pressDigit(digit: string): void {
    if (this.state.phase !== 'playing') return;
    if (!/^[0-9]$/.test(digit)) return;
    if (this.state.input.length >= MAX_INPUT_LENGTH) return;
    this.setState({ input: this.state.input + digit });
  }

  backspace(): void {
    if (this.state.phase !== 'playing') return;
    this.setState({ input: this.state.input.slice(0, -1) });
  }

  clearInput(): void {
    this.setState({ input: '' });
  }

  submit(): 'correct' | 'wrong' | 'ignored' {
    if (this.state.phase !== 'playing') return 'ignored';
    if (this.state.input.length === 0) return 'ignored';
    const problem = this.currentProblem();
    const value = Number.parseInt(this.state.input, 10);
    if (value === problem.answer) {
      const correctCount = this.state.correctCount + 1;
      const done = correctCount >= this.state.problems.length;
      const correctStreak = this.state.correctStreak + 1;
      const raised =
        correctStreak >= STEP_UP_STREAK && this.state.difficultyStep < MAX_DIFFICULTY_STEP;
      const difficultyStep = raised ? this.state.difficultyStep + 1 : this.state.difficultyStep;
      // 난이도가 바뀌었으면 다음 문제부터 새 범위로 만든다.
      const problems =
        !done && difficultyStep !== this.problemsStep
          ? this.regenerateProblems(
              this.state.planetIndex,
              this.state.save.mulRange,
              difficultyStep,
            )
          : this.state.problems;
      this.setState({
        correctCount,
        attemptsOnCurrent: 0,
        input: '',
        phase: done ? 'finale' : 'playing',
        lastResult: 'correct',
        resultNonce: this.state.resultNonce + 1,
        feedback: done ? '모든 문제를 풀었어요!' : pickPraise(),
        difficultyStep,
        correctStreak: raised ? 0 : correctStreak,
        wrongStreak: 0,
        problems,
      });
      return 'correct';
    }
    const attempts = this.state.attemptsOnCurrent + 1;
    const autoHint = attempts === 2;
    const wrongStreak = this.state.wrongStreak + 1;
    const lowered =
      wrongStreak >= STEP_DOWN_STREAK && this.state.difficultyStep > MIN_DIFFICULTY_STEP;
    // 지금 문제는 그대로 두고 다시 풀게 한다. 낮아진 난이도는 다음 문제부터 적용된다.
    const difficultyStep = lowered ? this.state.difficultyStep - 1 : this.state.difficultyStep;
    this.setState({
      attemptsOnCurrent: attempts,
      input: '',
      lastResult: 'wrong',
      resultNonce: this.state.resultNonce + 1,
      shakeNonce: this.state.shakeNonce + 1,
      hintNonce: autoHint ? this.state.hintNonce + 1 : this.state.hintNonce,
      feedback: autoHint ? '힌트를 봤어요! 다시 도전!' : '괜찮아요, 다시 해 봐요!',
      difficultyStep,
      wrongStreak: lowered ? 0 : wrongStreak,
      correctStreak: 0,
    });
    return 'wrong';
  }

  requestHint(): void {
    if (this.state.phase !== 'playing') return;
    this.setState({
      hintNonce: this.state.hintNonce + 1,
      feedback: '힌트를 봤어요!',
    });
  }

  /** 로켓 발사 연출이 끝나면 UI가 호출한다. 클리어 처리와 저장을 한다. */
  notifyLaunchComplete(): void {
    if (this.state.phase !== 'finale') return;
    const planet = PLANETS[this.state.planetIndex]!;
    const cleared = Array.from(new Set([...this.state.save.cleared, planet.id]));
    const unlocked = Math.min(
      PLANETS.length,
      Math.max(this.state.save.unlocked, this.state.planetIndex + 2),
    );
    const save: SaveData = { ...this.state.save, cleared, unlocked };
    this.state = { ...this.state, save, phase: 'cleared' };
    this.writeSave();
    this.emit();
  }

  /** 클리어 후 다음 행성으로. 마지막 행성이면 false. */
  advanceToNextPlanet(): boolean {
    const next = this.state.planetIndex + 1;
    if (next >= PLANETS.length || next >= this.state.save.unlocked) return false;
    this.selectPlanet(next);
    return true;
  }

  replayPlanet(): void {
    this.selectPlanet(this.state.planetIndex);
  }

  openMuseum(planetIndex?: number): void {
    const target = planetIndex ?? this.defaultMuseumPlanet();
    this.setState({
      museumOpen: true,
      museumPlanet: Math.max(0, Math.min(PLANETS.length - 1, target)),
    });
  }

  /** 도감 기본 대상: 현재 행성이 클리어 상태면 그 행성, 아니면 가장 최근에 클리어한 행성. */
  private defaultMuseumPlanet(): number {
    if (this.state.save.cleared.includes(PLANETS[this.state.planetIndex]!.id)) {
      return this.state.planetIndex;
    }
    for (let i = PLANETS.length - 1; i >= 0; i -= 1) {
      if (this.state.save.cleared.includes(PLANETS[i]!.id)) return i;
    }
    return this.state.planetIndex;
  }

  closeMuseum(): void {
    this.setState({ museumOpen: false });
  }

  viewMuseumPlanet(index: number): void {
    const clamped = Math.max(0, Math.min(PLANETS.length - 1, Math.floor(index)));
    this.setState({ museumPlanet: clamped });
  }

  toggleSound(): void {
    this.setSound(!this.state.save.sound);
  }

  setSound(on: boolean): void {
    if (this.state.save.sound === on) return;
    const save = { ...this.state.save, sound: on };
    this.state = { ...this.state, save };
    this.writeSave();
    this.emit();
  }

  setMulRange(mulRange: MulRange): void {
    if (this.state.save.mulRange === mulRange) return;
    const save = { ...this.state.save, mulRange };
    // 곱셈 범위 변경 시 현재 탐사를 새 범위로 다시 시작한다.
    this.state = {
      ...this.state,
      save,
      problems: this.regenerateProblems(
        this.state.planetIndex,
        mulRange,
        this.state.difficultyStep,
      ),
      correctCount: 0,
      attemptsOnCurrent: 0,
      input: '',
      phase: 'playing',
      lastResult: null,
      feedback: '곱셈 범위가 바뀌어 새 문제로 시작해요!',
    };
    this.writeSave();
    this.emit();
  }

  resetProgress(): void {
    const save: SaveData = {
      ...DEFAULT_SAVE,
      cleared: [],
      sound: this.state.save.sound,
      mulRange: this.state.save.mulRange,
    };
    try {
      this.storage.removeItem(SAVE_KEY);
    } catch {
      // 저장 실패는 무시하고 메모리 상태만 초기화
    }
    this.state = {
      planetIndex: 0,
      problems: this.regenerateProblems(0, save.mulRange, DEFAULT_DIFFICULTY_STEP),
      correctCount: 0,
      attemptsOnCurrent: 0,
      difficultyStep: DEFAULT_DIFFICULTY_STEP,
      correctStreak: 0,
      wrongStreak: 0,
      input: '',
      phase: 'playing',
      lastResult: null,
      resultNonce: 0,
      shakeNonce: 0,
      hintNonce: 0,
      feedback: '진행도가 초기화되었어요.',
      save,
      museumOpen: false,
      museumPlanet: 0,
    };
    this.writeSave();
    this.emit();
  }
}

const PRAISES = ['멋져요!', '최고예요!', '반짝반짝!', '정말 잘했어요!', '우주로 가는 중!'];

function pickPraise(): string {
  const index = Math.floor(Math.random() * PRAISES.length);
  return PRAISES[index]!;
}
