import { createPrng, randomInt } from './prng';
import type { MathProblem, MulRange, ProblemKind } from './types';

export const PLANET_COUNT = 5;
export const PROBLEMS_PER_PLANET = 10;

export interface GenerateOptions {
  /** 0부터 시작하는 행성 번호. 합계 상한(99/120)을 가른다. */
  planetIndex: number;
  /** 재현 가능한 시드. 없으면 임의 시드를 쓴다. */
  seed?: number | string;
  /** 곱셈 범위. 기본값 '2-5'. */
  mulRange?: MulRange;
  /** 행성 안에서 아이 실력에 맞춰 조절하는 배율. 기본값 1(행성 난이도 그대로). */
  difficultyScale?: number;
}

const WARM_UP_ADD = [0, 1] as const;
const WARM_UP_SUB = [2] as const;
const CORE_ADD = [3, 4] as const;
const CORE_SUB = [5, 6] as const;
const MUL_SLOTS = [7, 8, 9] as const;

function hashSeed(seed: number | string): number {
  if (typeof seed === 'number') return seed >>> 0;
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function addKey(a: number, b: number): string {
  const [x, y] = a <= b ? [a, b] : [b, a];
  return `a:${x},${y}`;
}

function subKey(a: number, b: number): string {
  return `s:${a}-${b}`;
}

function mulKey(a: number, b: number): string {
  const [x, y] = a <= b ? [a, b] : [b, a];
  return `m:${x}x${y}`;
}

const MAX_ATTEMPTS = 2000;

export function generatePlanetProblems(options: GenerateOptions): MathProblem[] {
  const { planetIndex, mulRange = '2-5' } = options;
  const seed =
    options.seed === undefined ? (Math.random() * 0xffffffff) >>> 0 : hashSeed(options.seed);
  const rng = createPrng((seed ^ Math.imul(planetIndex + 1, 2654435761)) >>> 0);

  const used = new Set<string>();
  const problems: MathProblem[] = [];

  const sumCap = planetIndex >= 2 ? 120 : 99;
  const maxRow = mulRange === '2-9' ? 9 : 5;

  // 난이도 배율: 행성 안에서 성공·실패에 따라 범위를 넓히거나 좁힌다.
  // 기본 1이면 지금까지의 행성 난이도와 똑같다.
  const rawScale = Number(options.difficultyScale);
  const scale =
    Number.isFinite(rawScale) && rawScale > 0 ? Math.min(2, Math.max(0.25, rawScale)) : 1;
  const scaledSumCap = Math.max(20, Math.round(sumCap * scale));
  const operandMax = Math.max(20, Math.min(98, Math.round(88 * scale)));
  const operandMaxSub = Math.max(20, Math.min(99, Math.round(99 * scale)));

  const push = (
    slot: number,
    kind: ProblemKind,
    a: number,
    b: number,
    answer: number,
    key: string,
  ) => {
    used.add(key);
    problems.push({ slot: slot + 1, kind, a, b, answer });
  };

  const genAddition = (slot: number, carry: boolean): boolean => {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      const a = randomInt(rng, 11, operandMax);
      const b = randomInt(rng, 11, operandMax);
      const answer = a + b;
      if (answer > (carry ? scaledSumCap : 99)) continue;
      const ones = (a % 10) + (b % 10);
      if (carry ? ones < 10 : ones > 9) continue;
      if (answer > 999) continue;
      const key = addKey(a, b);
      if (used.has(key)) continue;
      push(slot, 'add', a, b, answer, key);
      return true;
    }
    return false;
  };

  const genSubtraction = (slot: number, borrow: boolean): boolean => {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      const a = randomInt(rng, 11, operandMaxSub);
      const b = randomInt(rng, 11, operandMaxSub);
      if (a <= b) continue;
      const answer = a - b;
      const onesA = a % 10;
      const onesB = b % 10;
      if (borrow) {
        if (onesA >= onesB) continue;
        if (answer < 5) continue;
      } else {
        if (onesA < onesB) continue;
        if (answer < 10) continue;
      }
      const key = subKey(a, b);
      if (used.has(key)) continue;
      push(slot, 'sub', a, b, answer, key);
      return true;
    }
    return false;
  };

  const genMultiplication = (slot: number): boolean => {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      const rows = randomInt(rng, 2, maxRow);
      const cols = randomInt(rng, 2, 9);
      const answer = rows * cols;
      if (mulRange === '2-5' && answer > 45) continue;
      if (answer > 999) continue;
      const key = mulKey(rows, cols);
      if (used.has(key)) continue;
      push(slot, 'mul', rows, cols, answer, key);
      return true;
    }
    return false;
  };

  for (const slot of WARM_UP_ADD) {
    if (!genAddition(slot, false)) throw new Error(`warm-up addition failed at slot ${slot}`);
  }
  for (const slot of WARM_UP_SUB) {
    if (!genSubtraction(slot, false)) throw new Error(`warm-up subtraction failed at slot ${slot}`);
  }
  for (const slot of CORE_ADD) {
    if (!genAddition(slot, true)) throw new Error(`core addition failed at slot ${slot}`);
  }
  for (const slot of CORE_SUB) {
    if (!genSubtraction(slot, true)) throw new Error(`core subtraction failed at slot ${slot}`);
  }
  for (const slot of MUL_SLOTS) {
    if (!genMultiplication(slot)) throw new Error(`multiplication failed at slot ${slot}`);
  }

  return problems.sort((x, y) => x.slot - y.slot);
}
