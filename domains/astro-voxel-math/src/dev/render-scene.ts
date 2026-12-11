/**
 * 씬 렌더 하니스 — 검증용.
 *
 * 실제 VoxelScene을 만들어(previewStep/revealStep 호출) 씬 그래프를 그대로
 * 소프트웨어 래스터라이저로 굽는다. WebGL 없이 형상·배치·구도를 눈으로 본다.
 */
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { PerspectiveCamera, Vector3 } from 'three';
import type { VoxelScene } from '../scene/VoxelScene';
import { PLANETS } from '../state/planets';
import { estimateLabelWidth, type LabelBox, layoutLabels } from '../ui/labelLayout';
import { BASE_MODULES, moduleBounds } from '../voxel/blueprints/baseModules';
import { VOXEL } from '../voxel/types';
import { rasterizeScene } from './rasterize';

export interface ShotSpec {
  path: string;
  width: number;
  height: number;
  planetIndex: number;
  /** 예고할 단계. -1이면 예고 없음. */
  previewStep: number;
  /** 이 단계까지 조립 완료. */
  builtThrough: number;
  /** 조립 진행을 끝까지 돌릴 프레임 수(0이면 즉시 완료). */
  settleFrames?: number;
}

/** VoxelScene을 원하는 상태로 몰아넣는다. */
export function applyState(scene: VoxelScene, spec: ShotSpec): void {
  scene.loadPlanet(spec.planetIndex);
  // 실제 플레이 구도를 재현하려면 수학 무대도 채워야 한다(비어 있으면 상단이 허전해 보인다).
  scene.setProblem({
    slot: 1,
    kind: 'sub',
    a: 40,
    b: 18,
    answer: 22,
  });
  for (let step = 0; step < spec.builtThrough; step += 1) scene.revealStep(step);
  // 조립 애니메이션이 끝날 때까지 프레임을 돌린다.
  const frames = spec.settleFrames ?? 90;
  for (let i = 0; i < frames; i += 1) scene.update(1 / 60);
  if (spec.previewStep >= 0) scene.previewStep(spec.previewStep);
  // 골조 맥동을 한 번 갱신해 불투명도를 안정화한다.
  scene.update(1 / 60);
}

export function shoot(scene: VoxelScene, spec: ShotSpec): void {
  applyState(scene, spec);
  const planet = PLANETS[spec.planetIndex]!;
  mkdirSync(dirname(spec.path), { recursive: true });
  const camera = new PerspectiveCamera(34, spec.width / spec.height, 0.1, 300);
  camera.position.copy(scene.camera.position);
  camera.lookAt(scene.controls.target);
  camera.aspect = spec.width / spec.height;
  camera.updateProjectionMatrix();
  rasterizeScene(scene.scene, camera, {
    width: spec.width,
    height: spec.height,
    skyTop: planet.skyTop,
    skyBottom: planet.skyBottom,
    path: spec.path,
  });
}

/**
 * 완성 라벨의 화면 좌표를 실제 카메라 투영으로 계산한다.
 * AppUI와 동일한 `layoutLabels`를 통과시켜 최종 배치(겹침 해소 후)를 돌려준다.
 */
export function labelBoxes(
  scene: VoxelScene,
  width: number,
  height: number,
  fontSize = 11,
): LabelBox[] {
  const camera = new PerspectiveCamera(34, width / height, 0.1, 300);
  camera.position.copy(scene.camera.position);
  camera.lookAt(scene.controls.target);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);

  const anchors = BASE_MODULES.map((module, step) => {
    const b = moduleBounds(module.voxels());
    const world = new Vector3(
      ((b.minX + b.maxX) / 2) * VOXEL,
      (b.maxY + 1) * VOXEL,
      ((b.minZ + b.maxZ) / 2) * VOXEL,
    );
    const p = world.clone().project(camera);
    return {
      step,
      name: module.name,
      x: (p.x * 0.5 + 0.5) * width,
      y: (-p.y * 0.5 + 0.5) * height,
    };
  });
  return layoutLabels(anchors, { width, height, fontSize });
}

/** 재배치 전(원래 투영 위치) 박스 — 겹침이 실제로 존재했음을 보여주는 대조군. */
export function rawLabelBoxes(
  scene: VoxelScene,
  width: number,
  height: number,
  fontSize = 11,
): LabelBox[] {
  const camera = new PerspectiveCamera(34, width / height, 0.1, 300);
  camera.position.copy(scene.camera.position);
  camera.lookAt(scene.controls.target);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  return BASE_MODULES.map((module, step) => {
    const b = moduleBounds(module.voxels());
    const world = new Vector3(
      ((b.minX + b.maxX) / 2) * VOXEL,
      (b.maxY + 1) * VOXEL,
      ((b.minZ + b.maxZ) / 2) * VOXEL,
    );
    const p = world.clone().project(camera);
    return {
      step,
      name: module.name,
      x: (p.x * 0.5 + 0.5) * width,
      y: (-p.y * 0.5 + 0.5) * height,
      w: estimateLabelWidth(module.name, fontSize),
      h: Math.round(fontSize * 2.2),
    };
  });
}

export function overlaps(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
): boolean {
  // 라벨은 translate(-50%,-100%)로 앵커된다 → 좌상단이 (x-w/2, y-h).
  const ax = a.x - a.w / 2;
  const ay = a.y - a.h;
  const bx = b.x - b.w / 2;
  const by = b.y - b.h;
  return ax < bx + b.w && bx < ax + a.w && ay < by + b.h && by < ay + a.h;
}
