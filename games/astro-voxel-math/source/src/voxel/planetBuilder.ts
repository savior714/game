import type { PlanetTheme } from '../state/planets';
import { hash3, jitterLightness } from './palette';
import type { VoxelCell } from './types';

export const ISLAND_RADIUS = 13;
export const ISLAND_DEPTH = 5;
const PLAZA_RADIUS = 4.5;

/** 기지 모듈이 놓이는 자리 — 항상 평평하게(0) 만든다. */
const FLATTEN_ZONES: ReadonlyArray<readonly [number, number, number]> = [
  // baseModules.ts의 압축 배치(|x| ≤ 5, |z| ≤ 7)와 반드시 동기화한다.
  // 어긋나면 모듈이 울퉁불퉁한 지형 위에 떠 보인다.
  [0, 0, PLAZA_RADIUS],
  [-1, -4, 4.6], // 착륙 패드 + 로켓 (x -2~2, z -6~-2)
  [4.5, -2.5, 2.8], // 발전기 (x 4~5, z -3~-2)
  [-5, -2, 2.0], // 안테나 (x -6~-4, z -2)
  [4.5, 1.5, 2.1], // 로버 (x 4~5, z 1~2)
  [-4.5, 1.5, 2.3], // 돔 (x -5~-4, z 1~2)
  [3.5, 4, 3.6], // 연료탱크 (x 2~5, z 3~5)
  [-3.5, 5, 2.0], // 우주인 (x -4~-3, z 4~6)
  [0, 6.5, 3.4], // 태양광 패널 (x -2~2, z 6~7)
];

function inFlattenZone(x: number, z: number): boolean {
  for (const [cx, cz, radius] of FLATTEN_ZONES) {
    if (Math.hypot(x - cx, z - cz) <= radius) return true;
  }
  return false;
}

export interface IslandBuild {
  /** 섬 본체 + 지형 특징(크레이터·결정·나무·폭포 등). */
  voxels: VoxelCell[];
  /** 토성 테마일 때만: 고리에 배치할 복셀 (고리 로컬 좌표, y≈0 평면). */
  ringVoxels: VoxelCell[] | null;
  /** 떠 있는 잔해 섬(씬에서 천천히 흔들리게 배치). */
  debris: VoxelCell[][];
}

interface Crater {
  cx: number;
  cz: number;
  radius: number;
  depth: number;
}

function dist2(x: number, z: number): number {
  return Math.hypot(x, z);
}

function makeCraters(seed: number): Crater[] {
  const craters: Crater[] = [];
  for (let i = 0; i < 6; i += 1) {
    const angle = hash3(i, 11, 3, seed) * Math.PI * 2;
    const dist = 6 + hash3(i, 17, 5, seed) * 5.5;
    craters.push({
      cx: Math.round(Math.cos(angle) * dist),
      cz: Math.round(Math.sin(angle) * dist),
      radius: 1.6 + hash3(i, 23, 7, seed) * 1.6,
      depth: hash3(i, 29, 11, seed) > 0.45 ? 2 : 1,
    });
  }
  return craters;
}

/** 지형별 표면 높이(윗면 y). 플라자는 항상 0으로 평탄화. */
function surfaceHeight(theme: PlanetTheme, x: number, z: number, craters: Crater[]): number {
  const d = dist2(x, z);
  if (inFlattenZone(x, z)) return 0;
  switch (theme.terrain) {
    case 'crater': {
      let inside = false;
      let floor = 0;
      let rim = 0;
      for (const crater of craters) {
        const cd = Math.hypot(x - crater.cx, z - crater.cz);
        if (cd < crater.radius) {
          inside = true;
          floor = Math.min(floor, -crater.depth);
        } else if (cd < crater.radius + 1.2) {
          rim = Math.max(rim, 1);
        }
      }
      return inside ? floor : rim;
    }
    case 'terrace': {
      const n = hash3(Math.floor(x / 2), 0, Math.floor(z / 2), 911);
      const terrace = Math.floor((d + n * 2.4) / 3.1);
      let h = -Math.min(3, terrace);
      // 방사형 협곡 절개
      const angle = Math.atan2(z, x);
      const canyon = Math.abs(Math.atan2(Math.sin(angle - 0.7), Math.cos(angle - 0.7)));
      if (canyon < 0.24 && d > 5) h -= 1;
      return Math.max(-4, h);
    }
    case 'frost':
      return hash3(x, 77, z, 313) > 0.8 ? 1 : 0;
    case 'jungle':
      return hash3(x, 55, z, 271) > 0.62 ? 1 : 0;
    case 'saturn':
      return 0;
  }
}

function columnDepth(dist: number): number {
  const t = Math.max(0, 1 - (dist / (ISLAND_RADIUS + 1.5)) ** 1.6);
  return Math.max(1, Math.round(Math.sqrt(t) * ISLAND_DEPTH) + 1);
}

export function buildIsland(theme: PlanetTheme, seed = 1): IslandBuild {
  const rngState = { s: (seed * 2654435761) >>> 0 || 1 };
  const next = () => {
    rngState.s ^= rngState.s << 13;
    rngState.s ^= rngState.s >>> 17;
    rngState.s ^= rngState.s << 5;
    rngState.s = rngState.s >>> 0;
    return rngState.s / 4294967296;
  };

  const craters = theme.terrain === 'crater' ? makeCraters(seed * 97 + 13) : [];
  const voxels: VoxelCell[] = [];
  const R = ISLAND_RADIUS;

  for (let x = -R - 1; x <= R + 1; x += 1) {
    for (let z = -R - 1; z <= R + 1; z += 1) {
      const d = dist2(x, z);
      if (d > R) continue;
      // 가장자리 찢김
      if (d > R * 0.86 && hash3(x, 991, z, seed) < 0.18) continue;

      const top = surfaceHeight(theme, x, z, craters);
      const depth = columnDepth(d);
      const bottom = -depth;

      for (let y = top; y >= bottom; y -= 1) {
        let color: string;
        let glow = false;
        if (y >= top - 1) {
          color = jitterLightness(theme.surface, () => hash3(x, y, z, seed), 0.07);
        } else if (y <= bottom + 1) {
          if (hash3(x, y, z, seed ^ 0x9e37) < 0.16) {
            color = theme.core;
            glow = true;
          } else {
            color = jitterLightness(theme.rockDark, () => hash3(x, y, z, seed ^ 0x51f), 0.08);
          }
        } else {
          color = jitterLightness(theme.rock, () => hash3(x, y, z, seed), 0.07);
        }
        voxels.push({ x, y, z, color, glow });
      }
    }
  }

  // 테마별 특징물
  if (theme.terrain === 'frost') {
    for (let i = 0; i < 7; i += 1) {
      const angle = next() * Math.PI * 2;
      const dist = 5.5 + next() * 6;
      const bx = Math.round(Math.cos(angle) * dist);
      const bz = Math.round(Math.sin(angle) * dist);
      if (inFlattenZone(bx, bz)) continue;
      const top = surfaceHeight(theme, bx, bz, craters);
      const height = 2 + Math.floor(next() * 3);
      for (let level = 0; level < height; level += 1) {
        const shrink = level >= height - 1;
        voxels.push({
          x: bx,
          y: top + 1 + level,
          z: bz,
          color: shrink ? '#eafcff' : '#9fdcf0',
          glow: true,
        });
      }
    }
  } else if (theme.terrain === 'jungle') {
    for (let i = 0; i < 6; i += 1) {
      const angle = next() * Math.PI * 2;
      const dist = 5.5 + next() * 6;
      const bx = Math.round(Math.cos(angle) * dist);
      const bz = Math.round(Math.sin(angle) * dist);
      if (inFlattenZone(bx, bz)) continue;
      const top = surfaceHeight(theme, bx, bz, craters);
      // 줄기
      voxels.push({ x: bx, y: top + 1, z: bz, color: '#5a4028' });
      voxels.push({ x: bx, y: top + 2, z: bz, color: '#6b4c30' });
      // 수관(십자 + 꼭대기)
      const canopyY = top + 3;
      const leaf = '#2f8f4a';
      voxels.push({ x: bx, y: canopyY, z: bz, color: leaf });
      voxels.push({ x: bx + 1, y: canopyY, z: bz, color: leaf });
      voxels.push({ x: bx - 1, y: canopyY, z: bz, color: leaf });
      voxels.push({ x: bx, y: canopyY, z: bz + 1, color: leaf });
      voxels.push({ x: bx, y: canopyY, z: bz - 1, color: leaf });
      voxels.push({ x: bx, y: canopyY + 1, z: bz, color: '#3fa858' });
    }
    // 꽃
    for (let i = 0; i < 9; i += 1) {
      const angle = next() * Math.PI * 2;
      const dist = 5 + next() * 7;
      const bx = Math.round(Math.cos(angle) * dist);
      const bz = Math.round(Math.sin(angle) * dist);
      if (inFlattenZone(bx, bz)) continue;
      const top = surfaceHeight(theme, bx, bz, craters);
      voxels.push({
        x: bx,
        y: top + 1,
        z: bz,
        color: i % 2 === 0 ? '#ff7eb6' : '#ffd94a',
        glow: true,
      });
    }
    // 폭포: 한쪽 가장자리로 떨어지는 빛 기둥
    const fallAngle = 0.9;
    const fx = Math.round(Math.cos(fallAngle) * (R - 0.5));
    const fz = Math.round(Math.sin(fallAngle) * (R - 0.5));
    for (let i = 0; i < 6; i += 1) {
      voxels.push({ x: fx, y: 0 - i, z: fz, color: '#7ad4ff', glow: true });
    }
  } else if (theme.terrain === 'saturn') {
    // 곳곳에 반짝이는 금빛 모래 알갱이
    for (let i = 0; i < 26; i += 1) {
      const angle = next() * Math.PI * 2;
      const dist = 5 + next() * 7;
      const bx = Math.round(Math.cos(angle) * dist);
      const bz = Math.round(Math.sin(angle) * dist);
      if (inFlattenZone(bx, bz)) continue;
      const top = surfaceHeight(theme, bx, bz, craters);
      voxels.push({ x: bx, y: top + 1, z: bz, color: '#ffe98a', glow: true });
    }
  }

  // 토성 고리 (두 줄, 금빛)
  let ringVoxels: VoxelCell[] | null = null;
  if (theme.terrain === 'saturn') {
    ringVoxels = [];
    const rings: Array<{ radius: number; count: number }> = [
      { radius: 21, count: 72 },
      { radius: 26, count: 96 },
    ];
    for (const ring of rings) {
      for (let i = 0; i < ring.count; i += 1) {
        const angle = (i / ring.count) * Math.PI * 2;
        const jitterR = (hash3(i, ring.radius, 5, seed) - 0.5) * 0.9;
        const r = ring.radius + jitterR;
        ringVoxels.push({
          x: Math.cos(angle) * r,
          y: (hash3(i, 7, ring.radius, seed) - 0.5) * 0.5,
          z: Math.sin(angle) * r,
          color: i % 5 === 0 ? '#fff3c4' : '#d8b25e',
        });
      }
    }
  }

  // 떠다니는 작은 잔해 섬들
  const debris: VoxelCell[][] = [];
  for (let i = 0; i < 4; i += 1) {
    const cluster: VoxelCell[] = [];
    const cx = (next() - 0.5) * 2;
    const cy = (next() - 0.5) * 2;
    const cz = (next() - 0.5) * 2;
    cluster.push({ x: Math.round(cx), y: Math.round(cy), z: Math.round(cz), color: theme.rock });
    cluster.push({
      x: Math.round(cx) + 1,
      y: Math.round(cy),
      z: Math.round(cz),
      color: theme.rockDark,
    });
    cluster.push({
      x: Math.round(cx),
      y: Math.round(cy) + 1,
      z: Math.round(cz),
      color: theme.surface,
    });
    if (i % 2 === 0) {
      cluster.push({
        x: Math.round(cx),
        y: Math.round(cy) - 1,
        z: Math.round(cz),
        color: theme.rockDark,
      });
    }
    debris.push(cluster);
  }

  return { voxels, ringVoxels, debris };
}
