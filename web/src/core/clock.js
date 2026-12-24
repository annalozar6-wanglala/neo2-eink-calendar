import { getIsoWeekNumber, getShanghaiDateParts, pad2, WEEKDAY_FULL_CN } from './lunar.js';

/**
 * Format a Date/epochMs into fixed-width digit slots + Shanghai calendar metadata.
 * Uses local wall clock for HH:MM (or Shanghai parts when useShanghaiTime is true).
 */
export function formatClockParts(input = new Date(), { useShanghaiTime = false } = {}) {
  const date = input instanceof Date ? input : new Date(input);
  let year;
  let month;
  let day;
  let hour;
  let minute;
  let dayOfWeek;

  if (useShanghaiTime) {
    const p = getShanghaiDateParts(date);
    year = p.year;
    month = p.month;
    day = p.day;
    hour = p.hour;
    minute = p.minute;
    dayOfWeek = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  } else {
    year = date.getFullYear();
    month = date.getMonth() + 1;
    day = date.getDate();
    hour = date.getHours();
    minute = date.getMinutes();
    dayOfWeek = date.getDay();
  }

  const hh = pad2(hour);
  const mm = pad2(minute);
  const dateStr = `${year}-${pad2(month)}-${pad2(day)}`;
  return {
    epochMs: date.getTime(),
    year,
    month,
    day,
    hour,
    minute,
    h1: hh[0],
    h2: hh[1],
    m1: mm[0],
    m2: mm[1],
    hhmm: `${hh}:${mm}`,
    dateStr,
    minuteKey: `${dateStr} ${hh}:${mm}`,
    dayOfWeek,
    weekdayCn: WEEKDAY_FULL_CN[dayOfWeek],
    isoWeek: getIsoWeekNumber(year, month, day)
  };
}

/**
 * Minute-aligned clock controller with:
 * - Absolute minute alignment: 60000 - (now % 60000)
 * - Deduplication between JS timers and Android ACTION_TIME_TICK
 * - visibilitychange / resume recovery
 * - Midnight rollover detection (dateChanged flag)
 */
export class ClockController {
  constructor({
    onTick,
    nowProvider = () => Date.now(),
    setTimeoutFn = (fn, ms) => setTimeout(fn, ms),
    clearTimeoutFn = (id) => clearTimeout(id),
    useShanghaiTime = false,
    nativeTickGraceMs = 0
  } = {}) {
    this._onTick = onTick;
    this._now = nowProvider;
    this._setTimeout = setTimeoutFn;
    this._clearTimeout = clearTimeoutFn;
    this._useShanghaiTime = useShanghaiTime;
    this._nativeTickGraceMs = Math.max(0, Number(nativeTickGraceMs) || 0);
    this._timerId = null;
    this._running = false;
    this._visible = true;
    this._lastMinuteKey = null;
    this._lastDateStr = null;
  }

  start() {
    if (this._running) return;
    this._running = true;
    this._visible = true;
    this._emitIfChanged(this._now(), 'start');
    this._scheduleNext();
  }

  stop() {
    this._running = false;
    this._clearTimer();
  }

  handleNativeTick(epochMs) {
    if (!this._running || !this._visible) return;
    this._clearTimer();
    const ts = Number.isFinite(epochMs) ? epochMs : this._now();
    this._emitIfChanged(ts, 'native');
    this._scheduleNext();
  }

  handleVisibilityChange(visible = true) {
    this._visible = Boolean(visible);
    this._clearTimer();
    if (!this._running || !this._visible) return;
    this._emitIfChanged(this._now(), 'visibility');
    this._scheduleNext();
  }

  forceSync() {
    if (!this._running || !this._visible) return;
    this._clearTimer();
    this._emitIfChanged(this._now(), 'sync');
    this._scheduleNext();
  }

  _clearTimer() {
    if (this._timerId !== null) {
      this._clearTimeout(this._timerId);
      this._timerId = null;
    }
  }

  _scheduleNext() {
    if (!this._running || !this._visible) return;
    this._clearTimer();
    const now = this._now();
    const remainder = now % 60000;
    const baseDelay = remainder === 0 ? 60000 : 60000 - remainder;
    const delay = baseDelay + this._nativeTickGraceMs;
    this._timerId = this._setTimeout(() => {
      this._timerId = null;
      if (!this._running || !this._visible) return;
      this._emitIfChanged(this._now(), 'timer');
      this._scheduleNext();
    }, delay);
  }

  _emitIfChanged(epochMs, source) {
    const parts = formatClockParts(epochMs, { useShanghaiTime: this._useShanghaiTime });
    if (parts.minuteKey === this._lastMinuteKey) {
      return false;
    }
    const dateChanged = this._lastDateStr !== null && this._lastDateStr !== parts.dateStr;
    this._lastMinuteKey = parts.minuteKey;
    this._lastDateStr = parts.dateStr;
    if (typeof this._onTick === 'function') {
      this._onTick({ ...parts, dateChanged, source });
    }
    return true;
  }
}
