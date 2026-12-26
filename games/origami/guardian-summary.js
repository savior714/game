/**
 * games/origami/guardian-summary.js
 * 보호자 화면용 읽기 전용 "자유 놀이 — 종이접기 공방" 요약 카드
 * - 학습 보석/시간 상한과 완전히 분리, 데이터 미존재 시 자동 비노출
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.OrigamiGuardianSummary = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const STORAGE_KEY = 'aidengame.origami.progression';
  const MODEL_NAMES = {
    cup: '종이컵',
    plane: '종이비행기',
    boat: '종이배',
    crane: '종이학'
  };
  const MODEL_TOTAL_STEPS = { cup: 7, plane: 9, boat: 11, crane: 15 };
  const PAPER_NAMES = {
    coral: '코랄 분홍', sky: '하늘 파랑', mint: '민트 연두', sun: '개나리 노랑',
    lavender: '라벤더 보라', teal: '바다 청록', dots: '땡땡이 분홍',
    stars: '별빛 남색', sunset: '노을 그라데이션', hanji: '전통 한지 격자'
  };

  function summarize(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const completed = Array.isArray(raw.completed) ? raw.completed : [];
    const gallery = Array.isArray(raw.gallery) ? raw.gallery : [];
    const resume = raw.resume && raw.resume.modelId ? raw.resume : null;
    const progress = raw.progress && typeof raw.progress === 'object' ? raw.progress : {};

    const totalFolds = Object.keys(progress).reduce(function (sum, k) {
      return sum + (Number(progress[k]) || 0);
    }, 0);

    if (completed.length === 0 && gallery.length === 0 && !resume && totalFolds === 0) {
      return null;
    }

    const recentGallery = gallery
      .slice()
      .sort(function (a, b) { return (b.completedAt || 0) - (a.completedAt || 0); })
      .slice(0, 4)
      .map(function (g) {
        return {
          modelId: g.modelId,
          modelName: MODEL_NAMES[g.modelId] || g.modelId,
          paperId: g.paperId || 'coral',
          completedAt: g.completedAt || 0
        };
      });

    return {
      completedCount: completed.length,
      totalModels: Object.keys(MODEL_NAMES).length,
      completedNames: completed.map(function (id) { return MODEL_NAMES[id] || id; }),
      totalFolds: totalFolds,
      inProgress: resume ? {
        modelName: MODEL_NAMES[resume.modelId] || resume.modelId,
        stepIndex: resume.stepIndex,
        totalSteps: MODEL_TOTAL_STEPS[resume.modelId] || 0
      } : null,
      recentGallery: recentGallery
    };
  }

  function mount(containerEl, storage) {
    if (!containerEl) return false;
    let raw = null;
    try {
      const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
      const txt = store && store.getItem(STORAGE_KEY);
      raw = txt ? JSON.parse(txt) : null;
    } catch (_) {
      raw = null;
    }

    const info = summarize(raw);
    if (!info) {
      containerEl.innerHTML = '';
      containerEl.hidden = true;
      return false;
    }

    const chips = info.completedNames.length
      ? info.completedNames.map(function (n) { return '<span class="ori-g-chip">★ ' + n + '</span>'; }).join('')
      : '<span class="ori-g-muted">아직 첫 작품을 접고 있어요</span>';

    const resumeHtml = info.inProgress
      ? '<p class="ori-g-resume">접는 중: <strong>' + info.inProgress.modelName + '</strong> (' +
        info.inProgress.stepIndex + '/' + info.inProgress.totalSteps + '단계)</p>'
      : '';

    const galleryHtml = info.recentGallery.length
      ? '<ul class="ori-g-gallery" aria-label="최근 작품">' +
        info.recentGallery.map(function (g) {
          return '<li class="ori-g-gallery-item"><span>' + g.modelName + '</span>' +
            '<small>' + (PAPER_NAMES[g.paperId] || g.paperId) + '</small></li>';
        }).join('') +
        '</ul>'
      : '';

    containerEl.hidden = false;
    containerEl.innerHTML =
      '<div class="ori-guardian-card" role="region" aria-label="종이접기 자유 놀이 기록">' +
        '<div class="ori-g-head">' +
          '<h3>종이접기 공방 <small>(자유 놀이)</small></h3>' +
          '<strong>' + info.completedCount + ' / ' + info.totalModels + ' 도안 완성</strong>' +
        '</div>' +
        '<div class="ori-g-chips">' + chips + '</div>' +
        resumeHtml +
        galleryHtml +
      '</div>';
    return true;
  }

  return {
    STORAGE_KEY: STORAGE_KEY,
    summarize: summarize,
    mount: mount
  };
});