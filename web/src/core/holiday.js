import { BUILTIN_HOLIDAY_DATASETS, validateHolidayDataset } from '../data/holidays/index.js';

function parseDateStrUtc(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function getDayOfWeekFromDateStr(dateStr) {
  return new Date(parseDateStrUtc(dateStr)).getUTCDay();
}

export class HolidayEngine {
  constructor(initialDatasets = BUILTIN_HOLIDAY_DATASETS) {
    this._years = new Map();
    for (let i = 0; i < initialDatasets.length; i += 1) {
      this.registerDataset(initialDatasets[i]);
    }
  }

  /**
   * Register or update a year's statutory holiday dataset.
   * On validation failure, retains any existing valid dataset for that year and returns { ok: false, error }.
   */
  registerDataset(dataset) {
    const check = validateHolidayDataset(dataset);
    if (!check.valid) {
      return { ok: false, error: check.error };
    }
    const holidayMap = new Map();
    const workdayMap = new Map();
    for (let i = 0; i < dataset.holidays.length; i += 1) {
      const h = dataset.holidays[i];
      holidayMap.set(h.date, h);
    }
    for (let i = 0; i < dataset.workdays.length; i += 1) {
      const w = dataset.workdays[i];
      workdayMap.set(w.date, w);
    }
    this._years.set(dataset.year, {
      raw: JSON.parse(JSON.stringify(dataset)),
      holidayMap,
      workdayMap
    });
    return { ok: true, year: dataset.year, dataVersion: dataset.dataVersion };
  }

  getYearStatus(year) {
    const entry = this._years.get(Number(year));
    if (!entry) {
      return {
        year: Number(year),
        status: 'unpublished',
        notice: `${year}年调休未收录`,
        dataVersion: null,
        source: null
      };
    }
    return {
      year: entry.raw.year,
      status: 'published',
      notice: null,
      dataVersion: entry.raw.dataVersion,
      source: entry.raw.source || ''
    };
  }

  getRegisteredDatasets() {
    return Array.from(this._years.values()).map((v) => JSON.parse(JSON.stringify(v.raw)));
  }

  /**
   * Determine statutory holiday / makeup workday status for YYYY-MM-DD.
   * Strict precedence: Official Makeup Workday (workdays) > Official Statutory Rest (holidays) > Regular Weekend.
   * Never fabricates statutory holidays for unpublished years.
   */
  getDateInfo(dateStr) {
    const year = Number(String(dateStr).slice(0, 4));
    const dow = getDayOfWeekFromDateStr(dateStr);
    const isWeekend = dow === 0 || dow === 6;
    const entry = this._years.get(year);

    if (!entry) {
      return {
        date: dateStr,
        yearStatus: 'unpublished',
        badge: null,
        name: null,
        isStatutoryRest: false,
        isMakeupWorkday: false,
        isRestDay: isWeekend
      };
    }

    if (entry.workdayMap.has(dateStr)) {
      const w = entry.workdayMap.get(dateStr);
      return {
        date: dateStr,
        yearStatus: 'published',
        badge: '班',
        name: w.name,
        isStatutoryRest: false,
        isMakeupWorkday: true,
        isRestDay: false
      };
    }

    if (entry.holidayMap.has(dateStr)) {
      const h = entry.holidayMap.get(dateStr);
      return {
        date: dateStr,
        yearStatus: 'published',
        badge: '休',
        name: h.name,
        isStatutoryRest: true,
        isMakeupWorkday: false,
        isRestDay: true
      };
    }

    return {
      date: dateStr,
      yearStatus: 'published',
      badge: null,
      name: null,
      isStatutoryRest: false,
      isMakeupWorkday: false,
      isRestDay: isWeekend
    };
  }

  /**
   * Find the next upcoming statutory holiday block starting on or after fromDateStr.
   * Returns null if fromDateStr's year is unpublished (never guesses weekends as holidays).
   */
  getNextStatutoryHoliday(fromDateStr) {
    const year = Number(String(fromDateStr).slice(0, 4));
    const currentEntry = this._years.get(year);
    if (!currentEntry) {
      return null;
    }

    const fromUtc = parseDateStrUtc(fromDateStr);
    const candidates = [];

    const collectYear = (entry) => {
      if (!entry) return;
      const list = entry.raw.holidays.slice().sort((a, b) => a.date.localeCompare(b.date));
      let prevName = null;
      let prevUtc = null;
      for (let i = 0; i < list.length; i += 1) {
        const item = list[i];
        const utc = parseDateStrUtc(item.date);
        const isConsecutiveSame = prevName === item.name && prevUtc !== null && (utc - prevUtc) === 86400000;
        if (!isConsecutiveSame) {
          candidates.push({ name: item.name, date: item.date, utc });
        }
        prevName = item.name;
        prevUtc = utc;
      }
    };

    collectYear(currentEntry);
    collectYear(this._years.get(year + 1));

    for (let i = 0; i < candidates.length; i += 1) {
      const c = candidates[i];
      if (c.utc >= fromUtc) {
        return {
          name: c.name,
          date: c.date,
          daysAway: Math.round((c.utc - fromUtc) / 86400000)
        };
      }
    }
    return null;
  }
}

export const defaultHolidayEngine = new HolidayEngine();

export function getHolidayYearStatus(year) {
  return defaultHolidayEngine.getYearStatus(year);
}

export function getDateHolidayInfo(dateStr) {
  return defaultHolidayEngine.getDateInfo(dateStr);
}

export function getNextStatutoryHoliday(fromDateStr) {
  return defaultHolidayEngine.getNextStatutoryHoliday(fromDateStr);
}

export function importHolidayDataset(dataset) {
  return defaultHolidayEngine.registerDataset(dataset);
}
