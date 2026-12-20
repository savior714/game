/**
 * @fileoverview 문제 본문 읽어 주기 (Read Aloud)
 * @module read-aloud
 *
 * 저학년과 영어 학습에서 글 읽기 부담을 줄이기 위해 문제 본문만 소리로 읽는다.
 * 정답과 보기는 절대 읽지 않는다(부르는 쪽이 읽을 글자를 정한다).
 * 음성 합성이 없는 브라우저에서는 조용히 아무 것도 하지 않는다.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.AidenReadAloud = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DEFAULT_RATE = 0.95;

  function defaultGlobals() {
    if (typeof globalThis !== 'undefined') return globalThis;
    if (typeof window !== 'undefined') return window;
    return {};
  }

  function getSynth(globals) {
    const g = globals || defaultGlobals();
    return g.speechSynthesis && typeof g.speechSynthesis.speak === 'function'
      ? g.speechSynthesis
      : null;
  }

  function getUtteranceClass(globals) {
    const g = globals || defaultGlobals();
    if (g.SpeechSynthesisUtterance) return g.SpeechSynthesisUtterance;
    if (typeof SpeechSynthesisUtterance !== 'undefined') return SpeechSynthesisUtterance;
    return null;
  }

  function findVoice(synth, lang) {
    if (!synth || typeof synth.getVoices !== 'function') return null;
    const voices = synth.getVoices() || [];
    const normalized = lang.toLowerCase();
    const prefix = normalized.slice(0, 2);
    const matches = voice => String(voice.lang || '').toLowerCase().replace('_', '-');
    return (
      voices.find(v => matches(v) === normalized) ||
      voices.find(v => matches(v).startsWith(prefix)) ||
      null
    );
  }

  /** 한글이 들어 있으면 한국어, 아니면 영어 음성으로 읽는다. */
  function langFor(text) {
    return /[가-힣]/.test(text) ? 'ko-KR' : 'en-US';
  }

  function cancel(globals) {
    const synth = getSynth(globals);
    if (synth && typeof synth.cancel === 'function') {
      try { synth.cancel(); } catch (e) { /* 무시 */ }
    }
  }

  /**
   * 글을 읽어 준다.
   * @param {string} text
   * @param {{globals?: Object, rate?: number}} [options]
   * @returns {boolean} 실제로 읽기를 시작했는지
   */
  function speak(text, options) {
    const opts = options || {};
    const clean = String(text === null || text === undefined ? '' : text).replace(/\s+/g, ' ').trim();
    if (!clean) return false;

    const synth = getSynth(opts.globals);
    const Utterance = getUtteranceClass(opts.globals);
    if (!synth || !Utterance) return false;

    cancel(opts.globals);

    const utterance = new Utterance(clean);
    const lang = langFor(clean);
    utterance.lang = lang;
    utterance.rate = typeof opts.rate === 'number' ? opts.rate : DEFAULT_RATE;
    const voice = findVoice(synth, lang);
    if (voice) utterance.voice = voice;

    try {
      synth.speak(utterance);
    } catch (e) {
      return false;
    }
    return true;
  }

  /**
   * 버튼 하나에 읽기 동작을 연결한다.
   * @param {HTMLElement} button
   * @param {(() => string)|string} textSource
   * @returns {boolean} 연결되었는지
   */
  function bindReadButton(button, textSource) {
    if (!button || typeof button.addEventListener !== 'function') return false;
    button.addEventListener('click', () => {
      const text = typeof textSource === 'function' ? textSource() : textSource;
      speak(text);
    });
    return true;
  }

  /**
   * 문제 영역의 읽어 주기 버튼을 연결한다. 버튼이 없으면 조용히 넘어간다.
   * @param {{document?: Document, buttonId?: string, questionId?: string}} [options]
   * @returns {boolean}
   */
  function bindQuestionReader(options) {
    const opts = options || {};
    const doc = opts.document || (typeof document !== 'undefined' ? document : null);
    if (!doc) return false;
    const button = doc.getElementById(opts.buttonId || 'read-question-btn');
    const question = doc.getElementById(opts.questionId || 'question');
    return bindReadButton(button, () => {
      if (!question) return '';
      return question.dataset.readText || question.textContent || '';
    });
  }

  return Object.freeze({
    speak: speak,
    cancel: cancel,
    bindReadButton: bindReadButton,
    bindQuestionReader: bindQuestionReader,
  });
});
