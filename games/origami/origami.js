/*
 * Origami page controller — 화면 전환 · 접기 입력 · 피드백 · 축하.
 *
 * 설계를 움직이는 두 가지 규칙:
 *  1. 드래그 도중에는 innerHTML을 한 번도 쓰지 않는다. 단계 SVG는 한 번 그리고,
 *     손이 움직이는 동안에는 flap 그룹의 transform 속성만 바꾼다. (매 프레임
 *     다시 그리는 접근은 태블릿에서 접는 동작이 뚝뚝 끊긴다.)
 *  2. 카메라는 접는 손과 함께 간다. 한 접기의 progress 가 0→1 로 가는 동안 뷰를
 *     '접기 전 상자'에서 '다음 단계가 쓰는 상자'로 보간하므로, 단계가 갈리는
 *     순간에는 이미 종이도 카메라도 제자리다. 그래서 화면 전환이 보이지 않는다.
 *     (접기 끝에서 뷰를 트윙하던 예전 방식은 '다음 화면이 떠지는' 느낌이었다.)
 *  3. flap 은 절반을 지나면 뒷면으로 넘어간다(faceMix). 접기 직전과 직후의 면
 *     색이 같아야 갈리는 순간에 색이 튀지 않는다.
 *  4. 윤곽은 연속이지만 겹의 안쪽 실선만 새로 드러난다. 그 선을 is-stitched 로
 *     짧게 눌러 들어온다.
 */
((root) => {
  const Core = root.OrigamiCore;
  const Art = root.OrigamiArt;
  const Fold = root.OrigamiFold;
  if (!Core || !Art || !Fold) throw new Error('origami.js requires OrigamiCore, OrigamiArt, OrigamiFold');
  const Silent = {
    fold() {}, success() {}, complete() {}, error() {}, click() {}, rustle() {},
    unlock() {}, setMuted() { return false; }, isMuted() { return false; },
  };
  const Sound = root.OrigamiAudio || Silent;

  const STEP_MS = 260;
  /** 한 접기. 아이가 눈으로 쫓을 수 있게 길게, 끝은 부드럽게 앉는 곡선으로. */
  const FOLD_MS = 460;
  /** 접힌 자세를 잠깐 보여주는 체류 — 화살표가 가리킨 곳이 새 가장자리임을 확인한다. */
  const LAND_MS = 210;
  const UNFOLD_MS = 320;
  /** 단계가 갈리는 순간: 윤곽은 이미 같고 겹의 안쪽 실선만 새로 뜬다. 그 선을
      짧게 번지게 눌러야 '같은 종이가 이어진다'고 읽힌다. */
  const STITCH_MS = 190;
  /** '이렇게 접혀요' 재연은 실제 접기보다 느리게. 가르치는 쪽이 더 느려야 한다. */
  const REPLAY_MS = 900;
  const REPLAY_HOLD = 380;
  const REPLAY_BACK = 640;
  /** 손가락을 완전히 뗐다고 봐 주는 거리(CSS px). 이보다 적게 움직이면 탭. */
  const TAP_SLOP = 14;
  /** 이만큼 접으면 "의사 표시" — 그대로 마무리한다. */
  const COMMIT_AT = 0.62;
  /** 되돌려 보내는 기준. 이보다 적게 접었다면 종이를 다시 편다. */
  const RETURN_AT = 0.24;
  /** 종이 짧은 변의 이 비율을 밀면 100% 가 된다 — 화면 크기가 바뀌어도 감각이 같다. */
  const DRAG_TRAVEL = 0.34;

  const byId = (id) => document.getElementById(id);
  const setText = (id, value) => {
    const node = byId(id);
    if (node) node.textContent = value;
  };
  const els = {
    screens: {
      models: byId('model-screen'),
      game: byId('game-screen'),
      completion: byId('completion-screen'),
    },
    modelList: byId('model-list'),
    stage: byId('paper-stage'),
    foldButton: byId('fold-button'),
    undoButton: byId('undo-step'),
    replayButton: byId('replay-step'),
    feedback: byId('game-feedback'),
    progressBar: document.querySelector('.origami-progress'),
    progressFill: byId('progress-fill'),
    stepTitle: byId('step-title'),
    stepDots: byId('step-dots'),
    stepNote: byId('step-note'),
    directionChip: byId('direction-chip'),
    soundButton: byId('sound-button'),
    readButton: byId('read-step'),
    confetti: byId('confetti'),
    completionArt: byId('completion-art'),
    resumeNote: byId('resume-note'),
    nextList: byId('next-models'),
  };

  const state = {
    saved: Core.emptyProgress(),
    model: null,
    step: 0,
    /* phase: idle | dragging | folding | unfolding | replay | moving */
    phase: 'idle',
    progress: 0,
    view: { scale: 1, x: 0, y: 0 },
    /* 이 단계의 시작 카메라와, 접기를 마쳤을 때의 카메라. 접는 손과 함께 간다. */
    views: null,
    flaps: [],
    frame: null,
    drag: null,
    timers: [],
    foldRaf: 0,
    viewRaf: 0,
    praiseIndex: 0,
    rustleAt: 0,
  };

  /* ── 공통 도우미 ─────────────────────────────────────────────── */

  function reducedMotion() {
    return typeof root.matchMedia === 'function'
      && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function clearTimers() {
    state.timers.forEach((id) => {
      root.clearTimeout(id);
    });
    state.timers = [];
  }

  function later(fn, ms) {
    state.timers.push(root.setTimeout(fn, ms));
  }

  function vibrate(pattern) {
    try {
      if (root.navigator && typeof root.navigator.vibrate === 'function') {
        root.navigator.vibrate(pattern);
      }
    } catch (_error) {
      /* 진동은 장식 — 실패해도 접기에 영향 없다. */
    }
  }

  function nextPraise() {
    const line = Core.PRAISE[state.praiseIndex % Core.PRAISE.length];
    state.praiseIndex += 1;
    return line;
  }

  function axisOf(direction) {
    return Core.AXES[direction] || Core.AXES.down;
  }

  /**
   * 단계마다 손이 가야 할 거리와 축.
   * 두 끝을 같이 접는 대칭 접기는 어느 방향으로 밀어도 성립하므로 절대로 읽는다.
   */
  function dragHint(step) {
    const vectors = Core.foldVectors(step.fold);
    const primary = vectors[0] || Core.foldVector(step.fold);
    /* 두 끝을 안쪽/바깥쪽으로 같이 접는 단계는 어느 방향으로 밀어도 옳다. */
    const mirrored = vectors.length > 1
      && vectors.some((vector) => vector.x * primary.x + vector.y * primary.y < -0.5);
    return { vector: primary, mirrored };
  }

  /* ── 저장 · 동기화 ──────────────────────────────────────────── */

  function readProgress() {
    try {
      const raw = root.localStorage.getItem(Core.STORAGE_KEY);
      return Core.normalizeProgress(raw ? JSON.parse(raw) : null);
    } catch (_error) {
      return Core.emptyProgress();
    }
  }

  function persistProgress() {
    const timestamp = Date.now();
    state.saved = Core.normalizeProgress({ ...state.saved, _updated_at: timestamp });
    try {
      root.localStorage.setItem(Core.STORAGE_KEY, JSON.stringify(state.saved));
    } catch (_error) {
      say('이번에는 저장할 수 없지만 계속 접을 수 있어요.');
    }
    if (root.SyncEngine && typeof root.SyncEngine.pushStats === 'function') {
      root.SyncEngine.pushStats(Core.STORAGE_KEY, state.saved);
    }
    root.dispatchEvent(new CustomEvent('origami-progress-saved', {
      detail: { storageKey: Core.STORAGE_KEY, progress: state.saved },
    }));
  }

  /* ── 화면 전환 ───────────────────────────────────────────────── */

  function showScreen(name) {
    Object.entries(els.screens).forEach(([screenName, element]) => {
      if (element) element.hidden = screenName !== name;
    });
    document.body.dataset.screen = name;
  }

  function say(text) {
    if (els.feedback) els.feedback.textContent = text;
  }

  /* ── 도안 선택 ───────────────────────────────────────────────── */

  function renderModelList() {
    if (!els.modelList) return;
    els.modelList.replaceChildren();
    Core.MODELS.forEach((model) => {
      const count = state.saved.progress[model.id] || 0;
      const complete = state.saved.completed.includes(model.id);
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `model-card model-card--${model.id}${complete ? ' is-complete' : ''}`;
      card.dataset.model = model.id;
      card.setAttribute('aria-labelledby', `model-card-${model.id}-title`);
      card.setAttribute('aria-describedby', `model-card-${model.id}-status`);

      const art = document.createElement('span');
      art.className = 'model-card__art';
      art.setAttribute('aria-hidden', 'true');
      art.innerHTML = Art.finalArt(model.id, { uid: `card-${model.id}` });

      const tape = document.createElement('span');
      tape.className = 'model-card__tape';
      tape.setAttribute('aria-hidden', 'true');

      const copy = document.createElement('span');
      copy.className = 'model-card__copy';
      const title = document.createElement('strong');
      title.id = `model-card-${model.id}-title`;
      title.textContent = `${model.emoji} ${model.name}`;
      const description = document.createElement('span');
      description.className = 'model-card__description';
      description.textContent = model.description;
      copy.append(title, description);

      const steps = document.createElement('span');
      steps.className = 'model-card__dots';
      steps.setAttribute('aria-hidden', 'true');
      model.steps.forEach((_step, index) => {
        const dot = document.createElement('i');
        dot.className = `model-card__dot${index < count ? ' is-filled' : ''}`;
        steps.append(dot);
      });

      const status = document.createElement('span');
      status.id = `model-card-${model.id}-status`;
      status.className = `model-card__status${complete ? ' is-complete' : ''}`;
      status.textContent = complete
        ? '완성했어요 · 다시 접기'
        : count > 0
          ? `이어 접기 · ${count} / ${model.steps.length}`
          : `${model.steps.length}접기 · 새로 시작`;
      const action = document.createElement('span');
      action.className = 'model-card__go';
      action.setAttribute('aria-hidden', 'true');
      action.textContent = complete ? '다시' : count > 0 ? '이어하기' : '접기 시작';

      card.append(tape, art, copy, steps, status, action);
      card.addEventListener('click', () => {
        Sound.unlock();
        Sound.click();
        startModel(model.id);
      });
      els.modelList.append(card);
    });
  }

  /**
   * 도안 입장. 완성된 도안은 처음부터, 진행 중인 도안은 서 있는 단계부터.
   * 저장된 값은 "가장 멀리 접은 곳"이므로 이어 접기 기준점으로 정확하다.
   */
  function startModel(modelId) {
    const model = Core.getModel(modelId);
    if (!model) return;
    const done = state.saved.completed.includes(modelId);
    const resume = done ? 0 : Math.min(state.saved.progress[modelId] || 0, model.steps.length - 1);
    state.model = model;
    state.step = resume;
    state.progress = 0;
    clearTimers();
    renderStep({ animateView: false });
    showScreen('game');
    if (els.resumeNote) {
      els.resumeNote.hidden = resume === 0;
      els.resumeNote.textContent = resume > 0
        ? `${resume + 1}번째 접기에서 이어서 접어요.`
        : '';
    }
    say(resume > 0 ? '여기까지 접혀 있어요. 계속 접어 봐요.' : '종이를 밀어서 접어 봐요.');
    focusStep();
  }

  /* ── 단계 렌더 ───────────────────────────────────────────────── */

  function focusStep() {
    if (els.stepTitle && typeof els.stepTitle.focus === 'function') {
      try { els.stepTitle.focus({ preventScroll: true }); } catch (_error) { /* ignore */ }
    }
  }

  function renderStepDots(total, current) {
    if (!els.stepDots) return;
    els.stepDots.replaceChildren();
    for (let index = 0; index < total; index += 1) {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'step-dot'
        + (index < current ? ' is-done' : '')
        + (index === current ? ' is-current' : '');
      dot.dataset.step = String(index);
      dot.setAttribute('aria-label', `${index + 1}번째 접기${index < current ? ' (접었어요)' : index === current ? ' (지금)' : ' (다음)'}`);
      dot.disabled = index > current;
      if (index <= current) {
        dot.addEventListener('click', () => {
          Sound.click();
          goToStep(index);
        });
      }
      els.stepDots.append(dot);
    }
  }

  function renderStep(options) {
    const model = state.model;
    if (!model) return;
    const opts = options || {};
    const step = model.steps[state.step];
    if (!step) return;
    const total = model.steps.length;

    /* 뷰 트윙의 출발점은 지금 화면의 프레임. */
    const previousView = opts.fromView || state.view;
    els.stage.innerHTML = Art.paperArt(model.id, state.step, {
      uid: `stage-${model.id}-${state.step}`,
    });
    state.frame = els.stage.querySelector('.paper-frame');
    state.flaps = Array.from(els.stage.querySelectorAll('.flap')).map((node) => ({
      node,
      crease: {
        origin: [Number(node.dataset.creaseX), Number(node.dataset.creaseY)],
        angle: Number(node.dataset.creaseDeg),
      },
    }));
    setFoldProgress(opts.progress === undefined ? 0 : opts.progress);

    if (opts.stitch && !reducedMotion() && els.stage.classList) {
      els.stage.classList.add('is-stitched');
      later(() => els.stage?.classList.remove('is-stitched'), STITCH_MS);
    }
    els.stage.dataset.model = model.id;
    els.stage.dataset.step = String(state.step);
    els.stage.setAttribute('aria-label',
      `${model.name} ${state.step + 1}번째 접기: ${step.title}. ${axisOf(step.direction).phrase} 밀어 주세요.`);

    setText('model-name', `${model.emoji} ${model.name} 도안`);
    els.stepTitle.textContent = step.title;
    setText('step-instruction', step.instruction);
    setText('step-hint', step.hint);
    setText('step-counter', `${state.step + 1} / ${total}접기`);
    if (els.directionChip) {
      const arrow = { up: '↑', down: '↓', left: '←', right: '→' }[step.direction] || '→';
      els.directionChip.textContent = `${arrow} ${axisOf(step.direction).phrase} 밀기`;
      els.directionChip.dataset.axis = step.direction;
    }
    if (els.stepNote) {
      els.stepNote.textContent = step.note || '';
      els.stepNote.hidden = !step.note;
    }
    renderStepDots(total, state.step);
    renderProgress();
    if (els.undoButton) els.undoButton.disabled = state.step === 0;
    if (els.foldButton) {
      els.foldButton.textContent = state.step === total - 1 ? '마지막 접기!' : '접기!';
    }

    const geometry = Art.stepGeometry(model.id, state.step);
    const target = geometry ? geometry.view : previousView;
    const cameras = typeof Art.stepViews === 'function' ? Art.stepViews(model.id, state.step) : null;
    state.views = cameras || { before: target, after: target };
    const progress = opts.progress === undefined ? 0 : opts.progress;
    if (progress > 0) {
      /* 접힌 자세에서 시작하는 경우(되돌리기)는 카메라도 접힌 쪽에 선다.
         이후 setFoldProgress 가 1 → 0 을 잇는다. */
      applyView(mixView(state.views.before, state.views.after, smooth(progress)));
    } else if (opts.animateView !== false && !reducedMotion()) {
      tweenView(previousView, state.views.before, STEP_MS);
    } else {
      applyView(state.views.before);
    }
  }

  function applyView(view) {
    state.view = view;
    if (state.frame) {
      state.frame.setAttribute('transform',
        `translate(${Fold.round(view.x)} ${Fold.round(view.y)}) scale(${Fold.round(view.scale, 4)})`);
    }
  }

  function tweenView(from, to, ms) {
    if (state.viewRaf) root.cancelAnimationFrame(state.viewRaf);
    if (reducedMotion() || ms <= 0) {
      applyView(to);
      return;
    }
    const startedAt = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - startedAt) / ms);
      const eased = 1 - (1 - t) ** 3;
      applyView({
        scale: from.scale + (to.scale - from.scale) * eased,
        x: from.x + (to.x - from.x) * eased,
        y: from.y + (to.y - from.y) * eased,
      });
      if (t < 1) state.viewRaf = root.requestAnimationFrame(step);
      else state.viewRaf = 0;
    };
    state.viewRaf = root.requestAnimationFrame(step);
  }

  const smooth = (t) => t * t * (3 - 2 * t);
  /** 종이는 빨리 올라가다 마지막에 부드럽게 앉는다. 선형은 딱딱해 보인다. */
  const easeFold = (t) => 1 - (1 - t) ** 2.4;

  function mixView(from, to, t) {
    return {
      scale: from.scale + (to.scale - from.scale) * t,
      x: from.x + (to.x - from.x) * t,
      y: from.y + (to.y - from.y) * t,
    };
  }

  /** 접기 동안 아무것도 하지 않고 자세만 보여주는 시간. */
  function hold(ms) {
    return new Promise((resolve) => {
      if (reducedMotion() || ms <= 0) {
        resolve();
        return;
      }
      later(resolve, ms);
    });
  }

  /**
   * flap 그룹의 transform 만 돌리고, 카메라를 접기 진행도에 맞춰 잇는다.
   * progress 0 → 펼침(시작 뷰), 1 → 완전히 접힘(다음 단계의 뷰).
   * 그래서 단계가 갈리는 순간에 이미 카메라가 다음 단계 자리라 화면 전환이 안 보인다.
   */
  function setFoldProgress(progress) {
    state.progress = Math.min(1, Math.max(0, progress));
    const lift = Art.flapLift(state.progress);
    state.flaps.forEach((flap) => {
      flap.node.setAttribute('transform', Art.flapTransform(flap.crease, state.progress));
    });
    if (state.views) {
      applyView(mixView(state.views.before, state.views.after, smooth(state.progress)));
    }
    if (els.stage) {
      els.stage.style.setProperty('--fold-lift', Fold.round(lift, 3));
      /* 재연 중에는 안내를 남긴다 — 어느 방향으로 접히는지 보여 주는 장면이므로. */
      els.stage.classList.toggle('is-folding', state.phase !== 'replay'
        && state.progress > 0.02 && state.progress < 0.98);
    }
  }

  function animateProgress(from, to, ms, easing) {
    return new Promise((resolve) => {
      if (reducedMotion() || ms <= 0) {
        setFoldProgress(to);
        resolve();
        return;
      }
      const startedAt = performance.now();
      const curve = easing || ((t) => 1 - (1 - t) ** 3);
      const frame = (now) => {
        const t = Math.min(1, (now - startedAt) / ms);
        setFoldProgress(from + (to - from) * curve(t));
        if (t < 1) {
          state.foldRaf = root.requestAnimationFrame(frame);
        } else {
          state.foldRaf = 0;
          resolve();
        }
      };
      state.foldRaf = root.requestAnimationFrame(frame);
    });
  }

  /* ── 접기 진행 · 되돌리기 ───────────────────────────────────── */

  function renderProgress() {
    if (!state.model) return;
    const total = state.model.steps.length;
    const done = Math.min(state.step, total);
    if (els.progressFill) {
      els.progressFill.style.width = `${Math.round((done / total) * 100)}%`;
    }
    if (els.progressBar) {
      els.progressBar.setAttribute('aria-valuemax', String(total));
      els.progressBar.setAttribute('aria-valuenow', String(done));
      els.progressBar.setAttribute('aria-valuetext', `${done} / ${total} 접기`);
    }
  }

  /**
   * 이번 접기를 마친다.
   * flap 을 끝까지 접은 뒤 -> 저장을 기록하고 -> 다음 단계 장면을 같은 자리에서 시작한다.
   */
  async function commitFold() {
    const model = state.model;
    const stepIndex = state.step;
    if (!model || state.phase === 'folding' || state.phase === 'moving' || stepIndex >= model.steps.length) return;
    state.phase = 'folding';
    Sound.fold();
    vibrate(14);
    await animateProgress(state.progress, 1, FOLD_MS, easeFold);
    if (state.model !== model || state.step !== stepIndex) {
      state.phase = 'idle';
      return;
    }
    /* 접힌 자리를 짧게 강조하고 머문다 — 아이가 "어디까지 왔는지" 확인하는 순간. */
    if (els.stage) els.stage.classList.add('is-landed');
    vibrate(8);
    await hold(LAND_MS);
    if (els.stage) els.stage.classList.remove('is-landed');
    if (state.model !== model || state.step !== stepIndex) {
      state.phase = 'idle';
      return;
    }
    const reached = stepIndex + 1;
    state.saved = Core.recordFold(state.saved, model.id, reached, Date.now());
    persistProgress();
    state.phase = 'idle';
    if (reached >= model.steps.length) {
      finishModel();
      return;
    }
    Sound.success();
    state.step = reached;
    /* 카메라는 이미 다음 단계 자리. 뷰 트윙 없이 같은 화면에서 이어서 깔린다.
       새로 드러나는 겹 실선만 짧게 눌러 잇는다(윤곽은 그대로다). */
    renderStep({ fromView: state.view, animateView: false, progress: 0, stitch: true });
    say(nextPraise());
    focusStep();
  }

  /** 한 접기 되돌리기: 이전 단계를 "접힌 상태"에서 시작해 펼쳐 보인다. */
  async function undoFold() {
    if (!state.model || state.step === 0 || state.phase !== 'idle') return;
    const previous = state.step - 1;
    Sound.click();
    state.phase = 'moving';
    state.step = previous;
    renderStep({ fromView: state.view, animateView: false, progress: 1 });
    await animateProgress(1, 0, UNFOLD_MS, smooth);
    state.phase = 'idle';
    say('한 접기 되돌렸어요. 다시 밀어 보세요.');
    focusStep();
  }

  function goToStep(index) {
    if (!state.model || state.phase !== 'idle') return;
    const target = Math.min(Math.max(0, Number(index) || 0), state.step);
    if (target === state.step) return;
    state.step = target;
    /* 돌아가는 자리까지 한 번에 깐 뒤, 그 단계의 '접힌 상태'에서 펼쳐 보인다. */
    renderStep({ fromView: state.view, animateView: true, progress: 0 });
    say(`${target + 1}접기로 돌아갔어요.`);
    focusStep();
  }

  /** 이 단계의 접기를 천천히 보여 준다 — 밀어보기 전에 한 번 훑어볼 수 있게. */
  async function replayStep() {
    const model = state.model;
    if (!model || state.phase !== 'idle') return;
    state.phase = 'replay';
    Sound.click();
    const step = model.steps[state.step];
    say(`${step.title} — 이렇게 접혀요.`);
    els.stage.classList.add('is-replaying');
    await animateProgress(0, 1, REPLAY_MS, smooth);
    await hold(REPLAY_HOLD);
    await animateProgress(1, 0, REPLAY_BACK, smooth);
    els.stage.classList.remove('is-replaying');
    state.phase = 'idle';
    say(step.instruction);
  }

  /* ── 완성 ────────────────────────────────────────────────────── */

  function finishModel() {
    const model = state.model;
    if (!model) return;
    state.step = model.steps.length;
    renderProgress();
    if (els.completionArt) {
      els.completionArt.innerHTML = Art.finalArt(model.id, { uid: `done-${model.id}` });
    }
    setText('completion-title', `${model.name} 완성!`);
    setText('completion-message', model.completion);
    setText('completion-progress', `${model.steps.length}접기를 모두 마쳤어요.`);
    setText('completion-tip', Core.NEXT_TIPS[model.id] || '');
    renderNextList();
    showScreen('completion');
    Sound.complete();
    vibrate([26, 40, 26]);
    celebrate([model.color, model.light, model.dark, model.accent, '#ffffff']);
  }

  /** 완성 화면의 "다음 도안" 칩 — 화면을 벗어나지 않고 바로 이어서 접게. */
  function renderNextList() {
    if (!els.nextList) return;
    els.nextList.replaceChildren();
    Core.suggestNext(state.saved).forEach((modelId) => {
      const model = Core.getModel(modelId);
      if (!model) return;
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'next-card';
      chip.dataset.model = model.id;
      const art = document.createElement('span');
      art.className = 'next-card__art';
      art.setAttribute('aria-hidden', 'true');
      art.innerHTML = Art.finalArt(model.id, { uid: `next-${model.id}`, shadow: false });
      const label = document.createElement('span');
      label.className = 'next-card__label';
      label.textContent = `${model.emoji} ${model.name}`;
      const count = state.saved.progress[model.id] || 0;
      const hint = document.createElement('small');
      hint.textContent = state.saved.completed.includes(model.id)
        ? '다시 접기'
        : count > 0 ? `${count}접기까지 했어요` : '아직 전이에요';
      chip.append(art, label, hint);
      chip.addEventListener('click', () => {
        Sound.click();
        startModel(model.id);
      });
      els.nextList.append(chip);
    });
  }

  /* ── 접기 입력 ───────────────────────────────────────────────── */

  /** 화면 위 dragHint 축으로 얼마나 밀었는지 0~1 (대칭 접기는 절대값). */
  function foldDistance(event) {
    const step = state.model?.steps[state.step];
    if (!step) return null;
    const hint = dragHint(step);
    const deltaX = event.clientX - state.drag.x;
    const deltaY = event.clientY - state.drag.y;
    const projected = deltaX * hint.vector.x + deltaY * hint.vector.y;
    const travel = (hint.mirrored ? Math.abs(projected) : projected) / travelDistance();
    const distance = Math.hypot(deltaX, deltaY);
    return { progress: Math.min(1, Math.max(0, travel)), distance, wrongWay: projected < -8 };
  }

  /** 접을 거리는 지금 종이가 화면에서 얼마나 큰지에서 나온다. */
  function travelDistance() {
    const box = els.stage && typeof els.stage.getBoundingClientRect === 'function'
      ? els.stage.getBoundingClientRect()
      : { width: 320, height: 320 };
    const geometry = state.model ? Art.stepGeometry(state.model.id, state.step) : null;
    const paperSpan = geometry
      ? Math.min(geometry.box.width, geometry.box.height) * geometry.view.scale
      : 200;
    return Math.max(46, (box.width || 320) * DRAG_TRAVEL, paperSpan * DRAG_TRAVEL);
  }

  function onPointerDown(event) {
    if (!state.model || state.phase !== 'idle') return;
    if (state.step >= state.model.steps.length) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    Sound.unlock();
    state.drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
    state.phase = 'dragging';
    els.stage.classList.add('is-dragging');
    if (typeof els.stage.setPointerCapture === 'function') {
      try { els.stage.setPointerCapture(event.pointerId); } catch (_error) { /* ignore */ }
    }
  }

  function onPointerMove(event) {
    if (!state.drag || event.pointerId !== state.drag.id) return;
    const result = foldDistance(event);
    if (!result) return;
    if (result.distance > TAP_SLOP) state.drag.moved = true;
    setFoldProgress(result.progress);
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (result.progress > 0.05 && now - state.rustleAt > 220) {
      state.rustleAt = now;
      if (typeof Sound.rustle === 'function') Sound.rustle(result.progress);
    }
    els.stage.classList.toggle('is-wrong-way', result.wrongWay && result.progress === 0);
  }

  async function onPointerUp(event) {
    if (!state.drag || event.pointerId !== state.drag.id || !state.model) return;
    const step = state.model.steps[state.step];
    const result = foldDistance(event);
    const tapped = !state.drag.moved;
    state.drag = null;
    state.phase = 'idle';
    els.stage.classList.remove('is-dragging', 'is-wrong-way');
    if (typeof els.stage.hasPointerCapture === 'function'
      && els.stage.hasPointerCapture(event.pointerId)) {
      try { els.stage.releasePointerCapture(event.pointerId); } catch (_error) { /* ignore */ }
    }
    if (!result || !step) return;
    /* 손가락을 거의 움직이지 않았다면 '접기!' 버튼과 같은 탭으로 본다. */
    if (tapped || result.distance < TAP_SLOP) {
      await commitFold();
      return;
    }
    if (result.progress >= COMMIT_AT) {
      await commitFold();
      return;
    }
    /*중간 지점: 여기까지 접었다가 되돌린다. 손의 노력이 화면에 남아 있어야 한다. */
    await animateProgress(state.progress, 0, result.progress >= RETURN_AT ? 220 : 140,
      (t) => 1 - (1 - t) ** 2);
    if (result.progress > RETURN_AT) {
      say('거의 다 접었어요. 같은 방향으로 계속 밀어 봐요.');
      return;
    }
    if (result.wrongWay) {
      Sound.error();
      say(`반대예요. ${axisOf(step.direction).phrase} 밀어 봐요.`);
      return;
    }
    if (result.distance > TAP_SLOP) {
      Sound.error();
      say(`${axisOf(step.direction).phrase} 밀어야 접혀요. 다시 한 번!`);
    }
  }

  function onPointerCancel() {
    if (!state.drag) return;
    state.drag = null;
    state.phase = 'idle';
    els.stage.classList.remove('is-dragging', 'is-wrong-way');
    void animateProgress(state.progress, 0, 180);
  }

  function onStageKeydown(event) {
    if (event.target !== els.stage || !state.model) return;
    const step = state.model.steps[state.step];
    if (!step) return;
    const arrowAxis = {
      ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
    }[event.key];
    const opposite = { up: 'down', down: 'up', left: 'right', right: 'left' };
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      void commitFold();
    } else if (arrowAxis && arrowAxis === step.direction) {
      event.preventDefault();
      void commitFold();
    } else if (arrowAxis && opposite[arrowAxis] === step.direction) {
      event.preventDefault();
      void undoFold();
    } else if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault();
      void undoFold();
    }
  }

  /* ── 소리 · 읽어 주기 ───────────────────────────────────────── */

  function renderSoundButton() {
    if (!els.soundButton) return;
    const muted = Sound.isMuted();
    els.soundButton.setAttribute('aria-pressed', String(!muted));
    els.soundButton.setAttribute('aria-label', muted ? '효과음 켜기' : '효과음 끄기');
    els.soundButton.textContent = muted ? '🔇 조용히' : '🔊 소리';
  }

  function toggleSound() {
    Sound.setMuted(!Sound.isMuted());
    renderSoundButton();
    if (!Sound.isMuted()) Sound.click();
  }

  function stepText() {
    const step = state.model?.steps[state.step];
    return step ? `${step.title}. ${step.instruction}` : '';
  }

  function bindReadAloud() {
    if (!els.readButton) return;
    if (root.AidenReadAloud && typeof root.AidenReadAloud.bindReadButton === 'function') {
      root.AidenReadAloud.bindReadButton(els.readButton, stepText);
      return;
    }
    els.readButton.addEventListener('click', () => {
      try {
        if ('speechSynthesis' in root) {
          root.speechSynthesis.cancel();
          const utterance = new root.SpeechSynthesisUtterance(stepText());
          utterance.lang = 'ko-KR';
          root.speechSynthesis.speak(utterance);
        }
      } catch (_error) {
        /* 음성은 선택 기능 */
      }
    });
  }

  /* ── 축하 ────────────────────────────────────────────────────── */

  let confettiRaf = 0;

  function celebrate(colors) {
    if (reducedMotion() || !els.confetti || !els.confetti.getContext) return;
    const ctx = els.confetti.getContext('2d');
    if (!ctx) return;
    const width = root.innerWidth || 800;
    const height = root.innerHeight || 600;
    els.confetti.width = width;
    els.confetti.height = height;
    const palette = colors.filter(Boolean);
    /* 작은 종이를 찢어 뿌린 느낌: 길쭉한 사각형이 회전하며 떨어진다. */
    const pieces = Array.from({ length: 110 }, () => ({
      x: Math.random() * width,
      y: -30 - Math.random() * height * 0.5,
      vx: (Math.random() - 0.5) * 2.4,
      vy: 2 + Math.random() * 3.4,
      width: 5 + Math.random() * 7,
      height: 8 + Math.random() * 8,
      color: palette[Math.floor(Math.random() * palette.length)],
      rotation: Math.random() * Math.PI,
      spin: (Math.random() - 0.5) * 0.24,
      sway: Math.random() * Math.PI * 2,
    }));
    const startedAt = performance.now();
    if (confettiRaf) root.cancelAnimationFrame(confettiRaf);
    const frame = (now) => {
      const elapsed = now - startedAt;
      ctx.clearRect(0, 0, width, height);
      ctx.globalAlpha = elapsed > 2400 ? Math.max(0, 1 - (elapsed - 2400) / 500) : 1;
      pieces.forEach((piece) => {
        piece.sway += 0.05;
        piece.x += piece.vx + Math.sin(piece.sway) * 0.7;
        piece.y += piece.vy;
        piece.rotation += piece.spin;
        ctx.save();
        ctx.translate(piece.x, piece.y);
        ctx.rotate(piece.rotation);
        ctx.fillStyle = piece.color;
        ctx.fillRect(-piece.width / 2, -piece.height / 2, piece.width, piece.height * 0.55);
        ctx.restore();
      });
      if (elapsed < 2900) {
        confettiRaf = root.requestAnimationFrame(frame);
      } else {
        confettiRaf = 0;
        ctx.clearRect(0, 0, width, height);
      }
    };
    confettiRaf = root.requestAnimationFrame(frame);
  }

  /* ── 이벤트 · 초기화 ────────────────────────────────────────── */

  function backToModels() {
    clearTimers();
    state.model = null;
    state.step = 0;
    state.phase = 'idle';
    state.drag = null;
    renderModelList();
    showScreen('models');
  }

  function onClick(node, handler) {
    if (node) node.addEventListener('click', handler);
  }

  function bindEvents() {
    onClick(byId('back-to-models'), () => {
      Sound.click();
      backToModels();
    });
    onClick(byId('choose-another'), () => {
      Sound.click();
      backToModels();
    });
    onClick(byId('replay-model'), () => {
      if (!state.model) return;
      Sound.click();
      startModel(state.model.id);
    });
    onClick(els.foldButton, () => {
      Sound.unlock();
      void commitFold();
    });
    onClick(els.undoButton, () => void undoFold());
    onClick(els.replayButton, () => void replayStep());
    if (els.soundButton) els.soundButton.addEventListener('click', toggleSound);
    bindReadAloud();
    els.stage.addEventListener('pointerdown', onPointerDown);
    els.stage.addEventListener('pointermove', onPointerMove);
    els.stage.addEventListener('pointerup', onPointerUp);
    els.stage.addEventListener('pointercancel', onPointerCancel);
    els.stage.addEventListener('keydown', onStageKeydown);
    root.addEventListener('cloud-sync-complete', () => {
      state.saved = readProgress();
      renderModelList();
    });
  }

  let initialized = false;

  function init() {
    if (initialized) return;
    initialized = true;
    state.saved = readProgress();
    bindEvents();
    renderModelList();
    renderSoundButton();
    showScreen('models');

    /* 시험·디버깅용 표면. 아이 화면은 이 객체를 쓰지 않는다. */
    root.OrigamiGame = Object.freeze({
      storageKey: Core.STORAGE_KEY,
      /* 테스트가 '얼마나 오래 걸리는 동작인지' 상수를 복제하지 않도록 그대로 노출한다. */
      timings: Object.freeze({
        STEP_MS,
        FOLD_MS,
        LAND_MS,
        UNFOLD_MS,
        STITCH_MS,
        REPLAY_MS,
        REPLAY_HOLD,
        REPLAY_BACK,
        COMMIT_AT,
        RETURN_AT,
        TAP_SLOP,
        DRAG_TRAVEL,
      }),
      startModel,
      fold: () => commitFold(),
      undo: () => undoFold(),
      replayStep: () => replayStep(),
      setFoldProgress,
      getState() {
        return {
          screen: document.body.dataset.screen,
          modelId: state.model ? state.model.id : null,
          step: state.step,
          phase: state.phase,
          progress: Core.normalizeProgress(state.saved),
        };
      },
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})(typeof window !== 'undefined' ? window : globalThis);
