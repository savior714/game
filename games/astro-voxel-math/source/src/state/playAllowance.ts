/**
 * 하루 놀이 시간 허용량 계산.
 *
 * 공용 shared/domain/play-allowance.js는 UMD 전역 스크립트라 단일 파일 ESM
 * 번들에서 window에 등록되지 않는다(빌드가 CommonJS로 해석해 등록문을 지움).
 * 같은 저장 키와 계산을 이 프로젝트 타입으로 두고, playAllowance.test.ts가
 * 공용 모듈과 대조한다.
 */
export const LIMIT_KEY = 'aiden_play_time_limit_v1';
export const USAGE_KEY = 'aiden_play_time_usage_v1';
export const ALLOWED_LIMITS = [15, 30, 60] as const;
export const DEFAULT_LIMIT_MINUTES = 30;
export const MS_PER_MINUTE = 60 * 1000;

export interface PlayUsage {
  date: string;
  usedMs: number;
}

function getStorage(customStorage?: Storage): Storage | null {
  if (customStorage) return customStorage;
  if (typeof localStorage !== 'undefined') return localStorage;
  return null;
}

export function dateKey(now?: number): string {
  const d = new Date(typeof now === 'number' ? now : Date.now());
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${month}-${day}`;
}

export function getLimitMinutes(storage?: Storage): number {
  const s = getStorage(storage);
  if (!s) return DEFAULT_LIMIT_MINUTES;
  try {
    const raw = s.getItem(LIMIT_KEY);
    if (!raw) return DEFAULT_LIMIT_MINUTES;
    const parsed: unknown = JSON.parse(raw);
    const minutes = Number((parsed as { minutes?: unknown } | null)?.minutes);
    return (ALLOWED_LIMITS as readonly number[]).includes(minutes)
      ? minutes
      : DEFAULT_LIMIT_MINUTES;
  } catch {
    return DEFAULT_LIMIT_MINUTES;
  }
}

export function loadUsage(storage?: Storage, now?: number): PlayUsage {
  const today = dateKey(now);
  const s = getStorage(storage);
  if (!s || typeof s.getItem !== 'function') return { date: today, usedMs: 0 };
  try {
    const raw = s.getItem(USAGE_KEY);
    if (!raw) return { date: today, usedMs: 0 };
    const parsed = JSON.parse(raw) as Partial<PlayUsage> | null;
    if (!parsed || parsed.date !== today) return { date: today, usedMs: 0 };
    return { date: today, usedMs: Math.max(0, Number(parsed.usedMs) || 0) };
  } catch {
    return { date: today, usedMs: 0 };
  }
}

export interface SavedPlayUsage extends PlayUsage {
  schemaVersion: 1;
}

export function saveUsage(usage: PlayUsage, storage?: Storage): SavedPlayUsage {
  const normalized: SavedPlayUsage = {
    schemaVersion: 1,
    date: usage && usage.date ? String(usage.date) : dateKey(),
    usedMs: Math.max(0, Number(usage && usage.usedMs) || 0),
  };
  const s = getStorage(storage);
  if (s && typeof s.setItem === 'function') {
    try {
      s.setItem(USAGE_KEY, JSON.stringify(normalized));
    } catch {
      /* 무시 */
    }
  }
  return normalized;
}

export function remainingMs(usage: PlayUsage, limitMinutes: number): number {
  const limit = Number(limitMinutes);
  const safeLimit = Number.isFinite(limit) ? limit : DEFAULT_LIMIT_MINUTES;
  const used = Math.max(0, Number(usage && usage.usedMs) || 0);
  return Math.max(0, safeLimit * MS_PER_MINUTE - used);
}

export function addUsage(usage: PlayUsage, ms: number, now?: number): PlayUsage {
  const today = dateKey(now);
  const base =
    usage && usage.date === today ? Math.max(0, Number(usage.usedMs) || 0) : 0;
  const delta = Math.max(0, Number(ms) || 0);
  return { date: today, usedMs: base + delta };
}

export function addUsageMs(
  ms: number,
  now?: number,
  storage?: Storage,
): SavedPlayUsage {
  const usage = loadUsage(storage, now);
  return saveUsage(addUsage(usage, ms, now), storage);
}
