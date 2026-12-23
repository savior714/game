/**
 * QuizUICore - 퀴즈 화면 공용 코드
 *
 * 다른 과목(수학·국어·과학·영어)이 함께 쓰는 타이머, 통계 모달,
 * 정답 흐름을 만듭니다. 각 과목은 자기 상태 값을 넣어 주는 함수를 건네고,
 * 이 코드는 화면에 보이는 부분만 맡습니다.
 */
(function (global) {
  'use strict';

  function byId(id) {
    return document.getElementById(id);
  }

  function createTimerCore(options) {
    var getTimeLimit = options.getTimeLimit;
    var getTimeLeft = options.getTimeLeft;
    var setTimeLeft = options.setTimeLeft;
    var getTimerInterval = options.getTimerInterval;
    var setTimerInterval = options.setTimerInterval;
    var onTimeout = options.onTimeout;
    var useGameCardDanger = options.useGameCardDanger;
    var paused = false;

    function clearDangerClasses() {
      var bar = byId('timer-bar');
      var label = byId('timer-label');
      if (bar) bar.classList.remove('warn', 'danger');
      if (label) label.classList.remove('danger');
      if (useGameCardDanger) {
        const card = byId('game-card');
        if (card) card.classList.remove('time-danger');
      }
    }

    function updateTimerUI() {
      var limit = getTimeLimit();
      var left = getTimeLeft();
      var pct = limit > 0 ? (left / limit) * 100 : 0;
      var text = byId('timer-text');
      var bar = byId('timer-bar');
      var label = byId('timer-label');
      if (text) text.textContent = Math.ceil(left);
      clearDangerClasses();
      if (bar) bar.style.width = pct + '%';
      if (pct <= 25) {
        if (bar) bar.classList.add('danger');
        if (label) label.classList.add('danger');
        if (useGameCardDanger) {
          const card = byId('game-card');
          if (card) card.classList.add('time-danger');
        }
      } else if (pct <= 50) {
        if (bar) bar.classList.add('warn');
      }
    }

    function startInterval() {
      var id = setInterval(function () {
        setTimeLeft(getTimeLeft() - 0.25);
        if (getTimeLeft() <= 0) {
          setTimeLeft(0);
          updateTimerUI();
          stopTimer();
          onTimeout();
        } else {
          updateTimerUI();
        }
      }, 250);
      setTimerInterval(id);
    }

    function stopTimer() {
      paused = false;
      clearInterval(getTimerInterval());
      setTimerInterval(null);
      clearDangerClasses();
    }

    function startTimer() {
      stopTimer();
      setTimeLeft(getTimeLimit());
      updateTimerUI();
      startInterval();
    }

    function pauseTimer() {
      if (getTimerInterval() === null) return;
      clearInterval(getTimerInterval());
      setTimerInterval(null);
      paused = true;
    }

    function resumeTimer() {
      if (!paused) return;
      paused = false;
      if (getTimeLeft() <= 0) return;
      updateTimerUI();
      startInterval();
    }

    return {
      startTimer: startTimer,
      stopTimer: stopTimer,
      pauseTimer: pauseTimer,
      resumeTimer: resumeTimer,
      updateTimerUI: updateTimerUI,
    };
  }

  function createStatsModalCore(options) {
    var renderStatsTable = options.renderStatsTable;
    var timerCore = options.timerCore;
    var focusTrapHandler = null;
    var statsButtonBound = false;

    function modal() { return byId('stats-modal'); }

    function backgroundSiblings() {
      var box = modal();
      if (!box || !box.parentElement) return [];
      var result = [];
      for (let i = 0; i < box.parentElement.children.length; i++) {
        const child = box.parentElement.children[i];
        if (child === box || child.tagName === 'SCRIPT') continue;
        result.push(child);
      }
      return result;
    }

    function snapshotInert(siblings) {
      var snapshot = new Map();
      siblings.forEach(function (el) {
        if (el instanceof HTMLElement) snapshot.set(el, el.inert);
      });
      return snapshot;
    }

    function applyInert(siblings, value) {
      siblings.forEach(function (el) {
        if (el instanceof HTMLElement) {
          try { el.inert = value; } catch (e) { /* 무시 */ }
        }
      });
    }

    function restoreInert(snapshot) {
      if (!snapshot || !(snapshot instanceof Map)) return;
      snapshot.forEach(function (inertValue, el) {
        if (el instanceof HTMLElement && el.inert !== inertValue) {
          try { el.inert = inertValue; } catch (e) { /* 무시 */ }
        }
      });
    }

    function tabbableElements() {
      var box = modal();
      if (!box) return [];
      var found = box.querySelectorAll(
        'a[href], button:not([disabled]):not([tabindex="-1"]), textarea:not([disabled]):not([tabindex="-1"]), input:not([disabled]):not([tabindex="-1"]), select:not([disabled]):not([tabindex="-1"]), [tabindex]:not([tabindex="-1"])'
      );
      var result = [];
      found.forEach(function (el) {
        if (!el.offsetParent && el.style.display === 'none') return;
        if (el.offsetWidth === 0 && el.offsetHeight === 0) return;
        result.push(el);
      });
      return result;
    }

    function onModalKeydown(e) {
      if (e.key === 'Escape') { closeStats(); return; }
      if (e.key !== 'Tab') return;
      var tabbable = tabbableElements();
      if (tabbable.length === 0) return;
      var first = tabbable[0];
      var last = tabbable[tabbable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        try { last.focus(); } catch (err) { /* 무시 */ }
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        try { first.focus(); } catch (err) { /* 무시 */ }
      }
    }

    function attachFocusTrap() {
      var box = modal();
      if (focusTrapHandler || !box) return;
      focusTrapHandler = onModalKeydown;
      box.addEventListener('keydown', focusTrapHandler);
    }

    function detachFocusTrap() {
      var box = modal();
      if (box && focusTrapHandler) box.removeEventListener('keydown', focusTrapHandler);
      focusTrapHandler = null;
    }

    function openStats() {
      var box = modal();
      if (box && !box._inertSnapshot) {
        box._prevFocusTarget = document.activeElement || null;
        const siblings = backgroundSiblings();
        box._inertSnapshot = snapshotInert(siblings);
        if (timerCore) timerCore.pauseTimer();
        applyInert(siblings, true);
      }
      renderStatsTable();
      if (box) box.style.display = 'flex';
      attachFocusTrap();
      var closeBtn = byId('close-stats-btn');
      if (closeBtn && typeof closeBtn.focus === 'function') {
        try { closeBtn.focus(); } catch (e) { /* 무시 */ }
      }
    }

    function closeStats() {
      var box = modal();
      detachFocusTrap();
      if (box) box.style.display = 'none';
      var snapshot = box ? box._inertSnapshot : null;
      if (snapshot) {
        restoreInert(snapshot);
        box._inertSnapshot = null;
        if (timerCore) timerCore.resumeTimer();
      }
      var target = box ? box._prevFocusTarget : null;
      if (box) box._prevFocusTarget = null;
      if (target && typeof target.focus === 'function' && target.isConnected) {
        try { target.focus(); } catch (e) { /* 무시 */ }
      }
    }

    function onBackdropClick(e) {
      if (e.target === modal()) closeStats();
    }

    function bindControls() {
      if (!statsButtonBound) {
        const statsBtn = byId('stats-btn');
        if (statsBtn) {
          statsBtn.addEventListener('click', openStats);
          statsButtonBound = true;
        }
      }
      var closeBtn = byId('close-stats-btn');
      if (closeBtn && closeBtn.dataset.statsCloseBound !== 'true') {
        closeBtn.addEventListener('click', closeStats);
        closeBtn.dataset.statsCloseBound = 'true';
      }
      var box = modal();
      if (box && box.dataset.statsBackdropBound !== 'true') {
        box.addEventListener('click', onBackdropClick);
        box.dataset.statsBackdropBound = 'true';
      }
    }

    bindControls();

    return { openStats: openStats, closeStats: closeStats, onModalBackdrop: onBackdropClick };
  }

  function createAnswerFlowCore(options) {
    function evaluateStandard(value, button) {
      if (options.getAnswered()) return false;
      options.setAnswered(true);
      var elapsed = options.getTimeLimit() - options.getTimeLeft();
      options.stopTimer();
      options.markCorrectChoices();
      var answer = options.getAnswer();
      var context = { value: value, answer: answer, elapsed: elapsed, button: button };
      if (value === answer) {
        options.recordResult(true, elapsed, { given: value });
        options.onCorrect(context);
      } else {
        options.recordResult(false, elapsed, { given: value });
        options.onWrong(context);
      }
      options.showNextButton();
      return true;
    }
    return { evaluateStandard: evaluateStandard };
  }

  function createSequentialAnswerCore(options) {
    function finish(ok, context) {
      options.setAnswered(true);
      var elapsed = options.getTimeLimit() - options.getTimeLeft();
      options.stopTimer();
      options.recordResult(ok, elapsed);
      var full = Object.assign({}, context, { elapsed: elapsed });
      if (ok) options.onSuccess(full); else options.onFailure(full);
      options.showNextButton();
      return true;
    }
    return {
      finalizeSuccess: function (context) { return finish(true, context); },
      finalizeFailure: function (context) { return finish(false, context); },
    };
  }

  function handleQuestionError(err) {
    console.error('[QuizUICore] 문제 생성 에러:', err);
    var question = byId('question');
    var buttons = byId('answer-buttons');
    if (question) {
      question.innerHTML = '<div class="error-message">⚠️ 문제를 불러오지 못했어요.<br>다시 시도해주세요!</div>';
    }
    if (buttons) {
      buttons.innerHTML = '<button class="answer-btn" onclick="location.reload()">다시 시작 🔄</button>';
    }
  }

  /**
   * 연습 상태를 아이가 읽을 수 있는 짧은 말로 바꾼다.
   * 정답률·평균 시간 같은 수치는 아이 화면에 쓰지 않고 보호자 화면이 맡는다.
   * @param {number} attempts
   * @param {number} correct
   * @param {number} minData
   * @returns {string}
   */
  function describePracticeStatus(attempts, correct, minData) {
    var total = Math.max(0, Number(attempts) || 0);
    if (total < (Number(minData) || 1)) return '시작해 볼까요? 🌱';
    var accuracy = total > 0 ? Math.max(0, Number(correct) || 0) / total : 0;
    if (accuracy >= 0.8) return '잘하고 있어요! 🌟';
    if (accuracy >= 0.5) return '조금 더 연습해요 💪';
    return '천천히 함께 해요 🤝';
  }

  global.QuizUICore = {
    createTimerCore: createTimerCore,
    createStatsModalCore: createStatsModalCore,
    createAnswerFlowCore: createAnswerFlowCore,
    createSequentialAnswerCore: createSequentialAnswerCore,
    handleQuestionError: handleQuestionError,
    describePracticeStatus: describePracticeStatus,
  };
})(window);
