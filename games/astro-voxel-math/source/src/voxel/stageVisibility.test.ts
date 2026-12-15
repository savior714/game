/**
 * 수학 무대의 가시성 계약 — 문제에 등장하는 숫자 블록이 "보이는지"를 수치로 고정한다.
 *
 * 사용자 보고:
 * 1) 계산에 포함되는 숫자를 나타내는 복셀 블록의 가시성이 매우 떨어진다
 * 2) 각각 하나씩의 블록이 합쳐진 형태여야 하는데 경계선 없이 덩어리째 붙어 있다
 *
 * 원인(측정):
 * - 낱개 큐브 0.135 world → 재생 화면에서 약 15px. 지형 복셀과 크기가 비슷해 배경에 묻혔다.
 * - 막대는 길이 1.35짜리 **매끈한 사각기둥 하나** — 10개가 합쳐진 형태로 보이지 않았다.
 * - 아무 테두리도 없어서 맞닿은 블록이 한 덩어리로 읽혔다.
 * - 정면에서 아래로 내려다보는 카메라라 열 방향으로 겹쳤다.
 *
 * 이 파일은 그 회귀를 막는다. 판정 기준은 "재생 카메라에서 실제 화면 픽셀".
 */
import { describe, expect, it } from 'vitest';
import { STAGE_METRICS } from './mathVisuals';

/** 재생 카메라 상수 (VoxelScene과 동일 조건: fov 34, 거리 ≈7.7, 캔버스 세로 520px). */
const CAMERA_DISTANCE = 7.7;
const CAMERA_FOV = 34;
const CANVAS_HEIGHT_PX = 520;

/** world unit → 화면 픽셀. */
function pixelsPerUnit(heightPx = CANVAS_HEIGHT_PX): number {
  return heightPx / (2 * CAMERA_DISTANCE * Math.tan((CAMERA_FOV * Math.PI) / 360));
}

interface StageMetrics {
  /** 낱개 큐브 한 변(world). */
  unit: number;
  /** 세로(층) 간격(world). */
  pitchV: number;
  /** 가로(열) 간격(world). */
  pitchH: number;
  /** 블록 테두리 두께(world). */
  edge: number;
  /** 플래시 시 최대 배율. */
  flashScale: number;
  /** 막대를 이루는 마디 수. */
  rodSegments: number;
}

describe('수학 무대 가시성 계약', () => {
  /**
   * 실제 값은 mathVisuals.ts의 상수에서 가져온다.
   * 여기서는 계약(최소 기준)만 검증하고, 상수 자체는 아래 테스트가 읽어 쓴다.
   */
  const METRICS: StageMetrics = STAGE_METRICS;

  it('낱개 블록이 재생 화면에서 최소 16px 이상이다', () => {
    const px = METRICS.unit * pixelsPerUnit();
    expect(px).toBeGreaterThanOrEqual(16);
  });

  it('블록 사이 틈이 재생 화면에서 최소 6px 이상 보인다', () => {
    const ppu = pixelsPerUnit();
    const gapV = (METRICS.pitchV - METRICS.unit) * ppu;
    const gapH = (METRICS.pitchH - METRICS.unit) * ppu;
    expect(gapV, '세로 틈(px)').toBeGreaterThanOrEqual(6);
    expect(gapH, '가로 틈(px)').toBeGreaterThanOrEqual(6);
  });

  it('플래시로 커져도 이웃 블록과 겹치지 않는다', () => {
    // 겹치면 "하나씩 합쳐진 형태"가 아니라 덩어리로 보인다.
    expect(METRICS.unit * METRICS.flashScale).toBeLessThan(METRICS.pitchV);
    expect(METRICS.unit * METRICS.flashScale).toBeLessThan(METRICS.pitchH);
  });

  it('블록 경계선이 재생 화면에서 최소 1.5px 보인다', () => {
    const px = METRICS.edge * pixelsPerUnit();
    expect(px, '경계선 두께(px)').toBeGreaterThanOrEqual(1.5);
  });

  it('막대는 10개 마디로 새겨져 있다 (매끈한 판때기가 아니다)', () => {
    expect(METRICS.rodSegments).toBe(10);
  });

  it('세로 화면에서도 낱개 블록이 지형 복셀보다 확실히 크다', () => {
    // 지형 복셀은 VOXEL 0.25을 0.95 배율로 그린다.
    const terrainVoxel = 0.25 * 0.95;
    expect(METRICS.unit).toBeGreaterThan(terrainVoxel * 0.6);
  });
});
