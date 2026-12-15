import { describe, expect, it } from 'vitest';
import { PLANETS } from '../state/planets';
import { ASSEMBLY_DURATION, assemblyTimeline, DROP_DURATION } from './assembly';
import {
  BASE_MODULES,
  boundsEdgeCells,
  moduleBounds,
  ROCKET_MODULE_INDICES,
} from './blueprints/baseModules';
import { buildIsland } from './planetBuilder';
import type { VoxelCell } from './types';

const HEX = /^#[0-9a-fA-F]{6}$/;

describe('기지 모듈 배치', () => {
  it('10단계 모듈이 모두 있고 이름이 비어 있지 않다', () => {
    expect(BASE_MODULES).toHaveLength(10);
    for (const module of BASE_MODULES) {
      expect(module.name.length).toBeGreaterThan(0);
      expect(module.voxels().length).toBeGreaterThan(0);
    }
  });

  it('모든 복셀 좌표는 정수이고 색은 hex다', () => {
    for (const module of BASE_MODULES) {
      for (const cell of module.voxels()) {
        expect(Number.isInteger(cell.x)).toBe(true);
        expect(Number.isInteger(cell.y)).toBe(true);
        expect(Number.isInteger(cell.z)).toBe(true);
        expect(cell.color).toMatch(HEX);
        expect(cell.y).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('세로 화면에서도 잘리지 않도록 기지가 좁은 영역에 모여 있다', () => {
    // 예전 배치는 |x| 8 / |z| 9까지 퍼져 세로 화면에서 일부 모듈이 프레임 밖으로 나갔다.
    for (const module of BASE_MODULES) {
      const bounds = moduleBounds(module.voxels());
      expect(Math.abs(bounds.minX)).toBeLessThanOrEqual(6);
      expect(Math.abs(bounds.maxX)).toBeLessThanOrEqual(6);
      expect(Math.abs(bounds.minZ)).toBeLessThanOrEqual(7);
      expect(Math.abs(bounds.maxZ)).toBeLessThanOrEqual(7);
    }
  });

  it('모듈끼리 자리를 침범하지 않는다 (수직으로 쌓이는 로켓 부품과 착륙 패드는 예외)', () => {
    const bounds = BASE_MODULES.map((module) => moduleBounds(module.voxels()));
    const overlaps3d = (a: (typeof bounds)[number], b: (typeof bounds)[number]): boolean =>
      a.minX <= b.maxX &&
      b.minX <= a.maxX &&
      a.minY <= b.maxY &&
      b.minY <= a.maxY &&
      a.minZ <= b.maxZ &&
      b.minZ <= a.maxZ;
    for (let i = 0; i < bounds.length; i += 1) {
      for (let j = i + 1; j < bounds.length; j += 1) {
        const a = bounds[i]!;
        const b = bounds[j]!;
        // 로켓 본체·노즈콘은 xz를 공유하며 y로 쌓인다 — 정상.
        // 착륙 패드는 로켓이 서는 받침대다 — 정상.
        const stackedRocket =
          ROCKET_MODULE_INDICES.includes(i) && ROCKET_MODULE_INDICES.includes(j);
        const rocketOnPad =
          (ROCKET_MODULE_INDICES.includes(i) && j === 0) ||
          (ROCKET_MODULE_INDICES.includes(j) && i === 0);
        if (stackedRocket || rocketOnPad) continue;
        expect(overlaps3d(a, b), `${BASE_MODULES[i]!.name} ↔ ${BASE_MODULES[j]!.name}`).toBe(false);
      }
    }
  });
});

describe('스캐폴딩 예고', () => {
  it('바운딩 박스 모서리 좌표는 박스 안에 있고 중복이 없다', () => {
    for (const module of BASE_MODULES) {
      const bounds = moduleBounds(module.voxels());
      const edges = boundsEdgeCells(bounds);
      expect(edges.length).toBeGreaterThan(0);
      const keys = new Set(edges.map((p) => `${p.x},${p.y},${p.z}`));
      expect(keys.size).toBe(edges.length);
      for (const point of edges) {
        expect(point.x).toBeGreaterThanOrEqual(bounds.minX);
        expect(point.x).toBeLessThanOrEqual(bounds.maxX);
        expect(point.y).toBeGreaterThanOrEqual(bounds.minY);
        expect(point.y).toBeLessThanOrEqual(bounds.maxY);
        expect(point.z).toBeGreaterThanOrEqual(bounds.minZ);
        expect(point.z).toBeLessThanOrEqual(bounds.maxZ);
      }
    }
  });

  it('스캐폴딩은 실제 복셀 수보다 적다 (세부 형태는 숨긴다)', () => {
    // 모서리 골조가 실제 모듈보다 촘촘하면 결국 형태가 다 보인다.
    for (const module of BASE_MODULES) {
      const cells = module.voxels();
      const edges = boundsEdgeCells(moduleBounds(cells));
      if (cells.length >= 20) expect(edges.length).toBeLessThan(cells.length);
    }
  });
});

describe('조립 타임라인', () => {
  const cells = (spec: Array<[number, number, number]>): VoxelCell[] =>
    spec.map(([x, y, z]) => ({ x, y, z, color: '#ffffff' }));

  it('빈 입력은 빈 타임라인이다', () => {
    expect(assemblyTimeline([])).toEqual({ delays: [], total: 0, waves: 0 });
  });

  it('입력 순서와 지연 순서가 1:1로 대응한다', () => {
    const list = cells([
      [0, 5, 0],
      [0, 0, 0],
      [0, 2, 0],
    ]);
    const timeline = assemblyTimeline(list);
    expect(timeline.delays).toHaveLength(list.length);
    // 가장 낮은 층(y=0)이 가장 먼저 떨어진다.
    expect(timeline.delays[1]).toBeLessThan(timeline.delays[2]!);
    expect(timeline.delays[2]).toBeLessThan(timeline.delays[0]!);
  });

  it('모든 지연은 0 이상이고 전체 길이는 고정 템포 예산을 넘지 않는다', () => {
    for (const module of BASE_MODULES) {
      const timeline = assemblyTimeline(module.voxels());
      for (const delay of timeline.delays) {
        expect(delay).toBeGreaterThanOrEqual(0);
        expect(delay).toBeLessThan(ASSEMBLY_DURATION);
      }
      expect(timeline.total).toBeLessThanOrEqual(ASSEMBLY_DURATION + DROP_DURATION);
    }
  });

  it('복셀 수가 달라도 연출 길이가 비슷하다 (반복 피로 방지)', () => {
    const small = assemblyTimeline(BASE_MODULES[2]!.voxels()); // 9복셀
    const large = assemblyTimeline(BASE_MODULES[8]!.voxels()); // 44복셀
    expect(Math.abs(small.total - large.total)).toBeLessThanOrEqual(0.35);
  });

  it('아래층은 위층보다 늦지 않게 떨어진다', () => {
    const module = BASE_MODULES[8]!; // 로켓 본체: y 2~5
    const list = module.voxels();
    const timeline = assemblyTimeline(list);
    const byLayer = new Map<number, number[]>();
    list.forEach((cell, index) => {
      const bucket = byLayer.get(cell.y) ?? [];
      bucket.push(timeline.delays[index]!);
      byLayer.set(cell.y, bucket);
    });
    const layers = [...byLayer.keys()].sort((a, b) => a - b);
    for (let i = 1; i < layers.length; i += 1) {
      const lowerMin = Math.min(...byLayer.get(layers[i - 1]!)!);
      const upperMin = Math.min(...byLayer.get(layers[i]!)!);
      expect(lowerMin).toBeLessThanOrEqual(upperMin);
    }
  });
});

describe('지형 평탄화 동기화', () => {
  it('모든 행성·여러 시드에서 모듈 발자국이 평평한 y=0 위에 놓인다', () => {
    // baseModules 좌표를 압축할 때 FLATTEN_ZONES를 같이 옮기지 않으면
    // 모듈이 크레이터·나무·언덕 위에 떠 보인다. 그 회귀를 막는다.
    const seeds = [1, 7, 42, 999];
    for (let step = 1; step <= 12; step += 1) seeds.push(step * 37);
    const failures: string[] = [];
    for (const planet of PLANETS) {
      seeds.push(1000 + planet.index * 77);
      for (const seed of seeds) {
        const build = buildIsland(planet, seed);
        const surface = new Map<string, number>();
        for (const cell of build.voxels) {
          const key = `${cell.x},${cell.z}`;
          const prev = surface.get(key);
          if (prev === undefined || cell.y > prev) surface.set(key, cell.y);
        }
        for (const module of BASE_MODULES) {
          for (const cell of module.voxels()) {
            const top = surface.get(`${cell.x},${cell.z}`);
            if (top !== 0) {
              failures.push(`${planet.id}/${seed}/${module.id}@${cell.x},${cell.z}=${String(top)}`);
            }
          }
        }
      }
    }
    expect(failures.slice(0, 5)).toEqual([]);
  });
});
