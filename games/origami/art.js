/*
 * Origami SVG artwork builders.
 * Pure string builders (no DOM) so the same code runs in the browser and in
 * Node contract tests. Every step scene is split into a static base and a
 * moving flap group; the controller collapses the flap toward the centre
 * line with flapTransform() while the child drags or taps.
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
  if (!Core) throw new Error('OrigamiCore must be loaded before art.js');

  const VIEWBOX = '0 0 360 360';
  const CENTER = Object.freeze({ x: 180, y: 180 });
  const PAPER = Object.freeze({ x: 70, y: 70, size: 220 });

  function rect(x, y, width, height, fill, extra) {
    return `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${fill}"${extra || ''}/>`;
  }

  function poly(points, fill, extra) {
    return `<polygon points="${points}" fill="${fill}"${extra || ''}/>`;
  }

  function path(d, fill, extra) {
    return `<path d="${d}" fill="${fill}"${extra || ''}/>`;
  }

  function line(x1, y1, x2, y2, extra) {
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"${extra || ''}/>`;
  }

  function circle(cx, cy, r, fill, extra) {
    return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"${extra || ''}/>`;
  }

  /* Transform that collapses the flap toward the centre line. */
  function flapTransform(foldMode, scale) {
    const s = Number(scale);
    if (!Number.isFinite(s) || s >= 1) return '';
    const clamped = Math.max(0, s);
    const horizontal = foldMode === 'h-bottom' || foldMode === 'h-top';
    const sx = horizontal ? 1 : clamped;
    const sy = horizontal ? clamped : 1;
    return `translate(${CENTER.x} ${CENTER.y}) scale(${sx} ${sy}) translate(${-CENTER.x} ${-CENTER.y})`;
  }

  function guideFor(directionName, foldMode) {
    const direction = Core.DIRECTIONS[directionName] || Core.DIRECTIONS.up;
    const tipX = CENTER.x + direction.x * 92;
    const tipY = CENTER.y + direction.y * 92;
    const baseX = CENTER.x + direction.x * 60;
    const baseY = CENTER.y + direction.y * 60;
    const perpX = -direction.y;
    const perpY = direction.x;
    const head = [
      `${tipX},${tipY}`,
      `${baseX + perpX * 15},${baseY + perpY * 15}`,
      `${baseX - perpX * 15},${baseY - perpY * 15}`,
    ].join(' ');
    const vertical = foldMode === 'v-left' || foldMode === 'v-right' || foldMode === 'v-both';
    const foldLine = vertical
      ? line(CENTER.x, 84, CENTER.x, 276, ' stroke-dasharray="9 10" opacity=".65"')
      : line(84, CENTER.y, 276, CENTER.y, ' stroke-dasharray="9 10" opacity=".65"');
    return `<g class="fold-guide" fill="none" stroke="#e76f51" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">${foldLine}${line(CENTER.x, CENTER.y, tipX, tipY)}${poly(head, '#e76f51', ' stroke="none"')}</g>`;
  }

  function defsFor(model, uid) {
    return `<defs>`
      + `<linearGradient id="paper-${uid}" x1="0" y1="0" x2="1" y2="1">`
      + `<stop offset="0" stop-color="${model.light}"/>`
      + `<stop offset="1" stop-color="${model.color}"/>`
      + `</linearGradient>`
      + `<linearGradient id="flap-${uid}" x1="0" y1="0" x2="0" y2="1">`
      + `<stop offset="0" stop-color="${model.color}"/>`
      + `<stop offset="1" stop-color="${model.dark}"/>`
      + `</linearGradient>`
      + `<linearGradient id="accent-${uid}" x1="0" y1="0" x2="1" y2="1">`
      + `<stop offset="0" stop-color="${model.accent}"/>`
      + `<stop offset="1" stop-color="${model.color}"/>`
      + `</linearGradient>`
      + `</defs>`;
  }

  function creaseLine(x1, y1, x2, y2) {
    return line(x1, y1, x2, y2, ' stroke="#ffffff" stroke-width="3" stroke-dasharray="7 8" opacity=".6" stroke-linecap="round"');
  }

  /* Scene: { base, flap, flapMode, creases } — flap may be '' (final art). */
  function boatScene(stepIndex, paper, flapFill, stroke) {
    const edge = ` stroke="${stroke}" stroke-width="5" stroke-linejoin="round"`;
    if (stepIndex === 0) {
      return {
        base: rect(70, 70, 220, 110, paper, edge),
        flap: rect(70, 180, 220, 110, flapFill, edge),
        flapMode: 'h-bottom',
        creases: creaseLine(70, 180, 290, 180) + creaseLine(180, 70, 180, 290),
      };
    }
    if (stepIndex === 1) {
      return {
        base: poly('180,70 290,180 70,180', paper, edge),
        flap: poly('70,70 180,70 70,180', flapFill, edge) + poly('290,70 180,70 290,180', flapFill, edge),
        flapMode: 'v-both',
        creases: creaseLine(180, 70, 180, 180),
      };
    }
    if (stepIndex === 2) {
      return {
        base: poly('180,70 290,180 70,180', paper, edge),
        flap: poly('70,180 290,180 180,255', flapFill, edge),
        flapMode: 'h-bottom',
        creases: creaseLine(70, 180, 290, 180),
      };
    }
    if (stepIndex === 3) {
      return {
        base: path('M70 215H290L250 270H110Z', paper, edge)
          + poly('180,85 180,215 115,215', paper, edge),
        flap: poly('180,85 180,215 255,215', flapFill, edge),
        flapMode: 'v-right',
        creases: creaseLine(180, 85, 180, 215),
      };
    }
    return {
      base: path('M70 215H290L250 270H110Z', paper, edge)
        + poly('180,85 180,215 115,215', paper, edge)
        + poly('180,85 180,215 255,215', `url(#accent-UID)`, edge)
        + line(180, 85, 180, 215, ` stroke="${stroke}" stroke-width="4" stroke-linecap="round"`)
        + circle(285, 95, 20, `url(#accent-UID)`, ` stroke="${stroke}" stroke-width="4"`)
        + path('M48 298Q105 274 162 298T276 298T340 298', 'none', ' stroke="#62c4e8" stroke-width="7" stroke-linecap="round" opacity=".7"'),
      flap: '',
      flapMode: '',
      creases: '',
    };
  }

  function craneScene(stepIndex, paper, flapFill, stroke) {
    const edge = ` stroke="${stroke}" stroke-width="5" stroke-linejoin="round"`;
    if (stepIndex === 0) {
      return {
        base: poly('70,70 290,70 70,290', paper, edge),
        flap: poly('290,70 290,290 70,290', flapFill, edge),
        flapMode: 'v-right',
        creases: creaseLine(70, 290, 290, 70),
      };
    }
    if (stepIndex === 1) {
      return {
        base: poly('180,70 290,180 180,290 70,180', paper, edge),
        flap: poly('70,70 180,70 70,180', flapFill, edge) + poly('290,70 180,70 290,180', flapFill, edge),
        flapMode: 'v-both',
        creases: creaseLine(180, 70, 180, 290),
      };
    }
    if (stepIndex === 2) {
      return {
        base: poly('180,115 255,180 180,250 105,180', paper, edge),
        flap: poly('180,70 255,180 105,180', flapFill, edge),
        flapMode: 'h-top',
        creases: creaseLine(105, 180, 255, 180),
      };
    }
    if (stepIndex === 3) {
      return {
        base: poly('180,170 250,220 180,270 110,220', paper, edge),
        flap: poly('180,170 300,105 250,220', flapFill, edge),
        flapMode: 'v-right',
        creases: creaseLine(180, 170, 250, 220),
      };
    }
    return {
      base: poly('180,170 250,220 180,270 110,220', paper, edge)
        + poly('180,170 60,105 110,220', paper, edge)
        + poly('180,170 300,105 250,220', `url(#accent-UID)`, edge)
        + path('M180 170L125 95L150 175', paper, edge)
        + circle(125, 95, 9, stroke, '')
        + line(180, 170, 180, 270, ` stroke="${stroke}" stroke-width="4" stroke-linecap="round"`),
      flap: '',
      flapMode: '',
      creases: '',
    };
  }

  function planeScene(stepIndex, paper, flapFill, stroke) {
    const edge = ` stroke="${stroke}" stroke-width="5" stroke-linejoin="round"`;
    if (stepIndex === 0) {
      return {
        base: rect(70, 70, 220, 110, paper, edge),
        flap: rect(70, 180, 220, 110, flapFill, edge),
        flapMode: 'h-bottom',
        creases: creaseLine(70, 180, 290, 180) + creaseLine(180, 70, 180, 290),
      };
    }
    if (stepIndex === 1) {
      return {
        base: poly('180,70 290,180 70,180', paper, edge),
        flap: poly('70,70 180,70 70,180', flapFill, edge) + poly('290,70 180,70 290,180', flapFill, edge),
        flapMode: 'h-top',
        creases: creaseLine(180, 70, 180, 180),
      };
    }
    if (stepIndex === 2) {
      return {
        base: poly('180,70 250,180 110,180', paper, edge),
        flap: rect(70, 70, 60, 110, flapFill, edge) + rect(230, 70, 60, 110, flapFill, edge),
        flapMode: 'v-both',
        creases: creaseLine(180, 70, 180, 180),
      };
    }
    if (stepIndex === 3) {
      return {
        base: poly('180,70 215,180 180,230 145,180', paper, edge),
        flap: poly('180,70 290,180 215,180', flapFill, edge),
        flapMode: 'v-right',
        creases: creaseLine(180, 70, 215, 180),
      };
    }
    return {
      base: poly('180,70 215,180 180,230 145,180', paper, edge)
        + poly('180,70 290,180 215,180', `url(#accent-UID)`, edge)
        + poly('180,70 70,180 145,180', paper, edge)
        + poly('180,70 205,35 192,95', flapFill, edge)
        + circle(180, 150, 8, `url(#accent-UID)`, ` stroke="${stroke}" stroke-width="3"`)
        + path('M60 250H130M45 275H105', 'none', ` stroke="${stroke}" stroke-width="5" stroke-linecap="round" opacity=".45"`),
      flap: '',
      flapMode: '',
      creases: '',
    };
  }

  const SCENE_BUILDERS = Object.freeze({
    boat: boatScene,
    crane: craneScene,
    plane: planeScene,
  });

  function buildScene(model, stepIndex, uid) {
    const builder = SCENE_BUILDERS[model.id];
    const paper = `url(#paper-${uid})`;
    const flapFill = `url(#flap-${uid})`;
    const scene = builder(stepIndex, paper, flapFill, model.dark);
    return {
      base: scene.base.replaceAll('UID', uid),
      flap: scene.flap.replaceAll('UID', uid),
      flapMode: scene.flapMode,
      creases: scene.creases,
    };
  }

  function paperArt(modelId, stepIndex, options) {
    const model = Core.getModel(modelId);
    if (!model) return '';
    const opts = options || {};
    const index = Math.max(0, Math.min(Number(stepIndex) || 0, model.steps.length));
    const uid = String(opts.uid || `${model.id}-${index}`);
    const scene = buildScene(model, index, uid);
    const isFinal = index >= model.steps.length;
    const step = isFinal ? null : model.steps[index];
    const showGuide = opts.guide !== false && step;
    const guide = showGuide ? guideFor(step.direction, scene.flapMode) : '';
    const flapGroup = scene.flap
      ? `<g class="flap" data-flap-mode="${scene.flapMode}">${scene.flap}</g>`
        + `<clipPath id="clip-${uid}">${scene.flap}</clipPath>`
        + rect(PAPER.x, PAPER.y, PAPER.size, PAPER.size, '#000000', ` class="flap-shade" clip-path="url(#clip-${uid})" opacity="0"`)
      : '';
    return `<svg class="origami-art" viewBox="${VIEWBOX}" aria-hidden="true" focusable="false">`
      + defsFor(model, uid)
      + `<ellipse cx="180" cy="306" rx="112" ry="16" fill="${model.dark}" opacity=".10"/>`
      + `<g class="paper-shape">${scene.base}</g>`
      + flapGroup
      + `<g class="creases">${scene.creases}</g>`
      + guide
      + `</svg>`;
  }

  function finalArt(modelId, options) {
    const model = Core.getModel(modelId);
    if (!model) return '';
    return paperArt(modelId, model.steps.length, { ...(options || {}), guide: false });
  }

  return Object.freeze({
    VIEWBOX,
    CENTER,
    PAPER,
    flapTransform,
    guideFor,
    paperArt,
    finalArt,
  });
});
