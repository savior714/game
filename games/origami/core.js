/*
 * Origami game data and deterministic progress contracts.
 * This file is intentionally usable in both the browser and Node tests.
 *
 * Single source of truth for the origami page: model/step copy, palettes,
 * fold geometry (used by the artwork + drag engine), praise lines, and the
 * persisted progress shape. Keep the stored shape stable:
 * { schemaVersion: 1, progress: { boat, crane, plane }, completed: [...],
 *   _updated_at?: number }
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
  const DIRECTIONS = Object.freeze({
    up: Object.freeze({ x: 0, y: -1, label: '위' }),
    down: Object.freeze({ x: 0, y: 1, label: '아래' }),
    left: Object.freeze({ x: -1, y: 0, label: '왼쪽' }),
    right: Object.freeze({ x: 1, y: 0, label: '오른쪽' }),
  });

  /*
   * Fold modes describe how the moving flap collapses toward the centre
   * line during the fold animation and the drag interaction:
   *   h-bottom / h-top : scaleY around the horizontal centre line
   *   v-left / v-right : scaleX around the vertical centre line
   *   v-both           : scaleX, both side flaps collapse to the centre
   */
  const FOLD_MODES = Object.freeze([
    'h-bottom',
    'h-top',
    'v-left',
    'v-right',
    'v-both',
  ]);

  const MODELS = Object.freeze([
    {
      id: 'boat',
      name: '배',
      emoji: '⛵',
      color: '#62c4e8',
      light: '#e2f7ff',
      dark: '#247ea8',
      accent: '#fff4c7',
      description: '종이를 접어 물에 띄워 봐요.',
      completion: '예쁜 배가 완성됐어요! 물에 띄워 보세요.',
      steps: [
        {
          title: '종이를 반으로 접어요',
          instruction: '아래쪽을 위로 밀어 주세요.',
          hint: '가운데 선에 맞추면 더 예쁘게 접을 수 있어요.',
          direction: 'up',
          fold: 'h-bottom',
        },
        {
          title: '양쪽 모서리를 안쪽으로 접어요',
          instruction: '왼쪽 모서리를 안쪽으로 밀어 주세요.',
          hint: '탭으로도 접을 수 있어요. 한 단계씩 따라 해 보세요.',
          direction: 'left',
          fold: 'v-both',
        },
        {
          title: '아래쪽을 위로 올려요',
          instruction: '아래쪽을 위로 올려 주세요.',
          hint: '접은 선이 어긋나도 다시 볼 수 있어요.',
          direction: 'up',
          fold: 'h-bottom',
        },
        {
          title: '배 모양으로 펴요',
          instruction: '오른쪽으로 밀어 배 모양을 만들어 보세요.',
          hint: '마지막 단계예요. 완성까지 함께 해 볼까요?',
          direction: 'right',
          fold: 'v-right',
        },
      ],
    },
    {
      id: 'crane',
      name: '학',
      emoji: '🕊️',
      color: '#f39ab7',
      light: '#fff0f5',
      dark: '#b85c7d',
      accent: '#ffe9a8',
      description: '예쁜 학의 날개를 만들어 봐요.',
      completion: '학이 날개를 펴고 완성됐어요!',
      steps: [
        {
          title: '대각선으로 접어요',
          instruction: '아래쪽을 오른쪽으로 밀어 주세요.',
          hint: '대각선 선을 따라 밀어 보세요.',
          direction: 'right',
          fold: 'v-right',
        },
        {
          title: '양쪽 모서리를 접어요',
          instruction: '왼쪽 모서리를 안쪽으로 접어 주세요.',
          hint: '탭으로도 같은 단계를 진행할 수 있어요.',
          direction: 'left',
          fold: 'v-both',
        },
        {
          title: '위쪽을 아래로 접어요',
          instruction: '위쪽을 아래로 밀어 주세요.',
          hint: '접은 모양을 확인한 뒤 다음 단계로 가요.',
          direction: 'down',
          fold: 'h-top',
        },
        {
          title: '날개를 펴요',
          instruction: '오른쪽으로 밀어 날개를 펴 보세요.',
          hint: '마지막 단계예요. 예쁜 학이 완성될 거예요.',
          direction: 'right',
          fold: 'v-right',
        },
      ],
    },
    {
      id: 'plane',
      name: '비행기',
      emoji: '✈️',
      color: '#f4c85a',
      light: '#fff8dc',
      dark: '#a97618',
      accent: '#ef8f68',
      description: '종이를 접어 하늘로 날려 봐요.',
      completion: '비행기가 완성됐어요! 하늘로 날려 보세요.',
      steps: [
        {
          title: '종이를 반으로 접어요',
          instruction: '아래쪽을 위로 밀어 주세요.',
          hint: '가운데 선에 맞추면 비행기가 곧게 날아요.',
          direction: 'up',
          fold: 'h-bottom',
        },
        {
          title: '앞쪽을 안쪽으로 접어요',
          instruction: '아래쪽을 안쪽으로 접어 주세요.',
          hint: '탭으로도 접을 수 있어요.',
          direction: 'down',
          fold: 'h-top',
        },
        {
          title: '날개를 펴요',
          instruction: '왼쪽으로 밀어 날개를 펴 보세요.',
          hint: '날개가 넓어지면 더 멀리 날아갈 거예요.',
          direction: 'left',
          fold: 'v-left',
        },
        {
          title: '비행기 모양으로 다듬어요',
          instruction: '오른쪽으로 밀어 모양을 다듬어 보세요.',
          hint: '마지막 단계예요. 비행기가 완성될 거예요.',
          direction: 'right',
          fold: 'v-right',
        },
      ],
    },
  ].map((model) => Object.freeze({
    ...model,
    steps: Object.freeze(model.steps.map((step) => Object.freeze(step))),
  })));

  /* Rotating encouragement lines shown after each successful fold. */
  const PRAISE = Object.freeze([
    '잘 접었어요!',
    '멋져요!',
    '대단해요!',
    '정말 잘했어요!',
    '한 번 더 해 봐요!',
    '최고예요!',
  ]);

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

  function stepCount(modelId) {
    const model = getModel(modelId);
    return model ? model.steps.length : 0;
  }

  function clampCount(value, maximum) {
    const number = Number(value);
    if (!Number.isFinite(number)) return 0;
    return Math.min(maximum, Math.max(0, Math.floor(number)));
  }

  /*
   * Stored shape:
   * { schemaVersion: 1, progress: { boat: 2, crane: 0, plane: 1 },
   *   completed: ['boat'], _updated_at: 1735000000000 }
   * progress is the greatest number of folds completed for each model.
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
      schemaVersion: 1,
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
      schemaVersion: 1,
      progress,
      completed: current.completed,
    });
    const timestamp = Number(updatedAt);
    if (Number.isFinite(timestamp) && timestamp > 0) {
      next._updated_at = Math.max(next._updated_at || 0, Math.floor(timestamp));
    }
    return next;
  }

  /* Completed models and the furthest fold on every device are retained. */
  function mergeProgress(local, remote) {
    const left = normalizeProgress(local);
    const right = normalizeProgress(remote);
    const progress = {};
    MODELS.forEach((model) => {
      progress[model.id] = Math.max(
        left.progress[model.id],
        right.progress[model.id],
      );
    });
    const merged = normalizeProgress({
      schemaVersion: 1,
      progress,
      completed: [...left.completed, ...right.completed],
    });
    const updatedAt = Math.max(left._updated_at || 0, right._updated_at || 0);
    if (updatedAt > 0) merged._updated_at = updatedAt;
    return merged;
  }

  return Object.freeze({
    STORAGE_KEY,
    DIRECTIONS,
    FOLD_MODES,
    MODELS,
    PRAISE,
    getModel,
    getStep,
    stepCount,
    normalizeProgress,
    emptyProgress,
    recordFold,
    mergeProgress,
  });
});
