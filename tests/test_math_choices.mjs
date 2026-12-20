import test from 'node:test';
import assert from 'node:assert/strict';
import MathChoices from '../learning/math/choices.js';

const fixedRng = () => 0.42;

test('MathChoices always includes the carry-missed distractor for carry addition', () => {
  const choices = MathChoices.makeChoices(15, '+', 1, 8, 7);
  assert.ok(choices.includes(15));
  assert.ok(choices.includes(5), `받아올림 누락 보기(5)가 없습니다: ${choices.join(',')}`);
});

test('MathChoices always includes the borrow-missed distractor for borrow subtraction', () => {
  const choices = MathChoices.makeChoices(25, '-', 2, 42, 17);
  assert.ok(choices.includes(35), `받아내림 누락 보기(35)가 없습니다: ${choices.join(',')}`);
});

test('MathChoices includes an operation-confusion distractor for multiplication', () => {
  const choices = MathChoices.makeChoices(56, '×', 2, 7, 8);
  assert.ok(choices.includes(15), `덧셈으로 계산한 보기(15)가 없습니다: ${choices.join(',')}`);
});

test('MathChoices returns four unique non-negative choices containing the answer', () => {
  const cases = [
    [2, '+', 0, 1, 1],
    [15, '+', 1, 8, 7],
    [3, '-', 0, 9, 6],
    [25, '-', 2, 42, 17],
    [56, '×', 2, 7, 8],
    [100, '+', 4, 70, 30],
  ];
  for (const [correct, op, level, a, b] of cases) {
    const choices = MathChoices.makeChoices(correct, op, level, a, b);
    assert.equal(choices.length, 4);
    assert.equal(new Set(choices).size, 4);
    assert.ok(choices.includes(correct));
    assert.ok(choices.every(v => Number.isInteger(v) && v >= 0));
  }
});

test('MathChoices is deterministic with an injected rng', () => {
  const first = MathChoices.makeChoices(56, '×', 2, 7, 8, { rng: fixedRng });
  const second = MathChoices.makeChoices(56, '×', 2, 7, 8, { rng: fixedRng });
  assert.deepEqual(first, second);
});

test('MathChoices still works without operands', () => {
  const choices = MathChoices.makeChoices(9, '+', 0);
  assert.equal(choices.length, 4);
  assert.ok(choices.includes(9));
});

test('buildMisconceptionCandidates never returns the correct answer and sorts by priority', () => {
  const candidates = MathChoices.buildMisconceptionCandidates(8, 7, '+', 15);
  assert.ok(candidates.every(c => c.value !== 15));
  assert.equal(candidates[0].kind, 'carry_missed');
  for (let i = 1; i < candidates.length; i++) {
    assert.ok(candidates[i - 1].priority <= candidates[i].priority);
  }
});
