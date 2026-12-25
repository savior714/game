/* Origami page interactions and SVG paper artwork. */
(() => {
  const Core = window.OrigamiCore;
  if (!Core) throw new Error('OrigamiCore must be loaded before origami.js');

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

  let saved = Core.emptyProgress();
  let currentModel = null;
  let currentStep = 0;
  let drag = null;
  let replayTimer = null;
  let initialized = false;

  const PALETTES = {
    boat: { main: '#62c4e8', light: '#e2f7ff', dark: '#247ea8', accent: '#fff4c7' },
    crane: { main: '#f39ab7', light: '#fff0f5', dark: '#b85c7d', accent: '#fff4c7' },
    plane: { main: '#f4c85a', light: '#fff8dc', dark: '#a97618', accent: '#ef8f68' },
  };

  function shapeSet(modelId, palette) {
    const stroke = `stroke="${palette.dark}" stroke-width="5" stroke-linejoin="round"`;
    const fineStroke = `stroke="${palette.dark}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"`;
    if (modelId === 'boat') {
      return [
        `<rect x="90" y="65" width="180" height="180" rx="10" fill="${palette.light}" ${stroke}/><path d="M108 85H252" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".75"/>`,
        `<polygon points="90,65 270,65 270,245" fill="${palette.main}" ${stroke}/><path d="M90 65L270 245" ${fineStroke} opacity=".45"/>`,
        `<polygon points="90,65 270,65 225,245 135,245" fill="${palette.main}" ${stroke}/><path d="M135 245L180 65L225 245" ${fineStroke} opacity=".5"/>`,
        `<path d="M75 220H285L245 275H115Z" fill="${palette.main}" ${stroke}/><path d="M180 90V220" ${fineStroke}/><path d="M180 105L250 200H180Z" fill="${palette.accent}" ${stroke}/><path d="M180 120L115 200H180Z" fill="${palette.light}" ${stroke}/>` ,
        `<path d="M70 220H290L250 278H110Z" fill="${palette.main}" ${stroke}/><path d="M180 72V220" ${fineStroke}/><path d="M180 88L265 202H180Z" fill="${palette.accent}" ${stroke}/><path d="M180 110L105 202H180Z" fill="${palette.light}" ${stroke}/><path d="M48 302Q105 278 162 302T276 302T340 302" fill="none" stroke="#62c4e8" stroke-width="7" stroke-linecap="round" opacity=".65"/>`,
      ];
    }
    if (modelId === 'crane') {
      return [
        `<rect x="90" y="65" width="180" height="180" rx="10" fill="${palette.light}" ${stroke}/><path d="M108 85H252" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".75"/>`,
        `<polygon points="90,65 270,65 90,245" fill="${palette.main}" ${stroke}/><path d="M90 65L270 245" ${fineStroke} opacity=".45"/>`,
        `<polygon points="180,55 285,160 180,265 75,160" fill="${palette.main}" ${stroke}/><path d="M180 55V265M75 160H285" ${fineStroke} opacity=".4"/>`,
        `<path d="M180 65L275 155L180 255L85 155Z" fill="${palette.main}" ${stroke}/><path d="M180 65L180 255M85 155H275" ${fineStroke} opacity=".45"/><path d="M180 65L225 25L210 85" fill="${palette.accent}" ${stroke}/>` ,
        `<path d="M180 185L65 85L115 225L180 255L245 225L295 85Z" fill="${palette.main}" ${stroke}/><path d="M180 185L125 55L155 215" fill="${palette.light}" ${stroke}/><path d="M180 185L235 55L205 215" fill="${palette.accent}" ${stroke}/><path d="M180 185L180 275" ${fineStroke}/><circle cx="125" cy="58" r="7" fill="${palette.dark}"/>`,
      ];
    }
    return [
      `<rect x="90" y="65" width="180" height="180" rx="10" fill="${palette.light}" ${stroke}/><path d="M108 85H252" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".75"/>`,
      `<polygon points="90,65 270,65 180,245" fill="${palette.main}" ${stroke}/><path d="M90 65L180 245L270 65" ${fineStroke} opacity=".45"/>`,
      `<path d="M180 50L220 250L180 215L140 250Z" fill="${palette.main}" ${stroke}/><path d="M180 50V215" ${fineStroke} opacity=".45"/>`,
      `<path d="M180 70L290 245L180 205L70 245Z" fill="${palette.main}" ${stroke}/><path d="M180 70V205M70 245L180 205L290 245" ${fineStroke} opacity=".5"/><path d="M180 70L205 25L195 90" fill="${palette.accent}" ${stroke}/>` ,
      `<path d="M180 48L218 218L180 190L142 218Z" fill="${palette.main}" ${stroke}/><path d="M180 112L302 252L180 210L58 252Z" fill="${palette.light}" ${stroke}/><path d="M180 112V210M58 252L180 210L302 252" ${fineStroke}/><path d="M180 48L207 20L195 82" fill="${palette.accent}" ${stroke}/><circle cx="180" cy="145" r="7" fill="${palette.accent}"/>`,
    ];
  }

  function guideFor(directionName) {
    const direction = Core.DIRECTIONS[directionName] || Core.DIRECTIONS.up;
    const centerX = 180;
    const centerY = 160;
    const tipX = centerX + direction.x * 92;
    const tipY = centerY + direction.y * 92;
    const baseX = centerX + direction.x * 59;
    const baseY = centerY + direction.y * 59;
    const perpendicularX = -direction.y;
    const perpendicularY = direction.x;
    const head = [
      `${tipX},${tipY}`,
      `${baseX + perpendicularX * 14},${baseY + perpendicularY * 14}`,
      `${baseX - perpendicularX * 14},${baseY - perpendicularY * 14}`,
    ].join(' ');
    const foldLine = direction.x === 0
      ? '<line x1="92" y1="160" x2="268" y2="160" />'
      : '<line x1="180" y1="72" x2="180" y2="248" />';
    return `<g class="fold-guide" fill="none" stroke="#e76f51" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"><g stroke-dasharray="9 10" opacity=".7">${foldLine}</g><line x1="${centerX}" y1="${centerY}" x2="${tipX}" y2="${tipY}"/><polygon points="${head}" fill="#e76f51" stroke="none"/></g>`;
  }

  function paperArt(modelId, stepIndex, showGuide = true) {
    const model = Core.getModel(modelId);
    if (!model) return '';
    const palette = PALETTES[modelId] || PALETTES.boat;
    const index = Math.max(0, Math.min(Number(stepIndex) || 0, model.steps.length));
    const shapes = shapeSet(modelId, palette);
    const shape = shapes[index] || shapes[shapes.length - 1];
    const guide = showGuide && index < model.steps.length
      ? guideFor(model.steps[index].direction)
      : '';
    return `<svg class="origami-art" viewBox="0 0 360 360" aria-hidden="true" focusable="false"><ellipse cx="180" cy="306" rx="112" ry="17" fill="${palette.dark}" opacity=".10"/><g class="paper-shape">${shape}</g>${guide}</svg>`;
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
      element.hidden = screenName !== name;
    });
    document.body.dataset.screen = name;
  }

  function renderModelList() {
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
      art.innerHTML = paperArt(model.id, model.steps.length, false);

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

      const status = document.createElement('span');
      status.className = `model-card__status${complete ? ' is-complete' : ''}`;
      status.textContent = complete
        ? '완성했어요 · 다시 접기'
        : count > 0
          ? `이어하기 · ${count} / ${model.steps.length}`
          : '시작하기';

      card.append(art, copy, description, status);
      card.addEventListener('click', () => startModel(model.id));
      modelList.append(card);
    });
  }

  function startModel(modelId) {
    const model = Core.getModel(modelId);
    if (!model) return;
    currentModel = model;
    const complete = saved.completed.includes(model.id);
    currentStep = complete
      ? 0
      : Math.min(saved.progress[model.id] || 0, model.steps.length - 1);
    renderGame();
  }

  function renderGame() {
    if (!currentModel) return;
    const step = currentModel.steps[currentStep];
    if (!step) return;
    showScreen('game');
    byId('model-name').textContent = `${currentModel.name} 도안`;
    byId('step-title').textContent = step.title;
    byId('step-instruction').textContent = step.instruction;
    byId('step-hint').textContent = step.hint;
    byId('step-counter').textContent = `${currentStep + 1} / ${currentModel.steps.length}단계`;
    paperStage.innerHTML = paperArt(currentModel.id, currentStep);
    paperStage.setAttribute('aria-label', `${currentModel.name} ${step.title}. 드래그하거나 Enter 키를 눌러 주세요.`);
    paperStage.dataset.model = currentModel.id;
    paperStage.dataset.step = String(currentStep);
    feedback.textContent = '';
    const completedFolds = currentStep;
    const percentage = (completedFolds / currentModel.steps.length) * 100;
    progressFill.style.width = `${percentage}%`;
    progressBar.setAttribute('aria-valuemax', String(currentModel.steps.length));
    progressBar.setAttribute('aria-valuenow', String(completedFolds));
  }

  function renderCompletion() {
    if (!currentModel) return;
    showScreen('completion');
    byId('completion-art').innerHTML = paperArt(currentModel.id, currentModel.steps.length, false);
    byId('completion-title').textContent = `${currentModel.name} 완성!`;
    byId('completion-message').textContent = currentModel.completion;
    byId('completion-progress').textContent = `${currentModel.steps.length}단계를 모두 접었어요.`;
    progressFill.style.width = '100%';
    progressBar.setAttribute('aria-valuenow', String(currentModel.steps.length));
  }

  function advanceFold() {
    if (!currentModel || currentStep >= currentModel.steps.length) return;
    const nextStep = currentStep + 1;
    saved = Core.recordFold(saved, currentModel.id, nextStep, Date.now());
    persistProgress();
    if (nextStep >= currentModel.steps.length) {
      currentStep = currentModel.steps.length;
      renderCompletion();
      return;
    }
    currentStep = nextStep;
    renderGame();
    feedback.textContent = '잘 접었어요! 다음 단계로 넘어갔어요.';
    byId('step-title').focus({ preventScroll: true });
  }

  function replayStep() {
    if (!currentModel?.steps[currentStep]) return;
    window.clearTimeout(replayTimer);
    paperStage.classList.remove('is-replaying');
    // Force a reflow so repeated replays restart the guide animation.
    paperStage.getBoundingClientRect();
    paperStage.classList.add('is-replaying');
    feedback.textContent = `${currentModel.steps[currentStep].title}을 다시 볼게요.`;
    replayTimer = window.setTimeout(() => {
      paperStage.classList.remove('is-replaying');
    }, 1400);
  }

  function backToModels() {
    currentModel = null;
    currentStep = 0;
    drag = null;
    renderModelList();
    showScreen('models');
  }

  function resetDragVisual() {
    paperStage.classList.remove('is-dragging');
    const art = paperStage.querySelector('.origami-art');
    if (art) art.style.transform = '';
  }

  function onPointerDown(event) {
    if (event.button !== 0 || !currentModel || currentStep >= currentModel.steps.length) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    paperStage.classList.add('is-dragging');
    if (typeof paperStage.setPointerCapture === 'function') {
      paperStage.setPointerCapture(event.pointerId);
    }
  }

  function onPointerMove(event) {
    if (!drag || event.pointerId !== drag.id) return;
    const deltaX = event.clientX - drag.x;
    const deltaY = event.clientY - drag.y;
    if (Math.hypot(deltaX, deltaY) < 8) return;
    const art = paperStage.querySelector('.origami-art');
    if (art) art.style.transform = `translate(${deltaX * 0.12}px, ${deltaY * 0.12}px)`;
  }

  function onPointerUp(event) {
    if (!drag || event.pointerId !== drag.id || !currentModel) return;
    const deltaX = event.clientX - drag.x;
    const deltaY = event.clientY - drag.y;
    const distance = Math.hypot(deltaX, deltaY);
    const step = currentModel.steps[currentStep];
    const direction = Core.DIRECTIONS[step.direction] || Core.DIRECTIONS.up;
    const dot = deltaX * direction.x + deltaY * direction.y;
    const isTap = distance < 18;
    const isCorrectDrag = distance >= 24 && dot >= distance * 0.35;
    drag = null;
    resetDragVisual();
    if (typeof paperStage.hasPointerCapture === 'function'
      && paperStage.hasPointerCapture(event.pointerId)) {
      paperStage.releasePointerCapture(event.pointerId);
    }
    if (isTap || isCorrectDrag) {
      advanceFold();
    } else {
      feedback.textContent = `${step.instruction} ${direction.label} 방향으로 밀어 보세요.`;
    }
  }

  function onPointerCancel() {
    drag = null;
    resetDragVisual();
  }

  function bindEvents() {
    byId('back-to-models').addEventListener('click', backToModels);
    byId('choose-another').addEventListener('click', backToModels);
    byId('replay-model').addEventListener('click', () => {
      if (!currentModel) return;
      currentStep = 0;
      renderGame();
    });
    foldButton.addEventListener('click', advanceFold);
    replayButton.addEventListener('click', replayStep);
    paperStage.addEventListener('pointerdown', onPointerDown);
    paperStage.addEventListener('pointermove', onPointerMove);
    paperStage.addEventListener('pointerup', onPointerUp);
    paperStage.addEventListener('pointercancel', onPointerCancel);
    paperStage.addEventListener('keydown', (event) => {
      if (event.target !== paperStage || (event.key !== 'Enter' && event.key !== ' ')) return;
      event.preventDefault();
      advanceFold();
    });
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
