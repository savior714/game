/**
 * games/origami/origami.js
 * 3화면 전환 · 촉각 드래그/탭/키보드 · 3D 엿보기 · 고스트 데모 · 전개도 토글 ·
 * 주름 다림질 · 살아있는 3D 턴테이블/놀이 액션 · SyncEngine/LocalBackup 연동 · OrigamiGame 시험 표면
 */
(function (root) {
  'use strict';

  const C = root.OrigamiCore;
  const F = root.OrigamiFold;
  const S = root.OrigamiScene;
  const R = root.OrigamiCanvasRenderer;
  const A = root.OrigamiArt;
  const AudioMod = root.OrigamiAudio;

  const PRAISES = [
    '와, 정말 반듯하게 접었어요!',
    '손끝이 참 야무지네요!',
    '종이접기 장인이 따로 없어요!',
    '차근차근 끝까지 해냈어요!',
    '멋진 3D 작품이 완성됐어요!',
    '색종이 선택도 정말 잘 어울려요!'
  ];

  const ACTION_LABELS = {
    valley: '계곡접기 (앞으로)',
    mountain: '산접기 (뒤로)',
    crease: '주름 잡기 (접었다 펴기)',
    turnOver: '종이 뒤집기',
    rotate: '종이 돌리기',
    squashOrOpen: '벌려 눌러 접기',
    reverseFold: '안쪽 뒤집어 접기',
    sculpt3D: '입체 완성!'
  };

  const TIMING = {
    COMMIT_THRESHOLD: 0.62,
    ENCOURAGE_THRESHOLD: 0.24,
    TAP_MAX_PX: 14,
    AUTO_FOLD_MS: 420,
    DEMO_MS: 900,
    IRONING_MS: 260,
    UNFOLD_CREASES_MS: 380,
    IDLE_DEMO_DELAY_MS: 3500,
    TIMELAPSE_STEP_MS: 320,
    CONFETTI_MS: 2900
  };

  function prefersReducedMotion() {
    return typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
  function easeInOutQuad(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }

  function initOrigamiApp() {
    if (!C || !F || !S || !R || !A) return null;

    // --- DOM 참조 ---
    const elSelect = document.getElementById('screen-select');
    const elPlay = document.getElementById('screen-play');
    const elComplete = document.getElementById('screen-complete');

    const elResumeBanner = document.getElementById('resume-banner');
    const elResumeTitle = document.getElementById('resume-title');
    const btnResumeGo = document.getElementById('btn-resume-go');
    const elPaperTray = document.getElementById('paper-tray');
    const elPaperName = document.getElementById('selected-paper-name');
    const elModelGrid = document.getElementById('model-grid');
    const elGallerySection = document.getElementById('gallery-section');
    const elGalleryShelf = document.getElementById('gallery-shelf');
    const elGalleryCount = document.getElementById('gallery-count');

    const elPlayModelName = document.getElementById('play-model-name');
    const elStepCounter = document.getElementById('play-step-counter');
    const elChapterBar = document.getElementById('chapter-bar');
    const elStepDots = document.getElementById('step-dots');
    const elStageBox = document.getElementById('stage-box');
    const elCanvas = document.getElementById('ori-canvas');
    const elGuideSvg = document.getElementById('ori-guide-svg');
    const elMilestoneToast = document.getElementById('milestone-toast');
    const elFeedbackPill = document.getElementById('feedback-pill');
    const elActionBadge = document.getElementById('action-badge');
    const elStepTitle = document.getElementById('step-title');
    const elStepHint = document.getElementById('step-hint');

    const btnBackSelect = document.getElementById('btn-back-select');
    const btnUnfoldToggle = document.getElementById('btn-unfold-toggle');
    const btnPeekToggle = document.getElementById('btn-peek-toggle');
    const btnRestartModel = document.getElementById('btn-restart-model');
    const btnReadAloud = document.getElementById('btn-read-aloud');
    const btnUndo = document.getElementById('btn-undo');
    const btnDemo = document.getElementById('btn-demo');
    const btnFoldNow = document.getElementById('btn-fold-now');

    const elCompleteName = document.getElementById('complete-model-name');
    const elCompleteStageBox = document.getElementById('complete-stage-box');
    const elCompleteCanvas = document.getElementById('ori-complete-canvas');
    const elConfettiCanvas = document.getElementById('ori-confetti-canvas');
    const elCompletePraise = document.getElementById('complete-praise');
    const btnCompleteHome = document.getElementById('btn-complete-home');
    const btnFinalePlay = document.getElementById('btn-finale-play');
    const btnCompleteUnfold = document.getElementById('btn-complete-unfold');
    const btnCompleteTimelapse = document.getElementById('btn-complete-timelapse');
    const btnCompleteAgain = document.getElementById('btn-complete-again');

    const muteButtons = [
      document.getElementById('btn-mute-select'),
      document.getElementById('btn-mute-play'),
      document.getElementById('btn-mute-complete')
    ].filter(Boolean);

    const audio = AudioMod ? AudioMod.createAudio() : null;
    const playRenderer = elCanvas ? R.createRenderer(elCanvas) : null;
    const completeRenderer = elCompleteCanvas ? R.createRenderer(elCompleteCanvas) : null;
    const guideOverlay = elGuideSvg ? A.createGuideOverlay(elGuideSvg) : null;

    // --- 상태 ---
    const state = {
      screen: 'select',
      progression: loadProgression(),
      selectedPaperId: C.PAPERS[0].id,
      model: C.MODELS[0],
      stepIndex: 0,
      progress: 0,
      busy: false,
      unfoldingCrease: false,
      unfoldT: 0,
      isUnfolded: false,
      peekMode: false,
      peekPitch: 0,
      peekYaw: 0,
      ironingProgress: 0,
      idlePhase: 0,
      praiseIndex: 0,
      stageSize: 480,
      // 완성 화면 3D 턴테이블 & 놀이 액션
      orbitPitch: 48,
      orbitYaw: 28,
      completeUnfoldT: 0,
      completeIsUnfolded: false,
      finalePlaying: false,
      finalePhase: 0,
      timelapseActive: false,
      timelapseStep: 0,
      timelapseT: 0,
      lastScene: null
    };

    let idleTimer = null;
    let rafId = null;
    let feedbackTimer = null;
    let milestoneTimer = null;

    // --- 저장 · SyncEngine · LocalBackup 연동 ---
    function loadProgression() {
      try {
        const raw = localStorage.getItem(C.STORAGE_KEY);
        return C.migrateProgress(raw ? JSON.parse(raw) : null);
      } catch (_) {
        return C.emptyState();
      }
    }

    function saveProgression(nextState) {
      state.progression = nextState;
      try {
        localStorage.setItem(C.STORAGE_KEY, JSON.stringify(nextState));
      } catch (_) {}
      if (typeof window !== 'undefined') {
        try {
          window.dispatchEvent(new CustomEvent('origami-progress-saved', { detail: nextState }));
        } catch (_) {}
        if (window.SyncEngine && typeof window.SyncEngine.pushStats === 'function') {
          try { window.SyncEngine.pushStats(C.STORAGE_KEY, nextState); } catch (_) {}
        }
      }
    }

    function getPaper(id) {
      return C.PAPERS.find(function (p) { return p.id === id; }) || C.PAPERS[0];
    }

    // --- 유틸 UI 피드백 ---
    function syncMuteUI() {
      const m = audio ? audio.isMuted() : false;
      muteButtons.forEach(function (b) {
        b.textContent = m ? '🔇' : '🔊';
        b.setAttribute('aria-pressed', m ? 'true' : 'false');
      });
    }

    function showFeedback(text, ms) {
      if (!elFeedbackPill) return;
      clearTimeout(feedbackTimer);
      elFeedbackPill.textContent = text;
      elFeedbackPill.hidden = false;
      feedbackTimer = setTimeout(function () { elFeedbackPill.hidden = true; }, ms || 1900);
    }

    function showMilestone(text) {
      if (!elMilestoneToast) return;
      clearTimeout(milestoneTimer);
      elMilestoneToast.textContent = '★ ' + text;
      elMilestoneToast.hidden = false;
      milestoneTimer = setTimeout(function () { elMilestoneToast.hidden = true; }, 2200);
    }

    function showScreen(name) {
      state.screen = name;
      if (elSelect) elSelect.hidden = name !== 'select';
      if (elPlay) elPlay.hidden = name !== 'play';
      if (elComplete) elComplete.hidden = name !== 'complete';

      if (name === 'select') {
        clearTimeout(idleTimer);
        renderSelectScreen();
      } else if (name === 'play') {
        resizeStage(elStageBox, playRenderer);
        updatePlayChrome();
        renderPlayFrame();
        scheduleIdleDemo();
      } else if (name === 'complete') {
        clearTimeout(idleTimer);
        resizeStage(elCompleteStageBox, completeRenderer);
        if (elConfettiCanvas) {
          elConfettiCanvas.width = state.stageSize;
          elConfettiCanvas.height = state.stageSize;
        }
        renderCompleteScreen();
      }
    }

    function resizeStage(boxEl, renderer) {
      if (!boxEl || !renderer) return;
      const rect = boxEl.getBoundingClientRect ? boxEl.getBoundingClientRect() : { width: 480 };
      const size = Math.max(260, Math.round(rect.width || 480));
      state.stageSize = size;
      renderer.resize(size, size);
    }

    // --- 1. 도안 선택 화면 렌더링 ---
    function renderSelectScreen() {
      // 이어 접기 배너
      const res = state.progression.resume;
      const resModel = res ? C.getModel(res.modelId) : null;
      if (elResumeBanner && resModel && res.stepIndex > 0 && res.stepIndex < resModel.steps.length) {
        elResumeBanner.hidden = false;
        elResumeTitle.textContent = resModel.name + ' (' + res.stepIndex + '/' + resModel.steps.length + '단계)';
      } else if (elResumeBanner) {
        elResumeBanner.hidden = true;
      }

      // 색종이 선택 트레이
      if (elPaperTray) {
        elPaperTray.innerHTML = '';
        const curPaper = getPaper(state.selectedPaperId);
        if (elPaperName) elPaperName.textContent = curPaper.name;
        C.PAPERS.forEach(function (paper) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'ori-swatch';
          btn.setAttribute('role', 'radio');
          btn.setAttribute('aria-label', paper.name);
          btn.setAttribute('aria-checked', paper.id === state.selectedPaperId ? 'true' : 'false');
          btn.style.background = paper.pattern === 'gradient'
            ? 'linear-gradient(135deg, ' + paper.front + ', ' + paper.accent + ')'
            : paper.front;
          btn.addEventListener('click', function () {
            if (audio) audio.playClick();
            state.selectedPaperId = paper.id;
            renderSelectScreen();
          });
          elPaperTray.appendChild(btn);
        });
      }

      // 도안 카드 목록 (정적 SVG 3D 완성 미리보기)
      if (elModelGrid) {
        const suggested = C.suggestNext(state.progression);
        const paper = getPaper(state.selectedPaperId);
        elModelGrid.innerHTML = '';

        C.MODELS.forEach(function (model) {
          const best = state.progression.progress[model.id] || 0;
          const done = state.progression.completed.indexOf(model.id) !== -1;
          const card = document.createElement('button');
          card.type = 'button';
          card.className = 'ori-model-card' + (suggested.indexOf(model.id) !== -1 ? ' ori-model-card--suggested' : '');
          card.dataset.modelId = model.id;

          const previewScene = S.buildScene(model, model.steps.length, 0, {
            width: 240, height: 180, pitchDeg: 52, yawDeg: 26, hideGuides: true
          });
          const svgMarkup = A.renderStaticSVG(previewScene, paper, { includeBackground: false });

          card.innerHTML =
            '<div class="ori-card-thumb">' + svgMarkup + '</div>' +
            '<div class="ori-card-meta">' +
              '<span class="ori-card-name">' + model.name + '</span>' +
              '<span class="ori-diff-pill">' + model.difficultyLabel + ' · ' + model.steps.length + '단계</span>' +
            '</div>' +
            '<div class="ori-card-prog ' + (done ? 'ori-card-prog--done' : '') + '">' +
              (done ? '★ 완성했어요!' : (best > 0 ? best + ' / ' + model.steps.length + '단계 기록' : '새로 접어보기')) +
            '</div>';

          card.addEventListener('click', function () {
            if (audio) audio.playClick();
            startModel(model.id, 0, state.selectedPaperId);
          });
          elModelGrid.appendChild(card);
        });
      }

      // 내 작품 선반 갤러리
      if (elGallerySection && elGalleryShelf) {
        const gal = state.progression.gallery || [];
        if (gal.length === 0) {
          elGallerySection.hidden = true;
        } else {
          elGallerySection.hidden = false;
          if (elGalleryCount) elGalleryCount.textContent = gal.length + '개 완성';
          elGalleryShelf.innerHTML = '';
          gal.slice().reverse().forEach(function (item) {
            const m = C.getModel(item.modelId);
            if (!m) return;
            const p = getPaper(item.paperId);
            const sc = S.buildScene(m, m.steps.length, 0, {
              width: 120, height: 120, pitchDeg: 50, yawDeg: 32, hideGuides: true
            });
            const div = document.createElement('div');
            div.className = 'ori-gallery-item';
            div.innerHTML = A.renderStaticSVG(sc, p) + '<div>' + m.name + '</div>';
            elGalleryShelf.appendChild(div);
          });
        }
      }
    }

    // --- 2. 접기 작업대 컨트롤 ---
    function startModel(modelId, startStep, paperId) {
      const m = C.getModel(modelId) || C.MODELS[0];
      state.model = m;
      state.stepIndex = Math.max(0, Math.min(m.steps.length - 1, startStep || 0));
      state.selectedPaperId = paperId || m.defaultPaper || state.selectedPaperId;
      state.progress = 0;
      state.busy = false;
      state.unfoldingCrease = false;
      state.unfoldT = 0;
      state.isUnfolded = false;
      state.peekMode = false;
      state.peekPitch = 0;
      state.peekYaw = 0;
      state.ironingProgress = 0;
      if (btnUnfoldToggle) btnUnfoldToggle.setAttribute('aria-pressed', 'false');
      if (btnPeekToggle) btnPeekToggle.setAttribute('aria-pressed', 'false');
      showScreen('play');
    }

    function updatePlayChrome() {
      const m = state.model;
      const step = m.steps[state.stepIndex];
      if (!step) return;

      if (elPlayModelName) elPlayModelName.textContent = m.name;
      if (elStepCounter) elStepCounter.textContent = (state.stepIndex + 1) + ' / ' + m.steps.length;
      if (elActionBadge) elActionBadge.textContent = ACTION_LABELS[step.action.type] || '접기';
      if (elStepTitle) elStepTitle.textContent = step.title;
      if (elStepHint) elStepHint.textContent = step.hint;

      if (btnUndo) btnUndo.disabled = state.stepIndex === 0 || state.busy;
      if (btnRestartModel) btnRestartModel.disabled = state.stepIndex === 0 || state.busy;

      // 챕터 세그먼트 바
      if (elChapterBar) {
        elChapterBar.innerHTML = '';
        (m.chapters || []).forEach(function (ch) {
          const div = document.createElement('div');
          const cls = ch.id < step.chapter
            ? 'ori-chapter-seg ori-chapter-seg--done'
            : ch.id === step.chapter
              ? 'ori-chapter-seg ori-chapter-seg--active'
              : 'ori-chapter-seg';
          div.className = cls;
          div.textContent = (ch.id + 1) + '. ' + ch.title;
          elChapterBar.appendChild(div);
        });
      }

      // 단계 이동 점(도트)
      if (elStepDots) {
        elStepDots.innerHTML = '';
        m.steps.forEach(function (s, idx) {
          const dot = document.createElement('button');
          dot.type = 'button';
          dot.className = 'ori-dot' +
            (idx === state.stepIndex ? ' ori-dot--active' : idx < state.stepIndex ? ' ori-dot--done' : '');
          dot.setAttribute('aria-label', (idx + 1) + '단계: ' + s.title);
          dot.disabled = idx > state.stepIndex; // 완료한 이전 단계 어디든 자유 이동
          dot.addEventListener('click', function () {
            if (state.busy || idx >= state.stepIndex) return;
            if (audio) audio.playClick();
            state.stepIndex = idx;
            state.progress = 0;
            updatePlayChrome();
            renderPlayFrame();
            scheduleIdleDemo();
          });
          elStepDots.appendChild(dot);
        });
      }
    }

    function renderPlayFrame() {
      if (state.screen !== 'play' || !playRenderer) return;
      const scene = S.buildScene(state.model, state.stepIndex, state.progress, {
        width: state.stageSize,
        height: state.stageSize,
        idlePhase: state.busy || state.isUnfolded || state.peekMode ? undefined : state.idlePhase,
        reducedMotion: prefersReducedMotion(),
        unfolding: state.unfoldingCrease,
        unfoldT: state.unfoldT,
        peekPitch: state.peekPitch,
        peekYaw: state.peekYaw,
        ironingProgress: state.ironingProgress,
        hideGuides: state.isUnfolded || state.peekMode
      });
      state.lastScene = scene;
      playRenderer.render(scene, getPaper(state.selectedPaperId));
      if (guideOverlay) guideOverlay.update(scene);
    }

    function animateValue(from, to, ms, easeFn, onUpdate, onDone) {
      if (prefersReducedMotion() || ms <= 0) {
        onUpdate(to);
        if (onDone) onDone();
        return;
      }
      const start = performance.now();
      function tick(now) {
        const raw = Math.min(1, (now - start) / ms);
        const val = from + (to - from) * (easeFn ? easeFn(raw) : raw);
        onUpdate(val);
        if (raw < 1) {
          requestAnimationFrame(tick);
        } else if (onDone) {
          onDone();
        }
      }
      requestAnimationFrame(tick);
    }

    function scheduleIdleDemo() {
      clearTimeout(idleTimer);
      if (prefersReducedMotion() || state.screen !== 'play' || state.busy || state.isUnfolded) return;
      idleTimer = setTimeout(function () {
        if (state.screen === 'play' && !state.busy && state.progress === 0 && !state.isUnfolded) {
          playGhostDemo();
        }
      }, TIMING.IDLE_DEMO_DELAY_MS);
    }

    /** "이렇게 접혀요" 느린 3D 시연 */
    function playGhostDemo() {
      if (state.busy || state.screen !== 'play') return;
      if (state.isUnfolded) toggleUnfold();
      state.busy = true;
      clearTimeout(idleTimer);
      animateValue(0, 0.92, TIMING.DEMO_MS * 0.6, easeInOutQuad, function (v) {
        state.progress = v;
        renderPlayFrame();
      }, function () {
        animateValue(0.92, 0, TIMING.DEMO_MS * 0.4, easeOutCubic, function (v) {
          state.progress = v;
          renderPlayFrame();
        }, function () {
          state.progress = 0;
          state.busy = false;
          renderPlayFrame();
        });
      });
    }

    /** 단계 확정: 착지 → 다림질 빛 스윕 → (crease면 펼치기) → 저장 → 다음 단계/완성 */
    function commitCurrentStep(fromProgress) {
      if (state.busy) return;
      state.busy = true;
      clearTimeout(idleTimer);
      const step = state.model.steps[state.stepIndex];
      const type = step.action.type;

      // 동작별 효과음
      if (audio) {
        if (type === 'turnOver' || type === 'rotate') audio.playFlipWhoosh();
        else if (type === 'squashOrOpen' || type === 'reverseFold') audio.playPocketCrinkle();
      }

      const remainingMs = Math.max(120, Math.round(TIMING.AUTO_FOLD_MS * (1 - fromProgress)));
      animateValue(fromProgress, 1, remainingMs, easeOutCubic, function (v) {
        state.progress = v;
        renderPlayFrame();
      }, function () {
        if (audio && (type === 'valley' || type === 'mountain' || type === 'crease')) {
          audio.playCreaseIron();
        }

        // 주름 다림질 글로우
        animateValue(0, 1, TIMING.IRONING_MS, null, function (p) {
          state.ironingProgress = p;
          renderPlayFrame();
        }, function () {
          state.ironingProgress = 0;

          function finishStep() {
            const nextCount = state.stepIndex + 1;
            const saved = C.recordFold(state.progression, state.model.id, nextCount, state.selectedPaperId);
            saveProgression(saved);

            if (step.milestone) {
              showMilestone(step.milestone);
              if (audio) audio.playSuccess(true);
            } else if (nextCount < state.model.steps.length) {
              if (audio) audio.playSuccess(false);
            }

            if (nextCount >= state.model.steps.length) {
              state.busy = false;
              enterCompleteScreen();
            } else {
              state.stepIndex = nextCount;
              state.progress = 0;
              state.unfoldingCrease = false;
              state.peekPitch = 0;
              state.peekYaw = 0;
              state.busy = false;
              updatePlayChrome();
              renderPlayFrame();
              scheduleIdleDemo();
            }
          }

          // crease 타입은 주름 확정 후 스르륵 다시 펼쳐지며 영구 주름선 각인!
          if (type === 'crease') {
            state.unfoldingCrease = true;
            animateValue(0, 1, TIMING.UNFOLD_CREASES_MS, easeOutCubic, function (v) {
              state.progress = v;
              renderPlayFrame();
            }, finishStep);
          } else {
            finishStep();
          }
        });
      });
    }

    /** 되돌리기: 이전 단계를 접힌 상태에서 펼쳐 보이는 부드러운 애니메이션 */
    function undoStep() {
      if (state.busy || state.stepIndex <= 0) return;
      state.busy = true;
      clearTimeout(idleTimer);
      state.stepIndex -= 1;
      state.progress = 1;
      updatePlayChrome();
      if (audio) audio.playFlipWhoosh();
      animateValue(1, 0, TIMING.AUTO_FOLD_MS * 0.85, easeOutCubic, function (v) {
        state.progress = v;
        renderPlayFrame();
      }, function () {
        state.progress = 0;
        state.busy = false;
        updatePlayChrome();
        renderPlayFrame();
        scheduleIdleDemo();
      });
    }

    function toggleUnfold() {
      if (state.busy) return;
      state.isUnfolded = !state.isUnfolded;
      if (btnUnfoldToggle) btnUnfoldToggle.setAttribute('aria-pressed', state.isUnfolded ? 'true' : 'false');
      if (audio) audio.playPocketCrinkle();
      animateValue(state.unfoldT, state.isUnfolded ? 1 : 0, 420, easeInOutQuad, function (v) {
        state.unfoldT = v;
        renderPlayFrame();
      });
    }

    // --- 포인터 인터랙션 (직접 플랩 잡기 / 축 사영 드래그 / 탭 / 3D 엿보기) ---
    function bindPlayStageEvents() {
      if (!elStageBox) return;
      let pointerId = null;
      let startX = 0, startY = 0;
      let lastX = 0, lastY = 0;
      let draggingPeek = false;
      let wrongDirWarned = false;

      elStageBox.addEventListener('pointerdown', function (e) {
        if (state.screen !== 'play' || state.busy || state.isUnfolded) return;
        pointerId = e.pointerId;
        startX = lastX = e.clientX;
        startY = lastY = e.clientY;
        wrongDirWarned = false;
        draggingPeek = state.peekMode || e.button === 2 || e.shiftKey;
        clearTimeout(idleTimer);
        if (elStageBox.setPointerCapture) {
          try { elStageBox.setPointerCapture(pointerId); } catch (_) {}
        }
      });

      elStageBox.addEventListener('pointermove', function (e) {
        if (pointerId === null || e.pointerId !== pointerId) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        const stepDx = e.clientX - lastX;
        const stepDy = e.clientY - lastY;
        lastX = e.clientX;
        lastY = e.clientY;

        if (draggingPeek) {
          state.peekYaw = Math.max(-40, Math.min(40, state.peekYaw + stepDx * 0.35));
          state.peekPitch = Math.max(-34, Math.min(12, state.peekPitch - stepDy * 0.28));
          renderPlayFrame();
          return;
        }

        // 기하 파생 foldAxis(+y 위쪽 → 화면 -y 변환)에 사영
        const axis = state.lastScene ? state.lastScene.foldAxis : { x: 0, y: 1 };
        const screenAxisX = axis.x;
        const screenAxisY = -axis.y;
        const projPx = dx * screenAxisX + dy * screenAxisY;
        const dragSpan = Math.max(120, state.stageSize * 0.44);
        const ratio = projPx / dragSpan;

        if (ratio < -0.18 && !wrongDirWarned) {
          wrongDirWarned = true;
          if (audio) audio.playError();
          showFeedback('화살표 방향으로 밀어볼까요?', 1500);
        }

        const nextP = Math.max(0, Math.min(1, ratio));
        if (Math.abs(nextP - state.progress) > 0.004) {
          const speed = Math.hypot(stepDx, stepDy) / 24;
          if (audio) audio.playRustle(speed, nextP);
          state.progress = nextP;
          renderPlayFrame();
        }
      });

      function onPointerEnd(e) {
        if (pointerId === null || e.pointerId !== pointerId) return;
        const moved = Math.hypot(e.clientX - startX, e.clientY - startY);
        pointerId = null;

        if (draggingPeek) {
          if (!state.peekMode) {
            animateValue(1, 0, 260, easeOutCubic, function (v) {
              state.peekPitch *= v;
              state.peekYaw *= v;
              renderPlayFrame();
            }, function () { state.peekPitch = 0; state.peekYaw = 0; renderPlayFrame(); });
          }
          return;
        }

        if (moved < TIMING.TAP_MAX_PX) {
          commitCurrentStep(0);
          return;
        }

        if (state.progress >= TIMING.COMMIT_THRESHOLD) {
          commitCurrentStep(state.progress);
        } else {
          if (state.progress >= TIMING.ENCOURAGE_THRESHOLD) {
            showFeedback('거의 다 접었어요! 조금만 더 밀어주세요!', 1600);
          }
          animateValue(state.progress, 0, 260, easeOutCubic, function (v) {
            state.progress = v;
            renderPlayFrame();
          }, function () {
            state.progress = 0;
            renderPlayFrame();
            scheduleIdleDemo();
          });
        }
      }

      elStageBox.addEventListener('pointerup', onPointerEnd);
      elStageBox.addEventListener('pointercancel', onPointerEnd);
    }

    // --- 3. 살아있는 3D 완성 무대 (Phase 5: 360° 턴테이블 + 놀이 액션 + 타임랩스 + 컨페티) ---
    function enterCompleteScreen() {
      state.orbitPitch = 48;
      state.orbitYaw = 28;
      state.completeUnfoldT = 0;
      state.completeIsUnfolded = false;
      state.finalePlaying = false;
      state.finalePhase = 0;
      state.timelapseActive = false;

      if (elCompleteName) elCompleteName.textContent = state.model.name + ' 완성!';
      if (elCompletePraise) {
        elCompletePraise.textContent = PRAISES[state.praiseIndex % PRAISES.length];
        state.praiseIndex++;
      }
      if (btnFinalePlay && state.model.finaleAction) {
        btnFinalePlay.textContent = state.model.finaleAction.label;
      }
      if (btnCompleteUnfold) btnCompleteUnfold.textContent = '펼쳐 보기';

      showScreen('complete');
      if (audio) audio.playComplete();
      if (typeof navigator !== 'undefined' && navigator.vibrate && !prefersReducedMotion()) {
        try { navigator.vibrate([40, 60, 80]); } catch (_) {}
      }
      if (!prefersReducedMotion()) launchConfetti();
    }

    function renderCompleteScreen() {
      if (state.screen !== 'complete' || !completeRenderer) return;
      const m = state.model;
      const paper = getPaper(state.selectedPaperId);
      let stepIdx = m.steps.length;
      let prog = 0;
      let pitch = state.orbitPitch;
      let yaw = state.orbitYaw;

      if (state.timelapseActive) {
        stepIdx = Math.min(m.steps.length - 1, state.timelapseStep);
        prog = state.timelapseT;
        pitch = 68;
        yaw = 12 * Math.sin(state.timelapseStep * 0.6);
      } else if (state.finalePlaying) {
        const act = m.finaleAction ? m.finaleAction.id : '';
        const ph = state.finalePhase;
        if (act === 'flap') {
          // 실제 3D 종이학 날개 힌지를 부드럽게 펄럭임!
          stepIdx = m.steps.length - 1;
          prog = 0.72 + 0.28 * Math.sin(ph * 4.5);
          pitch = 46 + 5 * Math.sin(ph * 4.5);
        } else if (act === 'fly') {
          // 3D 비행기 선회 비행!
          yaw = state.orbitYaw + ph * 90;
          pitch = 40 + 16 * Math.sin(ph * 2.2);
        } else if (act === 'float') {
          // 3D 종이배 물결 흔들림!
          pitch = 48 + 9 * Math.sin(ph * 2.6);
          yaw = state.orbitYaw + 14 * Math.cos(ph * 1.9);
        } else if (act === 'pour') {
          pitch = 56 + 10 * Math.sin(ph * 3.0);
        }
      }

      const scene = S.buildScene(m, stepIdx, prog, {
        width: state.stageSize,
        height: state.stageSize,
        pitchDeg: pitch,
        yawDeg: yaw,
        unfoldT: state.timelapseActive ? 0 : state.completeUnfoldT,
        hideGuides: true,
        reducedMotion: prefersReducedMotion()
      });
      const fxOpts = state.finalePlaying && root.OrigamiFinaleFX ? {
        fx: root.OrigamiFinaleFX,
        actionId: m.finaleAction ? m.finaleAction.id : null,
        phase: state.finalePhase,
        reducedMotion: prefersReducedMotion()
      } : null;
      completeRenderer.render(scene, paper, fxOpts);
    }

    function bindCompleteTurntable() {
      if (!elCompleteStageBox) return;
      let ptr = null, lx = 0, ly = 0;
      elCompleteStageBox.addEventListener('pointerdown', function (e) {
        ptr = e.pointerId; lx = e.clientX; ly = e.clientY;
        state.timelapseActive = false;
        if (elCompleteStageBox.setPointerCapture) {
          try { elCompleteStageBox.setPointerCapture(ptr); } catch (_) {}
        }
      });
      elCompleteStageBox.addEventListener('pointermove', function (e) {
        if (ptr === null || e.pointerId !== ptr) return;
        state.orbitYaw += (e.clientX - lx) * 0.55;
        state.orbitPitch = Math.max(-70, Math.min(86, state.orbitPitch - (e.clientY - ly) * 0.45));
        lx = e.clientX; ly = e.clientY;
        renderCompleteScreen();
      });
      function up(e) { if (e.pointerId === ptr) ptr = null; }
      elCompleteStageBox.addEventListener('pointerup', up);
      elCompleteStageBox.addEventListener('pointercancel', up);
    }

    function launchConfetti() {
      if (!elConfettiCanvas) return;
      const ctx = elConfettiCanvas.getContext('2d');
      if (!ctx) return;
      const w = elConfettiCanvas.width;
      const h = elConfettiCanvas.height;
      const colors = ['#F27D72', '#6CB8E6', '#68C4A0', '#F4C95D', '#A88EE0', '#FAF5EB'];
      const pieces = [];
      for (let i = 0; i < 110; i++) {
        pieces.push({
          x: w * 0.5 + (Math.random() - 0.5) * w * 0.4,
          y: h * 0.3 + (Math.random() - 0.5) * 40,
          vx: (Math.random() - 0.5) * 6.5,
          vy: -3 - Math.random() * 5.5,
          size: 5 + Math.random() * 6,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 0.25,
          color: colors[i % colors.length]
        });
      }
      const tStart = performance.now();
      function frame(now) {
        const elapsed = now - tStart;
        ctx.clearRect(0, 0, w, h);
        if (elapsed > TIMING.CONFETTI_MS || state.screen !== 'complete') return;
        const fade = Math.max(0, 1 - Math.max(0, elapsed - 1800) / 1100);
        ctx.globalAlpha = fade;
        pieces.forEach(function (p) {
          p.x += p.vx;
          p.y += p.vy;
          p.vy += 0.16;
          p.rot += p.vrot;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
          ctx.restore();
        });
        ctx.globalAlpha = 1;
        requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    }

    // --- 연속 애니메이션 루프 (살랑거림 + 턴테이블 놀이 + 타임랩스) ---
    let lastTickTime = performance.now();
    function mainLoop(now) {
      const dt = Math.min(0.05, (now - lastTickTime) / 1000);
      lastTickTime = now;

      if (state.screen === 'play' && !state.busy && state.progress === 0 && !state.isUnfolded && !prefersReducedMotion()) {
        state.idlePhase += dt * 3.1;
        renderPlayFrame();
      } else if (state.screen === 'complete') {
        if (state.timelapseActive) {
          state.timelapseT += (dt * 1000) / TIMING.TIMELAPSE_STEP_MS;
          if (state.timelapseT >= 1) {
            state.timelapseT = 0;
            state.timelapseStep += 1;
            if (state.timelapseStep >= state.model.steps.length) {
              state.timelapseActive = false;
            }
          }
          renderCompleteScreen();
        } else if (state.finalePlaying && !prefersReducedMotion()) {
          state.finalePhase += dt;
          if (state.finalePhase > 3.6) state.finalePlaying = false;
          renderCompleteScreen();
        }
      }
      rafId = requestAnimationFrame(mainLoop);
    }

    // --- 버튼 & 키보드 바인딩 ---
    muteButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (audio) audio.toggleMute();
        syncMuteUI();
      });
    });

    if (btnResumeGo) {
      btnResumeGo.addEventListener('click', function () {
        const res = state.progression.resume;
        if (res) startModel(res.modelId, res.stepIndex, res.paperId);
      });
    }
    if (btnBackSelect) btnBackSelect.addEventListener('click', function () { showScreen('select'); });
    if (btnFoldNow) btnFoldNow.addEventListener('click', function () { commitCurrentStep(state.progress); });
    if (btnUndo) btnUndo.addEventListener('click', undoStep);
    if (btnDemo) btnDemo.addEventListener('click', playGhostDemo);
    if (btnUnfoldToggle) btnUnfoldToggle.addEventListener('click', toggleUnfold);
    if (btnPeekToggle) {
      btnPeekToggle.addEventListener('click', function () {
        state.peekMode = !state.peekMode;
        btnPeekToggle.setAttribute('aria-pressed', state.peekMode ? 'true' : 'false');
        if (!state.peekMode) { state.peekPitch = 0; state.peekYaw = 0; }
        else showFeedback('화면을 드래그해 3D로 돌려보세요!', 1500);
        renderPlayFrame();
      });
    }
    if (btnRestartModel) {
      btnRestartModel.addEventListener('click', function () {
        if (state.busy || state.stepIndex === 0) return;
        startModel(state.model.id, 0, state.selectedPaperId);
        showFeedback('처음 단계로 돌아왔어요!', 1400);
      });
    }
    if (btnReadAloud) {
      btnReadAloud.addEventListener('click', function () {
        const step = state.model.steps[state.stepIndex];
        if (!step) return;
        const txt = step.title + '. ' + step.hint;
        if (window.ReadAloud && typeof window.ReadAloud.speak === 'function') {
          window.ReadAloud.speak(txt);
        } else if (typeof window !== 'undefined' && window.speechSynthesis) {
          window.speechSynthesis.cancel();
          const u = new SpeechSynthesisUtterance(txt);
          u.lang = 'ko-KR';
          window.speechSynthesis.speak(u);
        }
      });
    }

    if (btnCompleteHome) btnCompleteHome.addEventListener('click', function () { showScreen('select'); });
    if (btnCompleteAgain) btnCompleteAgain.addEventListener('click', function () { startModel(state.model.id, 0, state.selectedPaperId); });
    if (btnFinalePlay) {
      btnFinalePlay.addEventListener('click', function () {
        state.timelapseActive = false;
        state.finalePlaying = true;
        state.finalePhase = 0;
        if (audio) audio.playSuccess(true);
      });
    }
    if (btnCompleteUnfold) {
      btnCompleteUnfold.addEventListener('click', function () {
        state.timelapseActive = false;
        state.finalePlaying = false;
        state.completeIsUnfolded = !state.completeIsUnfolded;
        btnCompleteUnfold.textContent = state.completeIsUnfolded ? '다시 접기' : '펼쳐 보기';
        if (audio) audio.playPocketCrinkle();
        animateValue(state.completeUnfoldT, state.completeIsUnfolded ? 1 : 0, 500, easeInOutQuad, function (v) {
          state.completeUnfoldT = v;
          renderCompleteScreen();
        });
      });
    }
    if (btnCompleteTimelapse) {
      btnCompleteTimelapse.addEventListener('click', function () {
        state.finalePlaying = false;
        state.completeUnfoldT = 0;
        state.timelapseActive = true;
        state.timelapseStep = 0;
        state.timelapseT = 0;
      });
    }

    // 키보드 접근성 (Enter/Space/화살표 = 접기, Backspace = 되돌리기)
    document.addEventListener('keydown', function (e) {
      if (state.screen !== 'play' || state.busy) return;
      if (e.key === 'Enter' || e.key === ' ' || e.key.indexOf('Arrow') === 0) {
        e.preventDefault();
        commitCurrentStep(state.progress);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        undoStep();
      }
    });

    // 클라우드 동기화 수신 시 목록 자동 재렌더
    window.addEventListener('sync-stats-updated', function () {
      state.progression = loadProgression();
      if (state.screen === 'select') renderSelectScreen();
    });

    window.addEventListener('resize', function () {
      if (state.screen === 'play') { resizeStage(elStageBox, playRenderer); renderPlayFrame(); }
      else if (state.screen === 'complete') { resizeStage(elCompleteStageBox, completeRenderer); renderCompleteScreen(); }
    });

    bindPlayStageEvents();
    bindCompleteTurntable();
    syncMuteUI();
    showScreen('select');
    if (typeof requestAnimationFrame === 'function') {
      rafId = requestAnimationFrame(mainLoop);
    }

    // --- 기존 계약 호환 테스트 표면 (window.OrigamiGame) ---
    const api = {
      TIMING: TIMING,
      getState: function () {
        return {
          screen: state.screen,
          modelId: state.model.id,
          stepIndex: state.stepIndex,
          totalSteps: state.model.steps.length,
          progress: state.progress,
          paperId: state.selectedPaperId,
          busy: state.busy,
          progression: state.progression
        };
      },
      startModel: startModel,
      foldCurrent: function () { commitCurrentStep(state.progress); },
      undo: undoStep,
      toggleUnfold: toggleUnfold,
      playDemo: playGhostDemo,
      destroy: function () {
        clearTimeout(idleTimer);
        if (rafId) cancelAnimationFrame(rafId);
      }
    };

    root.OrigamiGame = api;
    return api;
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initOrigamiApp);
    } else {
      initOrigamiApp();
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);