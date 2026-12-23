/**
 * EnglishStageStore - 단어마다 확인 단계를 기록하는 저장소
 *
 * 확인 단계: 1 보기 고르기, 2 빈칸 채우기, 3 직접 입력.
 * 직접 입력을 맞힌 단어는 review=true가 되고 가끔 고르기 복습 문제로 다시 나옵니다.
 * 주간 단어는 일반 단어와 기록 키를 나누되(w: 접두사), 같은 영어 단어가
 * 다음 주에도 나오면 같은 주간 기록을 이어 씁니다.
 */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'aiden_english_word_stages_v1';
  var SCHEMA_VERSION = 1;

  function storage() {
    try {
      if (typeof localStorage !== 'undefined' && localStorage) return localStorage;
    } catch (e) { /* 무시 */ }
    return null;
  }

  function normalizeRecord(raw) {
    var rec = raw && typeof raw === 'object' ? raw : {};
    var stage = Math.floor(Number(rec.stage));
    if (!(stage >= 1 && stage <= 3)) stage = 1;
    return {
      stage: stage,
      review: stage === 3 && rec.review === true,
      // 주간 시험에서 틀린 단어 표시. 단계(stage)와는 별개로 유지된다.
      needsReview: rec.needsReview === true,
      nextDir: rec.nextDir === 'en2ko' ? 'en2ko' : 'ko2en',
      updatedAt: Math.max(0, Number(rec.updatedAt) || 0),
    };
  }

  function emptyStore() {
    return { schemaVersion: SCHEMA_VERSION, words: {}, _updated_at: 0 };
  }

  function load() {
    var store = storage();
    if (!store) return emptyStore();
    try {
      const raw = store.getItem(STORAGE_KEY);
      if (!raw) return emptyStore();
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || !parsed.words || typeof parsed.words !== 'object') {
        return emptyStore();
      }
      const data = emptyStore();
      data._updated_at = Math.max(0, Number(parsed._updated_at) || 0);
      Object.keys(parsed.words).forEach(function (key) {
        if (key) data.words[key] = normalizeRecord(parsed.words[key]);
      });
      return data;
    } catch (e) {
      return emptyStore();
    }
  }

  var data = load();

  function save() {
    data._updated_at = Date.now();
    var store = storage();
    if (store) {
      try { store.setItem(STORAGE_KEY, JSON.stringify(data)); } catch (e) { /* 무시 */ }
    }
    if (global && global.SyncEngine && typeof global.SyncEngine.pushStats === 'function') {
      try { global.SyncEngine.pushStats(STORAGE_KEY, data); } catch (e) { /* 무시 */ }
    }
  }

  function keyFor(en, isWeekly) {
    var word = String(en || '').trim().toLowerCase();
    return (isWeekly ? 'w:' : 'g:') + word;
  }

  function getRecord(key) {
    var rec = data.words[key];
    return rec ? normalizeRecord(rec) : { stage: 1, review: false, nextDir: 'ko2en', updatedAt: 0 };
  }

  function putRecord(key, rec) {
    var prev = data.words[key] || null;
    var merged = Object.assign({}, rec);
    // 복습 표시는 소비할 때만 지운다. 단계 갱신 때문에 사라지면 안 된다.
    if (merged.needsReview === undefined && prev) {
      merged.needsReview = prev.needsReview === true;
    }
    var next = normalizeRecord(merged);
    next.updatedAt = Date.now();
    data.words[key] = next;
    save();
    return normalizeRecord(next);
  }

  /** 주간 시험 등 외부 확인에서 틀린 단어를 복습 대상으로 표시한다. 단계는 건드리지 않는다. */
  function markNeedsReview(key) {
    var rec = getRecord(key);
    return putRecord(key, {
      stage: rec.stage,
      review: rec.review,
      nextDir: rec.nextDir,
      needsReview: true,
    });
  }

  /** 복습을 한 번 하고 나면 표시를 지운다. */
  function consumeNeedsReview(key) {
    var rec = getRecord(key);
    if (!rec.needsReview) return rec;
    return putRecord(key, {
      stage: rec.stage,
      review: rec.review,
      nextDir: rec.nextDir,
      needsReview: false,
    });
  }

  function toggleDirection(key) {
    // 보기 방향은 세션 안의 번갈아 출제용이라 저장소에 쓰지 않고 메모리에만 남깁니다.
    var rec = getRecord(key);
    var used = rec.nextDir;
    rec.nextDir = used === 'ko2en' ? 'en2ko' : 'ko2en';
    data.words[key] = rec;
    return used;
  }

  /** 첫 시도 결과를 단계에 반영합니다. */
  function applyFirstResult(key, correct, wasReview) {
    var rec = getRecord(key);
    if (wasReview || rec.review) {
      if (correct) return putRecord(key, { stage: 3, review: true, nextDir: rec.nextDir });
      return putRecord(key, { stage: 1, review: false, nextDir: rec.nextDir });
    }
    if (correct) {
      if (rec.stage >= 3) return putRecord(key, { stage: 3, review: true, nextDir: rec.nextDir });
      return putRecord(key, { stage: rec.stage + 1, review: false, nextDir: rec.nextDir });
    }
    return putRecord(key, { stage: Math.max(1, rec.stage - 1), review: false, nextDir: rec.nextDir });
  }

  /**
   * 다시 푼 결과를 반영합니다.
   * 다시 풀어 맞히면 원래 단계를 유지하고, 다시 틀리면 한 단계 내립니다.
   * stageBefore는 첫 시도 전에 기억해 둔 단계입니다.
   */
  function applyRetryResult(key, correct, stageBefore, wasReview) {
    var rec = getRecord(key);
    if (wasReview || rec.review) {
      if (correct) return putRecord(key, { stage: 3, review: true, nextDir: rec.nextDir });
      return putRecord(key, { stage: 1, review: false, nextDir: rec.nextDir });
    }
    var keep = Math.floor(Number(stageBefore));
    if (!(keep >= 1 && keep <= 3)) keep = rec.stage;
    if (correct) {
      return putRecord(key, { stage: keep, review: false, nextDir: rec.nextDir });
    }
    // 첫 시도에서 이미 한 단계 내린 상태이므로, 다시 틀리면 원래 단계보다 한 단계 아래를 유지합니다.
    return putRecord(key, { stage: Math.max(1, keep - 1), review: false, nextDir: rec.nextDir });
  }

  function reload() {
    data = load();
    return data;
  }

  global.EnglishStageStore = {
    STORAGE_KEY: STORAGE_KEY,
    SCHEMA_VERSION: SCHEMA_VERSION,
    keyFor: keyFor,
    getRecord: getRecord,
    putRecord: putRecord,
    toggleDirection: toggleDirection,
    applyFirstResult: applyFirstResult,
    applyRetryResult: applyRetryResult,
    markNeedsReview: markNeedsReview,
    consumeNeedsReview: consumeNeedsReview,
    reload: reload,
    getData: function () { return data; },
  };
})(typeof window !== 'undefined' ? window : globalThis);
