/**
 * games/origami/origami-input.js
 * 작업대 포인터(드래그·탭·3D 엿보기) · 전역 키보드 · 단계 점 화살표 · 완성 무대 턴테이블.
 * 상태는 origami.js와 참조 공유하는 state 객체를 직접 읽고 쓰며,
 * 접기·되돌리기·렌더·고스트 데모 같은 동작은 컨텍스트 콜백으로 위임한다.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.OrigamiInput = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // 전역 접기 키가 브라우저 기본 활성화(버튼 클릭·위젯 탐색)를 빼앗지 않게 하는 선택자.
  const INTERACTIVE_SELECTOR =
    'button, a[href], input, select, textarea, [role="button"], [role="tab"], [role="radio"], [contenteditable="true"]';

  function attach(ctx) {
    const state = ctx.state;
    const T = ctx.timing;

    function interactiveAncestor(target) {
      if (!target || typeof target.closest !== 'function') return null;
      return target.closest(INTERACTIVE_SELECTOR);
    }

    // --- 작업대 포인터: 직접 플랩 잡기 / 축 사영 드래그 / 탭 / 3D 엿보기 ---
    function bindPlayStage() {
      const elStageBox = ctx.stageBox;
      if (!elStageBox) return;
      let pointerId = null;
      let startX = 0, startY = 0;
      let lastX = 0, lastY = 0;
      let draggingPeek = false;
      let wrongDirWarned = false;

      elStageBox.addEventListener('pointerdown', function (e) {
        if (state.screen !== 'play' || state.timeUp) return;
        // 고스트 데모 중에는 포인터 조작이 시연을 즉시 멈추고 접기를 이어받는다.
        if (state.demoActive) ctx.cancelGhostDemo();
        if (state.busy || state.isUnfolded) return;
        if (e.button !== 0 && e.button !== 2) return; // 좌클릭(접기)·우클릭(엿보기)만 인정
        pointerId = e.pointerId;
        startX = lastX = e.clientX;
        startY = lastY = e.clientY;
        wrongDirWarned = false;
        draggingPeek = state.peekMode || e.button === 2 || e.shiftKey;
        ctx.clearIdleTimer();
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
          ctx.renderPlayFrame();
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
          const a = ctx.audio();
          if (a) a.playError();
          ctx.showFeedback('화살표 방향으로 밀어볼까요?', 1500);
        }

        const nextP = Math.max(0, Math.min(1, ratio));
        if (Math.abs(nextP - state.progress) > 0.004) {
          const speed = Math.hypot(stepDx, stepDy) / 24;
          const a = ctx.audio();
          if (a) a.playRustle(speed, nextP);
          state.progress = nextP;
          ctx.renderPlayFrame();
        }
      });

      function onPointerEnd(e) {
        if (pointerId === null || e.pointerId !== pointerId) return;
        const moved = Math.hypot(e.clientX - startX, e.clientY - startY);
        pointerId = null;

        if (draggingPeek) {
          if (!state.peekMode) {
            ctx.animateValue(1, 0, 260, ctx.easeOutCubic, function (v) {
              state.peekPitch *= v;
              state.peekYaw *= v;
              ctx.renderPlayFrame();
            }, function () { state.peekPitch = 0; state.peekYaw = 0; ctx.renderPlayFrame(); });
          }
          return;
        }

        if (moved < T.TAP_MAX_PX) {
          ctx.commitStep(0);
          return;
        }

        if (state.progress >= T.COMMIT_THRESHOLD) {
          ctx.commitStep(state.progress);
        } else {
          if (state.progress >= T.ENCOURAGE_THRESHOLD) {
            ctx.showFeedback('거의 다 접었어요! 조금만 더 밀어주세요!', 1600);
          }
          ctx.animateValue(state.progress, 0, 260, ctx.easeOutCubic, function (v) {
            state.progress = v;
            ctx.renderPlayFrame();
          }, function () {
            state.progress = 0;
            ctx.renderPlayFrame();
            ctx.scheduleIdleDemo();
          });
        }
      }

      elStageBox.addEventListener('pointerup', onPointerEnd);
      elStageBox.addEventListener('pointercancel', onPointerEnd);
      // 캡처가 중간에 끊기면(창 이탈·포인터 상실) 접기·엿보기가 고착되지 않게 정리한다.
      elStageBox.addEventListener('lostpointercapture', onPointerEnd);
      // 우클릭 3D 엿보기 중 브라우저 컨텍스트 메뉴가 조작을 가리지 않게 한다(캔버스 한정).
      elStageBox.addEventListener('contextmenu', function (e) { e.preventDefault(); });
      if (typeof window !== 'undefined' && window.addEventListener) {
        window.addEventListener('blur', function () {
          if (pointerId === null) return;
          const wasPeek = draggingPeek;
          pointerId = null;
          if (wasPeek && !state.peekMode) {
            ctx.animateValue(1, 0, 260, ctx.easeOutCubic, function (v) {
              state.peekPitch *= v;
              state.peekYaw *= v;
              ctx.renderPlayFrame();
            }, function () { state.peekPitch = 0; state.peekYaw = 0; ctx.renderPlayFrame(); });
          }
        });
      }
    }

    // --- 전역 키보드 (Enter/Space/화살표 = 접기, Backspace = 되돌리기) ---
    // 포커스가 버튼·탭·라디오 등 인터랙티브 요소에 있으면 전역 접기를 실행하지 않고
    // 브라우저의 기본 활성화에 양보한다(1회 입력으로 2단계가 접히던 충돌 방지).
    function bindKeyboard() {
      if (typeof document === 'undefined' || !document.addEventListener) return;
      document.addEventListener('keydown', function (e) {
        if (state.screen !== 'play' || state.busy || state.timeUp) return;
        if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
        const interactive = interactiveAncestor(e.target);
        if (e.key === 'Enter' || e.key === ' ' || e.key.indexOf('Arrow') === 0) {
          if (interactive) return; // 버튼 클릭·위젯 탐색에 양보
          if (e.repeat) return;    // 길게 눌러도 한 번씩만 접기
          e.preventDefault();
          ctx.commitStep(state.progress);
        } else if (e.key === 'Backspace') {
          if (e.target && typeof e.target.closest === 'function' &&
              e.target.closest('input, textarea, [contenteditable="true"]')) return;
          e.preventDefault();
          ctx.undoStep();
        }
      });
    }

    // --- 단계 점 tablist 안에서 화살표로 완료 단계를 이동한다 ---
    function bindStepDots() {
      const elStepDots = ctx.stepDots;
      if (!elStepDots || !elStepDots.addEventListener) return;
      elStepDots.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        const dots = [];
        for (let i = 0; i < elStepDots.children.length; i++) {
          const child = elStepDots.children[i];
          if (child && !child.disabled) dots.push(child);
        }
        if (!dots.length) return;
        const current = document.activeElement;
        let idx = dots.indexOf(current);
        if (idx === -1) idx = 0;
        else idx = (idx + (e.key === 'ArrowRight' ? 1 : -1) + dots.length) % dots.length;
        e.preventDefault();
        e.stopPropagation();
        if (typeof dots[idx].focus === 'function') dots[idx].focus();
      });
    }

    // --- 완성 무대 360° 턴테이블 드래그 ---
    function bindCompleteTurntable() {
      const elCompleteStageBox = ctx.completeStageBox;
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
        ctx.renderCompleteScreen();
      });
      function up(e) { if (e.pointerId === ptr) ptr = null; }
      elCompleteStageBox.addEventListener('pointerup', up);
      elCompleteStageBox.addEventListener('pointercancel', up);
      // 완성 무대 턴테이블도 우클릭 드래그를 지원하므로 컨텍스트 메뉴만 막는다.
      elCompleteStageBox.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    }

    bindPlayStage();
    bindKeyboard();
    bindStepDots();
    bindCompleteTurntable();

    return { destroy: function () {} };
  }

  return { attach: attach };
});