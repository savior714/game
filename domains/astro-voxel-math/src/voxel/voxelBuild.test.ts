import { describe, expect, it } from 'vitest';
import { PLANETS } from '../state/planets';
import { BASE_MODULES, ROCKET_MODULE_INDICES } from './blueprints/baseModules';
import { buildIsland, ISLAND_RADIUS } from './planetBuilder';

const HEX = /^#[0-9a-fA-F]{6}$/;

describe('buildIsland', () => {
  it('5개 행성 모두 1,500~3,500 복셀 범위의 섬을 만든다', () => {
    for (const planet of PLANETS) {
      const build = buildIsland(planet, 1000 + planet.index * 77);
      expect(build.voxels.length).toBeGreaterThanOrEqual(1500);
      expect(build.voxels.length).toBeLessThanOrEqual(3500);
    }
  });

  it('모든 복셀 좌표는 정수이고 섬 반경 안에 있다', () => {
    for (const planet of PLANETS) {
      for (const cell of buildIsland(planet, 5).voxels) {
        expect(Number.isInteger(cell.x)).toBe(true);
        expect(Number.isInteger(cell.y)).toBe(true);
        expect(Number.isInteger(cell.z)).toBe(true);
        expect(Math.hypot(cell.x, cell.z)).toBeLessThanOrEqual(ISLAND_RADIUS + 1);
        expect(cell.y).toBeGreaterThanOrEqual(-12);
        expect(cell.y).toBeLessThanOrEqual(12);
        expect(cell.color).toMatch(HEX);
      }
    }
  });

  it('같은 시드에서는 같은 섬이 만들어진다', () => {
    const a = buildIsland(PLANETS[0]!, 42);
    const b = buildIsland(PLANETS[0]!, 42);
    expect(a.voxels.length).toBe(b.voxels.length);
    expect(a.voxels).toEqual(b.voxels);
  });

  it('토성 행성만 고리를 가지고 나머지는 없다', () => {
    PLANETS.forEach((planet) => {
      const build = buildIsland(planet, 1);
      if (planet.terrain === 'saturn') {
        expect(build.ringVoxels).not.toBeNull();
        expect(build.ringVoxels!.length).toBeGreaterThan(50);
      } else {
        expect(build.ringVoxels).toBeNull();
      }
    });
  });

  it('모듈이 놓이는 자리는 항상 평평하다(y가 뒤틀리지 않는다)', () => {
    const planet = PLANETS[0]!;
    const build = buildIsland(planet, 1000);
    const plaza = build.voxels.filter((cell) => Math.hypot(cell.x, cell.z) <= 4.5 && cell.y === 0);
    expect(plaza.length).toBeGreaterThan(50);
  });

  it('잔해 섬 4개가 만들어진다', () => {
    const build = buildIsland(PLANETS[3]!, 7);
    expect(build.debris).toHaveLength(4);
    for (const cluster of build.debris) expect(cluster.length).toBeGreaterThan(0);
  });
});

describe('BASE_MODULES', () => {
  it('10단계 모듈이 모두 복셀을 가진다', () => {
    expect(BASE_MODULES).toHaveLength(10);
    BASE_MODULES.forEach((module, index) => {
      const cells = module.voxels();
      expect(cells.length, `${index + 1}단계 ${module.name}`).toBeGreaterThan(0);
      for (const cell of cells) {
        expect(Number.isInteger(cell.x)).toBe(true);
        expect(Number.isInteger(cell.y)).toBe(true);
        expect(Number.isInteger(cell.z)).toBe(true);
        expect(cell.color).toMatch(HEX);
        expect(cell.y).toBeGreaterThanOrEqual(0);
      }
    });
  });

  it('로켓은 마지막 두 모듈로 이루어진다', () => {
    expect(ROCKET_MODULE_INDICES).toEqual([8, 9]);
  });

  it('같은 모듈을 두 번 불러도 같은 복셀 목록이 나온다(결정적)', () => {
    for (const module of BASE_MODULES) {
      expect(module.voxels()).toEqual(module.voxels());
    }
  });
});
