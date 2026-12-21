import test from 'node:test';
import assert from 'node:assert/strict';
import MathSkills from '../learning/math/skills.js';

test('MathSkills taxonomy has 18 valid skills with curriculum references', () => {
  const skills = MathSkills.MATH_SKILLS;
  assert.equal(Object.keys(skills).length, 18);
  // 성취기준 코드는 공식 자료로 확인한 뒤 채운다(추측 금지).
  const allowedEmptyCurriculumRef = new Set([
    'math.geometry.shape_recognition',
    'math.divide.basic_facts',
    'math.divide.multi_digit',
    'math.divide.with_remainder',
    'math.number.place_value',
    'math.fraction.recognize',
  ]);

  for (const [id, meta] of Object.entries(skills)) {
    assert.equal(meta.id, id);
    assert.ok(meta.name.length > 0);
    assert.ok(['+', '-', '×', '÷', 'place', 'fraction', 'shape'].includes(meta.operation));
    if (allowedEmptyCurriculumRef.has(id)) {
      assert.equal(meta.curriculumRef, '');
    } else {
      assert.ok(meta.curriculumRef.startsWith('2022-'));
    }
  }

  assert.equal(MathSkills.MATH_SKILL_ORDER.length, 18);
});

test('classifyMathSkill accurately classifies addition boundary cases', () => {
  // Within 10
  assert.equal(MathSkills.classifyMathSkill(1, 1, '+'), 'math.add.within_10');
  assert.equal(MathSkills.classifyMathSkill(5, 5, '+'), 'math.add.within_10');
  assert.equal(MathSkills.classifyMathSkill(3, 7, '+'), 'math.add.within_10');

  // Within 20, no carry (e.g. 10+5, 12+3, 4+13)
  assert.equal(MathSkills.classifyMathSkill(10, 5, '+'), 'math.add.within_20.no_carry');
  assert.equal(MathSkills.classifyMathSkill(12, 3, '+'), 'math.add.within_20.no_carry');
  assert.equal(MathSkills.classifyMathSkill(14, 5, '+'), 'math.add.within_20.no_carry');

  // Within 20, with carry (e.g. 8+7=15, 9+6=15, 7+8=15, 6+9=15)
  assert.equal(MathSkills.classifyMathSkill(8, 7, '+'), 'math.add.within_20.carry');
  assert.equal(MathSkills.classifyMathSkill(9, 6, '+'), 'math.add.within_20.carry');
  assert.equal(MathSkills.classifyMathSkill(7, 5, '+'), 'math.add.within_20.carry');

  // Within 100
  assert.equal(MathSkills.classifyMathSkill(15, 15, '+'), 'math.add.within_100');
  assert.equal(MathSkills.classifyMathSkill(45, 55, '+'), 'math.add.within_100');

  // Multi-digit (> 100)
  assert.equal(MathSkills.classifyMathSkill(60, 50, '+'), 'math.add.multi_digit');
  assert.equal(MathSkills.classifyMathSkill(120, 35, '+'), 'math.add.multi_digit');
});

test('classifyMathSkill accurately classifies subtraction boundary cases', () => {
  // Within 10
  assert.equal(MathSkills.classifyMathSkill(9, 4, '-'), 'math.subtract.within_10');
  assert.equal(MathSkills.classifyMathSkill(10, 3, '-'), 'math.subtract.within_10');

  // Within 20, no borrow (e.g. 18-5=13, 17-4=13, 15-2=13)
  assert.equal(MathSkills.classifyMathSkill(18, 5, '-'), 'math.subtract.within_20.no_borrow');
  assert.equal(MathSkills.classifyMathSkill(15, 2, '-'), 'math.subtract.within_20.no_borrow');

  // Within 20, with borrow (e.g. 14-8=6, 12-7=5, 15-9=6)
  assert.equal(MathSkills.classifyMathSkill(14, 8, '-'), 'math.subtract.within_20.borrow');
  assert.equal(MathSkills.classifyMathSkill(12, 7, '-'), 'math.subtract.within_20.borrow');

  // Within 100
  assert.equal(MathSkills.classifyMathSkill(45, 12, '-'), 'math.subtract.within_100');
  assert.equal(MathSkills.classifyMathSkill(99, 50, '-'), 'math.subtract.within_100');

  // Multi-digit
  assert.equal(MathSkills.classifyMathSkill(120, 30, '-'), 'math.subtract.multi_digit');
});

test('classifyMathSkill accurately classifies multiplication', () => {
  // Basic facts
  assert.equal(MathSkills.classifyMathSkill(2, 9, '×'), 'math.multiply.basic_facts');
  assert.equal(MathSkills.classifyMathSkill(7, 8, '×'), 'math.multiply.basic_facts');
  assert.equal(MathSkills.classifyMathSkill(9, 9, '×'), 'math.multiply.basic_facts');

  // Multi-digit
  assert.equal(MathSkills.classifyMathSkill(12, 4, '×'), 'math.multiply.multi_digit');
  assert.equal(MathSkills.classifyMathSkill(25, 3, '×'), 'math.multiply.multi_digit');
});

test('classifyMathSkill accurately classifies division', () => {
  assert.equal(MathSkills.classifyMathSkill(12, 3, '÷'), 'math.divide.basic_facts');
  assert.equal(MathSkills.classifyMathSkill(81, 9, '÷'), 'math.divide.basic_facts');
  assert.equal(MathSkills.classifyMathSkill(7, 7, '÷'), 'math.divide.basic_facts');
  assert.equal(MathSkills.classifyMathSkill(84, 4, '÷'), 'math.divide.multi_digit');
  assert.equal(MathSkills.classifyMathSkill(99, 9, '÷'), 'math.divide.multi_digit');
});

test('generateQuestionForSkill produces valid questions matching the skill for all skills', () => {
  // 성취기준 코드는 공식 자료로 확인한 뒤 채운다(추측 금지).
  const allowedEmptyCurriculumRef = new Set([
    'math.geometry.shape_recognition',
    'math.divide.basic_facts',
    'math.divide.multi_digit',
    'math.divide.with_remainder',
    'math.number.place_value',
    'math.fraction.recognize',
  ]);
  for (const skillId of Object.keys(MathSkills.MATH_SKILLS)) {
    for (let trial = 0; trial < 20; trial++) {
      const q = MathSkills.generateQuestionForSkill(skillId);
      assert.equal(q.skillId, skillId, `Generated question ${q.a} ${q.op} ${q.b} does not match ${skillId}`);
      assert.ok(q.tag.length > 0);

      if (skillId === 'math.geometry.shape_recognition') {
        // 비연산 스킬: 답이 문자열이고 보기·본문을 문항이 직접 들고 있다.
        assert.equal(typeof q.result, 'string');
        assert.ok(q.stem.length > 0);
        assert.ok(q.choices.includes(q.result));
        continue;
      }

      if (skillId === 'math.fraction.recognize') {
        // 비연산 스킬: 답이 문자열일 수 있고 보기·본문을 문항이 직접 들고 있다.
        assert.ok(q.stem.length > 0);
        assert.ok(q.choices.includes(q.result));
        continue;
      }

      if (skillId === 'math.divide.with_remainder') {
        // 몫과 나머지를 함께 고르는 선택형 답.
        assert.ok(q.stem.length > 0);
        assert.ok(q.choices.includes(q.result));
        continue;
      }

      assert.ok(typeof q.result === 'number');
      if (allowedEmptyCurriculumRef.has(skillId)) {
        assert.equal(q.curriculumRef, '');
      } else {
        assert.ok(q.curriculumRef.startsWith('2022-'));
      }

      if (q.op === '+') assert.equal(q.a + q.b, q.result);
      else if (q.op === '-') assert.equal(q.a - q.b, q.result);
      else if (q.op === '×') assert.equal(q.a * q.b, q.result);
      else if (q.op === '÷') {
        assert.equal(q.a / q.b, q.result);
        assert.equal(q.a % q.b, 0, 'division must have no remainder');
      }
    }
  }
});
