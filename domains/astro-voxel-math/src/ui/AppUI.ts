/**
 * AppUI — DOM 레이어. 상태 스토어 스냅샷을 받아 화면을 갱신하고,
 * 터치/키 의도만 핸들러로넘긴다. (Three.js·게임 규칙 의존 없음)
 */
import type { MulRange } from '../math/types';
import type { GameState } from '../state/gameStore';
import { PLANETS } from '../state/planets';
import { type LabelAnchor, layoutLabels } from './labelLayout';

export interface SceneLabel {
  name: string;
  x: number;
  y: number;
  z: number;
  step: number;
}

/** world 좌표 → 캔버스 픽셀 좌표(+깊이 0~1). 화면 밖이면 null. */
export type LabelProjector = (
  x: number,
  y: number,
  z: number,
) => { x: number; y: number; z: number } | null;

export interface AppUIHandlers {
  onDigit(digit: string): void;
  onBackspace(): void;
  onSubmit(): void;
  onHint(): void;
  onAnyPress(): void;
  onSelectPlanet(index: number): void;
  onOpenMuseum(): void;
  onMuseumPlanet(index: number): void;
  onMuseumClose(): void;
  onReplayLaunch(): void;
  onNextPlanet(): void;
  onReplayPlanet(): void;
  onSetSound(on: boolean): void;
  onSetMulRange(range: MulRange): void;
  onResetProgress(): void;
}

const KEY_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
];

export class AppUI {
  readonly canvasWrap: HTMLElement;

  private readonly root: HTMLElement;
  private readonly handlers: AppUIHandlers;

  private readonly planetNameEl: HTMLElement;
  private readonly planetSubtitleEl: HTMLElement;
  private readonly chipsEl: HTMLElement;
  private readonly equationEl: HTMLElement;
  private answerEl: HTMLElement;
  private readonly gaugeEl: HTMLElement;
  private readonly feedbackEl: HTMLElement;
  private readonly stepEl: HTMLElement;
  private readonly badgeEl: HTMLElement;
  private readonly labelsEl: HTMLElement;
  private readonly labelEls = new Map<number, HTMLElement>();
  private readonly hintBtn: HTMLButtonElement;
  private readonly numpadEl: HTMLElement;
  private readonly museumBtn: HTMLButtonElement;
  private readonly countdownEl: HTMLElement;
  private readonly countdownNumEl: HTMLElement;
  private readonly clearEl: HTMLElement;
  private readonly clearTitleEl: HTMLElement;
  private readonly clearSubEl: HTMLElement;
  private readonly nextBtn: HTMLButtonElement;
  private readonly museumEl: HTMLElement;
  private readonly museumListEl: HTMLElement;
  private readonly settingsEl: HTMLElement;
  private readonly settingsSoundOn: HTMLButtonElement;
  private readonly settingsSoundOff: HTMLButtonElement;
  private readonly clearMuseumBtn: HTMLButtonElement;
  private readonly settingsMul25: HTMLButtonElement;
  private readonly settingsMul29: HTMLButtonElement;
  private readonly resetBtn: HTMLButtonElement;
  private readonly settingsCloseBtn: HTMLButtonElement;
  private readonly settingsBtn: HTMLButtonElement;
  private readonly replayBtn: HTMLButtonElement;
  private readonly museumCloseBtn: HTMLButtonElement;
  private readonly replayPlanetBtn: HTMLButtonElement;

  private lastEquationKey = '';
  private badgeTimer = 0;
  private resetArmed = false;
  private pressTimer = 0;
  private pressFired = false;
  private lastSave: { sound: boolean; mulRange: MulRange } = { sound: true, mulRange: '2-5' };

  constructor(root: HTMLElement, handlers: AppUIHandlers) {
    this.root = root;
    this.handlers = handlers;
    root.innerHTML = TEMPLATE;

    const q = <T extends HTMLElement>(selector: string): T => {
      const el = root.querySelector<T>(selector);
      if (!el) throw new Error(`AstroVoxel UI 요소를 찾을 수 없습니다: ${selector}`);
      return el;
    };

    this.canvasWrap = q('.canvas-wrap');
    this.planetNameEl = q('.planet-name b');
    this.planetSubtitleEl = q('.planet-name span');
    this.chipsEl = q('.planet-chips');
    this.equationEl = q('.equation');
    this.answerEl = q('.answer-slot');
    this.gaugeEl = q('.gauge');
    this.feedbackEl = q('.feedback');
    this.stepEl = q('.step-label');
    this.badgeEl = q('.badge');
    this.labelsEl = q('.module-labels');
    this.hintBtn = q<HTMLButtonElement>('.hint-btn');
    this.numpadEl = q('.numpad');
    this.museumBtn = q<HTMLButtonElement>('.museum-btn');
    this.countdownEl = q('.overlay-countdown');
    this.countdownNumEl = q('.countdown-number');
    this.clearEl = q('.overlay-clear');
    this.clearTitleEl = q('.overlay-clear h2');
    this.clearSubEl = q('.overlay-clear p');
    this.nextBtn = q<HTMLButtonElement>('.clear-next');
    this.museumEl = q('.overlay-museum');
    this.museumListEl = q('.museum-list');
    this.settingsEl = q('.overlay-settings');
    this.settingsSoundOn = q<HTMLButtonElement>('.settings-sound-on');
    this.settingsSoundOff = q<HTMLButtonElement>('.settings-sound-off');
    this.settingsMul25 = q<HTMLButtonElement>('.settings-mul-25');
    this.settingsMul29 = q<HTMLButtonElement>('.settings-mul-29');
    this.clearMuseumBtn = q<HTMLButtonElement>('.clear-museum');
    this.resetBtn = q<HTMLButtonElement>('.settings-reset');
    this.settingsCloseBtn = q<HTMLButtonElement>('.settings-close');
    this.settingsBtn = q<HTMLButtonElement>('.settings-btn');
    this.replayBtn = q<HTMLButtonElement>('.museum-replay');
    this.museumCloseBtn = q<HTMLButtonElement>('.museum-close');
    this.replayPlanetBtn = q<HTMLButtonElement>('.clear-replay');

    this.buildGauge();
    this.buildNumpad();
    this.buildChips();
    this.bind();
  }

  // ---------- 정적 DOM 조립 ----------

  private buildGauge(): void {
    const cells: string[] = [];
    for (let i = 0; i < 10; i += 1) cells.push('<div class="gauge-cell"></div>');
    this.gaugeEl.innerHTML = cells.join('');
  }

  private buildNumpad(): void {
    const keys: string[] = [];
    for (const row of KEY_ROWS) {
      for (const key of row) {
        keys.push(`<button class="key" data-digit="${key}" aria-label="${key}">${key}</button>`);
      }
    }
    keys.push(
      '<button class="key key-back" data-action="backspace" aria-label="지우기">⌫</button>',
      '<button class="key" data-digit="0" aria-label="0">0</button>',
      '<button class="key key-submit" data-action="submit" aria-label="정답 확인">🚀</button>',
    );
    this.numpadEl.innerHTML = keys.join('');
  }

  private buildChips(): void {
    const chips: string[] = [];
    for (let i = 0; i < PLANETS.length; i += 1) {
      chips.push(
        `<button class="chip" data-planet="${i}" aria-label="${PLANETS[i]!.name}">${i + 1}</button>`,
      );
    }
    this.chipsEl.innerHTML = chips.join('');
  }

  // ---------- 이벤트 ----------

  private bind(): void {
    const press = (el: HTMLElement, activate: () => void): void => {
      const down = (event: PointerEvent): void => {
        event.preventDefault();
        el.dataset.pressing = '1';
        this.handlers.onAnyPress();
        activate();
      };
      const up = (): void => {
        delete el.dataset.pressing;
      };
      el.addEventListener('pointerdown', down);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      el.addEventListener('pointerleave', up);
      el.addEventListener('contextmenu', (event) => event.preventDefault());
    };

    this.numpadEl.querySelectorAll<HTMLButtonElement>('.key').forEach((button) => {
      const digit = button.dataset.digit;
      const action = button.dataset.action;
      press(button, () => {
        if (digit) this.handlers.onDigit(digit);
        else if (action === 'backspace') this.handlers.onBackspace();
        else if (action === 'submit') this.handlers.onSubmit();
      });
    });

    press(this.hintBtn, () => this.handlers.onHint());
    press(this.museumBtn, () => this.handlers.onOpenMuseum());
    press(this.nextBtn, () => this.handlers.onNextPlanet());
    press(this.replayPlanetBtn, () => this.handlers.onReplayPlanet());
    press(this.replayBtn, () => this.handlers.onReplayLaunch());
    press(this.museumCloseBtn, () => this.handlers.onMuseumClose());

    this.chipsEl.querySelectorAll<HTMLButtonElement>('.chip').forEach((chip) => {
      press(chip, () => {
        const index = Number(chip.dataset.planet);
        if (Number.isInteger(index)) this.handlers.onSelectPlanet(index);
      });
    });

    // 부모 설정: ⚙️ 2초 길게 누르기
    const stopPress = (): void => {
      window.clearTimeout(this.pressTimer);
      delete this.settingsBtn.dataset.pressing;
      if (!this.pressFired) return;
      this.pressFired = false;
    };
    this.settingsBtn.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      this.settingsBtn.dataset.pressing = '1';
      this.pressFired = false;
      this.pressTimer = window.setTimeout(() => {
        this.pressFired = true;
        this.openSettings();
      }, 2000);
    });
    this.settingsBtn.addEventListener('pointerup', stopPress);
    this.settingsBtn.addEventListener('pointercancel', stopPress);
    this.settingsBtn.addEventListener('pointerleave', stopPress);
    this.settingsBtn.addEventListener('contextmenu', (event) => event.preventDefault());

    press(this.settingsSoundOn, () => this.handlers.onSetSound(true));
    press(this.settingsSoundOff, () => this.handlers.onSetSound(false));
    press(this.clearMuseumBtn, () => this.handlers.onOpenMuseum());
    press(this.settingsMul25, () => this.handlers.onSetMulRange('2-5'));
    press(this.settingsMul29, () => this.handlers.onSetMulRange('2-9'));
    press(this.resetBtn, () => {
      if (!this.resetArmed) {
        this.resetArmed = true;
        this.resetBtn.textContent = '정말 초기화할까요? 한 번 더 누르세요';
        return;
      }
      this.resetArmed = false;
      this.resetBtn.textContent = '전체 진행도 초기화';
      this.handlers.onResetProgress();
    });
    press(this.settingsCloseBtn, () => this.closeSettings());
  }

  // ---------- 상태 렌더 ----------

  render(state: GameState): void {
    this.lastSave = { sound: state.save.sound, mulRange: state.save.mulRange };
    const planet = PLANETS[state.planetIndex]!;
    this.root.style.setProperty('--sky-top', planet.skyTop);
    this.root.style.setProperty('--sky-bottom', planet.skyBottom);

    this.planetNameEl.textContent = `${planet.index + 1}. ${planet.name}`;
    this.planetSubtitleEl.textContent = planet.subtitle;

    const playing = state.phase === 'playing';
    const problem = state.problems[Math.min(state.correctCount, state.problems.length - 1)];

    // 문제 카드
    const equationKey = problem ? `${problem.kind}:${problem.a}:${problem.b}` : 'none';
    if (equationKey !== this.lastEquationKey && problem) {
      this.lastEquationKey = equationKey;
      const op = problem.kind === 'mul' ? '×' : problem.kind === 'add' ? '+' : '−';
      this.equationEl.innerHTML = `<span>${problem.a}</span><span class="op">${op}</span><span>${problem.b}</span><span>=</span><span class="answer-slot"></span>`;
      this.answerEl = this.equationEl.querySelector<HTMLElement>('.answer-slot')!;
    }
    const answer = state.input.length > 0 ? state.input : '?';
    this.answerEl.textContent = answer;
    this.answerEl.classList.toggle('empty', state.input.length === 0);

    // 에너지 게이지
    const cells = this.gaugeEl.children;
    for (let i = 0; i < cells.length; i += 1) {
      const cell = cells[i] as HTMLElement;
      cell.classList.toggle('filled', i < state.correctCount);
      cell.classList.toggle('next', playing && i === state.correctCount);
    }

    this.feedbackEl.textContent = state.feedback;
    this.stepEl.textContent = `에너지 ${state.correctCount} / ${state.problems.length}`;

    // 행성 칩
    const chips = this.chipsEl.children;
    for (let i = 0; i < chips.length; i += 1) {
      const chip = chips[i] as HTMLButtonElement;
      const locked = i >= state.save.unlocked;
      const cleared = state.save.cleared.includes(PLANETS[i]!.id);
      chip.disabled = locked;
      chip.dataset.state = i === state.planetIndex ? 'current' : cleared ? 'cleared' : 'idle';
      chip.textContent = locked ? '🔒' : cleared ? '✅' : `${i + 1}`;
    }

    // 입력 잠금 (피날레·클리어·도감 중)
    const locked = !playing || state.museumOpen;
    this.numpadEl.style.pointerEvents = locked ? 'none' : 'auto';
    this.numpadEl.style.opacity = locked ? '0.55' : '1';
    this.hintBtn.disabled = locked;
    this.problemCardEl().classList.toggle('locked', locked);

    // 오버레이
    this.countdownEl.classList.toggle('show', state.phase === 'finale');
    if (state.phase !== 'finale') this.setCountdown(null);
    this.clearEl.classList.toggle('show', state.phase === 'cleared');
    if (state.phase === 'cleared') {
      const nextIndex = state.planetIndex + 1;
      const hasNext = nextIndex < PLANETS.length && nextIndex < state.save.unlocked;
      this.clearTitleEl.textContent = `${planet.name} 클리어! 🏅`;
      this.clearSubEl.textContent = hasNext
        ? `${PLANETS[nextIndex]!.name}으로 출발해요!`
        : '모든 행성을 클리어했어요! 우주 도감에서 감상해요.';
      this.nextBtn.style.display = hasNext ? 'block' : 'none';
    }
    this.museumEl.classList.toggle('show', state.museumOpen);
    if (state.museumOpen) this.renderMuseumList(state);
  }

  private problemCardEl(): HTMLElement {
    return this.equationEl.closest('.problem-card') as HTMLElement;
  }

  private renderMuseumList(state: GameState): void {
    const items: string[] = [];
    PLANETS.forEach((planet, index) => {
      if (!state.save.cleared.includes(planet.id)) return;
      const active = index === state.museumPlanet;
      items.push(
        `<button class="museum-item" data-museum="${index}" aria-pressed="${active}">${index + 1}. ${planet.name}</button>`,
      );
    });
    if (items.length === 0) {
      items.push(
        '<p style="grid-column: 1 / -1">아직 클리어한 행성이 없어요. 문제를 풀어 기지를 완성해봐요!</p>',
      );
    }
    this.museumListEl.innerHTML = items.join('');
    this.museumListEl.querySelectorAll<HTMLButtonElement>('.museum-item').forEach((button) => {
      const down = (): void => {
        const index = Number(button.dataset.museum);
        if (Number.isInteger(index)) this.handlers.onMuseumPlanet(index);
      };
      button.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        this.handlers.onAnyPress();
        down();
      });
    });
  }

  // ---------- 일회성 연출 ----------

  pulseShake(): void {
    const card = this.problemCardEl();
    card.classList.remove('shake');
    void card.offsetWidth;
    card.classList.add('shake');
    this.equationEl.classList.remove('flash');
    void this.equationEl.offsetWidth;
    this.equationEl.classList.add('flash');
  }

  pulseHint(): void {
    this.hintBtn.classList.remove('pulsing');
    void this.hintBtn.offsetWidth;
    this.hintBtn.classList.add('pulsing');
  }

  /**
   * 기지 완성 라벨 — 3D 좌표를 화면 좌표로 투영해 DOM 라벨을 얹는다.
   *
   * 복셀 글꼴은 숫자·연산 기호만 있어 한글 부품 이름을 새길 수 없다.
   * 별도 3D 텍스트 라이브러리(의존성 추가) 없이 CSS로 해결한다.
   *
   * 10개를 한꺼번에 띄우면 좁은 화면에서 서로 겹치므로, step 순서대로 하나씩
   * 떠올랐다 사라지는 건설 크레딧으로 보여 준다(순서 = 조립 순서).
   */
  renderModuleLabels(labels: SceneLabel[] | null, project: LabelProjector | null): void {
    if (!labels || !project) {
      this.labelsEl.replaceChildren();
      this.labelEls.clear();
      return;
    }
    // 최초 1회 요소를 만들고, 이후에는 좌표만 갱신한다(매 프레임 DOM 재생성 방지).
    if (this.labelEls.size !== labels.length) {
      this.labelsEl.replaceChildren();
      this.labelEls.clear();
      for (const label of labels) {
        const el = document.createElement('span');
        el.className = 'module-label';
        el.textContent = label.name;
        el.style.animationDelay = `${(label.step * 0.3).toFixed(1)}s`;
        this.labelsEl.appendChild(el);
        this.labelEls.set(label.step, el);
      }
    }

    // 좌표를 먼저 모은 뒤, 겹치지 않게 재배치한다(좁은 화면에서 4쌍이 겹쳤다).
    const anchors: LabelAnchor[] = [];
    const depths = new Map<number, number>();
    for (const label of labels) {
      const point = project(label.x, label.y, label.z);
      if (!point || point.z > 1) continue;
      anchors.push({ step: label.step, name: label.name, x: point.x, y: point.y });
      depths.set(label.step, point.z);
    }
    const boxes = layoutLabels(anchors, {
      width: this.labelsEl.clientWidth || 0,
      height: this.labelsEl.clientHeight || 0,
    });
    const placedSteps = new Set(boxes.map((box) => box.step));

    for (const label of labels) {
      const el = this.labelEls.get(label.step);
      if (!el) continue;
      if (!placedSteps.has(label.step)) {
        el.style.visibility = 'hidden';
        continue;
      }
      const box = boxes.find((item) => item.step === label.step)!;
      el.style.visibility = 'visible';
      el.style.left = `${box.x.toFixed(1)}px`;
      el.style.top = `${box.y.toFixed(1)}px`;
      // 카메라가 돌아도 라벨이 부품 위에 붙어 있도록 매번 변환을 다시 계산한다.
      const depth = depths.get(label.step) ?? 0;
      const depthScale = 0.86 + (1 - Math.min(1, Math.max(0, depth))) * 0.18;
      el.style.transform = `translate(-50%, -100%) scale(${depthScale.toFixed(3)})`;
    }
  }

  showBadge(text: string | null): void {
    window.clearTimeout(this.badgeTimer);
    if (!text) {
      this.badgeEl.classList.remove('show');
      return;
    }
    this.badgeEl.textContent = text;
    this.badgeEl.classList.add('show');
    this.badgeTimer = window.setTimeout(() => this.badgeEl.classList.remove('show'), 2600);
  }

  setCountdown(n: number | null): void {
    this.countdownNumEl.textContent = n === null ? '' : String(n);
    if (n !== null) {
      this.countdownNumEl.classList.remove('countdown-number');
      void this.countdownNumEl.offsetWidth;
      this.countdownNumEl.classList.add('countdown-number');
    }
  }

  // ---------- 설정 모달 ----------

  openSettings(): void {
    this.settingsEl.classList.add('show');
    this.loadSettingsState(this.lastSave);
  }

  closeSettings(): void {
    this.settingsEl.classList.remove('show');
    this.resetArmed = false;
    this.resetBtn.textContent = '전체 진행도 초기화';
  }

  get settingsOpen(): boolean {
    return this.settingsEl.classList.contains('show');
  }

  /** 저장된 설정 값을 모달에 반영한다. */
  loadSettingsState(save: { sound: boolean; mulRange: MulRange }): void {
    this.settingsSoundOn.setAttribute('aria-pressed', String(save.sound));
    this.settingsSoundOff.setAttribute('aria-pressed', String(!save.sound));
    this.settingsMul25.setAttribute('aria-pressed', String(save.mulRange === '2-5'));
    this.settingsMul29.setAttribute('aria-pressed', String(save.mulRange === '2-9'));
  }

  isModalBlocking(): boolean {
    return this.settingsOpen;
  }
}

const TEMPLATE = `
<div class="app">
<button class="museum-btn" aria-label="우주 도감 보기">도감</button>
<button class="settings-btn" aria-label="부모 설정 길게 누르기">⚙️</button>
<div class="canvas-wrap"><div class="module-labels" aria-hidden="true"></div></div>
<aside class="panel">
  <div class="planet-head">
    <div class="planet-name"><b></b><span></span></div>
    <div class="planet-chips"></div>
  </div>
  <div class="problem-card">
    <div class="badge"></div>
    <div class="equation"><span class="answer-slot empty">?</span></div>
    <div class="gauge"></div>
    <div class="status-row">
      <div>
        <div class="feedback"></div>
        <div class="step-label" style="font-size:12px;color:var(--ink-dim)"></div>
      </div>
      <button class="hint-btn" aria-label="힌트 보기">💡</button>
    </div>
  </div>
  <div class="numpad"></div>
</aside>
<div class="overlay overlay-countdown"><div class="countdown-number"></div></div>
<div class="overlay overlay-clear">
  <div class="overlay-card">
    <h2></h2>
    <p></p>
    <button class="big-btn clear-next">다음 행성으로 🚀</button>
    <button class="big-btn secondary clear-replay">이 행성 다시 하기</button>
    <button class="big-btn secondary clear-museum">우주 도감 보기 🔭</button>
  </div>
</div>
<div class="overlay overlay-museum">
  <div class="overlay-card">
    <h2>우주 도감 🔭</h2>
    <p>손가락으로 드래그하면 행성이 돌아가요.</p>
    <div class="museum-list"></div>
    <button class="big-btn secondary museum-replay">발사 다시 보기 🚀</button>
    <button class="big-btn museum-close">탐사 계속하기</button>
  </div>
</div>
<div class="overlay overlay-settings">
  <div class="overlay-card">
    <h2>부모 설정 ⚙️</h2>
    <div class="settings-row">
      <span>소리</span>
      <div class="options">
        <button class="toggle-btn settings-sound-on" aria-pressed="true">켜기</button>
        <button class="toggle-btn settings-sound-off" aria-pressed="false">끄기</button>
      </div>
    </div>
    <div class="settings-row">
      <span>곱셈 범위</span>
      <div class="options">
        <button class="toggle-btn settings-mul-25" aria-pressed="true">2~5단</button>
        <button class="toggle-btn settings-mul-29" aria-pressed="false">2~9단 도전</button>
      </div>
    </div>
    <div class="settings-row">
      <span>진행도</span>
      <div class="options">
        <button class="toggle-btn settings-reset">전체 진행도 초기화</button>
      </div>
    </div>
    <button class="big-btn settings-close">닫기</button>
  </div>
</div>
</div>
`;
