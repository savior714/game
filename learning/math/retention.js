/**
 * @fileoverview 수학 기억 유지율 (Math Retention)
 * @module math/retention
 *
 * "배운 것을 시간이 지나도 기억하는가"를 증거 기록에서 계산한다.
 * 같은 스킬을 다시 풀었을 때, 앞선 기록과 7일 이상 떨어져 있으면
 * 그 뒤의 시도를 "차가운 시도"로 세고 정답률을 낸다.
 *
 * 시간 초과는 정답률에서 뺀다(모름이 아니라 느림일 수 있으므로).
 * 화면·저장소와 무관한 순수 계산이라 시험하기 쉽다.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.MathRetention = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DAY_MS = 24 * 60 * 60 * 1000;
  const WEEK_MS = 7 * DAY_MS;
  const DEFAULT_MIN_GAP_DAYS = 7;

  function scoredEntries(evidenceList) {
    const out = [];
    for (const e of Array.isArray(evidenceList) ? evidenceList : []) {
      if (!e || typeof e.skillId !== 'string') continue;
      if (e.timedOut === true) continue;
      const ts = Number(e.timestamp);
      if (!Number.isFinite(ts)) continue;
      out.push({ skillId: e.skillId, ts: ts, correct: e.correct === true });
    }
    return out;
  }

  /**
   * 스킬별·전체 유지율을 계산한다.
   * @param {Array<Object>} evidenceList
   * @param {{minGapDays?: number, now?: number}} [options]
   */
  function computeRetention(evidenceList, options) {
    const opts = options || {};
    const minGapDays = Number.isFinite(Number(opts.minGapDays)) ? Number(opts.minGapDays) : DEFAULT_MIN_GAP_DAYS;
    const minGapMs = minGapDays * DAY_MS;

    const bySkillMap = new Map();
    for (const entry of scoredEntries(evidenceList)) {
      if (!bySkillMap.has(entry.skillId)) bySkillMap.set(entry.skillId, []);
      bySkillMap.get(entry.skillId).push(entry);
    }

    let coldAttempts = 0;
    let coldCorrect = 0;
    const gaps = [];
    const bySkill = [];

    for (const [skillId, list] of bySkillMap) {
      list.sort((a, b) => a.ts - b.ts);
      let attempts = 0;
      let correct = 0;
      for (let i = 1; i < list.length; i++) {
        const gap = list[i].ts - list[i - 1].ts;
        if (gap < minGapMs) continue;
        attempts++;
        if (list[i].correct) correct++;
        gaps.push(gap);
      }
      coldAttempts += attempts;
      coldCorrect += correct;
      if (attempts > 0) {
        bySkill.push({
          skillId,
          coldAttempts: attempts,
          coldCorrect: correct,
          retentionRate: correct / attempts,
        });
      }
    }

    bySkill.sort((a, b) => a.retentionRate - b.retentionRate);
    gaps.sort((a, b) => a - b);
    const mid = Math.floor(gaps.length / 2);
    const medianGapMs = gaps.length === 0
      ? 0
      : (gaps.length % 2 === 0 ? (gaps[mid - 1] + gaps[mid]) / 2 : gaps[mid]);

    return {
      coldAttempts,
      coldCorrect,
      retentionRate: coldAttempts > 0 ? coldCorrect / coldAttempts : 0,
      medianGapDays: gaps.length > 0 ? Math.round((medianGapMs / DAY_MS) * 10) / 10 : 0,
      minGapDays,
      bySkill,
    };
  }

  /**
   * 최근 몇 주의 첫 시도 정답률을 주 단위로 계산한다(오래된 주가 앞).
   * @param {Array<Object>} evidenceList
   * @param {{now?: number, weeks?: number}} [options]
   */
  function computeWeeklyAccuracy(evidenceList, options) {
    const opts = options || {};
    const now = Number.isFinite(Number(opts.now)) ? Number(opts.now) : Date.now();
    const weeks = Number.isInteger(opts.weeks) && opts.weeks > 0 ? opts.weeks : 4;

    const buckets = [];
    for (let i = weeks - 1; i >= 0; i--) {
      buckets.push({
        start: now - (i + 1) * WEEK_MS,
        end: now - i * WEEK_MS,
        attempts: 0,
        correct: 0,
      });
    }

    for (const entry of scoredEntries(evidenceList)) {
      const bucket = buckets.find(b => entry.ts > b.start && entry.ts <= b.end);
      if (!bucket) continue;
      bucket.attempts++;
      if (entry.correct) bucket.correct++;
    }

    return buckets.map(b => ({
      start: b.start,
      end: b.end,
      attempts: b.attempts,
      correct: b.correct,
      accuracy: b.attempts > 0 ? b.correct / b.attempts : 0,
    }));
  }

  return Object.freeze({
    DAY_MS,
    WEEK_MS,
    DEFAULT_MIN_GAP_DAYS,
    computeRetention,
    computeWeeklyAccuracy,
  });
});
