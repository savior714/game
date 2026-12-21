import test from 'node:test';
import assert from 'node:assert/strict';
import MathRetention from '../learning/math/retention.js';

const DAY = MathRetention.DAY_MS;
const NOW = Date.UTC(2026, 11, 20, 12);

function ev(skillId, daysAgo, correct, extra) {
  return { skillId, timestamp: NOW - daysAgo * DAY, correct, ...(extra || {}) };
}

test('MathRetention returns zero for an empty or unreadable log', () => {
  for (const input of [[], null, [{ broken: true }]]) {
    const result = MathRetention.computeRetention(input, { now: NOW });
    assert.equal(result.coldAttempts, 0);
    assert.equal(result.retentionRate, 0);
    assert.equal(result.medianGapDays, 0);
  }
});

test('MathRetention counts only attempts at least seven days after the previous one', () => {
  const evidence = [
    ev('s', 10, true),
    ev('s', 5, false), // 5일 간격 → 세지 않음
    ev('s', 2, true),  // 3일 간격 → 세지 않음
    ev('s', -2, true), // 4일 간격 → 세지 않음
  ];
  const result = MathRetention.computeRetention(evidence, { now: NOW });
  assert.equal(result.coldAttempts, 0);
});

test('MathRetention scores cold attempts and their accuracy', () => {
  const evidence = [
    ev('s', 20, false),
    ev('s', 10, true),  // 10일 간격 → 차가운 시도, 정답
    ev('s', 1, false),  // 9일 간격 → 차가운 시도, 오답
  ];
  const result = MathRetention.computeRetention(evidence, { now: NOW });
  assert.equal(result.coldAttempts, 2);
  assert.equal(result.coldCorrect, 1);
  assert.equal(result.retentionRate, 0.5);
  assert.equal(result.medianGapDays, 9.5);
});

test('MathRetention ignores timed-out attempts', () => {
  const evidence = [
    ev('s', 20, true),
    ev('s', 10, false, { timedOut: true }),
    ev('s', 9, true), // 앞의 시간 초과를 건너뛰고 11일 간격으로 본다
  ];
  const result = MathRetention.computeRetention(evidence, { now: NOW });
  assert.equal(result.coldAttempts, 1);
  assert.equal(result.coldCorrect, 1);
});

test('MathRetention keeps per-skill results, weakest first', () => {
  const evidence = [
    ev('strong', 20, true),
    ev('strong', 5, true),
    ev('weak', 20, true),
    ev('weak', 5, false),
  ];
  const result = MathRetention.computeRetention(evidence, { now: NOW });
  assert.equal(result.bySkill.length, 2);
  assert.equal(result.bySkill[0].skillId, 'weak');
  assert.equal(result.bySkill[0].retentionRate, 0);
  assert.equal(result.bySkill[1].retentionRate, 1);
});

test('MathRetention respects a custom minimum gap', () => {
  const evidence = [ev('s', 5, true), ev('s', 2, true)];
  assert.equal(MathRetention.computeRetention(evidence, { minGapDays: 3 }).coldAttempts, 1);
  assert.equal(MathRetention.computeRetention(evidence, { minGapDays: 7 }).coldAttempts, 0);
});

test('MathRetention weekly accuracy buckets the last weeks oldest first', () => {
  const evidence = [
    ev('s', 20, true),   // 4주 전 → 범위 밖
    ev('s', 9, true),    // 그 전 7일
    ev('s', 8, false),   // 그 전 7일
    ev('s', 2, true),    // 최근 7일
    ev('s', 1, true),    // 최근 7일
  ];
  const weeks = MathRetention.computeWeeklyAccuracy(evidence, { now: NOW, weeks: 2 });
  assert.equal(weeks.length, 2);
  assert.equal(weeks[0].attempts, 2);
  assert.equal(weeks[0].correct, 1);
  assert.equal(weeks[1].attempts, 2);
  assert.equal(weeks[1].accuracy, 1);
});
