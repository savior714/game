/**
 * @fileoverview 수학 첫 실행 진단 (Math Placement)
 * @module math/placement
 *
 * 처음 시작하는 아이가 너무 쉬운 문제부터 몇 판을 허비하지 않도록,
 * 스킬 순서를 따라 짧게 확인하고 "시작할 스킬 지점"만 정한다.
 * 숙달도에는 아무 것도 쓰지 않는다. 진단 결과는 목표 스킬의 시작점일 뿐이고,
 * 실제 증거가 쌓이면 적응형 선택기가 자연스럽게 다시 조정한다.
 *
 * 스킬마다 최대 2문제:
 * - 2문제 모두 정답 → 다음 스킬로
 * - 1문제 정답 → 이 스킬에서 시작
 * - 2문제 모두 오답 → 이 스킬에서 시작 (막힌 곳부터 연습)
 * 최대 8문제.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.MathPlacement = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const STORAGE_KEY = 'aiden_math_placement_v1';
  const SCHEMA_VERSION = 1;
  const DEFAULT_MAX_QUESTIONS = 8;
  const QUESTIONS_PER_SKILL = 2;

  function getStorage(customStorage) {
    if (customStorage) return customStorage;
    if (typeof localStorage !== 'undefined') return localStorage;
    return null;
  }

  function normalizeRecord(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (raw.schemaVersion !== SCHEMA_VERSION) return null;
    const skipped = raw.skipped === true;
    const startSkillId = typeof raw.startSkillId === 'string' && raw.startSkillId ? raw.startSkillId : null;
    if (!skipped && !startSkillId) return null;
    return {
      schemaVersion: SCHEMA_VERSION,
      skipped: skipped,
      startSkillId: startSkillId,
      questionsAsked: Number.isFinite(Number(raw.questionsAsked)) ? Math.max(0, Math.floor(Number(raw.questionsAsked))) : 0,
      correct: Number.isFinite(Number(raw.correct)) ? Math.max(0, Math.floor(Number(raw.correct))) : 0,
      completedAt: Number.isFinite(Number(raw.completedAt)) ? Number(raw.completedAt) : null,
    };
  }

  function loadPlacement(options) {
    const opts = options || {};
    const storage = getStorage(opts.storage);
    if (!storage || typeof storage.getItem !== 'function') return null;
    try {
      const raw = storage.getItem(opts.key || STORAGE_KEY);
      if (!raw) return null;
      return normalizeRecord(JSON.parse(raw));
    } catch (e) {
      console.warn('[MathPlacement] Failed to parse placement storage:', e);
      return null;
    }
  }

  function savePlacement(record, options) {
    const opts = options || {};
    const storage = getStorage(opts.storage);
    const now = Number.isFinite(Number(opts.now)) ? Number(opts.now) : Date.now();
    const normalized = normalizeRecord({
      schemaVersion: SCHEMA_VERSION,
      skipped: record && record.skipped === true,
      startSkillId: record ? record.startSkillId : null,
      questionsAsked: record ? record.questionsAsked : 0,
      correct: record ? record.correct : 0,
      completedAt: record && record.completedAt ? record.completedAt : now,
    });
    if (!normalized) return null;
    if (!storage || typeof storage.setItem !== 'function') return normalized;
    try {
      storage.setItem(opts.key || STORAGE_KEY, JSON.stringify(normalized));
      return normalized;
    } catch (e) {
      console.error('[MathPlacement] Failed to save placement:', e);
      return null;
    }
  }

  function clearPlacement(options) {
    const opts = options || {};
    const storage = getStorage(opts.storage);
    if (storage && typeof storage.removeItem === 'function') {
      try {
        storage.removeItem(opts.key || STORAGE_KEY);
      } catch (e) {}
    }
  }

  /**
   * 진단을 보여 줄지 정한다. 이미 했거나 건너뛰었으면 다시 묻지 않고,
   * 보호자가 기준 난이도를 정했거나 이미 학습 증거가 있으면 묻지 않는다.
   * @param {{record?: Object|null, guardianBaseLevel?: number|null, evidenceCount?: number}} options
   */
  function shouldOffer(options) {
    const opts = options || {};
    if (opts.record) return false;
    if (typeof opts.guardianBaseLevel === 'number') return false;
    if (Number(opts.evidenceCount) > 0) return false;
    return true;
  }

  /**
   * 저장된 진단에서 시작 스킬 ID를 읽는다. 건너뛰었으면 null.
   */
  function getStartSkillId(options) {
    const record = loadPlacement(options);
    return record && !record.skipped ? record.startSkillId : null;
  }

  /**
   * 진단 세션을 만든다. 화면·저장소와 무관한 순수 상태 기계다.
   * @param {Object} options
   * @param {string[]} options.skillOrder - 스킬 순서
   * @param {(skillId: string) => Object|null} options.generate - 스킬 문항 생성기
   * @param {number} [options.maxQuestions=8]
   */
  function createSession(options) {
    const opts = options || {};
    const skillOrder = Array.isArray(opts.skillOrder) ? opts.skillOrder.slice() : [];
    const generate = typeof opts.generate === 'function' ? opts.generate : null;
    const maxQuestions = Number.isInteger(opts.maxQuestions) && opts.maxQuestions > 0
      ? opts.maxQuestions
      : DEFAULT_MAX_QUESTIONS;

    let skillIndex = 0;
    let asked = 0;
    let correctCount = 0;
    let skillAttempts = 0;
    let skillCorrect = 0;
    let current = null;
    let finished = false;
    let reason = '';

    function finish(finalReason) {
      finished = true;
      reason = finalReason;
      current = null;
    }

    function startSkillQuestion() {
      if (finished) return null;
      if (asked >= maxQuestions) { finish('max_questions'); return null; }
      if (skillIndex >= skillOrder.length) { finish('all_skills'); return null; }
      if (!generate) { finish('no_generator'); return null; }
      const generated = generate(skillOrder[skillIndex]);
      if (!generated) { finish('generation_failed'); return null; }
      current = generated;
      return current;
    }

    function next() {
      if (finished) return null;
      return startSkillQuestion();
    }

    /**
     * 지금 문항의 결과를 기록한다.
     * @param {boolean} correct
     */
    function record(correct) {
      if (finished || !current) return null;
      const isCorrect = correct === true;
      asked++;
      if (isCorrect) { correctCount++; skillCorrect++; }
      skillAttempts++;

      if (skillAttempts >= QUESTIONS_PER_SKILL) {
        if (skillCorrect >= QUESTIONS_PER_SKILL) {
          skillIndex++;
          if (skillIndex >= skillOrder.length) finish('all_skills');
        } else {
          // 1문제만 맞혔거나 둘 다 틀렸으면 이 스킬에서 시작한다.
          finish(skillCorrect >= 1 ? 'mixed' : 'two_wrong');
        }
        skillAttempts = 0;
        skillCorrect = 0;
      }

      current = null;
      if (!finished && asked >= maxQuestions) finish('max_questions');

      return { asked, skillIndex, finished };
    }

    function result() {
      const startSkillId = skillOrder[Math.min(skillIndex, Math.max(skillOrder.length - 1, 0))] || null;
      return {
        startSkillId,
        startSkillIndex: skillIndex,
        asked,
        correct: correctCount,
        finished,
        reason,
      };
    }

    return {
      next,
      record,
      result,
    };
  }

  return Object.freeze({
    STORAGE_KEY,
    SCHEMA_VERSION,
    DEFAULT_MAX_QUESTIONS,
    QUESTIONS_PER_SKILL,
    createSession,
    loadPlacement,
    savePlacement,
    clearPlacement,
    shouldOffer,
    getStartSkillId,
  });
});
