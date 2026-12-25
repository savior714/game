/*
 * Origami fold engine — 순수 2D 기하 모듈 (DOM 없이 동작).
 *
 * 종이 한 장을 "레이어 스택"으로 둔다: 아래→위 순서의 볼록 폴리곤 목록이고,
 * 각 레이어는 앞면(front)·뒷면(back) 중 어느 면이 하늘을 보고 있는지 기억한다.
 * 접기 한 번은 종이 위 직선(주름선)으로 스택을 갈라, 이동 쪽만
 * 반사해 뒤집어 얹는다 — 그래서 매 단계의 그림이 물리적으로 성립한다.
 *
 *   • clip/reflect 은 모두 볼록성을 보존하므로 레이어는 항상 볼록 폴리곤.
 *   • 이동 묶음은 뒤집히며 순서도 뒤집힌다(겹의 위아래가 바뀐다) — 실제 접기 그대로.
 *   • 접기 진행도 progress(0→1)는 접는 선에 대한 수직 배율 1 → -1 로 바뀐다.
 *     progress 0.5 = 종이가 세워진 상태, 1 = 완전히 접힌 상태.
 *
 * 브라우저와 Node 계약 시험 양쪽에서 같은 코드를 쓴다.
 */
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.OrigamiFold = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  const EPS = 1e-9;

  /* ── 점·벡터 · 폴리곤 ─────────────────────────────────────────── */

  const dot = (a, b) => a[0] * b[0] + a[1] * b[1];

  /** 무너진 점(인접 중복·넓이 0)을 덜어 낸 폴리곤. */
  function polygon(points) {
    const out = [];
    (points || []).forEach((pt) => {
      if (!Array.isArray(pt) || pt.length < 2) return;
      const next = [Number(pt[0]), Number(pt[1])];
      if (!Number.isFinite(next[0]) || !Number.isFinite(next[1])) return;
      const prev = out[out.length - 1];
      if (prev && Math.hypot(prev[0] - next[0], prev[1] - next[1]) < 1e-6) return;
      out.push(next);
    });
    if (out.length > 1
      && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) < 1e-6) {
      out.pop();
    }
    return out.length >= 3 ? out : [];
  }

  function signedArea(poly) {
    let sum = 0;
    for (let i = 0; i < poly.length; i += 1) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      sum += a[0] * b[1] - b[0] * a[1];
    }
    return sum / 2;
  }

  function area(poly) {
    return Math.abs(signedArea(poly || []));
  }

  /** 시계 방향 고정 — 그림자·stroke 순서가 항상 같은 방향으로 그려진다. */
  function clockwise(poly) {
    const clean = polygon(poly);
    if (clean.length < 3) return clean;
    return signedArea(clean) > 0 ? clean.slice().reverse() : clean;
  }

  function centroid(poly) {
    const clean = polygon(poly);
    if (clean.length === 0) return [0, 0];
    let sx = 0;
    let sy = 0;
    let sa = 0;
    for (let i = 0; i < clean.length; i += 1) {
      const a = clean[i];
      const b = clean[(i + 1) % clean.length];
      const cross = a[0] * b[1] - b[0] * a[1];
      sa += cross;
      sx += (a[0] + b[0]) * cross;
      sy += (a[1] + b[1]) * cross;
    }
    if (Math.abs(sa) < 1e-9) {
      return clean.reduce((acc, pt) => [acc[0] + pt[0] / clean.length, acc[1] + pt[1] / clean.length], [0, 0]);
    }
    return [sx / (3 * sa), sy / (3 * sa)];
  }

  /** 폴리곤들을 감싸는 상자. */
  function bounds(polys) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let seen = 0;
    (polys || []).forEach((item) => {
      const poly = Array.isArray(item) ? item : item?.poly;
      (poly || []).forEach((pt) => {
        seen += 1;
        minX = Math.min(minX, pt[0]);
        minY = Math.min(minY, pt[1]);
        maxX = Math.max(maxX, pt[0]);
        maxY = Math.max(maxY, pt[1]);
      });
    });
    if (!seen) return { x: 0, y: 0, width: 0, height: 0 };
    return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
  }

  function rectPolygon(x, y, width, height) {
    return clockwise([[x, y], [x + width, y], [x + width, y + height], [x, y + height]]);
  }

  /** 정사각형을 마름모로 세운 꼭지점 순 폴리곤(종이 접기에서 흔한 첫 자세). */
  function diamondPolygon(cx, cy, radius) {
    return clockwise([
      [cx, cy - radius],
      [cx + radius, cy],
      [cx, cy + radius],
      [cx - radius, cy],
    ]);
  }

  /* ── 접는 선 ─────────────────────────────────────────────────── */

  /**
   * 두 점으로 무한 직선을 만든다.
   * normal 은 시계 방향 기준으로 오른편 법선 — side() > 0 인 쪽이다.
   */
  function line(p1, p2) {
    const origin = [Number(p1[0]), Number(p1[1])];
    const dx = Number(p2[0]) - origin[0];
    const dy = Number(p2[1]) - origin[1];
    const len = Math.hypot(dx, dy) || 1;
    const dir = [dx / len, dy / len];
    return {
      origin,
      dir,
      normal: [dir[1], -dir[0]],
      angle: (Math.atan2(dy, dx) * 180) / Math.PI,
    };
  }

  function side(ln, pt) {
    return dot([pt[0] - ln.origin[0], pt[1] - ln.origin[1]], ln.normal);
  }

  /** 직선 위의 점: 두 점을 지나며 길이가 length 인 접는 선(화면 끝을 넘지 않게 자르기용). */
  function segment(ln, length) {
    const half = length / 2;
    const mid = ln.origin;
    return [
      [mid[0] - ln.dir[0] * half, mid[1] - ln.dir[1] * half],
      [mid[0] + ln.dir[0] * half, mid[1] + ln.dir[1] * half],
    ];
  }

  /** 꼭짓점에서 두 변 사이 각도의 이등분선(매듭·kite 접기의 기준선). */
  function bisector(vertex, from, to) {
    const a = [from[0] - vertex[0], from[1] - vertex[1]];
    const b = [to[0] - vertex[0], to[1] - vertex[1]];
    const la = Math.hypot(a[0], a[1]) || 1;
    const lb = Math.hypot(b[0], b[1]) || 1;
    const dir = [a[0] / la + b[0] / lb, a[1] / la + b[1] / lb];
    const len = Math.hypot(dir[0], dir[1]) || 1;
    const tip = [vertex[0] + (dir[0] / len) * 400, vertex[1] + (dir[1] / len) * 400];
    return line(vertex, tip);
  }

  /** 선분 a-b 를 지나는 수직 이등분선(모서리를 점에 접을 때의 주름). */
  function perpendicularBisector(a, b) {
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    return line(mid, [mid[0] - (b[1] - a[1]), mid[1] + (b[0] - a[0])]);
  }

  function intersect(a, b, ln) {
    const sa = side(ln, a);
    const sb = side(ln, b);
    if (Math.abs(sa - sb) < EPS) return [a[0], a[1]];
    const t = sa / (sa - sb);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }

  /** 반직선으로 자른 폴리곤 — keepSide 이 1이면 법선 쪽, -1이면 반대쪽을 남긴다. */
  function clip(poly, ln, keepSide) {
    const clean = polygon(poly);
    if (clean.length < 3) return [];
    const out = [];
    for (let i = 0; i < clean.length; i += 1) {
      const cur = clean[i];
      const nxt = clean[(i + 1) % clean.length];
      const sc = keepSide * side(ln, cur);
      const sn = keepSide * side(ln, nxt);
      if (sc >= -EPS) out.push(cur);
      const crosses = (sc > EPS && sn < -EPS) || (sc < -EPS && sn > EPS);
      if (crosses) out.push(intersect(cur, nxt, ln));
    }
    return polygon(out);
  }

  function reflectPoint(pt, ln) {
    const distance = side(ln, pt);
    return [pt[0] - 2 * distance * ln.normal[0], pt[1] - 2 * distance * ln.normal[1]];
  }

  function reflect(poly, ln) {
    const mirrored = polygon(poly).map((pt) => reflectPoint(pt, ln));
    // 반사는 방향을 뒤집으므로 시계 방향을 되돌린다.
    return clockwise(mirrored);
  }

  /* ── 레이어 스택 · 접기 ───────────────────────────────────────── */

  function stackFrom(poly) {
    return [{ id: 'L0', face: 'front', poly: clockwise(poly) }];
  }

  function flipFace(face) {
    return face === 'front' ? 'back' : 'front';
  }

  function withArea(layer) {
    return area(layer.poly) > 1e-6 ? layer : null;
  }

  /**
   * 접기 한 번을 적용한다.
   *
   * @param {Array} stack  현재 레이어 스택(아래→위)
   * @param {Object} crease line() 결과
   * @param {Array} movePoint 이동할 flap 안에 있는 기준점
   * @returns {{ kept: Array, moving: Array, next: Array, crease: Object }}
   */
  function fold(stack, crease, movePoint) {
    const moveSign = side(crease, movePoint) >= 0 ? 1 : -1;
    const kept = (stack || [])
      .map((layer) => ({ ...layer, poly: clip(layer.poly, crease, -moveSign) }))
      .filter((layer) => layer && layer.poly.length >= 3)
      .map(withArea)
      .filter(Boolean);
    const moving = (stack || [])
      .map((layer) => ({ ...layer, poly: clip(layer.poly, crease, moveSign) }))
      .filter((layer) => layer && layer.poly.length >= 3)
      .map(withArea)
      .filter(Boolean);
    const flipped = moving
      .slice()
      .reverse()
      .map((layer) => ({ id: layer.id, face: flipFace(layer.face), poly: reflect(layer.poly, crease) }));
    return { kept, moving, next: kept.concat(flipped), crease };
  }

  /**
   * 그림을 그릴 때만 쓰는 정리: 위쪽 겹에 완전히 덮이는 겹을 걷어 낸다.
   * 접기 스택 자체는 손대지 않는다 — 지금은 안 보이는 겹도 다음 접기에서
   * 다시 모습을 드러낼 수 있기 때문이다.
   * (겹은 모두 볼록이므로 "모든 꼭짓점이 위 폴리곤 안" = 완전히 덮임 이 성립한다.)
   */
  function cull(layers) {
    const list = layers || [];
    const visible = [];
    for (let index = list.length - 1; index >= 0; index -= 1) {
      const lower = list[index];
      const covered = visible.some((upper) => covers(upper.poly, lower.poly));
      if (!covered) visible.unshift(lower);
    }
    return visible;
  }

  /** 폴리곤 outer 가 poly 를 완전히 덮는지 (볼록 전용). */
  function covers(outer, poly) {
    const clean = polygon(poly);
    if (clean.length < 3) return true;
    if (area(clean) - area(outer) > 1e-6) return false;
    return clean.every((pt) => insideConvex(outer, pt));
  }

  function insideConvex(poly, pt) {
    const count = poly.length;
    if (count < 3) return false;
    let sign = 0;
    for (let index = 0; index < count; index += 1) {
      const a = poly[index];
      const b = poly[(index + 1) % count];
      const cross = (b[0] - a[0]) * (pt[1] - a[1]) - (b[1] - a[1]) * (pt[0] - a[0]);
      if (Math.abs(cross) < 1e-6) continue;
      const current = cross > 0 ? 1 : -1;
      if (sign === 0) sign = current;
      else if (sign !== current) return false;
    }
    return true;
  }

  /** 접기 진행도(progress 0→1)를 접는 선 기준 수직 배율로 바꾼다. */
  function foldScale(progress) {
    const p = Math.min(1, Math.max(0, Number(progress) || 0));
    return 1 - 2 * p;
  }

  /**
   * flap 그룹에 얹을 SVG transform.
   * scale(1, s) 이라 s<0 이면 flap 이 선 반대편에 앞뒤 뒤집힌 채 내려앉는다.
   */
  function creaseTransform(crease, s) {
    const value = Number(s);
    const scale = Number.isFinite(value) ? value : 1;
    const ox = Number(crease.origin[0]) || 0;
    const oy = Number(crease.origin[1]) || 0;
    const deg = Number(crease.angle) || 0;
    return `translate(${round(ox)} ${round(oy)}) rotate(${round(deg)}) scale(1 ${round(scale, 4)}) rotate(${round(-deg)}) translate(${round(-ox)} ${round(-oy)})`;
  }

  /* ── 뷰 ──────────────────────────────────────────────────────── */

  /** 주어진 상자에 box 를 맞추는 등축 확대/이동. 스케일 상한으로 지나친 확대를 막는다. */
  function fit(box, target, maxScale) {
    const cap = Number.isFinite(maxScale) ? maxScale : 1.6;
    if (!box || box.width <= 0 || box.height <= 0) {
      return { scale: 1, x: 0, y: 0 };
    }
    const scale = Math.min(cap, Math.min(target.width / box.width, target.height / box.height));
    return {
      scale: round(scale, 4),
      x: round(target.x + target.width / 2 - (box.x + box.width / 2) * scale, 3),
      y: round(target.y + target.height / 2 - (box.y + box.height / 2) * scale, 3),
    };
  }

  function transform(pt, view) {
    return [
      pt[0] * view.scale + view.x,
      pt[1] * view.scale + view.y,
    ];
  }

  function transformPoints(polys, view) {
    return (polys || []).map((poly) => poly.map((pt) => transform(pt, view)));
  }

  /* ── 포맷 ─────────────────────────────────────────────────────── */

  function round(value, digits) {
    const d = Number.isFinite(digits) ? digits : 2;
    const num = Number(value);
    if (!Number.isFinite(num)) return 0;
    return Number(num.toFixed(d));
  }

  /** 폴리곤을 points 속성 문자열로 (소수는 최대 2자리 — 테스트 비교용 결정성). */
  function points(poly) {
    return polygon(poly)
      .map((pt) => `${round(pt[0])},${round(pt[1])}`)
      .join(' ');
  }

  /** 스택 겹의 총 넓이 — 접기 전후 보존 확인과 "flap 이 비어 있지 않은가" 시험에 쓴다. */
  function stackArea(stack) {
    return (stack || []).reduce((sum, layer) => sum + area(layer.poly), 0);
  }

  /**
   * 단계의 접기를 op 목록으로 정규화한다.
   * data 는 한 번에 두 모서리를 접는 도해 관례를 그대로 쓰도록
   * { crease, move } 하나 또는 그 목록을 받을 수 있다.
   */
  function opsOf(step) {
    const foldSpec = step?.fold;
    if (!foldSpec) return [];
    const list = Array.isArray(foldSpec) ? foldSpec : [foldSpec];
    return list
      .filter((op) => op && Array.isArray(op.crease) && op.crease.length === 2 && Array.isArray(op.move))
      .map((op) => ({ crease: line(op.crease[0], op.crease[1]), move: op.move }));
  }

  /* 스택 계산은 화면 전환마다 다시 하기 아까우니 캐시한다. */
  let stackCache = new Map();

  function stepsOf(model) {
    return model?.steps || [];
  }

  /** stepIndex 직전까지 접은 레이어 스택. 0 이면 처음 종이 한 장. */
  function layersAt(model, stepIndex) {
    const steps = stepsOf(model);
    const index = Math.min(Math.max(0, Number(stepIndex) || 0), steps.length);
    const key = `${model?.id}:${index}`;
    const hit = stackCache.get(key);
    if (hit) return hit;
    let stack = stackFrom(model?.sheet || []);
    for (let step = 0; step < index; step += 1) {
      opsOf(steps[step]).forEach((op) => {
        stack = fold(stack, op.crease, op.move).next;
      });
    }
    stackCache.set(key, stack);
    return stack;
  }

  /** stepIndex 를 마친 뒤 스택. */
  function layersAfter(model, stepIndex) {
    return layersAt(model, Math.min(Number(stepIndex) + 1, stepsOf(model).length));
  }

  /**
   * stepIndex 단계의 모든 기하.
   *  • stack : 이 단계를 시작하기 전 종이(모든 겹)
   *  • base  : 이번 접기 후에도 제자리에 남는 겹(이동할 겹을 뺀 자리)
   *  • groups: 한 번에 움직일 flap 묶음(각자 접는 선) — 드래그 중 이 그룹만 회전한다
   *  • next  : 이번 접기를 마친 뒤 스택 (다음 단계의 stack 과 정확히 같다)
   */
  function stepState(model, stepIndex) {
    const stack = layersAt(model, stepIndex);
    const step = stepsOf(model)[stepIndex];
    const ops = opsOf(step);
    if (!ops.length) return { stack, base: stack, groups: [], moving: [], next: stack, box: bounds(stack) };
    let current = stack;
    const groups = [];
    ops.forEach((op) => {
      const result = fold(current, op.crease, op.move);
      if (result.moving.length) groups.push({ crease: op.crease, moving: result.moving });
      current = result.next;
    });
    /* 남은 쪽은 모든 접기를 밀어낸 방향으로 잘라 만든다(한 단계의 여러 접기는 서로 다른 쪽). */
    let base = stack;
    ops.forEach((op) => {
      const keep = side(op.crease, op.move) >= 0 ? -1 : 1;
      base = base
        .map((layer) => ({ ...layer, poly: clip(layer.poly, op.crease, keep) }))
        .filter((layer) => layer.poly.length >= 3 && area(layer.poly) > 1e-6);
    });
    const movingLayers = groups.reduce((acc, group) => acc.concat(group.moving), []);
    return {
      stack,
      base,
      groups,
      next: current,
      moving: movingLayers,
      box: bounds(stack.concat(current).concat(movingLayers)),
    };
  }

  function resetCache() {
    stackCache = new Map();
  }

  return Object.freeze({
    EPS,
    polygon,
    points,
    round,
    area,
    stackArea,
    centroid,
    bounds,
    clockwise,
    rectPolygon,
    diamondPolygon,
    line,
    side,
    segment,
    bisector,
    perpendicularBisector,
    clip,
    cull,
    covers,
    insideConvex,
    reflect,
    reflectPoint,
    stackFrom,
    fold,
    foldScale,
    creaseTransform,
    fit,
    transform,
    transformPoints,
    layersAt,
    layersAfter,
    stepState,
    resetCache,
  });
});
