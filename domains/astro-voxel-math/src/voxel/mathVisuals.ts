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
  Color,
  Group,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  type Scene,
} from 'three';
import type { MathProblem } from '../math/types';
import { Animator, easeOutBack, easeOutCubic } from '../scene/Animator';

const STAGE_TAG = 'mathstage';

/** 낱개 큐브 한 변 (world unit). */
const UNIT = 0.135;
/** 막대 1개 = 큐브 10개 길이. */
const ROD_LENGTH = UNIT * 10;
const ROD_THICKNESS = UNIT * 0.78;
/** 막대를 수직으로 쌓는 간격. */
const ROD_PITCH = 0.178;
/** 큐브를 쌓는 간격. */
const CUBE_PITCH = UNIT * 1.28;
/** 곱셈 격자 한 칸 간격. */
const CELL_PITCH = 0.155;
const CELL_THICKNESS = 0.042;

const COLOR_A = '#ffb14d';
const COLOR_B = '#6ee0ff';
const CELL_DIM = '#3d4c74';
const CELL_LIT = '#ffd84d';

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

export interface MathStageOptions {
  onBadge?: (text: string | null) => void;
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
    this.group.scale.setScalar(0.95);

    const cubeGeo = new BoxGeometry(UNIT, UNIT, UNIT);
    const cubeMat = new MeshStandardMaterial({ roughness: 0.42, metalness: 0.05 });
    this.cubeMesh = new InstancedMesh(cubeGeo, cubeMat, CUBE_CAPACITY);
    this.cubeMesh.count = 0;
    this.cubeMesh.frustumCulled = false;

    const rodGeo = new BoxGeometry(ROD_LENGTH, ROD_THICKNESS, ROD_THICKNESS);
    const rodMat = new MeshStandardMaterial({ roughness: 0.38, metalness: 0.05 });
    this.rodMesh = new InstancedMesh(rodGeo, rodMat, ROD_CAPACITY);
    this.rodMesh.count = 0;
    this.rodMesh.frustumCulled = false;

    const cellGeo = new BoxGeometry(CELL_PITCH * 0.82, CELL_THICKNESS, CELL_PITCH * 0.82);
    const cellMat = new MeshStandardMaterial({
      roughness: 0.3,
      metalness: 0.1,
      emissive: new Color(0x111827),
      emissiveIntensity: 0.6,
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
      this.buildOperand(problem.a, -1.15, COLOR_A);
      this.buildOperand(problem.b, 1.15, COLOR_B);
    }
    // 조작 블록 위에 이 문제의 식(예: "40 − 18")을 발광 글자로 새긴다.
    this.buildGlyphs(problemLabel(problem));

    // 등장: 아래에서 튀어오르며 커지는 무대
    this.group.scale.setScalar(0.01);
    this.animator.add({
      duration: 0.7,
      ease: easeOutBack,
      tag: STAGE_TAG,
      onUpdate: (k) => this.group.scale.setScalar(Math.max(0.01, k * 0.8)),
    });
    this.applyAll();
  }

  private buildOperand(value: number, cx: number, color: string): void {
    const tens = Math.min(MAX_ROD_STACK, Math.floor(value / 10));
    const ones = value % 10;
    for (let i = 0; i < tens; i += 1) {
      this.rods.push(makeEnt(cx, i * ROD_PITCH, 0, color));
    }
    this.buildOnes(ones, cx + ROD_LENGTH / 2 + 0.2, color, 0);
  }

  /** 일의 자리 큐브 세로 묶음 — 5개씩 다음 칸으로 넘긴다. */
  private buildOnes(count: number, baseX: number, color: string, startIndex: number): void {
    for (let i = 0; i < count; i += 1) {
      const idx = startIndex + i;
      const col = Math.floor(idx / 5);
      const row = idx % 5;
      this.cubes.push(makeEnt(baseX + col * CUBE_PITCH, row * CUBE_PITCH, 0, color));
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
      this.dummy.scale.setScalar(Math.max(0.0005, ent.scale * (1 + ent.flash * 0.3)));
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
