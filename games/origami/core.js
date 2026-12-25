/*
 * Origami game data and deterministic progress contracts.
 * This file is intentionally usable in both the browser and Node tests.
 *
 * 정본 설계:
 *  • 도안(model) = 종이 모양(sheet) + 접기 순서(steps). 한 단계는 접는 선(crease)과
 *    그 선의 어느 쪽을 움직일지 알려 주는 기준점(move)만 가진다. 화면의 모양은
 *    여기서 *파생*되므로 그림과 안내문이 서로 다른 종이를 가리킬 수 없다.
 *  • direction(화살표·키보드 축)도 기하에서 계산한다. 예전 판처럼 축을 손으로
 *    적어 두면 도형과 안내가 어긋난다 — plane 3단계가 실제로 그렇게 망가져 있었다.
 *  • 저장 봉투는 흔들지 않는다. SyncEngine·LocalBackup 이 같은 형태를 읽는다:
 *    { schemaVersion: 1, progress: { boat, crane, plane }, completed: [...],
 *      _updated_at?: number }
 */
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.OrigamiCore = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  const STORAGE_KEY = 'aidengame.origami.progression';
  const SCHEMA_VERSION = 1;

  const AXES = Object.freeze({
    up: Object.freeze({ x: 0, y: -1, label: '위', phrase: '위로' }),
    down: Object.freeze({ x: 0, y: 1, label: '아래', phrase: '아래로' }),
    left: Object.freeze({ x: -1, y: 0, label: '왼쪽', phrase: '왼쪽으로' }),
    right: Object.freeze({ x: 1, y: 0, label: '오른쪽', phrase: '오른쪽으로' }),
  });

  /* 종이 기준 좌표는 viewBox 360×360, 화면 중심 180. */
  const SHEET = Object.freeze({
    rect: (x, y, width, height) => Object.freeze([
      Object.freeze([x, y]),
      Object.freeze([x + width, y]),
      Object.freeze([x + width, y + height]),
      Object.freeze([x, y + height]),
    ]),
    diamond: (cx, cy, radius) => Object.freeze([
      Object.freeze([cx, cy - radius]),
      Object.freeze([cx + radius, cy]),
      Object.freeze([cx, cy + radius]),
      Object.freeze([cx - radius, cy]),
    ]),
  });

  const line = (x1, y1, x2, y2) => Object.freeze([
    Object.freeze([x1, y1]),
    Object.freeze([x2, y2]),
  ]);
  const op = (creaseLine, move) => Object.freeze({ crease: creaseLine, move: Object.freeze(move) });

  /**
   * 두 점을 나란히 놓는 주름 = 두 점을 잇는 선분의 수직 이등분선.
   * 좌표를 외우지 않으니 "모서리를 이 점에 맞춘다"가 항상 정확히 성립한다.
   */
  const meet = (a, b) => {
    const mx = (a[0] + b[0]) / 2;
    const my = (a[1] + b[1]) / 2;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    return line(mx - dy, my + dx, mx + dy, my - dx);
  };

  /** 꼭짓점에서 두 변 사이 각을 반으로 잇는 주름(기름 접기·깊은 코). */
  const angle = (vertex, from, to) => {
    const va = [from[0] - vertex[0], from[1] - vertex[1]];
    const vb = [to[0] - vertex[0], to[1] - vertex[1]];
    const la = Math.hypot(va[0], va[1]) || 1;
    const lb = Math.hypot(vb[0], vb[1]) || 1;
    let dx = va[0] / la + vb[0] / lb;
    let dy = va[1] / la + vb[1] / lb;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;
    return line(vertex[0], vertex[1], vertex[0] + dx * 400, vertex[1] + dy * 400);
  };

  /* ── 배: 신문지로 접는 돛단배 ─────────────────────────────────
   * 1) 세로로 반 접어 띠 만들기 → 2) 두 윗모서리를 가운데로 내려 돛 세우기 →
   * 3) 아래 띠를 위로 접어 밑면 덮기 → 4) 양쪽 끝을 안으로 접어 배 모양 잡기.
   */
  const BOAT_SHEET = SHEET.rect(95, 44, 170, 272);
  const BOAT_STEPS = [
    {
      title: '종이를 반으로 접어요',
      instruction: '윗변을 아랫변에 내려 맞춰 접어 주세요.',
      hint: '종이 위를 긋듯 밀면 한 번에 접혀요.',
      note: '직사각형 종이로 시작해요.',
      fold: op(line(95, 180, 265, 180), [180, 90]),
    },
    {
      title: '두 모서리를 가운데로 접어요',
      instruction: '위쪽 좌우 모서리를 가운데 선을 향해 접어 주세요.',
      hint: '두 모서리가 가운데 선에서 만나면 돛이 서요.',
      note: '만나는 지점이 돛대 기준이에요.',
      fold: [
        op(meet([95, 180], [180, 265]), [110, 195]),
        op(meet([265, 180], [180, 265]), [250, 195]),
      ],
    },
    {
      title: '아래 띠를 위로 접어요',
      instruction: '아랫부분 띠를 위로 접어 배 밑면을 만들어요.',
      hint: '띠를 접으면 배가 물을 담을 준비가 돼요.',
      note: '띠가 좁을수록 날렵한 배가 돼요.',
      fold: op(line(95, 282, 265, 282), [180, 305]),
    },
    {
      title: '양쪽 끝을 안쪽으로 접어요',
      instruction: '좌우로 튀어나온 끝을 안쪽으로 접어 주세요.',
      hint: '끝을 접어 주면 배가 반듯하게 서요.',
      note: '다음은 아래를 벌려 배를 펼치는 일!',
      fold: [
        op(line(128, 176, 128, 320), [98, 300]),
        op(line(232, 176, 232, 320), [262, 300]),
      ],
    },
  ];

  /* ── 학: 새 기초(base)에서 목·꼬리 세우기 ─────────────────────
   * 마름모로 세운 정사각형 → 반 접어 삼각형 → 두 밑끝을 꼭짓점으로 올려
   * 새 기초 → 두 옆끝을 가운데 선으로 → 아랫변을 가운데로 →
   * 좌우 끝을 위로 접어 목과 꼬리를 세운다.
   * 마지막 접기가 끝난 평면 모양이 학 실루엣에 가장 가깝다.
   */
  const CRANE_SHEET = SHEET.diamond(180, 176, 148);
  const CRANE_STEPS = [
    {
      title: '삼각형으로 반으로 접어요',
      instruction: '아래 꼭짓점을 위 꼭짓점까지 접어 주세요.',
      hint: '두 꼭짓점이 만나면 큰 삼각형이 돼요.',
      note: '정사각형을 마름모로 세워 시작해요.',
      fold: op(line(32, 176, 328, 176), [180, 300]),
    },
    {
      title: '두 밑끝을 꼭짓점으로 접어요',
      instruction: '삼각형의 좌우 밑끝을 위 꼭짓점까지 접어 주세요.',
      hint: '두 끝이 만나면 마름모 모양의 새 기초가 돼요.',
      note: '학의 몸이 되는 기본이에요.',
      fold: [
        op(meet([32, 176], [180, 28]), [70, 150]),
        op(meet([328, 176], [180, 28]), [290, 150]),
      ],
    },
    {
      title: '두 옆끝을 가운데 선으로 접어요',
      instruction: '좌우로 나온 끝을 가운데 선에 맞춰 접어 주세요.',
      hint: '가늘게 접을수록 몸통이 단단한 학이 돼요.',
      note: '깃털이 겹쳐 몸통이 두꺼워져요.',
      fold: [
        op(angle([180, 28], [106, 102], [180, 176]), [120, 110]),
        op(angle([180, 28], [254, 102], [180, 176]), [240, 110]),
      ],
    },
    {
      title: '아래 끝을 접어 몸을 정리해요',
      instruction: '아래로 나온 끝을 살짝 위로 접어 주세요.',
      hint: '꼬리 끝을 접어 두면 학이 반듯하게 서요.',
      note: '이제 날개를 벌려 목을 세울 차례!',
      fold: op(line(140, 148, 220, 148), [180, 172]),
    },
  ];

  /* ── 비행기: 위에서 본 모습이 남는 dart ───────────────────────
   * 두 윗모서리를 가운데로 → 기울어진 두 변을 다시 가운데로 →
   * 아랫변을 위로 접어 꼬리 무게 → 좌우 날개 끝을 안으로 접어 활공면 정리.
   * 기체를 반으로 접는 대신 위에서 본 실루엣을 남겨, 마지막 그림이
   * 그대로 "비행기"로 읽히도록 한다.
   */
  const PLANE_SHEET = SHEET.rect(104, 42, 152, 276);
  const PLANE_STEPS = [
    {
      title: '두 윗모서리를 가운데로 접어요',
      instruction: '좌우 윗모서리를 가운데 선을 향해 접어 주세요.',
      hint: '두 모서리가 가운데 선에서 만나면 뾰족한 코가 돼요.',
      note: '세로로 긴 직사각형 종이예요.',
      fold: [
        op(line(180, 42, 104, 118), [120, 60]),
        op(line(180, 42, 256, 118), [240, 60]),
      ],
    },
    {
      title: '기울어진 두 변을 다시 가운데로',
      instruction: '기울어진 좌우 변을 가운데 선에 맞춰 접어 주세요.',
      hint: '두 번 접을수록 코가 날카로워 멀리 날아요.',
      note: '가운데 선을 따라 접는 게 포인트!',
      fold: [
        op(angle([180, 42], [104, 118], [180, 160]), [118, 132]),
        op(angle([180, 42], [256, 118], [180, 160]), [242, 132]),
      ],
    },
    {
      title: '아랫변을 위로 접어 꼬리를 만들어요',
      instruction: '아랫변을 위로 접어 꼬리 무게를 만들어 주세요.',
      hint: '꼬리가 무거우면 비행기가 고개를 숙이지 않아요.',
      note: '띠 폭이 곧 무게 추의 크기예요.',
      fold: op(line(104, 272, 256, 272), [180, 300]),
    },
    {
      title: '날개 끝을 안쪽으로 접어요',
      instruction: '좌우로 튀어나온 날개 끝을 안쪽으로 접어 주세요.',
      hint: '날개 끝을 정리하면 바람을 덜 타고 곧게 날아요.',
      note: '이제 날개를 벌려 하늘로 날려 보세요!',
      fold: [
        op(line(126, 180, 126, 320), [108, 240]),
        op(line(234, 180, 234, 320), [252, 240]),
      ],
    },
  ];

  /* 매 접기마다 돌아 가는 칭찬 — 같은 말을 연달아 하지 않는다. */
  const PRAISE = Object.freeze([
    '잘 접었어요!',
    '멋져요!',
    '대단해요!',
    '정말 잘했어요!',
    '또 한 접기했어요!',
    '최고예요!',
  ]);

  /* 완성 뒤 다음 동작 제안. 아이 손이 멈추지 않게 한 가지만 보여 준다. */
  const NEXT_TIPS = Object.freeze({
    boat: '완성한 배를 물에 띄워 보면 더 재밌어요.',
    crane: '학을 여러 마리 접어 실에 걸면 학다리가 돼요.',
    plane: '날개 각도를 조금씩 바꿔가며 날려 보세요.',
  });

  const MODELS = Object.freeze([
    {
      id: 'boat',
      name: '배',
      emoji: '⛵',
      sheet: BOAT_SHEET,
      sheetLabel: '직사각형 종이',
      color: '#54b8e6',
      light: '#a7ddf5',
      tint: '#e4f6fd',
      dark: '#2a7ba3',
      accent: '#ffd9a0',
      description: '신문지 배처럼 네 접기로 돛을 세워요.',
      completion: '예쁜 배가 완성됐어요! 물을 떠올려 보세요.',
      steps: BOAT_STEPS,
    },
    {
      id: 'crane',
      name: '학',
      emoji: '🕊️',
      sheet: CRANE_SHEET,
      sheetLabel: '정사각형 종이',
      color: '#f2869f',
      light: '#f9c2d2',
      tint: '#fde7ee',
      dark: '#bb567c',
      accent: '#ffe1a8',
      description: '학의 기본 모양을 접어 날개를 세워요.',
      completion: '학이 날개를 펴고 완성됐어요!',
      steps: CRANE_STEPS,
    },
    {
      id: 'plane',
      name: '비행기',
      emoji: '✈️',
      sheet: PLANE_SHEET,
      sheetLabel: '직사각형 종이',
      color: '#f0bc46',
      light: '#f8dd9d',
      tint: '#fdf3d8',
      dark: '#a97b1c',
      accent: '#ef8f68',
      description: '코가 뾰족한 dart 비행기를 접어요.',
      completion: '비행기가 완성됐어요! 하늘로 날려 보세요.',
      steps: PLANE_STEPS,
    },
  ].map((model) => Object.freeze({
    ...model,
    steps: Object.freeze(model.steps.map((step) => Object.freeze({
      ...step,
      /* 안내문·화살표 축은 기하에서 계산해 그림과 항상 짝을 이룬다. */
      fold: normalizeFold(step.fold),
      direction: foldAxis(step.fold),
    }))),
  })));

  /* ── 접기 기하 헬퍼 ─────────────────────────────────────────── */

  function normalizeFold(foldSpec) {
    const list = Array.isArray(foldSpec) ? foldSpec : [foldSpec];
    return Object.freeze(list
      .filter((item) => item && Array.isArray(item.crease) && item.crease.length === 2
        && Array.isArray(item.move) && item.move.length === 2)
      .map((item) => Object.freeze({
        crease: Object.freeze([
          Object.freeze([Number(item.crease[0][0]), Number(item.crease[0][1])]),
          Object.freeze([Number(item.crease[1][0]), Number(item.crease[1][1])]),
        ]),
        move: Object.freeze([Number(item.move[0]), Number(item.move[1])]),
      })));
  }

  /** 접는 선의 법선 중 기준점 반대편(밀어야 하는 방향)을 고른 부호. */
  function cross(opSpec, pt) {
    const [a, b] = opSpec.crease;
    return (pt[0] - a[0]) * (b[1] - a[1]) - (pt[1] - a[1]) * (b[0] - a[0]);
  }

  /**
   * 한 접기(op)를 밀어야 할 단위 벡터.
   * 기준점에서 접는 선에 수직, 선 반대편으로 향하는 방향이다.
   */
  function opVector(opSpec) {
    const [a, b] = opSpec.crease;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    const towards = cross(opSpec, opSpec.move) > 0 ? -1 : 1;
    return Object.freeze({
      x: Number(((dy / len) * towards).toFixed(3)),
      y: Number(((-dx / len) * towards).toFixed(3)),
    });
  }

  /**
   * 단계 전체의 주된 밀기 방향. 손끝 드래그 판정·화살표·키보드 축이 같은 값을 쓴다.
   */
  function foldVector(foldSpec) {
    const [first] = normalizeFold(foldSpec);
    if (!first) return Object.freeze({ x: 0, y: -1 });
    return opVector(first);
  }

  /** 단계의 접기 하나하나의 방향 (대칭 두 접기를 구분할 때 쓴다). */
  function foldVectors(foldSpec) {
    return normalizeFold(foldSpec).map(opVector);
  }

  function foldAxis(foldSpec) {
    const vector = foldVector(foldSpec);
    if (Math.abs(vector.x) >= Math.abs(vector.y)) {
      return vector.x >= 0 ? 'right' : 'left';
    }
    return vector.y >= 0 ? 'down' : 'up';
  }

  function isPlainObject(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }

  function getModel(modelId) {
    return MODELS.find((model) => model.id === modelId) || null;
  }

  function getStep(modelId, stepIndex) {
    const model = getModel(modelId);
    if (!model) return null;
    const index = Number(stepIndex);
    if (!Number.isInteger(index) || index < 0 || index >= model.steps.length) {
      return null;
    }
    return model.steps[index];
  }

  function getSteps(modelId) {
    const model = getModel(modelId);
    return model ? model.steps : [];
  }

  function stepCount(modelId) {
    return getSteps(modelId).length;
  }

  function clampCount(value, maximum) {
    const number = Number(value);
    if (!Number.isFinite(number)) return 0;
    return Math.min(maximum, Math.max(0, Math.floor(number)));
  }

  /*
   * progress 는 "그 도안을 가장 멀리 접은 접기 수". 되감기하면 줄지 않는다.
   */
  function normalizeProgress(value) {
    const input = isPlainObject(value) ? value : {};
    const rawProgress = isPlainObject(input.progress) ? input.progress : {};
    const rawCompleted = Array.isArray(input.completed) ? input.completed : [];
    const progress = {};
    const completed = new Set();

    MODELS.forEach((model) => {
      let count = clampCount(rawProgress[model.id], model.steps.length);
      if (rawCompleted.includes(model.id)) count = model.steps.length;
      progress[model.id] = count;
      if (count === model.steps.length) completed.add(model.id);
    });

    const normalized = {
      schemaVersion: SCHEMA_VERSION,
      progress,
      completed: MODELS.filter((model) => completed.has(model.id)).map((model) => model.id),
    };
    const updatedAt = Number(input._updated_at);
    if (Number.isFinite(updatedAt) && updatedAt > 0) {
      normalized._updated_at = Math.floor(updatedAt);
    }
    return normalized;
  }

  function emptyProgress() {
    return normalizeProgress(null);
  }

  function recordFold(state, modelId, foldedCount, updatedAt) {
    const model = getModel(modelId);
    const current = normalizeProgress(state);
    if (!model) return current;

    const count = clampCount(foldedCount, model.steps.length);
    const progress = {
      ...current.progress,
      [model.id]: Math.max(current.progress[model.id], count),
    };
    const next = normalizeProgress({
      schemaVersion: SCHEMA_VERSION,
      progress,
      completed: current.completed,
    });
    const timestamp = Number(updatedAt);
    if (Number.isFinite(timestamp) && timestamp > 0) {
      next._updated_at = Math.max(next._updated_at || 0, Math.floor(timestamp));
    }
    return next;
  }

  /* 기기 병합: 완성 여부와 기기별 최진접기를 모두 지킨다. */
  function mergeProgress(local, remote) {
    const left = normalizeProgress(local);
    const right = normalizeProgress(remote);
    const progress = {};
    MODELS.forEach((model) => {
      progress[model.id] = Math.max(left.progress[model.id], right.progress[model.id]);
    });
    const merged = normalizeProgress({
      schemaVersion: SCHEMA_VERSION,
      progress,
      completed: [...left.completed, ...right.completed],
    });
    const updatedAt = Math.max(left._updated_at || 0, right._updated_at || 0);
    if (updatedAt > 0) merged._updated_at = updatedAt;
    return merged;
  }

  /* 추천: 끝내지 못한 도안 → 가장 덜 접은 순. 전부 끝냈으면 다시 첫 도안. */
  function suggestNext(progress) {
    const state = normalizeProgress(progress);
    const unfinished = MODELS.filter((model) => !state.completed.includes(model.id));
    const pool = unfinished.length ? unfinished : MODELS;
    return pool
      .slice()
      .sort((a, b) => (state.progress[a.id] || 0) - (state.progress[b.id] || 0)
        || a.name.localeCompare(b.name))
      .slice(0, 2)
      .map((model) => model.id);
  }

  return Object.freeze({
    STORAGE_KEY,
    SCHEMA_VERSION,
    AXES,
    SHEET,
    MODELS,
    PRAISE,
    NEXT_TIPS,
    getModel,
    getStep,
    getSteps,
    stepCount,
    normalizeFold,
    opVector,
    foldVector,
    foldVectors,
    foldAxis,
    suggestNext,
    normalizeProgress,
    emptyProgress,
    recordFold,
    mergeProgress,
  });
});
