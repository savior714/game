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

/** 10단계 기지 조립 모듈. 인덱스+1이 단계 번호다. */
export const BASE_MODULES: BaseModule[] = [
  {
    id: 'landing-pad',
    name: '착륙 패드 & 신호등',
    voxels() {
      const cells: VoxelCell[] = [];
      for (let x = -2; x <= 2; x += 1) {
        for (let z = -9; z <= -5; z += 1) {
          const isCorner = Math.abs(x) === 2 && (z === -9 || z === -5);
          if (isCorner) single(cells, x, 1, z, YELLOW, true);
          else single(cells, x, 1, z, PAD);
        }
      }
      // 중앙 착지 유도등
      single(cells, 0, 2, -7, '#57f287', true);
      return cells;
    },
  },
  {
    id: 'energy-core',
    name: '에너지 코어 발전기',
    voxels() {
      const cells: VoxelCell[] = [];
      box(cells, 5, 6, 1, 1, -6, -5, '#4b5365');
      box(cells, 5, 6, 2, 2, -6, -5, ORANGE, true);
      single(cells, 5, 3, -6, '#ffc46b', true);
      single(cells, 6, 3, -5, '#ffc46b', true);
      return cells;
    },
  },
  {
    id: 'antenna-tower',
    name: '통신 안테나 타워',
    voxels() {
      const cells: VoxelCell[] = [];
      single(cells, -6, 1, -5, '#8b95ab');
      for (let y = 2; y <= 6; y += 1) single(cells, -6, y, -5, '#aab4c8');
      single(cells, -7, 4, -5, '#aab4c8');
      single(cells, -5, 4, -5, '#aab4c8');
      single(cells, -6, 7, -5, '#ff5a5a', true);
      return cells;
    },
  },
  {
    id: 'rover',
    name: '탐사 미니 로버',
    voxels() {
      const cells: VoxelCell[] = [];
      for (const x of [5, 7]) {
        for (const z of [0, 2]) single(cells, x, 1, z, DARK);
      }
      box(cells, 5, 7, 2, 2, 0, 2, WHITE);
      single(cells, 6, 3, 1, '#26374d');
      single(cells, 6, 4, 1, '#ffd84d', true);
      return cells;
    },
  },
  {
    id: 'dome-hab',
    name: '관제 돔 기지',
    voxels() {
      const cells: VoxelCell[] = [];
      for (let x = -7; x <= -5; x += 1) {
        for (let z = 0; z <= 2; z += 1) single(cells, x, 1, z, MINT);
      }
      single(cells, -6, 2, 0, MINT);
      single(cells, -5, 2, 1, MINT);
      single(cells, -7, 2, 1, MINT);
      single(cells, -6, 2, 2, MINT);
      single(cells, -6, 2, 1, MINT);
      single(cells, -6, 3, 1, '#ffd9a0', true);
      return cells;
    },
  },
  {
    id: 'fuel-tanks',
    name: '연료 저장 탱크',
    voxels() {
      const cells: VoxelCell[] = [];
      // 왼쪽 탱크 (흰색 + 주황 밴드)
      box(cells, 3, 4, 1, 1, 5, 6, '#dfe6ee');
      box(cells, 3, 4, 2, 2, 5, 6, ORANGE);
      // 오른쪽 탱크 (흰색 + 민트 밴드)
      box(cells, 7, 8, 1, 1, 5, 6, '#dfe6ee');
      box(cells, 7, 8, 2, 2, 5, 6, '#37c6a5');
      // 연결 파이프
      single(cells, 5, 1, 5, '#4b5365');
      single(cells, 6, 1, 5, '#4b5365');
      return cells;
    },
  },
  {
    id: 'astronaut',
    name: '미니 우주인 & 깃발',
    voxels() {
      const cells: VoxelCell[] = [];
      single(cells, -4, 1, 6, '#c8d0dd');
      single(cells, -4, 2, 6, WHITE);
      single(cells, -4, 3, 6, WHITE);
      single(cells, -4, 3, 7, '#1c2739'); // 바이저
      single(cells, -4, 2, 5, '#8b95ab'); // 백팩
      // 깃발
      single(cells, -6, 1, 6, '#8b95ab');
      single(cells, -6, 2, 6, '#8b95ab');
      single(cells, -6, 3, 6, '#8b95ab');
      single(cells, -5, 3, 6, RED);
      return cells;
    },
  },
  {
    id: 'solar-wings',
    name: '태양광 패널 윙',
    voxels() {
      const cells: VoxelCell[] = [];
      single(cells, 0, 1, 8, DARK);
      single(cells, 0, 2, 8, DARK);
      single(cells, 0, 3, 8, '#4b5365');
      for (const x of [-3, -2, -1, 1, 2, 3]) {
        for (const z of [7, 9]) {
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
      box(cells, -1, 1, 2, 2, -8, -6, DARK);
      box(cells, -1, 1, 3, 3, -8, -6, WHITE);
      box(cells, -1, 1, 4, 4, -8, -6, RED);
      box(cells, -1, 1, 5, 5, -8, -6, WHITE);
      // 부스터
      for (const x of [-2, 2]) {
        for (let y = 2; y <= 4; y += 1) single(cells, x, y, -7, WHITE);
        single(cells, x, 5, -7, RED);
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
      single(cells, 0, 6, -7, RED);
      single(cells, -1, 6, -7, RED);
      single(cells, 1, 6, -7, RED);
      single(cells, 0, 6, -8, RED);
      single(cells, 0, 6, -6, RED);
      single(cells, 0, 7, -7, RED);
      single(cells, 0, 8, -7, '#ffd84d', true);
      return cells;
    },
  },
];

/** 로켓(발사 애니메이션 대상)을 이루는 모듈 인덱스. */
export const ROCKET_MODULE_INDICES: readonly number[] = [8, 9];
