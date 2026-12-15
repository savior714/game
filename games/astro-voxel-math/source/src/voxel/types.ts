/** 월드 1복셀 크기 (world unit). */
export const VOXEL = 0.25;
/** 인스턴스 큐브 실제 크기 (미세한 홈을 위해 0.95 배율). */
export const VOXEL_SCALE = 0.95;

export interface VoxelCell {
  /** 복셀 그리드 좌표 (정수, VM 단위). */
  x: number;
  y: number;
  z: number;
  /** 기본 색 (hex). */
  color: string;
  /** 발광 여부 (별도 인스턴스드 메시로 렌더). */
  glow?: boolean;
}
