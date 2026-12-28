import { describe, expect, it } from 'vitest';
import { HolidayEngine } from '../src/core/holiday.js';

describe('holiday.js', () => {
  it('handles 2025 cross-month Spring Festival and National Day', () => {
    const engine = new HolidayEngine();
    expect(engine.getDateInfo('2025-01-28')).toMatchObject({
      badge: '休',
      name: '春节',
      isStatutoryRest: true,
      isRestDay: true
    });
    expect(engine.getDateInfo('2025-02-04')).toMatchObject({
      badge: '休',
      name: '春节',
      isStatutoryRest: true
    });
    expect(engine.getDateInfo('2025-10-08')).toMatchObject({
      badge: '休',
      name: '国庆节、中秋节',
      isStatutoryRest: true
    });
  });

  it('gives official makeup workdays strict precedence over regular weekends', () => {
    const engine = new HolidayEngine();
    // 2026-01-04 is Sunday, official New Year makeup workday
    const jan4 = engine.getDateInfo('2026-01-04');
    expect(jan4.badge).toBe('班');
    expect(jan4.isMakeupWorkday).toBe(true);
    expect(jan4.isRestDay).toBe(false);

    // 2026-02-14 is Saturday, official Spring Festival makeup workday
    const feb14 = engine.getDateInfo('2026-02-14');
    expect(feb14.badge).toBe('班');
    expect(feb14.isMakeupWorkday).toBe(true);
    expect(feb14.isRestDay).toBe(false);

    // 2026-02-15..2026-02-23 is 9-day Spring Festival
    expect(engine.getDateInfo('2026-02-15').badge).toBe('休');
    expect(engine.getDateInfo('2026-02-23').badge).toBe('休');
  });

  it('marks unpublished years explicitly and hides statutory holiday countdown', () => {
    const engine = new HolidayEngine();
    const status = engine.getYearStatus(2028);
    expect(status.status).toBe('unpublished');
    expect(status.notice).toBe('2028年调休未收录');

    // Weekend in 2028 is still weekend rest, NOT statutory holiday
    const sat = engine.getDateInfo('2028-01-01');
    expect(sat.yearStatus).toBe('unpublished');
    expect(sat.badge).toBeNull();
    expect(sat.isStatutoryRest).toBe(false);
    expect(engine.getNextStatutoryHoliday('2028-01-01')).toBeNull();
  });

  it('computes next statutory holiday for published years', () => {
    const engine = new HolidayEngine();
    const next = engine.getNextStatutoryHoliday('2026-04-28');
    expect(next).toEqual({
      name: '劳动节',
      date: '2026-05-01',
      daysAway: 3
    });
  });

  it('rejects malformed holiday imports while retaining previous valid dataset', () => {
    const engine = new HolidayEngine();
    const bad = engine.registerDataset({
      year: 2026,
      schemaVersion: 1,
      dataVersion: '2026.bad',
      holidays: [{ date: '2027-01-01', name: '错年', type: 'rest' }],
      workdays: []
    });
    expect(bad.ok).toBe(false);
    // Original 2026 dataset remains intact
    expect(engine.getYearStatus(2026).dataVersion).toBe('2026.1');
    expect(engine.getDateInfo('2026-01-01').badge).toBe('休');
  });

  it('bundles official 2027 State Council schedule and supports cross-year countdown', () => {
    const engine = new HolidayEngine();
    expect(engine.getYearStatus(2027)).toMatchObject({
      year: 2027,
      status: 'published',
      dataVersion: '2027.1'
    });

    // Cross-year countdown from late Dec 2026 to 2027 New Year
    expect(engine.getNextStatutoryHoliday('2026-12-28')).toEqual({
      name: '元旦',
      date: '2027-01-01',
      daysAway: 4
    });

    // 9-day Spring Festival (Feb 5 Eve .. Feb 13) + Jan 31 & Feb 14 makeup workdays
    expect(engine.getDateInfo('2027-01-31')).toMatchObject({ badge: '班', isMakeupWorkday: true, isRestDay: false });
    expect(engine.getDateInfo('2027-02-05')).toMatchObject({ badge: '休', name: '春节', isStatutoryRest: true });
    expect(engine.getDateInfo('2027-02-13')).toMatchObject({ badge: '休', name: '春节', isStatutoryRest: true });
    expect(engine.getDateInfo('2027-02-14')).toMatchObject({ badge: '班', isMakeupWorkday: true, isRestDay: false });

    // Non-adjusted 1-day Dragon Boat (Jun 9) & Mid-Autumn (Sep 15)
    expect(engine.getDateInfo('2027-06-09')).toMatchObject({ badge: '休', name: '端午节', isStatutoryRest: true });
    expect(engine.getDateInfo('2027-06-10')).toMatchObject({ badge: null, isStatutoryRest: false, isRestDay: false });
    expect(engine.getDateInfo('2027-09-15')).toMatchObject({ badge: '休', name: '中秋节', isStatutoryRest: true });

    // Labor Day & National Day makeup workdays
    expect(engine.getDateInfo('2027-05-05')).toMatchObject({ badge: '休', name: '劳动节', isStatutoryRest: true });
    expect(engine.getDateInfo('2027-05-08')).toMatchObject({ badge: '班', isMakeupWorkday: true, isRestDay: false });
    expect(engine.getDateInfo('2027-09-26')).toMatchObject({ badge: '班', isMakeupWorkday: true, isRestDay: false });
    expect(engine.getDateInfo('2027-10-07')).toMatchObject({ badge: '休', name: '国庆节', isStatutoryRest: true });
    expect(engine.getDateInfo('2027-10-09')).toMatchObject({ badge: '班', isMakeupWorkday: true, isRestDay: false });
  });
});
