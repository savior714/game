/**
 * @fileoverview 학습 보상 기록 공용 모듈 (Learning Reward Record)
 * @module learning/reward-record
 *
 * 한 문제의 결과를 보상·성장 시스템(입장 확인, 마일스톤, 출석, 다과목 보상,
 * 난이도 상승 알림)에 한 번에 기록한다. 과목별 엔진이 같은 호출을 쓰도록
 * 모아 두어, 과목마다 기록 규칙이 어긋나는 일을 막는다.
 *
 * 이 모듈은 판단하지 않는다. 각 시스템이 있는지 확인하고 호출만 한다.
 * (테스트를 위해 전역 객체를 주입할 수 있다.)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.LearningReward = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function defaultGlobals() {
    if (typeof globalThis !== 'undefined') return globalThis;
    if (typeof window !== 'undefined') return window;
    return {};
  }

  /**
   * 한 문제의 결과를 보상·성장 시스템에 기록한다.
   *
   * @param {Object} options
   * @param {string} options.subject - 'math' | 'english' | 'korean' | 'science'
   * @param {boolean} options.correct - 정답 여부
   * @param {boolean} [options.firstAttempt=true] - 재출제는 입장 확인에 세지 않는다
   * @param {number} [options.oldLevel] - 풀기 전 난이도
   * @param {number} [options.newLevel] - 푼 뒤 난이도
   * @param {Object} [options.globals] - 테스트용 전역 객체 주입
   * @returns {{admission:boolean, milestone:boolean, dailyStreak:boolean, diversity:boolean, levelUp:boolean}}
   */
  function recordAnswer(options) {
    const opts = options || {};
    const g = opts.globals || defaultGlobals();
    const subject = typeof opts.subject === 'string' ? opts.subject : '';
    const correct = opts.correct === true;
    const firstAttempt = opts.firstAttempt !== false;
    const result = {
      admission: false,
      milestone: false,
      dailyStreak: false,
      diversity: false,
      levelUp: false,
    };

    if (g.StudyGameAdmission && typeof g.StudyGameAdmission.recordAnswer === 'function') {
      g.StudyGameAdmission.recordAnswer(subject, correct, { firstAttempt: firstAttempt });
      result.admission = true;
    }

    if (g.MilestoneTracker && typeof g.MilestoneTracker.record === 'function') {
      g.MilestoneTracker.record(correct);
      result.milestone = true;
    }

    if (correct && g.DailyStreak && typeof g.DailyStreak.recordAnswer === 'function') {
      g.DailyStreak.recordAnswer(subject);
      result.dailyStreak = true;
    }

    if (correct && g.DiversityReward && typeof g.DiversityReward.recordCorrect === 'function') {
      g.DiversityReward.recordCorrect(subject);
      result.diversity = true;
    }

    const hasLevels = typeof opts.oldLevel === 'number' && typeof opts.newLevel === 'number';
    if (
      hasLevels &&
      opts.newLevel > opts.oldLevel &&
      g.GrowthVisualizer &&
      typeof g.GrowthVisualizer.checkLevelUp === 'function'
    ) {
      g.GrowthVisualizer.checkLevelUp(subject, opts.oldLevel, opts.newLevel);
      result.levelUp = true;
    }

    return result;
  }

  return Object.freeze({
    recordAnswer: recordAnswer,
  });
});
