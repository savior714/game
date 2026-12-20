import test from 'node:test';
import assert from 'node:assert/strict';
import QuestionPool from '../shared/domain/question-pool.js';

const items = [
  ['q0', 'a0', ['a0'], 0, 't'],
  ['q1', 'a1', ['a1'], 1, 't'],
  ['q2', 'a2', ['a2'], 2, 't'],
];

test('QuestionPool returns null for an empty pool', () => {
  assert.equal(QuestionPool.pickClosestLevelItem([], 3), null);
  assert.equal(QuestionPool.pickClosestLevelItem(null, 3), null);
});

test('QuestionPool keeps the requested level when it exists', () => {
  const picked = QuestionPool.pickClosestLevelItem(items, 1);
  assert.equal(picked[3], 1);
});

test('QuestionPool falls back to the highest available level below the request', () => {
  const picked = QuestionPool.pickClosestLevelItem(items, 6);
  assert.equal(picked[3], 2);
});

test('QuestionPool falls back to the lowest level when the request is below the pool', () => {
  const picked = QuestionPool.pickClosestLevelItem(items, -2);
  assert.equal(picked[3], 0);
});

test('QuestionPool reads object items by their level field', () => {
  const objectItems = [
    { stem: 'q1', level: 1 },
    { stem: 'q3', level: 3 },
  ];
  assert.equal(QuestionPool.pickClosestLevelItem(objectItems, 2).level, 1);
  assert.equal(QuestionPool.pickClosestLevelItem(objectItems, 3).level, 3);
});

test('QuestionPool treats a non-finite request as level 0', () => {
  const picked = QuestionPool.pickClosestLevelItem(items, 'abc');
  assert.equal(picked[3], 0);
});
