import { describe, expect, it } from 'vitest';
import {
  getDayLunarInfo,
  getIsoWeekNumber,
  getMonthMatrix,
  getShanghaiDateParts
} from '../src/core/lunar.js';

describe('lunar.js', () => {
  it('accurately identifies 2025 leap sixth month (闰六月初一)', () => {
    const info = getDayLunarInfo(2025, 7, 25);
    expect(info.isLeapMonth).toBe(true);
    expect(info.lunarMonth).toBe(6);
    expect(info.lunarMonthCn).toBe('闰六月');
    expect(info.lunarDayCn).toBe('初一');
    expect(info.lunarFullCn).toBe('闰六月初一');
    expect(info.lunarShortLabel).toBe('闰六月');
    expect(info.zodiac).toBe('蛇');
  });

  it('accurately detects solar terms and traditional festivals', () => {
    const chunfen = getDayLunarInfo(2026, 3, 20);
    expect(chunfen.jieQi).toBe('春分');
    expect(chunfen.lunarShortLabel).toBe('春分');
    expect(chunfen.nextJieQi.name).toBe('清明');

    const dongzhi = getDayLunarInfo(2026, 12, 22);
    expect(dongzhi.jieQi).toBe('冬至');
    expect(dongzhi.lunarFullCn).toBe('冬月十四');

    const chunjie = getDayLunarInfo(2026, 2, 17);
    expect(chunjie.lunarFullCn).toBe('正月初一');
    expect(chunjie.festivals).toContain('春节');
    expect(chunjie.zodiac).toBe('马');
  });

  it('always builds fixed 42-cell (6-row) Monday-first grid including 6-week 2026-03', () => {
    const cells = getMonthMatrix(2026, 3);
    expect(cells).toHaveLength(42);
    // 2026-03-01 is Sunday, so Monday-first grid starts on 2026-02-23 (Monday)
    expect(cells[0].dateStr).toBe('2026-02-23');
    expect(cells[0].dayOfWeek).toBe(1);
    expect(cells[0].inCurrentMonth).toBe(false);
    expect(cells[6].dateStr).toBe('2026-03-01');
    expect(cells[6].inCurrentMonth).toBe(true);
    // 2026-03-31 lands on row 6 (index 36)
    expect(cells[36].dateStr).toBe('2026-03-31');
    expect(cells[36].inCurrentMonth).toBe(true);
  });

  it('normalizes UTC timestamps strictly to Asia/Shanghai date boundary', () => {
    // 2026-12-22 16:30 UTC is 2026-12-23 00:30 Asia/Shanghai
    const parts = getShanghaiDateParts(new Date('2026-12-22T16:30:00Z'));
    expect(parts.dateStr).toBe('2026-12-23');
    expect(parts.hour).toBe(0);
    expect(parts.minute).toBe(30);
  });

  it('computes ISO week number cleanly', () => {
    expect(getIsoWeekNumber(2026, 12, 23)).toBe(52);
  });
});
