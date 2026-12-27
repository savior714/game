/**
 * games/origami/origami-storage.js
 * 종이접기 진행 저장 · 클라우드 동기화 수신 · 저장 실패 비차단 안내 · 놀이 시간 하루 상한.
 * DOM은 차단 오버레이 하나만 만지고, 나머지 화면 반응은 컨텍스트 콜백으로 위임한다.
 * 상태 객체는 origami.js와 참조 공유(state.progression, state.timeUp)한다.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(root);
  } else {
    root.OrigamiStorage = factory(root);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  function create(ctx) {
    const C = ctx.core;
    const state = ctx.state;
    const Allowance = ctx.allowance || null;
    let storageWarned = false;
    let allowanceTimer = null;
    let allowanceTickAt = 0;
    let allowancePendingMs = 0;
    let allowanceFlushAt = 0;

    // --- 저장 · SyncEngine · LocalBackup 연동 ---
    function loadProgression() {
      let txt = null;
      try {
        txt = localStorage.getItem(C.STORAGE_KEY);
      } catch (_) {
        return C.emptyState();
      }
      if (txt === null || txt === '') return C.emptyState();
      try {
        return C.migrateProgress(JSON.parse(txt));
      } catch (_) {
        // JSON 파손: 기본값으로 안전 초기화하되 _updated_at을 0으로 두어
        // 클라우드의 최신 기록을 빈 기본값이 덮어쓰지 않게 한다.
        try { console.warn('[origami] 저장된 진행 기록이 손상이어서 새로 시작합니다.'); } catch (_) {}
        const broken = C.emptyState();
        broken._updated_at = 0;
        return broken;
      }
    }

    function warnStorageOnce() {
      if (storageWarned) return;
      storageWarned = true;
      ctx.showFeedback('저장 공간이 부족해 지금 접는 기록은 브라우저를 닫으면 사라질 수 있어요', 3200);
    }

    function saveProgression(nextState) {
      state.progression = nextState;
      try {
        localStorage.setItem(C.STORAGE_KEY, JSON.stringify(nextState));
      } catch (_) {
        // 용량 초과·사생활 보호 모드: 플레이는 메모리 상태로 계속하고 세션당 1회만 알린다.
        warnStorageOnce();
      }
      if (typeof window !== 'undefined') {
        try {
          window.dispatchEvent(new CustomEvent('origami-progress-saved', { detail: nextState }));
        } catch (_) {}
        if (window.SyncEngine && typeof window.SyncEngine.pushStats === 'function') {
          try { window.SyncEngine.pushStats(C.STORAGE_KEY, nextState); } catch (_) {}
        }
      }
    }

    // 클라우드 동기화 수신 시 목록 자동 재렌더.
    // 실제 동기화 완료 이벤트는 SyncEngine의 'cloud-sync-complete'이고,
    // 'sync-stats-updated'는 과거 호환용 별칭으로 함께 수신한다.
    function bindSync(onRefresh) {
      if (typeof window === 'undefined' || !window.addEventListener) return;
      window.addEventListener('cloud-sync-complete', onRefresh);
      window.addEventListener('sync-stats-updated', onRefresh);
    }

    // --- 놀이 시간 하루 상한 (다른 보상 게임과 동일 정책) ---
    function allowanceRemainingMs() {
      if (!Allowance) return Infinity;
      try {
        return Allowance.remainingMs(Allowance.loadUsage(), Allowance.getLimitMinutes());
      } catch (_) {
        return Infinity;
      }
    }

    function flushAllowance(now) {
      if (!Allowance || allowancePendingMs <= 0) return;
      try { Allowance.addUsageMs(allowancePendingMs, now); } catch (_) { /* 저장 실패는 무시 */ }
      allowancePendingMs = 0;
      allowanceFlushAt = now;
    }

    function enterTimeUp() {
      if (state.timeUp) return;
      state.timeUp = true;
      ctx.clearIdleTimer();
      clearTimeout(allowanceTimer);
      allowanceTimer = null;
      ctx.cancelLoop();
      ctx.stopSpeech();
      // 단계마다 저장해 두었으므로 진행 중 단계는 그대로 남는다.
      if (ctx.overlayEl) ctx.overlayEl.hidden = false;
      const homeBtn = document.getElementById('btn-timeup-home');
      if (homeBtn && typeof homeBtn.focus === 'function') {
        try { homeBtn.focus({ preventScroll: true }); } catch (_) { /* 무시 */ }
      }
    }

    function scheduleAllowanceTick() {
      if (!Allowance || state.timeUp || typeof setTimeout !== 'function') return;
      clearTimeout(allowanceTimer);
      allowanceTimer = setTimeout(function () {
        allowanceTimer = null;
        const now = Date.now();
        const visible = typeof document === 'undefined' || document.visibilityState !== 'hidden';
        if (allowanceTickAt) {
          const delta = now - allowanceTickAt;
          // 배경 탭에서 돌아온 큰 공백은 노는 시간으로 세지 않는다.
          if (visible && delta > 0 && delta <= 5000) allowancePendingMs += delta;
        }
        allowanceTickAt = now;
        if (allowancePendingMs > 0 && now - allowanceFlushAt >= 2000) flushAllowance(now);
        if (visible && allowanceRemainingMs() <= 0) {
          flushAllowance(now);
          enterTimeUp();
          return;
        }
        scheduleAllowanceTick();
      }, 1000);
    }

    function startAllowance() {
      if (!Allowance) return;
      if (typeof document !== 'undefined' && document.addEventListener) {
        document.addEventListener('visibilitychange', function () {
          if (document.visibilityState === 'hidden') {
            flushAllowance(Date.now());
          } else if (!state.timeUp) {
            allowanceTickAt = 0;
            scheduleAllowanceTick();
          }
        });
      }
      if (allowanceRemainingMs() <= 0) enterTimeUp();
      else scheduleAllowanceTick();
    }

    function destroy() {
      clearTimeout(allowanceTimer);
      allowanceTimer = null;
    }

    return {
      loadProgression: loadProgression,
      saveProgression: saveProgression,
      bindSync: bindSync,
      startAllowance: startAllowance,
      destroy: destroy
    };
  }

  return { create: create };
});