import test from 'node:test';
import assert from 'node:assert/strict';
import MathPlacement from '../learning/math/placement.js';

class MockStorage {
  constructor() {
    this.map = new Map();
  }
  getItem(key) {
    return this.map.has(key) ? this.map.get(key) : null;
  }
  setItem(key, value) {
    this.map.set(key, String(value));
  }
  removeItem(key) {
    this.map.delete(key);
  }
}

const SKILL_ORDER = ['s1', 's2', 's3', 's4'];

function makeSession(options) {
  const opts = options || {};
  return MathPlacement.createSession({
    skillOrder: SKILL_ORDER,
    maxQuestions: opts.maxQuestions,
    generate: skillId => ({ skillId, a: 1, b: 2, op: '+', result: 3 }),
  });
}

function answer(session, correct) {
  session.next();
  return session.record(correct);
}

test('MathPlacement advances to the next skill after two correct answers', () => {
  const session = makeSession();
  answer(session, true);
  answer(session, true);

  const result = session.result();
  assert.equal(result.finished, false);
  assert.equal(result.asked, 2);
  assert.equal(result.startSkillIndex, 1);
  assert.equal(result.startSkillId, 's2');
});

test('MathPlacement stops at the current skill after one correct and one wrong', () => {
  const session = makeSession();
  answer(session, true);
  answer(session, false);

  const result = session.result();
  assert.equal(result.finished, true);
  assert.equal(result.reason, 'mixed');
  assert.equal(result.startSkillId, 's1');
});

test('MathPlacement stops at the current skill after two wrong answers', () => {
  const session = makeSession();
  answer(session, false);
  answer(session, false);

  const result = session.result();
  assert.equal(result.finished, true);
  assert.equal(result.reason, 'two_wrong');
  assert.equal(result.startSkillId, 's1');
});

test('MathPlacement starts at the failing skill after passing earlier ones', () => {
  const session = makeSession();
  answer(session, true);
  answer(session, true);
  answer(session, false);
  answer(session, false);

  const result = session.result();
  assert.equal(result.startSkillId, 's2');
  assert.equal(result.correct, 2);
  assert.equal(result.asked, 4);
});

test('MathPlacement stops at the question cap', () => {
  const session = makeSession({ maxQuestions: 3 });
  answer(session, true);
  answer(session, true);
  answer(session, true);

  const result = session.result();
  assert.equal(result.finished, true);
  assert.equal(result.reason, 'max_questions');
  assert.equal(result.asked, 3);
  assert.equal(result.startSkillId, 's2');
});

test('MathPlacement finishes when every skill is passed', () => {
  const session = makeSession({ maxQuestions: 20 });
  for (let i = 0; i < SKILL_ORDER.length * 2; i++) answer(session, true);

  const result = session.result();
  assert.equal(result.finished, true);
  assert.equal(result.reason, 'all_skills');
  assert.equal(result.asked, 8);
});

test('MathPlacement never returns a question after finishing', () => {
  const session = makeSession();
  answer(session, false);
  answer(session, false);

  assert.equal(session.next(), null);
  assert.equal(session.record(true), null);
});

test('MathPlacement storage round-trips a completed placement', () => {
  const storage = new MockStorage();
  MathPlacement.savePlacement(
    { startSkillId: 's3', questionsAsked: 6, correct: 5 },
    { storage, now: 1723800000000 }
  );

  const record = MathPlacement.loadPlacement({ storage });
  assert.equal(record.startSkillId, 's3');
  assert.equal(record.questionsAsked, 6);
  assert.equal(record.correct, 5);
  assert.equal(record.completedAt, 1723800000000);
  assert.equal(MathPlacement.getStartSkillId({ storage }), 's3');
});

test('MathPlacement skipped record is kept but yields no start skill', () => {
  const storage = new MockStorage();
  MathPlacement.savePlacement({ skipped: true }, { storage });

  const record = MathPlacement.loadPlacement({ storage });
  assert.equal(record.skipped, true);
  assert.equal(MathPlacement.getStartSkillId({ storage }), null);
});

test('MathPlacement ignores corrupted or foreign records', () => {
  const storage = new MockStorage();
  storage.setItem(MathPlacement.STORAGE_KEY, '{ invalid json');
  assert.equal(MathPlacement.loadPlacement({ storage }), null);

  storage.setItem(MathPlacement.STORAGE_KEY, JSON.stringify({ schemaVersion: 99, startSkillId: 's1' }));
  assert.equal(MathPlacement.loadPlacement({ storage }), null);

  storage.setItem(MathPlacement.STORAGE_KEY, JSON.stringify({ schemaVersion: 1 }));
  assert.equal(MathPlacement.loadPlacement({ storage }), null);
});

test('MathPlacement.shouldOffer only asks on a first run without other signals', () => {
  assert.equal(MathPlacement.shouldOffer({}), true);
  assert.equal(MathPlacement.shouldOffer({ record: { startSkillId: 's1' } }), false);
  assert.equal(MathPlacement.shouldOffer({ guardianBaseLevel: 2 }), false);
  assert.equal(MathPlacement.shouldOffer({ evidenceCount: 3 }), false);
});
