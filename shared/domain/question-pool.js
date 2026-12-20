/**
 * @fileoverview 문항 풀에서 요청 난이도에 가장 가까운 문항 고르기
 * @module question-pool
 *
 * 콘텐츠가 아직 없는 난이도 단계를 요청받았을 때, 가장 쉬운 문항으로 조용히
 * 떨어지면서 요청 단계를 기록하던 왜곡을 막는다. 실제로 고른 문항의 단계를
 * 돌려주므로, 엔진은 그 값을 통계와 약점 기록에 쓴다.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.QuestionPool = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function levelOf(item) {
    if (Array.isArray(item)) return Number(item[3]) || 0;
    if (item && typeof item === 'object') return Number(item.level) || 0;
    return 0;
  }

  /**
   * 요청 단계 이하에서 가장 높은 단계의 문항을 고른다.
   * 요청 단계 이하가 없으면 가장 낮은 단계 문항을 고른다.
   * @param {Array} items
   * @param {number} requestedLevel
   * @returns {*} 고른 문항 또는 null
   */
  function pickClosestLevelItem(items, requestedLevel) {
    if (!Array.isArray(items) || items.length === 0) return null;
    const requested = Number.isFinite(Number(requestedLevel)) ? Number(requestedLevel) : 0;

    let below = null;
    let lowest = items[0];

    for (const item of items) {
      const level = levelOf(item);
      if (level < levelOf(lowest)) lowest = item;
      if (level <= requested && (below === null || level > levelOf(below))) below = item;
    }

    return below || lowest;
  }

  return Object.freeze({
    pickClosestLevelItem: pickClosestLevelItem,
  });
});
