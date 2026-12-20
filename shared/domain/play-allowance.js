/**
 * @fileoverview 놀이 시간 허용량 (Play Allowance)
 * @module play-allowance
 *
 * 보상 게임에 쓸 수 있는 하루 놀이 시간을 관리한다.
 * - 보호자가 15·30·60분 중에서 정한다(기본 30분).
 * - 기기는 날짜가 바뀌면 자동으로 0부터 다시 센다.
 * - 실제 노는 시간만큼 차감한다(입장 횟수가 아니다).
 *
 * 브라우저 API와 저장소에 의존하지 않는 계산부와, 저장소를 쓰는 얇은 도우미로 나뉜다.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PlayAllowance = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const LIMIT_KEY = 'aiden_play_time_limit_v1';
  const USAGE_KEY = 'aiden_play_time_usage_v1';
  const ALLOWED_LIMITS = Object.freeze([15, 30, 60]);
  const DEFAULT_LIMIT_MINUTES = 30;
  const MS_PER_MINUTE = 60 * 1000;

  function getStorage(customStorage) {
    if (customStorage) return customStorage;
    if (typeof localStorage !== 'undefined') return localStorage;
    return null;
  }

  function dateKey(now) {
    const d = new Date(typeof now === 'number' ? now : Date.now());
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${month}-${day}`;
  }

  function getLimitMinutes(storage) {
    const s = getStorage(storage);
    if (!s) return DEFAULT_LIMIT_MINUTES;
    try {
      const raw = s.getItem(LIMIT_KEY);
      if (!raw) return DEFAULT_LIMIT_MINUTES;
      const parsed = JSON.parse(raw);
      const minutes = Number(parsed && parsed.minutes);
      return ALLOWED_LIMITS.includes(minutes) ? minutes : DEFAULT_LIMIT_MINUTES;
    } catch (e) {
      return DEFAULT_LIMIT_MINUTES;
    }
  }

  function saveLimitMinutes(minutes, storage) {
    const value = ALLOWED_LIMITS.includes(Number(minutes)) ? Number(minutes) : DEFAULT_LIMIT_MINUTES;
    const payload = { schemaVersion: 1, minutes: value, updatedAt: new Date().toISOString() };
    const s = getStorage(storage);
    if (s && typeof s.setItem === 'function') {
      try { s.setItem(LIMIT_KEY, JSON.stringify(payload)); } catch (e) { /* 저장 실패는 무시 */ }
    }
    return payload;
  }

  function loadUsage(storage, now) {
    const today = dateKey(now);
    const s = getStorage(storage);
    if (!s || typeof s.getItem !== 'function') return { date: today, usedMs: 0 };
    try {
      const raw = s.getItem(USAGE_KEY);
      if (!raw) return { date: today, usedMs: 0 };
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.date !== today) return { date: today, usedMs: 0 };
      return { date: today, usedMs: Math.max(0, Number(parsed.usedMs) || 0) };
    } catch (e) {
      return { date: today, usedMs: 0 };
    }
  }

  function saveUsage(usage, storage) {
    const normalized = {
      schemaVersion: 1,
      date: usage && usage.date ? String(usage.date) : dateKey(),
      usedMs: Math.max(0, Number(usage && usage.usedMs) || 0),
    };
    const s = getStorage(storage);
    if (s && typeof s.setItem === 'function') {
      try { s.setItem(USAGE_KEY, JSON.stringify(normalized)); } catch (e) { /* 무시 */ }
    }
    return normalized;
  }

  function remainingMs(usage, limitMinutes) {
    const limit = Number(limitMinutes);
    const safeLimit = Number.isFinite(limit) ? limit : DEFAULT_LIMIT_MINUTES;
    const used = Math.max(0, Number(usage && usage.usedMs) || 0);
    return Math.max(0, safeLimit * MS_PER_MINUTE - used);
  }

  function addUsage(usage, ms, now) {
    const today = dateKey(now);
    const base = usage && usage.date === today ? Math.max(0, Number(usage.usedMs) || 0) : 0;
    const delta = Math.max(0, Number(ms) || 0);
    return { date: today, usedMs: base + delta };
  }

  /** 저장소에서 바로 읽어 더하고 저장한다. */
  function addUsageMs(ms, now, storage) {
    const usage = loadUsage(storage, now);
    return saveUsage(addUsage(usage, ms, now), storage);
  }

  return Object.freeze({
    LIMIT_KEY,
    USAGE_KEY,
    ALLOWED_LIMITS,
    DEFAULT_LIMIT_MINUTES,
    MS_PER_MINUTE,
    dateKey,
    getLimitMinutes,
    saveLimitMinutes,
    loadUsage,
    saveUsage,
    remainingMs,
    addUsage,
    addUsageMs,
  });
});
