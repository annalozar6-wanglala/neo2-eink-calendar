import { describe, expect, it, vi } from 'vitest';
import { ClockController, formatClockParts } from '../src/core/clock.js';

describe('clock.js', () => {
  it('aligns timer to exact next minute boundary and dedupes native/JS ticks', () => {
    let now = Date.UTC(2026, 11, 23, 1, 15, 23); // 09:15:23 CST
    const scheduled = [];
    const cleared = [];
    let nextId = 1;
    const ticks = [];

    const clock = new ClockController({
      nowProvider: () => now,
      useShanghaiTime: true,
      setTimeoutFn: (fn, ms) => {
        const id = nextId++;
        scheduled.push({ id, fn, ms });
        return id;
      },
      clearTimeoutFn: (id) => cleared.push(id),
      onTick: (t) => ticks.push(t)
    });

    clock.start();
    expect(ticks).toHaveLength(1);
    expect(ticks[0].hhmm).toBe('09:15');
    expect(scheduled[0].ms).toBe(37000); // 60000 - 23000

    // Native tick inside the SAME minute must be deduplicated
    clock.handleNativeTick(now + 5000);
    expect(ticks).toHaveLength(1);
    expect(cleared).toContain(1);

    // Advance to next minute and fire native tick
    now = Date.UTC(2026, 11, 23, 1, 16, 0);
    clock.handleNativeTick(now);
    expect(ticks).toHaveLength(2);
    expect(ticks[1].hhmm).toBe('09:16');
    expect(ticks[1].dateChanged).toBe(false);

    // Subsequent duplicate JS tick in 09:16 must NOT re-emit
    now = Date.UTC(2026, 11, 23, 1, 16, 2);
    scheduled[scheduled.length - 1].fn();
    expect(ticks).toHaveLength(2);

    clock.stop();
  });

  it('recovers immediately after sleep jump and flags midnight rollover', () => {
    let now = Date.UTC(2026, 11, 23, 15, 59, 10); // 23:59:10 CST on 2026-12-23
    const ticks = [];

    const clock = new ClockController({
      nowProvider: () => now,
      useShanghaiTime: true,
      setTimeoutFn: vi.fn(() => 1),
      clearTimeoutFn: vi.fn(),
      onTick: (t) => ticks.push(t)
    });

    clock.start();
    expect(ticks[0].dateStr).toBe('2026-12-23');
    expect(ticks[0].hhmm).toBe('23:59');

    // Device sleeps across midnight, wakes at 00:05 next day
    clock.handleVisibilityChange(false);
    now = Date.UTC(2026, 11, 23, 16, 5, 0); // 00:05:00 CST on 2026-12-24
    clock.handleVisibilityChange(true);

    expect(ticks).toHaveLength(2);
    expect(ticks[1].dateStr).toBe('2026-12-24');
    expect(ticks[1].hhmm).toBe('00:05');
    expect(ticks[1].dateChanged).toBe(true);
    clock.stop();
  });

  it('splits fixed-width digit slots cleanly', () => {
    const parts = formatClockParts(Date.UTC(2026, 11, 23, 1, 4, 0), { useShanghaiTime: true });
    expect(parts.h1).toBe('0');
    expect(parts.h2).toBe('9');
    expect(parts.m1).toBe('0');
    expect(parts.m2).toBe('4');
  });

  it('applies nativeTickGraceMs consistently and recovers if native tick is dropped', () => {
    let now = Date.UTC(2026, 11, 24, 1, 10, 20); // 09:10:20 CST
    const scheduled = [];
    let nextId = 1;
    const ticks = [];

    const clock = new ClockController({
      nowProvider: () => now,
      useShanghaiTime: true,
      nativeTickGraceMs: 5000,
      setTimeoutFn: (fn, ms) => {
        const id = nextId++;
        scheduled.push({ id, fn, ms });
        return id;
      },
      clearTimeoutFn: vi.fn(),
      onTick: (t) => ticks.push(t)
    });

    clock.start();
    expect(ticks).toHaveLength(1);
    expect(scheduled[0].ms).toBe(40000 + 5000); // 60000 - 20000 + 5000

    // Native tick arrives right at 09:11:00 before fallback timer fires
    now = Date.UTC(2026, 11, 24, 1, 11, 0);
    clock.handleNativeTick(now);
    expect(ticks).toHaveLength(2);
    expect(ticks[1].hhmm).toBe('09:11');
    expect(scheduled[scheduled.length - 1].ms).toBe(60000 + 5000);

    // If native tick at 09:12:00 is dropped, fallback fires at 09:12:05 and recovers
    now = Date.UTC(2026, 11, 24, 1, 12, 5);
    scheduled[scheduled.length - 1].fn();
    expect(ticks).toHaveLength(3);
    expect(ticks[2].hhmm).toBe('09:12');
    expect(scheduled[scheduled.length - 1].ms).toBe(55000 + 5000);

    clock.stop();
  });

  it('ignores late native ticks while hidden/inactive and does not rearm timer', () => {
    let now = Date.UTC(2026, 11, 24, 15, 0, 0); // 23:00:00 CST
    const scheduled = [];
    const cleared = [];
    let nextId = 1;
    const ticks = [];

    const clock = new ClockController({
      nowProvider: () => now,
      useShanghaiTime: true,
      nativeTickGraceMs: 5000,
      setTimeoutFn: (fn, ms) => {
        const id = nextId++;
        scheduled.push({ id, fn, ms });
        return id;
      },
      clearTimeoutFn: (id) => cleared.push(id),
      onTick: (t) => ticks.push(t)
    });

    clock.start();
    expect(scheduled).toHaveLength(1);

    clock.handleVisibilityChange(false);
    expect(cleared).toContain(1);

    // Late native tick during night/background must be ignored and not schedule a new timer
    now = Date.UTC(2026, 11, 24, 15, 1, 0);
    clock.handleNativeTick(now);
    expect(ticks).toHaveLength(1);
    expect(scheduled).toHaveLength(1);

    // Resuming visible restores tick and timer with grace delay
    now = Date.UTC(2026, 11, 24, 23, 0, 0); // 07:00:00 CST next day
    clock.handleVisibilityChange(true);
    expect(ticks).toHaveLength(2);
    expect(ticks[1].dateChanged).toBe(true);
    expect(scheduled).toHaveLength(2);
    expect(scheduled[1].ms).toBe(60000 + 5000);

    clock.stop();
  });
});
