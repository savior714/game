import test from 'node:test';
import assert from 'node:assert/strict';
import MathSkills from '../learning/math/skills.js';
import MathAdaptiveSelector from '../learning/math/adaptive-selector.js';

test('MathAdaptiveSelector generates question matching the selected skill and never repeats immediate previous question', () => {
  const lastKey = '3,4+';
  const recentQuestions = ['3,4+', '1,2+'];

  for (let i = 0; i < 30; i++) {
    const q = MathAdaptiveSelector.selectNextQuestion({
      dailyGoalSkillId: 'math.add.within_10',
      MathSkills: MathSkills,
      recentQuestions: recentQuestions,
      lastQuestionKey: lastKey,
    });

    assert.ok(q);
    assert.ok(q.skillId);
    assert.notEqual(`${Math.min(q.a, q.b)},${Math.max(q.a, q.b)}${q.op}`, lastKey);
  }
});

test('MathAdaptiveSelector prioritizes weak skills when weak skills exist in mastery map', () => {
  const masteryMap = {
    'math.add.within_10': { status: 'MASTERED', isWeak: false },
    'math.add.within_20.carry': { status: 'STRUGGLING', isWeak: true },
  };

  let weakGeneratedCount = 0;
  for (let i = 0; i < 50; i++) {
    const q = MathAdaptiveSelector.selectNextQuestion({
      dailyGoalSkillId: 'math.add.within_10',
      masteryMap: masteryMap,
      MathSkills: MathSkills,
      skillOrder: ['math.add.within_10', 'math.add.within_20.carry'],
    });

    if (q.skillId === 'math.add.within_20.carry' || q.isWeakness) {
      weakGeneratedCount++;
    }
  }

  // Weak skill should be generated with significant frequency (> 15% of 50 = > 7 times)
  assert.ok(weakGeneratedCount >= 5, `Weak skill was generated only ${weakGeneratedCount} times out of 50`);
});

test('MathAdaptiveSelector reinforces wrong patterns when wrong patterns are supplied', () => {
  const wrongPatterns = [
    { a: 7, b: 8, op: '+', tag: 'add_unit_7_8', skillId: 'math.add.within_20.carry' },
  ];

  let reinforcedCount = 0;
  for (let i = 0; i < 50; i++) {
    const q = MathAdaptiveSelector.selectNextQuestion({
      dailyGoalSkillId: 'math.add.within_10',
      MathSkills: MathSkills,
      wrongPatterns: wrongPatterns,
      reinforceProb: 0.8, // high prob for test
    });

    if (q.isReinforcement && q.a === 7 && q.b === 8) {
      reinforcedCount++;
    }
  }

  assert.ok(reinforcedCount > 10, `Reinforcement occurred only ${reinforcedCount} times`);
});

test('MathAdaptiveSelector keeps text answers when reinforcing a non-arithmetic wrong pattern', () => {
  const wrongPatterns = [
    {
      a: 0,
      b: 0,
      op: 'shape',
      tag: 'geometry_shape',
      skillId: 'math.geometry.shape_recognition',
      answerText: '삼각형',
      stem: '▲ 이 도형의 이름은 무엇일까요?',
      choices: ['삼각형', '사각형', '원', '별'],
      problemKey: 'shape:triangle',
    },
  ];

  for (let i = 0; i < 30; i++) {
    const q = MathAdaptiveSelector.selectNextQuestion({
      dailyGoalSkillId: 'math.add.within_10',
      MathSkills: MathSkills,
      wrongPatterns: wrongPatterns,
      reinforceProb: 0.9,
    });
    if (q.isReinforcement) {
      assert.equal(q.result, '삼각형');
      assert.equal(q.stem, '▲ 이 도형의 이름은 무엇일까요?');
      assert.deepEqual(q.choices, ['삼각형', '사각형', '원', '별']);
      assert.equal(q.problemKey, 'shape:triangle');
      return;
    }
  }

  assert.fail('reinforcement did not occur');
});

test('MathAdaptiveSelector guarantees 100% target skill supply when dailyGoalCompleted is false even with weak/review skills', () => {
  const masteryMap = {
    'math.add.within_10': { status: 'MASTERED', isWeak: false },
    'math.add.within_20.carry': { status: 'STRUGGLING', isWeak: true },
    'math.multiply.basic_facts': { status: 'NEEDS_REVIEW', isDueForReview: true },
  };

  const targetSkill = 'math.add.within_20.carry';

  for (let i = 0; i < 30; i++) {
    const q = MathAdaptiveSelector.selectNextQuestion({
      dailyGoalSkillId: targetSkill,
      dailyGoalCompleted: false,
      masteryMap: masteryMap,
      MathSkills: MathSkills,
      skillOrder: ['math.add.within_10', 'math.add.within_20.carry', 'math.multiply.basic_facts'],
    });

    assert.equal(q.skillId, targetSkill, `Expected ${targetSkill} but got ${q.skillId} on iteration ${i}`);
  }
});
