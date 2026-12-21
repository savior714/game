import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import QuestionSchema from '../shared/domain/question-schema.js';

const db = JSON.parse(
  readFileSync(new URL('../learning/science/data/questions.json', import.meta.url), 'utf8')
);

test('every Science item normalizes and validates', () => {
  for (const [topic, items] of Object.entries(db)) {
    for (const raw of items) {
      const q = QuestionSchema.normalizeQuestion(raw, { subject: 'science' });
      assert.ok(q, `${topic}: ${JSON.stringify(raw)}`);
      assert.deepEqual(QuestionSchema.validateQuestion(q), [], `${topic}: ${q.stem}`);
      assert.equal(q.choices.length, 4, `${topic}: ${q.stem}`);
      assert.ok(q.answer, `${topic}: 정답이 비었습니다.`);
    }
  }
});

test('every Science topic has at least five items', () => {
  for (const [topic, items] of Object.entries(db)) {
    assert.ok(items.length >= 5, `${topic}: ${items.length}개`);
  }
});

test('Science items cover levels 0 through 6', () => {
  const levels = new Set();
  for (const items of Object.values(db)) {
    for (const raw of items) levels.add(Number(raw[3]));
  }
  for (const level of [0, 1, 2, 3, 4, 5, 6]) {
    assert.ok(levels.has(level), `레벨 ${level} 문항이 없습니다.`);
  }
});

test('the extended levels (4 through 6) have at least two items per topic', () => {
  for (const [topic, items] of Object.entries(db)) {
    const byLevel = {};
    for (const raw of items) byLevel[raw[3]] = (byLevel[raw[3]] || 0) + 1;
    for (const level of [4, 5, 6]) {
      assert.ok(
        (byLevel[level] || 0) >= 2,
        `${topic} 레벨 ${level}: ${byLevel[level] || 0}개`
      );
    }
  }
});

test('the busiest levels (0 and 1) have at least three items per topic', () => {
  for (const [topic, items] of Object.entries(db)) {
    const byLevel = {};
    for (const raw of items) byLevel[raw[3]] = (byLevel[raw[3]] || 0) + 1;
    for (const level of [0, 1]) {
      assert.ok((byLevel[level] || 0) >= 3, `${topic} 레벨 ${level}: ${byLevel[level] || 0}개`);
    }
  }
});
