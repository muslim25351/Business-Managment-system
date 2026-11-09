import { describe, expect, it, vi, afterEach } from 'vitest';
import { bucketKeys, resolveRange } from './time';

afterEach(() => vi.useRealTimers());

describe('resolveRange', () => {
  it('computes "today" in the business timezone', () => {
    // 2026-03-10 22:30 UTC is already 2026-03-11 in Addis Ababa (UTC+3)
    vi.useFakeTimers().setSystemTime(new Date('2026-03-10T22:30:00Z'));
    const r = resolveRange({ preset: 'today' }, 'Africa/Addis_Ababa');
    expect(r.fromLabel).toBe('2026-03-11');
    expect(r.start.toISOString()).toBe('2026-03-10T21:00:00.000Z');
    expect(r.end.toISOString()).toBe('2026-03-11T21:00:00.000Z');
    expect(r.prevEnd.toISOString()).toBe(r.start.toISOString());
  });

  it('weeks start on Monday', () => {
    vi.useFakeTimers().setSystemTime(new Date('2026-03-12T12:00:00Z')); // Thursday
    const r = resolveRange({ preset: 'this_week' }, 'UTC');
    expect(r.fromLabel).toBe('2026-03-09');
    expect(r.toLabel).toBe('2026-03-15');
  });

  it('last_month covers the full previous calendar month', () => {
    vi.useFakeTimers().setSystemTime(new Date('2026-03-12T12:00:00Z'));
    const r = resolveRange({ preset: 'last_month' }, 'UTC');
    expect(r.fromLabel).toBe('2026-02-01');
    expect(r.toLabel).toBe('2026-02-28');
    expect(r.prevStart.toISOString()).toBe('2026-01-01T00:00:00.000Z');
  });

  it('custom range is inclusive and compares with an equal-length previous period', () => {
    const r = resolveRange({ preset: 'custom', from: '2026-01-10', to: '2026-01-19' }, 'UTC');
    expect(r.start.toISOString()).toBe('2026-01-10T00:00:00.000Z');
    expect(r.end.toISOString()).toBe('2026-01-20T00:00:00.000Z');
    expect(r.prevStart.toISOString()).toBe('2025-12-31T00:00:00.000Z');
    expect(r.granularity).toBe('day');
  });

  it('rejects inverted or incomplete custom ranges', () => {
    expect(() => resolveRange({ preset: 'custom', from: '2026-01-10' }, 'UTC')).toThrow();
    expect(() => resolveRange({ preset: 'custom', from: '2026-02-10', to: '2026-01-10' }, 'UTC')).toThrow();
  });

  it('uses monthly buckets for long ranges', () => {
    const r = resolveRange({ preset: 'custom', from: '2025-01-01', to: '2025-12-31' }, 'UTC');
    expect(r.granularity).toBe('month');
  });
});

describe('bucketKeys', () => {
  it('fills every day in the range', () => {
    const keys = bucketKeys(new Date('2026-01-30T00:00:00Z'), new Date('2026-02-02T00:00:00Z'), 'day', 'UTC');
    expect(keys).toEqual(['2026-01-30', '2026-01-31', '2026-02-01']);
  });
  it('fills months', () => {
    const keys = bucketKeys(new Date('2025-11-01T00:00:00Z'), new Date('2026-02-01T00:00:00Z'), 'month', 'UTC');
    expect(keys).toEqual(['2025-11-01', '2025-12-01', '2026-01-01']);
  });
});
