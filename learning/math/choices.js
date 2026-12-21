/**
 * @fileoverview 수학 보기 생성기 (Math Choices)
 * @module math/choices
 *
 * 정답 ± 무작위 폭만 쓰던 방식을 오답 패턴 기반으로 바꾼다.
 * 흔한 실수(받아올림 누락, 받아내림 누락, 연산 혼동, 자리값 오류, 자리 뒤바뀜)를
 * 최소 두 개 섞어, 아이가 소거법이 아니라 정말 계산해서 고르게 하고,
 * 고른 오답이 어떤 실수였는지 나중에 분석할 수 있게 한다.
 */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.MathChoices = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const CHOICE_COUNT = 4;
  const MIN_MISCONCEPTION_CHOICES = 2;

  function shuffle(list, rng) {
    const arr = list.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  /**
   * 흔한 실수에서 오답 후보를 만든다. 우선순위가 낮을수록 먼저 쓴다.
   * @param {number} a
   * @param {number} b
   * @param {string} op
   * @param {number} correct
   * @returns {Array<{value:number, kind:string, priority:number}>}
   */
  function buildMisconceptionCandidates(a, b, op, correct) {
    const candidates = [];
    const push = (value, kind, priority) => {
      if (!Number.isFinite(value)) return;
      const rounded = Math.round(value);
      if (rounded < 0 || rounded === correct) return;
      candidates.push({ value: rounded, kind: kind, priority: priority });
    };

    if (op === '+') {
      if ((a % 10) + (b % 10) >= 10) push(correct - 10, 'carry_missed', 0);
      if (b >= 10) push(a + (b % 10), 'ignored_tens_of_b', 2);
      if (a >= 10) push((a % 10) + b, 'ignored_tens_of_a', 2);
      push(Math.abs(a - b), 'subtracted_instead', 1);
    } else if (op === '-') {
      if ((a % 10) < (b % 10)) push(correct + 10, 'borrow_missed', 0);
      if (b >= 10) push(a - (b % 10), 'ignored_tens_of_b', 2);
      push(a + b, 'added_instead', 1);
    } else if (op === '÷') {
      push(a * b, 'multiplied_instead', 1);
      push(b, 'divisor_as_quotient', 2);
      if (correct > 1) push(correct - 1, 'table_neighbor_down', 2);
      if (correct < 9) push(correct + 1, 'table_neighbor_up', 2);
    } else {
      push(a + b, 'added_instead', 1);
      if (b > 2) push(a * (b - 1), 'table_neighbor_down', 2);
      if (b < 9) push(a * (b + 1), 'table_neighbor_up', 2);
    }

    if (correct >= 10 && correct <= 99) {
      const swapped = Number(String(correct).split('').reverse().join(''));
      push(swapped, 'digit_reversed', 3);
    }

    push(correct + 1, 'off_by_one', 4);
    push(correct - 1, 'off_by_one', 4);
    push(correct + 10, 'off_by_ten', 4);
    push(correct - 10, 'off_by_ten', 4);

    // 같은 값은 한 번만, 우선순위가 낮은(중요한) 이유를 남긴다.
    const best = new Map();
    for (const candidate of candidates) {
      const prev = best.get(candidate.value);
      if (!prev || candidate.priority < prev.priority) best.set(candidate.value, candidate);
    }
    return [...best.values()].sort((x, y) => x.priority - y.priority);
  }

  /**
   * 정답과 오답 보기 4개를 만든다.
   * @param {number} correct
   * @param {string} op
   * @param {number} [level]
   * @param {number} [a]
   * @param {number} [b]
   * @param {{rng?: () => number}} [options]
   * @returns {number[]}
   */
  function makeChoices(correct, op, level, a, b, options) {
    const opts = options || {};
    const rng = typeof opts.rng === 'function' ? opts.rng : Math.random;
    const lv = Number.isFinite(level) ? Math.max(0, Math.min(6, Math.round(level))) : 0;
    const set = new Set([correct]);

    // 1. 실수 기반 보기를 먼저 채운다.
    if (Number.isFinite(a) && Number.isFinite(b)) {
      const misconceptions = buildMisconceptionCandidates(a, b, op, correct);
      for (const candidate of misconceptions) {
        if (set.size >= 1 + MIN_MISCONCEPTION_CHOICES) break;
        set.add(candidate.value);
      }
    }

    // 2. 모자라면 가까운 수로 채운다.
    const spread = op === '×' ? 18 + lv * 10 : op === '÷' ? 6 + lv * 4 : [5, 8, 13, 20, 30, 40, 50][lv];
    let tries = 0;
    while (set.size < CHOICE_COUNT && tries < 300) {
      tries++;
      const value = correct + Math.floor(rng() * (spread * 2 + 1)) - spread;
      if (value !== correct && value >= 0) set.add(value);
    }

    // 3. 그래도 모자라면 작은 수부터 채운다.
    let fallback = 1;
    while (set.size < CHOICE_COUNT) {
      if (fallback !== correct) set.add(fallback);
      fallback++;
    }

    return shuffle([...set], rng);
  }

  return Object.freeze({
    CHOICE_COUNT: CHOICE_COUNT,
    MIN_MISCONCEPTION_CHOICES: MIN_MISCONCEPTION_CHOICES,
    buildMisconceptionCandidates: buildMisconceptionCandidates,
    makeChoices: makeChoices,
  });
});
