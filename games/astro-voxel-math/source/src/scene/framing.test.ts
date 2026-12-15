/**
 * 프레이밍 계약 — 기지·수학 무대·예고 골조가 화면 안에 들어오는지 고정한다.
 *
 * 이 테스트가 잡은 실제 결함:
 * - 카메라 ×1.18에서 로켓 노즈콘 예고 골조 상단이 ndc.y 1.16으로 화면 위로 잘림
 * - 수학 무대 식 글자 상단이 ndc.y 0.99로 프레임에 붙어 테두리가 잘림
 */

import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { BASE_MODULES, moduleBounds } from '../voxel/blueprints/baseModules';
import { VOXEL } from '../voxel/types';
import { CAMERA_DISTANCE_FOR_TEST, CAMERA_FOV_FOR_TEST, CAMERA_TARGET_FOR_TEST } from './framing';

/** 검증 대상 화면 비율 — 아이폰/중형 태블릿/데스크톱. */
const VIEWPORTS: ReadonlyArray<readonly [number, number, string]> = [
  [390, 520, 'phone'],
  [820, 620, 'tablet'],
  [1280, 640, 'desktop'],
];

function camera(width: number, height: number): PerspectiveCamera {
  const cam = new PerspectiveCamera(CAMERA_FOV_FOR_TEST, width / height, 0.1, 300);
  cam.position.set(0, 4.1 * CAMERA_DISTANCE_FOR_TEST, 6.3 * CAMERA_DISTANCE_FOR_TEST);
  cam.lookAt(CAMERA_TARGET_FOR_TEST);
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld(true);
  return cam;
}

/** ndc 좌표 (x, y). y>1이면 화면 위로 잘림. */
function ndc(cam: PerspectiveCamera, x: number, y: number, z: number): { x: number; y: number } {
  const p = new Vector3(x, y, z).project(cam);
  return { x: p.x, y: p.y };
}

describe('프레이밍', () => {
  it.each(VIEWPORTS)('%s 화면에서 기지 전체가 안전 영역에 들어온다', (w, h, label) => {
    const cam = camera(w, h);
    for (const module of BASE_MODULES) {
      const b = moduleBounds(module.voxels());
      for (const x of [b.minX, b.maxX]) {
        for (const y of [b.minY, b.maxY]) {
          for (const z of [b.minZ, b.maxZ]) {
            const p = ndc(cam, x * VOXEL, y * VOXEL, z * VOXEL);
            expect(Math.abs(p.x), `${label} ${module.name} x`).toBeLessThan(0.95);
            expect(Math.abs(p.y), `${label} ${module.name} y`).toBeLessThan(0.95);
          }
        }
      }
    }
  });

  it.each(VIEWPORTS)(
    '%s 화면에서 예고 골조(가장 높은 로켓 노즈콘)가 잘리지 않는다',
    (w, h, label) => {
      const cam = camera(w, h);
      // VoxelScene.previewStep은 bounds.maxY + 1 지점까지 골조를 찍는다.
      const nose = BASE_MODULES[9]!;
      const bounds = moduleBounds(nose.voxels());
      const top = ndc(
        cam,
        ((bounds.minX + bounds.maxX) / 2) * VOXEL,
        (bounds.maxY + 1) * VOXEL,
        ((bounds.minZ + bounds.maxZ) / 2) * VOXEL,
      );
      expect(top.y, `${label} 로켓 골조 상단 ndc.y`).toBeLessThan(1);
    },
  );

  it.each(VIEWPORTS)('%s 화면에서 수학 무대 식 글자가 잘리지 않는다', (w, h, label) => {
    const cam = camera(w, h);
    // MathStage: group.y = 1.45, 글자 상단 ≈ GLYPH_BASE_Y + 4*GLYPH_PITCH.
    const stageTop = ndc(cam, 0, 1.45 + 1.16 + 4 * 0.09, 0);
    expect(stageTop.y, `${label} 식 글자 상단`).toBeLessThan(0.95);
  });

  it('세로 화면에서 기지가 답답하지 않게 충분한 여백을 남긴다', () => {
    const cam = camera(390, 520);
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const module of BASE_MODULES) {
      const b = moduleBounds(module.voxels());
      for (const x of [b.minX, b.maxX]) {
        for (const y of [b.minY, b.maxY]) {
          for (const z of [b.minZ, b.maxZ]) {
            const p = ndc(cam, x * VOXEL, y * VOXEL, z * VOXEL);
            minX = Math.min(minX, p.x);
            maxX = Math.max(maxX, p.x);
            minY = Math.min(minY, p.y);
            maxY = Math.max(maxY, p.y);
          }
        }
      }
    }
    const widthPct = ((maxX - minX) / 2) * 100;
    // 세로 화면에서 기지가 프레임 폭을 90% 넘게 먹으면 숨 쉴 공간이 없다.
    expect(widthPct, '기지 점유 폭(%)').toBeLessThan(90);
    // 위아래 여백이 각각 5% 이상이어야 '잘린 느낌'이 나지 않는다.
    expect(((1 - maxY) / 2) * 100, '상단 여백(%)').toBeGreaterThan(5);
    expect(((minY + 1) / 2) * 100, '하단 여백(%)').toBeGreaterThan(5);
  });
});
