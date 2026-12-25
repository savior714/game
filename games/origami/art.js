/*
 * Origami artwork renderer.
 *
 * 접는 전 과정의 그림은 fold.js 레이어 스택에서 *파생*한다. 단계마다 도형 좌표를
 * 손으로 그리면 그 그림은 그 순간만 맞는 그림이고, 옆 단계와는 다른 종이가 된다
 * (예전 판이 정확히 그렇게 망가졌다). 여기서는 접기 한 번을 "이동할 겹"과
 * "남는 겹"으로 갈라 그리고, 손끝이 움직이는 동안 이동할 겹만 접는 선 축으로
 * 회전시킨다. 접힘이 끝나면 다음 단계의 첫 그림이 지금 위치와 겹친다 — 끊김 없음.
 *
 * 완성 그림(finalArt)만 손으로 그린 일러스트다. 모든 도해의 마지막 한 동작은
 * 종이를 벌려 세우는 입체 작업이라 2D 접기 시뮬레이션으로 그릴 수 없다.
 *
 * pure string builders — DOM 없이 동작하므로 Node 계약 시험이 그대로 쓴다.
 */
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.OrigamiArt = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  const Core = typeof module === 'object' && module.exports
    ? require('./core.js')
    : (typeof window !== 'undefined' ? window.OrigamiCore : null);
  const Fold = typeof module === 'object' && module.exports
    ? require('./fold.js')
    : (typeof window !== 'undefined' ? window.OrigamiFold : null);
  if (!Core) throw new Error('OrigamiCore must be loaded before art.js');
  if (!Fold) throw new Error('OrigamiFold must be loaded before art.js');

  const VIEWBOX = '0 0 360 360';
  /** 단계 화면의 종이가 들어앉을 상자(viewBox 좌표계, 여백 포함). */
  const STAGE_BOX = Object.freeze({ x: 30, y: 30, width: 300, height: 300 });
  /** 종이 절반이 세워지는 순간을 살짝 크게 그려 원근감을 흉내내는 계수. */
  const LIFT = 0.055;
  /* 접는 안내 색: 도해에서 '이 방향'을 가리키는 잉크. styles.css 가 같은 색을 쓴다. */
  const GUIDE_INK = '#e2603c';
  const MIN_FLAP_SCALE = 0.035;
  /** 잘게 접힐수록 종이로 가까이 다가오므로 허용 확대율에 상한을 둔다. */
  const MAX_FIT = 1.32;
  const SHADOW = Object.freeze({ x: 1.8, y: 3.4, opacity: 0.10 });

  const n = (value, digits) => Fold.round(value, digits === undefined ? 2 : digits);
  const points = (poly) => Fold.points(poly);

  /* ── defs · palette ──────────────────────────────────────────── */

  function defsFor(model, uid) {
    const id = (name) => `${name}-${uid}`;
    return '<defs>'
      + `<linearGradient id="${id('face')}" x1="0.08" y1="0" x2="0.86" y2="1">`
      + `<stop offset="0" stop-color="${model.color}"/>`
      + `<stop offset="0.62" stop-color="${model.color}"/>`
      + `<stop offset="1" stop-color="${model.dark}"/>`
      + '</linearGradient>'
      /* 뒷면은 흰 종이가 아니라 같은 색의 옅은 면. 도안을 고른 색으로 유지된다. */
      + `<linearGradient id="${id('back')}" x1="0.12" y1="0" x2="0.88" y2="1">`
      + `<stop offset="0" stop-color="${model.tint}"/>`
      + `<stop offset="0.55" stop-color="${model.light}"/>`
      + `<stop offset="1" stop-color="${model.light}"/>`
      + '</linearGradient>'
      + `<linearGradient id="${id('sheen')}" x1="0" y1="0" x2="0.55" y2="1">`
      + `<stop offset="0" stop-color="#ffffff" stop-opacity=".34"/>`
      + `<stop offset="0.55" stop-color="#ffffff" stop-opacity="0"/>`
      + '</linearGradient>'
      + '</defs>';
  }

  /* ── 레이어 → SVG ────────────────────────────────────────────── */

  /**
   * 한 겹 = 그림자 + 면 + 광택. 면 색은 앞면/뒷면(front/back)이 다른 종이라
   * 접힐수록 흰 뒷면이 드러나고, 그림자가 겹친 자리만 짙어져 두께가 읽힌다.
   */
  function layerMarkup(model, uid, layer) {
    const poly = points(layer.poly);
    return `<polygon points="${poly}" transform="translate(${SHADOW.x} ${SHADOW.y})" `
      + `fill="#1c2b47" opacity="${SHADOW.opacity}"/>`
      + `<polygon points="${poly}" fill="url(#${layer.face === 'back' ? 'back' : 'face'}-${uid})" `
      + `stroke="${model.dark}" stroke-width="2.6" stroke-linejoin="round"/>`
      + (layer.face === 'front'
        ? `<polygon points="${poly}" fill="url(#sheen-${uid})" stroke="none"/>`
        : '');
  }

  function layersMarkup(model, uid, layers) {
    return Fold.cull(layers).map((layer) => layerMarkup(model, uid, layer)).join('');
  }

  const otherFace = (face) => (face === 'back' ? 'front' : 'back');

  /** flap 의 겹들을 뒤집은 면으로 다시 묶는다(접는 중 뒤집힘을 그리는 데 쓴다). */
  function flipFaces(layers) {
    return layers.map((layer) => ({ ...layer, face: otherFace(layer.face) }));
  }

  /**
   * flap 이 어디까지 뒤집혔는지 0(앞면) → 1(뒷면).
   * 종이가 서 있는 0.5 부근에서 면이 바뀌어야 실제로 넘어가는 것처럼 보인다.
   */
  function faceMix(progress) {
    const p = Math.min(1, Math.max(0, Number(progress) || 0));
    const t = (p - 0.3) / 0.4;
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return t * t * (3 - 2 * t);
  }

  /** flap 내용: 진행도에 따라 앞면/뒷면, 그 사이에서는 두 면을 겹쳐 크로스페이드. */
  function flapMarkup(model, uid, layers, progress) {
    const turning = faceMix(progress);
    if (turning <= 0.001) return layersMarkup(model, uid, layers);
    if (turning >= 0.999) return layersMarkup(model, uid, flipFaces(layers));
    return `<g class="flap-face" opacity="${n(1 - turning, 3)}">${layersMarkup(model, uid, layers)}</g>`
      + `<g class="flap-back" opacity="${n(turning, 3)}">${layersMarkup(model, uid, flipFaces(layers))}</g>`;
  }

  /* ── 도해 안내 ───────────────────────────────────────────────── */

  /**
   * 접는 선을 종이 윤곽 상자에 잘라 그린다(도해의 산선 표기).
   * 선을 끝없이 늘리면 화면 밖까지 점선이 넘어가 지저분해진다.
   * @param {Object} crease Fold.line 결과
   * @param {Object} box 접기 전 종이의 외접 상자
   * @param {number} pad 상자 바깥으로 살짝 넘치는 여백
   */
  function creaseGuide(crease, box, pad) {
    const grow = pad === undefined ? 9 : pad;
    const seg = clipToBox(crease, {
      x: box.x - grow,
      y: box.y - grow,
      width: box.width + grow * 2,
      height: box.height + grow * 2,
    });
    if (!seg) return '';
    return `<line x1="${n(seg[0][0])}" y1="${n(seg[0][1])}" x2="${n(seg[1][0])}" y2="${n(seg[1][1])}" `
      + `class="fold-guide__crease" fill="none" stroke="${GUIDE_INK}" stroke-width="3.4" stroke-dasharray="12 9" stroke-linecap="round"/>`;
  }

  /**
   * 접는 선이 종이 윤곽 안에서만 보이게 자른다.
   * 사각형 상자로 자르면 사선 접기에서 점선이 종이 밖 멀리까지 뻗어 지저분해진다.
   * 볼록 폴리곤과 무한 직선의 교차 지점을 접는 선 방향으로 사영해 최소/최대를 쓴다.
   */
  function creaseExtent(crease, layers, pad) {
    const gap = pad === undefined ? 10 : pad;
    const along = (pt) => (pt[0] - crease.origin[0]) * crease.dir[0]
      + (pt[1] - crease.origin[1]) * crease.dir[1];
    let tMin = Infinity;
    let tMax = -Infinity;
    (layers || []).forEach((layer) => {
      const poly = layer.poly;
      for (let index = 0; index < poly.length; index += 1) {
        const a = poly[index];
        const b = poly[(index + 1) % poly.length];
        const sa = Fold.side(crease, a);
        const sb = Fold.side(crease, b);
        if (Math.abs(sa) < 1e-9 && Math.abs(sb) < 1e-9) {
          /* 변 자체가 접는 선 위에 놓인 접기 (가운데 선 대칭 접기 등) */
          tMin = Math.min(tMin, along(a), along(b));
          tMax = Math.max(tMax, along(a), along(b));
          continue;
        }
        if ((sa > 0) === (sb > 0)) continue;
        const hit = [a[0] + (b[0] - a[0]) * (sa / (sa - sb)), a[1] + (b[1] - a[1]) * (sa / (sa - sb))];
        tMin = Math.min(tMin, along(hit));
        tMax = Math.max(tMax, along(hit));
      }
    });
    if (!Number.isFinite(tMin) || !Number.isFinite(tMax) || tMax <= tMin) return null;
    return [
      [crease.origin[0] + crease.dir[0] * (tMin - gap), crease.origin[1] + crease.dir[1] * (tMin - gap)],
      [crease.origin[0] + crease.dir[0] * (tMax + gap), crease.origin[1] + crease.dir[1] * (tMax + gap)],
    ];
  }

  /** 종이 윤곽 안에 잘라 넣은 접는 선의 양 끝점. 없으면 null. */
  function guideSegment(crease, layers, box) {
    return creaseExtent(crease, layers, 10) || clipToBox(crease, box);
  }

  /** 종이 윤곽 기준 접는 선 점선. */
  function creaseMark(crease, layers, box, seg) {
    const span = seg || guideSegment(crease, layers, box);
    if (!span) return '';
    return `<line x1="${n(span[0][0])}" y1="${n(span[0][1])}" x2="${n(span[1][0])}" y2="${n(span[1][1])}" `
      + `class="fold-guide__crease" fill="none" stroke="${GUIDE_INK}" stroke-width="3.4" stroke-dasharray="12 9" stroke-linecap="round"/>`;
  }

  /** 직선과 축 정렬 상자의 교차 구간. 만나지 않으면 null. */
  function clipToBox(crease, box) {
    const o = crease.origin;
    const d = crease.dir;
    let tMin = -1e9;
    let tMax = 1e9;
    const bounds = [
      [o[0], box.x, box.x + box.width, d[0]],
      [o[1], box.y, box.y + box.height, d[1]],
    ];
    for (let axis = 0; axis < 2; axis += 1) {
      const [, , , dir] = bounds[axis];
      const point = bounds[axis][0];
      const lo = bounds[axis][1];
      const hi = bounds[axis][2];
      if (Math.abs(dir) < 1e-9) {
        if (point < lo || point > hi) return null;
        continue;
      }
      let t1 = (lo - point) / dir;
      let t2 = (hi - point) / dir;
      if (t1 > t2) {
        const swap = t1;
        t1 = t2;
        t2 = swap;
      }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
    }
    if (tMax <= tMin) return null;
    return [
      [o[0] + d[0] * tMin, o[1] + d[1] * tMin],
      [o[0] + d[0] * tMax, o[1] + d[1] * tMax],
    ];
  }

  /**
   * flap 중심에서 접힌 뒤 중심으로 굽은 화살표.
   * 직선이 아니라 호로 그려야 "돌아서 넘어간다"는 동작이 읽힌다.
   */
  function foldArrow(start, end, bow) {
    const bulge = bow === undefined ? 0.2 : bow;
    const span = Math.hypot(end[0] - start[0], end[1] - start[1]);
    const cx = (start[0] + end[0]) / 2 - (end[1] - start[1]) * bulge;
    const cy = (start[1] + end[1]) / 2 + (end[0] - start[0]) * bulge;
    const dx = end[0] - cx;
    const dy = end[1] - cy;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    /* 머리 크기는 화살표 길이에 비례 — 짧은 화살표에 큰 머리가 붙으면 방향이 안 읽힌다. */
    const head = Math.min(13, Math.max(7, span * 0.3));
    const neck = [end[0] - ux * head * 1.45, end[1] - uy * head * 1.45];
    const left = [neck[0] - uy * head * 0.62, neck[1] + ux * head * 0.62];
    const right = [neck[0] + uy * head * 0.62, neck[1] - ux * head * 0.62];
    return `<path d="M${n(start[0])} ${n(start[1])} Q${n(cx)} ${n(cy)} ${n(neck[0])} ${n(neck[1])}" class="fold-guide__arrow" fill="none" stroke="${GUIDE_INK}" stroke-width="5" stroke-linecap="round"/>`
      + `<polygon points="${n(end[0])},${n(end[1])} ${n(left[0])},${n(left[1])} ${n(right[0])},${n(right[1])}" class="fold-guide__head" fill="${GUIDE_INK}"/>`;
  }

  /* ── 단계 기하(컨트롤러가 transform 트윙에 쓴다) ──────────────── */

  function stepGeometry(modelId, stepIndex) {
    const model = Core.getModel(modelId);
    if (!model) return null;
    const total = Core.stepCount(modelId);
    const index = Math.max(0, Math.min(Number(stepIndex) || 0, total));
    const finished = index >= total;
    const stack = Fold.layersAt(model, index);
    const state = finished ? { stack, groups: [], next: stack, moving: [] } : Fold.stepState(model, index);
    const box = finished ? Fold.bounds(stack) : state.box;
    return {
      model,
      index,
      finished,
      stack,
      groups: state.groups,
      /* 남는 쪽만 바탕으로 그린다 — 접기 전 스택 전체를 깔면 종이가 안 움직인다. */
      base: finished ? stack : state.base,
      next: state.next,
      box,
      /* 접는 선 점선은 지금 종이 윤곽까지만 — 합침 상자로 그리면 화면 밖까지 넘어간다. */
      paperBox: finished ? box : Fold.bounds(state.stack),
      view: Fold.fit(box, STAGE_BOX, MAX_FIT),
    };
  }

  /**
   * flap transform: 접는 선에 대한 수직 배율 1 → -1.
   * 0.5(= 수직으로 선 상태)를 지날 때 살짝 키워 원근을 흉내 낸다.
   * 진짜 lifting shadow 는 CSS drop-shadow 가transform 뒤에 붙이므로 컨트롤러가
   * style 로 강도를 조절한다.
   */
  function flapTransform(crease, progress) {
    const p = Math.min(1, Math.max(0, Number(progress) || 0));
    const bump = 1 + LIFT * Math.sin(Math.PI * p);
    /* exactly 0.5 에는 수직 배율이 0 이 되어 transform 행렬이 퇴화한다(SVG 는 그런
       요소를 아예 그려 주지 않는다). 종이가 서 있는 순간도 가느다란 띠로 보이도록
       절대값 하한을 둔다. */
    const raw = Fold.foldScale(p) * bump;
    const scale = Math.abs(raw) < MIN_FLAP_SCALE ? (raw < 0 ? -MIN_FLAP_SCALE : MIN_FLAP_SCALE) : raw;
    return Fold.creaseTransform(crease, scale);
  }

  /** 지금 flap 이 얼마나 서 있는지(0~1) — 그림자 강도와 종잇가닥 두께에 쓴다. */
  function flapLift(progress) {
    const p = Math.min(1, Math.max(0, Number(progress) || 0));
    return Math.sin(Math.PI * p);
  }

  /**
   * 한 단계를 잇는 두 카메라.
   *  - before: 지금 단계 종이가 놓인 뷰(접기 전).
   *  - after : 이 접기를 마쳤을 때 다음 단계가 쓰는 뷰. 마지막 접기라면 완성 종이 뷰.
   * 컨트롤러가 progress 에 따라 이 둘을 보간하면, 단계가 바뀌는 순간 카메라가
   * 이미 제자리라 화면 전환이 눈에 보이지 않는다.
   */
  function stepViews(modelId, stepIndex) {
    const current = stepGeometry(modelId, stepIndex);
    if (!current) return null;
    const total = Core.stepCount(modelId);
    const index = current.index;
    const next = index >= total ? current : stepGeometry(modelId, index + 1);
    return { before: current.view, after: next ? next.view : current.view, finished: index >= total };
  }

  /**
   * 단계 화면 SVG.
   * opts: { uid, guide:boolean, progress:0..1, tone }
   *  - guide:false 는 안내(점선·화살표·목적지 윤곽) 없이 종이만 그린다.
   *  - progress 는 중간 각도 미리보기. 0 이 기본(펼친 상태).
   */
  function paperArt(modelId, stepIndex, options) {
    const model = Core.getModel(modelId);
    if (!model) return '';
    const opts = options || {};
    const geometry = stepGeometry(modelId, stepIndex);
    const uid = String(opts.uid || `${modelId}-${geometry.index}`);
    const progress = Math.min(1, Math.max(0, Number(opts.progress) || 0));
    const label = geometry.finished
      ? `${model.name} 접기를 마친 종이`
      : `${model.name} ${geometry.index + 1}단계 접기 그림`;

    /* 남는 쪽만 바탕에 깐다. 접히는 겹은 flap 이 같은 자리에서 뒷면까지 그려
       내므로, 접기 끝 그림과 다음 단계의 시작 그림이 픽셀 단위로 같다. */
    const settled = layersMarkup(model, uid, geometry.base);
    /* 접는 선은 한 번만 자른다: flap 의 data-crease 와 점선이 같은 선을 가리켜야
       "이 그림이 이 접기에서 나왔다"를 마크업만으로 확인할 수 있다. */
    const spans = geometry.groups.map((group) => guideSegment(group.crease, geometry.base, geometry.paperBox));
    const flaps = geometry.groups.map((group, index) => {
      const span = spans[index];
      return `<g class="flap" `
        + `data-crease-x="${n(group.crease.origin[0])}" data-crease-y="${n(group.crease.origin[1])}" `
        + `data-crease-deg="${n(group.crease.angle)}" `
        + `data-crease="${span ? span.map((pt) => `${n(pt[0])} ${n(pt[1])}`).join(' ') : ''}" `
        + `transform="${flapTransform(group.crease, progress)}">`
        + flapMarkup(model, uid, group.moving, progress)
        + '</g>';
    }).join('');

    let guide = '';
    if (opts.guide !== false && !geometry.finished && geometry.groups.length) {
      const ghost = geometry.groups.map((group) => group.moving
        .map((layer) => `<polygon points="${points(Fold.reflect(layer.poly, group.crease))}"/>`)
        .join('')).join('');
      const marks = geometry.groups.map((group, index) => {
        const from = weightedCentroid(group.moving);
        const to = Fold.reflectPoint(from, group.crease);
        return creaseMark(group.crease, geometry.base, geometry.paperBox, spans[index])
          + foldArrow(from, to);
      }).join('');
      guide = `<g class="fold-ghost" fill="none" stroke="${GUIDE_INK}" stroke-width="2.2" stroke-dasharray="7 6" stroke-linecap="round" opacity="0.62">`
        + `${ghost}</g><g class="fold-guide" fill="none">${marks}</g>`;
    }

    return `<svg class="origami-art" viewBox="${VIEWBOX}" role="img" focusable="false" `
      + `aria-label="${label}" data-model="${model.id}" data-step="${geometry.index}">`
      + defsFor(model, uid)
      + `<g class="paper-frame" transform="translate(${n(geometry.view.x)} ${n(geometry.view.y)}) scale(${n(geometry.view.scale, 4)})">`
      + `<g class="paper-base">${settled}</g>`
      + flaps
      + guide
      + '</g>'
      + '</svg>';
  }

  /** flap 안의 겹들을 넓이 가중 평균한 중심 — 화살표 꼬리 자리. */
  function weightedCentroid(layers) {
    let total = 0;
    let x = 0;
    let y = 0;
    (layers || []).forEach((layer) => {
      const weight = Fold.area(layer.poly);
      const c = Fold.centroid(layer.poly);
      total += weight;
      x += c[0] * weight;
      y += c[1] * weight;
    });
    if (total <= 0) return [180, 180];
    return [x / total, y / total];
  }

  /* ── 완성 일러스트(손 그림) ──────────────────────────────────── */

  const stroke = (model, width) => ` stroke="${model.dark}" stroke-width="${width || 4}" stroke-linejoin="round"`;
  const face = (uid, kind) => ` fill="url(#${kind === 'back' ? 'back' : 'face'}-${uid})"`;

  /** 돛단배: 무너뜨린 선체 위에 돛 두 장, 물결을 깔아 "배"로 읽는다. */
  function boatFinal(model, uid) {
    return '<g class="paper-frame">'
      /* 물결 */
      + `<path d="M26 300q40-20 80 0t80 0 80 0 68-12" fill="none" stroke="${model.color}" stroke-width="7" stroke-linecap="round" opacity=".4"/>`
      /* 돛대 */
      + `<path d="M182 52v198" stroke="${model.dark}" stroke-width="5" stroke-linecap="round"/>`
      /* 큰 돛(뒷면) */
      + `<path d="M192 66l92 172h-92Z"${face(uid, 'back')}${stroke(model)}/>`
      /* 작은 돛(앞면) */
      + `<path d="M170 108l-70 130h70Z"${face(uid, 'front')}${stroke(model)}/>`
      /* 돛대 중심 주름 */
      + `<path d="M192 66v172" stroke="${model.dark}" stroke-width="2.6" opacity=".5"/>`
      /* 깃발 */
      + `<path d="M182 52l34 13-34 13Z" fill="${model.accent}"${stroke(model, 3)}/>`
      /* 선체 */
      + `<path d="M46 250h268l-52 54H98Z"${face(uid, 'front')}${stroke(model)}/>`
      + `<path d="M46 250h268l-15 15H61Z" fill="${model.tint}" stroke="none"/>`
      + `<path d="M180 250v54" stroke="${model.dark}" stroke-width="2.6" opacity=".45"/>`
      + '</g>';
  }

  /**
   * 학: 몸 마름모 아래에 두 날개를 벌리고, 그 사이로 목과 꼬리를 세운다.
   * 목 끝에는 작은 부리 — 아이가 "학"이라고 부르는 실루엣은 이 세 요소로 결정된다.
   */
  function craneFinal(model, uid) {
    const body = '180,190 248,234 180,286 112,234';
    return '<g class="paper-frame">'
      /* 목: 몸 윗변에서 시작해 가늘고 길게 솟는다 — 학은 이 실루엣으로 알아본다. */
      + `<path d="M128 225L152 212 106 56Z"${face(uid, 'front')}${stroke(model)}/>`
      /* 부리 */
      + `<path d="M106 56l-32 22 40 6Z" fill="${model.accent}"${stroke(model, 3)}/>`
      /* 눈 */
      + `<circle cx="112" cy="76" r="3.4" fill="${model.dark}"/>`
      /* 꼬리: 반대편으로 곧게 뻗은 뿔 */
      + `<path d="M208 212l30 16 74-122Z"${face(uid, 'front')}${stroke(model)}/>`
      /* 왼쪽 날개 */
      + `<path d="M180 190L112 234 24 168Z"${face(uid, 'back')}${stroke(model)}/>`
      /* 오른쪽 날개 */
      + `<path d="M180 190l68 44 86-74Z"${face(uid, 'back')}${stroke(model)}/>`
      /* 몸통 마름모 */
      + `<polygon points="${body}"${face(uid, 'front')}${stroke(model)}/>`
      /* 몸통 중심·날개 주름 */
      + `<path d="M180 190v96" stroke="${model.dark}" stroke-width="2.6" opacity=".45" stroke-linecap="round"/>`
      + `<path d="M112 234l68-44 68 44" fill="none" stroke="${model.dark}" stroke-width="2.2" opacity=".3"/>`
      + `<path d="M96 196l40 22M264 196l-40 22" fill="none" stroke="${model.dark}" stroke-width="2" opacity=".22"/>`
      + '</g>';
  }

  /** 비행기: 코를 위로, 두 날개를 뒤로 벌린 위에서 본 모습. */
  function planeFinal(model, uid) {
    return '<g class="paper-frame">'
      /* 속도선 */
      + `<path d="M70 92h44M46 132h40M62 172h34" stroke="${model.color}" stroke-width="6" stroke-linecap="round" opacity=".45"/>`
      /* 왼쪽 날개 */
      + `<path d="M182 46L58 268l110-40Z"${face(uid, 'back')}${stroke(model)}/>`
      /* 오른쪽 날개 */
      + `<path d="M182 46l124 222-112-40Z"${face(uid, 'front')}${stroke(model)}/>`
      /* 기체(뾰족한 코에서 꼬리까지) */
      + `<path d="M182 46l20 208-20 60-18-60Z"${face(uid, 'front')}${stroke(model, 3.6)}/>`
      /* 중심 주름 */
      + `<path d="M182 46v208" stroke="${model.dark}" stroke-width="2.6" opacity=".5" stroke-linecap="round"/>`
      /* 날개 주름 */
      + `<path d="M182 120L96 250M182 120l88 128" stroke="${model.dark}" stroke-width="2.2" opacity=".25"/>`
      + '</g>';
  }

  const FINAL_BUILDERS = Object.freeze({
    boat: boatFinal,
    crane: craneFinal,
    plane: planeFinal,
  });

  /**
   * 완성 일러스트. 도안의 마지막 접기까지 마친 뒤 벌려 세운 모습이다.
   * opts: { uid, shadow:boolean }
   */
  function finalArt(modelId, options) {
    const model = Core.getModel(modelId);
    if (!model) return '';
    const opts = options || {};
    const uid = String(opts.uid || `final-${modelId}`);
    const build = FINAL_BUILDERS[modelId];
    if (!build) return paperArt(modelId, Core.stepCount(modelId), { uid, guide: false });
    const ground = opts.shadow === false ? ''
      : `<ellipse cx="180" cy="322" rx="106" ry="13" fill="${model.dark}" opacity=".12"/>`;
    return `<svg class="origami-art origami-art--final" viewBox="${VIEWBOX}" role="img" focusable="false" `
      + `aria-label="${model.name} 완성 그림" data-model="${model.id}" data-step="final">`
      + defsFor(model, uid)
      + ground
      + build(model, uid)
      + '</svg>';
  }

  /** 도안 선택 카드: 완성형 위에 남은 접기 개수를 얹을 자리를 남긴다. */
  function cardArt(modelId, options) {
    return finalArt(modelId, options);
  }

  return Object.freeze({
    VIEWBOX,
    STAGE_BOX,
    MAX_FIT,
    SHADOW,
    LIFT,
    clipToBox,
    weightedCentroid,
    n,
    defsFor,
    layerMarkup,
    layersMarkup,
    creaseGuide,
    creaseExtent,
    guideSegment,
    creaseMark,
    foldArrow,
    flapTransform,
    flapLift,
    faceMix,
    flapMarkup,
    stepViews,
    MIN_FLAP_SCALE,
    stepGeometry,
    paperArt,
    finalArt,
    cardArt,
  });
});
