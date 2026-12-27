/**
 * games/origami/art.js
 * 1) Canvas 2D 위 초선명 요시자와-랜들렛 SVG 가이드 오버레이 (드래그 중 innerHTML 미사용)
 * 2) 도안 카드 썸네일·미니 필름스트립·계약 테스트 호환용 DOM 없는 정적 SVG 문자열 생성기
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./scene.js'));
  } else {
    root.OrigamiArt = factory(root.OrigamiScene);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (S) {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';

  function fmt(n) { return (Math.round(n * 100) / 100).toString(); }

  function polyPointsAttr(pts) {
    return pts.map(function (p) { return fmt(p.x) + ',' + fmt(p.y); }).join(' ');
  }

  function arrowPathD(arrow) {
    if (arrow.kind === 'turnOver') {
      return 'M ' + fmt(arrow.start.x) + ' ' + fmt(arrow.start.y) +
        ' C ' + fmt(arrow.ctrl1.x) + ' ' + fmt(arrow.ctrl1.y) +
        ' ' + fmt(arrow.ctrl2.x) + ' ' + fmt(arrow.ctrl2.y) +
        ' ' + fmt(arrow.end.x) + ' ' + fmt(arrow.end.y);
    }
    return 'M ' + fmt(arrow.start.x) + ' ' + fmt(arrow.start.y) +
      ' Q ' + fmt(arrow.ctrl.x) + ' ' + fmt(arrow.ctrl.y) +
      ' ' + fmt(arrow.end.x) + ' ' + fmt(arrow.end.y);
  }

  function creaseStyle(kind) {
    if (kind === 'mountain') {
      return { stroke: '#3B4D6B', dash: '10 4 2 4', width: 2.2 };
    }
    if (kind === 'crease') {
      return { stroke: '#5C6F8C', dash: '6 5', width: 2.0 };
    }
    return { stroke: '#2F4858', dash: '8 6', width: 2.4 };
  }

  function arrowStyle(kind) {
    if (kind === 'mountain') {
      return { stroke: '#3B4D6B', width: '3.0', dash: '5 4', markerEnd: 'url(#ori-head-hollow)', markerStart: '', cls: '' };
    }
    if (kind === 'crease') {
      return { stroke: '#2F6F8F', width: '3.0', dash: '', markerEnd: 'url(#ori-head-solid)', markerStart: 'url(#ori-head-start)', cls: '' };
    }
    if (kind === 'rotate') {
      return { stroke: '#D96B43', width: '4.4', dash: '', markerEnd: 'url(#ori-head-rotate)', markerStart: '', cls: '' };
    }
    if (kind === 'rotateInner') {
      return { stroke: '#E88A5A', width: '2.2', dash: '6 5', markerEnd: 'url(#ori-head-rotate-sm)', markerStart: '', cls: 'ori-arrow-flow' };
    }
    if (kind === 'turnOver') {
      return { stroke: '#D96B43', width: '3.0', dash: '', markerEnd: 'url(#ori-head-accent)', markerStart: '', cls: '' };
    }
    return { stroke: '#D96B43', width: '3.0', dash: '', markerEnd: 'url(#ori-head-accent)', markerStart: '', cls: '' };
  }

  function svgDefsMarkup() {
    return [
      '<defs>',
      '  <marker id="ori-head-accent" viewBox="0 0 12 12" refX="9" refY="6" markerWidth="9" markerHeight="9" orient="auto">',
      '    <path d="M 1.5 1.5 L 10.5 6 L 1.5 10.5 Q 3.8 6 1.5 1.5 Z" fill="#D96B43"/>',
      '  </marker>',
      '  <marker id="ori-head-rotate" viewBox="0 0 14 14" refX="10.5" refY="7" markerWidth="12" markerHeight="12" orient="auto">',
      '    <path d="M 1.5 1.5 L 12.5 7 L 1.5 12.5 Q 4.4 7 1.5 1.5 Z" fill="#D96B43"/>',
      '  </marker>',
      '  <marker id="ori-head-rotate-sm" viewBox="0 0 12 12" refX="9" refY="6" markerWidth="7" markerHeight="7" orient="auto">',
      '    <path d="M 1.5 1.5 L 10.5 6 L 1.5 10.5 Q 3.8 6 1.5 1.5 Z" fill="#E88A5A"/>',
      '  </marker>',
      '  <marker id="ori-head-solid" viewBox="0 0 12 12" refX="9" refY="6" markerWidth="9" markerHeight="9" orient="auto">',
      '    <path d="M 1.5 1.5 L 10.5 6 L 1.5 10.5 Q 3.8 6 1.5 1.5 Z" fill="#2F6F8F"/>',
      '  </marker>',
      '  <marker id="ori-head-start" viewBox="0 0 12 12" refX="3" refY="6" markerWidth="8" markerHeight="8" orient="auto">',
      '    <path d="M 10.5 1.5 L 1.5 6 L 10.5 10.5 Q 8.2 6 10.5 1.5 Z" fill="#2F6F8F"/>',
      '  </marker>',
      '  <marker id="ori-head-hollow" viewBox="0 0 12 12" refX="9" refY="6" markerWidth="9" markerHeight="9" orient="auto">',
      '    <path d="M 1.5 1.5 L 10.5 6 L 1.5 10.5 Z" fill="#FFFDF9" stroke="#3B4D6B" stroke-width="1.6"/>',
      '  </marker>',
      '</defs>'
    ].join('\n');
  }

  // --- 1. 실시간 가이드 오버레이 컨트롤러 (DOM 요소 풀링, innerHTML 재작성 없음) ---

  function createGuideOverlay(svgEl) {
    svgEl.setAttribute('xmlns', SVG_NS);
    svgEl.innerHTML = svgDefsMarkup() +
      '<g data-layer="ghosts"></g>' +
      '<g data-layer="creases"></g>' +
      '<g data-layer="targets"></g>' +
      '<g data-layer="arrows"></g>' +
      '<g data-layer="label-bg"></g>' +
      '<g data-layer="label-txt"></g>';

    const gGhosts = svgEl.querySelector('[data-layer="ghosts"]');
    const gCreases = svgEl.querySelector('[data-layer="creases"]');
    const gTargets = svgEl.querySelector('[data-layer="targets"]');
    const gArrows = svgEl.querySelector('[data-layer="arrows"]');
    const gLabelBg = svgEl.querySelector('[data-layer="label-bg"]');
    const gLabelTxt = svgEl.querySelector('[data-layer="label-txt"]');

    function syncPool(parent, tag, count) {
      while (parent.children.length < count) {
        parent.appendChild(document.createElementNS(SVG_NS, tag));
      }
      for (let i = 0; i < parent.children.length; i++) {
        parent.children[i].style.display = i < count ? '' : 'none';
      }
      return parent.children;
    }

    function update(scene) {
      svgEl.setAttribute('viewBox', '0 0 ' + scene.width + ' ' + scene.height);
      const guides = scene.guides;
      const op = guides ? guides.opacity : 0;
      const opStr = fmt(op);

      gGhosts.setAttribute('opacity', opStr);
      gCreases.setAttribute('opacity', opStr);
      gTargets.setAttribute('opacity', opStr);
      gArrows.setAttribute('opacity', opStr);
      gLabelBg.setAttribute('opacity', opStr);
      gLabelTxt.setAttribute('opacity', opStr);

      if (!guides || op <= 0.005) {
        syncPool(gGhosts, 'polygon', 0);
        syncPool(gCreases, 'line', 0);
        syncPool(gTargets, 'circle', 0);
        syncPool(gArrows, 'path', 0);
        syncPool(gLabelBg, 'rect', 0);
        syncPool(gLabelTxt, 'text', 0);
        return;
      }

      // 유령 착지 윤곽
      const ghostEls = syncPool(gGhosts, 'polygon', guides.ghosts.length);
      for (let i = 0; i < guides.ghosts.length; i++) {
        const g = guides.ghosts[i];
        const el = ghostEls[i];
        el.setAttribute('points', polyPointsAttr(g.points));
        el.setAttribute('fill', g.kind === 'mountain' ? 'rgba(59,77,107,0.06)' : 'rgba(217,107,67,0.09)');
        el.setAttribute('stroke', g.kind === 'mountain' ? '#3B4D6B' : '#D96B43');
        el.setAttribute('stroke-width', '1.4');
        el.setAttribute('stroke-dasharray', '4 4');
      }

      // 주름 안내선 (요시자와 파선 / 일점쇄선)
      const creaseEls = syncPool(gCreases, 'line', guides.creaseSegments.length);
      for (let i = 0; i < guides.creaseSegments.length; i++) {
        const seg = guides.creaseSegments[i];
        const st = creaseStyle(seg.kind);
        const el = creaseEls[i];
        el.setAttribute('x1', fmt(seg.a.x));
        el.setAttribute('y1', fmt(seg.a.y));
        el.setAttribute('x2', fmt(seg.b.x));
        el.setAttribute('y2', fmt(seg.b.y));
        el.setAttribute('stroke', st.stroke);
        el.setAttribute('stroke-width', String(st.width));
        el.setAttribute('stroke-dasharray', st.dash);
        el.setAttribute('stroke-linecap', 'round');
      }

      // 착지 타깃 링
      const targetEls = syncPool(gTargets, 'circle', guides.targets.length);
      for (let i = 0; i < guides.targets.length; i++) {
        const pt = guides.targets[i];
        const el = targetEls[i];
        el.setAttribute('cx', fmt(pt.x));
        el.setAttribute('cy', fmt(pt.y));
        el.setAttribute('r', '7.5');
        el.setAttribute('fill', 'rgba(217,107,67,0.16)');
        el.setAttribute('stroke', '#D96B43');
        el.setAttribute('stroke-width', '1.8');
      }

      // 3D 아치 곡선 화살표
      const arrowEls = syncPool(gArrows, 'path', guides.arrows.length);
      for (let i = 0; i < guides.arrows.length; i++) {
        const ar = guides.arrows[i];
        const st = arrowStyle(ar.kind);
        const el = arrowEls[i];
        el.setAttribute('d', arrowPathD(ar));
        el.setAttribute('fill', 'none');
        el.setAttribute('stroke', st.stroke);
        el.setAttribute('stroke-width', st.width);
        el.setAttribute('stroke-linecap', 'round');
        if (st.dash) el.setAttribute('stroke-dasharray', st.dash);
        else el.removeAttribute('stroke-dasharray');
        el.setAttribute('marker-end', st.markerEnd);
        if (st.markerStart) el.setAttribute('marker-start', st.markerStart);
        else el.removeAttribute('marker-start');
        if (st.cls) el.setAttribute('class', st.cls);
        else el.removeAttribute('class');
      }

      // 방향·각도 피드 라벨 (회전 단계)
      const labels = guides.labels || [];
      const bgEls = syncPool(gLabelBg, 'rect', labels.length);
      const txtEls = syncPool(gLabelTxt, 'text', labels.length);
      for (let i = 0; i < labels.length; i++) {
        const lb = labels[i];
        if (!Number.isFinite(lb.x) || !Number.isFinite(lb.y)) continue;
        const text = String(lb.text || '');
        const w = Math.max(58, text.length * 10 + 18);
        const h = 26;
        const bg = bgEls[i];
        bg.setAttribute('x', (lb.x - w / 2).toFixed(1));
        bg.setAttribute('y', (lb.y - h / 2).toFixed(1));
        bg.setAttribute('width', w.toFixed(1));
        bg.setAttribute('height', h.toFixed(1));
        bg.setAttribute('rx', '13');
        bg.setAttribute('fill', '#FFFDF9');
        bg.setAttribute('stroke', '#D96B43');
        bg.setAttribute('stroke-width', '2');

        const tx = txtEls[i];
        tx.setAttribute('x', lb.x.toFixed(1));
        tx.setAttribute('y', (lb.y + 0.5).toFixed(1));
        tx.setAttribute('fill', '#8C3A1E');
        tx.setAttribute('font-size', '14');
        tx.setAttribute('font-weight', '700');
        tx.setAttribute('text-anchor', 'middle');
        tx.setAttribute('dominant-baseline', 'central');
        tx.textContent = text;
      }
    }

    return { update: update };
  }

  // --- 2. DOM 없는 정적 SVG 문자열 익스포터 (카드 썸네일 / 전개도 / 계약 테스트) ---

  function escapeXml(str) {
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function shadeHex(hex, factor) {
    const clean = (hex || '#F27D72').replace('#', '');
    const num = parseInt(clean.length === 3
      ? clean.split('').map(function (c) { return c + c; }).join('')
      : clean, 16);
    const r = Math.max(0, Math.min(255, Math.round(((num >> 16) & 255) * factor)));
    const g = Math.max(0, Math.min(255, Math.round(((num >> 8) & 255) * factor)));
    const b = Math.max(0, Math.min(255, Math.round((num & 255) * factor)));
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  function renderStaticSVG(scene, paper, opts) {
    const o = opts || {};
    const p = paper || { front: '#F27D72', back: '#FAF5EB' };
    const out = [
      '<svg xmlns="' + SVG_NS + '" viewBox="0 0 ' + scene.width + ' ' + scene.height + '" role="img">',
      svgDefsMarkup()
    ];

    if (o.includeBackground) {
      out.push('<rect width="' + scene.width + '" height="' + scene.height + '" fill="#F6EFE6" rx="16"/>');
    }

    // 종이 면 + 영구 주름선
    out.push('<g data-layer="paper">');
    scene.polygons.forEach(function (poly) {
      const baseHex = poly.showingFront ? p.front : p.back;
      const fill = shadeHex(baseHex, poly.shade);
      out.push(
        '<polygon points="' + polyPointsAttr(poly.points) + '" ' +
        'fill="' + fill + '" stroke="rgba(72,56,42,0.22)" stroke-width="0.9" stroke-linejoin="round"/>'
      );
      if (poly.creases && poly.creases.length) {
        poly.creases.forEach(function (c) {
          out.push(
            '<line x1="' + fmt(c.x1) + '" y1="' + fmt(c.y1) +
            '" x2="' + fmt(c.x2) + '" y2="' + fmt(c.y2) +
            '" stroke="rgba(42,30,20,0.22)" stroke-width="0.9"/>'
          );
        });
      }
    });
    out.push('</g>');

    // 요시자와 가이드 오버레이
    const guides = scene.guides;
    if (guides && guides.opacity > 0.005) {
      out.push('<g data-layer="guides" opacity="' + fmt(guides.opacity) + '">');
      guides.ghosts.forEach(function (g) {
        out.push(
          '<polygon points="' + polyPointsAttr(g.points) + '" fill="rgba(217,107,67,0.08)" ' +
          'stroke="#D96B43" stroke-width="1.3" stroke-dasharray="4 4"/>'
        );
      });
      guides.creaseSegments.forEach(function (seg) {
        const st = creaseStyle(seg.kind);
        out.push(
          '<line x1="' + fmt(seg.a.x) + '" y1="' + fmt(seg.a.y) +
          '" x2="' + fmt(seg.b.x) + '" y2="' + fmt(seg.b.y) +
          '" stroke="' + st.stroke + '" stroke-width="' + st.width +
          '" stroke-dasharray="' + st.dash + '" stroke-linecap="round"/>'
        );
      });
      guides.arrows.forEach(function (ar) {
        const st = arrowStyle(ar.kind);
        out.push(
          '<path d="' + arrowPathD(ar) + '" fill="none" stroke="' + st.stroke +
          '" stroke-width="' + st.width + '" stroke-linecap="round"' +
          (st.dash ? ' stroke-dasharray="' + st.dash + '"' : '') +
          (st.cls ? ' class="' + st.cls + '"' : '') +
          ' marker-end="' + st.markerEnd + '"' +
          (st.markerStart ? ' marker-start="' + st.markerStart + '"' : '') + '/>'
        );
      });
      // 방향·각도 피드 라벨 (회전 단계)
      const staticLabels = guides.labels || [];
      if (staticLabels.length) {
        out.push('<g data-layer="guide-labels">');
        for (let i = 0; i < staticLabels.length; i++) {
          const lb = staticLabels[i];
          if (!Number.isFinite(lb.x) || !Number.isFinite(lb.y)) continue;
          const text = String(lb.text || '');
          const w = Math.max(58, text.length * 10 + 18);
          const h = 26;
          out.push(
            '<rect x="' + (lb.x - w / 2).toFixed(1) + '" y="' + (lb.y - h / 2).toFixed(1) +
            '" width="' + w.toFixed(1) + '" height="' + h.toFixed(1) +
            '" rx="13" fill="#FFFDF9" stroke="#D96B43" stroke-width="2"/>'
          );
          out.push(
            '<text x="' + lb.x.toFixed(1) + '" y="' + (lb.y + 0.5).toFixed(1) +
            '" fill="#8C3A1E" font-size="14" font-weight="700" text-anchor="middle" dominant-baseline="central">' +
            escapeXml(text) + '</text>'
          );
        }
        out.push('</g>');
      }
      out.push('</g>');
    }

    out.push('</svg>');
    return out.join('\n');
  }

  /**
   * 기존 test_origami_art.py 편의 래퍼: 모델·단계·진행도로 바로 정적 SVG 반환
   */
  function renderStepSVG(model, stepIndex, progress, paper, opts) {
    const scene = S.buildScene(model, stepIndex, progress, opts);
    return renderStaticSVG(scene, paper, opts);
  }

  return {
    createGuideOverlay: createGuideOverlay,
    renderStaticSVG: renderStaticSVG,
    renderStepSVG: renderStepSVG
  };
});