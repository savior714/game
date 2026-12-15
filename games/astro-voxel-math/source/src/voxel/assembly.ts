/**
 * 기지 조립 타임라인 — 모듈 복셀이 "아래에서 위로" 골조를 채우는 순서를 계산한다.
 *
 * DOM·Three.js 의존 없음(순수 계산). VoxelScene이 이 지연값으로 낙하 시작 시각을
 * 정하고, 테스트가 순서 불변식을 고정한다.
 *
 * 설계 의도(Q3 확정안):
 * - 복셀 수가 9~51개로 편차가 커도 **총 연출 길이는 항상 같다**(고정 템포).
 *   문제를 10번 푸는 동안 연출이 길어지면 아이가 지친다.
 * - 층(y)은 아래→위로 파동이 차오르고, 같은 층 안에서는 기둥(x·z)별로 살짝
 *   시차를 준다. 그래야 "한 덩어리 등장"이 아니라 "쌓인다"로 읽힌다.
 */
import type { VoxelCell } from './types';

/** 전체 조립 연출 길이(초). 마지막 복셀이 자리를 잡을 때까지의 시간. */
export const ASSEMBLY_DURATION = 0.9;
/** 복셀 하나가 떨어져 자리를 잡는 데 걸리는 시간(초). */
export const DROP_DURATION = 0.34;
/** 낙하 *시작* 지연에 쓸 수 있는 예산 — 전체 길이에서 마지막 낙하 시간을 뺀 값. */
const DELAY_BUDGET = ASSEMBLY_DURATION - DROP_DURATION;
/** 파동이 차지하는 비중, 나머지는 같은 층 안 기둥 시차. */
const WAVE_SHARE = 0.6;
/** 한 파동을 이루는 최대 층 수. 층이 많으면 파동으로 묶어 템포를 지킨다. */
const MAX_WAVES = 4;

export interface AssemblyTimeline {
  /** cells와 같은 순서의 낙하 시작 지연(초). 0 이상 ASSEMBLY_DURATION 미만. */
  delays: number[];
  /** 마지막 복셀이 자리를 잡을 때까지의 시간(초). */
  total: number;
  /** 사용된 파동 수(디버깅·테스트용). */
  waves: number;
}

/** 기둥(x·z) 순서를 안정적으로 정하기 위한 정수 키. */
function columnKey(x: number, z: number): number {
  return Math.imul(x + 512, 73856093) ^ Math.imul(z + 512, 19349663);
}

/**
 * 복셀 목록 → 낙하 지연 타임라인.
 * 입력 순서를 그대로 보존하므로 `delays[i]`는 `cells[i]`에 대응한다.
 */
export function assemblyTimeline(cells: readonly VoxelCell[]): AssemblyTimeline {
  if (cells.length === 0) return { delays: [], total: 0, waves: 0 };

  let minY = Infinity;
  let maxY = -Infinity;
  for (const cell of cells) {
    if (cell.y < minY) minY = cell.y;
    if (cell.y > maxY) maxY = cell.y;
  }
  const layers = maxY - minY + 1;
  const waves = Math.max(1, Math.min(MAX_WAVES, layers));

  // 층 → 파동(0은 바닥). 층이 적으면 파동 1개로 전부 같은 단계에서 시작한다.
  const waveOf = (y: number): number => {
    if (waves === 1) return 0;
    const t = (y - minY) / Math.max(1, maxY - minY);
    return Math.min(waves - 1, Math.floor(t * waves));
  };

  // 같은 파동 안에서의 기둥 순서(0~1). 정렬 대신 해시 순위를 써서
  // 입력 순서가 바뀌어도 결과가 흔들리지 않는다.
  const keys = Array.from(new Set(cells.map((cell) => columnKey(cell.x, cell.z)))).sort(
    (a, b) => a - b,
  );
  const rank = new Map<number, number>();
  keys.forEach((key, index) => {
    rank.set(key, keys.length <= 1 ? 0 : index / (keys.length - 1));
  });

  const waveStep = waves <= 1 ? 0 : (DELAY_BUDGET * WAVE_SHARE) / (waves - 1);
  const columnSpan = DELAY_BUDGET * (1 - WAVE_SHARE);

  const delays = cells.map((cell) => {
    const wave = waveOf(cell.y);
    const column = rank.get(columnKey(cell.x, cell.z)) ?? 0;
    return wave * waveStep + column * columnSpan;
  });

  const total = delays.reduce((max, delay) => Math.max(max, delay), 0) + DROP_DURATION;
  return { delays, total, waves };
}
