import { getDayLunarInfo, getMonthMatrix, WEEKDAY_HEADERS } from '../core/lunar.js';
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

function buildClockNode(clockParts) {
  return h('div', { className: 'clock-display tabular-nums', 'aria-label': `当前时间 ${clockParts.hhmm}` }, [
    h('span', { className: 'clock-digit', 'data-slot': 'h1', textContent: clockParts.h1 }),
    h('span', { className: 'clock-digit', 'data-slot': 'h2', textContent: clockParts.h2 }),
    h('span', { className: 'clock-colon', textContent: ':' }),
    h('span', { className: 'clock-digit', 'data-slot': 'm1', textContent: clockParts.m1 }),
    h('span', { className: 'clock-digit', 'data-slot': 'm2', textContent: clockParts.m2 })
  ]);
}

function buildWeatherBar(weather) {
  const iconWrap = h('span', { className: 'weather-icon-wrap' });
  iconWrap.appendChild(createWeatherIconSvg(weather.iconKey || 'unknown', 28));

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
    metaChildren.push(
      h('span', { className: 'weather-meta-item tabular-nums', textContent: `降水 ${weather.precipProb}%` })
    );
    if (weather.stale) {
      metaChildren.push(h('span', { className: 'weather-stale-tag', textContent: '缓存过期' }));
    }
  }

  return h('div', { className: 'weather-bar' }, [
    h('div', { className: 'weather-main' }, mainChildren),
    h('div', { className: 'weather-meta' }, metaChildren)
  ]);
}

function buildBriefTodos(todos, config, todayLunar, todayDateStr, onJumpAgenda) {
  const activeTodos = todos.filter((t) => !t.done).slice(0, 2);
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
    weekdaysRow.appendChild(
      h('div', {
        className: `cal-weekday-cell${idx >= 5 ? ' weekend' : ''}`,
        textContent: label
      })
    );
  });
  panel.appendChild(weekdaysRow);

  const grid = h('div', { className: 'cal-grid' });
  const cells = getMonthMatrix(viewYear, viewMonth);

  for (let i = 0; i < cells.length; i += 1) {
    const cell = cells[i];
    const hInfo = holidayEngine.getDateInfo(cell.dateStr);
    const isToday = cell.dateStr === todayDateStr;

    const classes = ['cal-cell'];
    if (!cell.inCurrentMonth) classes.push('outside');
    if (cell.isWeekend) classes.push('weekend');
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

  // Single editorial black seal: today's jieQi or statutory holiday name, else next jieQi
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

  // Countdown / unpublished notice badge
  let countdownText = '';
  if (viewYearStatus.status === 'unpublished') {
    countdownText = viewYearStatus.notice; // e.g. "2028年调休未收录"
  } else if (nextHoliday) {
    countdownText = nextHoliday.daysAway === 0
      ? `今日 ${nextHoliday.name}`
      : `距${nextHoliday.name} ${nextHoliday.daysAway}天`;
  }

  const clockEl = buildClockNode(clockParts);

  const heroLeft = h('div', { className: 'cal-hero-left' }, [
    clockEl,
    h('div', { className: 'hero-subline' }, [
      h('span', { className: 'hero-weekday', textContent: todayLunar.weekdayCn }),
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
  const weatherBar = buildWeatherBar(weather);
  const briefTodos = buildBriefTodos(todos, config, todayLunar, todayDateStr, onJumpAgenda);

  const root = h('div', { className: 'cal-view' });

  if (isLandscape) {
    // Dedicated Landscape 2-column layout (Spec 2.4)
    const leftCol = h('div', { className: 'cal-left-col' }, [
      h('div', { className: 'cal-hero' }, [heroLeft, heroRight]),
      h('div', { className: 'cal-info-strip' }, [weatherBar])
    ]);
    const rightCol = h('div', { className: 'cal-right-col' }, [
      monthPanel,
      h('div', { className: 'landscape-agenda-bar' }, [briefTodos])
    ]);
    root.appendChild(leftCol);
    root.appendChild(rightCol);
  } else {
    // Default Portrait 3-band layout (Spec 2.3)
    root.appendChild(h('div', { className: 'cal-hero' }, [heroLeft, heroRight]));
    root.appendChild(monthPanel);
    root.appendChild(h('div', { className: 'cal-info-strip' }, [weatherBar, briefTodos]));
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
