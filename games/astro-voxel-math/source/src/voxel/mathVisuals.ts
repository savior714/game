/**
 * 수학-복셀 연동 무대.
 *
 * - 덧셈/뺄셈: 10진법 에너지 블록(발광 막대 = 10큐브, 낱개 큐브)
 * - 곱셈: 10×10 프레임 위에 rows × cols 발광 셀이 줄마다 차오르는 배열
 *
 * DOM/오디오 의존 없음. 배지 문구만 콜백으로 알린다. Three.js는 여기서만 쓴다.
 */
import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  type Scene,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MathProblem } from '../math/types';
import { Animator, easeOutBack, easeOutCubic } from '../scene/Animator';

const STAGE_TAG = 'mathstage';

/**
 * 낱개 큐브 한 변 (world unit).
 *
 * 0.135 → 0.17로 키웠다. 예전에는 화면에서 블록 하나가 손톱만 해서
 * "숫자를 나타내는 복셀"로 읽히지 않았다(가시성 문제).
 */
const UNIT = 0.17;
/** 막대 1개 = 큐브 10개 길이. */
const ROD_LENGTH = UNIT * 10;
const ROD_THICKNESS = UNIT * 0.78;
/** 열 개 막대의 각 단위 사이 간격. 화면상 1px 미만으로 사라지지 않도록 폭의 32%를 비운다. */
const ROD_GROOVE_RATIO = 0.32;
/** 모든 블록이 공유하는 정렬 격자 간격. 막대와 단위 큐브의 열을 같은 격자에 둔다. */
const ROD_PITCH = UNIT * 1.42;
/**
 * 큐브와 막대 스택이 공유하는 정렬 격자 간격. 큐브 한 변보다 크게 잡아
 * 블록 사이 틈은 유지하면서 가로·세로·막대 열의 피치를 일치시킨다.
 */
const CUBE_PITCH = UNIT * 1.42;
/** 곱셈 격자 한 칸 간격. */
const CELL_PITCH = 0.19;
const CELL_THICKNESS = 0.05;

/** operand 색 — 어두운 밤하늘 위에서 대비가 큰 밝은 색. */
const COLOR_A = '#ffc266';
const COLOR_B = '#7fe9ff';
/** 아직 채워지지 않은 격자 셀 — 배경에 묻히지 않을 만큼만 어둡게. */
const CELL_DIM = '#7d90ba';
const CELL_LIT = '#ffd84d';

/**
 * 블록 경계선 색. 각 블록이 "하나씩 합쳐진 형태"로 읽히도록 가장자리를 새긴다.
 * 큐브·막대·격자 셀 모두 이 색의 얇은 테두리를 두른다.
 */
const EDGE_COLOR = '#0b1330';
/** 경계선 두께 비율(블록 한 변 대비). */
const EDGE_RATIO = 0.09;

/**
/** 십진 블록을 동일한 깊이 평면에 두어 카메라 투영으로 생기는 자리 어긋남을 막는다. */
const CUBE_FRONT_Z = 0;
/** 한 수 안에서 막대와 낱개를 분리하는 간격. 투영 시에도 서로 닿지 않게 둔다. */
const PLACE_GAP = CUBE_PITCH * 1.5;
/** 두 피연산자 모두 같은 크기의 10/1 자리 레이아웃을 예약해 색이 달라도 자리축을 맞춘다. */
const OPERAND_SPACING = 2.9;
const OPERAND_CONTENT_CENTER_OFFSET = (PLACE_GAP + CUBE_PITCH + UNIT / 2) / 2;
const OPERAND_HALF_WIDTH = ROD_LENGTH / 2 + OPERAND_CONTENT_CENTER_OFFSET;
/** 산술 무대는 배경 기지보다 더 크게 보여야 하는 주 학습 표식이다. */
const STAGE_SCALE = 1.1;

/**
 * 가시성 계약 테스트가 읽는 실제 상수 묶음.
 * 테스트가 값을 하드코딩하지 않고 소스에서 읽어야 튜닝과 검증이 어긋나지 않는다.
 */
export const STAGE_METRICS = {
  unit: UNIT,
  pitchV: CUBE_PITCH,
  pitchH: CUBE_PITCH,
  rodPitch: ROD_PITCH,
  placeGap: PLACE_GAP,
  operandSpacing: OPERAND_SPACING,
  operandContentOffset: OPERAND_CONTENT_CENTER_OFFSET,
  operandHalfWidth: OPERAND_HALF_WIDTH,
  cubeDepth: CUBE_FRONT_Z,
  stageScale: STAGE_SCALE,
  edge: UNIT * EDGE_RATIO,
  flashScale: 1.12,
  rodSegments: 10,
  rodGrooveRatio: ROD_GROOVE_RATIO,
} as const;

const CUBE_CAPACITY = 96;
const ROD_CAPACITY = 24;
const CELL_CAPACITY = 100;
/** 식 글자(예: "40 − 18")의 발광 픽셀 여유분. */
const GLYPH_CAPACITY = 128;

/** 한 operand의 막대를 수직으로 쌓는 최대 개수(99까지). */
const MAX_ROD_STACK = 9;

/** 식 글자 색 — 어두운 하늘 위에서 또렷히 읽히는 밝은 색. */
const COLOR_GLYPH = '#fff6dc';

/**
 * 숫자·연산 기호를 복셀로 새기는 3×5 픽셀 글꼴.
 * '#' = 켜진 복셀. 키 문자는 ''면 공백(1열 건너뜀), 예측 못 한 글자는 무시한다.
 */
const GLYPH_W = 3;
const GLYPH_H = 5;
const GLYPH_PITCH = 0.09;
/** 글자 한 픽셀의 한 변. 픽셀 간격보다 작아서 픽셀 사이에 틈이 생긴다(뭉개짐 방지). */
const GLYPH_BOX = GLYPH_PITCH * 0.72;
const GLYPH_ADVANCE = (GLYPH_W + 1) * GLYPH_PITCH;
/** 글꼴 아래쪽 기준 y (조작용 막대는 최대 ~1.4, 프레임 상단 안쪽을 노린다). */
const GLYPH_BASE_Y = 1.16;
/** 카메라 쪽으로 당겨 조작 블록 위에 글자가 겹쳐도 앞에 그려지게 한다. */
const GLYPH_Z = 0.28;

const GLYPH_FONT: Record<string, string> = {
  '0': '###|#.#|#.#|#.#|###',
  '1': '.#.|##.|.#.|.#.|###',
  '2': '###|..#|###|#..|###',
  '3': '###|..#|###|..#|###',
  '4': '#.#|#.#|###|..#|..#',
  '5': '###|#..|###|..#|###',
  '6': '###|#..|###|#.#|###',
  '7': '###|..#|..#|..#|..#',
  '8': '###|#.#|###|#.#|###',
  '9': '###|#.#|###|..#|###',
  '+': '...|.#.|###|.#.|...',
  '-': '...|...|###|...|...',
  x: '...|#.#|.#.|#.#|...',
};

/** 문제를 한 줄 식 문자열로 만든다(예: "40 − 18", "9 × 3"). */
export function problemLabel(problem: MathProblem): string {
  const op = problem.kind === 'mul' ? 'x' : problem.kind === 'add' ? '+' : '-';
  return `${problem.a} ${op} ${problem.b}`;
}

/** 식 문자열을 가운데 정렬한 발광 복셀 글자 좌표로 만든다(결정적·순수). */
export function equationVoxelPoints(text: string): Array<{ x: number; y: number; z: number }> {
  const points: Array<{ x: number; y: number; z: number }> = [];
  const totalWidth = (text.length - 1) * GLYPH_ADVANCE;
  let originX = -totalWidth / 2;
  for (const ch of text) {
    const font = GLYPH_FONT[ch];
    if (font) {
      const rows = font.split('|');
      for (let row = 0; row < GLYPH_H; row += 1) {
        const line = rows[row]!;
        for (let col = 0; col < GLYPH_W; col += 1) {
          if (line[col] !== '#') continue;
          points.push({
            x: originX + col * GLYPH_PITCH,
            y: GLYPH_BASE_Y + (GLYPH_H - 1 - row) * GLYPH_PITCH,
            z: GLYPH_Z,
          });
        }
      }
    }
    originX += GLYPH_ADVANCE;
  }
  return points;
}

/** 일의 자리 블록을 일정한 십진 격자에 배치한다(최대 9개). */
export function onesVoxelPositions(
  count: number,
  baseX = 0,
): Array<{ x: number; y: number; z: number }> {
  return Array.from({ length: Math.max(0, Math.min(9, Math.floor(count))) }, (_, i) => ({
    x: baseX + Math.floor(i / 5) * CUBE_PITCH,
    y: (i % 5) * CUBE_PITCH,
    z: CUBE_FRONT_Z,
  }));
}

export interface MathStageOptions {
  onBadge?: (text: string | null) => void;
}

/**
 * 블록 하나의 지오메트리 — 색이 드러나는 본체와 테두리 면 스트립.
 *
 * 테두리를 바깥쪽 전체 박스로 만들면 그 박스의 면이 안쪽 본체를 완전히
 * 가려 버린다. 여섯 면의 가장자리 스트립만 어둡게 그리고 중앙은 비워
 * 인스턴스 색이 항상 보이게 한다. 두 지오메트리는 겹치는 면이 없어 z-fighting도 없다.
 */
function edgedBlock(w: number, h: number, d: number): BufferGeometry {
  const edge = Math.max(0.006, Math.min(w, h, d) * EDGE_RATIO);
  const surfaceDepth = Math.max(0.002, Math.min(edge * 0.4, 0.006));
  const core = new BoxGeometry(w - edge * 2, h - edge * 2, d - edge * 2);
  paintGeometry(core, '#ffffff');

  const parts: BufferGeometry[] = [core];
  const addRim = (
    width: number,
    height: number,
    depth: number,
    x: number,
    y: number,
    z: number,
  ) => {
    const part = new BoxGeometry(width, height, depth);
    part.translate(x, y, z);
    paintGeometry(part, EDGE_COLOR);
    parts.push(part);
  };
  const hx = w / 2;
  const hy = h / 2;
  const hz = d / 2;
  const rimZ = hz - surfaceDepth / 2;
  const rimX = hx - surfaceDepth / 2;
  const rimY = hy - surfaceDepth / 2;

  // 앞·뒤 면: 상하 / 좌우 테두리만 덮어 중앙부는 색상 본체에 맡긴다.
  for (const z of [-rimZ, rimZ]) {
    addRim(w, edge, surfaceDepth, 0, hy - edge / 2, z);
    addRim(w, edge, surfaceDepth, 0, -hy + edge / 2, z);
    addRim(edge, h - edge * 2, surfaceDepth, -hx + edge / 2, 0, z);
    addRim(edge, h - edge * 2, surfaceDepth, hx - edge / 2, 0, z);
  }
  // 좌·우 면.
  for (const x of [-rimX, rimX]) {
    addRim(surfaceDepth, edge, d, x, hy - edge / 2, 0);
    addRim(surfaceDepth, edge, d, x, -hy + edge / 2, 0);
    addRim(surfaceDepth, h - edge * 2, edge, x, 0, -hz + edge / 2);
    addRim(surfaceDepth, h - edge * 2, edge, x, 0, hz - edge / 2);
  }
  // 윗·아랫면.
  for (const y of [-rimY, rimY]) {
    addRim(edge, surfaceDepth, d - edge * 2, -hx + edge / 2, y, 0);
    addRim(edge, surfaceDepth, d - edge * 2, hx - edge / 2, y, 0);
    addRim(w - edge * 2, surfaceDepth, edge, 0, y, -hz + edge / 2);
    addRim(w - edge * 2, surfaceDepth, edge, 0, y, hz - edge / 2);
  }

  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  return merged ?? new BoxGeometry(w, h, d);
}

/** 지오메트리에 단색 정점 색을 입힌다(mergeGeometries가 속성을 보존한다). */
function paintGeometry(geometry: BufferGeometry, hex: string): void {
  const color = new Color(hex);
  const count = geometry.getAttribute('position').count;
  const array = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    array[i * 3] = color.r;
    array[i * 3 + 1] = color.g;
    array[i * 3 + 2] = color.b;
  }
  geometry.setAttribute('color', new Float32BufferAttribute(array, 3));
}

/**
 * 막대(10 큐브) 지오메트리 — 매끈한 단일 박스가 아니라 **10개 마디**로 새긴다.
 *
 * 예전에는 길이 1.35짜리 사각기둥 하나라서 "10개가 합쳐진 막대"로 보이지 않고
 * 그냥 긴 판때기였다. 마디마다 경계 홈을 넣어 10개가 합쳐진 형태로 읽히게 한다.
 */
function edgedRodGeometry(): BufferGeometry {
  const segments = 10;
  const step = ROD_LENGTH / segments;
  const groove = step * ROD_GROOVE_RATIO;
  const parts: BoxGeometry[] = [];
  for (let i = 0; i < segments; i += 1) {
    const length = step - groove;
    const x = -ROD_LENGTH / 2 + step * (i + 0.5);
    const body = new BoxGeometry(length, ROD_THICKNESS, ROD_THICKNESS);
    body.translate(x, 0, 0);
    paintGeometry(body, '#ffffff');
    parts.push(body);
  }
  // 바깥 전체 박스는 마디와 같은 면에서 겹쳐 z-fighting을 만든다.
  // 대신 막대의 네 모서리를 따라 떠 있는 얇은 레일과 양 끝 캡만 추가한다.
  const edge = Math.max(0.006, ROD_THICKNESS * EDGE_RATIO);
  const lip = Math.max(0.002, Math.min(edge * 0.4, 0.006));
  const half = ROD_THICKNESS / 2;
  const addRail = (
    width: number,
    height: number,
    depth: number,
    x: number,
    y: number,
    z: number,
  ) => {
    const rail = new BoxGeometry(width, height, depth);
    rail.translate(x, y, z);
    paintGeometry(rail, EDGE_COLOR);
    parts.push(rail);
  };
  for (const sign of [-1, 1]) {
    for (const side of [-1, 1]) {
      addRail(ROD_LENGTH, edge, lip, 0, side * (half - edge / 2), sign * (half + lip / 2));
      addRail(ROD_LENGTH, lip, edge, 0, sign * (half + lip / 2), side * (half - edge / 2));
    }
    addRail(edge, ROD_THICKNESS, ROD_THICKNESS, sign * (ROD_LENGTH / 2 + edge / 2), 0, 0);
  }
  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  return merged ?? new BoxGeometry(ROD_LENGTH, ROD_THICKNESS, ROD_THICKNESS);
}

interface Ent {
  x: number;
  y: number;
  z: number;
  scale: number;
  /** 0~1, 흰색으로 번쩍이는 정도. */
  flash: number;
  color: Color;
}

function makeEnt(x: number, y: number, z: number, color: string): Ent {
  return { x, y, z, scale: 1, flash: 0, color: new Color(color) };
}

export class MathStage {
  readonly group = new Group();

  private readonly animator = new Animator();
  private readonly dummy = new Object3D();
  private readonly white = new Color(0xffffff);
  private readonly tmpColor = new Color();
  private readonly options: MathStageOptions;

  private readonly cubeMesh: InstancedMesh;
  private readonly rodMesh: InstancedMesh;
  private readonly cellMesh: InstancedMesh;
  private readonly glyphMesh: InstancedMesh;
  private readonly frameGroup = new Group();
  private readonly frameMaterial: MeshStandardMaterial;

  private cubes: Ent[] = [];
  private rods: Ent[] = [];
  private cells: Ent[] = [];
  private glyphs: Ent[] = [];
  private rows = 0;
  private cols = 0;

  private problem: MathProblem | null = null;
  private elapsed = 0;
  private readonly baseY = 1.45;

  constructor(scene: Scene, opts: MathStageOptions = {}) {
    this.options = opts;
    // 섬 중앙(모듈이 닿지 않는 플라자) 위로 살짝 띄운다.
    this.group.position.set(0, this.baseY, 0);
    this.group.scale.setScalar(STAGE_SCALE);

    const cubeGeo = edgedBlock(UNIT, UNIT, UNIT);
    const cubeMat = new MeshStandardMaterial({
      roughness: 0.38,
      metalness: 0.04,
      // 은은한 자체 발광 — 어두운 배경에서 블록 색이 죽지 않게 한다.
      emissive: new Color(0x201810),
      emissiveIntensity: 0.5,
      vertexColors: true,
    });
    this.cubeMesh = new InstancedMesh(cubeGeo, cubeMat, CUBE_CAPACITY);
    this.cubeMesh.count = 0;
    this.cubeMesh.frustumCulled = false;

    const rodGeo = edgedRodGeometry();
    const rodMat = new MeshStandardMaterial({
      roughness: 0.34,
      metalness: 0.04,
      emissive: new Color(0x201810),
      emissiveIntensity: 0.5,
      vertexColors: true,
    });
    this.rodMesh = new InstancedMesh(rodGeo, rodMat, ROD_CAPACITY);
    this.rodMesh.count = 0;
    this.rodMesh.frustumCulled = false;

    const cellGeo = edgedBlock(CELL_PITCH * 0.84, CELL_THICKNESS, CELL_PITCH * 0.84);
    const cellMat = new MeshStandardMaterial({
      roughness: 0.3,
      metalness: 0.1,
      emissive: new Color(0x1a2440),
      emissiveIntensity: 0.7,
      vertexColors: true,
    });
    this.cellMesh = new InstancedMesh(cellGeo, cellMat, CELL_CAPACITY);
    this.cellMesh.count = 0;
    this.cellMesh.frustumCulled = false;

    const glyphGeo = new BoxGeometry(GLYPH_BOX, GLYPH_BOX, GLYPH_BOX);
    const glyphMat = new MeshStandardMaterial({
      roughness: 0.3,
      metalness: 0.0,
      emissive: new Color(COLOR_GLYPH),
      emissiveIntensity: 1.15,
    });
    this.glyphMesh = new InstancedMesh(glyphGeo, glyphMat, GLYPH_CAPACITY);
    this.glyphMesh.count = 0;
    this.glyphMesh.frustumCulled = false;

    this.frameMaterial = new MeshStandardMaterial({
      color: 0x1a2238,
      roughness: 0.6,
      metalness: 0.1,
      emissive: new Color(0x2a3f77),
      emissiveIntensity: 0.5,
    });
    this.buildFrame();

    this.group.add(this.cellMesh, this.rodMesh, this.cubeMesh, this.glyphMesh, this.frameGroup);
    scene.add(this.group);
  }

  /** 10×10 고정 프레임 (곱셈 배열 베이스). */
  private buildFrame(): void {
    const span = CELL_PITCH * 10;
    const t = 0.05;
    const add = (w: number, h: number, x: number, y: number): void => {
      const mesh = new Mesh(new BoxGeometry(w, h, t), this.frameMaterial);
      mesh.position.set(x, y, -CELL_PITCH * 0.6);
      this.frameGroup.add(mesh);
    };
    add(span + t * 2, t, 0, t / 2); // 아랫면
    add(span + t * 2, t, 0, span + t / 2); // 윗면
    add(t, span + t * 2, -span / 2 - t / 2, span / 2); // 왼쪽
    add(t, span + t * 2, span / 2 + t / 2, span / 2); // 오른쪽
    this.frameGroup.visible = false;
  }

  // ---------- 상태 맞춤 ----------

  /** 무대가 지금 새기고 있는 식(예: "40 − 18"). 없으면 null. */
  get equationText(): string | null {
    return this.problem ? problemLabel(this.problem) : null;
  }

  setProblem(problem: MathProblem): void {
    this.problem = problem;
    this.animator.clear();
    this.cubes = [];
    this.rods = [];
    this.cells = [];
    this.glyphs = [];
    this.frameGroup.visible = problem.kind === 'mul';

    if (problem.kind === 'mul') {
      this.rows = Math.min(10, problem.a);
      this.cols = Math.min(10, problem.b);
      this.buildCells();
    } else {
      this.rows = 0;
      this.cols = 0;
      this.buildOperand(problem.a, -OPERAND_SPACING / 2, COLOR_A);
      this.buildOperand(problem.b, OPERAND_SPACING / 2, COLOR_B);
    }
    // 조작 블록 위에 이 문제의 식(예: "40 − 18")을 발광 글자로 새긴다.
    this.buildGlyphs(problemLabel(problem));

    // 등장: 아래에서 튀어오르며 커지는 무대
    this.group.scale.setScalar(0.01);
    this.animator.add({
      duration: 0.7,
      ease: easeOutBack,
      tag: STAGE_TAG,
      onUpdate: (k) => this.group.scale.setScalar(Math.max(0.01, k * STAGE_SCALE)),
    });
    this.applyAll();
  }

  private buildOperand(value: number, operandCenterX: number, color: string): void {
    const tens = Math.min(MAX_ROD_STACK, Math.floor(value / 10));
    const ones = value % 10;
    // 두 수의 바깥 경계가 중심 기준으로 대칭이 되도록 자리축을 같은 폭으로 예약한다.
    const rodCenterX = operandCenterX - OPERAND_CONTENT_CENTER_OFFSET;
    for (let i = 0; i < tens; i += 1) {
      this.rods.push(makeEnt(rodCenterX, i * ROD_PITCH, 0, color));
    }
    this.buildOnes(ones, rodCenterX + ROD_LENGTH / 2 + PLACE_GAP, color);
  }

  /** 일의 자리 큐브를 5개씩 쌓는다. 가로·세로 모두 십진 블록 공통 격자를 쓴다. */
  private buildOnes(count: number, baseX: number, color: string): void {
    for (const point of onesVoxelPositions(count, baseX)) {
      this.cubes.push(makeEnt(point.x, point.y, point.z, color));
    }
  }

  private buildCells(): void {
    for (let row = 0; row < this.rows; row += 1) {
      for (let col = 0; col < this.cols; col += 1) {
        const x = (col - (this.cols - 1) / 2) * CELL_PITCH;
        const y = CELL_PITCH * (9 - row) + CELL_PITCH * 0.5;
        this.cells.push(makeEnt(x, y, 0, CELL_DIM));
      }
    }
  }

  /** 식 문자열을 가운데 정렬한 발광 복셀 글자로 만든다. */
  private buildGlyphs(text: string): void {
    for (const pt of equationVoxelPoints(text)) {
      this.glyphs.push(makeEnt(pt.x, pt.y, pt.z, COLOR_GLYPH));
    }
  }

  // ---------- 연출 ----------

  /** 정답: 큐브 10개가 막대로 합체하고(받아올림) 무대가 통통 튄다. */
  celebrate(): void {
    const p = this.problem;
    if (!p) return;
    if (p.kind === 'mul') {
      for (const ent of this.cells) {
        ent.color.set(CELL_LIT);
        ent.flash = 1;
      }
      this.bounce();
      return;
    }
    const onesSum = (p.a % 10) + (p.b % 10);
    if (onesSum >= 10 && (p.kind === 'add' || p.a % 10 < p.b % 10)) {
      this.mergeOnesIntoRod();
    }
    this.bounce();
  }

  private mergeOnesIntoRod(): void {
    const pool = this.cubes.slice(0, 10);
    pool.forEach((ent, i) => {
      this.animator.add({
        duration: 0.22,
        delay: i * 0.03,
        tag: STAGE_TAG,
        onUpdate: (k) => {
          ent.scale = Math.max(0, 1 - k);
          ent.flash = Math.max(ent.flash, Math.sin(k * Math.PI));
        },
      });
    });
    const rodIndex = this.rods.length - 1;
    let rod = rodIndex >= 0 ? this.rods[rodIndex] : undefined;
    if (!rod) {
      rod = makeEnt(0, 0, 0, COLOR_A);
      this.rods.push(rod);
    }
    rod.y = this.rods.length * ROD_PITCH;
    rod.scale = 0.05;
    this.animator.add({
      duration: 0.55,
      delay: 0.28,
      ease: easeOutBack,
      tag: STAGE_TAG,
      onUpdate: (k) => {
        rod!.scale = Math.max(0.05, k);
        rod!.flash = Math.max(rod!.flash, Math.sin(k * Math.PI) * 0.6);
      },
    });
  }

  private bounce(): void {
    this.animator.add({
      duration: 0.55,
      ease: easeOutCubic,
      tag: STAGE_TAG,
      onUpdate: (k) => {
        this.group.position.y = this.baseY + Math.sin(k * Math.PI * 2) * 0.09 * (1 - k);
      },
      onComplete: () => {
        this.group.position.y = this.baseY;
      },
    });
  }

  /** 오답 흔들림. */
  shake(): void {
    this.animator.clearByTag(STAGE_TAG);
    this.animator.add({
      duration: 0.45,
      tag: STAGE_TAG,
      onUpdate: (k) => {
        this.group.position.x = Math.sin(k * Math.PI * 6) * 0.06 * (1 - k);
      },
      onComplete: () => {
        this.group.position.x = 0;
      },
    });
  }

  /** 2회 오답 또는 💡 버튼: 문제 유형별 시범 애니메이션. */
  playHint(): void {
    const p = this.problem;
    if (!p) return;
    this.animator.clearByTag(STAGE_TAG);
    if (p.kind === 'add') this.hintAdd(p);
    else if (p.kind === 'sub') this.hintSub(p);
    else this.hintMul(p);
  }

  private hintAdd(p: MathProblem): void {
    const aCubes = this.cubesOf(COLOR_A);
    const bCubes = this.cubesOf(COLOR_B);
    this.flashSequence(aCubes);
    this.options.onBadge?.('일의 자리 큐브를 모아요');
    if ((p.a % 10) + (p.b % 10) >= 10) {
      const all = [...aCubes, ...bCubes];
      const total = Math.min(10, all.length);
      this.animator.add({
        duration: 0.4,
        delay: 0.35,
        tag: STAGE_TAG,
        onUpdate: (k) => {
          for (let i = 0; i < total; i += 1) {
            const ent = all[i];
            if (ent) ent.scale = Math.max(0, 1 - k);
          }
        },
      });
      const rodY = this.rods.length * ROD_PITCH;
      const rod = makeEnt(0, rodY, 0, COLOR_A);
      rod.scale = 0.02;
      this.rods.push(rod);
      this.animator.add({
        duration: 0.6,
        delay: 0.75,
        ease: easeOutBack,
        tag: STAGE_TAG,
        onUpdate: (k) => {
          rod.scale = Math.max(0.02, k);
          rod.flash = Math.max(rod.flash, 0.7);
        },
        onComplete: () => this.options.onBadge?.('일의 자리 10개 → 막대 1개!'),
      });
    } else {
      this.flashSequence(this.rods);
      this.animator.add({
        duration: 0.01,
        delay: 0.65,
        tag: STAGE_TAG,
        onComplete: () => this.options.onBadge?.('십의 자리 끼리 더해요'),
      });
    }
    this.applyAll();
  }

  private hintSub(p: MathProblem): void {
    const aCubes = this.cubesOf(COLOR_A);
    const bCubes = this.cubesOf(COLOR_B);
    const a1 = p.a % 10;
    const b1 = p.b % 10;
    if (a1 < b1) {
      this.hintSubBorrow(aCubes, b1);
    } else {
      this.flashSequence(aCubes);
      this.flashSequence(bCubes);
      this.animator.add({
        duration: 0.01,
        delay: 0.7,
        tag: STAGE_TAG,
        onComplete: () => this.options.onBadge?.('일의 자리끼리 빼요'),
      });
    }
    this.applyAll();
  }

  /** 받아내림: 막대 1개를 큐브 10개로 쪼개고, 빼는 수만큼 날려 보낸다. */
  private hintSubBorrow(aCubes: Ent[], b1: number): void {
    const topRod = this.rods[this.rods.length - 1];
    const spawnX = topRod ? topRod.x : -0.2;
    if (topRod) {
      // 막대가 번쩍하며 작아진 뒤 목록에서 빠진다.
      this.animator.add({
        duration: 0.3,
        tag: STAGE_TAG,
        onUpdate: (k) => {
          topRod.flash = Math.max(topRod.flash, k);
          topRod.scale = Math.max(0, 1 - k);
        },
        onComplete: () => {
          this.rods = this.rods.filter((rod) => rod !== topRod);
        },
      });
    }
    const spawned: Ent[] = [];
    for (let i = 0; i < 10; i += 1) {
      const ent = makeEnt(spawnX, 0, 0, COLOR_A);
      ent.scale = 0;
      spawned.push(ent);
      this.cubes.push(ent);
    }
    this.animator.add({
      duration: 0.45,
      delay: 0.35,
      ease: easeOutBack,
      tag: STAGE_TAG,
      onUpdate: (k) => {
        for (let i = 0; i < spawned.length; i += 1) {
          const ent = spawned[i]!;
          const col = Math.floor(i / 5);
          const row = i % 5;
          const targetX = spawnX + col * CUBE_PITCH + 0.06;
          const targetY = row * CUBE_PITCH;
          ent.x = -targetX * (1 - k);
          ent.y = -targetY * (1 - k);
          ent.scale = Math.max(0.001, k);
          ent.flash = Math.max(ent.flash, Math.sin(k * Math.PI) * 0.5);
        }
      },
      onComplete: () => this.options.onBadge?.('막대 1개 → 큐브 10개!'),
    });
    this.animator.add({
      duration: 0.55,
      delay: 1.0,
      tag: STAGE_TAG,
      onUpdate: (k) => this.flyAway(aCubes.length, b1, k),
      onComplete: () => this.options.onBadge?.(`${b1}개가 날아갔어요!`),
    });
  }

  /** 마지막 count개의 기존 큐브를 오른쪽으로 날려 보낸다. */
  private flyAway(fromTotal: number, count: number, k: number): void {
    for (let i = 0; i < count; i += 1) {
      const ent = this.cubes[fromTotal - 1 - i];
      if (!ent) continue;
      ent.x += 0.12 * k;
      ent.y += 0.25 * (1 - k);
      ent.scale = Math.max(0.001, 1 - k);
    }
  }

  private hintMul(p: MathProblem): void {
    const rows = Math.min(10, p.a);
    const cols = Math.min(10, p.b);
    for (let row = 0; row < this.rows; row += 1) {
      this.animator.add({
        duration: 0.2,
        delay: row * 0.45,
        tag: STAGE_TAG,
        onUpdate: (k) => {
          for (let col = 0; col < this.cols; col += 1) {
            const ent = this.cells[row * this.cols + col];
            if (!ent) continue;
            ent.color.set(CELL_LIT);
            ent.flash = Math.max(ent.flash, Math.sin(k * Math.PI));
          }
        },
        onComplete: () => this.options.onBadge?.(`${(row + 1) * cols}`),
      });
    }
    this.animator.add({
      duration: 0.01,
      delay: rows * 0.45 + 0.25,
      tag: STAGE_TAG,
      onComplete: () => this.options.onBadge?.(`${rows} × ${cols} = ${rows * cols}`),
    });
    this.applyAll();
  }

  // ---------- 애니메이션 도우미 ----------

  private cubesOf(hex: string): Ent[] {
    return this.cubes.filter((ent) => `#${ent.color.getHexString()}` === hex);
  }

  /** 순서대로 번쩍인다. */
  private flashSequence(ents: Ent[]): void {
    ents.forEach((ent, i) => {
      this.animator.add({
        duration: 0.3,
        delay: i * 0.05,
        tag: STAGE_TAG,
        onUpdate: (k) => {
          ent.flash = Math.max(ent.flash, Math.sin(k * Math.PI));
        },
      });
    });
  }

  // ---------- 렌더 ----------

  clear(): void {
    this.animator.clear();
    this.cubes = [];
    this.rods = [];
    this.cells = [];
    this.glyphs = [];
    this.problem = null;
    this.frameGroup.visible = false;
    this.applyAll();
  }

  update(dt: number): void {
    this.elapsed += dt;
    this.animator.update(dt);
    for (const ent of this.cubes) ent.flash = Math.max(0, ent.flash - dt * 2.2);
    for (const ent of this.rods) ent.flash = Math.max(0, ent.flash - dt * 2.2);
    for (const ent of this.cells) ent.flash = Math.max(0, ent.flash - dt * 2.2);
    for (const ent of this.glyphs) ent.flash = Math.max(0, ent.flash - dt * 2.2);
    // 살짝 떠다니는 느낌
    this.group.position.y = this.baseY + Math.sin(this.elapsed * 1.1) * 0.035;
    this.applyAll();
  }

  private applyAll(): void {
    this.writeInstances(this.cubeMesh, this.cubes);
    this.writeInstances(this.rodMesh, this.rods);
    this.writeInstances(this.cellMesh, this.cells);
    this.writeInstances(this.glyphMesh, this.glyphs);
  }

  private writeInstances(mesh: InstancedMesh, ents: Ent[]): void {
    mesh.count = ents.length;
    for (let i = 0; i < ents.length; i += 1) {
      const ent = ents[i]!;
      this.dummy.position.set(ent.x, ent.y, ent.z);
      // 플래시 배율을 1.3 → 1.12로 낮춘다. 1.3은 블록 간격(1.42배)을 넘어
      // 이웃 블록과 겹쳐 "덩어리째 붙은" 인상을 만들었다.
      this.dummy.scale.setScalar(Math.max(0.0005, ent.scale * (1 + ent.flash * 0.12)));
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.updateMatrix();
      mesh.setMatrixAt(i, this.dummy.matrix);
      this.tmpColor.copy(ent.color);
      if (ent.flash > 0) this.tmpColor.lerp(this.white, ent.flash * 0.85);
      mesh.setColorAt(i, this.tmpColor);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  dispose(): void {
    this.animator.clear();
    this.group.removeFromParent();
    this.cubeMesh.geometry.dispose();
    (this.cubeMesh.material as MeshStandardMaterial).dispose();
    this.rodMesh.geometry.dispose();
    (this.rodMesh.material as MeshStandardMaterial).dispose();
    this.cellMesh.geometry.dispose();
    (this.cellMesh.material as MeshStandardMaterial).dispose();
    this.glyphMesh.geometry.dispose();
    (this.glyphMesh.material as MeshStandardMaterial).dispose();
    this.frameMaterial.dispose();
    for (const child of this.frameGroup.children) {
      const mesh = child as Mesh;
      mesh.geometry.dispose();
    }
  }
}
