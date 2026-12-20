import test from 'node:test';
import assert from 'node:assert/strict';
import LearningReward from '../shared/learning/reward-record.js';

function makeGlobals() {
  const calls = { admission: [], milestone: [], streak: [], diversity: [], levelUp: [] };
  const globals = {
    calls,
    StudyGameAdmission: {
      recordAnswer: (subject, correct, opts) => calls.admission.push({ subject, correct, opts }),
    },
    MilestoneTracker: { record: correct => calls.milestone.push(correct) },
    DailyStreak: { recordAnswer: subject => calls.streak.push(subject) },
    DiversityReward: { recordCorrect: subject => calls.diversity.push(subject) },
    GrowthVisualizer: {
      checkLevelUp: (subject, from, to) => calls.levelUp.push({ subject, from, to }),
    },
  };
  return globals;
}

test('LearningReward records every reward system for a correct answer', () => {
  const globals = makeGlobals();
  const result = LearningReward.recordAnswer({ subject: 'math', correct: true, globals });

  assert.deepEqual(globals.calls.admission, [
    { subject: 'math', correct: true, opts: { firstAttempt: true } },
  ]);
  assert.deepEqual(globals.calls.milestone, [true]);
  assert.deepEqual(globals.calls.streak, ['math']);
  assert.deepEqual(globals.calls.diversity, ['math']);
  assert.equal(result.admission, true);
  assert.equal(result.dailyStreak, true);
  assert.equal(result.diversity, true);
});

test('LearningReward does not record streak or diversity on a wrong answer', () => {
  const globals = makeGlobals();
  LearningReward.recordAnswer({ subject: 'science', correct: false, globals });

  assert.equal(globals.calls.streak.length, 0);
  assert.equal(globals.calls.diversity.length, 0);
  assert.deepEqual(globals.calls.milestone, [false]);
  assert.equal(globals.calls.admission[0].correct, false);
});

test('LearningReward marks retries as not first attempt for admission', () => {
  const globals = makeGlobals();
  LearningReward.recordAnswer({ subject: 'english', correct: true, firstAttempt: false, globals });

  assert.equal(globals.calls.admission[0].opts.firstAttempt, false);
});

test('LearningReward reports a level up only when the level rises', () => {
  const globals = makeGlobals();
  const up = LearningReward.recordAnswer({ subject: 'math', correct: true, oldLevel: 1, newLevel: 2, globals });
  const same = LearningReward.recordAnswer({ subject: 'math', correct: true, oldLevel: 2, newLevel: 2, globals });

  assert.equal(up.levelUp, true);
  assert.equal(same.levelUp, false);
  assert.deepEqual(globals.calls.levelUp, [{ subject: 'math', from: 1, to: 2 }]);
});

test('LearningReward survives missing subsystems', () => {
  const result = LearningReward.recordAnswer({ subject: 'korean', correct: true, globals: {} });

  assert.deepEqual(result, {
    admission: false,
    milestone: false,
    dailyStreak: false,
    diversity: false,
    levelUp: false,
  });
});
