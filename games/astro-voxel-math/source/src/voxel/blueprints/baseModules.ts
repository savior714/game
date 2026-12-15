import type { VoxelCell } from '../types';

export interface BaseModule {
  id: string;
  /** 조립 단계 이름 (UI 표시용). */
  name: string;
  /** 배치 기준점(표면 위 기준). y=0이 섬 표면. */
  voxels(): VoxelCell[];
}

const box = (
  cells: VoxelCell[],
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  z0: number,
  z1: number,
  color: string,
  glow = false,
): void => {
  for (let x = x0; x <= x1; x += 1) {
    for (let y = y0; y <= y1; y += 1) {
      for (let z = z0; z <= z1; z += 1) {
        cells.push({ x, y, z, color, glow: glow || undefined });
      }
    }
  }
};

const single = (
  cells: VoxelCell[],
  x: number,
  y: number,
  z: number,
  color: string,
  glow = false,
): void => {
  cells.push({ x, y, z, color, glow: glow || undefined });
};

const WHITE = '#eef1f7';
const DARK = '#2f3644';
const PAD = '#39415a';
const YELLOW = '#ffd84d';
const RED = '#e5484d';
const ORANGE = '#ff8c3c';
const MINT = '#8fe3c8';
const PANEL = '#2f6fe0';

/**
 * 10단계 기지 조립 모듈. 인덱스+1이 단계 번호다.
 *
 * 배치는 화면 프레임에 맞춰 **안쪽으로 압축**한 좌표다(|x| ≤ 5, |z| ≤ 7).
 * 예전 배치는 x ±8 / z ±9까지 퍼져 있어 세로 화면에서 로버·돔·연료탱크·
 * 우주인이 프레임 밖으로 잘렸다. 모듈끼리 겹치지 않게 정수 격자 위에서
 * 손으로 재배치했고, 로켓만 착륙 패드 위에 서는 것을 허용한다.
 */
export const BASE_MODULES: BaseModule[] = [
  {
    id: 'landing-pad',
    name: '착륙 패드 & 신호등',
    voxels() {
      const cells: VoxelCell[] = [];
      for (let x = -2; x <= 2; x += 1) {
        for (let z = -6; z <= -2; z += 1) {
          const isCorner = Math.abs(x) === 2 && (z === -6 || z === -2);
          if (isCorner) single(cells, x, 1, z, YELLOW, true);
          else single(cells, x, 1, z, PAD);
        }
      }
      // 중앙 착지 유도등
      single(cells, 0, 2, -4, '#57f287', true);
      return cells;
    },
  },
  {
    id: 'energy-core',
    name: '에너지 코어 발전기',
    voxels() {
      const cells: VoxelCell[] = [];
      box(cells, 4, 5, 1, 1, -3, -2, '#4b5365');
      box(cells, 4, 5, 2, 2, -3, -2, ORANGE, true);
      single(cells, 4, 3, -3, '#ffc46b', true);
      single(cells, 5, 3, -2, '#ffc46b', true);
      return cells;
    },
  },
  {
    id: 'antenna-tower',
    name: '통신 안테나 타워',
    voxels() {
      const cells: VoxelCell[] = [];
      single(cells, -5, 1, -2, '#8b95ab');
      for (let y = 2; y <= 6; y += 1) single(cells, -5, y, -2, '#aab4c8');
      single(cells, -6, 4, -2, '#aab4c8');
      single(cells, -4, 4, -2, '#aab4c8');
      single(cells, -5, 7, -2, '#ff5a5a', true);
      return cells;
    },
  },
  {
    id: 'rover',
    name: '탐사 미니 로버',
    voxels() {
      const cells: VoxelCell[] = [];
      for (const x of [4, 5]) {
        for (const z of [1, 2]) single(cells, x, 1, z, DARK);
      }
      box(cells, 4, 5, 2, 2, 1, 2, WHITE);
      single(cells, 5, 3, 1, '#26374d');
      single(cells, 5, 4, 1, '#ffd84d', true);
      return cells;
    },
  },
  {
    id: 'dome-hab',
    name: '관제 돔 기지',
    voxels() {
      const cells: VoxelCell[] = [];
      for (let x = -5; x <= -4; x += 1) {
        for (let z = 1; z <= 2; z += 1) single(cells, x, 1, z, MINT);
      }
      single(cells, -5, 2, 1, MINT);
      single(cells, -4, 2, 1, MINT);
      single(cells, -5, 2, 2, MINT);
      single(cells, -4, 2, 2, MINT);
      single(cells, -4, 3, 1, '#ffd9a0', true);
      return cells;
    },
  },
  {
    id: 'fuel-tanks',
    name: '연료 저장 탱크',
    voxels() {
      const cells: VoxelCell[] = [];
      // 왼쪽 탱크 (흰색 + 주황 밴드)
      box(cells, 2, 3, 1, 1, 4, 5, '#dfe6ee');
      box(cells, 2, 3, 2, 2, 4, 5, ORANGE);
      // 오른쪽 탱크 (흰색 + 민트 밴드)
      box(cells, 4, 5, 1, 1, 4, 5, '#dfe6ee');
      box(cells, 4, 5, 2, 2, 4, 5, '#37c6a5');
      // 앞쪽 연결 파이프
      single(cells, 3, 1, 3, '#4b5365');
      single(cells, 4, 1, 3, '#4b5365');
      return cells;
    },
  },
  {
    id: 'astronaut',
    name: '미니 우주인 & 깃발',
    voxels() {
      const cells: VoxelCell[] = [];
      single(cells, -3, 1, 4, '#c8d0dd');
      single(cells, -3, 2, 4, WHITE);
      single(cells, -3, 3, 4, WHITE);
      single(cells, -3, 3, 5, '#1c2739'); // 바이저
      single(cells, -4, 2, 4, '#8b95ab'); // 백팩
      // 깃발
      single(cells, -4, 1, 5, '#8b95ab');
      single(cells, -4, 2, 5, '#8b95ab');
      single(cells, -4, 3, 5, '#8b95ab');
      single(cells, -3, 3, 6, RED);
      return cells;
    },
  },
  {
    id: 'solar-wings',
    name: '태양광 패널 윙',
    voxels() {
      const cells: VoxelCell[] = [];
      single(cells, 0, 1, 6, DARK);
      single(cells, 0, 2, 6, DARK);
      single(cells, 0, 3, 6, '#4b5365');
      for (const x of [-2, -1, 1, 2]) {
        for (const z of [6, 7]) {
          single(cells, x, 3, z, PANEL, true);
        }
      }
      return cells;
    },
  },
  {
    id: 'rocket-body',
    name: '로켓 본체 & 부스터',
    voxels() {
      const cells: VoxelCell[] = [];
      box(cells, -1, 1, 2, 2, -5, -3, DARK);
      box(cells, -1, 1, 3, 3, -5, -3, WHITE);
      box(cells, -1, 1, 4, 4, -5, -3, RED);
      box(cells, -1, 1, 5, 5, -5, -3, WHITE);
      // 부스터
      for (const x of [-2, 2]) {
        for (let y = 2; y <= 4; y += 1) single(cells, x, y, -4, WHITE);
        single(cells, x, 5, -4, RED);
      }
      return cells;
    },
  },
  {
    id: 'nose-cone',
    name: '로켓 노즈콘 & 점화',
    voxels() {
      const cells: VoxelCell[] = [];
      // 원뿔: 십자가형 → 꼭대기 → 빛나는 팁
      single(cells, 0, 6, -4, RED);
      single(cells, -1, 6, -4, RED);
      single(cells, 1, 6, -4, RED);
      single(cells, 0, 6, -5, RED);
      single(cells, 0, 6, -3, RED);
      single(cells, 0, 7, -4, RED);
      single(cells, 0, 8, -4, '#ffd84d', true);
      return cells;
    },
  },
];

/** 로켓(발사 애니메이션 대상)을 이루는 모듈 인덱스. */
export const ROCKET_MODULE_INDICES: readonly number[] = [8, 9];

export interface VoxelBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

/** 모듈 복셀들의 정수 그리드 바운딩 박스. 예고(스캐폴딩)와 검증에 쓴다. */
export function moduleBounds(cells: readonly VoxelCell[]): VoxelBounds {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const cell of cells) {
    minX = Math.min(minX, cell.x);
    maxX = Math.max(maxX, cell.x);
    minY = Math.min(minY, cell.y);
    maxY = Math.max(maxY, cell.y);
    minZ = Math.min(minZ, cell.z);
    maxZ = Math.max(maxZ, cell.z);
  }
  return { minX, maxX, minY, maxY, minZ, maxZ };
}

/** 스캐폴딩 골조를 찍는 간격(복셀). 성길수록 형태가 덜 드러난다. */
const STRIDE = 2;

/**
 * 바운딩 박스의 12개 모서리 위에 놓을 복셀 좌표.
 * 세부 형태를 숨기고 "이 크기로 이 자리에 지어진다"만 예고한다.
 *
 * 2칸 간격으로 성기게 찍어 점선 골조처럼 보이게 한다. 1칸 간격이면
 * 모듈에 따라 골조가 실제 복셀보다 촘촘해져 형태가 그대로 드러난다.
 */
export function boundsEdgeCells(bounds: VoxelBounds): Array<{ x: number; y: number; z: number }> {
  const xs = [bounds.minX, bounds.maxX];
  const ys = [bounds.minY, bounds.maxY];
  const zs = [bounds.minZ, bounds.maxZ];
  const seen = new Set<string>();
  const out: Array<{ x: number; y: number; z: number }> = [];
  const push = (x: number, y: number, z: number): void => {
    const key = `${x},${y},${z}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ x, y, z });
  };
  /** 축을 따라 from~to를 2칸 간격으로 훑되 양 끝은 반드시 포함한다. */
  const walk = (from: number, to: number, emit: (value: number) => void): void => {
    if (from > to) return;
    for (let value = from; value <= to; value += STRIDE) emit(value);
    emit(to); // 마지막 끝점은 간격과 무관하게 찍는다.
  };

  for (const y of ys) {
    for (const z of zs) {
      walk(bounds.minX, bounds.maxX, (x) => push(x, y, z));
    }
  }
  for (const x of xs) {
    for (const z of zs) {
      walk(bounds.minY, bounds.maxY, (y) => push(x, y, z));
    }
  }
  for (const x of xs) {
    for (const y of ys) {
      walk(bounds.minZ, bounds.maxZ, (z) => push(x, y, z));
    }
  }
  return out;
}
