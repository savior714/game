import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import {
  ALLOWED_LIMITS,
  DEFAULT_LIMIT_MINUTES,
  LIMIT_KEY,
  MS_PER_MINUTE,
  USAGE_KEY,
  addUsage,
  addUsageMs,
  dateKey,
  getLimitMinutes,
  loadUsage,
  remainingMs,
  saveUsage,
} from './playAllowance';

interface SharedAllowance {
  LIMIT_KEY: string;
  USAGE_KEY: string;
  ALLOWED_LIMITS: readonly number[];
  DEFAULT_LIMIT_MINUTES: number;
  MS_PER_MINUTE: number;
  dateKey(now?: number): string;
  getLimitMinutes(storage?: Storage): number;
  loadUsage(storage?: Storage, now?: number): { date: string; usedMs: number };
  saveUsage(
    usage: { date: string; usedMs: number },
    storage?: Storage,
  ): { schemaVersion: number; date: string; usedMs: number };
  remainingMs(usage: { date: string; usedMs: number }, limitMinutes: number): number;
  addUsage(
    usage: { date: string; usedMs: number },
    ms: number,
    now?: number,
  ): { date: string; usedMs: number };
  addUsageMs(
    ms: number,
    now?: number,
    storage?: Storage,
  ): { date: string; usedMs: number };
}

const require = createRequire(import.meta.url);
const shared = require(
  '../../../../../shared/domain/play-allowance.js',
) as SharedAllowance;

class MemoryStorage implements Storage {
  private data = new Map<string, string>();

  get length(): number {
    return this.data.size;
  }

  clear(): void {
    this.data.clear();
  }

  getItem(key: string): string | null {
    const value = this.data.get(key);
    return value === undefined ? null : value;
  }

  key(index: number): string | null {
    return [...this.data.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.data.delete(key);
  }

  setItem(key: string, value: string): void {
    this.data.set(key, String(value));
  }
}

const NOW = 1700000000000;
const TOMORROW = NOW + 24 * 60 * 60 * 1000;

describe('playAllowance parity with shared/domain/play-allowance.js', () => {
  it('keeps the shared constants and storage keys', () => {
    expect(ALLOWED_LIMITS).toEqual(shared.ALLOWED_LIMITS);
    expect(LIMIT_KEY).toBe(shared.LIMIT_KEY);
    expect(USAGE_KEY).toBe(shared.USAGE_KEY);
    expect(DEFAULT_LIMIT_MINUTES).toBe(shared.DEFAULT_LIMIT_MINUTES);
    expect(MS_PER_MINUTE).toBe(shared.MS_PER_MINUTE);
  });

  it('derives the same day key', () => {
    expect(dateKey(NOW)).toBe(shared.dateKey(NOW));
    expect(dateKey(TOMORROW)).toBe(shared.dateKey(TOMORROW));
  });

  it('reads the same limit, including corrupt storage', () => {
    const local = new MemoryStorage();
    const reference = new MemoryStorage();
    for (const seeded of [null, '{"schemaVersion":1,"minutes":15}', '{broken']) {
      for (const storage of [local, reference]) {
        storage.removeItem(LIMIT_KEY);
        if (seeded !== null) storage.setItem(LIMIT_KEY, seeded);
      }
      expect(getLimitMinutes(local)).toBe(shared.getLimitMinutes(reference));
    }
  });

  it('computes the same remaining time', () => {
    for (const usedMs of [0, 1000, 30 * 60000, 45 * 60000]) {
      const usage = { date: dateKey(NOW), usedMs };
      for (const limit of [15, 30, 60]) {
        expect(remainingMs(usage, limit)).toBe(shared.remainingMs(usage, limit));
      }
    }
  });

  it('loads, saves and accumulates the same usage', () => {
    const local = new MemoryStorage();
    const reference = new MemoryStorage();

    expect(loadUsage(local, NOW)).toEqual(shared.loadUsage(reference, NOW));

    addUsageMs(2500, NOW, local);
    shared.addUsageMs(2500, NOW, reference);
    addUsageMs(1500, NOW + 1000, local);
    shared.addUsageMs(1500, NOW + 1000, reference);
    expect(loadUsage(local, NOW)).toEqual(shared.loadUsage(reference, NOW));

    // 날짜가 바뀌면 0부터 다시 센다.
    expect(loadUsage(local, TOMORROW)).toEqual(shared.loadUsage(reference, TOMORROW));
    expect(addUsage({ date: dateKey(NOW), usedMs: 1000 }, 500, TOMORROW)).toEqual(
      shared.addUsage({ date: shared.dateKey(NOW), usedMs: 1000 }, 500, TOMORROW),
    );

    const saved = saveUsage({ date: dateKey(NOW), usedMs: 1234 }, local);
    expect(saved).toEqual(shared.saveUsage({ date: shared.dateKey(NOW), usedMs: 1234 }, reference));
  });
});
