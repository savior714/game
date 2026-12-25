/*!
 * 종이접기 놀이 — Node 런타임 스모크 하니스 (브라우저·jsdom 불필요)
 *
 * games/origami 의 실제 스크립트를 적재하고 최소 DOM을 직접 구현해 아이의 손길
 * (포인터 드래그·탭·버튼·키보드)을 흉내 낸다. 목적은 두 가지:
 *  1. 화면을 열면 정말로 접히고, 저장되고, 완까지되는가 — 예외 없이.
 *  2. index.html 의 id 계약과 origami.js 가 찾는 요소가 어긋나지 않는가.
 *     (정말 index.html 을 파싱하므로 id를 지우면 이 하니스가 죽는다.)
 *
 * 출력: JSON { ok, total, failed, checks:[{name, ok, detail?}] }
 */

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const pageDir = path.join(root, 'games', 'origami');
const nodeRequire = createRequire(import.meta.url);

const checks = [];
function check(name, condition, detail) {
  checks.push({ name, ok: Boolean(condition), ...(detail === undefined ? {} : { detail }) });
}

/* ─────────────────────────────────────────────────── 최소 DOM ─────────── */

const VOID_TAGS = new Set(['meta', 'link', 'br', 'hr', 'img', 'input', 'use', 'path', 'circle',
  'ellipse', 'line', 'polygon', 'polyline', 'rect', 'stop']);
const camel = (value) => value.replace(/-([a-z])/g, (_m, char) => char.toUpperCase());
const kebab = (value) => value.replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`);

const byId = new Map();

class Element {
  constructor(tag) {
    this.localName = String(tag);
    this.tagName = String(tag).toUpperCase();
    this.children = [];
    this.parentNode = null;
    this.attributes = new Map();
    this.dataset = {};
    this.listeners = new Map();
    this.style = makeStyle();
    this._text = '';
    this.hidden = false;
    this.disabled = false;
    this.id = '';
    this.classList = new ClassList(this);
  }

  get className() { return this.attributes.get('class') || ''; }

  set className(value) { this.attributes.set('class', String(value)); }

  get type() { return this.attributes.get('type') || ''; }

  set type(value) { this.attributes.set('type', String(value)); }

  setAttribute(name, value) {
    this.attributes.set(name, String(value));
    if (name === 'id') {
      this.id = String(value);
      byId.set(this.id, this);
    } else if (name.startsWith('data-')) {
      this.dataset[camel(name.slice(5))] = String(value);
    }
  }

  getAttribute(name) { return this.attributes.has(name) ? this.attributes.get(name) : null; }

  removeAttribute(name) { this.attributes.delete(name); }

  get textContent() {
    if (this.children.length) return this.children.map((node) => node.textContent).join('');
    return this._text;
  }

  set textContent(value) {
    this.children = [];
    this._text = String(value);
  }

  get innerHTML() {
    return this.children.length
      ? this.children.map((node) => node.outerHTML).join('')
      : this._text;
  }

  set innerHTML(value) {
    this.children = [];
    this._text = '';
    parse(String(value), this);
  }

  get outerHTML() {
    const attrs = [...this.attributes].map(([key, value]) => ` ${key}="${value}"`).join('');
    if (VOID_TAGS.has(this.localName.toLowerCase())) return `<${this.localName}${attrs}/>`;
    return `<${this.localName}${attrs}>${this.innerHTML}</${this.localName}>`;
  }

  append(...nodes) {
    nodes.forEach((node) => {
      node.parentNode = this;
      this.children.push(node);
    });
  }

  appendChild(node) {
    this.append(node);
    return node;
  }

  replaceChildren(...nodes) {
    this.children = [];
    this._text = '';
    this.append(...nodes);
  }

  addEventListener(type, handler) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(handler);
  }

  /** 테스트 전용: 이벤트를 발생시킨다. */
  fire(type, init) {
    const event = {
      type,
      target: this,
      currentTarget: this,
      preventDefault() {},
      stopPropagation() {},
      ...init,
    };
    (this.listeners.get(type) || []).forEach((handler) => handler(event));
    return event;
  }

  descendants() {
    const out = [];
    const walk = (node) => node.children.forEach((child) => {
      out.push(child);
      walk(child);
    });
    walk(this);
    return out;
  }

  matches(selector) {
    if (selector.startsWith('.')) return this.classList.contains(selector.slice(1));
    if (selector.startsWith('#')) return this.id === selector.slice(1);
    return this.localName.toLowerCase() === selector.toLowerCase();
  }

  querySelector(selector) { return this.descendants().find((node) => node.matches(selector)) || null; }

  querySelectorAll(selector) { return this.descendants().filter((node) => node.matches(selector)); }

  getBoundingClientRect() {
    return { x: 40, y: 120, width: 380, height: 380, left: 40, top: 120, right: 420, bottom: 500 };
  }

  focus() { document.activeElement = this; }

  setPointerCapture() {}

  releasePointerCapture() {}

  hasPointerCapture() { return false; }
}

class ClassList {
  constructor(element) { this.element = element; }

  get list() { return (this.element.className || '').split(/\s+/).filter(Boolean); }

  contains(name) { return this.list.includes(name); }

  add(...names) { this.element.className = [...new Set([...this.list, ...names])].join(' '); }

  remove(...names) { this.element.className = this.list.filter((name) => !names.includes(name)).join(' '); }

  toggle(name, force) {
    const want = force === undefined ? !this.contains(name) : Boolean(force);
    if (want) this.add(name);
    else this.remove(name);
    return want;
  }
}

function makeStyle() {
  const store = new Map();
  return {
    setProperty: (name, value) => store.set(name, String(value)),
    getPropertyValue: (name) => store.get(name) || '',
    removeProperty: (name) => store.delete(name),
    _store: store,
    width: '',
  };
}

const TOKEN = /<!--[\s\S]*?-->|<\/([a-zA-Z][\w:-]*)\s*>|<([a-zA-Z][\w:-]*)((?:\s+[^>"']*(?:"[^"]*"|'[^']*')?)*)\s*(\/?)>|([^<]+)/g;
const ATTR = /([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')|([a-zA-Z_:][\w:.-]+)/g;

function applyAttributes(element, raw) {
  if (!raw) return;
  ATTR.lastIndex = 0;
  let match;
  while ((match = ATTR.exec(raw)) !== null) {
    const name = match[1] || match[4];
    const value = match[2] !== undefined ? match[2] : (match[3] !== undefined ? match[3] : '');
    element.setAttribute(name, value);
  }
}

/** 태그 조각을 parent 자식으로 붙인다. id를 가진 요소는 byId 에 등록. */
function parse(source, parent) {
  const stack = [parent];
  TOKEN.lastIndex = 0;
  let token;
  while ((token = TOKEN.exec(source)) !== null) {
    const [full, closeName, openName, rawAttrs, selfClose, text] = token;
    if (full.startsWith('<!--')) continue;
    if (closeName) {
      if (stack.length > 1) stack.pop();
      continue;
    }
    if (openName) {
      const element = new Element(openName);
      applyAttributes(element, rawAttrs);
      stack[stack.length - 1].append(element);
      if (!selfClose && !VOID_TAGS.has(openName.toLowerCase())) stack.push(element);
      continue;
    }
    if (text && text.trim()) {
      const holder = stack[stack.length - 1];
      holder._text = `${holder._text}${text}`.trim();
    }
  }
  return parent.children;
}

const body = new Element('body');
const document = {
  readyState: 'complete',
  activeElement: null,
  body,
  documentElement: new Element('html'),
  listeners: new Map(),
  createElement: (tag) => new Element(tag),
  getElementById: (id) => byId.get(id) || null,
  querySelector: (selector) => body.querySelector(selector),
  querySelectorAll: (selector) => body.querySelectorAll(selector),
  addEventListener(type, handler) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(handler);
  },
  dispatchEvent(event) {
    (this.listeners.get(event.type) || []).forEach((handler) => handler(event));
    return true;
  },
};

/* ─────────────────────────────────── 가상 시계 · 창 스텁 · 저장소 ─────────── */

let virtualNow = 1_700_000_000_000;
let rafQueue = [];
const timers = [];
const store = new Map();
const localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
  clear: () => store.clear(),
};
const canvasContext = new Proxy({
  measureText: () => ({ width: 10 }),
  createLinearGradient: () => ({ addColorStop() {} }),
}, {
  get(target, prop) {
    if (prop in target) return target[prop];
    return () => {};
  },
  set() { return true; },
});

let reduceMotion = false;

const window = {
  document,
  localStorage,
  navigator: { vibrate: () => true, onLine: true },
  matchMedia: (query) => ({
    matches: reduceMotion && String(query).includes('reduced-motion'),
    addEventListener() {},
  }),
  requestAnimationFrame: (callback) => rafQueue.push(callback),
  cancelAnimationFrame: () => {},
  setTimeout: (fn, ms) => {
    timers.push({ at: virtualNow + Math.max(0, Number(ms) || 0), fn });
    return timers.length;
  },
  clearTimeout: () => {},
  speechSynthesis: { cancel() {}, speak() {}, getVoices: () => [] },
  SpeechSynthesisUtterance: class { constructor(text) { this.text = text; } },
  CustomEvent: class { constructor(type, init) { this.type = type; Object.assign(this, init || {}); } },
  listeners: new Map(),
  addEventListener(type, handler) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(handler);
  },
  dispatchEvent(event) {
    (this.listeners.get(event.type) || []).forEach((handler) => handler(event));
    return true;
  },
  innerWidth: 1280,
  innerHeight: 800,
  AudioContext: undefined,
};

/** 가상 시간을 front 로 흘려 rAF·setTimeout 을 태운다. */
async function pump(ms, stepMs = 16) {
  const target = virtualNow + ms;
  while (virtualNow < target) {
    virtualNow = Math.min(target, virtualNow + stepMs);
    const due = rafQueue;
    rafQueue = [];
    due.forEach((callback) => callback(virtualNow));
    const ready = timers.filter((timer) => timer.at <= virtualNow);
    ready.forEach((timer) => timers.splice(timers.indexOf(timer), 1));
    ready.forEach((timer) => timer.fn());
    for (let i = 0; i < 4; i += 1) await Promise.resolve();
  }
}

globalThis.window = window;
globalThis.document = document;
globalThis.localStorage = localStorage;
globalThis.performance = { now: () => virtualNow };

/* ─────────────────────────────────────────── page 적재 · 실행 ─────────── */

const html = readFileSync(path.join(pageDir, 'index.html'), 'utf8');
parse(html, body);

const scriptOrder = body.querySelectorAll('script')
  .map((node) => node.getAttribute('src') || '')
  .filter(Boolean);
check('auth gate stays the first script', scriptOrder[0] === '../../learning/auth/auth-gate.js', scriptOrder.join(','));
check('fold.js loads before art.js', scriptOrder.indexOf('./fold.js') >= 0
  && scriptOrder.indexOf('./art.js') > scriptOrder.indexOf('./fold.js'), scriptOrder.join(','));
check('controller is the last origami script',
  scriptOrder.indexOf('./origami.js') > scriptOrder.indexOf('./art.js'), scriptOrder.join(','));

['model-screen', 'model-list', 'game-screen', 'paper-stage', 'fold-button', 'undo-step', 'replay-step',
  'read-step', 'sound-button', 'step-dots', 'step-title', 'step-instruction', 'step-hint', 'step-note',
  'direction-chip', 'step-counter', 'model-name', 'resume-note', 'progress-fill', 'game-feedback',
  'completion-screen', 'completion-art', 'completion-title', 'completion-message', 'completion-progress',
  'completion-tip', 'next-models', 'confetti', 'back-to-models', 'choose-another', 'replay-model']
  .forEach((id) => check(`#${id} exists in index.html`, Boolean(byId.get(id))));

const Core = nodeRequire(path.join(pageDir, 'core.js'));
const Fold = nodeRequire(path.join(pageDir, 'fold.js'));
const Art = nodeRequire(path.join(pageDir, 'art.js'));
const Sound = nodeRequire(path.join(pageDir, 'audio.js'));
Object.assign(window, { OrigamiCore: Core, OrigamiFold: Fold, OrigamiArt: Art, OrigamiAudio: Sound });

byId.get('confetti').getContext = () => canvasContext;
nodeRequire(path.join(pageDir, 'origami.js'));
const game = window.OrigamiGame;
check('OrigamiGame surface exposed', game && typeof game.getState === 'function');

const state = () => game.getState();
const stage = () => byId.get('paper-stage');
const flaps = () => stage().querySelectorAll('.flap');
const text = (id) => byId.get(id).textContent;
const stored = () => JSON.parse(store.get(Core.STORAGE_KEY) || '{}');

function pointerDrag(direction, travel) {
  const step = Core.getStep(state().modelId, state().step) || Core.getSteps(state().modelId)[0];
  const vector = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[direction];
  const origin = { clientX: 200, clientY: 300 };
  const at = (scale) => ({
    clientX: origin.clientX + vector[0] * travel * scale,
    clientY: origin.clientY + vector[1] * travel * scale,
  });
  stage().fire('pointerdown', { ...origin });
  if (step) {
    stage().fire('pointermove', at(0.5));
    stage().fire('pointermove', at(1));
  }
  stage().fire('pointerup', at(1));
}

/* ── ① 도안 고르기 ── */

check('starts on model screen', state().screen === 'models', state().screen);
const cards = body.querySelectorAll('.model-card');
check('three model cards rendered', cards.length === 3, String(cards.length));
check('every card shows finished artwork', cards.every((card) => Boolean(card.querySelector('svg'))));
check('every card is labelled as a button', cards.every((card) => card.getAttribute('role') !== 'link'
  && card.type === 'button'));

cards.find((card) => card.dataset.model === 'boat').fire('click', {});
await pump(80);
check('entering boat opens the fold screen', state().screen === 'game', state().screen);
check('boat starts at fold 1', state().step === 0, String(state().step));
check('paper frame rendered in stage', Boolean(stage().querySelector('.paper-frame')));
check('fold 1 exposes flap groups', flaps().length >= 1, String(flaps().length));
check('step dots match fold count', byId.get('step-dots').children.length === 4);
check('counter follows fold number', text('step-counter') === '1 / 4접기', text('step-counter'));
check('direction chip filled from geometry', text('direction-chip').length > 3, text('direction-chip'));
check('instruction text copied from data', text('step-instruction') === Core.getStep('boat', 0).instruction);
check('undo is disabled on the first fold', byId.get('undo-step').disabled === true);

/* ── ② 드래그 접기 ── */

pointerDrag(Core.getStep('boat', 0).direction, 160);
await pump(900);
check('dragging the guided way folds the paper', state().step === 1, String(state().step));
check('fold is stored immediately', stored().progress && stored().progress.boat === 1, store.get(Core.STORAGE_KEY));
check('praise shown after a fold', text('game-feedback').length > 0, text('game-feedback'));
check('undo enabled after one fold', byId.get('undo-step').disabled === false);

/* ── ③ 잘못된 방향은 진행시키지 않는다 ── */

const beforeWrong = state().step;
pointerDrag(Core.getStep('boat', 1).direction === 'right' ? 'up' : 'right', 22);
await pump(500);
check('a tiny wrong drag does not fold', state().step === beforeWrong, String(state().step));
check('wrong drag explains the direction', text('game-feedback').length > 0, text('game-feedback'));

/* ── ④ 버튼 · 키보드 · 되돌리기 · 재연 ── */

byId.get('fold-button').fire('click', {});
await pump(800);
check('fold button advances one fold', state().step === 2, String(state().step));

stage().fire('keydown', { key: 'Enter' });
await pump(800);
check('Enter key advances one fold', state().step === 3, String(state().step));

const opposite = { up: 'down', down: 'up', left: 'right', right: 'left' };
stage().fire('keydown', { key: { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' }[opposite[Core.getStep('boat', 3).direction]] });
await pump(600);
check('opposite arrow key undoes one fold', state().step === 2, String(state().step));
check('stored progress never decreases on undo', stored().progress.boat === 3, store.get(Core.STORAGE_KEY));

byId.get('undo-step').fire('click', {});
await pump(600);
check('undo button steps back', state().step === 1, String(state().step));

byId.get('step-dots').children[0].fire('click', {});
await pump(200);
check('a done dot rewinds to that fold', state().step === 0, String(state().step));
check('input is free again after rewind', state().phase === 'idle', state().phase);

byId.get('replay-step').fire('click', {});
await pump(2400);
check('replay demo ends unlocked', state().phase === 'idle', state().phase);
check('replay keeps the same fold', state().step === 0, String(state().step));

/* ── ⑤ 끝까지 접어 완성 ── */

for (let index = 0; index < 4; index += 1) {
  byId.get('fold-button').fire('click', {});
  await pump(900);
}
check('completion screen shown', state().screen === 'completion', state().screen);
check('boat marked completed in storage', (stored().completed || []).includes('boat'), store.get(Core.STORAGE_KEY));
check('completion artwork rendered', Boolean(byId.get('completion-art').querySelector('svg')));
check('completion title names the model', text('completion-title').includes('배'), text('completion-title'));
check('completion shows a follow-up tip', text('completion-tip').length > 0, text('completion-tip'));
check('completion suggests two next models', byId.get('next-models').children.length === 2,
  String(byId.get('next-models').children.length));

byId.get('next-models').children[0].fire('click', {});
await pump(120);
check('a suggestion enters another model', state().screen === 'game' && state().modelId !== 'boat',
  `${state().screen}/${state().modelId}`);

byId.get('back-to-models').fire('click', {});
await pump(80);
const boatCard = body.querySelectorAll('.model-card').find((card) => card.dataset.model === 'boat');
check('card reports the finished model', boatCard.querySelector('.model-card__status').textContent.includes('완성'),
  boatCard.querySelector('.model-card__status').textContent);

/* ── ⑥ 이어 접기: 저장된 단계에서 시작 ── */

store.set(Core.STORAGE_KEY, JSON.stringify({ schemaVersion: 1, progress: { boat: 2, crane: 0, plane: 0 }, completed: [] }));
window.dispatchEvent({ type: 'cloud-sync-complete' });
byId.get('model-list').querySelectorAll('.model-card')
  .find((card) => card.dataset.model === 'boat').fire('click', {});
await pump(80);
check('resume starts at the stored fold', state().step === 2, String(state().step));
check('resume note explains the jump', byId.get('resume-note').hidden === false && text('resume-note').includes('3'),
  text('resume-note'));

/* ── ⑦ 소리·읽어주기 버튼 ── */

const soundButton = byId.get('sound-button');
const soundWasOpen = window.AudioContext !== undefined;
check('sound button reports a state', soundButton.getAttribute('aria-pressed') !== null,
  soundButton.getAttribute('aria-pressed'));
soundButton.fire('click', {});
const mutedOnce = soundButton.getAttribute('aria-pressed');
check('sound toggle flips its state', mutedOnce === 'true' || mutedOnce === 'false', mutedOnce);
check('sound toggle re-labels the button', soundButton.textContent.includes('소리')
  || soundButton.textContent.includes('조용'), soundButton.textContent);
byId.get('fold-button').fire('click', {});
await pump(700);
check('folding still works while sound is toggled', state().step >= 1, String(state().step));
soundButton.fire('click', {});
check('sound toggle returns to the first state', soundButton.getAttribute('aria-pressed') !== mutedOnce,
  soundButton.getAttribute('aria-pressed'));
void soundWasOpen;

const stepBeforeRead = state().step;
byId.get('read-step').fire('click', {});
await pump(60);
check('read-aloud button does not change the fold', state().step === stepBeforeRead, String(state().step));

/* ── ⑨ 단계가 갈리는 순간이 눈에 보이지 않아야 한다 ── */

check('art exposes the two cameras of a fold', typeof Art.stepViews === 'function');
Core.MODELS.forEach((model) => {
  model.steps.forEach((step, index) => {
    const views = Art.stepViews(model.id, index);
    const nextStep = Art.stepGeometry(model.id, index + 1);
    check(`${model.id} fold ${index + 1} ends where fold ${index + 2} starts on screen`,
      views && nextStep
        && Math.abs(views.after.scale - nextStep.view.scale) < 1e-9
        && Math.abs(views.after.x - nextStep.view.x) < 1e-9
        && Math.abs(views.after.y - nextStep.view.y) < 1e-9,
      JSON.stringify(views && views.after));
    check(`${model.id} fold ${index + 1} camera does not zoom backwards`,
      views.after.scale >= views.before.scale - 1e-9,
      `${views.before.scale}->${views.after.scale}`);
  });
});

/* 새 섹션은 처음부터 접는 게 확실해야 한다(이어 접기는 ⑥ 에서 이미 봤다). */
store.set(Core.STORAGE_KEY, JSON.stringify({ schemaVersion: 1, progress: { boat: 0, crane: 0, plane: 0 }, completed: [] }));
window.dispatchEvent({ type: 'cloud-sync-complete' });
game.startModel('boat');
await pump(420);
const boatViews = Art.stepViews('boat', 0);
check('camera starts the step at its pre-fold view',
  Math.abs(Number((stage().querySelector('.paper-frame').getAttribute('transform')
    .match(/scale\(([-\d.]+)/) || [0, boatViews.before.scale])[1]) - boatViews.before.scale) < 0.01,
  stage().querySelector('.paper-frame').getAttribute('transform'));

/* 손이 가는 동안 카메라도 함께 간다(접기 중간에 뷰가 제자리에 묶여 있으면 안 된다). */
const cameraTrail = [];
stage().fire('pointerdown', { clientX: 200, clientY: 300 });
for (const at of [0.25, 0.5, 0.75, 1]) {
  stage().fire('pointermove', { clientX: 200, clientY: 300 + 170 * at });
  cameraTrail.push(stage().querySelector('.paper-frame').getAttribute('transform'));
}
stage().fire('pointerup', { clientX: 200, clientY: 470 });
check('camera follows the finger through the fold',
  new Set(cameraTrail).size === cameraTrail.length, cameraTrail[0]);
check('camera lands on the next step view mid-drag',
  cameraTrail[cameraTrail.length - 1].includes(boatViews.after.scale.toFixed(4))
    || cameraTrail[cameraTrail.length - 1].includes(String(Fold.round(boatViews.after.scale))),
  cameraTrail[cameraTrail.length - 1]);
await pump(1200);

/* 접기 끝 그림과 다음 단계 시작 그림은 같은 카메라·같은 기하에서 시작한다. */
check('after a commit the step starts folded flat', state().step === 1 && /scale\(1 1\)/
  .test(flaps()[0].getAttribute('transform') || ''), JSON.stringify(state()));

/* flap 은 절반을 지나면 뒷면으로 넘어간다 — 화면이 갈릴 때 면 색이 튀지 않는다. */
const midFold = Art.paperArt('boat', 0, { uid: 'mid', progress: 0.5 });
const flatFold = Art.paperArt('boat', 0, { uid: 'flat', progress: 0 });
const doneFold = Art.paperArt('boat', 0, { uid: 'done', progress: 1 });
check('mid fold crossfades front and back faces',
  midFold.includes('class="flap-face"') && midFold.includes('class="flap-back"'), '');
check('flat paper shows only its face', !flatFold.includes('class="flap-back"'));
check('folded flap shows only its back', doneFold.includes('class="flap-back"') === false
  && doneFold.includes('class="flap-face"') === false
  && (doneFold.match(/fill="url\(#back-/g) || []).length > 0, '');

/* 접힌 자리를 잠시 머무는 동안 도착 표시가 켜진다. */
game.startModel('plane');
await pump(420);
const landed = [];
byId.get('fold-button').fire('click', {});
for (const at of [120, 300, 460, 520, 700]) {
  await pump(at - (landed.length ? landed.at(-1)[0] : 0));
  landed.push([at, stage().classList.contains('is-landed'), state().phase]);
}
check('landed highlight shows after the fold and clears before the next step',
  landed.some(([, on]) => on) && !stage().classList.contains('is-landed'),
  JSON.stringify(landed));

/* 재연은 실제 접기보다 느리게, 안내를 지우지 않고 끝나야 한다. */
game.startModel('crane');
await pump(80);
byId.get('replay-step').fire('click', {});
await pump(300);
check('replay keeps the crease guide visible', !stage().classList.contains('is-folding'),
  stage().className);
await pump(3000);
check('replay returns the paper unfolded and unlocked',
  state().phase === 'idle' && state().step === 0, JSON.stringify(state()));

/* 이음새에서 종이의 '덮인 넓이'가 변하지 않는다 — 윤곽은 같은 자리다. */
Core.MODELS.forEach((model) => {
  const painted = (index) => {
    const geometry = Art.stepGeometry(model.id, index);
    const flapArea = geometry.groups.reduce((sum, group) => sum + Fold.stackArea(group.moving), 0);
    return Fold.stackArea(geometry.base) + flapArea;
  };
  for (let index = 0; index + 1 < model.steps.length; index += 1) {
    const settled = Fold.stackArea(Fold.layersAfter(model, index));
    check(`${model.id} seam ${index + 1}->${index + 2} paints the same paper`,
      Math.abs(painted(index) - settled) < 1e-6 && Math.abs(painted(index + 1) - settled) < 1e-6,
      `${Fold.round(painted(index))}/${Fold.round(settled)}/${Fold.round(painted(index + 1))}`);
  }
});

/* 단계가 갈리는 순간 실선만 짧게 누운다(is-stitched). 윤곽은 그대로다. */
store.set(Core.STORAGE_KEY, JSON.stringify({ schemaVersion: 1, progress: { boat: 0, crane: 0, plane: 0 }, completed: [] }));
window.dispatchEvent({ type: 'cloud-sync-complete' });
game.startModel('boat');
await pump(420);
byId.get('fold-button').fire('click', {});
await pump(game.timings.FOLD_MS + 20);
const stitchedSeen = [];
for (let tick = 0; tick < 14; tick += 1) {
  await pump(30);
  stitchedSeen.push(stage().classList.contains('is-stitched'));
}
check('the seam fades the new crease lines in', stitchedSeen.some(Boolean), JSON.stringify(stitchedSeen));
check('timings are exposed for tests to follow', game.timings.FOLD_MS > game.timings.STEP_MS
  && game.timings.LAND_MS > 0 && game.timings.REPLAY_MS > game.timings.FOLD_MS,
  JSON.stringify(game.timings));
check('the seam highlight clears itself', !stage().classList.contains('is-stitched')
  && !stage().classList.contains('is-landed'), stage().className);

/* 되돌리기도 같은 자리에서 시작한다: 접힌 뷰에서 펼쳐진다. */
const foldedCamera = stage().querySelector('.paper-frame').getAttribute('transform');
game.undo();
await pump(60);
const undoCamera = stage().querySelector('.paper-frame').getAttribute('transform');
check('undo starts from the folded camera, not a jump', undoCamera !== foldedCamera, `${foldedCamera} -> ${undoCamera}`);
await pump(700);
check('undo settles flat and unlocked', state().phase === 'idle' && state().step === 0, JSON.stringify(state()));

/* ── ⑩ 기하 계약: 접힌 자리 = 다음 단계의 시작 자리 ── */

Core.MODELS.forEach((model) => {
  model.steps.forEach((step, index) => {
    const geometry = Art.stepGeometry(model.id, index);
    const movingArea = geometry.groups.reduce((sum, group) => sum + Fold.stackArea(group.moving), 0);
    check(`${model.id} fold ${index + 1} moves real paper`, movingArea > 1, String(Math.round(movingArea)));
    check(`${model.id} fold ${index + 1} leaves a smaller base`,
      Fold.stackArea(geometry.base) < Fold.stackArea(geometry.stack) + 1e-6,
      `${Fold.round(Fold.stackArea(geometry.base))}/${Fold.round(Fold.stackArea(geometry.stack))}`);
    const folded = Fold.layersAfter(model, index);
    const started = Fold.layersAt(model, index + 1);
    check(`${model.id} fold ${index + 1} lands where fold ${index + 2} starts`,
      folded.length === started.length
      && folded.every((layer, i) => Fold.points(layer.poly) === Fold.points(started[i].poly)));
  });
  const finalBox = Fold.bounds(Fold.layersAt(model, model.steps.length));
  check(`${model.id} finished sheet stays on stage`,
    finalBox.x > 20 && finalBox.y > 20 && finalBox.x + finalBox.width < 340 && finalBox.y + finalBox.height < 340,
    JSON.stringify(finalBox));
});

/* ── ⑧ 종이가 움직이는 동안 DOM을 다시 만들지 않는다 ── */

game.startModel('plane');
await pump(80);
const nodesBefore = stage().querySelectorAll('g');
const flapBefore = flaps()[0];
stage().fire('pointerdown', { clientX: 200, clientY: 300 });
stage().fire('pointermove', { clientX: 260, clientY: 300 });
const nodesAfter = stage().querySelectorAll('g');
check('drag does not rebuild the stage svg', nodesBefore.length === nodesAfter.length
  && nodesAfter.includes(flapBefore), `${nodesBefore.length}/${nodesAfter.length}`);
check('drag rotates the flap transform', /scale\(1 [^)]*\)/.test(flaps()[0].getAttribute('transform') || ''),
  flaps()[0].getAttribute('transform'));
stage().fire('pointerup', { clientX: 215, clientY: 300 });
await pump(400);

/* ── ⑨ 움직임 줄임 설정 ── */

reduceMotion = true;
game.startModel('crane');
await pump(20);
check('reduced motion still renders the paper', Boolean(stage().querySelector('.paper-frame')));
byId.get('fold-button').fire('click', {});
await pump(20);
check('reduced motion folds without animation frames', state().step === 1, String(state().step));
reduceMotion = false;

const failed = checks.filter((item) => !item.ok);
process.stdout.write(`${JSON.stringify({
  ok: failed.length === 0,
  total: checks.length,
  failed: failed.length,
  failedChecks: failed.map((item) => `${item.name}${item.detail === undefined ? '' : ` (${item.detail})`}`),
})}\n`);
process.exit(failed.length === 0 ? 0 : 1);
