/**
 * games/origami/render-canvas.js
 * 60fps Canvas 2D 물리 종이 렌더러
 * - 절차적 한지/색종이 패턴 오프스크린 캐시 (외부 에셋 0KB)
 * - 면별 UV 아핀 텍스처 매핑 (3D 회전 시 무늬 고정)
 * - 곡면 스트립 틈새 방지 + Lambert 음영 + Crease AO
 * - 높이 비례 실시간 투사 그림자 + 레이어 겹 두께 림
 * - 영구 주름선 명암 쌍선 + 주름 다림질 글로우
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.OrigamiCanvasRenderer = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const TEX_SIZE = 256;

  // 결정론적 PRNG (Mulberry32) — 모든 기기에서 동일한 한지 섬유 질감 생성
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hashString(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function createOffscreenCanvas(w, h, factoryFn) {
    if (typeof factoryFn === 'function') return factoryFn(w, h);
    if (typeof document !== 'undefined' && document.createElement) {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      return c;
    }
    return null;
  }

  /**
   * 256×256 오프스크린 캔버스에 색종이 패턴 + 화지/한지 미세 섬유 질감 1회 합성
   */
  function generatePaperTexture(paper, isFront, offscreenFactory) {
    const c = createOffscreenCanvas(TEX_SIZE, TEX_SIZE, offscreenFactory);
    if (!c) return null;
    const ctx = c.getContext('2d');
    if (!ctx) return null;

    const baseColor = isFront ? paper.front : paper.back;
    ctx.fillStyle = baseColor;
    ctx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

    // 1. 앞면 패턴 합성
    if (isFront && paper.pattern && paper.pattern !== 'solid') {
      const accent = paper.accent || '#FFFFFF';
      if (paper.pattern === 'gradient') {
        const g = ctx.createLinearGradient(0, 0, TEX_SIZE, TEX_SIZE);
        g.addColorStop(0, paper.front);
        g.addColorStop(1, accent);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
      } else if (paper.pattern === 'dots') {
        ctx.fillStyle = accent;
        ctx.globalAlpha = 0.55;
        const step = 32;
        for (let y = 16; y < TEX_SIZE; y += step) {
          for (let x = 16; x < TEX_SIZE; x += step) {
            const ox = ((y / step) % 2) ? 16 : 0;
            ctx.beginPath();
            ctx.arc((x + ox) % TEX_SIZE, y, 5.2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.globalAlpha = 1;
      } else if (paper.pattern === 'stars') {
        ctx.fillStyle = accent;
        ctx.globalAlpha = 0.72;
        const coords = [
          [32, 34, 7], [116, 28, 5], [198, 46, 8], [74, 108, 6],
          [164, 118, 7], [234, 134, 5], [38, 186, 8], [126, 202, 6], [210, 214, 7]
        ];
        coords.forEach(function (st) {
          drawStar(ctx, st[0], st[1], 5, st[2], st[2] * 0.44);
          ctx.fill();
        });
        ctx.globalAlpha = 1;
      } else if (paper.pattern === 'grid') {
        ctx.strokeStyle = accent;
        ctx.globalAlpha = 0.35;
        ctx.lineWidth = 1.5;
        for (let i = 0; i <= TEX_SIZE; i += 24) {
          ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, TEX_SIZE); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(TEX_SIZE, i); ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }
    }

    // 2. 미세 한지/색종이 섬유 노이즈 (촉각적 종이 물성)
    const rand = mulberry32(hashString((paper.id || 'p') + (isFront ? ':F' : ':B')));
    ctx.lineCap = 'round';
    for (let i = 0; i < 300; i++) {
      const x = rand() * TEX_SIZE;
      const y = rand() * TEX_SIZE;
      const len = 3 + rand() * 7;
      const ang = rand() * Math.PI * 2;
      ctx.strokeStyle = rand() > 0.45 ? 'rgba(255,255,255,0.055)' : 'rgba(55,40,25,0.04)';
      ctx.lineWidth = 0.6 + rand() * 0.6;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      ctx.stroke();
    }

    // 미세 펄프 입자
    for (let i = 0; i < 220; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,252,245,0.06)' : 'rgba(40,30,20,0.035)';
      ctx.fillRect(rand() * TEX_SIZE, rand() * TEX_SIZE, 1.5, 1.5);
    }

    return c;
  }

  function drawStar(ctx, cx, cy, spikes, outerR, innerR) {
    let rot = -Math.PI / 2;
    const step = Math.PI / spikes;
    ctx.beginPath();
    ctx.moveTo(cx, cy - outerR);
    for (let i = 0; i < spikes; i++) {
      ctx.lineTo(cx + Math.cos(rot) * outerR, cy + Math.sin(rot) * outerR);
      rot += step;
      ctx.lineTo(cx + Math.cos(rot) * innerR, cy + Math.sin(rot) * innerR);
      rot += step;
    }
    ctx.closePath();
  }

  /**
   * 면의 3개 비공선 정점으로 텍스처(TEX_SIZE) → 화면 좌표 2×3 아핀 행렬 풀이
   */
  function solveTextureAffine(pts, paperW, paperH) {
    const p0 = pts[0];
    let p1 = pts[1], p2 = pts[2], det = 0;
    const sx = TEX_SIZE / (paperW || 1);
    const sy = TEX_SIZE / (paperH || 1);

    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const du1 = (a.u - p0.u) * sx, dv1 = (a.v - p0.v) * sy;
      const du2 = (b.u - p0.u) * sx, dv2 = (b.v - p0.v) * sy;
      const d = du1 * dv2 - du2 * dv1;
      if (Math.abs(d) > Math.abs(det)) {
        det = d;
        p1 = a;
        p2 = b;
      }
    }
    if (Math.abs(det) < 1e-5) return null;

    const u0 = p0.u * sx, v0 = p0.v * sy;
    const du1 = p1.u * sx - u0, dv1 = p1.v * sy - v0;
    const du2 = p2.u * sx - u0, dv2 = p2.v * sy - v0;
    const dx1 = p1.x - p0.x, dy1 = p1.y - p0.y;
    const dx2 = p2.x - p0.x, dy2 = p2.y - p0.y;

    const a = (dx1 * dv2 - dx2 * dv1) / det;
    const b = (dy1 * dv2 - dy2 * dv1) / det;
    const c = (du1 * dx2 - du2 * dx1) / det;
    const d = (du1 * dy2 - du2 * dy1) / det;
    const e = p0.x - a * u0 - c * v0;
    const f = p0.y - b * u0 - d * v0;
    return [a, b, c, d, e, f];
  }

  function tracePoly(ctx, pts) {
    if (!pts.length) return;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.closePath();
  }

  /**
   * 렌더러 인스턴스 생성
   * @param {HTMLCanvasElement} canvas
   * @param {Object} [opts] - { offscreenFactory } (Node 스모크 테스트 주입용)
   */
  function createRenderer(canvas, opts) {
    const o = opts || {};
    const ctx = canvas.getContext('2d');
    const texCache = new Map();
    let dpr = 1;
    let deskCache = null;
    let deskCacheKey = '';

    function getTexture(paper, isFront) {
      const key = (paper.id || 'default') + (isFront ? ':F' : ':B');
      let tex = texCache.get(key);
      if (!tex) {
        tex = generatePaperTexture(paper, isFront, o.offscreenFactory);
        if (tex) texCache.set(key, tex);
      }
      return tex;
    }

    function resize(width, height, devicePixelRatio) {
      dpr = Math.min(2, devicePixelRatio || (typeof window !== 'undefined' ? window.devicePixelRatio : 1) || 1);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      if (canvas.style) {
        canvas.style.width = width + 'px';
        canvas.style.height = height + 'px';
      }
    }

    /**
     * Layer 0: 따뜻한 공예 작업대 배경 (오프스크린 캐시로 매 프레임 그라디언트/도트 재생성 제거)
     */
    function drawCraftDesk(w, h) {
      const key = w + 'x' + h + '@' + dpr;
      if (!deskCache || deskCacheKey !== key) {
        const off = createOffscreenCanvas(Math.max(1, Math.round(w * dpr)), Math.max(1, Math.round(h * dpr)), o.offscreenFactory);
        if (off) {
          const octx = off.getContext('2d');
          if (octx) {
            octx.setTransform(dpr, 0, 0, dpr, 0, 0);
            const grad = octx.createRadialGradient(w * 0.5, h * 0.45, w * 0.08, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
            grad.addColorStop(0, '#FBF7F0');
            grad.addColorStop(0.65, '#F2EAE0');
            grad.addColorStop(1, '#E6DCCF');
            octx.fillStyle = grad;
            octx.fillRect(0, 0, w, h);

            // 은은한 공예 커팅 매트 도트 격자
            octx.fillStyle = 'rgba(130, 112, 92, 0.11)';
            const step = 28;
            for (let y = step; y < h; y += step) {
              for (let x = step; x < w; x += step) {
                octx.fillRect(x - 0.75, y - 0.75, 1.5, 1.5);
              }
            }
            deskCache = off;
            deskCacheKey = key;
          }
        }
      }
      if (deskCache && ctx.drawImage) {
        ctx.drawImage(deskCache, 0, 0, w, h);
        return;
      }
      const grad = ctx.createRadialGradient(w * 0.5, h * 0.45, w * 0.08, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
      grad.addColorStop(0, '#FBF7F0');
      grad.addColorStop(0.65, '#F2EAE0');
      grad.addColorStop(1, '#E6DCCF');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    /**
     * Layer 1: 작업대 접촉 앰비언트 그림자
     */
    function drawTableShadow(polys) {
      if (!polys.length) return;
      ctx.save();
      ctx.shadowColor = 'rgba(54, 40, 26, 0.18)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetX = 3;
      ctx.shadowOffsetY = 9;
      ctx.fillStyle = 'rgba(54, 40, 26, 0.08)';
      ctx.beginPath();
      polys.forEach(function (pts) {
        if (!pts.length) return;
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.closePath();
      });
      ctx.fill();
      ctx.restore();
    }

    /**
     * Layer 3: 들려 있는 플랩의 실시간 투사 그림자 (단일 블러 버킷 최적화)
     * — 면적×리프트 가중 평균으로 스트립 분할·진입/이탈 시 프레임별 뜀 제거
     */
    function drawCastShadows(shadows) {
      if (!shadows || !shadows.length) return;
      let sumW = 0, sumBlurW = 0, sumAlphaW = 0;
      for (let i = 0; i < shadows.length; i++) {
        const s = shadows[i];
        const w = (typeof s.weight === 'number' && s.weight > 0) ? s.weight : 1;
        sumW += w;
        sumBlurW += s.blurPx * w;
        sumAlphaW += s.alpha * w;
      }
      if (sumW <= 0) return;
      const avgBlur = sumBlurW / sumW;
      const avgAlpha = sumAlphaW / sumW;
      if (avgAlpha < 0.002) return;

      ctx.save();
      ctx.shadowColor = 'rgba(42, 30, 18, ' + avgAlpha.toFixed(3) + ')';
      ctx.shadowBlur = avgBlur;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
      ctx.fillStyle = 'rgba(42, 30, 18, ' + (avgAlpha * 0.65).toFixed(3) + ')';
      ctx.beginPath();
      shadows.forEach(function (s) {
        const pts = s.points;
        if (!pts.length) return;
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.closePath();
      });
      ctx.fill();
      ctx.restore();
    }

    /**
     * Layer 2: 개별 종이 면/곡면 스트립 렌더링
     */
    function drawPaperPolygon(poly, paper, paperW, paperH) {
      const pts = poly.points;
      if (pts.length < 3) return;
      const isStrip = poly.stripIndex !== undefined;

      // 2-a. 상층 겹 미세 접촉 그림자 (겹 구분 명확화 — 폴리곤별 shadowBlur 제거로 데스크톱 Chrome 프레임 저하 방지)
      if (!isStrip && poly.stackRank > 0 && !poly.isMovingFlap) {
        ctx.save();
        ctx.fillStyle = 'rgba(48, 36, 24, 0.11)';
        ctx.beginPath();
        ctx.moveTo(pts[0].x + 0.8, pts[0].y + 1.8);
        for (let i = 1; i < pts.length; i++) {
          ctx.lineTo(pts[i].x + 0.8, pts[i].y + 1.8);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // 2-b. 텍스처 클리핑 + UV 아핀 매핑
      ctx.save();
      tracePoly(ctx, pts);
      ctx.clip();

      const tex = getTexture(paper, poly.showingFront);
      const affine = tex ? solveTextureAffine(pts, paperW, paperH) : null;
      if (tex && affine && ctx.drawImage) {
        ctx.save();
        ctx.transform(affine[0], affine[1], affine[2], affine[3], affine[4], affine[5]);
        ctx.drawImage(tex, 0, 0, TEX_SIZE, TEX_SIZE);
        ctx.restore();
      } else {
        ctx.fillStyle = poly.showingFront ? paper.front : paper.back;
        ctx.fill();
      }

      // 2-c. Lambert + Specular 음영 오버레이
      if (poly.shade < 0.995) {
        const darkAlpha = Math.min(0.45, (1 - poly.shade) * 0.72);
        ctx.fillStyle = 'rgba(32, 23, 16, ' + darkAlpha.toFixed(3) + ')';
        ctx.fill();
      } else if (poly.shade > 1.005) {
        const lightAlpha = Math.min(0.24, (poly.shade - 1) * 0.65);
        ctx.fillStyle = 'rgba(255, 252, 244, ' + lightAlpha.toFixed(3) + ')';
        ctx.fill();
      }

      // 2-d. 접는 골짜기 AO (주름선 인접 스트립)
      if (poly.creaseAO > 0.01 && (!isStrip || poly.stripIndex === 0)) {
        ctx.fillStyle = 'rgba(36, 26, 18, ' + (poly.creaseAO * 0.45).toFixed(3) + ')';
        ctx.fill();
      }

      // 2-e. 영구 주름선(Crease Memory): 오목/볼록 명암 쌍선
      if (poly.creases && poly.creases.length) {
        poly.creases.forEach(function (c) {
          const dx = c.x2 - c.x1;
          const dy = c.y2 - c.y1;
          const l = Math.hypot(dx, dy) || 1;
          const nx = (-dy / l) * 0.85;
          const ny = (dx / l) * 0.85;
          const inv = c.kind === 'mountain' ? -1 : 1;

          ctx.lineWidth = 0.9;
          ctx.strokeStyle = 'rgba(42, 30, 20, 0.16)';
          ctx.beginPath();
          ctx.moveTo(c.x1 + nx * inv, c.y1 + ny * inv);
          ctx.lineTo(c.x2 + nx * inv, c.y2 + ny * inv);
          ctx.stroke();

          ctx.strokeStyle = 'rgba(255, 253, 246, 0.34)';
          ctx.beginPath();
          ctx.moveTo(c.x1 - nx * inv, c.y1 - ny * inv);
          ctx.lineTo(c.x2 - nx * inv, c.y2 - ny * inv);
          ctx.stroke();
        });
      }

      ctx.restore();

      // 2-f. 서브픽셀 틈새 방지(곡면 스트립) vs 종이 절단면 펄프 림(일반 면)
      if (isStrip) {
        ctx.save();
        tracePoly(ctx, pts);
        ctx.lineWidth = 0.65;
        ctx.strokeStyle = poly.showingFront ? paper.front : paper.back;
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.save();
        tracePoly(ctx, pts);
        ctx.lineWidth = 1.0;
        ctx.strokeStyle = 'rgba(255, 252, 245, 0.55)';
        ctx.stroke();
        ctx.lineWidth = 0.65;
        ctx.strokeStyle = 'rgba(72, 56, 42, 0.17)';
        ctx.stroke();
        ctx.restore();
      }
    }

    /**
     * Layer 4: 주름 확정 "손톱 다림질 빛 스윕(Crease Ironing Glow)"
     */
    function drawIroningGlow(lines, p) {
      if (!lines.length || p <= 0 || p >= 1) return;
      const alpha = Math.sin(Math.PI * p);
      ctx.save();
      ctx.lineCap = 'round';
      lines.forEach(function (seg) {
        const ax = seg.a.x, ay = seg.a.y;
        const bx = seg.b.x, by = seg.b.y;
        const t0 = Math.max(0, p - 0.22);
        const t1 = Math.min(1, p + 0.08);
        const x0 = ax + (bx - ax) * t0;
        const y0 = ay + (by - ay) * t0;
        const x1 = ax + (bx - ax) * t1;
        const y1 = ay + (by - ay) * t1;

        ctx.strokeStyle = 'rgba(255, 246, 205, ' + (alpha * 0.85).toFixed(3) + ')';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();

        ctx.fillStyle = 'rgba(255, 255, 255, ' + alpha.toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(x1, y1, 3.2, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();
    }

    /**
     * 프레임 렌더링 엔트리 포인트
     */
    function render(scene, paper, fxOpts) {
      const p = paper || { id: 'coral', front: '#F27D72', back: '#FAF5EB', pattern: 'solid' };
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Layer 0: 공예 작업대
      drawCraftDesk(scene.width, scene.height);

      // Layer 0.5: 완성 놀이 배경 무대 (도안별 절차 합성)
      if (fxOpts && fxOpts.fx && fxOpts.actionId) {
        fxOpts.fx.drawBackdrop(ctx, scene.width, scene.height, fxOpts.actionId, fxOpts.phase, fxOpts.reducedMotion);
      }

      // Layer 1: 작업대 접촉 그림자
      drawTableShadow(scene.tableShadowPolys);

      // Layer 2 & 3: 바탕 면 → 실시간 투사 그림자 → 들린 이동 플랩 순으로 자연 합성
      // (turnOver은 전체 종이가 뒤집히므로 책상 위·모든 종이 아래에 그림자)
      const hasCastShadows = Boolean(scene.castShadows && scene.castShadows.length);
      let shadowsDrawn = false;
      if (hasCastShadows && scene.shadowUnderPaper) {
        drawCastShadows(scene.castShadows);
        shadowsDrawn = true;
      }
      for (let i = 0; i < scene.polygons.length; i++) {
        const poly = scene.polygons[i];
        if (!shadowsDrawn && hasCastShadows && (poly.layerBucket > 0 || poly.isMovingFlap)) {
          drawCastShadows(scene.castShadows);
          shadowsDrawn = true;
        }
        drawPaperPolygon(poly, p, scene.paperWidth, scene.paperHeight);
      }
      // 루프 후 fallback 없음: 그림자는 자기를 드리운 이동 플랩 앞에 그려져야 하므로
      // 모든 종이 면 위에 얹힐 물리적 이유가 없음(그림자 원천 면은 항상 isMovingFlap).

      // Layer 4: 다림질 확정 빛 스윕
      if (scene.ironingProgress > 0 && scene.ironingLines.length) {
        drawIroningGlow(scene.ironingLines, scene.ironingProgress);
      }

      // Layer 4.5: 완성 놀이 전경 (바람선·파동·반짝임·물방울)
      if (fxOpts && fxOpts.fx && fxOpts.actionId) {
        fxOpts.fx.drawForeground(ctx, scene.width, scene.height, fxOpts.actionId, fxOpts.phase, fxOpts.reducedMotion);
      }

      ctx.restore();
    }

    return {
      resize: resize,
      render: render,
      clearTextureCache: function () { texCache.clear(); }
    };
  }

  return {
    TEX_SIZE: TEX_SIZE,
    createRenderer: createRenderer,
    solveTextureAffine: solveTextureAffine
  };
});