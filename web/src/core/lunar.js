import { Solar } from 'lunar-javascript';

export const VERIFIED_YEAR_MIN = 2000;
export const VERIFIED_YEAR_MAX = 2050;
export const WEEKDAY_HEADERS = ['一', '二', '三', '四', '五', '六', '日'];
export const WEEKDAY_FULL_CN = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

export function pad2(n) {
  return n < 10 ? `0${n}` : String(n);
}

export function formatDateStr(year, month, day) {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

/**
 * Convert any Date / epoch ms into wall-clock parts strictly in Asia/Shanghai (UTC+8).
 * Falls back to fixed UTC+8 math if Intl timezone data is unavailable on old WebViews.
 */
export function getShanghaiDateParts(input = new Date()) {
  const date = input instanceof Date ? input : new Date(input);
  try {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    });
    const parts = fmt.formatToParts(date);
    const map = {};
    for (let i = 0; i < parts.length; i += 1) {
      map[parts[i].type] = parts[i].value;
    }
    const year = Number(map.year);
    const month = Number(map.month);
    const day = Number(map.day);
    let hour = Number(map.hour);
    if (hour === 24) hour = 0;
    const minute = Number(map.minute);
    const second = Number(map.second);
    return {
      year,
      month,
      day,
      hour,
      minute,
      second,
      dateStr: formatDateStr(year, month, day)
    };
  } catch {
    const shanghaiMs = date.getTime() + 8 * 3600 * 1000;
    const d = new Date(shanghaiMs);
    const year = d.getUTCFullYear();
    const month = d.getUTCMonth() + 1;
    const day = d.getUTCDate();
    return {
      year,
      month,
      day,
      hour: d.getUTCHours(),
      minute: d.getUTCMinutes(),
      second: d.getUTCSeconds(),
      dateStr: formatDateStr(year, month, day)
    };
  }
}

export function isNonShanghaiTimezone() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!tz) return new Date().getTimezoneOffset() !== -480;
    return tz !== 'Asia/Shanghai' && tz !== 'Asia/Chongqing' && tz !== 'Asia/Harbin' && tz !== 'Asia/Urumqi' && tz !== 'PRC';
  } catch {
    return new Date().getTimezoneOffset() !== -480;
  }
}

function diffDaysYmd(y1, m1, d1, y2, m2, d2) {
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / 86400000);
}

/**
 * Compute offline Chinese lunar calendar, solar terms, traditional festivals, and huangli
 * strictly for the given Gregorian (year, month, day) in Asia/Shanghai calendar boundary.
 */
export function getDayLunarInfo(year, month, day) {
  const solar = Solar.fromYmd(year, month, day);
  const lunar = solar.getLunar();
  const lunarMonthNum = lunar.getMonth();
  const isLeapMonth = lunarMonthNum < 0;
  const lunarMonthCn = `${lunar.getMonthInChinese()}月`;
  const lunarDayCn = lunar.getDayInChinese();
  const jieQi = lunar.getJieQi() || '';

  const nextProbe = jieQi ? solar.next(1).getLunar() : lunar;
  const nextJqObj = nextProbe.getNextJieQi(false);
  let nextJieQi = null;
  if (nextJqObj) {
    const jqSolar = nextJqObj.getSolar();
    const jqDate = jqSolar.toYmd();
    nextJieQi = {
      name: nextJqObj.getName(),
      date: jqDate,
      daysAway: diffDaysYmd(year, month, day, jqSolar.getYear(), jqSolar.getMonth(), jqSolar.getDay())
    };
  }

  const lunarFestivals = lunar.getFestivals() || [];
  const solarFestivals = solar.getFestivals() || [];
  const festivals = [...lunarFestivals, ...solarFestivals];

  let lunarShortLabel = lunarDayCn;
  if (jieQi) {
    lunarShortLabel = jieQi;
  } else if (lunarFestivals.length > 0) {
    lunarShortLabel = lunarFestivals[0].replace(/节$/, '');
  } else if (lunar.getDay() === 1) {
    lunarShortLabel = lunarMonthCn;
  }

  const dayOfWeek = solar.getWeek(); // 0=Sun .. 6=Sat
  const yi = (lunar.getDayYi() || []).slice(0, 6);
  const ji = (lunar.getDayJi() || []).slice(0, 6);

  return {
    dateStr: formatDateStr(year, month, day),
    year,
    month,
    day,
    dayOfWeek,
    weekdayCn: WEEKDAY_FULL_CN[dayOfWeek],
    lunarYear: lunar.getYear(),
    lunarMonth: Math.abs(lunarMonthNum),
    lunarDay: lunar.getDay(),
    isLeapMonth,
    lunarMonthCn,
    lunarDayCn,
    lunarFullCn: `${lunarMonthCn}${lunarDayCn}`,
    lunarShortLabel,
    gzYear: lunar.getYearInGanZhi(),
    gzMonth: lunar.getMonthInGanZhi(),
    gzDay: lunar.getDayInGanZhi(),
    zodiac: lunar.getYearShengXiao(),
    jieQi,
    nextJieQi,
    festivals,
    yi,
    ji,
    inVerifiedRange: year >= VERIFIED_YEAR_MIN && year <= VERIFIED_YEAR_MAX
  };
}

/**
 * Build a fixed 6-row × 7-column (42 cells) Monday-first calendar grid for (year, month).
 * Fixed 6 rows prevent vertical layout shifts across 4/5/6-week months (e.g. 2026-03).
 */
export function getMonthMatrix(year, month) {
  const firstSolar = Solar.fromYmd(year, month, 1);
  // Convert Sun=0..Sat=6 -> Mon=0..Sun=6
  const firstOffset = (firstSolar.getWeek() + 6) % 7;
  const startSolar = firstSolar.next(-firstOffset);

  const cells = [];
  let cursor = startSolar;
  for (let i = 0; i < 42; i += 1) {
    const cy = cursor.getYear();
    const cm = cursor.getMonth();
    const cd = cursor.getDay();
    const dow = cursor.getWeek();
    const lunar = getDayLunarInfo(cy, cm, cd);
    cells.push({
      year: cy,
      month: cm,
      day: cd,
      dateStr: formatDateStr(cy, cm, cd),
      inCurrentMonth: cy === year && cm === month,
      dayOfWeek: dow,
      isWeekend: dow === 0 || dow === 6,
      lunar
    });
    cursor = cursor.next(1);
  }
  return cells;
}

/**
 * Compute ISO-8601 week number (Monday-first) for a given Gregorian (year, month, day).
 */
export function getIsoWeekNumber(year, month, day) {
  const d = new Date(Date.UTC(year, month - 1, day));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
}
