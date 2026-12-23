// 태양계 3D 탐험대 — 탐사 진행 기록
// DOM/THREE에 의존하지 않는 순수 모듈. 기록은 늘어나기만 하므로 두 기록은 언제나 합칠 수 있다.

import { EXPLORATION, MISSIONS, RANKS, REWARDS, findPoint, pointsOf } from "./content.js";

export const PROGRESS_KEY = "aiden_space_explorer_v1";
const VERSION = 1;
const STAT_KEYS = ["travelDays", "tours"];

export const TOTAL_POINTS = Object.values(EXPLORATION).reduce((sum, body) => sum + body.points.length, 0);
export const TOTAL_BADGES = Object.keys(EXPLORATION).length;

export function createProgress() {
  return {
    version: VERSION,
    visited: [],
    found: {},
    badges: [],
    missions: [],
    compared: [],
    stats: { travelDays: 0, tours: 0 },
  };
}

function uniqueKnown(list, isKnown) {
  if (!Array.isArray(list)) return [];
  return [...new Set(list.filter((item) => typeof item === "string" && isKnown(item)))];
}

const isBody = (id) => Object.hasOwn(EXPLORATION, id);
const isPair = (key) => {
  const ids = key.split("|");
  return ids.length === 2 && ids.every(isBody);
};

/** 저장소에서 읽은 값은 믿지 않는다. 아는 항목만 남긴다. */
export function sanitizeProgress(raw) {
  const progress = createProgress();
  if (!raw || typeof raw !== "object") return progress;

  progress.visited = uniqueKnown(raw.visited, isBody);
  progress.badges = uniqueKnown(raw.badges, isBody);
  progress.missions = uniqueKnown(raw.missions, (id) => MISSIONS.some((mission) => mission.id === id));
  progress.compared = uniqueKnown(raw.compared, isPair);
  if (raw.found && typeof raw.found === "object") {
    for (const [bodyId, points] of Object.entries(raw.found)) {
      if (!isBody(bodyId)) continue;
      const known = uniqueKnown(points, (id) => Boolean(findPoint(bodyId, id)));
      if (known.length) progress.found[bodyId] = known;
    }
  }
  for (const key of STAT_KEYS) {
    const value = raw.stats?.[key];
    if (typeof value === "number" && Number.isFinite(value) && value > 0) {
      progress.stats[key] = Math.min(value, 1e9);
    }
  }
  return progress;
}

export function mergeProgress(a, b) {
  const merged = createProgress();
  for (const key of ["visited", "badges", "missions", "compared"]) {
    merged[key] = [...new Set([...a[key], ...b[key]])];
  }
  for (const bodyId of new Set([...Object.keys(a.found), ...Object.keys(b.found)])) {
    merged.found[bodyId] = [...new Set([...(a.found[bodyId] ?? []), ...(b.found[bodyId] ?? [])])];
  }
  for (const key of STAT_KEYS) merged.stats[key] = Math.max(a.stats[key], b.stats[key]);
  return merged;
}

export function loadProgress(storage) {
  try {
    return sanitizeProgress(JSON.parse(storage.getItem(PROGRESS_KEY) ?? "null"));
  } catch {
    return createProgress();
  }
}

/** 다른 탭이나 기기 동기화가 먼저 써 둔 기록을 지우지 않도록 합쳐서 저장한다. */
export function saveProgress(storage, progress) {
  try {
    const merged = mergeProgress(loadProgress(storage), progress);
    storage.setItem(PROGRESS_KEY, JSON.stringify(merged));
    return true;
  } catch {
    return false;
  }
}

export function clearProgress(storage) {
  try {
    storage.removeItem(PROGRESS_KEY);
  } catch {
    /* 저장소를 쓸 수 없으면 지울 것도 없다. */
  }
}

export function hasFound(progress, bodyId, pointId) {
  return progress.found[bodyId]?.includes(pointId) ?? false;
}

export function foundCount(progress, bodyId) {
  return progress.found[bodyId]?.length ?? 0;
}

export function totalFound(progress) {
  return Object.values(progress.found).reduce((sum, list) => sum + list.length, 0);
}

export function isScanned(progress, bodyId) {
  const total = pointsOf(bodyId).length;
  return total > 0 && foundCount(progress, bodyId) >= total;
}

export function hasBadge(progress, bodyId) {
  return progress.badges.includes(bodyId);
}

export function score(progress) {
  return (
    totalFound(progress) * REWARDS.point +
    progress.badges.length * REWARDS.badge +
    progress.missions.length * REWARDS.mission
  );
}

export function rankOf(progress) {
  const points = score(progress);
  const index = RANKS.findLastIndex((rank) => points >= rank.min);
  const next = RANKS[index + 1] ?? null;
  const from = RANKS[index].min;
  return {
    index,
    name: RANKS[index].name,
    points,
    next,
    ratio: next ? (points - from) / (next.min - from) : 1,
  };
}

export function currentMission(progress) {
  return MISSIONS.find((mission) => !progress.missions.includes(mission.id)) ?? null;
}

export function pairKey(a, b) {
  return [a, b].sort().join("|");
}

/** 미션 진행 정도. 숫자로 셀 수 있는 미션만 { value, count }를 돌려준다. */
export function missionMeter(mission, progress) {
  const { goal } = mission;
  if (goal.type === "found") return { value: Math.min(goal.count, totalFound(progress)), count: goal.count };
  if (goal.type === "badges") return { value: Math.min(goal.count, progress.badges.length), count: goal.count };
  if (goal.type === "stat") {
    return { value: Math.min(goal.count, Math.floor(progress.stats[goal.key])), count: goal.count };
  }
  return null;
}

function goalMet(mission, progress, event) {
  const { goal } = mission;
  switch (goal.type) {
    case "visit":
      return event.type === "visit" && event.body === goal.body;
    case "discover":
      // 이미 찾아 둔 포인트도 다시 누르면 인정한다.
      return event.type === "discover" && event.body === goal.body && event.point === goal.point;
    case "compare":
      return event.type === "compare" && pairKey(...event.bodies) === pairKey(...goal.bodies);
    default: {
      const meter = missionMeter(mission, progress);
      return meter !== null && meter.value >= meter.count;
    }
  }
}

function record(progress, event) {
  switch (event.type) {
    case "visit": {
      if (!isBody(event.body) || progress.visited.includes(event.body)) return false;
      progress.visited.push(event.body);
      return true;
    }
    case "discover": {
      if (!findPoint(event.body, event.point) || hasFound(progress, event.body, event.point)) return false;
      (progress.found[event.body] ??= []).push(event.point);
      return true;
    }
    case "badge": {
      if (!isScanned(progress, event.body) || hasBadge(progress, event.body)) return false;
      progress.badges.push(event.body);
      return true;
    }
    case "compare": {
      const key = pairKey(...event.bodies);
      if (!isPair(key) || progress.compared.includes(key)) return false;
      progress.compared.push(key);
      return true;
    }
    case "travel": {
      if (!Number.isFinite(event.days) || event.days <= 0) return false;
      progress.stats.travelDays += event.days;
      return true;
    }
    case "tour": {
      progress.stats.tours += 1;
      return true;
    }
    default:
      return false;
  }
}

/**
 * 행동 하나를 기록하고 그 결과를 돌려준다.
 * @returns {{ changed: boolean, mission: object|null, rankUp: object|null }}
 */
export function applyEvent(progress, event) {
  const before = rankOf(progress);
  const changed = record(progress, event);
  const mission = currentMission(progress);
  const completed = mission && goalMet(mission, progress, event) ? mission : null;
  if (completed) progress.missions.push(completed.id);
  const after = rankOf(progress);
  return {
    changed: changed || Boolean(completed),
    mission: completed,
    rankUp: after.index > before.index ? after : null,
  };
}
