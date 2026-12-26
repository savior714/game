/**
 * games/origami/core.js
 * 정통 종이접기 도안 데이터 + 색종이 팔레트 + v2 진행 저장/병합 계약
 * (DOM 없음, 브라우저·Node 양용)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./fold.js'));
  } else {
    root.OrigamiCore = factory(root.OrigamiFold);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (F) {
  'use strict';

  const SCHEMA_VERSION = 2;
  const STORAGE_KEY = 'aidengame.origami.progression';

  // --- 색종이 팔레트 (단색 6 + 절차 패턴 4) ---
  const PAPERS = [
    { id: 'coral',    name: '코랄 분홍', front: '#F27D72', back: '#FAF5EB', pattern: 'solid' },
    { id: 'sky',      name: '하늘 파랑', front: '#6CB8E6', back: '#FAF5EB', pattern: 'solid' },
    { id: 'mint',     name: '민트 연두', front: '#68C4A0', back: '#FAF5EB', pattern: 'solid' },
    { id: 'sun',      name: '개나리 노랑', front: '#F4C95D', back: '#FAF5EB', pattern: 'solid' },
    { id: 'lavender', name: '라벤더 보라', front: '#A88EE0', back: '#FAF5EB', pattern: 'solid' },
    { id: 'teal',     name: '바다 청록', front: '#4FA8B2', back: '#FAF5EB', pattern: 'solid' },
    { id: 'dots',     name: '땡땡이 분홍', front: '#F58F8E', back: '#FFF8F0', pattern: 'dots', accent: '#FFFDF9' },
    { id: 'stars',    name: '별빛 남색', front: '#5D79B8', back: '#FAF6ED', pattern: 'stars', accent: '#FCE38A' },
    { id: 'sunset',   name: '노을 그라데이션', front: '#F69A7B', back: '#FAF5EB', pattern: 'gradient', accent: '#F7D08A' },
    { id: 'hanji',    name: '전통 한지 격자', front: '#84B59F', back: '#F8F2E4', pattern: 'grid', accent: '#EBF4EE' }
  ];

  // --- 도안 1: 종이컵 (입문 ★☆☆, 전통 6단계, 마름모 시작) ---
  function buildCupModel() {
    const r = Math.SQRT1_2; // 0.70710678...
    const B = { x: 0, y: -r };
    const R = { x: r, y: 0 };
    const T = { x: 0, y: r };
    const L = { x: -r, y: 0 };
    // 컵 윗입구가 완벽한 수평선이 되는 전통 종이접기 공식: h = r(2 - √2)
    const h = r * (2 - Math.SQRT2);
    const pLeft = { x: -r + h, y: h };
    const pRight = { x: r - h, y: h };

    return {
      id: 'cup',
      name: '종이컵',
      difficulty: 1,
      difficultyLabel: '입문',
      defaultPaper: 'sky',
      paperAspect: 1,
      initialRotationDeg: 45,
      chapters: [
        { id: 0, title: '컵 모양 접기' },
        { id: 1, title: '윗입구 정리' }
      ],
      steps: [
        {
          id: 'cup-1',
          chapter: 0,
          title: '아래 꼭짓점을 위로 반 접어요',
          hint: '아래쪽 뾰족한 끝을 위쪽 끝에 딱 맞춰요',
          action: {
            type: 'valley',
            layerScope: 'all',
            crease: F.meet(B, T),
            sidePoint: B
          }
        },
        {
          id: 'cup-2',
          chapter: 0,
          title: '오른쪽 모서리를 왼쪽 빗변에 맞춰요',
          hint: '접힌 윗선이 수평이 되도록 오른쪽을 넘겨요',
          action: {
            type: 'valley',
            layerScope: 'all',
            crease: F.meet(R, pLeft),
            sidePoint: R
          }
        },
        {
          id: 'cup-3',
          chapter: 0,
          title: '왼쪽 모서리를 오른쪽에 포개 접어요',
          hint: '방금 생긴 오른쪽 꼭짓점에 맞춰 접어요',
          action: {
            type: 'valley',
            layerScope: 'all',
            crease: F.meet(L, pRight),
            sidePoint: L
          }
        },
        {
          id: 'cup-4',
          chapter: 1,
          title: '위쪽 앞 한 겹만 아래로 접어 내려요',
          hint: '두 겹 중 맨 앞에 있는 한 겹만 살며시 내려요',
          action: {
            type: 'valley',
            layerScope: 'top',
            crease: F.line(pLeft, pRight),
            sidePoint: T
          }
        },
        {
          id: 'cup-5',
          chapter: 1,
          title: '종이를 뒤집어요',
          hint: '반대쪽 뾰족한 끝도 접기 위해 종이를 뒤집어요',
          action: {
            type: 'turnOver',
            axis: 'y'
          }
        },
        {
          id: 'cup-6',
          chapter: 1,
          title: '남은 한 겹도 아래로 접어 내려요',
          hint: '앞쪽 한 겹을 아래로 내려 튼튼한 종이컵을 완성해요',
          action: {
            type: 'valley',
            layerScope: 'top',
            crease: F.line(pLeft, pRight),
            sidePoint: T
          }
        }
      ]
    };
  }

  // --- 도안 2: 정통 종이비행기 (초급 ★☆☆, A4 직사각형, 전통 8단계) ---
  function buildPlaneModel() {
    const hw = 0.5;
    const hh = Math.SQRT2 / 2;
    const TL = { x: -hw, y: hh };
    const TR = { x: hw, y: hh };
    const topMid = { x: 0, y: hh };
    const centerStop = { x: 0, y: hh - hw };
    const bodyGrip = 0.14; // 손잡이(동체) 꼬리 높이

    return {
      id: 'plane',
      name: '종이비행기',
      difficulty: 1,
      difficultyLabel: '초급',
      defaultPaper: 'coral',
      paperAspect: Math.SQRT2,
      initialRotationDeg: 0,
      chapters: [
        { id: 0, title: '뾰족한 앞부분' },
        { id: 1, title: '몸통과 날개' }
      ],
      steps: [
        {
          id: 'plane-1',
          chapter: 0,
          title: '세로 중심선 주름을 잡아요',
          hint: '반으로 접었다가 다시 펴서 가운데 안내선을 만들어요',
          action: {
            type: 'crease',
            layerScope: 'all',
            crease: F.meet(TR, TL),
            sidePoint: TR
          }
        },
        {
          id: 'plane-2',
          chapter: 0,
          title: '위 양쪽 모서리를 중심선에 맞춰 접어요',
          hint: '가운데 주름선에 맞춰 양쪽 삼각형을 접어요',
          action: {
            type: 'valley',
            layerScope: 'all',
            folds: [
              { crease: F.meet(TL, centerStop), sidePoint: TL },
              { crease: F.meet(TR, centerStop), sidePoint: TR }
            ]
          }
        },
        {
          id: 'plane-3',
          chapter: 0,
          title: '양쪽 빗변을 중심선에 한 번 더 접어요',
          hint: '비행기 앞부분이 더 날렵해지도록 좁게 접어요',
          action: {
            type: 'valley',
            layerScope: 'all',
            folds: [
              {
                crease: F.angleBisector(topMid, { x: 0, y: -1 }, { x: -1, y: -1 }),
                sidePoint: { x: -hw, y: 0 }
              },
              {
                crease: F.angleBisector(topMid, { x: 0, y: -1 }, { x: 1, y: -1 }),
                sidePoint: { x: hw, y: 0 }
              }
            ]
          }
        },
        {
          id: 'plane-4',
          chapter: 1,
          title: '중심선을 따라 뒤로 반 접어요',
          hint: '산접기로 오른쪽 반을 뒤로 넘겨 몸통을 만들어요',
          action: {
            type: 'mountain',
            layerScope: 'all',
            crease: F.line({ x: 0, y: -hh }, { x: 0, y: hh }),
            sidePoint: { x: hw * 0.5, y: 0 },
            assignTag: { base: 'wingA', moving: 'wingB' }
          }
        },
        {
          id: 'plane-5',
          chapter: 1,
          title: '비행기를 가로로 돌려 놓아요',
          hint: '날개를 접기 편하도록 뾰족한 끝이 오른쪽으로 가게 돌려요',
          action: {
            type: 'rotate',
            angleDeg: -90
          }
        },
        {
          id: 'plane-6',
          chapter: 1,
          title: '앞쪽 날개를 아래로 접어 내려요',
          hint: '앞쪽 날개 덩어리를 손잡이 선에 맞춰 접어 내려요',
          action: {
            type: 'valley',
            layerScope: { tag: 'wingA' },
            crease: F.line({ x: hh, y: 0 }, { x: -hh, y: bodyGrip }),
            sidePoint: { x: -0.2, y: 0.4 }
          }
        },
        {
          id: 'plane-7',
          chapter: 1,
          title: '종이를 뒤집어요',
          hint: '반대쪽 날개도 똑같이 접기 위해 뒤집어요',
          action: {
            type: 'turnOver',
            axis: 'y'
          }
        },
        {
          id: 'plane-8',
          chapter: 1,
          title: '반대쪽 날개도 아래로 접어 내려요',
          hint: '앞쪽 날개와 똑같은 선으로 접어 비행기를 완성해요',
          action: {
            type: 'valley',
            layerScope: { tag: 'wingB' },
            crease: F.line({ x: -hh, y: 0 }, { x: hh, y: bodyGrip }),
            sidePoint: { x: 0.2, y: 0.4 }
          }
        }
      ]
    };
  }

  const MODELS = [buildCupModel(), buildPlaneModel()];
  const MODEL_BY_ID = Object.create(null);
  MODELS.forEach(function (m) { MODEL_BY_ID[m.id] = m; });

  function getModel(id) { return MODEL_BY_ID[id] || null; }

  // --- 진행 저장 계약 (schemaVersion: 1 → 2 무손실 마이그레이션) ---

  function emptyState(now) {
    const progress = {};
    MODELS.forEach(function (m) { progress[m.id] = 0; });
    return {
      schemaVersion: SCHEMA_VERSION,
      progress: progress,
      completed: [],
      resume: null,
      gallery: [],
      _updated_at: now || Date.now()
    };
  }

  function migrateProgress(raw, now) {
    const base = emptyState(now);
    if (!raw || typeof raw !== 'object') return base;

    const srcProg = raw.progress && typeof raw.progress === 'object' ? raw.progress : {};
    // 기존 키(boat, crane 등 아직 Phase 3 예정인 키 포함)를 손실 없이 보존
    Object.keys(srcProg).forEach(function (k) {
      const val = Number(srcProg[k]);
      if (!Number.isNaN(val) && val >= 0) {
        const model = MODEL_BY_ID[k];
        base.progress[k] = model ? Math.min(val, model.steps.length) : val;
      }
    });

    if (Array.isArray(raw.completed)) {
      base.completed = Array.from(new Set(raw.completed.filter(function (id) {
        return typeof id === 'string' && id.length > 0;
      })));
    }

    if (raw.resume && typeof raw.resume === 'object' && typeof raw.resume.modelId === 'string') {
      base.resume = {
        modelId: raw.resume.modelId,
        stepIndex: Math.max(0, Number(raw.resume.stepIndex) || 0),
        paperId: raw.resume.paperId || 'coral'
      };
    }

    if (Array.isArray(raw.gallery)) {
      base.gallery = raw.gallery.slice();
    }

    base._updated_at = Number(raw._updated_at) || base._updated_at;
    return base;
  }

  function recordFold(state, modelId, completedStepCount, paperId, now) {
    const next = migrateProgress(state, now);
    const model = MODEL_BY_ID[modelId];
    const maxSteps = model ? model.steps.length : completedStepCount;
    const clamped = Math.max(0, Math.min(maxSteps, completedStepCount));
    next.progress[modelId] = Math.max(next.progress[modelId] || 0, clamped);
    next._updated_at = now || Date.now();

    if (clamped >= maxSteps && maxSteps > 0) {
      if (next.completed.indexOf(modelId) === -1) {
        next.completed.push(modelId);
      }
      next.resume = null;
      const pid = paperId || (model ? model.defaultPaper : 'coral');
      const existingIdx = next.gallery.findIndex(function (g) {
        return g.modelId === modelId && g.paperId === pid;
      });
      const item = { modelId: modelId, paperId: pid, completedAt: next._updated_at };
      if (existingIdx >= 0) next.gallery[existingIdx] = item;
      else next.gallery.push(item);
    } else if (clamped > 0) {
      next.resume = {
        modelId: modelId,
        stepIndex: clamped,
        paperId: paperId || (model ? model.defaultPaper : 'coral')
      };
    }
    return next;
  }

  function mergeProgress(localRaw, remoteRaw, now) {
    const a = migrateProgress(localRaw, now);
    const b = migrateProgress(remoteRaw, now);
    const merged = emptyState(Math.max(a._updated_at, b._updated_at));

    const allKeys = Array.from(new Set(Object.keys(a.progress).concat(Object.keys(b.progress))));
    allKeys.forEach(function (k) {
      merged.progress[k] = Math.max(a.progress[k] || 0, b.progress[k] || 0);
    });

    merged.completed = Array.from(new Set(a.completed.concat(b.completed)));

    const galMap = new Map();
    a.gallery.concat(b.gallery).forEach(function (item) {
      const key = item.modelId + '::' + item.paperId;
      const prev = galMap.get(key);
      if (!prev || (item.completedAt || 0) >= (prev.completedAt || 0)) {
        galMap.set(key, item);
      }
    });
    merged.gallery = Array.from(galMap.values());
    merged.resume = a._updated_at >= b._updated_at ? a.resume : b.resume;
    return merged;
  }

  function suggestNext(state) {
    const s = migrateProgress(state);
    return MODELS
      .filter(function (m) { return s.completed.indexOf(m.id) === -1; })
      .sort(function (a, b) {
        const pa = (s.progress[a.id] || 0) / a.steps.length;
        const pb = (s.progress[b.id] || 0) / b.steps.length;
        return pa - pb || a.difficulty - b.difficulty;
      })
      .slice(0, 2)
      .map(function (m) { return m.id; });
  }

  return {
    SCHEMA_VERSION: SCHEMA_VERSION,
    STORAGE_KEY: STORAGE_KEY,
    PAPERS: PAPERS,
    MODELS: MODELS,
    getModel: getModel,
    emptyState: emptyState,
    migrateProgress: migrateProgress,
    recordFold: recordFold,
    mergeProgress: mergeProgress,
    suggestNext: suggestNext
  };
});