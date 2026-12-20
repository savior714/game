import test from 'node:test';
import assert from 'node:assert/strict';
import GuardianPin from '../learning/reward/guardian/guardian-pin.js';

class MockStorage {
  constructor() {
    this.map = new Map();
  }
  getItem(key) {
    return this.map.has(key) ? this.map.get(key) : null;
  }
  setItem(key, value) {
    this.map.set(key, String(value));
  }
  removeItem(key) {
    this.map.delete(key);
  }
}

test('GuardianPin setup stores hashes, never the PIN, and returns a one-time recovery code', async () => {
  const { record, recoveryCode } = await GuardianPin.setup('1234', { now: 1000 });

  assert.ok(record.pinHash);
  assert.ok(record.recoveryHash);
  assert.notEqual(record.pinHash, '1234');
  assert.equal(record.pinHash.includes('1234'), false);
  assert.equal(record.salt.length, 32);
  assert.equal(recoveryCode.length, 8);
  assert.equal(record.attempts, 0);
  assert.equal(record.lockedUntil, 0);
});

test('GuardianPin verifies only the right PIN', async () => {
  const { record } = await GuardianPin.setup('1234');

  assert.equal(await GuardianPin.verifyPin(record, '1234'), true);
  assert.equal(await GuardianPin.verifyPin(record, '9999'), false);
  assert.equal(await GuardianPin.verifyPin(record, '12'), false);
  assert.equal(await GuardianPin.verifyPin(null, '1234'), false);
});

test('GuardianPin recovery code is case and punctuation tolerant', async () => {
  const { record, recoveryCode } = await GuardianPin.setup('1234');

  assert.equal(await GuardianPin.verifyRecoveryCode(record, recoveryCode.toLowerCase()), true);
  assert.equal(await GuardianPin.verifyRecoveryCode(record, ` ${recoveryCode} `), true);
  assert.equal(await GuardianPin.verifyRecoveryCode(record, 'ZZZZZZZZ'), false);
});

test('GuardianPin locks for a minute after five wrong attempts', () => {
  let record = {
    schemaVersion: 1, salt: 'salt', pinHash: 'hash', recoveryHash: '',
    attempts: 0, lockedUntil: 0, updatedAt: 0,
  };

  for (let i = 0; i < 4; i++) record = GuardianPin.registerFailure(record, 1000);
  assert.equal(GuardianPin.canAttempt(record, 1000), true);

  record = GuardianPin.registerFailure(record, 1000);
  assert.equal(GuardianPin.canAttempt(record, 1000), false);
  assert.equal(GuardianPin.remainingLockMs(record, 1000), GuardianPin.LOCK_MS);
  assert.equal(GuardianPin.canAttempt(record, 1000 + GuardianPin.LOCK_MS), true);
});

test('GuardianPin success clears attempts and lock', () => {
  const record = GuardianPin.registerSuccess({
    schemaVersion: 1, salt: 'salt', pinHash: 'hash', recoveryHash: '',
    attempts: 3, lockedUntil: 5000, updatedAt: 0,
  }, 1000);

  assert.equal(record.attempts, 0);
  assert.equal(record.lockedUntil, 0);
  assert.equal(record.updatedAt, 1000);
});

test('GuardianPin storage round-trips and ignores corrupted records', () => {
  const storage = new MockStorage();
  GuardianPin.saveRecord({
    schemaVersion: 1, salt: 'salt', pinHash: 'hash', recoveryHash: 'recovery',
    attempts: 1, lockedUntil: 0, updatedAt: 5,
  }, { storage });

  const loaded = GuardianPin.loadRecord({ storage });
  assert.equal(loaded.pinHash, 'hash');
  assert.equal(loaded.recoveryHash, 'recovery');

  storage.setItem(GuardianPin.STORAGE_KEY, '{broken');
  assert.equal(GuardianPin.loadRecord({ storage }), null);

  storage.setItem(GuardianPin.STORAGE_KEY, JSON.stringify({ schemaVersion: 99 }));
  assert.equal(GuardianPin.loadRecord({ storage }), null);
});

test('GuardianPin accepts only 4-6 digit PINs', () => {
  assert.equal(GuardianPin.isValidPin('1234'), true);
  assert.equal(GuardianPin.isValidPin('123456'), true);
  assert.equal(GuardianPin.isValidPin('123'), false);
  assert.equal(GuardianPin.isValidPin('1234567'), false);
  assert.equal(GuardianPin.isValidPin('12a4'), false);
  assert.equal(GuardianPin.isValidPin(''), false);
});
