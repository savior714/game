/**
 * 입장 확인 — 학습 5문제 세션과 하루 놀이 시간 허용량을 지킨다.
 *
 * 공용 shared/ui/study-game-admission.js는 허브 경로와 document.currentScript를
 * 전제로 해서 단일 파일 번들에 그대로 넣을 수 없다. 세션 형식과 화면 문구는 그
 * 모듈과 같게 유지하고, 허용량 계산은 shared/domain/play-allowance.js를 직접 쓴다.
 */
import {
  MS_PER_MINUTE,
  addUsageMs,
  getLimitMinutes,
  loadUsage,
  remainingMs,
} from '../state/playAllowance';

const KEY = 'aiden_study_game_admission_v1';
const REQUIRED = 5;
const DURATION = 5 * 60 * 1000;
const GAME_ID = 'astro-voxel-math';
const GAME_LABEL = '🚀 소행성 수학 탐사';

interface AdmissionSession {
  version: 1;
  phase: 'learning' | 'playing';
  game: string;
  subject: string;
  correct: number;
  startedAt?: number;
  deadline?: number;
}

const SUBJECTS: ReadonlyArray<readonly [string, string]> = [
  ['math', '🔢 수학'],
  ['english', '🔤 영어'],
  ['korean', '📚 국어'],
  ['science', '🔬 과학'],
];

/** 산출물(games/astro-voxel-math/)과 개발 서버(source/) 모두에서 맞는 홈 주소. */
const homeUrl = (): string => {
  const link = document.querySelector<HTMLAnchorElement>('a.home-link');
  return link ? link.href : new URL('../../index.html', window.location.href).href;
};

const learningUrl = (subject: string): string =>
  new URL(`learning/${subject}/index.html`, homeUrl()).href;

function read(): AdmissionSession | null {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Partial<AdmissionSession> | null;
    if (!s || s.version !== 1 || typeof s.game !== 'string' || !s.game) return null;
    if (!SUBJECTS.some(([id]) => id === s.subject)) return null;
    if (
      typeof s.correct !== 'number' ||
      !Number.isInteger(s.correct) ||
      s.correct < 0 ||
      s.correct > REQUIRED
    ) {
      return null;
    }
    if (s.phase === 'learning') return s as AdmissionSession;
    if (
      s.phase === 'playing' &&
      s.correct === REQUIRED &&
      typeof s.startedAt === 'number' &&
      typeof s.deadline === 'number' &&
      s.deadline - s.startedAt === DURATION &&
      s.startedAt <= Date.now()
    ) {
      return s as AdmissionSession;
    }
  } catch {
    /* 읽을 수 없으면 잠근다. */
  }
  return null;
}

function save(session: AdmissionSession): boolean {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(session));
    return true;
  } catch {
    window.alert('학습 기록을 저장할 수 없어요. 브라우저 저장 공간을 확인해 주세요.');
    return false;
  }
}

function clear(): void {
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    /* 잠금 유지 */
  }
}

function remainingPlayMs(): number {
  return remainingMs(loadUsage(), getLimitMinutes());
}

function remainingPlayText(): string {
  const remaining = remainingPlayMs();
  if (!Number.isFinite(remaining)) return '';
  return `오늘 놀이 시간 ${Math.max(0, Math.ceil(remaining / MS_PER_MINUTE))}분 남음`;
}

let playTickAt = 0;
let playPendingMs = 0;
let playFlushAt = 0;

function flushPlayUsage(now?: number): void {
  if (playPendingMs <= 0) return;
  const at = typeof now === 'number' ? now : Date.now();
  addUsageMs(playPendingMs, at);
  playPendingMs = 0;
  playFlushAt = at;
}

/** 노는 동안 실제 시간을 모아 두었다가 가끔 저장한다. */
function trackPlayUsage(): void {
  const now = Date.now();
  if (!playTickAt) {
    playTickAt = now;
    return;
  }
  const delta = now - playTickAt;
  playTickAt = now;
  // 배경 탭에서 돌아온 큰 공백은 노는 시간으로 세지 않는다.
  if (delta > 0 && delta <= 5000) playPendingMs += delta;
  if (playPendingMs > 0 && now - playFlushAt >= 2000) flushPlayUsage(now);
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text?: string,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  return el;
}

function button(text: string, action: () => void): HTMLButtonElement {
  const el = element('button', text);
  el.type = 'button';
  el.addEventListener('click', action);
  return el;
}

let dialog: HTMLDialogElement | null = null;
let clock: HTMLElement | null = null;

function home(): void {
  flushPlayUsage();
  clear();
  document.documentElement.dataset.studyGameLocked = 'true';
  window.location.replace(homeUrl());
}

function ensureDialog(): HTMLDialogElement {
  if (dialog) return dialog;
  dialog = document.createElement('dialog');
  dialog.className = 'study-game-choice';
  dialog.setAttribute('aria-labelledby', 'study-game-title');
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    home();
  });
  document.body.append(dialog);
  return dialog;
}

function renderDialog(nodes: Node[]): void {
  const el = ensureDialog();
  el.replaceChildren(...nodes);
  if (!el.open) el.showModal();
}

function requestAdmission(): void {
  const title = element('h2');
  title.id = 'study-game-title';
  if (remainingPlayMs() <= 0) {
    title.textContent = '오늘은 다 놀았어요!';
    renderDialog([
      title,
      element('p', '오늘은 놀이 시간을 다 썼어요.'),
      element('p', '내일 또 만나요! 공부를 더 하고 싶다면 홈에서 이어서 할 수 있어요.'),
      button('홈으로 돌아가기', home),
    ]);
    return;
  }
  title.textContent = '어떤 과목을 풀고 싶어?';
  const choices = element('div');
  choices.className = 'study-game-subjects';
  for (const [id, name] of SUBJECTS) {
    choices.append(
      button(name, () => {
        const session: AdmissionSession = {
          version: 1,
          phase: 'learning',
          game: GAME_ID,
          subject: id,
          correct: 0,
        };
        if (!save(session)) return;
        window.location.assign(learningUrl(id));
      }),
    );
  }
  const remainingText = remainingPlayText();
  renderDialog([
    title,
    element('p', `${GAME_LABEL} 입장 전에 정답 ${REQUIRED}개에 도전해요!`),
    element(
      'p',
      `보석 1개를 얻을 만큼 공부하면 5분 동안 놀 수 있어요. 보석은 쓰지 않아요.${
        remainingText ? ` (${remainingText})` : ''
      }`,
    ),
    choices,
    button('홈으로 돌아가기', home),
  ]);
}

function checkAdmission(): boolean {
  const s = read();
  if (
    !s ||
    s.phase !== 'playing' ||
    s.game !== GAME_ID ||
    s.deadline === undefined ||
    s.deadline <= Date.now()
  ) {
    if (s && s.phase === 'playing') {
      home();
      return false;
    }
    document.documentElement.dataset.studyGameLocked = 'true';
    if (!dialog || !dialog.open) requestAdmission();
    return false;
  }
  delete document.documentElement.dataset.studyGameLocked;
  if (dialog?.open) dialog.close();
  trackPlayUsage();
  if (remainingPlayMs() <= 0) {
    flushPlayUsage();
    home();
    return false;
  }
  if (!clock) {
    clock = element('aside');
    clock.className = 'study-game-clock';
    document.body.append(clock);
  }
  const seconds = Math.ceil((s.deadline - Date.now()) / 1000);
  const mm = Math.floor(seconds / 60);
  const ss = String(seconds % 60).padStart(2, '0');
  const remainingText = remainingPlayText();
  clock.textContent = `⏱ ${mm}:${ss} 남음 · 5분 뒤 홈으로 돌아가요${
    remainingText ? ` · ${remainingText}` : ''
  }`;
  return true;
}

export function installPlayAdmission(): void {
  document.documentElement.dataset.studyGameLocked = 'true';
  checkAdmission();
  window.setInterval(checkAdmission, 250);
  window.addEventListener('pageshow', () => {
    checkAdmission();
  });
  window.addEventListener('pagehide', () => {
    flushPlayUsage();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flushPlayUsage();
    } else {
      checkAdmission();
    }
  });
}
