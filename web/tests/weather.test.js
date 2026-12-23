import { describe, expect, it } from 'vitest';
import {
  buildOpenMeteoUrl,
  DEFAULT_LOCATION,
  parseOpenMeteoResponse
} from '../src/core/weather.js';

describe('weather.js (yesterday + multi-day forecast)', () => {
  it('requests past_days=1 and forecast_days=4 for Wuhan by default', () => {
    const url = buildOpenMeteoUrl(DEFAULT_LOCATION);
    expect(url).toContain('latitude=30.5928');
    expect(url).toContain('longitude=114.3055');
    expect(url).toContain('past_days=1');
    expect(url).toContain('forecast_days=4');
    expect(url).toContain('daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max');
  });

  it('parses 5-day window (yesterday, today, +3 days) and computes delta from yesterday', () => {
    const payload = {
      current: { time: '2026-12-23T10:00', temperature_2m: 9.4, weather_code: 0 },
      daily: {
        time: ['2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26'],
        weather_code: [3, 0, 1, 61, 2],
        temperature_2m_max: [10.1, 13.2, 11.4, 8.0, 9.8],
        temperature_2m_min: [3.2, 4.1, 3.8, 2.5, 1.9],
        precipitation_probability_max: [15, 10, 20, 80, 25]
      }
    };

    const parsed = parseOpenMeteoResponse(payload, DEFAULT_LOCATION, 1798000000000);
    expect(parsed.city).toBe('武汉');
    expect(parsed.temp).toBe(9);
    expect(parsed.high).toBe(13);
    expect(parsed.low).toBe(4);
    expect(parsed.highDeltaFromYesterday).toBe(3); // 13 - 10
    expect(parsed.days).toHaveLength(5);
    expect(parsed.days[0]).toMatchObject({ date: '2026-12-22', relLabel: '昨天', isPast: true, isToday: false, high: 10, low: 3 });
    expect(parsed.days[1]).toMatchObject({ date: '2026-12-23', relLabel: '今天', isPast: false, isToday: true, high: 13, low: 4 });
    expect(parsed.days[2]).toMatchObject({ date: '2026-12-24', relLabel: '明天', isPast: false, isToday: false });
    expect(parsed.days[3]).toMatchObject({ date: '2026-12-25', relLabel: '周五', precipProb: 80, iconKey: 'rain' });
    expect(parsed.days[4]).toMatchObject({ date: '2026-12-26', relLabel: '周六', high: 10, low: 2 });
  });
});
