/**
 * @fileoverview 보호자 PIN 잠금 (Guardian PIN)
 * @module guardian-pin
 *
 * 보호자 화면(보상 초기화·복원·토큰 발급)을 아이가 열지 못하게 짧은 PIN으로 막는다.
 * - PIN은 평문으로 저장하지 않고, 무작위 salt와 함께 SHA-256 해시로 저장한다.
 * - 5회 틀리면 1분 동안 잠근다.
 * - PIN을 잊으면 설정할 때 한 번만 보여 준 "복구 코드"로 다시 정한다.
 *
 * 해시 계산(crypto.subtle)은 비동기라서 이 모듈의 함수도 Promise를 돌려준다.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.GuardianPin = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const STORAGE_KEY = 'aiden_guardian_pin_v1';
  const SCHEMA_VERSION = 1;
  const MAX_ATTEMPTS = 5;
  const LOCK_MS = 60 * 1000;
  const PIN_PATTERN = /^[0-9]{4,6}$/;
  const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const RECOVERY_LENGTH = 8;

  function getStorage(customStorage) {
    if (customStorage) return customStorage;
    if (typeof localStorage !== 'undefined') return localStorage;
    return null;
  }

  function getCrypto(customCrypto) {
    if (customCrypto && customCrypto.subtle) return customCrypto;
    if (typeof crypto !== 'undefined' && crypto && crypto.subtle) return crypto;
    if (typeof globalThis !== 'undefined' && globalThis.crypto && globalThis.crypto.subtle) return globalThis.crypto;
    return null;
  }

  function isSupported() {
    return getCrypto(null) !== null;
  }

  function toHex(buffer) {
    const bytes = new Uint8Array(buffer);
    let out = '';
    for (const byte of bytes) out += byte.toString(16).padStart(2, '0');
    return out;
  }

  function randomHex(byteCount, customCrypto) {
    const c = getCrypto(customCrypto);
    const bytes = new Uint8Array(byteCount);
    if (c && typeof c.getRandomValues === 'function') {
      c.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    return toHex(bytes.buffer);
  }

  async function sha256Hex(text, customCrypto) {
    const c = getCrypto(customCrypto);
    if (!c) throw new Error('crypto-unavailable');
    const data = new TextEncoder().encode(String(text));
    const digest = await c.subtle.digest('SHA-256', data);
    return toHex(digest);
  }

  function isValidPin(pin) {
    return PIN_PATTERN.test(String(pin));
  }

  function generateRecoveryCode(rng) {
    const pick = typeof rng === 'function' ? rng : Math.random;
    let code = '';
    for (let i = 0; i < RECOVERY_LENGTH; i++) {
      code += RECOVERY_ALPHABET[Math.floor(pick() * RECOVERY_ALPHABET.length) % RECOVERY_ALPHABET.length];
    }
    return code;
  }

  function normalizeCode(code) {
    return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  function normalizeRecord(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (raw.schemaVersion !== SCHEMA_VERSION) return null;
    if (typeof raw.salt !== 'string' || !raw.salt) return null;
    if (typeof raw.pinHash !== 'string' || !raw.pinHash) return null;
    return {
      schemaVersion: SCHEMA_VERSION,
      salt: raw.salt,
      pinHash: raw.pinHash,
      recoveryHash: typeof raw.recoveryHash === 'string' ? raw.recoveryHash : '',
      attempts: Math.max(0, Number(raw.attempts) || 0),
      lockedUntil: Math.max(0, Number(raw.lockedUntil) || 0),
      updatedAt: Number(raw.updatedAt) || 0,
    };
  }

  function loadRecord(options) {
    const opts = options || {};
    const storage = getStorage(opts.storage);
    if (!storage || typeof storage.getItem !== 'function') return null;
    try {
      const raw = storage.getItem(opts.key || STORAGE_KEY);
      if (!raw) return null;
      return normalizeRecord(JSON.parse(raw));
    } catch (e) {
      return null;
    }
  }

  function saveRecord(record, options) {
    const opts = options || {};
    const normalized = normalizeRecord(record);
    if (!normalized) return null;
    const storage = getStorage(opts.storage);
    if (storage && typeof storage.setItem === 'function') {
      try { storage.setItem(opts.key || STORAGE_KEY, JSON.stringify(normalized)); } catch (e) {}
    }
    return normalized;
  }

  function clearRecord(options) {
    const opts = options || {};
    const storage = getStorage(opts.storage);
    if (storage && typeof storage.removeItem === 'function') {
      try { storage.removeItem(opts.key || STORAGE_KEY); } catch (e) {}
    }
  }

  /**
   * PIN과 복구 코드를 새로 만든다. 복구 코드는 여기서만 돌려주고 저장되지 않는다.
   * @returns {Promise<{record: Object, recoveryCode: string}|null>}
   */
  async function setup(pin, options) {
    const opts = options || {};
    if (!isValidPin(pin)) return null;
    const recoveryCode = generateRecoveryCode(opts.rng);
    const salt = randomHex(16, opts.crypto);
    const record = {
      schemaVersion: SCHEMA_VERSION,
      salt,
      pinHash: await sha256Hex(`${salt}:${pin}`, opts.crypto),
      recoveryHash: await sha256Hex(`${salt}:${recoveryCode}`, opts.crypto),
      attempts: 0,
      lockedUntil: 0,
      updatedAt: Number(opts.now) || Date.now(),
    };
    return { record, recoveryCode };
  }

  async function verifyPin(record, pin, options) {
    const normalized = normalizeRecord(record);
    if (!normalized || !isValidPin(pin)) return false;
    const hash = await sha256Hex(`${normalized.salt}:${pin}`, options && options.crypto);
    return hash === normalized.pinHash;
  }

  async function verifyRecoveryCode(record, code, options) {
    const normalized = normalizeRecord(record);
    const cleaned = normalizeCode(code);
    if (!normalized || !normalized.recoveryHash || !cleaned) return false;
    const hash = await sha256Hex(`${normalized.salt}:${cleaned}`, options && options.crypto);
    return hash === normalized.recoveryHash;
  }

  function canAttempt(record, now) {
    if (!record) return true;
    const at = typeof now === 'number' ? now : Date.now();
    return !(Number(record.lockedUntil) > at);
  }

  function remainingLockMs(record, now) {
    if (!record) return 0;
    const at = typeof now === 'number' ? now : Date.now();
    return Math.max(0, (Number(record.lockedUntil) || 0) - at);
  }

  /** 틀린 PIN을 기록한다. 5회째에 잠기고, 잠금이 끝나면 다시 5회가 주어진다. */
  function registerFailure(record, now) {
    const normalized = normalizeRecord(record);
    if (!normalized) return null;
    const at = typeof now === 'number' ? now : Date.now();
    const attempts = normalized.attempts + 1;
    if (attempts >= MAX_ATTEMPTS) {
      return { ...normalized, attempts: 0, lockedUntil: at + LOCK_MS, updatedAt: at };
    }
    return { ...normalized, attempts, updatedAt: at };
  }

  function registerSuccess(record, now) {
    const normalized = normalizeRecord(record);
    if (!normalized) return null;
    return { ...normalized, attempts: 0, lockedUntil: 0, updatedAt: typeof now === 'number' ? now : Date.now() };
  }

  return {
    STORAGE_KEY,
    SCHEMA_VERSION,
    MAX_ATTEMPTS,
    LOCK_MS,
    isSupported,
    isValidPin,
    generateRecoveryCode,
    normalizeCode,
    loadRecord,
    saveRecord,
    clearRecord,
    setup,
    verifyPin,
    verifyRecoveryCode,
    canAttempt,
    remainingLockMs,
    registerFailure,
    registerSuccess,
    sha256Hex,
  };
});
