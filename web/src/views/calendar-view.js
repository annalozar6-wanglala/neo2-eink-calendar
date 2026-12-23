import { formatDateStr, getDayLunarInfo, getMonthMatrix, WEEKDAY_HEADERS } from '../core/lunar.js';
import { getDailyQuote } from '../data/quotes-offline.js';
import { createWeatherIconSvg } from '../components/weather-icons.js';

function h(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  const keys = Object.keys(attrs);
  for (let i = 0; i < keys.length; i += 1) {
    const k = keys[i];
    const v = attrs[k];
    if (k === 'className') node.className = v;
    else if (k === 'textContent') node.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v !== null && v !== undefined) node.setAttribute(k, String(v));
  }
  for (let i = 0; i < children.length; i += 1) {
    const c = children[i];
    if (c !== null && c !== undefined) {
      node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
  }
  return node;
}

function addDaysYmd(dateStr, offset) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + offset));
  return formatDateStr(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

/**
 * Compute an unmistakable weekend / rest day status chip for today.
 * Respects official makeup workdays (e.g., if Saturday is a makeup workday, counts to the actual next rest day).
 */
function computeRestChipInfo(todayDateStr, holidayEngine) {
  const todayInfo = holidayEngine.getDateInfo(todayDateStr);
  if (todayInfo.isStatutoryRest) {
    return { text: `今日休 · ${todayInfo.name}`, isRest: true };
  }
  if (todayInfo.isMakeupWorkday) {
    return { text: '今日调休补班', isRest: false };
  }
  if (todayInfo.isRestDay) {
    return { text: '今日周末 · 休息', isRest: true };
  }
  for (let i = 1; i <= 14; i += 1) {
    const nextDate = addDaysYmd(todayDateStr, i);
    const info = holidayEngine.getDateInfo(nextDate);
    if (info.isRestDay) {
      const label = info.isStatutoryRest ? `距${info.name}` : '距周末';
      return { text: `${label} ${i}天`, isRest: false };
    }
  }
  return { text: '', isRest: false };
}

function buildClockNode(clockParts) {
  return h('div', { className: 'clock-display tabular-nums', 'aria-label': `当前时间 ${clockParts.hhmm}` }, [
    h('span', { className: 'clock-digit', 'data-slot': 'h1', textContent: clockParts.h1 }),
    h('span', { className: 'clock-digit', 'data-slot': 'h2', textContent: clockParts.h2 }),
    h('span', { className: 'clock-colon', textContent: ':' }),
    h('span', { className: 'clock-digit', 'data-slot': 'm1', textContent: clockParts.m1 }),
    h('span', { className: 'clock-digit', 'data-slot': 'm2', textContent: clockParts.m2 })
  ]);
}

function buildWeatherPanel(weather) {
  const iconWrap = h('span', { className: 'weather-icon-wrap' });
  iconWrap.appendChild(createWeatherIconSvg(weather.iconKey || 'unknown', 24));

  const mainChildren = [
    iconWrap,
    h('span', { className: 'weather-city', textContent: weather.city || '武汉' }),
    h('span', {
      className: 'weather-temp tabular-nums',
      textContent: weather.available ? `${weather.temp}°` : '--°'
    }),
    h('span', { className: 'weather-desc', textContent: weather.label || '暂无天气' })
  ];

  const metaChildren = [];
  if (weather.available) {
    metaChildren.push(
      h('span', { className: 'weather-meta-item tabular-nums', textContent: `${weather.low}°/${weather.high}°` })
    );
    if (Number.isFinite(weather.highDeltaFromYesterday)) {
      const d = weather.highDeltaFromYesterday;
      const deltaText = d > 0 ? `较昨+${d}°` : (d < 0 ? `较昨${d}°` : '较昨持平');
      metaChildren.push(h('span', { className: 'weather-delta-tag tabular-nums', textContent: deltaText }));
    }
    metaChildren.push(
      h('span', { className: 'weather-meta-item tabular-nums', textContent: `降水${weather.precipProb}%` })
    );
    if (weather.stale) {
      metaChildren.push(h('span', { className: 'weather-stale-tag', textContent: '过期' }));
    }
  }

  const bar = h('div', { className: 'weather-bar' }, [
    h('div', { className: 'weather-main' }, mainChildren),
    h('div', { className: 'weather-meta' }, metaChildren)
  ]);

  const panelChildren = [bar];

  // Yesterday + Today + Next 3 Days compact strip
  if (weather.available && Array.isArray(weather.days) && weather.days.length > 0) {
    const strip = h('div', { className: 'weather-forecast-strip', 'aria-label': '昨日与未来天气预报' });
    weather.days.slice(0, 5).forEach((day) => {
      const classes = ['forecast-day'];
      if (day.isPast) classes.push('is-past');
      if (day.isToday) classes.push('is-today');

      const midChildren = [createWeatherIconSvg(day.iconKey || 'cloudy', 17)];
      if (Number(day.precipProb) >= 20) {
        midChildren.push(
          h('span', { className: 'forecast-day-precip tabular-nums', textContent: `${day.precipProb}%` })
        );
      }

      strip.appendChild(
        h('div', { className: classes.join(' ') }, [
          h('div', { className: 'forecast-day-label', textContent: day.relLabel || day.weekdayShort }),
          h('div', { className: 'forecast-day-mid' }, midChildren),
          h('div', {
            className: 'forecast-day-temps tabular-nums',
            textContent: `${day.low ?? '-'}°/${day.high ?? '-'}°`
          })
        ])
      );
    });
    panelChildren.push(strip);
  }

  return h('div', { className: 'weather-panel' }, panelChildren);
}

function buildBriefTodos(todos, config, todayLunar, todayDateStr, maxItems, onJumpAgenda) {
  const activeTodos = todos.filter((t) => !t.done).slice(0, maxItems);
  const wrap = h('div', { className: 'brief-todos', onClick: onJumpAgenda });

  if (activeTodos.length === 0) {
    wrap.appendChild(h('div', { className: 'brief-todo-empty', textContent: '今日待办已清零 · 点击进入日程与待办' }));
  } else {
    activeTodos.forEach((todo) => {
      wrap.appendChild(
        h('div', { className: 'brief-todo-row' }, [
          h('span', { className: `brief-todo-bullet${todo.priority >= 2 ? ' high' : ''}` }),
          h('span', { className: 'brief-todo-text', textContent: todo.title })
        ])
      );
    });
  }

  if (config.bottomExtra === 'quote') {
    const q = getDailyQuote(todayDateStr);
    wrap.appendChild(h('div', { className: 'bottom-extra-line', textContent: `「${q.text}」 — ${q.author}` }));
  } else if (config.bottomExtra === 'huangli') {
    const yiText = todayLunar.yi.slice(0, 4).join(' ');
    const jiText = todayLunar.ji.slice(0, 3).join(' ');
    wrap.appendChild(h('div', { className: 'bottom-extra-line', textContent: `宜 ${yiText}  ·  忌 ${jiText}` }));
  }

  return wrap;
}

function buildMonthGrid(viewYear, viewMonth, todayDateStr, holidayEngine, eventDateSet, onJumpAgenda) {
  const panel = h('div', { className: 'cal-month-panel', onClick: onJumpAgenda, title: '点击查看日程与待办' });

  const weekdaysRow = h('div', { className: 'cal-weekdays' });
  WEEKDAY_HEADERS.forEach((label, idx) => {
    const cls = ['cal-weekday-cell'];
    if (idx >= 5) cls.push('weekend');
    if (idx === 5) cls.push('weekend-start');
    weekdaysRow.appendChild(h('div', { className: cls.join(' '), textContent: label }));
  });
  panel.appendChild(weekdaysRow);

  const grid = h('div', { className: 'cal-grid' });
  const cells = getMonthMatrix(viewYear, viewMonth);

  for (let i = 0; i < cells.length; i += 1) {
    const cell = cells[i];
    const colIdx = i % 7; // 0=Mon .. 5=Sat, 6=Sun
    const hInfo = holidayEngine.getDateInfo(cell.dateStr);
    const isToday = cell.dateStr === todayDateStr;

    const classes = ['cal-cell'];
    if (!cell.inCurrentMonth) classes.push('outside');
    if (colIdx >= 5) classes.push('weekend-col');
    if (colIdx === 5) classes.push('weekend-start');
    if (hInfo.isStatutoryRest) classes.push('statutory-rest');
    if (hInfo.isMakeupWorkday) classes.push('makeup-work');
    if (cell.lunar.jieQi) classes.push('has-jieqi');
    if (isToday) classes.push('today');

    const children = [
      h('div', { className: 'cal-cell-num tabular-nums', textContent: String(cell.day) }),
      h('div', { className: 'cal-cell-sub', textContent: cell.lunar.lunarShortLabel })
    ];

    if (hInfo.badge) {
      children.push(
        h('span', {
          className: `cal-badge${hInfo.isMakeupWorkday ? ' work' : ''}`,
          textContent: hInfo.badge
        })
      );
    } else if (colIdx >= 5 && cell.inCurrentMonth && !hInfo.isMakeupWorkday) {
      // Subtle rest-day corner dot on ordinary weekend dates
      children.push(h('span', { className: 'cal-weekend-dot', 'aria-hidden': 'true' }));
    }

    if (eventDateSet && eventDateSet.has(cell.dateStr)) {
      children.push(h('span', { className: 'cal-event-dot' }));
    }

    grid.appendChild(h('div', { className: classes.join(' '), 'data-date': cell.dateStr }, children));
  }

  panel.appendChild(grid);
  return panel;
}

export function renderCalendarView(container, ctx) {
  container.textContent = '';
  const {
    clockParts,
    todayDateStr,
    viewYear,
    viewMonth,
    isLandscape,
    weather,
    todos,
    config,
    holidayEngine,
    eventDateSet,
    onJumpAgenda
  } = ctx;

  const [ty, tm, td] = todayDateStr.split('-').map(Number);
  const todayLunar = getDayLunarInfo(ty, tm, td);
  const todayHoliday = holidayEngine.getDateInfo(todayDateStr);
  const viewYearStatus = holidayEngine.getYearStatus(viewYear);
  const nextHoliday = holidayEngine.getNextStatutoryHoliday(todayDateStr);
  const restChip = computeRestChipInfo(todayDateStr, holidayEngine);

  // Single editorial ink seal: today's jieQi or statutory holiday name, else next jieQi
  let sealText = '';
  if (todayLunar.jieQi) {
    sealText = `节气 · ${todayLunar.jieQi}`;
  } else if (todayHoliday.isStatutoryRest && todayHoliday.name) {
    sealText = todayHoliday.name;
  } else if (todayLunar.festivals.length > 0) {
    sealText = todayLunar.festivals[0];
  } else if (todayLunar.nextJieQi) {
    sealText = `${todayLunar.nextJieQi.name} · ${todayLunar.nextJieQi.daysAway}天后`;
  }

  // Secondary statutory holiday countdown / unpublished notice badge
  let countdownText = '';
  if (viewYearStatus.status === 'unpublished') {
    countdownText = viewYearStatus.notice;
  } else if (nextHoliday && nextHoliday.daysAway > 0) {
    const candidate = `距${nextHoliday.name} ${nextHoliday.daysAway}天`;
    if (candidate !== restChip.text) {
      countdownText = candidate;
    }
  }

  const clockEl = buildClockNode(clockParts);

  const heroLeft = h('div', { className: 'cal-hero-left' }, [
    clockEl,
    h('div', { className: 'hero-subline' }, [
      h('span', { className: 'hero-weekday', textContent: todayLunar.weekdayCn }),
      restChip.text
        ? h('span', { className: `hero-rest-chip${restChip.isRest ? ' is-rest' : ''}`, textContent: restChip.text })
        : null,
      countdownText ? h('span', { className: 'hero-countdown', textContent: countdownText }) : null
    ])
  ]);

  const heroRight = h('div', { className: 'cal-hero-right' }, [
    h('div', { className: 'hero-day-row' }, [
      h('span', { className: 'hero-day-num tabular-nums', textContent: String(td) }),
      h('span', { className: 'hero-day-unit', textContent: `${tm}月` })
    ]),
    h('div', {}, [
      h('div', { className: 'hero-lunar', textContent: todayLunar.lunarFullCn }),
      h('div', { className: 'hero-ganzhi', textContent: `${todayLunar.gzYear}${todayLunar.zodiac}年 · ${todayLunar.gzDay}日` }),
      sealText ? h('div', { className: 'hero-seal', textContent: sealText }) : null
    ])
  ]);

  const monthPanel = buildMonthGrid(viewYear, viewMonth, todayDateStr, holidayEngine, eventDateSet, onJumpAgenda);
  const weatherPanel = buildWeatherPanel(weather);
  const hasForecastStrip = weather.available && Array.isArray(weather.days) && weather.days.length > 0;
  const maxBriefTodos = isLandscape ? 1 : (hasForecastStrip ? 1 : 2);
  const briefTodos = buildBriefTodos(todos, config, todayLunar, todayDateStr, maxBriefTodos, onJumpAgenda);

  const root = h('div', { className: 'cal-view' });

  if (isLandscape) {
    const leftCol = h('div', { className: 'cal-left-col' }, [
      h('div', { className: 'cal-hero' }, [heroLeft, heroRight]),
      h('div', { className: 'cal-info-strip' }, [weatherPanel])
    ]);
    const rightCol = h('div', { className: 'cal-right-col' }, [
      monthPanel,
      h('div', { className: 'landscape-agenda-bar' }, [briefTodos])
    ]);
    root.appendChild(leftCol);
    root.appendChild(rightCol);
  } else {
    root.appendChild(h('div', { className: 'cal-hero' }, [heroLeft, heroRight]));
    root.appendChild(monthPanel);
    root.appendChild(h('div', { className: 'cal-info-strip' }, [weatherPanel, briefTodos]));
  }

  container.appendChild(root);
}

/**
 * In-place minimal DOM update for minute clock ticks (avoids full view rebuild).
 */
export function updateClockDigitsInPlace(container, clockParts) {
  const slots = ['h1', 'h2', 'm1', 'm2'];
  let updated = false;
  for (let i = 0; i < slots.length; i += 1) {
    const key = slots[i];
    const el = container.querySelector(`[data-slot="${key}"]`);
    if (el && el.textContent !== clockParts[key]) {
      el.textContent = clockParts[key];
      updated = true;
    }
  }
  return updated;
}
