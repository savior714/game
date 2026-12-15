import { type BufferGeometry, Matrix4, PerspectiveCamera, Scene, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { MathProblem } from '../math/types';
import {
  equationVoxelPoints,
  MathStage,
  onesVoxelPositions,
  problemLabel,
  STAGE_METRICS,
} from './mathVisuals';

function problem(kind: MathProblem['kind'], a: number, b: number): MathProblem {
  const answer = kind === 'add' ? a + b : kind === 'sub' ? a - b : a * b;
  return { slot: 1, kind, a, b, answer };
}

describe('십진 블록 정렬', () => {
  it('낱개 가로·세로 피치와 10개 막대 스택이 같은 격자를 공유한다', () => {
    expect(STAGE_METRICS.pitchH).toBe(STAGE_METRICS.pitchV);
    expect(STAGE_METRICS.rodPitch).toBe(STAGE_METRICS.pitchV);
    expect(STAGE_METRICS.rodSegments).toBe(10);
    expect(STAGE_METRICS.rodGrooveRatio).toBeGreaterThanOrEqual(0.3);
    expect(STAGE_METRICS.cubeDepth).toBe(0);
    expect(STAGE_METRICS.stageScale).toBeGreaterThan(1);
  });

  it('1의 자리 1~9개가 반복 가능한 동일 간격 격자에 놓인다', () => {
    const positions = onesVoxelPositions(9, -1.25);
    expect(positions).toHaveLength(9);
    expect(positions.map(({ x }) => x)).toEqual([
      -1.25,
      -1.25,
      -1.25,
      -1.25,
      -1.25,
      -1.25 + STAGE_METRICS.pitchH,
      -1.25 + STAGE_METRICS.pitchH,
      -1.25 + STAGE_METRICS.pitchH,
      -1.25 + STAGE_METRICS.pitchH,
    ]);
    expect(positions.map(({ y }) => y)).toEqual([
      0,
      STAGE_METRICS.pitchV,
      2 * STAGE_METRICS.pitchV,
      3 * STAGE_METRICS.pitchV,
      4 * STAGE_METRICS.pitchV,
      0,
      STAGE_METRICS.pitchV,
      2 * STAGE_METRICS.pitchV,
      3 * STAGE_METRICS.pitchV,
    ]);
    expect(new Set(positions.map(({ z }) => z))).toEqual(new Set([0]));
  });

  it('십의 자리와 일의 자리 간격이 확보되고 두 피연산자의 자리 배치가 대칭이다', () => {
    expect(STAGE_METRICS.placeGap).toBeGreaterThan(STAGE_METRICS.pitchV);
    expect(STAGE_METRICS.operandContentOffset).toBeCloseTo(
      (STAGE_METRICS.placeGap + STAGE_METRICS.pitchV + STAGE_METRICS.unit / 2) / 2,
      10,
    );
    expect(STAGE_METRICS.operandSpacing).toBeGreaterThan(2 * STAGE_METRICS.operandHalfWidth);
  });
});

describe('problemLabel', () => {
  it('문제 종류별로 식 문자열을 만든다', () => {
    expect(problemLabel(problem('sub', 40, 18))).toBe('40 - 18');
    expect(problemLabel(problem('add', 47, 25))).toBe('47 + 25');
    expect(problemLabel(problem('mul', 9, 3))).toBe('9 x 3');
  });
});

describe('equationVoxelPoints', () => {
  it('40 − 18의 켜진 복셀 수가 각 글자 픽셀 합과 같다', () => {
    // 4:9, 0:12, (공백):0, -:3, (공백):0, 1:8, 8:13 → 45
    expect(equationVoxelPoints('40 - 18')).toHaveLength(45);
  });

  it('모든 글자 복셀은 같은 앞/뒤 레이어에 놓인다', () => {
    const zs = new Set(equationVoxelPoints('40 - 18').map((pt) => pt.z));
    expect(zs.size).toBe(1);
  });

  it('3×5 글꼴이므로 5줄이 균일한 간격으로 생긴다', () => {
    const rows = [...new Set(equationVoxelPoints('40 - 18').map((pt) => pt.y))].sort(
      (x, y) => x - y,
    );
    expect(rows).toHaveLength(5);
    const step = rows[1]! - rows[0]!;
    for (let i = 0; i < rows.length; i += 1) {
      expect(Math.abs(rows[i]! - rows[0]! - i * step)).toBeLessThan(1e-9);
    }
  });

  it('빼기 기호는 가로 막대 하나(3복셀, 같은 줄)로 그려진다', () => {
    const pts = equationVoxelPoints('-');
    expect(pts).toHaveLength(3);
    expect(new Set(pts.map((p) => p.y)).size).toBe(1);
  });

  it('글자 줄은 가운데에서 한 칸 이내에 놓인다', () => {
    const xs = [...new Set(equationVoxelPoints('40 - 18').map((pt) => pt.x))].sort((a, b) => a - b);
    const min = Math.min(...xs);
    const max = Math.max(...xs);
    const center = (min + max) / 2;
    let gap = Infinity;
    for (let i = 1; i < xs.length; i += 1) gap = Math.min(gap, xs[i]! - xs[i - 1]!);
    expect(Math.abs(center)).toBeLessThanOrEqual(gap + 1e-9);
  });
});

describe('MathStage 블록 렌더 지오메트리', () => {
  it('테두리는 중앙을 덮지 않는 면 스트립으로 만들고 색상 본체를 노출한다', () => {
    const stage = new MathStage(new Scene());
    const { cubeMesh, rodMesh } = stage as unknown as {
      cubeMesh: { geometry: BufferGeometry };
      rodMesh: { geometry: BufferGeometry };
    };
    const colors = cubeMesh.geometry.getAttribute('color');
    const hasLightCore = Array.from({ length: colors.count }, (_, i) => colors.getX(i)).some(
      (red) => red > 0.9,
    );
    const hasDarkRim = Array.from({ length: colors.count }, (_, i) => colors.getX(i)).some(
      (red) => red < 0.1,
    );
    expect(colors.count).toBeGreaterThan(500);
    expect(hasLightCore).toBe(true);
    expect(hasDarkRim).toBe(true);
    rodMesh.geometry.computeBoundingBox();
    expect(rodMesh.geometry.getAttribute('position').count).toBeGreaterThan(400);
    expect(rodMesh.geometry.boundingBox!.max.x).toBeGreaterThan((STAGE_METRICS.unit * 10) / 2);
    stage.dispose();
  });

  it('88 + 88의 최댓값 배치가 작은 세로 캔버스 경계 안에 남는다', () => {
    const stage = new MathStage(new Scene());
    stage.setProblem(problem('add', 88, 88));
    stage.group.scale.setScalar(STAGE_METRICS.stageScale);
    stage.group.updateMatrixWorld(true);

    const camera = new PerspectiveCamera(34, 390 / 218, 0.1, 300);
    camera.position.set(0, 4.1 * 1.36, 6.3 * 1.36);
    camera.lookAt(0, 0.85, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);

    // 막대 내부 홈이 가장 작은 화면에서도 흐려지지 않을 최소 픽셀 폭을 갖는지 확인.
    const segmentPitch = STAGE_METRICS.unit;
    const groove = segmentPitch * STAGE_METRICS.rodGrooveRatio;
    const firstGrooveCenter = (-segmentPitch * STAGE_METRICS.rodSegments) / 2 + segmentPitch;
    const leftEdge = new Vector3(firstGrooveCenter - groove / 2, 0, 0)
      .applyMatrix4(stage.group.matrixWorld)
      .project(camera);
    const rightEdge = new Vector3(firstGrooveCenter + groove / 2, 0, 0)
      .applyMatrix4(stage.group.matrixWorld)
      .project(camera);
    const groovePixels = Math.abs(leftEdge.x - rightEdge.x) * (390 / 2);
    expect(groovePixels).toBeGreaterThan(1.5);

    const meshes = stage as unknown as {
      cubeMesh: {
        count: number;
        geometry: BufferGeometry;
        getMatrixAt: (index: number, target: Matrix4) => void;
      };
      rodMesh: {
        count: number;
        geometry: BufferGeometry;
        getMatrixAt: (index: number, target: Matrix4) => void;
      };
      glyphMesh: {
        count: number;
        geometry: BufferGeometry;
        getMatrixAt: (index: number, target: Matrix4) => void;
      };
    };
    const projected: Vector3[] = [];
    for (const mesh of [meshes.cubeMesh, meshes.rodMesh, meshes.glyphMesh]) {
      mesh.geometry.computeBoundingBox();
      const bounds = mesh.geometry.boundingBox!;
      for (let i = 0; i < mesh.count; i += 1) {
        const instance = new Matrix4();
        mesh.getMatrixAt(i, instance);
        const world = new Matrix4().multiplyMatrices(stage.group.matrixWorld, instance);
        for (const x of [bounds.min.x, bounds.max.x]) {
          for (const y of [bounds.min.y, bounds.max.y]) {
            for (const z of [bounds.min.z, bounds.max.z]) {
              projected.push(new Vector3(x, y, z).applyMatrix4(world).project(camera));
            }
          }
        }
      }
    }
    expect(Math.min(...projected.map((point) => point.x))).toBeGreaterThan(-1);
    expect(Math.max(...projected.map((point) => point.x))).toBeLessThan(1);
    expect(Math.min(...projected.map((point) => point.y))).toBeGreaterThan(-1);
    expect(Math.max(...projected.map((point) => point.y))).toBeLessThan(0.95);
    stage.dispose();
  });
});

describe('MathStage 글자 연동', () => {
  it('문제를 담으면 그 식을 새기고, 지우면 비워진다', () => {
    const stage = new MathStage(new Scene());
    stage.setProblem(problem('sub', 40, 18));
    expect(stage.equationText).toBe('40 - 18');
    stage.setProblem(problem('mul', 7, 3));
    expect(stage.equationText).toBe('7 x 3');
    stage.clear();
    expect(stage.equationText).toBeNull();
    stage.dispose();
  });
});
