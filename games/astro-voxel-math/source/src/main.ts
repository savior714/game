/**
 * main.ts — 스토어·씬·오디오·UI를 연결하는 진입점.
 */
import './ui/styles.css';
import { SoundEngine } from './audio/SoundEngine';
import { VoxelScene } from './scene/VoxelScene';
import { GameStore } from './state/gameStore';
import { PLANETS } from './state/planets';
import { AppUI } from './ui/AppUI';
import { installPlayAdmission } from './ui/playAdmission';

installPlayAdmission();

const root = document.querySelector<HTMLElement>('#app');
if (!root) throw new Error('#app 요소를 찾을 수 없습니다.');

const store = new GameStore();
const sound = new SoundEngine();

// UI를 먼저 만들어 씬이 붙을 캔버스 자리를 확보한다.
const ui = new AppUI(root, {
  onAnyPress: () => sound.unlock(),
  onDigit: (digit) => {
    store.pressDigit(digit);
    sound.play('tap');
  },
  onBackspace: () => {
    store.backspace();
    sound.play('tap');
  },
  onSubmit: () => {
    const result = store.submit();
    if (result === 'ignored') sound.play('tap');
  },
  onHint: () => store.requestHint(),
  onSelectPlanet: (index) => store.selectPlanet(index),
  onOpenMuseum: () => store.openMuseum(store.getState().planetIndex),
  onMuseumPlanet: (index) => store.viewMuseumPlanet(index),
  onMuseumClose: () => store.closeMuseum(),
  onReplayLaunch: () => scene.replayLaunch(),
  onNextPlanet: () => {
    if (!store.advanceToNextPlanet()) store.openMuseum(store.getState().planetIndex);
  },
  onReplayPlanet: () => store.replayPlanet(),
  onSetSound: (on) => store.setSound(on),
  onSetMulRange: (range) => store.setMulRange(range),
  onResetProgress: () => {
    store.resetProgress();
    ui.closeSettings();
  },
});
const scene = new VoxelScene(ui.canvasWrap, {
  onBadge: (text) => ui.showBadge(text),
  onLabels: (labels) => {
    ui.renderModuleLabels(labels, labels ? scene.projectToCanvas : null);
  },
});

// ---------- 상태 구독 ----------

// 문제 식별 키 — 구독 콜백과 초기 1회 설정이 같은 규칙을 써야 첫 입력에서
// setProblem이 다시 호출돼 스테이지가 통째로 다시 튀어 오르는 일이 없다.
const problemKey = (problem: { slot: number; a: number; b: number }): string =>
  `${problem.slot}:${problem.a},${problem.b}`;

let prevResultNonce = store.getState().resultNonce;
let prevShakeNonce = store.getState().shakeNonce;
let prevHintNonce = store.getState().hintNonce;
let prevPhase = store.getState().phase;
let prevPlanet = store.getState().planetIndex;
let prevMuseum = store.getState().museumOpen;
let lastProblemKey = problemKey(store.currentProblem());
let lastUnlocked = store.getState().save.unlocked;
let finaleHandled = false;

store.subscribe((state) => {
  ui.render(state);
  ui.loadSettingsState(state.save);

  if (state.resultNonce !== prevResultNonce) {
    prevResultNonce = state.resultNonce;
    if (state.lastResult === 'correct') {
      sound.play('voxel');
      window.setTimeout(() => sound.play('correct'), 260);
      const step = state.correctCount - 1;
      if (step >= 0 && step < 10) {
        scene.revealStep(step);
        // 방금 지은 부품이 자리를 잡은 뒤, 다음 부품을 골조로 예고한다.
        window.setTimeout(() => {
          if (step + 1 < 10) scene.previewStep(step + 1);
        }, 950);
      }
      window.setTimeout(() => scene.celebrate(), 420);
    }
  }
  if (state.shakeNonce !== prevShakeNonce) {
    prevShakeNonce = state.shakeNonce;
    sound.play('wrong');
    scene.shake();
    ui.pulseShake();
  }
  if (state.hintNonce !== prevHintNonce) {
    prevHintNonce = state.hintNonce;
    sound.play('hint');
    scene.playHint();
    ui.pulseHint();
  }
  if (state.planetIndex !== prevPlanet) {
    prevPlanet = state.planetIndex;
    ui.renderModuleLabels(null, null);
    if (!state.museumOpen) scene.loadPlanet(state.planetIndex);
  }
  if (state.museumOpen !== prevMuseum) {
    prevMuseum = state.museumOpen;
    if (state.museumOpen) {
      scene.startMuseum(
        state.museumPlanet,
        state.save.cleared.includes(PLANETS[state.museumPlanet]!.id),
      );
    } else {
      scene.stopMuseum();
      scene.loadPlanet(state.planetIndex);
    }
  }
  if (state.save.unlocked !== lastUnlocked) {
    lastUnlocked = state.save.unlocked;
    if (!state.museumOpen) scene.loadPlanet(state.planetIndex);
  }
  if (state.phase !== prevPhase) {
    const wasFinale = prevPhase;
    prevPhase = state.phase;
    if (state.phase === 'finale' && wasFinale !== 'finale') runFinale();
    if (state.phase === 'playing') finaleHandled = false;
  }

  // 문제가 바뀌면 3D 무대도 갱신한다.
  const problem = state.problems[Math.min(state.correctCount, state.problems.length - 1)];
  const key = problem ? problemKey(problem) : '';
  if (key !== lastProblemKey) {
    lastProblemKey = key;
    if (problem) scene.setProblem(problem);
  }
});

/** 10문제 완료: 카운트다운 → 발사 → 클리어. */
function runFinale(): void {
  if (finaleHandled) return;
  finaleHandled = true;
  const steps = [3, 2, 1];
  steps.forEach((n, i) => {
    window.setTimeout(() => {
      ui.setCountdown(n);
      sound.play('tap');
    }, i * 900);
  });
  // 기지가 완성된 순간 — 모든 부품이 한 번 빛나고 이름 라벨이 떠오른다.
  scene.celebrateBaseComplete();
  window.setTimeout(
    () => {
      ui.setCountdown(null);
      // 발사 연출 전에 라벨을 정리한다 — 라벨만 허공에 남으면 어색하다.
      ui.renderModuleLabels(null, null);
      scene.startLaunch();
      sound.play('launch');
    },
    steps.length * 900 + 200,
  );
  // 라벨은 발사 연출 뒤에 정리한다(로켓과 함께 사라지지 않게).
  window.setTimeout(() => ui.renderModuleLabels(null, null), steps.length * 900 + 4200);
  window.setTimeout(
    () => {
      store.notifyLaunchComplete();
    },
    steps.length * 900 + 3400,
  );
}

// ---------- 첫 세팅 ----------

scene.loadPlanet(store.getState().planetIndex);
scene.setProblem(store.currentProblem());
ui.render(store.getState());
ui.loadSettingsState(store.getState().save);

// ---------- 키보드 ----------

window.addEventListener('keydown', (event) => {
  if (ui.settingsOpen) return;
  if (/^[0-9]$/.test(event.key)) {
    event.preventDefault();
    store.pressDigit(event.key);
    sound.play('tap');
    return;
  }
  if (event.key === 'Backspace') {
    event.preventDefault();
    store.backspace();
    sound.play('tap');
    return;
  }
  if (event.key === 'Enter') {
    event.preventDefault();
    store.submit();
  }
});

// 첫 pointerdown에서 오디오 잠금 해제
window.addEventListener('pointerdown', () => sound.unlock(), { once: true });
