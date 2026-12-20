import test from 'node:test';
import assert from 'node:assert/strict';
import Summary from '../shared/domain/guardian-subject-summary.js';

test('summarizeStats totals per topic and sorts the weakest first', () => {
  const stats = {
    spelling: { levels: { 0: { attempts: 4, correct: 3 }, 1: { attempts: 2, correct: 2 } }, weaknesses: {} },
    reading: { levels: { 0: { attempts: 6, correct: 1 } }, weaknesses: {} },
    _updated_at: 1,
  };

  const summary = Summary.summarizeStats(stats);
  assert.equal(summary.totalAttempts, 12);
  assert.equal(summary.totalCorrect, 6);
  assert.equal(summary.accuracy, 0.5);
  assert.equal(summary.topics[0].key, 'reading');
  assert.equal(summary.topics[0].label, '문장 이해');
  assert.equal(summary.weakest.key, 'reading');
});

test('summarizeStats ignores empty and malformed topics', () => {
  const summary = Summary.summarizeStats({
    empty: { levels: { 0: { attempts: 0, correct: 0 } } },
    broken: null,
    _updated_at: 2,
  });

  assert.deepEqual(summary.topics, []);
  assert.equal(summary.weakest, null);
  assert.equal(summary.accuracy, 0);
});

test('summarizeStats is empty without data', () => {
  assert.deepEqual(Summary.summarizeStats(null).topics, []);
});

test('summarizeEnglishStages counts stages, review marks and weekly needs', () => {
  const stages = {
    schemaVersion: 1,
    words: {
      'g:apple': { stage: 1 },
      'g:grape': { stage: 2 },
      'w:peach': { stage: 3, review: true, needsReview: true },
    },
  };
  const weekly = { items: [{ word: 'peach' }, { word: 'melon' }] };

  const summary = Summary.summarizeEnglishStages(stages, weekly);
  assert.equal(summary.totalWords, 3);
  assert.equal(summary.stage1, 1);
  assert.equal(summary.stage2, 1);
  assert.equal(summary.stage3, 1);
  assert.equal(summary.review, 1);
  assert.equal(summary.needsReview, 1);
  assert.equal(summary.weeklyTotal, 2);
  assert.equal(summary.weeklyNeedsReview, 1);
});

test('buildSummary routes each subject to its shape', () => {
  assert.equal(Summary.buildSummary({ subject: 'english', englishStages: null }).kind, 'english');
  assert.equal(Summary.buildSummary({ subject: 'korean', stats: null }).kind, 'stats');
  assert.equal(Summary.buildSummary({ subject: 'science', stats: null }).kind, 'stats');
  assert.equal(Summary.buildSummary({ subject: 'math' }).kind, 'none');
});
