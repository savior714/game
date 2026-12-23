/**
 * @fileoverview AidenGame 주간 영단어 단일 진실 소스 (Canonical Weekly Vocabulary Store)
 * @module learning/english/weekly-vocabulary-store
 *
 * 주간 단어 시험과 일반 영어 퀴즈, 보호자 화면이 공유하는 단일 canonical weekly vocabulary authority.
 * 동일 철자(spelling)의 서로 다른 뜻/description(multi-sense)을 itemId로 고유 식별하며,
 * 학원 시험 원문(academyDescription)을 보존한다.
 *
 * 2026-12 개편: 저장 키를 새 캐시 키로 옮겨 예전에 저장된 주간 단어장을 읽지 않는다.
 * 기본 세트를 지어내지 않으며, 서버(계정별 정본)가 내려준 내용만 쓴다.
 */

(function (root, factory) {
  'use strict';
  var store = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = store;
  }
  if (root) {
    root.WeeklyVocabularyStore = store;
  }
  if (typeof globalThis !== 'undefined') {
    globalThis.WeeklyVocabularyStore = store;
  }
})(typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  // 예전 키('aiden_canonical_weekly_vocabulary_v1', 'englishWeeklyWords')는 일부러 읽지 않는다.
  var CANONICAL_STORAGE_KEY = 'aiden_weekly_vocabulary_v2';
  var LEGACY_STORAGE_KEY = 'englishWeeklyWords';
  var SCHEMA_VERSION = 1;
  var UNASSIGNED_SET_ID = 'unassigned';

  function _getStorage(customStorage) {
    if (customStorage) return customStorage;
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) return globalThis.localStorage;
    if (typeof localStorage !== 'undefined') return localStorage;
    return null;
  }

  function _hashString(str) {
    var hash = 5381;
    var s = String(str || '');
    for (let i = 0; i < s.length; i++) {
      hash = ((hash << 5) + hash) + s.charCodeAt(i);
      hash = hash & hash;
    }
    return (hash >>> 0).toString(16);
  }

  function createItemId(setId, word, description) {
    var sId = String(setId || UNASSIGNED_SET_ID).trim().toLowerCase();
    var w = String(word || '').trim().toLowerCase();
    var dHash = _hashString(String(description || '').trim());
    return sId + '-' + w + '-' + dHash;
  }

  function createItem(setId, rawItem) {
    var word = String(rawItem.word || rawItem.answer || rawItem.en || '').trim();
    var desc = String(rawItem.academyDescription !== undefined ? rawItem.academyDescription : (rawItem.prompt !== undefined ? rawItem.prompt : (rawItem.description || '')));
    var sId = String(setId || UNASSIGNED_SET_ID).trim();
    var id = rawItem.itemId || rawItem.id || createItemId(sId, word, desc);
    return {
      itemId: id,
      id: id,
      word: word,
      answer: word,
      academyDescription: desc,
      prompt: desc,
      ko: rawItem.ko || '',
      icon: rawItem.icon || '',
      acceptedAnswers: Array.isArray(rawItem.acceptedAnswers) ? rawItem.acceptedAnswers.slice() : []
    };
  }

  /**
   * 서버에서 온 세트가 아직 없는 계정의 기본값. 예전 학기 단어를 지어내지 않는다.
   */
  function buildEmptySet(setId) {
    var sId = String(setId || '').trim();
    return {
      schemaVersion: SCHEMA_VERSION,
      setId: sId,
      testDate: sId,
      title: '주간 영단어',
      revision: 0,
      contentFingerprint: '',
      items: [],
      _updated_at: 0,
      registeredAt: null,
      updatedAt: null
    };
  }

  function validateSet(set) {
    if (!set || typeof set !== 'object') return false;
    if (set.schemaVersion !== SCHEMA_VERSION && set.schemaVersion !== undefined) return false;
    if (typeof set.setId !== 'string' || !set.setId.trim()) return false;
    if (!Array.isArray(set.items) || set.items.length === 0) return false;
    for (let i = 0; i < set.items.length; i++) {
      const item = set.items[i];
      if (!item || typeof item !== 'object') return false;
      const id = item.itemId || item.id;
      if (id !== undefined && (typeof id !== 'string' || !id)) return false;
      const word = item.word || item.answer;
      if (typeof word !== 'string' || !word.trim()) return false;
      const desc = item.academyDescription !== undefined ? item.academyDescription : item.prompt;
      if (typeof desc !== 'string') return false;
    }
    return true;
  }

  function toLegacyProjection(canonicalSet) {
    if (!canonicalSet || !Array.isArray(canonicalSet.items)) return [];
    return canonicalSet.items.map(function (it) {
      return {
        en: it.word || it.answer,
        ko: it.ko || '',
        icon: it.icon || ''
      };
    });
  }

  function getCurrentSet(customStorage) {
    var storage = _getStorage(customStorage);
    if (!storage) return buildEmptySet();

    try {
      const raw = storage.getItem(CANONICAL_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (validateSet(parsed)) return parsed;
      }
    } catch (e) {
      // 깨진 캐시는 없는 것으로 본다(예전 값을 되살리지 않는다).
    }

    return buildEmptySet();
  }

  /**
   * hydrateFromRemote: Store a remote-originated payload into localStorage.
   * Preserves all remote timestamps exactly as-is.
   * Does NOT push to cloud (it came FROM cloud).
   */
  function hydrateFromRemote(remotePayload, customStorage) {
    if (!remotePayload || typeof remotePayload !== 'object') {
      throw new Error('Invalid remote payload for hydration');
    }
    var set = {
      schemaVersion: remotePayload.schemaVersion || SCHEMA_VERSION,
      setId: String(remotePayload.setId || remotePayload.testDate || '').trim(),
      testDate: String(remotePayload.testDate || remotePayload.setId || '').trim(),
      title: remotePayload.title || '주간 영단어',
      revision: typeof remotePayload.revision === 'number' ? remotePayload.revision : 1,
      contentFingerprint: remotePayload.contentFingerprint || '',
      items: Array.isArray(remotePayload.items) ? remotePayload.items.slice() : [],
      _updated_at: remotePayload._updated_at,
      registeredAt: remotePayload.registeredAt,
      updatedAt: remotePayload.updatedAt,
      _mutationAuthority: remotePayload._mutationAuthority || 'server_rpc'
    };
    if (!validateSet(set)) {
      throw new Error('Invalid remote payload schema');
    }
    var storage = _getStorage(customStorage);
    if (!storage) return false;

    set.items = set.items.map(function (it) {
      return createItem(set.setId, it);
    });

    try {
      storage.setItem(CANONICAL_STORAGE_KEY, JSON.stringify(set));
      return true;
    } catch (e) {
      return false;
    }
  }

  /**
   * saveLocalMutation: Store a locally-mutated payload.
   * Generates fresh timestamp (new mutation version).
   * Does NOT push to cloud for server-authoritative keys.
   * Guardian local edits should go through server RPC instead.
   */
  function saveLocalMutation(rawSet, customStorage) {
    if (!rawSet || typeof rawSet !== 'object') {
      throw new Error('Invalid CurrentWeeklyVocabularySet schema');
    }
    var now = new Date();
    var nowIso = now.toISOString();
    var nowMs = now.getTime();

    var set = {
      schemaVersion: rawSet.schemaVersion || SCHEMA_VERSION,
      setId: String(rawSet.setId || rawSet.testDate || '').trim(),
      testDate: String(rawSet.testDate || rawSet.setId || '').trim(),
      title: rawSet.title || '주간 영단어',
      revision: typeof rawSet.revision === 'number' ? rawSet.revision : 1,
      contentFingerprint: rawSet.contentFingerprint || '',
      items: Array.isArray(rawSet.items) ? rawSet.items.slice() : [],
      _updated_at: nowMs,
      registeredAt: rawSet.registeredAt || nowIso,
      updatedAt: nowIso,
      _mutationAuthority: 'local_guardian'
    };
    if (!validateSet(set)) {
      throw new Error('Invalid CurrentWeeklyVocabularySet schema');
    }
    var storage = _getStorage(customStorage);
    if (!storage) return false;

    set.items = set.items.map(function (it) {
      return createItem(set.setId, it);
    });

    try {
      storage.setItem(CANONICAL_STORAGE_KEY, JSON.stringify(set));
      return true;
    } catch (e) {
      return false;
    }
  }

  /**
   * saveCurrentSet: Backward-compatible wrapper.
   * Detects remote vs local origin by _mutationAuthority tag.
   * - Remote payloads (server_rpc): delegates to hydrateFromRemote
   * - Local payloads: delegates to saveLocalMutation
   */
  function saveCurrentSet(rawSet, customStorage) {
    if (!rawSet || typeof rawSet !== 'object') {
      throw new Error('Invalid CurrentWeeklyVocabularySet schema');
    }
    if (rawSet._mutationAuthority === 'server_rpc') {
      return hydrateFromRemote(rawSet, customStorage);
    }
    return saveLocalMutation(rawSet, customStorage);
  }

  /** 계정 전환 등으로 이 기기의 주간 단어 캐시를 비울 때 쓴다. */
  function clear(customStorage) {
    var storage = _getStorage(customStorage);
    if (!storage) return false;
    try {
      storage.removeItem(CANONICAL_STORAGE_KEY);
      return true;
    } catch (e) {
      return false;
    }
  }

  return Object.freeze({
    SCHEMA_VERSION: SCHEMA_VERSION,
    CANONICAL_STORAGE_KEY: CANONICAL_STORAGE_KEY,
    LEGACY_STORAGE_KEY: LEGACY_STORAGE_KEY,
    UNASSIGNED_SET_ID: UNASSIGNED_SET_ID,
    createItemId: createItemId,
    createItem: createItem,
    buildEmptySet: buildEmptySet,
    validateSet: validateSet,
    toLegacyProjection: toLegacyProjection,
    getCurrentSet: getCurrentSet,
    hydrateFromRemote: hydrateFromRemote,
    saveLocalMutation: saveLocalMutation,
    saveCurrentSet: saveCurrentSet,
    clear: clear
  });
});
