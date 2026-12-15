import { describe, expect, it } from 'vitest';
import { boxesOverlap, estimateLabelWidth, type LabelAnchor, layoutLabels } from './labelLayout';

const NAME = (n: number): string => `부품${n}`;

function anchors(points: Array<[number, number]>): LabelAnchor[] {
  return points.map(([x, y], i) => ({ step: i, name: NAME(i), x, y }));
}

describe('라벨 폭 추정', () => {
  it('한글이 영문보다 넓게 잡힌다', () => {
    expect(estimateLabelWidth('통신 안테나 타워')).toBeGreaterThan(estimateLabelWidth('ABC'));
  });
});

describe('라벨 배치', () => {
  it('겹치는 라벨을 밀어내 최소 간격을 확보한다', () => {
    // 390px 폰에서 실제로 겹쳤던 배치를 축소 재현: 같은 x, 가까운 y.
    const list = anchors([
      [100, 300],
      [100, 310],
      [100, 320],
    ]);
    const boxes = layoutLabels(list, { width: 390, height: 520 });
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        expect(boxesOverlap(boxes[i]!, boxes[j]!, 1)).toBe(false);
      }
    }
  });

  it('수평으로 떨어진 라벨은 밀지 않는다 (원래 위치 유지)', () => {
    const list = anchors([
      [60, 300],
      [320, 300],
    ]);
    const boxes = layoutLabels(list, { width: 390, height: 520 });
    expect(boxes[0]!.y).toBeCloseTo(300, 0);
    expect(boxes[1]!.y).toBeCloseTo(300, 0);
  });

  it('step 순서를 보존한다 (등장 순서와 위치가 어긋나지 않게)', () => {
    const list: LabelAnchor[] = [
      { step: 7, name: '태양광 패널 윙', x: 200, y: 260 },
      { step: 0, name: '착륙 패드 & 신호등', x: 200, y: 300 },
      { step: 3, name: '탐사 미니 로버', x: 260, y: 280 },
    ];
    const boxes = layoutLabels(list, { width: 390, height: 520 });
    expect(boxes.map((b) => b.step)).toEqual([0, 3, 7]);
  });

  it('빈 입력은 빈 결과', () => {
    expect(layoutLabels([], { width: 390, height: 520 })).toEqual([]);
  });

  it('좁은 화면에서 10개를 겹치지 않게 배치한다 (회귀)', () => {
    // 완성 라벨 10개를 폰 폭에 몰아넣은 최악 조건.
    const list: LabelAnchor[] = Array.from({ length: 10 }, (_, i) => ({
      step: i,
      name: '미니 우주인 & 깃발',
      x: 120 + (i % 3) * 70,
      y: 250 + i * 4,
    }));
    const boxes = layoutLabels(list, { width: 390, height: 520 });
    expect(boxes).toHaveLength(10);
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        expect(boxesOverlap(boxes[i]!, boxes[j]!, 1)).toBe(false);
      }
    }
  });
});
