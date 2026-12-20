/**
 * @fileoverview 보호자용 과목 요약 (Guardian Subject Summary)
 * @module guardian-subject-summary
 *
 * 과목마다 다른 저장 모양(통계, 영어 단계 기록, 주간 단어장)을 보호자가 읽을 수 있는
 * 하나의 요약으로 바꾼다. 화면·저장소와 무관한 순수 계산이라 시험하기 쉽다.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.GuardianSubjectSummary = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const TOPIC_LABELS = Object.freeze({
    spelling: '받침/맞춤법',
    antonym: '반대말',
    honorific: '높임말',
    reading: '문장 이해',
    biology: '생물',
    earth: '지구과학',
    physics: '물리',
    matter: '물질',
  });

  function labelFor(key) {
    return TOPIC_LABELS[key] || String(key || '');
  }

  /**
   * 과목 통계(주제별 레벨 기록)를 주제별 정답률로 요약한다.
   * @param {Object|null} stats
   */
  function summarizeStats(stats) {
    const out = { topics: [], totalAttempts: 0, totalCorrect: 0, accuracy: 0, weakest: null };
    if (!stats || typeof stats !== 'object') return out;

    for (const [key, value] of Object.entries(stats)) {
      if (key === '_updated_at' || !value || typeof value !== 'object') continue;
      const levels = value.levels && typeof value.levels === 'object' ? value.levels : {};
      let attempts = 0;
      let correct = 0;
      for (const lv of Object.values(levels)) {
        attempts += Math.max(0, Number(lv && lv.attempts) || 0);
        correct += Math.max(0, Number(lv && lv.correct) || 0);
      }
      if (attempts === 0) continue;
      out.topics.push({
        key,
        label: labelFor(key),
        attempts,
        correct,
        accuracy: correct / attempts,
      });
      out.totalAttempts += attempts;
      out.totalCorrect += correct;
    }

    out.topics.sort((a, b) => a.accuracy - b.accuracy);
    out.accuracy = out.totalAttempts > 0 ? out.totalCorrect / out.totalAttempts : 0;
    out.weakest = out.topics.length > 0 && out.topics[0].accuracy < 0.8 ? out.topics[0] : null;
    return out;
  }

  /**
   * 영어 단어 단계 기록과 주간 단어장을 요약한다.
   * @param {Object|null} stageData - aiden_english_word_stages_v1
   * @param {Object|null} weeklySet - WeeklyVocabularyStore.getCurrentSet()
   */
  function summarizeEnglishStages(stageData, weeklySet) {
    const out = {
      totalWords: 0,
      stage1: 0,
      stage2: 0,
      stage3: 0,
      review: 0,
      needsReview: 0,
      weeklyTotal: 0,
      weeklyNeedsReview: 0,
    };
    const words =
      stageData && typeof stageData === 'object' && stageData.words && typeof stageData.words === 'object'
        ? stageData.words
        : {};

    for (const rec of Object.values(words)) {
      if (!rec || typeof rec !== 'object') continue;
      out.totalWords++;
      const stage = Math.floor(Number(rec.stage)) || 1;
      if (stage <= 1) out.stage1++;
      else if (stage === 2) out.stage2++;
      else out.stage3++;
      if (rec.review === true) out.review++;
      if (rec.needsReview === true) out.needsReview++;
    }

    const items = weeklySet && Array.isArray(weeklySet.items) ? weeklySet.items : [];
    out.weeklyTotal = items.length;
    for (const item of items) {
      const word = String((item && (item.word || item.answer)) || '').trim().toLowerCase();
      if (!word) continue;
      const rec = words['w:' + word];
      if (rec && rec.needsReview === true) out.weeklyNeedsReview++;
    }
    return out;
  }

  /**
   * 과목에 맞는 요약을 만든다.
   * @param {{subject?: string, stats?: Object, englishStages?: Object, weeklySet?: Object}} options
   */
  function buildSummary(options) {
    const opts = options || {};
    const subject = typeof opts.subject === 'string' ? opts.subject : '';
    if (subject === 'english') {
      return { subject, kind: 'english', ...summarizeEnglishStages(opts.englishStages, opts.weeklySet) };
    }
    if (subject === 'korean' || subject === 'science') {
      return { subject, kind: 'stats', ...summarizeStats(opts.stats) };
    }
    return { subject, kind: 'none' };
  }

  return Object.freeze({
    TOPIC_LABELS,
    labelFor,
    summarizeStats,
    summarizeEnglishStages,
    buildSummary,
  });
});
