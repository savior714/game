/**
 * 실행: node games/origami/test_origami_smoke_v2.mjs
 * - 실제 index.html 마크업 ID 및 스크립트 로딩 순서 검증
 * - 4개 정통 도안(42단계): 드래그 · 탭 · 버튼 · 키보드 · 되돌리기 · 전개도 · 3D 엿보기 ·
 *   처음부터 리셋 · 중간 저장 리로드 재개 · 3D 완성 턴테이블 · 놀이 액션 · SyncEngine 연동 완주
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HTML_PATH = path.join(__dirname, 'index.html');
const html = fs.readFileSync(HTML_PATH, 'utf8');

// --- 1. index.html 필수 ID 및 스크립트 순서 계약 검증 ---
const REQUIRED_IDS = [
  'screen-select', 'screen-play', 'screen-complete',
  'resume-banner', 'resume-title', 'btn-resume-go',
  'paper-tray', 'selected-paper-name', 'model-grid',
  'gallery-section', 'gallery-shelf', 'gallery-count',
  'play-model-name', 'play-step-counter', 'chapter-bar', 'step-dots',
  'stage-box', 'ori-canvas', 'ori-guide-svg',
  'milestone-toast', 'feedback-pill', 'action-badge', 'step-title', 'step-hint',
  'btn-back-select', 'btn-unfold-toggle', 'btn-peek-toggle', 'btn-restart-model',
  'btn-read-aloud', 'btn-undo', 'btn-demo', 'btn-fold-now',
  'complete-model-name', 'complete-stage-box', 'ori-complete-canvas', 'ori-confetti-canvas',
  'complete-praise', 'btn-complete-home', 'btn-finale-play',
  'btn-complete-unfold', 'btn-complete-timelapse', 'btn-complete-again',
  // 2026-12-26 추가: 3화면 전체화면, 단계 낭독, 놀이 시간 종료, 오류 폴백
  'btn-fullscreen-select', 'btn-fullscreen-play', 'btn-fullscreen-complete',
  'origami-step-announcer', 'ori-timeup-overlay', 'btn-timeup-home',
  'origami-error-fallback', 'btn-error-reload'
];

for (const id of REQUIRED_IDS) {
  assert.ok(html.includes(`id="${id}"`), `index.html 필수 id 누락: #${id}`);
}

const EXPECTED_SCRIPT_ORDER = [
  'mesh3d.js', 'fold.js', 'solvers3d.js', 'core.js',
  'scene.js', 'finale-fx.js', 'render-canvas.js', 'art.js',
  'audio.js', 'origami-storage.js', 'origami-input.js', 'origami.js'
];
let lastIdx = -1;
for (const src of EXPECTED_SCRIPT_ORDER) {
  const pos = html.indexOf(`src="${src}"`);
  assert.ok(pos > lastIdx, `index.html 스크립트 누락 또는 순서 오류: ${src}`);
  lastIdx = pos;
}
// 놀이 시간 상한 모듈: 인증 게이트 다음, 종이접기 엔진보다 먼저 로드된다.
const gatePos = html.indexOf('src="../../learning/auth/auth-gate.js"');
const allowancePos = html.indexOf('src="../../shared/domain/play-allowance.js"');
assert.ok(gatePos > -1 && allowancePos > gatePos, 'play-allowance.js는 auth-gate.js 다음에 로드되어야 한다');
assert.ok(allowancePos < html.indexOf('src="mesh3d.js"'), 'play-allowance.js는 종이접기 엔진보다 먼저 로드되어야 한다');
console.log(`✓ 1. index.html 필수 ID(${REQUIRED_IDS.length}개) 및 스크립트 로딩 순서 계약 통과`);

// --- 2. 최소 무의존성 브라우저 DOM + Canvas 2D Mock 환경 생성기 ---
function createFakeEnv(initialStorage = {}) {
  const store = new Map(Object.entries(initialStorage));
  const syncPushes = [];
  const dispatchedEvents = [];

  function createMockCtx() {
    return {
      fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: 'butt',
      globalAlpha: 1, shadowColor: '', shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0,
      save() {}, restore() {}, setTransform() {}, transform() {},
      beginPath() {}, closePath() {}, moveTo() {}, lineTo() {},
      quadraticCurveTo() {}, ellipse() {}, arc() {}, clip() {},
      fill() {}, stroke() {}, fillRect() {}, clearRect() {}, drawImage() {},
      createRadialGradient() { return { addColorStop() {} }; },
      createLinearGradient() { return { addColorStop() {} }; }
    };
  }

  class FakeElement {
    constructor(tag, id = '') {
      this.tagName = tag.toUpperCase();
      this.id = id;
      this.attrs = Object.create(null);
      this.dataset = Object.create(null);
      this.style = Object.create(null);
      this.children = [];
      this.listeners = Object.create(null);
      this.hidden = false;
      this.disabled = false;
      this.className = '';
      this.textContent = '';
      this._innerHTML = '';
      this.width = 480;
      this.height = 480;
      if (this.tagName === 'CANVAS') {
        this._ctx = createMockCtx();
      }
    }
    get innerHTML() { return this._innerHTML; }
    set innerHTML(val) {
      this._innerHTML = String(val || '');
      this.children = [];
      // SVG data-layer 그룹 파싱 지원 (art.js createGuideOverlay 호환)
      const re = /<g\s+data-layer="([^"]+)"/g;
      let m;
      while ((m = re.exec(this._innerHTML)) !== null) {
        const g = new FakeElement('g');
        g.setAttribute('data-layer', m[1]);
        this.children.push(g);
      }
    }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return this.attrs[k] ?? null; }
    removeAttribute(k) { delete this.attrs[k]; }
    appendChild(child) { this.children.push(child); return child; }
    querySelector(sel) {
      const m = sel.match(/^\[data-layer="([^"]+)"\]$/);
      if (m) {
        return this.children.find((c) => c.attrs['data-layer'] === m[1]) || null;
      }
      return null;
    }
    addEventListener(type, fn) {
      if (!this.listeners[type]) this.listeners[type] = [];
      this.listeners[type].push(fn);
    }
    dispatch(type, evt = {}) {
      const e = Object.assign({
        preventDefault() {},
        pointerId: 1, button: 0, shiftKey: false, clientX: 0, clientY: 0
      }, evt);
      (this.listeners[type] || []).forEach((fn) => fn(e));
    }
    click() { if (!this.disabled) this.dispatch('click'); }
    getBoundingClientRect() { return { width: 480, height: 480, left: 0, top: 0 }; }
    getContext() { return this._ctx || createMockCtx(); }
  }

  // index.html에서 모든 id="..." 요소를 자동 추출해 FakeDOM에 등록
  const byId = new Map();
  const idRegex = /<([a-z0-9-]+)\b[^>]*\bid="([^"]+)"/gi;
  let match;
  while ((match = idRegex.exec(html)) !== null) {
    const el = new FakeElement(match[1], match[2]);
    byId.set(match[2], el);
  }

  const docListeners = Object.create(null);
  const winListeners = Object.create(null);

  const documentMock = {
    readyState: 'complete',
    getElementById(id) { return byId.get(id) || null; },
    createElement(tag) { return new FakeElement(tag); },
    createElementNS(_ns, tag) { return new FakeElement(tag); },
    addEventListener(type, fn) {
      if (!docListeners[type]) docListeners[type] = [];
      docListeners[type].push(fn);
    },
    dispatch(type, evt = {}) {
      const e = Object.assign({ preventDefault() {} }, evt);
      (docListeners[type] || []).forEach((fn) => fn(e));
    }
  };

  const sandbox = {
    console, Math, Date, Number, String, Array, Object, Map, Set, JSON, Error,
    performance: { now: () => Date.now() },
    setTimeout: () => 1, // idle demo 타이머 비동기 누수 방지
    clearTimeout: () => {},
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
    CustomEvent: class CustomEvent {
      constructor(type, init) { this.type = type; this.detail = init?.detail; }
    },
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: (k) => { store.delete(k); }
    },
    SyncEngine: {
      pushStats: (key, val) => { syncPushes.push({ key, val }); }
    },
    document: documentMock,
    navigator: { vibrate: () => {} },
    devicePixelRatio: 2,
    matchMedia: (q) => ({ matches: q.includes('prefers-reduced-motion') }), // 즉시 완료 결정론 실행
    addEventListener(type, fn) {
      if (!winListeners[type]) winListeners[type] = [];
      winListeners[type].push(fn);
    },
    dispatchEvent(evt) { dispatchedEvents.push(evt); return true; }
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;

  const ctx = vm.createContext(sandbox);
  for (const file of EXPECTED_SCRIPT_ORDER) {
    const code = fs.readFileSync(path.join(__dirname, file), 'utf8');
    vm.runInContext(code, ctx, { filename: file });
  }

  return { sandbox, byId, store, syncPushes, dispatchedEvents, documentMock };
}

// --- 3. 전 과정 런타임 시나리오 검증 ---
const env = createFakeEnv();
const game = env.sandbox.OrigamiGame;
assert.ok(game, 'window.OrigamiGame 시험 표면 미노출');
assert.equal(game.getState().screen, 'select');

// 3-a. 색종이 선택 트레이 상호작용
const swatches = env.byId.get('paper-tray').children;
assert.equal(swatches.length, 10, '색종이 10종 미렌더');
swatches[7].click(); // 별빛 남색 선택
assert.equal(game.getState().paperId, 'stars');

// 3-b. 종이컵(7단계): 드래그 → 짧은 탭 → 되돌리기 → 전개도 → 3D 엿보기 → 키보드 완주
game.startModel('cup', 0, 'stars');
assert.equal(game.getState().screen, 'play');

// 1단계: 포인터 드래그(아래→위 foldAxis 방향 75% 밀기 → 확정!)
const stage = env.byId.get('stage-box');
stage.dispatch('pointerdown', { pointerId: 1, clientX: 240, clientY: 340 });
stage.dispatch('pointermove', { pointerId: 1, clientX: 240, clientY: 160 });
stage.dispatch('pointerup',   { pointerId: 1, clientX: 240, clientY: 160 });
assert.equal(game.getState().stepIndex, 1, '드래그 접기 확정 실패');

// 2단계: 짧은 탭(<14px) → 자동 접기!
stage.dispatch('pointerdown', { pointerId: 2, clientX: 240, clientY: 240 });
stage.dispatch('pointerup',   { pointerId: 2, clientX: 244, clientY: 242 });
assert.equal(game.getState().stepIndex, 2, '짧은 탭 접기 실패');

// 되돌리기(Backspace 키보드) → 1단계 복귀
env.documentMock.dispatch('keydown', { key: 'Backspace' });
assert.equal(game.getState().stepIndex, 1, 'Backspace 되돌리기 실패');

// 전개도 토글 & 3D 엿보기 토글
env.byId.get('btn-unfold-toggle').click();
assert.equal(env.byId.get('btn-unfold-toggle').getAttribute('aria-pressed'), 'true');
env.byId.get('btn-unfold-toggle').click();
assert.equal(env.byId.get('btn-unfold-toggle').getAttribute('aria-pressed'), 'false');

env.byId.get('btn-peek-toggle').click();
assert.equal(env.byId.get('btn-peek-toggle').getAttribute('aria-pressed'), 'true');
env.byId.get('btn-peek-toggle').click();

// "처음부터" 버튼 리셋 후 진행도 최댓값 보존 확인
env.byId.get('btn-restart-model').click();
assert.equal(game.getState().stepIndex, 0);
assert.equal(game.getState().progression.progress.cup, 2, '처음부터 리셋 시 최고 진행도가 줄어들면 안 됨!');

// Enter 키보드로 7단계 완주 → 완성 화면 진입!
for (let s = 0; s < 7; s++) {
  env.documentMock.dispatch('keydown', { key: 'Enter' });
}
assert.equal(game.getState().screen, 'complete', '종이컵 완주 후 완성 화면 미전환');

// 완성 화면 360° 턴테이블 드래그 + 놀이 버튼 + 펼쳐 보기
const compStage = env.byId.get('complete-stage-box');
compStage.dispatch('pointerdown', { pointerId: 3, clientX: 200, clientY: 200 });
compStage.dispatch('pointermove', { pointerId: 3, clientX: 310, clientY: 240 });
compStage.dispatch('pointerup',   { pointerId: 3, clientX: 310, clientY: 240 });
env.byId.get('btn-finale-play').click();
env.byId.get('btn-complete-unfold').click();
assert.equal(env.byId.get('btn-complete-unfold').textContent, '다시 접기');

// SyncEngine 및 커스텀 이벤트 발행 확인
assert.ok(env.syncPushes.length > 0, 'SyncEngine.pushStats 미호출');
assert.ok(env.dispatchedEvents.some((e) => e.type === 'origami-progress-saved'), 'origami-progress-saved 이벤트 미발행');
console.log('✓ 2. 종이컵 드래그·탭·키보드·되돌리기·전개도·엿보기·리셋·완성 턴테이블 통과');

// 3-c. 중간 저장(resume) + 페이지 리로드 재진입 복원 시뮬레이션
game.startModel('crane', 0, 'lavender');
for (let s = 0; s < 6; s++) env.byId.get('btn-fold-now').click();
assert.equal(game.getState().stepIndex, 6);

// 새 브라우저 세션(리로드)으로 동일한 localStorage 복원!
const savedSnapshot = Object.fromEntries(env.store.entries());
const reloadedEnv = createFakeEnv(savedSnapshot);
assert.equal(reloadedEnv.byId.get('resume-banner').hidden, false, '리로드 후 이어 접기 배너 미표시');
reloadedEnv.byId.get('btn-resume-go').click();
assert.equal(reloadedEnv.sandbox.OrigamiGame.getState().modelId, 'crane');
assert.equal(reloadedEnv.sandbox.OrigamiGame.getState().stepIndex, 6);
assert.equal(reloadedEnv.sandbox.OrigamiGame.getState().paperId, 'lavender');
console.log('✓ 3. 중간 저장(resume) 후 새로고침 → 종이학 6/15단계 + 라벤더 색종이 즉시 복원 통과');

// 3-d. 나머지 3개 정통 도안(종이학 15, 종이비행기 9, 종이배 11) 전체 완주
const g2 = reloadedEnv.sandbox.OrigamiGame;
for (let s = 6; s < 15; s++) g2.foldCurrent();
assert.equal(g2.getState().screen, 'complete', '종이학 15단계 완주 실패');

for (const [id, steps] of [['plane', 9], ['boat', 11]]) {
  g2.startModel(id, 0, 'teal');
  for (let s = 0; s < steps; s++) g2.foldCurrent();
  assert.equal(g2.getState().screen, 'complete', `${id} ${steps}단계 완주 실패`);
}

const finalProg = g2.getState().progression;
assert.deepEqual(finalProg.completed.sort(), ['boat', 'crane', 'cup', 'plane']);
assert.equal(finalProg.gallery.length, 4);
console.log('✓ 4. 정통 4도안 총 42단계 런타임 전 과정 완주 및 갤러리 4종 등록 통과');

console.log('\n🎉 Phase 6 Node 런타임 전체 스모크 테스트 100% 통과!\n');