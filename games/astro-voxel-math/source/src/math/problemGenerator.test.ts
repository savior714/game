import { describe, expect, it } from 'vitest';
import { generatePlanetProblems, PROBLEMS_PER_PLANET } from './problemGenerator';

const SEEDS = [1, 7, 42, 1234, 98765, 555, 20260812, 3];

function pairs(problems: ReturnType<typeof generatePlanetProblems>) {
  const add = new Set<string>();
  const sub = new Set<string>();
  const mul = new Set<string>();
  for (const p of problems) {
    if (p.kind === 'add') {
      const [x, y] = p.a <= p.b ? [p.a, p.b] : [p.b, p.a];
      add.add(`${x}+${y}`);
    } else if (p.kind === 'sub') sub.add(`${p.a}-${p.b}`);
    else {
      const [x, y] = p.a <= p.b ? [p.a, p.b] : [p.b, p.a];
      mul.add(`${x}x${y}`);
    }
  }
  return { add, sub, mul };
}

describe('generatePlanetProblems', () => {
  it('행성마다 10문제를 슬롯 순서대로 만든다', () => {
    for (let planet = 0; planet < 5; planet += 1) {
      const problems = generatePlanetProblems({ planetIndex: planet, seed: 7 });
      expect(problems).toHaveLength(PROBLEMS_PER_PLANET);
      problems.forEach((p, i) => {
        expect(p.slot).toBe(i + 1);
      });
      expect(problems.slice(0, 2).every((p) => p.kind === 'add')).toBe(true);
      expect(problems[2]!.kind).toBe('sub');
      expect(problems.slice(3, 5).every((p) => p.kind === 'add')).toBe(true);
      expect(problems.slice(5, 7).every((p) => p.kind === 'sub')).toBe(true);
      expect(problems.slice(7, 10).every((p) => p.kind === 'mul')).toBe(true);
    }
  });

  it('워밍업은 받아올림/받아내림 없이, 핵심 구간은 받아올림/받아내림을 포함한다', () => {
    for (let planet = 0; planet < 5; planet += 1) {
      for (const seed of SEEDS) {
        const problems = generatePlanetProblems({ planetIndex: planet, seed });

        for (const p of problems.slice(0, 2)) {
          expect(p.a).toBeGreaterThanOrEqual(11);
          expect(p.a).toBeLessThanOrEqual(88);
          expect(p.b).toBeGreaterThanOrEqual(11);
          expect(p.b).toBeLessThanOrEqual(88);
          expect((p.a % 10) + (p.b % 10)).toBeLessThanOrEqual(9);
          expect(p.a + p.b).toBeLessThanOrEqual(99);
        }
        const warmSub = problems[2]!;
        expect(warmSub.a % 10).toBeGreaterThanOrEqual(warmSub.b % 10);
        expect(warmSub.a - warmSub.b).toBeGreaterThanOrEqual(10);

        const sumCap = planet >= 2 ? 120 : 99;
        for (const p of problems.slice(3, 5)) {
          expect((p.a % 10) + (p.b % 10)).toBeGreaterThanOrEqual(10);
          expect(p.a + p.b).toBeLessThanOrEqual(sumCap);
        }
        for (const p of problems.slice(5, 7)) {
          expect(p.a % 10).toBeLessThan(p.b % 10);
          expect(p.a - p.b).toBeGreaterThanOrEqual(5);
        }
      }
    }
  });

  it('곱셈은 2~5단 기본, 2~9단 확장 모두 만족한다', () => {
    for (const seed of SEEDS) {
      const basic = generatePlanetProblems({ planetIndex: 0, seed, mulRange: '2-5' });
      for (const p of basic.slice(7)) {
        expect(p.a).toBeGreaterThanOrEqual(2);
        expect(p.a).toBeLessThanOrEqual(5);
        expect(p.b).toBeGreaterThanOrEqual(2);
        expect(p.b).toBeLessThanOrEqual(9);
        expect(p.answer).toBeLessThanOrEqual(45);
      }
      const wide = generatePlanetProblems({ planetIndex: 4, seed, mulRange: '2-9' });
      for (const p of wide.slice(7)) {
        expect(p.a).toBeGreaterThanOrEqual(2);
        expect(p.a).toBeLessThanOrEqual(9);
        expect(p.b).toBeGreaterThanOrEqual(2);
        expect(p.b).toBeLessThanOrEqual(9);
      }
      // 2~9단은 2~5단보다 넓거나 같은 범위
      const maxRowBasic = Math.max(...basic.slice(7).map((p) => p.a));
      const maxRowWide = Math.max(...wide.slice(7).map((p) => p.a));
      expect(maxRowWide).toBeGreaterThanOrEqual(maxRowBasic);
    }
  });

  it('같은 행성 안에서 교환법칙 포함 중복 식이 없다', () => {
    for (let planet = 0; planet < 5; planet += 1) {
      for (const seed of [...SEEDS, 'seed-alpha', 'seed-beta']) {
        const problems = generatePlanetProblems({ planetIndex: planet, seed });
        const { add, sub, mul } = pairs(problems);
        const adds = problems.filter((p) => p.kind === 'add').length;
        const subs = problems.filter((p) => p.kind === 'sub').length;
        const muls = problems.filter((p) => p.kind === 'mul').length;
        expect(add.size).toBe(adds);
        expect(sub.size).toBe(subs);
        expect(mul.size).toBe(muls);
      }
    }
  });

  it('정답은 양의 정수이고 999 이하다', () => {
    for (let planet = 0; planet < 5; planet += 1) {
      const problems = generatePlanetProblems({ planetIndex: planet, seed: 'positive' });
      for (const p of problems) {
        expect(Number.isInteger(p.answer)).toBe(true);
        expect(p.answer).toBeGreaterThan(0);
        expect(p.answer).toBeLessThanOrEqual(999);
      }
    }
  });

  it('같은 시드에서는 같은 문제가 나오고 행성이 다르면 달라진다', () => {
    const a = generatePlanetProblems({ planetIndex: 0, seed: 'determinism' });
    const b = generatePlanetProblems({ planetIndex: 0, seed: 'determinism' });
    expect(a).toEqual(b);
    const c = generatePlanetProblems({ planetIndex: 1, seed: 'determinism' });
    expect(c).not.toEqual(a);
  });

  it('난이도 배율 1은 지금까지의 기본 동작과 같다', () => {
    const explicitDefault = generatePlanetProblems({
      planetIndex: 2,
      seed: 42,
      difficultyScale: 1,
    });
    const implicitDefault = generatePlanetProblems({ planetIndex: 2, seed: 42 });
    expect(explicitDefault).toEqual(implicitDefault);
  });

  it('난이도 배율을 낮추면 피연산자 범위가 줄어든다', () => {
    const easy = generatePlanetProblems({ planetIndex: 3, seed: 7, difficultyScale: 0.4 });
    for (const p of easy.slice(0, 2)) {
      expect(p.a).toBeLessThanOrEqual(35);
      expect(p.b).toBeLessThanOrEqual(35);
    }
  });
});
