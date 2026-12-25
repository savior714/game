/* Origami page controller: screens, fold engine, feedback, celebration. */
(() => {
  const Core = window.OrigamiCore;
  const Art = window.OrigamiArt;
  if (!Core) throw new Error('OrigamiCore must be loaded before origami.js');
  if (!Art) throw new Error('OrigamiArt must be loaded before origami.js');
  const Sound = window.OrigamiAudio || {
    fold() {}, success() {}, complete() {}, error() {}, click() {},
    unlock() {}, setMuted() { return false; }, isMuted() { return false; },
  };

  const byId = (id) => document.getElementById(id);
  const screens = {
    models: byId('model-screen'),
    game: byId('game-screen'),
    completion: byId('completion-screen'),
  };
  const modelList = byId('model-list');
  const paperStage = byId('paper-stage');
  const foldButton = byId('fold-button');
  const replayButton = byId('replay-step');
  const feedback = byId('game-feedback');
  const progressBar = document.querySelector('.origami-progress');
  const progressFill = byId('progress-fill');
  const stepTitle = byId('step-title');
  const stepDots = byId('step-dots');
  const directionChip = byId('direction-chip');
  const soundButton = byId('sound-button');
  const readButton = byId('read-step');
  const confettiCanvas = byId('confetti');

  const DRAG_FULL_DISTANCE = 110;
  const DRAG_COMPLETE_THRESHOLD = 0.35;
  const TAP_DISTANCE = 18;
  const DIRECTION_ARROW = Object.freeze({
    up: '↑', down: '↓', left: '←', right: '→',
  });
  const DIRECTION_PHRASE = Object.freeze({
    up: '위로', down: '아래로', left: '왼쪽으로', right: '오른쪽으로',
  });

  let saved = Core.emptyProgress();
  let currentModel = null;
  let currentStep = 0;
  let drag = null;
  let animating = false;
  let queuedFolds = 0;
  let flapScale = 1;
  let replayTimer = null;
  let praiseIndex = 0;
  let initialized = false;

  function reducedMotion() {
    return typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function readProgress() {
    try {
      const raw = window.localStorage.getItem(Core.STORAGE_KEY);
      return Core.normalizeProgress(raw ? JSON.parse(raw) : null);
    } catch (_error) {
      return Core.emptyProgress();
    }
  }

  function persistProgress() {
    const timestamp = Date.now();
    saved = Core.normalizeProgress({ ...saved, _updated_at: timestamp });
    try {
      window.localStorage.setItem(Core.STORAGE_KEY, JSON.stringify(saved));
    } catch (_error) {
      if (feedback) feedback.textContent = '이번에는 저장할 수 없지만 계속 접을 수 있어요.';
    }
    if (window.SyncEngine && typeof window.SyncEngine.pushStats === 'function') {
      window.SyncEngine.pushStats(Core.STORAGE_KEY, saved);
    }
    window.dispatchEvent(new CustomEvent('origami-progress-saved', {
      detail: { storageKey: Core.STORAGE_KEY, progress: saved },
    }));
  }

  function showScreen(name) {
    Object.entries(screens).forEach(([screenName, element]) => {
      if (element) element.hidden = screenName !== name;
    });
    document.body.dataset.screen = name;
  }

  function nextPraise() {
    const line = Core.PRAISE[praiseIndex % Core.PRAISE.length];
    praiseIndex += 1;
    return line;
  }

  function vibrate(pattern) {
    try {
      if (navigator && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch (_error) {
      /* vibration is decorative */
    }
  }

  /* ── Model selection ─────────────────────────────────────────── */

  function renderModelList() {
    if (!modelList) return;
    modelList.replaceChildren();
    Core.MODELS.forEach((model) => {
      const count = saved.progress[model.id] || 0;
      const complete = saved.completed.includes(model.id);
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `model-card model-card--${model.id}`;
      card.dataset.model = model.id;
      card.setAttribute('aria-label', `${model.name} 도안 ${complete ? '다시 접기' : count > 0 ? '이어하기' : '시작하기'}`);

      const art = document.createElement('span');
      art.className = 'model-card__art';
      art.setAttribute('aria-hidden', 'true');
      art.innerHTML = Art.finalArt(model.id, { uid: `card-${model.id}` });

      const copy = document.createElement('span');
      copy.className = 'model-card__copy';
      const emoji = document.createElement('span');
      emoji.className = 'model-card__emoji';
      emoji.setAttribute('aria-hidden', 'true');
      emoji.textContent = model.emoji;
      const name = document.createElement('strong');
      name.textContent = model.name;
      copy.append(emoji, name);

      const description = document.createElement('span');
      description.className = 'model-card__description';
      description.textContent = model.description;

      const dots = document.createElement('span');
      dots.className = 'model-card__dots';
      dots.setAttribute('aria-hidden', 'true');
      model.steps.forEach((_step, index) => {
        const dot = document.createElement('span');
        dot.className = `model-card__dot${index < count ? ' is-filled' : ''}`;
        dots.append(dot);
      });

      const status = document.createElement('span');
      status.className = `model-card__status${complete ? ' is-complete' : ''}`;
      status.textContent = complete
        ? '완성했어요 · 다시 접기'
        : count > 0
          ? `이어하기 · ${count} / ${model.steps.length}`
          : '시작하기';

      card.append(art, copy, description, dots, status);
      card.addEventListener('click', () => {
        Sound.click();
        startModel(model.id);
      });
      modelList.append(card);
    });
  }

  function startModel(modelId) {
    const model = Core.getModel(modelId);
    if (!model) return;
    currentModel = model;
    queuedFolds = 0;
    const complete = saved.completed.includes(model.id);
    currentStep = complete
      ? 0
      : Math.min(saved.progress[model.id] || 0, model.steps.length - 1);
    renderGame();
  }

  /* ── Game screen ─────────────────────────────────────────────── */

  function renderStepDots(total, current) {
    if (!stepDots) return;
    stepDots.replaceChildren();
    for (let index = 0; index < total; index += 1) {
      const dot = document.createElement('span');
      dot.className = 'step-dot'
        + (index < current ? ' is-done' : '')
        + (index === current ? ' is-current' : '');
      stepDots.append(dot);
    }
  }

  function renderGame() {
    if (!currentModel) return;
    const step = currentModel.steps[currentStep];
    if (!step) return;
    showScreen('game');
    byId('model-name').textContent = `${currentModel.name} 도안`;
    stepTitle.textContent = step.title;
    byId('step-instruction').textContent = step.instruction;
    byId('step-hint').textContent = step.hint;
    byId('step-counter').textContent = `${currentStep + 1} / ${currentModel.steps.length}단계`;
    renderStepDots(currentModel.steps.length, currentStep);
    if (directionChip) {
      directionChip.textContent = `${DIRECTION_ARROW[step.direction] || '↑'} ${DIRECTION_PHRASE[step.direction] || ''} 밀어요`;
    }
    flapScale = 1;
    paperStage.innerHTML = Art.paperArt(currentModel.id, currentStep, {
      uid: `stage-${currentModel.id}-${currentStep}`,
    });
    paperStage.setAttribute('aria-label', `${currentModel.name} ${step.title}. 드래그하거나 Enter 키를 눌러 주세요.`);
    paperStage.dataset.model = currentModel.id;
    paperStage.dataset.step = String(currentStep);
    feedback.textContent = '';
    const percentage = (currentStep / currentModel.steps.length) * 100;
    progressFill.style.width = `${percentage}%`;
    progressBar.setAttribute('aria-valuemax', String(currentModel.steps.length));
    progressBar.setAttribute('aria-valuenow', String(currentStep));
  }

  function renderCompletion() {
    if (!currentModel) return;
    showScreen('completion');
    byId('completion-art').innerHTML = Art.finalArt(currentModel.id, {
      uid: `done-${currentModel.id}`,
    });
    byId('completion-title').textContent = `${currentModel.name} 완성!`;
    byId('completion-message').textContent = currentModel.completion;
    byId('completion-progress').textContent = `${currentModel.steps.length}단계를 모두 접었어요.`;
    progressFill.style.width = '100%';
    progressBar.setAttribute('aria-valuenow', String(currentModel.steps.length));
    Sound.complete();
    vibrate([30, 40, 30]);
    celebrate([currentModel.color, currentModel.accent, currentModel.dark, '#ffffff']);
  }

  /* ── Fold engine ─────────────────────────────────────────────── */

  function flapElements() {
    const flap = paperStage.querySelector('.flap');
    const shade = paperStage.querySelector('.flap-shade');
    return { flap, shade };
  }

  function applyFlapScale(scale) {
    flapScale = scale;
    const { flap, shade } = flapElements();
    if (!flap) return;
    const mode = flap.dataset.flapMode || '';
    const transform = Art.flapTransform(mode, scale);
    if (transform) {
      flap.setAttribute('transform', transform);
    } else {
      flap.removeAttribute('transform');
    }
    if (shade) {
      shade.setAttribute('opacity', String(Math.max(0, Math.min(1, 1 - scale)) * 0.25));
    }
  }

  function animateFlap(fromScale, toScale, duration) {
    return new Promise((resolve) => {
      if (reducedMotion() || duration <= 0) {
        applyFlapScale(toScale);
        resolve();
        return;
      }
      const startedAt = performance.now();
      function frame(now) {
        const t = Math.min(1, (now - startedAt) / duration);
        const eased = 1 - (1 - t) ** 3;
        applyFlapScale(fromScale + (toScale - fromScale) * eased);
        if (t < 1) {
          requestAnimationFrame(frame);
        } else {
          resolve();
        }
      }
      requestAnimationFrame(frame);
    });
  }

  function advanceFold() {
    if (!currentModel || animating || currentStep >= currentModel.steps.length) return;
    const nextStep = currentStep + 1;
    saved = Core.recordFold(saved, currentModel.id, nextStep, Date.now());
    persistProgress();
    Sound.success();
    vibrate(15);
    if (nextStep >= currentModel.steps.length) {
      currentStep = currentModel.steps.length;
      renderCompletion();
      return;
    }
    currentStep = nextStep;
    renderGame();
    feedback.textContent = nextPraise();
    stepTitle.focus({ preventScroll: true });
  }

  async function completeFold(fromScale) {
    if (!currentModel || currentStep >= currentModel.steps.length) return;
    if (animating) {
      // Keep every explicit tap/keyboard request in order, including rapid
      // taps while the previous paper flap is still moving.
      queuedFolds += 1;
      return;
    }
    const model = currentModel;
    const stepIndex = currentStep;
    animating = true;
    Sound.fold();
    await animateFlap(fromScale, 0, 280);
    if (currentModel !== model || currentStep !== stepIndex) {
      animating = false;
      queuedFolds = 0;
      return;
    }
    animating = false;
    advanceFold();
    if (queuedFolds > 0 && currentModel && currentStep < currentModel.steps.length) {
      queuedFolds -= 1;
      void completeFold(1);
    } else {
      queuedFolds = 0;
    }
  }

  async function springBack(fromScale) {
    if (animating) return;
    animating = true;
    await animateFlap(fromScale, 1, 220);
    animating = false;
  }

  function dragProgress(event) {
    if (!drag || !currentModel) return null;
    const step = currentModel.steps[currentStep];
    if (!step) return null;
    const direction = Core.DIRECTIONS[step.direction] || Core.DIRECTIONS.up;
    const deltaX = event.clientX - drag.x;
    const deltaY = event.clientY - drag.y;
    const dot = deltaX * direction.x + deltaY * direction.y;
    const distance = Math.hypot(deltaX, deltaY);
    const progress = Math.max(0, Math.min(1, dot / DRAG_FULL_DISTANCE));
    return { distance, progress };
  }

  function onPointerDown(event) {
    if (animating || !currentModel || currentStep >= currentModel.steps.length) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    paperStage.classList.add('is-dragging');
    Sound.unlock();
    if (typeof paperStage.setPointerCapture === 'function') {
      try { paperStage.setPointerCapture(event.pointerId); } catch (_error) { /* ignore */ }
    }
  }

  function onPointerMove(event) {
    if (!drag || event.pointerId !== drag.id) return;
    const result = dragProgress(event);
    if (!result) return;
    if (result.progress > 0.02) {
      applyFlapScale(1 - result.progress);
    }
  }

  function onPointerUp(event) {
    if (!drag || event.pointerId !== drag.id || !currentModel) return;
    const result = dragProgress(event);
    const step = currentModel.steps[currentStep];
    const direction = Core.DIRECTIONS[step.direction] || Core.DIRECTIONS.up;
    drag = null;
    paperStage.classList.remove('is-dragging');
    if (typeof paperStage.hasPointerCapture === 'function'
      && paperStage.hasPointerCapture(event.pointerId)) {
      try { paperStage.releasePointerCapture(event.pointerId); } catch (_error) { /* ignore */ }
    }
    if (!result) return;
    if (result.distance < TAP_DISTANCE) {
      completeFold(1);
    } else if (result.progress >= DRAG_COMPLETE_THRESHOLD) {
      completeFold(1 - result.progress);
    } else {
      springBack(1 - result.progress);
      Sound.error();
      feedback.textContent = `${step.instruction} ${direction.label} 방향으로 밀어 보세요.`;
    }
  }

  function onPointerCancel() {
    if (!drag) return;
    const fromScale = flapScale;
    drag = null;
    paperStage.classList.remove('is-dragging');
    springBack(fromScale);
  }

  function onStageKeydown(event) {
    if (event.target !== paperStage || !currentModel) return;
    const step = currentModel.steps[currentStep];
    if (!step) return;
    const arrowMap = {
      ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
    };
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      completeFold(1);
    } else if (arrowMap[event.key] === step.direction) {
      event.preventDefault();
      completeFold(1);
    }
  }

  /* ── Replay, navigation, celebration ─────────────────────────── */

  function replayStep() {
    if (!currentModel?.steps[currentStep]) return;
    window.clearTimeout(replayTimer);
    paperStage.classList.remove('is-replaying');
    paperStage.getBoundingClientRect();
    paperStage.classList.add('is-replaying');
    Sound.click();
    feedback.textContent = `${currentModel.steps[currentStep].title}을 다시 볼게요.`;
    replayTimer = window.setTimeout(() => {
      paperStage.classList.remove('is-replaying');
    }, 1400);
  }

  function backToModels() {
    currentModel = null;
    currentStep = 0;
    drag = null;
    queuedFolds = 0;
    renderModelList();
    showScreen('models');
  }

  function celebrate(colors) {
    if (reducedMotion() || !confettiCanvas || !confettiCanvas.getContext) return;
    const ctx = confettiCanvas.getContext('2d');
    if (!ctx) return;
    const width = window.innerWidth;
    const height = window.innerHeight;
    confettiCanvas.width = width;
    confettiCanvas.height = height;
    const palette = colors.filter(Boolean);
    const particles = Array.from({ length: 90 }, () => ({
      x: Math.random() * width,
      y: -20 - Math.random() * height * 0.35,
      vx: (Math.random() - 0.5) * 2.2,
      vy: 2 + Math.random() * 3.2,
      size: 5 + Math.random() * 6,
      color: palette[Math.floor(Math.random() * palette.length)],
      rotation: Math.random() * Math.PI,
      spin: (Math.random() - 0.5) * 0.22,
    }));
    const startedAt = performance.now();
    function frame(now) {
      const elapsed = now - startedAt;
      ctx.clearRect(0, 0, width, height);
      ctx.globalAlpha = elapsed > 2200 ? Math.max(0, 1 - (elapsed - 2200) / 400) : 1;
      particles.forEach((particle) => {
        particle.x += particle.vx;
        particle.y += particle.vy;
        particle.rotation += particle.spin;
        ctx.save();
        ctx.translate(particle.x, particle.y);
        ctx.rotate(particle.rotation);
        ctx.fillStyle = particle.color;
        ctx.fillRect(-particle.size / 2, -particle.size / 2, particle.size, particle.size * 0.62);
        ctx.restore();
      });
      if (elapsed < 2600) {
        requestAnimationFrame(frame);
      } else {
        ctx.clearRect(0, 0, width, height);
      }
    }
    requestAnimationFrame(frame);
  }

  /* ── Sound toggle + read aloud ───────────────────────────────── */

  function renderSoundButton() {
    if (!soundButton) return;
    const muted = Sound.isMuted();
    soundButton.setAttribute('aria-pressed', String(!muted));
    soundButton.setAttribute('aria-label', muted ? '효과음 켜기' : '효과음 끄기');
    soundButton.textContent = muted ? '🔇 조용히' : '🔊 소리';
  }

  function toggleSound() {
    Sound.setMuted(!Sound.isMuted());
    renderSoundButton();
    if (!Sound.isMuted()) Sound.click();
  }

  function bindReadAloud() {
    if (!readButton) return;
    const readText = () => {
      if (!currentModel?.steps[currentStep]) return '';
      const step = currentModel.steps[currentStep];
      return `${step.title} ${step.instruction}`;
    };
    if (window.AidenReadAloud && typeof window.AidenReadAloud.bindReadButton === 'function') {
      window.AidenReadAloud.bindReadButton(readButton, readText);
    } else {
      readButton.addEventListener('click', () => {
        try {
          if ('speechSynthesis' in window) {
            window.speechSynthesis.cancel();
            const utterance = new SpeechSynthesisUtterance(readText());
            utterance.lang = 'ko-KR';
            window.speechSynthesis.speak(utterance);
          }
        } catch (_error) {
          /* speech is optional */
        }
      });
    }
  }

  /* ── Events + init ───────────────────────────────────────────── */

  function bindEvents() {
    byId('back-to-models').addEventListener('click', () => {
      Sound.click();
      backToModels();
    });
    byId('choose-another').addEventListener('click', () => {
      Sound.click();
      backToModels();
    });
    byId('replay-model').addEventListener('click', () => {
      if (!currentModel) return;
      Sound.click();
      currentStep = 0;
      renderGame();
    });
    foldButton.addEventListener('click', () => completeFold(1));
    replayButton.addEventListener('click', replayStep);
    if (soundButton) soundButton.addEventListener('click', toggleSound);
    bindReadAloud();
    paperStage.addEventListener('pointerdown', onPointerDown);
    paperStage.addEventListener('pointermove', onPointerMove);
    paperStage.addEventListener('pointerup', onPointerUp);
    paperStage.addEventListener('pointercancel', onPointerCancel);
    paperStage.addEventListener('keydown', onStageKeydown);
    window.addEventListener('cloud-sync-complete', () => {
      saved = readProgress();
      renderModelList();
    });
  }

  function init() {
    if (initialized) return;
    initialized = true;
    saved = readProgress();
    bindEvents();
    renderModelList();
    renderSoundButton();
    showScreen('models');
    window.OrigamiGame = Object.freeze({
      storageKey: Core.STORAGE_KEY,
      startModel,
      fold: advanceFold,
      replayStep,
      getState() {
        return {
          screen: document.body.dataset.screen,
          modelId: currentModel ? currentModel.id : null,
          step: currentStep,
          progress: Core.normalizeProgress(saved),
        };
      },
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
