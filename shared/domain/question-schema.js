/**
 * @fileoverview 문항 데이터 공통 스키마 (Question Schema)
 * @module question-schema
 *
 * 학습 화면과 보호자 미리보기가 같은 모양의 문항을 읽도록, 과거의 위치 기반
 * 배열(1버전)과 새 객체(2버전)를 하나로 정규화한다.
 *
 * 1버전(배열): [문제, 정답, 보기[], 레벨, 태그]
 * 2버전(객체): { id, subject, skillId, level, stem, choices, answer,
 *               explanation, hint, audio, tags }
 *
 * 정규화 결과는 항상 같은 필드를 가진 객체다. 입력 객체는 절대 수정하지 않는다.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.QuestionSchema = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SCHEMA_VERSION = 2;
  const LEVEL_MIN = 0;
  const LEVEL_MAX = 6;

  function isPlainObject(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }

  function toText(value) {
    if (value === null || value === undefined) return '';
    return String(value);
  }

  function toLevel(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return LEVEL_MIN;
    return Math.max(LEVEL_MIN, Math.min(LEVEL_MAX, Math.round(number)));
  }

  function toChoices(value) {
    if (!Array.isArray(value)) return [];
    return value.map(toText);
  }

  function toTags(value) {
    if (Array.isArray(value)) {
      return value.map(toText).filter(tag => tag.length > 0);
    }
    const text = toText(value).trim();
    return text ? [text] : [];
  }

  function emptyQuestion() {
    return {
      id: null,
      subject: '',
      skillId: '',
      level: LEVEL_MIN,
      stem: '',
      choices: [],
      answer: '',
      explanation: '',
      hint: '',
      audio: '',
      tags: [],
      sourceSchemaVersion: 1,
    };
  }

  /**
   * 1버전 배열을 공통 모양으로 정규화한다.
   * @param {Array} raw
   * @param {{subject?: string}} [options]
   */
  function normalizeV1(raw, options) {
    const opts = options || {};
    const question = emptyQuestion();
    question.subject = toText(opts.subject);
    question.level = toLevel(raw[3]);
    question.stem = toText(raw[0]);
    question.answer = toText(raw[1]);
    question.choices = toChoices(raw[2]);
    question.tags = toTags(raw[4]);
    question.sourceSchemaVersion = 1;
    return question;
  }

  /**
   * 2버전 객체를 공통 모양으로 정규화한다. 빠진 필드는 기본값을 채운다.
   * @param {Object} raw
   * @param {{subject?: string}} [options]
   */
  function normalizeV2(raw, options) {
    const opts = options || {};
    const question = emptyQuestion();
    question.id = raw.id === null || raw.id === undefined ? null : toText(raw.id);
    question.subject = toText(raw.subject || opts.subject);
    question.skillId = toText(raw.skillId);
    question.level = toLevel(raw.level);
    question.stem = toText(raw.stem !== undefined ? raw.stem : raw.question);
    question.choices = toChoices(raw.choices);
    question.answer = toText(raw.answer);
    question.explanation = toText(raw.explanation);
    question.hint = toText(raw.hint);
    question.audio = toText(raw.audio);
    question.tags = toTags(raw.tags);
    question.sourceSchemaVersion = 2;
    return question;
  }

  /**
   * 1버전 배열 또는 2버전 객체를 공통 모양으로 정규화한다.
   * @param {Array|Object} raw
   * @param {{subject?: string}} [options]
   * @returns {Object|null} 정규화된 문항 또는 null(읽을 수 없음)
   */
  function normalizeQuestion(raw, options) {
    if (Array.isArray(raw)) return normalizeV1(raw, options);
    if (isPlainObject(raw)) return normalizeV2(raw, options);
    return null;
  }

  /**
   * 목록을 정규화하고 읽을 수 없는 항목은 버린다.
   * @param {Array} list
   * @param {{subject?: string}} [options]
   */
  function normalizeQuestionList(list, options) {
    if (!Array.isArray(list)) return [];
    const result = [];
    for (const raw of list) {
      const normalized = normalizeQuestion(raw, options);
      if (normalized) result.push(normalized);
    }
    return result;
  }

  /**
   * 정규화된 문항의 문제점을 모은다. 빈 배열이면 정상이다.
   * @param {Object} question
   * @returns {string[]}
   */
  function validateQuestion(question) {
    if (!isPlainObject(question)) return ['문항이 객체가 아닙니다.'];
    const problems = [];
    if (!question.stem) problems.push('문제 본문이 비어 있습니다.');
    if (!question.answer) problems.push('정답이 비어 있습니다.');
    const choices = Array.isArray(question.choices) ? question.choices : [];
    if (choices.length > 0 && !choices.includes(question.answer)) {
      problems.push('정답이 보기에 없습니다.');
    }
    if (new Set(choices).size !== choices.length) {
      problems.push('보기가 중복됩니다.');
    }
    if (!(question.level >= LEVEL_MIN && question.level <= LEVEL_MAX)) {
      problems.push('레벨이 범위를 벗어났습니다.');
    }
    return problems;
  }

  return Object.freeze({
    SCHEMA_VERSION: SCHEMA_VERSION,
    LEVEL_MIN: LEVEL_MIN,
    LEVEL_MAX: LEVEL_MAX,
    normalizeQuestion: normalizeQuestion,
    normalizeQuestionList: normalizeQuestionList,
    validateQuestion: validateQuestion,
  });
});
