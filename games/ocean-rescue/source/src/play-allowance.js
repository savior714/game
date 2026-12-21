/**
 * Ocean Rescue copy of the shared daily play-allowance math.
 *
 * The Ocean bundle boundary accepts only modules under `src/`, so
 * `shared/domain/play-allowance.js` cannot be imported directly. This module
 * keeps the same storage keys and calculations; the admission contract test
 * compares it with the shared implementation so the two cannot drift apart.
 */
(function (root) {
  "use strict";

  var OceanRescue = root.OceanRescue = root.OceanRescue || {};

  var LIMIT_KEY = "aiden_play_time_limit_v1";
  var USAGE_KEY = "aiden_play_time_usage_v1";
  var ALLOWED_LIMITS = Object.freeze([15, 30, 60]);
  var DEFAULT_LIMIT_MINUTES = 30;
  var MS_PER_MINUTE = 60 * 1000;

  function getStorage(customStorage) {
    if (customStorage) {
      return customStorage;
    }
    if (typeof localStorage !== "undefined") {
      return localStorage;
    }
    return null;
  }

  function dateKey(now) {
    var d = new Date(typeof now === "number" ? now : Date.now());
    var month = String(d.getMonth() + 1).padStart(2, "0");
    var day = String(d.getDate()).padStart(2, "0");
    return d.getFullYear() + "-" + month + "-" + day;
  }

  function getLimitMinutes(storage) {
    var s = getStorage(storage);
    if (!s) {
      return DEFAULT_LIMIT_MINUTES;
    }
    try {
      var raw = s.getItem(LIMIT_KEY);
      if (!raw) {
        return DEFAULT_LIMIT_MINUTES;
      }
      var parsed = JSON.parse(raw);
      var minutes = Number(parsed && parsed.minutes);
      return ALLOWED_LIMITS.indexOf(minutes) !== -1 ? minutes : DEFAULT_LIMIT_MINUTES;
    } catch (e) {
      return DEFAULT_LIMIT_MINUTES;
    }
  }

  function saveLimitMinutes(minutes, storage) {
    var value =
      ALLOWED_LIMITS.indexOf(Number(minutes)) !== -1
        ? Number(minutes)
        : DEFAULT_LIMIT_MINUTES;
    var payload = {
      schemaVersion: 1,
      minutes: value,
      updatedAt: new Date().toISOString(),
    };
    var s = getStorage(storage);
    if (s && typeof s.setItem === "function") {
      try {
        s.setItem(LIMIT_KEY, JSON.stringify(payload));
      } catch (e) {
        /* 저장 실패는 무시 */
      }
    }
    return payload;
  }

  function loadUsage(storage, now) {
    var today = dateKey(now);
    var s = getStorage(storage);
    if (!s || typeof s.getItem !== "function") {
      return { date: today, usedMs: 0 };
    }
    try {
      var raw = s.getItem(USAGE_KEY);
      if (!raw) {
        return { date: today, usedMs: 0 };
      }
      var parsed = JSON.parse(raw);
      if (!parsed || parsed.date !== today) {
        return { date: today, usedMs: 0 };
      }
      return { date: today, usedMs: Math.max(0, Number(parsed.usedMs) || 0) };
    } catch (e) {
      return { date: today, usedMs: 0 };
    }
  }

  function saveUsage(usage, storage) {
    var normalized = {
      schemaVersion: 1,
      date: usage && usage.date ? String(usage.date) : dateKey(),
      usedMs: Math.max(0, Number(usage && usage.usedMs) || 0),
    };
    var s = getStorage(storage);
    if (s && typeof s.setItem === "function") {
      try {
        s.setItem(USAGE_KEY, JSON.stringify(normalized));
      } catch (e) {
        /* 무시 */
      }
    }
    return normalized;
  }

  function remainingMs(usage, limitMinutes) {
    var limit = Number(limitMinutes);
    var safeLimit = isFinite(limit) ? limit : DEFAULT_LIMIT_MINUTES;
    var used = Math.max(0, Number(usage && usage.usedMs) || 0);
    return Math.max(0, safeLimit * MS_PER_MINUTE - used);
  }

  function addUsage(usage, ms, now) {
    var today = dateKey(now);
    var base =
      usage && usage.date === today ? Math.max(0, Number(usage.usedMs) || 0) : 0;
    var delta = Math.max(0, Number(ms) || 0);
    return { date: today, usedMs: base + delta };
  }

  function addUsageMs(ms, now, storage) {
    var usage = loadUsage(storage, now);
    return saveUsage(addUsage(usage, ms, now), storage);
  }

  OceanRescue.PlayAllowance = Object.freeze({
    LIMIT_KEY: LIMIT_KEY,
    USAGE_KEY: USAGE_KEY,
    ALLOWED_LIMITS: ALLOWED_LIMITS,
    DEFAULT_LIMIT_MINUTES: DEFAULT_LIMIT_MINUTES,
    MS_PER_MINUTE: MS_PER_MINUTE,
    dateKey: dateKey,
    getLimitMinutes: getLimitMinutes,
    saveLimitMinutes: saveLimitMinutes,
    loadUsage: loadUsage,
    saveUsage: saveUsage,
    remainingMs: remainingMs,
    addUsage: addUsage,
    addUsageMs: addUsageMs,
  });
})(typeof window !== "undefined" ? window : this);
