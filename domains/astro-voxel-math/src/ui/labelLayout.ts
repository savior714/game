/**
 * 완성 라벨 배치 — 3D 투영 좌표를 화면에서 서로 겹치지 않게 재배치한다.
 *
 * 순수 함수(DOM·three 의존 없음)라서 AppUI와 검증 스크립트가 같은 규칙을 쓴다.
 * 좁은 화면(390px)에서 10개 라벨을 그대로 띄우면 실제로 4쌍이 겹쳤기 때문에,
 * 겹치는 라벨을 아래로 밀어내는 결정적(deterministic) 해결을 쓴다.
 */

export interface LabelAnchor {
  step: number;
  name: string;
  /** 캔버스 픽셀 좌표(투영 결과). */
  x: number;
  y: number;
}

export interface LabelBox {
  step: number;
  name: string;
  /** 라벨 중심 x. */
  x: number;
  /** 라벨 바닥 y (transform: translate(-50%, -100%) 기준). */
  y: number;
  w: number;
  h: number;
}

/** 한글은 글자당 ~1em, 영문·기호는 좁게 잡는다. 좌우 패딩 9px*2 + 여유. */
export function estimateLabelWidth(name: string, fontSize = 11): number {
  let units = 0;
  for (const ch of name) units += /[\u3131-\uD79D]/.test(ch) ? 1.0 : 0.58;
  return units * fontSize + 20;
}

export interface LayoutOptions {
  width: number;
  height: number;
  fontSize?: number;
  /** 라벨 사이 최소 수직 간격(px). */
  gap?: number;
}

/**
 * 겹치는 라벨을 아래로 밀어 최소 간격을 확보한다.
 * 입력 순서(step)를 유지하므로 라벨의 등장 순서와 위치가 어긋나지 않는다.
 */
export function layoutLabels(anchors: readonly LabelAnchor[], opts: LayoutOptions): LabelBox[] {
  const fontSize = opts.fontSize ?? 11;
  const gap = opts.gap ?? 3;
  const boxes: LabelBox[] = anchors.map((anchor) => {
    const w = estimateLabelWidth(anchor.name, fontSize);
    const h = Math.round(fontSize * 2.2);
    return { step: anchor.step, name: anchor.name, x: anchor.x, y: anchor.y, w, h };
  });

  // 위쪽에 있는 라벨부터 자리를 잡는다.
  const order = [...boxes].sort((a, b) => a.y - b.y || a.step - b.step);
  const placed: LabelBox[] = [];
  for (const box of order) {
    let candidate = box.y;
    let moved = true;
    let guard = 0;
    while (moved && guard < boxes.length + 2) {
      moved = false;
      guard += 1;
      for (const other of placed) {
        // 두 박스의 수직 구간 [y-h, y]가 gap 이내로 붙어 있고 수평으로도 겹치면 밀어낸다.
        const aTop = candidate - box.h;
        const bTop = other.y - other.h;
        const overlapY = aTop < other.y + gap && bTop < candidate + gap;
        const overlapX =
          box.x - box.w / 2 < other.x + other.w / 2 && other.x - other.w / 2 < box.x + box.w / 2;
        if (overlapY && overlapX) {
          candidate = other.y + box.h + gap;
          moved = true;
        }
      }
    }
    placed.push({ ...box, y: candidate });
  }

  // 화면 아래로 밀려나간 라벨은 위로 되돌린다(잘리면 의미가 없다).
  for (const box of placed) {
    if (box.y > opts.height - 2) {
      box.y = Math.max(box.h + 2, box.y - (box.y - (opts.height - 2)));
    }
  }

  // step 순서로 돌려준다.
  return placed.sort((a, b) => a.step - b.step);
}

/** 두 라벨이 실제로 겹치는지 — 검증용. */
export function boxesOverlap(a: LabelBox, b: LabelBox, gap = 0): boolean {
  const aTop = a.y - a.h;
  const bTop = b.y - b.h;
  return (
    a.x - a.w / 2 < b.x + b.w / 2 - gap &&
    b.x - b.w / 2 < a.x + a.w / 2 - gap &&
    aTop < b.y - gap &&
    bTop < a.y - gap
  );
}
