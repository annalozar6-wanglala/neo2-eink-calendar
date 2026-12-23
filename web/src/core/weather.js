export const DEFAULT_LOCATION = Object.freeze({
  city: '武汉',
  latitude: 30.5928,
  longitude: 114.3055,
  timezone: 'Asia/Shanghai'
});

export const PRESET_CITIES = Object.freeze([
  { city: '武汉', latitude: 30.5928, longitude: 114.3055, timezone: 'Asia/Shanghai' },
  { city: '北京', latitude: 39.9042, longitude: 116.4074, timezone: 'Asia/Shanghai' },
  { city: '上海', latitude: 31.2304, longitude: 121.4737, timezone: 'Asia/Shanghai' },
  { city: '广州', latitude: 23.1291, longitude: 113.2644, timezone: 'Asia/Shanghai' },
  { city: '深圳', latitude: 22.5431, longitude: 114.0579, timezone: 'Asia/Shanghai' },
  { city: '杭州', latitude: 30.2741, longitude: 120.1551, timezone: 'Asia/Shanghai' },
  { city: '成都', latitude: 30.5728, longitude: 104.0668, timezone: 'Asia/Shanghai' },
  { city: '南京', latitude: 32.0603, longitude: 118.7969, timezone: 'Asia/Shanghai' },
  { city: '西安', latitude: 34.3416, longitude: 108.9398, timezone: 'Asia/Shanghai' },
  { city: '重庆', latitude: 29.563, longitude: 106.5516, timezone: 'Asia/Shanghai' }
]);

export const WEATHER_REFRESH_MS = 60 * 60 * 1000; // 60 min
export const WEATHER_STALE_MS = 3 * 60 * 60 * 1000; // 3 hours
export const WEATHER_TIMEOUT_MS = 8000; // 8s

const SHORT_WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export function buildWeatherCacheKey(loc) {
  const lat = Number(loc?.latitude ?? DEFAULT_LOCATION.latitude).toFixed(2);
  const lon = Number(loc?.longitude ?? DEFAULT_LOCATION.longitude).toFixed(2);
  const tz = String(loc?.timezone || DEFAULT_LOCATION.timezone);
  return `v2:${lat},${lon},${tz}`;
}

export function wmoCodeToInfo(code) {
  const n = Number(code);
  if (n === 0) return { label: '晴', iconKey: 'clear' };
  if (n === 1 || n === 2) return { label: '多云', iconKey: 'partly-cloudy' };
  if (n === 3) return { label: '阴', iconKey: 'cloudy' };
  if (n === 45 || n === 48) return { label: '雾', iconKey: 'fog' };
  if (n >= 51 && n <= 57) return { label: '细雨', iconKey: 'drizzle' };
  if ((n >= 61 && n <= 67) || (n >= 80 && n <= 82)) return { label: '雨', iconKey: 'rain' };
  if ((n >= 71 && n <= 77) || n === 85 || n === 86) return { label: '雪', iconKey: 'snow' };
  if (n >= 95 && n <= 99) return { label: '雷雨', iconKey: 'storm' };
  return { label: '多云', iconKey: 'cloudy' };
}

/**
 * Request yesterday (past_days=1) + today + next 3 days (forecast_days=4) = 5 days in 1 call.
 */
export function buildOpenMeteoUrl(location) {
  const lat = Number(location.latitude);
  const lon = Number(location.longitude);
  const tz = encodeURIComponent(location.timezone || 'Asia/Shanghai');
  return (
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&current=temperature_2m,weather_code` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max` +
    `&timezone=${tz}&past_days=1&forecast_days=4`
  );
}

function getShortWeekdayForDateStr(dateStr) {
  const parts = String(dateStr || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return '';
  const dow = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])).getUTCDay();
  return SHORT_WEEKDAYS[dow] || '';
}

export function parseOpenMeteoResponse(json, location, fetchedAtMs = Date.now()) {
  if (!json || typeof json !== 'object' || !json.current || !json.daily) {
    throw new Error('Invalid Open-Meteo response');
  }
  const times = Array.isArray(json.daily.time) ? json.daily.time : [];
  const currentTimeStr = String(json.current.time || '').slice(0, 10);
  let todayIdx = times.indexOf(currentTimeStr);
  if (todayIdx === -1) {
    todayIdx = times.length >= 2 ? 1 : 0;
  }

  const days = [];
  for (let i = 0; i < times.length; i += 1) {
    const dDate = times[i];
    const rel = i - todayIdx;
    const code = Number(json.daily.weather_code?.[i] ?? json.current.weather_code ?? 0);
    const dInfo = wmoCodeToInfo(code);
    const dHigh = Math.round(Number(json.daily.temperature_2m_max?.[i]));
    const dLow = Math.round(Number(json.daily.temperature_2m_min?.[i]));
    const rawP = json.daily.precipitation_probability_max?.[i];
    const dPrecip = Number.isFinite(Number(rawP)) ? Math.round(Number(rawP)) : 0;

    let relLabel = getShortWeekdayForDateStr(dDate);
    if (rel === -1) relLabel = '昨天';
    else if (rel === 0) relLabel = '今天';
    else if (rel === 1) relLabel = '明天';

    days.push({
      date: dDate,
      relOffset: rel,
      relLabel,
      weekdayShort: getShortWeekdayForDateStr(dDate),
      high: Number.isFinite(dHigh) ? dHigh : null,
      low: Number.isFinite(dLow) ? dLow : null,
      weatherCode: code,
      label: dInfo.label,
      iconKey: dInfo.iconKey,
      precipProb: dPrecip,
      isPast: rel < 0,
      isToday: rel === 0
    });
  }

  const todayEntry = days[todayIdx] || days[0] || {};
  const yesterdayEntry = todayIdx > 0 ? days[todayIdx - 1] : null;

  const weatherCode = Number(json.current.weather_code);
  const info = wmoCodeToInfo(weatherCode);
  const temp = Math.round(Number(json.current.temperature_2m));
  const high = Number.isFinite(todayEntry.high) ? todayEntry.high : Math.round(Number(json.daily.temperature_2m_max?.[0]));
  const low = Number.isFinite(todayEntry.low) ? todayEntry.low : Math.round(Number(json.daily.temperature_2m_min?.[0]));
  const precipProb = Number.isFinite(todayEntry.precipProb) ? todayEntry.precipProb : 0;

  let highDeltaFromYesterday = null;
  if (yesterdayEntry && Number.isFinite(yesterdayEntry.high) && Number.isFinite(high)) {
    highDeltaFromYesterday = high - yesterdayEntry.high;
  }

  return {
    cacheKey: buildWeatherCacheKey(location),
    city: location.city || DEFAULT_LOCATION.city,
    temp,
    high,
    low,
    weatherCode,
    label: info.label,
    iconKey: info.iconKey,
    precipProb,
    highDeltaFromYesterday,
    days: days.slice(Math.max(0, todayIdx - 1), Math.max(0, todayIdx - 1) + 5),
    fetchedAtMs,
    source: 'open-meteo',
    stale: false
  };
}

export class WeatherService {
  constructor({
    storage = null,
    fetchFn = typeof fetch === 'function' ? fetch.bind(globalThis) : null,
    nowProvider = () => Date.now(),
    onUpdate = null
  } = {}) {
    this._storage = storage;
    this._fetch = fetchFn;
    this._now = nowProvider;
    this._onUpdate = onUpdate;
    this._location = { ...DEFAULT_LOCATION };
    this._backendOwned = false;
    this._requestSeq = 0;
    this._timerId = null;
    this._backoffMs = 0;
    this._current = null;
  }

  setBackendOwned(owned) {
    this._backendOwned = Boolean(owned);
    if (this._backendOwned) {
      this.stopPolling();
    }
  }

  setLocation(location) {
    const nextLoc = {
      city: location?.city || DEFAULT_LOCATION.city,
      latitude: Number(location?.latitude ?? DEFAULT_LOCATION.latitude),
      longitude: Number(location?.longitude ?? DEFAULT_LOCATION.longitude),
      timezone: location?.timezone || DEFAULT_LOCATION.timezone
    };
    const nextKey = buildWeatherCacheKey(nextLoc);
    const prevKey = buildWeatherCacheKey(this._location);
    this._location = nextLoc;
    if (nextKey !== prevKey) {
      this._requestSeq += 1; // invalidate in-flight responses for old city
      this._current = this._loadCached(nextKey);
      this._notify();
    }
  }

  getSnapshot() {
    const now = this._now();
    if (!this._current) {
      const key = buildWeatherCacheKey(this._location);
      this._current = this._loadCached(key);
    }
    if (!this._current) {
      return {
        available: false,
        city: this._location.city,
        temp: null,
        high: null,
        low: null,
        label: '暂无天气',
        iconKey: 'unknown',
        precipProb: null,
        highDeltaFromYesterday: null,
        days: [],
        stale: false,
        fetchedAtMs: null
      };
    }
    const age = now - (this._current.fetchedAtMs || 0);
    return {
      ...this._current,
      days: Array.isArray(this._current.days) ? this._current.days : [],
      available: true,
      city: this._location.city,
      stale: Boolean(this._current.stale) || age > WEATHER_STALE_MS
    };
  }

  applyBackendWeather(widget) {
    if (!widget || widget.temp === undefined || widget.temp === null) return;
    const info = wmoCodeToInfo(widget.weatherCode);
    const parsed = {
      cacheKey: buildWeatherCacheKey(this._location),
      city: this._location.city,
      temp: Math.round(Number(widget.temp)),
      high: Math.round(Number(widget.high)),
      low: Math.round(Number(widget.low)),
      weatherCode: Number(widget.weatherCode ?? 0),
      label: info.label,
      iconKey: info.iconKey,
      precipProb: Number.isFinite(Number(widget.precipProb)) ? Math.round(Number(widget.precipProb)) : 0,
      highDeltaFromYesterday: Number.isFinite(Number(widget.highDeltaFromYesterday))
        ? Math.round(Number(widget.highDeltaFromYesterday))
        : null,
      days: Array.isArray(widget.days) ? widget.days : [],
      fetchedAtMs: widget.updatedAt ? Date.parse(widget.updatedAt) || this._now() : this._now(),
      source: 'backend',
      stale: Boolean(widget.stale)
    };
    this._current = parsed;
    this._saveCached(parsed);
    this._notify();
  }

  async refresh({ force = false } = {}) {
    if (this._backendOwned) return this.getSnapshot();
    if (!this._fetch) return this.getSnapshot();

    const key = buildWeatherCacheKey(this._location);
    const cached = this._current && this._current.cacheKey === key ? this._current : this._loadCached(key);
    if (!force && cached && (this._now() - cached.fetchedAtMs) < WEATHER_REFRESH_MS) {
      this._current = cached;
      this._notify();
      return this.getSnapshot();
    }

    const seq = ++this._requestSeq;
    const locSnapshot = { ...this._location };
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = controller ? setTimeout(() => controller.abort(), WEATHER_TIMEOUT_MS) : null;

    try {
      const res = await this._fetch(buildOpenMeteoUrl(locSnapshot), {
        signal: controller ? controller.signal : undefined
      });
      if (!res || !res.ok) {
        throw new Error(`HTTP ${res ? res.status : 'ERR'}`);
      }
      const json = await res.json();
      if (seq !== this._requestSeq) {
        return this.getSnapshot(); // stale response from previous city
      }
      const parsed = parseOpenMeteoResponse(json, locSnapshot, this._now());
      this._current = parsed;
      this._backoffMs = 0;
      this._saveCached(parsed);
      this._notify();
      return this.getSnapshot();
    } catch {
      if (seq !== this._requestSeq) {
        return this.getSnapshot();
      }
      this._backoffMs = this._backoffMs ? Math.min(this._backoffMs * 2, WEATHER_REFRESH_MS) : 5 * 60 * 1000;
      if (cached) {
        this._current = cached;
      }
      this._notify();
      return this.getSnapshot();
    } finally {
      if (timeoutId !== null) clearTimeout(timeoutId);
    }
  }

  startPolling() {
    this.stopPolling();
    if (this._backendOwned) return;
    this.refresh({ force: false });
    this._timerId = setInterval(() => {
      if (!this._backendOwned) {
        this.refresh({ force: false });
      }
    }, WEATHER_REFRESH_MS);
  }

  stopPolling() {
    if (this._timerId !== null) {
      clearInterval(this._timerId);
      this._timerId = null;
    }
  }

  _cacheStorageKey(cacheKey) {
    return `neo2_weather_v2:${cacheKey}`;
  }

  _loadCached(cacheKey) {
    if (!this._storage) return null;
    try {
      const raw = this._storage.getRaw(this._cacheStorageKey(cacheKey));
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.cacheKey === cacheKey) {
        return parsed;
      }
    } catch {
      return null;
    }
    return null;
  }

  _saveCached(data) {
    if (!this._storage) return;
    try {
      this._storage.setRaw(this._cacheStorageKey(data.cacheKey), JSON.stringify(data));
    } catch {
      // ignore cache write failure
    }
  }

  _notify() {
    if (typeof this._onUpdate === 'function') {
      this._onUpdate(this.getSnapshot());
    }
  }
}
