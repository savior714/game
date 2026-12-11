export type ProblemKind = 'add' | 'sub' | 'mul';

export type MulRange = '2-5' | '2-9';

export interface MathProblem {
  /** 행성 내 문항 번호 (1~10). */
  slot: number;
  kind: ProblemKind;
  a: number;
  b: number;
  answer: number;
}

export interface PlanetCurriculum {
  problems: MathProblem[];
}
