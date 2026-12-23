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
});
