import test from 'node:test';
import assert from 'node:assert/strict';
import QuestionSchema from '../shared/domain/question-schema.js';

test('QuestionSchema normalizes a v1 positional array with subject and tags', () => {
  const raw = ['사과는 몇 개일까요?', '3', ['2', '3', '4'], 2, 'counting'];
  const q = QuestionSchema.normalizeQuestion(raw, { subject: 'math' });

  assert.ok(q);
  assert.equal(q.subject, 'math');
  assert.equal(q.stem, '사과는 몇 개일까요?');
  assert.equal(q.answer, '3');
  assert.deepEqual(q.choices, ['2', '3', '4']);
  assert.equal(q.level, 2);
  assert.deepEqual(q.tags, ['counting']);
  assert.equal(q.sourceSchemaVersion, 1);
});

test('QuestionSchema normalizes a v2 object and fills missing optional fields', () => {
  const q = QuestionSchema.normalizeQuestion({
    id: 'korean-001',
    subject: 'korean',
    skillId: 'korean.spelling.batchim',
    level: 1,
    stem: '받침이 있는 낱말을 고르세요.',
    choices: ['강', '산', '눈'],
    answer: '산',
    explanation: '산에는 받침 ㄴ이 있습니다.',
    tags: ['spelling', 'batchim'],
  });

  assert.ok(q);
  assert.equal(q.id, 'korean-001');
  assert.equal(q.subject, 'korean');
  assert.equal(q.skillId, 'korean.spelling.batchim');
  assert.equal(q.answer, '산');
  assert.equal(q.explanation, '산에는 받침 ㄴ이 있습니다.');
  assert.equal(q.hint, '');
  assert.equal(q.audio, '');
  assert.deepEqual(q.tags, ['spelling', 'batchim']);
  assert.equal(q.sourceSchemaVersion, 2);
});

test('QuestionSchema returns null for unreadable input', () => {
  assert.equal(QuestionSchema.normalizeQuestion(null), null);
  assert.equal(QuestionSchema.normalizeQuestion(undefined), null);
  assert.equal(QuestionSchema.normalizeQuestion(42), null);
  assert.equal(QuestionSchema.normalizeQuestion('문항'), null);
});

test('QuestionSchema clamps levels into the supported range', () => {
  assert.equal(QuestionSchema.normalizeQuestion(['q', 'a', ['a'], 99]).level, QuestionSchema.LEVEL_MAX);
  assert.equal(QuestionSchema.normalizeQuestion(['q', 'a', ['a'], -3]).level, QuestionSchema.LEVEL_MIN);
  assert.equal(QuestionSchema.normalizeQuestion(['q', 'a', ['a'], 'abc']).level, QuestionSchema.LEVEL_MIN);
});

test('QuestionSchema does not mutate the input and stringifies choices', () => {
  const raw = ['1 + 1 = ?', 2, [2, 3, 4], 0, 'add'];
  const snapshot = JSON.stringify(raw);
  const q = QuestionSchema.normalizeQuestion(raw);

  assert.equal(JSON.stringify(raw), snapshot);
  assert.equal(q.answer, '2');
  assert.deepEqual(q.choices, ['2', '3', '4']);
});

test('QuestionSchema.normalizeQuestionList drops unreadable entries', () => {
  const list = QuestionSchema.normalizeQuestionList([
    ['q1', 'a1', ['a1'], 0, 't1'],
    null,
    { stem: 'q2', answer: 'a2', choices: ['a2'], level: 1 },
    7,
  ], { subject: 'science' });

  assert.equal(list.length, 2);
  assert.equal(list[0].subject, 'science');
  assert.equal(list[1].stem, 'q2');
});

test('QuestionSchema.validateQuestion reports content problems', () => {
  const valid = QuestionSchema.normalizeQuestion(['q', 'a', ['a', 'b'], 0]);
  assert.deepEqual(QuestionSchema.validateQuestion(valid), []);

  const answerMissing = QuestionSchema.normalizeQuestion(['q', 'a', ['b', 'c'], 0]);
  assert.ok(QuestionSchema.validateQuestion(answerMissing).includes('정답이 보기에 없습니다.'));

  const duplicated = QuestionSchema.normalizeQuestion(['q', 'a', ['a', 'a'], 0]);
  assert.ok(QuestionSchema.validateQuestion(duplicated).includes('보기가 중복됩니다.'));

  const emptyStem = QuestionSchema.normalizeQuestion(['', 'a', ['a'], 0]);
  assert.ok(QuestionSchema.validateQuestion(emptyStem).includes('문제 본문이 비어 있습니다.'));

  assert.ok(QuestionSchema.validateQuestion(null).length > 0);
});
