/**
 * @fileoverview 수학 스킬 모델 및 스킬별 문제 생성 모듈
 * @module math/skills
 *
 * 대한민국 2022 개정 초등 수학 교육과정(수와 연산 영역) 성취기준에 맞춘
 * 최소 단위 시맨틱 스킬 정의 및 스킬 맞춤형 문제 생성기.
 */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.MathSkills = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /**
   * 2022 개정 교육과정 기반 수학 스킬 카탈로그
   */
  const MATH_SKILLS = Object.freeze({
    'math.add.within_10': Object.freeze({
      id: 'math.add.within_10',
      operation: '+',
      name: '10 이하의 덧셈',
      shortName: '10 이하 덧셈',
      curriculumRef: '2022-2수01-05',
      gradeBand: '1-2',
      description: '합이 10 이하인 한 자리 수의 덧셈',
    }),
    'math.add.within_20.no_carry': Object.freeze({
      id: 'math.add.within_20.no_carry',
      operation: '+',
      name: '받아올림이 없는 20 이하의 덧셈',
      shortName: '받아올림 없는 덧셈',
      curriculumRef: '2022-2수01-06',
      gradeBand: '1-2',
      description: '합이 20 이하이며 일의 자리 받아올림이 없는 덧셈',
    }),
    'math.add.within_20.carry': Object.freeze({
      id: 'math.add.within_20.carry',
      operation: '+',
      name: '받아올림이 있는 20 이하의 덧셈',
      shortName: '받아올림 덧셈',
      curriculumRef: '2022-2수01-06',
      gradeBand: '1-2',
      description: '합이 20 이하이며 일의 자리에서 받아올림이 발생하는 덧셈',
    }),
    'math.add.within_100': Object.freeze({
      id: 'math.add.within_100',
      operation: '+',
      name: '100 이하의 두 자리 수 덧셈',
      shortName: '100 이하 덧셈',
      curriculumRef: '2022-2수01-06',
      gradeBand: '1-2',
      description: '합이 100 이하인 두 자리 수의 덧셈',
    }),
    'math.add.multi_digit': Object.freeze({
      id: 'math.add.multi_digit',
      operation: '+',
      name: '세 자리 수 이상의 덧셈',
      shortName: '큰 수 덧셈',
      curriculumRef: '2022-4수01-01',
      gradeBand: '3-4',
      description: '합이 100을 초과하는 덧셈',
    }),
    'math.subtract.within_10': Object.freeze({
      id: 'math.subtract.within_10',
      operation: '-',
      name: '10 이하의 뺄셈',
      shortName: '10 이하 뺄셈',
      curriculumRef: '2022-2수01-05',
      gradeBand: '1-2',
      description: '10 이하의 수에서 빼는 한 자리 수 뺄셈',
    }),
    'math.subtract.within_20.no_borrow': Object.freeze({
      id: 'math.subtract.within_20.no_borrow',
      operation: '-',
      name: '받아내림이 없는 20 이하의 뺄셈',
      shortName: '받아내림 없는 뺄셈',
      curriculumRef: '2022-2수01-06',
      gradeBand: '1-2',
      description: '20 이하의 수에서 일의 자리 받아내림이 없는 뺄셈',
    }),
    'math.subtract.within_20.borrow': Object.freeze({
      id: 'math.subtract.within_20.borrow',
      operation: '-',
      name: '받아내림이 있는 20 이하의 뺄셈',
      shortName: '받아내림 뺄셈',
      curriculumRef: '2022-2수01-06',
      gradeBand: '1-2',
      description: '20 이하의 수에서 십의 자리에서 받아내림이 있는 뺄셈',
    }),
    'math.subtract.within_100': Object.freeze({
      id: 'math.subtract.within_100',
      operation: '-',
      name: '100 이하의 두 자리 수 뺄셈',
      shortName: '100 이하 뺄셈',
      curriculumRef: '2022-2수01-06',
      gradeBand: '1-2',
      description: '100 이하의 두 자리 수 뺄셈',
    }),
    'math.subtract.multi_digit': Object.freeze({
      id: 'math.subtract.multi_digit',
      operation: '-',
      name: '세 자리 수 이상의 뺄셈',
      shortName: '큰 수 뺄셈',
      curriculumRef: '2022-4수01-01',
      gradeBand: '3-4',
      description: '100을 초과하는 수의 뺄셈',
    }),
    'math.multiply.basic_facts': Object.freeze({
      id: 'math.multiply.basic_facts',
      operation: '×',
      name: '한 자리 수 곱셈구구 (구구단)',
      shortName: '구구단 곱셈',
      curriculumRef: '2022-2수01-11',
      gradeBand: '1-2',
      description: '2단부터 9단까지의 한 자리 수 곱셈구구',
    }),
    'math.multiply.multi_digit': Object.freeze({
      id: 'math.multiply.multi_digit',
      operation: '×',
      name: '두 자리 수 이상의 곱셈',
      shortName: '두 자리 수 곱셈',
      curriculumRef: '2022-4수01-03',
      gradeBand: '3-4',
      description: '두 자리 수 이상의 곱셈',
    }),
    // 성취기준 코드는 공식 자료로 확인한 뒤 채운다(추측 금지).
    'math.divide.basic_facts': Object.freeze({
      id: 'math.divide.basic_facts',
      operation: '÷',
      name: '곱셈구구로 하는 나눗셈',
      shortName: '구구단 나눗셈',
      curriculumRef: '',
      gradeBand: '3-4',
      description: '곱셈구구의 역연산: 나누는 수 2~9, 몫 1~9, 나머지 없음',
    }),
    'math.divide.multi_digit': Object.freeze({
      id: 'math.divide.multi_digit',
      operation: '÷',
      name: '두 자리 수 ÷ 한 자리 수',
      shortName: '두 자리 나눗셈',
      curriculumRef: '',
      gradeBand: '3-4',
      description: '몫이 두 자리인 나눗셈(나머지 없음): 피제수 ≤ 99, 나누는 수 2~9',
    }),
    'math.divide.with_remainder': Object.freeze({
      id: 'math.divide.with_remainder',
      operation: '÷',
      name: '나머지가 있는 나눗셈',
      shortName: '나머지 나눗셈',
      curriculumRef: '',
      gradeBand: '3-4',
      description: '몫과 나머지를 함께 구하기: 나머지는 나누는 수보다 작다',
    }),
    // 성취기준 코드는 공식 자료로 확인한 뒤 채운다(추측 금지).
    'math.number.place_value': Object.freeze({
      id: 'math.number.place_value',
      operation: 'place',
      name: '자리값과 세 자리 수',
      shortName: '자리값',
      curriculumRef: '',
      gradeBand: '1-2',
      description: '세 자리 수에서 각 자리의 숫자와 자리값 알아보기',
    }),
    // 성취기준 코드는 공식 자료로 확인한 뒤 채운다(추측 금지).
    'math.fraction.recognize': Object.freeze({
      id: 'math.fraction.recognize',
      operation: 'fraction',
      name: '분수 알아보기',
      shortName: '분수',
      curriculumRef: '',
      gradeBand: '3-4',
      description: '전체를 똑같이 나눈 부분을 분수로 나타내고 분모·분자 알아보기',
    }),
    // 수와 연산 밖의 스킬: 숙달 모델이 연산에 묶여 있지 않은지 확인하는 첫 사례.
    // 성취기준 코드는 실제 도형 영역 기준을 확인한 뒤 채운다(추측 금지).
    'math.geometry.shape_recognition': Object.freeze({
      id: 'math.geometry.shape_recognition',
      operation: 'shape',
      name: '도형 알아보기',
      shortName: '도형',
      curriculumRef: '',
      gradeBand: '1-2',
      description: '삼각형·사각형·원·별을 보고 이름 고르기',
    }),
  });

  /**
   * 교육과정 권장 학습 순서
   */
  const MATH_SKILL_ORDER = Object.freeze([
    'math.add.within_10',
    'math.subtract.within_10',
    'math.add.within_20.no_carry',
    'math.subtract.within_20.no_borrow',
    'math.add.within_20.carry',
    'math.subtract.within_20.borrow',
    'math.number.place_value',
    'math.fraction.recognize',
    'math.multiply.basic_facts',
    'math.divide.basic_facts',
    'math.divide.multi_digit',
    'math.divide.with_remainder',
    'math.add.within_100',
    'math.subtract.within_100',
    'math.multiply.multi_digit',
    'math.add.multi_digit',
    'math.subtract.multi_digit',
    'math.geometry.shape_recognition',
  ]);

  /**
   * 주어진 문제의 피연산자와 연산자로부터 정확한 스킬 ID를 결정
   * @param {number} a
   * @param {number} b
   * @param {string} op ('+' | '-' | '×' | '÷')
   * @returns {string} skillId
   */
  function classifyMathSkill(a, b, op) {
    if (op === '+') {
      const sum = a + b;
      if (sum <= 10) {
        return 'math.add.within_10';
      }
      if (sum <= 20) {
        const unitA = a % 10;
        const unitB = b % 10;
        if (unitA + unitB >= 10) {
          return 'math.add.within_20.carry';
        }
        return 'math.add.within_20.no_carry';
      }
      if (sum <= 100) {
        return 'math.add.within_100';
      }
      return 'math.add.multi_digit';
    }

    if (op === '-') {
      if (a <= 10) {
        return 'math.subtract.within_10';
      }
      if (a <= 20) {
        const unitA = a % 10;
        const unitB = b % 10;
        if (unitA < unitB) {
          return 'math.subtract.within_20.borrow';
        }
        return 'math.subtract.within_20.no_borrow';
      }
      if (a <= 100) {
        return 'math.subtract.within_100';
      }
      return 'math.subtract.multi_digit';
    }

    if (op === '×') {
      if (a >= 2 && a <= 9 && b >= 1 && b <= 9) {
        return 'math.multiply.basic_facts';
      }
      return 'math.multiply.multi_digit';
    }

    if (op === '÷') {
      if (a % b !== 0) {
        return 'math.divide.with_remainder';
      }
      const quotient = a / b;
      if (b >= 2 && b <= 9 && quotient <= 9) {
        return 'math.divide.basic_facts';
      }
      return 'math.divide.multi_digit';
    }

    return 'math.add.within_10';
  }

  /**
   * 기존 레거시 태그 추출 (하위 호환성 유지용)
   */
  function extractLegacyTag(a, b, op) {
    if (op === '+') {
      const d1 = a % 10;
      const d2 = b % 10;
      const min = Math.min(d1, d2);
      const max = Math.max(d1, d2);
      return `add_unit_${min}_${max}`;
    }
    if (op === '-') {
      return `sub_unit_${a % 10}_${b % 10}`;
    }
    if (op === '×') {
      return a >= 10 || b >= 10 ? 'mult_complex' : 'mult_table';
    }
    if (op === '÷') {
      return `div_table_${b}`;
    }
    return 'basic';
  }

  /**
   * 특정 스킬에 정확히 부합하는 문제를 생성
   * @param {string} skillId
   * @param {Object} [options]
   * @param {() => number} [options.rng] - 난수 생성기 (기본 Math.random)
   * @returns {{ a: number, b: number, op: string, result: number, skillId: string, tag: string, curriculumRef: string }}
   */
  function generateQuestionForSkill(skillId, options) {
    const opts = options || {};
    const rng = typeof opts.rng === 'function' ? opts.rng : Math.random;

    let a = 1;
    let b = 1;
    let op = '+';
    let result = 2;

    switch (skillId) {
      case 'math.number.place_value': {
        // 비연산 스킬: 자리 숫자를 묻고, 보기는 다른 자리 숫자·자리값·
        // 이웃한 수에서 만든다.
        const placeKeys = [
          { value: 100, name: '백' },
          { value: 10, name: '십' },
          { value: 1, name: '일' },
        ];
        const digits = [
          Math.floor(rng() * 9) + 1, // 백의 자리는 1 ~ 9
          Math.floor(rng() * 10),
          Math.floor(rng() * 10),
        ];
        const number = digits[0] * 100 + digits[1] * 10 + digits[2];
        const placeIndex = Math.floor(rng() * placeKeys.length) % placeKeys.length;
        const place = placeKeys[placeIndex];
        const correct = digits[placeIndex];
        const candidates = [];
        const pushCandidate = (value) => {
          if (value !== correct && value >= 0 && candidates.indexOf(value) === -1) {
            candidates.push(value);
          }
        };
        // 흔한 실수: 다른 자리의 숫자, 숫자를 자리값으로 착각, 이웃한 수.
        for (let i = 0; i < digits.length; i += 1) {
          if (i !== placeIndex) pushCandidate(digits[i]);
        }
        pushCandidate(correct * place.value);
        pushCandidate(correct + 1);
        pushCandidate(correct - 1);
        for (let fallback = 0; fallback <= 9 && candidates.length < 3; fallback += 1) {
          pushCandidate(fallback);
        }
        const choices = [correct, candidates[0], candidates[1], candidates[2]];
        for (let i = choices.length - 1; i > 0; i--) {
          const j = Math.floor(rng() * (i + 1));
          const tmp = choices[i];
          choices[i] = choices[j];
          choices[j] = tmp;
        }
        return {
          a: number,
          b: place.value,
          op: 'place',
          result: correct,
          skillId: 'math.number.place_value',
          tag: 'place_value_digit',
          stem: `${number}에서 ${place.name}의 자리 숫자는?`,
          choices: choices,
          curriculumRef: MATH_SKILLS['math.number.place_value'].curriculumRef,
        };
      }

      case 'math.fraction.recognize': {
        // 비연산 스킬: 부분-전체 분수와 분모·분자 이름.
        const variant = rng() < 0.6 ? 'part' : 'terms';
        let numerator;
        let denominator;
        let stem;
        let correct;
        let choices;
        if (variant === 'part') {
          denominator = Math.floor(rng() * 5) + 2; // 2 ~ 6
          numerator = Math.floor(rng() * (denominator - 1)) + 1; // 1 ~ denominator-1
          stem = `전체를 ${denominator}조각으로 똑같이 나누고 ${numerator}조각을 색칠했어요. 색칠한 부분은?`;
          correct = `${numerator}/${denominator}`;
          choices = [correct];
          const candidateValues = [
            `${denominator}/${numerator}`, // 분모와 분자를 바꿈
            `${numerator}/${denominator + 1}`, // 분모를 하나 더 셈
            `${numerator + 1}/${denominator}`, // 분자를 하나 더 셈
            `${numerator}/${denominator - 1}`, // 분모를 하나 덜 셈
          ];
          for (const value of candidateValues) {
            if (choices.indexOf(value) === -1 && choices.length < 4) choices.push(value);
          }
          let extra = denominator + 1;
          while (choices.length < 4) {
            const value = `${numerator}/${extra}`;
            if (choices.indexOf(value) === -1) choices.push(value);
            extra += 1;
          }
        } else {
          denominator = Math.floor(rng() * 5) + 2; // 2 ~ 6
          numerator = Math.floor(rng() * 9) + 1; // 1 ~ 9
          const askDenominator = rng() < 0.5;
          stem = `${numerator}/${denominator}에서 ${askDenominator ? '분모' : '분자'}는?`;
          correct = askDenominator ? denominator : numerator;
          choices = [correct];
          const pushCandidate = (value) => {
            if (value !== correct && value > 0 && choices.indexOf(value) === -1 && choices.length < 4) {
              choices.push(value);
            }
          };
          pushCandidate(askDenominator ? numerator : denominator); // 반대로 읽음
          pushCandidate(numerator + denominator); // 둘을 더함
          pushCandidate(numerator * denominator); // 둘을 곱함
          for (let value = 1; choices.length < 4; value += 1) pushCandidate(value);
        }
        for (let i = choices.length - 1; i > 0; i--) {
          const j = Math.floor(rng() * (i + 1));
          const tmp = choices[i];
          choices[i] = choices[j];
          choices[j] = tmp;
        }
        return {
          a: numerator,
          b: denominator,
          op: 'fraction',
          result: correct,
          skillId: 'math.fraction.recognize',
          tag: `fraction_${variant}`,
          stem: stem,
          choices: choices,
          problemKey: `fraction_${variant}_${numerator}_${denominator}_${correct}`,
          curriculumRef: MATH_SKILLS['math.fraction.recognize'].curriculumRef,
        };
      }

      case 'math.geometry.shape_recognition': {
        // 비연산 스킬: 답이 숫자가 아니므로 a·b·result 재구성 대신
        // stem·choices를 문항 자체가 들고 다닌다.
        const shapes = [
          { symbol: '▲', name: '삼각형' },
          { symbol: '■', name: '사각형' },
          { symbol: '●', name: '원' },
          { symbol: '★', name: '별' },
        ];
        const target = shapes[Math.floor(rng() * shapes.length) % shapes.length];
        const choices = shapes.map(s => s.name);
        for (let i = choices.length - 1; i > 0; i--) {
          const j = Math.floor(rng() * (i + 1));
          const tmp = choices[i];
          choices[i] = choices[j];
          choices[j] = tmp;
        }
        return {
          a: 0,
          b: 0,
          op: 'shape',
          result: target.name,
          skillId: 'math.geometry.shape_recognition',
          tag: 'geometry_shape',
          stem: `${target.symbol} 이 도형의 이름은 무엇일까요?`,
          choices: choices,
          curriculumRef: MATH_SKILLS['math.geometry.shape_recognition'].curriculumRef,
        };
      }

      case 'math.add.within_10': {
        op = '+';
        a = Math.floor(rng() * 8) + 1; // 1 ~ 8
        const maxB = 10 - a;
        b = Math.floor(rng() * maxB) + 1; // 1 ~ maxB
        result = a + b;
        break;
      }

      case 'math.add.within_20.no_carry': {
        op = '+';
        const choice = rng();
        if (choice < 0.35) {
          a = 10;
          b = Math.floor(rng() * 9) + 1; // 1 ~ 9 -> 11 ~ 19
        } else if (choice < 0.7) {
          const unitA = Math.floor(rng() * 8) + 1; // 1 ~ 8
          a = 10 + unitA; // 11 ~ 18
          const maxUnitB = 9 - unitA;
          b = Math.floor(rng() * maxUnitB) + 1; // 1 ~ (9 - unitA)
        } else {
          const unitB = Math.floor(rng() * 8) + 1; // 1 ~ 8
          b = 10 + unitB; // 11 ~ 18
          const maxUnitA = 9 - unitB;
          a = Math.floor(rng() * maxUnitA) + 1;
        }
        result = a + b;
        break;
      }

      case 'math.add.within_20.carry': {
        op = '+';
        a = Math.floor(rng() * 8) + 2; // 2 ~ 9
        const minB = 11 - a; // sum >= 11 so it is strictly within 11~18
        const maxB = 9;
        b = Math.floor(rng() * (maxB - minB + 1)) + minB;
        result = a + b;
        break;
      }

      case 'math.add.within_100': {
        op = '+';
        // sum 21 ~ 100
        a = Math.floor(rng() * 60) + 12; // 12 ~ 71
        const minB = Math.max(1, 21 - a);
        const maxB = Math.min(100 - a, 40);
        b = Math.floor(rng() * (maxB - minB + 1)) + minB;
        result = a + b;
        break;
      }

      case 'math.add.multi_digit': {
        op = '+';
        a = Math.floor(rng() * 100) + 60; // 60 ~ 159
        b = Math.floor(rng() * 80) + 50;  // 50 ~ 129
        result = a + b;
        break;
      }

      case 'math.subtract.within_10': {
        op = '-';
        a = Math.floor(rng() * 8) + 2; // 2 ~ 10
        b = Math.floor(rng() * (a - 1)) + 1; // 1 ~ a-1
        result = a - b;
        break;
      }

      case 'math.subtract.within_20.no_borrow': {
        op = '-';
        const unitA = Math.floor(rng() * 8) + 1; // 1 ~ 8
        a = 10 + unitA; // 11 ~ 18
        b = Math.floor(rng() * unitA) + 1; // 1 ~ unitA
        result = a - b;
        break;
      }

      case 'math.subtract.within_20.borrow': {
        op = '-';
        // a: 11 ~ 18, unitA < b, b <= 9
        const unitA = Math.floor(rng() * 8) + 1; // 1 ~ 8 -> a = 11 ~ 18
        a = 10 + unitA; // 11 ~ 18
        const minB = unitA + 1;
        const maxB = 9;
        b = Math.floor(rng() * (maxB - minB + 1)) + minB;
        result = a - b;
        break;
      }

      case 'math.subtract.within_100': {
        op = '-';
        a = Math.floor(rng() * 70) + 25; // 25 ~ 94
        b = Math.floor(rng() * (a - 10)) + 5; // 5 ~ a-6
        result = a - b;
        break;
      }

      case 'math.subtract.multi_digit': {
        op = '-';
        a = Math.floor(rng() * 90) + 105; // 105 ~ 194
        b = Math.floor(rng() * 80) + 20;   // 20 ~ 99
        result = a - b;
        break;
      }

      case 'math.multiply.basic_facts': {
        op = '×';
        const baseSets = [2, 3, 4, 5, 6, 7, 8, 9];
        a = baseSets[Math.floor(rng() * baseSets.length)];
        b = Math.floor(rng() * 8) + 2; // 2 ~ 9
        result = a * b;
        break;
      }

      case 'math.multiply.multi_digit': {
        op = '×';
        const bases = [11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 25];
        a = bases[Math.floor(rng() * bases.length)];
        b = Math.floor(rng() * 8) + 2; // 2 ~ 9
        result = a * b;
        break;
      }

      case 'math.divide.basic_facts': {
        op = '÷';
        b = Math.floor(rng() * 8) + 2; // 나누는 수 2 ~ 9
        result = Math.floor(rng() * 9) + 1; // 몫 1 ~ 9
        a = b * result; // 피제수(나머지 없음)
        break;
      }

      case 'math.divide.multi_digit': {
        op = '÷';
        b = Math.floor(rng() * 8) + 2; // 나누는 수 2 ~ 9
        const maxQuotient = Math.floor(99 / b);
        result = Math.floor(rng() * (maxQuotient - 9)) + 10; // 몫 10 ~ maxQuotient
        a = b * result; // 피제수 ≤ 99(나머지 없음)
        break;
      }

      case 'math.divide.with_remainder': {
        // 비연산 답: 몫과 나머지를 함께 고른다.
        b = Math.floor(rng() * 8) + 2; // 나누는 수 2 ~ 9
        const quotient = Math.floor(rng() * 9) + 1; // 몫 1 ~ 9
        const remainder = Math.floor(rng() * (b - 1)) + 1; // 나머지 1 ~ b-1
        a = b * quotient + remainder; // 피제수 ≤ 89
        const correct = `몫 ${quotient}, 나머지 ${remainder}`;
        const choices = [correct];
        const pushChoice = (value) => {
          if (choices.indexOf(value) === -1 && choices.length < 4) choices.push(value);
        };
        pushChoice(`몫 ${quotient + 1}, 나머지 ${remainder}`); // 몫을 하나 더 셈
        pushChoice(`몫 ${quotient}, 나머지 ${remainder + 1}`); // 나머지를 하나 더 셈
        pushChoice(`몫 ${quotient}, 나머지 ${b}`); // 나머지가 나누는 수와 같다고 착각
        for (let extra = 1; choices.length < 4; extra += 1) {
          pushChoice(`몫 ${quotient}, 나머지 ${remainder + extra}`);
        }
        for (let i = choices.length - 1; i > 0; i--) {
          const j = Math.floor(rng() * (i + 1));
          const tmp = choices[i];
          choices[i] = choices[j];
          choices[j] = tmp;
        }
        return {
          a: a,
          b: b,
          op: '÷',
          result: correct,
          skillId: 'math.divide.with_remainder',
          tag: `div_remainder_${b}`,
          stem: `${a} ÷ ${b}의 몫과 나머지는?`,
          choices: choices,
          problemKey: `div_remainder_${a}_${b}`,
          curriculumRef: MATH_SKILLS['math.divide.with_remainder'].curriculumRef,
        };
      }

      default: {
        op = '+';
        a = Math.floor(rng() * 5) + 1;
        b = Math.floor(rng() * 5) + 1;
        result = a + b;
        break;
      }
    }

    const verifiedSkillId = classifyMathSkill(a, b, op);
    const skillMeta = MATH_SKILLS[verifiedSkillId] || MATH_SKILLS['math.add.within_10'];
    const tag = extractLegacyTag(a, b, op);

    return {
      a: a,
      b: b,
      op: op,
      result: result,
      skillId: verifiedSkillId,
      tag: tag,
      curriculumRef: skillMeta.curriculumRef,
    };
  }

  return Object.freeze({
    MATH_SKILLS: MATH_SKILLS,
    MATH_SKILL_ORDER: MATH_SKILL_ORDER,
    classifyMathSkill: classifyMathSkill,
    extractLegacyTag: extractLegacyTag,
    generateQuestionForSkill: generateQuestionForSkill,
  });
});
