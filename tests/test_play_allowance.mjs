import test from 'node:test';
import assert from 'node:assert/strict';
import PlayAllowance from '../shared/domain/play-allowance.js';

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

const DAY1 = new Date(2026, 0, 5, 10, 0, 0).getTime();
const DAY2 = new Date(2026, 0, 6, 10, 0, 0).getTime();

test('PlayAllowance defaults to 30 minutes', () => {
  const storage = new MockStorage();
  assert.equal(PlayAllowance.getLimitMinutes(storage), 30);
});

test('PlayAllowance only accepts 15, 30 or 60 minutes', () => {
  const storage = new MockStorage();
  assert.equal(PlayAllowance.saveLimitMinutes(15, storage).minutes, 15);
  assert.equal(PlayAllowance.getLimitMinutes(storage), 15);
  assert.equal(PlayAllowance.saveLimitMinutes(60, storage).minutes, 60);
  assert.equal(PlayAllowance.getLimitMinutes(storage), 60);
  assert.equal(PlayAllowance.saveLimitMinutes(45, storage).minutes, 30);
  assert.equal(PlayAllowance.getLimitMinutes(storage), 30);
});

test('PlayAllowance usage resets on a new day', () => {
  const storage = new MockStorage();
  PlayAllowance.saveUsage({ date: PlayAllowance.dateKey(DAY1), usedMs: 5 * 60000 }, storage);

  assert.equal(PlayAllowance.loadUsage(storage, DAY1).usedMs, 5 * 60000);
  assert.equal(PlayAllowance.loadUsage(storage, DAY2).usedMs, 0);
});

test('PlayAllowance remaining never goes below zero', () => {
  const usage = { date: '2026-01-05', usedMs: 40 * 60000 };
  assert.equal(PlayAllowance.remainingMs(usage, 30), 0);
  assert.equal(PlayAllowance.remainingMs({ date: '2026-01-05', usedMs: 10 * 60000 }, 30), 20 * 60000);
});

test('PlayAllowance adds usage within the same day and resets across days', () => {
  const usage = { date: PlayAllowance.dateKey(DAY1), usedMs: 1000 };
  assert.equal(PlayAllowance.addUsage(usage, 500, DAY1).usedMs, 1500);
  assert.equal(PlayAllowance.addUsage(usage, 500, DAY2).usedMs, 500);
});

test('PlayAllowance.addUsageMs persists the accumulated usage', () => {
  const storage = new MockStorage();
  PlayAllowance.addUsageMs(2000, DAY1, storage);
  PlayAllowance.addUsageMs(3000, DAY1, storage);

  assert.equal(PlayAllowance.loadUsage(storage, DAY1).usedMs, 5000);
});

test('PlayAllowance ignores corrupted storage', () => {
  const storage = new MockStorage();
  storage.setItem(PlayAllowance.USAGE_KEY, '{broken');
  storage.setItem(PlayAllowance.LIMIT_KEY, '{broken');

  assert.equal(PlayAllowance.loadUsage(storage, DAY1).usedMs, 0);
  assert.equal(PlayAllowance.getLimitMinutes(storage), 30);
});
