import './styles/tokens.css';
import './styles/layout.css';
import './styles/views.css';

import { ClockController, formatClockParts } from './core/clock.js';
import { defaultHolidayEngine } from './core/holiday.js';
import { isNonShanghaiTimezone } from './core/lunar.js';
import { WeatherService } from './core/weather.js';
import { NewsService } from './core/news.js';
import { DailyGalleryService } from './core/gallery-feed.js';
import { StorageManager } from './core/storage.js';
import { TodoStore } from './core/todo-store.js';
import { NeoBridgeAdapter } from './core/bridge.js';
import { ScreenRedrawController } from './core/screen-redraw.js';
import { createNavIconSvg, createRedrawIconSvg, createSettingsIconSvg } from './components/weather-icons.js';
import { renderSettingsModal } from './components/settings-modal.js';
import { renderCalendarView, updateClockDigitsInPlace } from './views/calendar-view.js';
import { renderAgendaView } from './views/agenda-view.js';
import { renderNewsView } from './views/news-view.js';
import { renderGalleryView } from './views/gallery-view.js';

const TABS = [
  { id: 'calendar', label: '日历' },
  { id: 'agenda', label: '待办' },
  { id: 'news', label: '简报' },
  { id: 'gallery', label: '画报' }
];

function parseDateOverrideFromUrl() {
  try {
    const params = new URLSearchParams(window.location.search);
    const d = params.get('date');
    if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
      return d;
    }
  } catch {
    // ignore
  }
  return null;
}

function computeYearProgress(dateStr) {
  const [y, m, d] = String(dateStr || '').split('-').map(Number);
  if (!y || !m || !d) return { dayOfYear: 1, totalDays: 365, pct: 0 };
  const start = Date.UTC(y, 0, 1);
  const end = Date.UTC(y + 1, 0, 1);
  const cur = Date.UTC(y, m - 1, d);
  const totalDays = Math.round((end - start) / 86400000);
  const dayOfYear = Math.max(1, Math.min(totalDays, Math.round((cur - start) / 86400000) + 1));
  const pct = Math.min(100, Math.max(0, (dayOfYear / totalDays) * 100));
  return { dayOfYear, totalDays, pct };
}

function createEl(tag, attrs = {}, children = []) {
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

export function bootstrapApp(mountEl = document.getElementById('app')) {
  if (!mountEl) return null;

  const storage = new StorageManager();
  const bridge = new NeoBridgeAdapter(window);
  let config = storage.loadConfig();

  // Register any previously imported custom holiday datasets
  storage.loadCustomHolidays().forEach((ds) => defaultHolidayEngine.registerDataset(ds));

  const todoStore = new TodoStore({ storage });

  // Seed 3 clean starter desk todos only on first run (when storage has no prior todo key)
  if (!storage.getRaw('neo2_todos_v1:local') && todoStore.getVisibleTodos().length === 0) {
    todoStore.createTodo({ title: '确认 Neo 2 桌面摆放角度与字号观感', priority: 2 });
    todoStore.createTodo({ title: '核对今日工作待办与日程安排', priority: 1 });
    todoStore.createTodo({ title: '阅读 30 分钟纸书或电子书', priority: 1 });
  }

  const dateOverride = parseDateOverrideFromUrl();
  let clockParts = formatClockParts(Date.now());
  let todayDateStr = dateOverride || clockParts.dateStr;
  const [initY, initM] = todayDateStr.split('-').map(Number);

  const state = {
    activeTab: 'calendar',
    viewYear: initY,
    viewMonth: initM,
    settingsOpen: false,
    todoFilter: 'all',
    newsSourceFilter: 'all',
    galleryOffset: 0,
    ditherMode: null,
    runtimeState: bridge.getRuntimeState().state || 'ACTIVE',
    events: []
  };

  // Build static outer shell once
  mountEl.textContent = '';

  const storageBanner = createEl('div', {
    className: `storage-banner${storage.isPersistent() ? ' hidden' : ''}`,
    textContent: '当前模式无法永久保存待办与设置 — 请在「设置」中导出 JSON 备份'
  });

  const topbar = createEl('header', { className: 'topbar' });
  const viewStage = createEl('main', { className: 'view-stage' });
  const bottomNav = createEl('nav', { className: 'bottom-nav', 'aria-label': '主导航' });
  const modalBackdrop = createEl('div', { className: 'modal-backdrop hidden', role: 'dialog', 'aria-modal': 'true' });
  const redrawOverlay = createEl('div', { className: 'redraw-overlay', 'aria-hidden': 'true' });

  mountEl.appendChild(storageBanner);
  mountEl.appendChild(topbar);
  mountEl.appendChild(viewStage);
  mountEl.appendChild(bottomNav);
  mountEl.appendChild(modalBackdrop);
  mountEl.appendChild(redrawOverlay);

  const redrawCtrl = new ScreenRedrawController({
    getRuntimeState: () => state.runtimeState,
    blackMs: config.redrawBlackMs || 250,
    whiteMs: config.redrawWhiteMs || 250,
    onOverlayPhase: (phase) => {
      redrawOverlay.className = 'redraw-overlay';
      if (phase === 'black') redrawOverlay.classList.add('phase-black');
      else if (phase === 'white') redrawOverlay.classList.add('phase-white');
    }
  });
  redrawCtrl.setAutoEnabled(Boolean(config.autoRedraw));

  let destroyed = false;
  const weatherService = new WeatherService({
    storage,
    onUpdate: () => {
      if (destroyed || typeof document === 'undefined' || !mountEl.isConnected) return;
      if (state.activeTab === 'calendar') {
        renderActiveView();
      }
    }
  });
  weatherService.setLocation(config.location);

  const newsService = new NewsService({
    storage,
    onUpdate: () => {
      if (destroyed || typeof document === 'undefined' || !mountEl.isConnected) return;
      if (state.activeTab === 'calendar' || state.activeTab === 'news') {
        renderActiveView();
      }
    }
  });

  const galleryService = new DailyGalleryService({
    storage,
    onUpdate: () => {
      if (destroyed || typeof document === 'undefined' || !mountEl.isConnected) return;
      if (state.activeTab === 'gallery') {
        renderActiveView();
      }
    }
  });

  function computeIsLandscape() {
    if (config.layoutMode === 'landscape') return true;
    if (config.layoutMode === 'portrait') return false;
    return window.innerWidth > window.innerHeight;
  }

  function applyLayoutClass() {
    const landscape = computeIsLandscape();
    if (landscape) mountEl.classList.add('layout-landscape');
    else mountEl.classList.remove('layout-landscape');
    // Calibrate physical 6-inch scale regardless of Android WebView reported DPR (baseline short edge = 536 CSS px)
    const minDim = Math.min(window.innerWidth || 536, window.innerHeight || 536);
    const uiScale = Math.max(0.95, Math.min(1.52, minDim / 536));
    document.documentElement.style.setProperty('--s', uiScale.toFixed(3));
    return landscape;
  }

  function renderTopbar() {
    topbar.textContent = '';

    const leftChildren = [
      createEl('span', { className: 'topbar-title', textContent: `${state.viewYear}年${state.viewMonth}月` }),
      createEl('span', { className: 'topbar-week tabular-nums', textContent: `· W${clockParts.isoWeek}` })
    ];

    if (state.activeTab === 'calendar') {
      const navGroup = createEl('div', { className: 'topbar-nav-group' }, [
        createEl('button', {
          type: 'button',
          className: 'topbar-nav-btn',
          textContent: '‹',
          'aria-label': '上个月',
          onClick: () => shiftMonth(-1)
        }),
        createEl('button', {
          type: 'button',
          className: 'topbar-nav-btn',
          textContent: '今',
          'aria-label': '回到今天',
          onClick: () => {
            const [y, m] = todayDateStr.split('-').map(Number);
            state.viewYear = y;
            state.viewMonth = m;
            renderAll();
          }
        }),
        createEl('button', {
          type: 'button',
          className: 'topbar-nav-btn',
          textContent: '›',
          'aria-label': '下个月',
          onClick: () => shiftMonth(1)
        })
      ]);
      leftChildren.push(navGroup);
    }

    const rightChildren = [];
    if (isNonShanghaiTimezone()) {
      rightChildren.push(createEl('span', { className: 'status-pill-tag', textContent: '东八区历法' }));
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      rightChildren.push(createEl('span', { className: 'status-pill-tag', textContent: '离线' }));
    }
    const bat = bridge.getBatteryInfo();
    if (bat.supported && bat.level !== null) {
      rightChildren.push(
        createEl('span', {
          className: 'status-pill tabular-nums',
          textContent: `${bat.charging ? '⚡' : ''}${bat.level}%`
        })
      );
    }

    const redrawBtn = createEl('button', {
      type: 'button',
      className: 'icon-action-btn',
      'aria-label': '手动清残影',
      title: '实验性清残影',
      onClick: () => redrawCtrl.triggerManual()
    });
    redrawBtn.appendChild(createRedrawIconSvg());
    rightChildren.push(redrawBtn);

    const settingsBtn = createEl('button', {
      type: 'button',
      className: 'icon-action-btn',
      'aria-label': '打开设置',
      title: '设置与诊断',
      onClick: () => {
        state.settingsOpen = true;
        renderSettings();
      }
    });
    settingsBtn.appendChild(createSettingsIconSvg());
    rightChildren.push(settingsBtn);

    topbar.appendChild(createEl('div', { className: 'topbar-left' }, leftChildren));
    topbar.appendChild(createEl('div', { className: 'topbar-right' }, rightChildren));

    const yp = computeYearProgress(todayDateStr);
    const fill = createEl('span', { className: 'year-progress-fill' });
    fill.style.width = `${yp.pct.toFixed(1)}%`;
    topbar.appendChild(
      createEl('div', {
        className: 'year-progress-track',
        title: `年度进度：第 ${yp.dayOfYear} / ${yp.totalDays} 天 (${Math.round(yp.pct)}%)`,
        'aria-hidden': 'true'
      }, [fill])
    );
  }

  function renderNav() {
    bottomNav.textContent = '';
    TABS.forEach((tab) => {
      const isActive = state.activeTab === tab.id;
      const btn = createEl('button', {
        type: 'button',
        className: `nav-tab${isActive ? ' active' : ''}`,
        'data-tab': tab.id,
        onClick: () => {
          if (state.activeTab === tab.id) return;
          state.activeTab = tab.id;
          renderAll();
          if (tab.id === 'gallery') {
            const gSnap = galleryService.getSnapshot();
            if (gSnap.items.length === 0 || gSnap.cachedDate !== todayDateStr) {
              galleryService.refresh({ force: true, dateStr: todayDateStr });
            }
          }
        }
      }, [
        createEl('span', { className: 'nav-tab-icon' }, [createNavIconSvg(tab.id, isActive)]),
        createEl('span', { className: 'nav-tab-label', textContent: tab.label })
      ]);
      bottomNav.appendChild(btn);
    });
  }

  function renderActiveView() {
    const isLandscape = applyLayoutClass();
    if (state.activeTab === 'calendar') {
      const eventDateSet = new Set(state.events.map((e) => String(e.start || '').slice(0, 10)));
      renderCalendarView(viewStage, {
        clockParts,
        todayDateStr,
        viewYear: state.viewYear,
        viewMonth: state.viewMonth,
        isLandscape,
        weather: weatherService.getSnapshot(),
        news: newsService.getSnapshot(),
        todos: todoStore.getVisibleTodos(),
        config,
        holidayEngine: defaultHolidayEngine,
        eventDateSet,
        onJumpAgenda: () => {
          state.activeTab = 'agenda';
          renderAll();
        },
        onJumpNews: () => {
          state.activeTab = 'news';
          renderAll();
        }
      });
    } else if (state.activeTab === 'agenda') {
      renderAgendaView(viewStage, {
        todayDateStr,
        events: state.events,
        todoStore,
        holidayEngine: defaultHolidayEngine,
        filterMode: state.todoFilter,
        onFilterChange: (mode) => {
          state.todoFilter = mode;
          renderActiveView();
        },
        onMutate: () => renderActiveView()
      });
    } else if (state.activeTab === 'news') {
      renderNewsView(viewStage, {
        todayDateStr,
        news: newsService.getSnapshot(),
        sourceFilter: state.newsSourceFilter,
        onSourceFilterChange: (src) => {
          state.newsSourceFilter = src;
          renderActiveView();
        },
        onRefreshNews: () => newsService.refresh({ force: true })
      });
    } else if (state.activeTab === 'gallery') {
      renderGalleryView(viewStage, {
        todayDateStr,
        galleryOffset: state.galleryOffset,
        ditherMode: state.ditherMode,
        galleryFeed: galleryService.getSnapshot(),
        onShiftGallery: (delta) => {
          state.galleryOffset += delta;
          state.ditherMode = null;
          renderActiveView();
        },
        onToggleDitherMode: (currentEffective) => {
          const cur = currentEffective || state.ditherMode || 'atkinson';
          state.ditherMode = cur === 'atkinson' ? 'grayscale16' : 'atkinson';
          renderActiveView();
        },
        onRefreshGallery: () => {
          state.galleryOffset = 0;
          galleryService.refresh({ force: true, dateStr: todayDateStr });
        }
      });
    }
  }

  function renderSettings() {
    if (!state.settingsOpen) {
      modalBackdrop.classList.add('hidden');
      return;
    }
    modalBackdrop.classList.remove('hidden');
    renderSettingsModal(modalBackdrop, {
      config,
      storage,
      todoStore,
      holidayEngine: defaultHolidayEngine,
      bridge,
      onClose: () => {
        state.settingsOpen = false;
        modalBackdrop.classList.add('hidden');
        renderAll();
      },
      onUpdateConfig: (partial) => {
        const res = storage.saveConfig(partial);
        config = res.config;
        redrawCtrl.setAutoEnabled(Boolean(config.autoRedraw));
        syncAutoRedrawTimer();
        if (partial.location) {
          weatherService.setLocation(config.location);
          weatherService.refresh({ force: true });
        }
        renderSettings();
        renderAll();
      },
      onManualRedraw: () => redrawCtrl.triggerManual(),
      onForceRefreshGallery: () => {
        state.galleryOffset = 0;
        galleryService.refresh({ force: true, dateStr: todayDateStr });
      },
      onImportDone: () => {
        config = storage.loadConfig();
        weatherService.setLocation(config.location);
        renderAll();
      }
    });
  }

  function shiftMonth(delta) {
    let m = state.viewMonth + delta;
    let y = state.viewYear;
    if (m < 1) {
      m = 12;
      y -= 1;
    } else if (m > 12) {
      m = 1;
      y += 1;
    }
    state.viewYear = y;
    state.viewMonth = m;
    renderTopbar();
    renderActiveView();
  }

  function renderAll() {
    renderTopbar();
    renderNav();
    renderActiveView();
  }

  function shouldRefreshGallery(dateStr = todayDateStr) {
    const gSnap = galleryService.getSnapshot();
    return gSnap.items.length === 0 || (Boolean(dateStr) && gSnap.cachedDate !== dateStr);
  }

  let autoRedrawTimerId = null;
  function syncAutoRedrawTimer() {
    if (autoRedrawTimerId !== null) {
      clearInterval(autoRedrawTimerId);
      autoRedrawTimerId = null;
    }
    if (!destroyed && Boolean(config.autoRedraw) && state.runtimeState === 'ACTIVE') {
      autoRedrawTimerId = setInterval(() => {
        if (config.autoRedraw && state.runtimeState === 'ACTIVE') {
          redrawCtrl.triggerAutoIfIdle();
        }
      }, (config.autoRedrawIntervalMin || 30) * 60 * 1000);
    }
  }

  // Clock controller: aligned to system minute, deduped against native tick with grace delay
  const clock = new ClockController({
    nativeTickGraceMs: bridge.isNativeShell() ? 5000 : 0,
    onTick: (nextParts) => {
      clockParts = nextParts;
      if (!dateOverride) {
        todayDateStr = nextParts.dateStr;
      }
      if (nextParts.dateChanged && !dateOverride) {
        state.viewYear = nextParts.year;
        state.viewMonth = nextParts.month;
        state.galleryOffset = 0;
        renderAll();
        galleryService.refresh({ force: false, dateStr: todayDateStr });
        return;
      }
      if (state.activeTab === 'calendar') {
        const patched = updateClockDigitsInPlace(viewStage, clockParts);
        if (!patched) renderActiveView();
      }
    }
  });

  bridge.onTimeTick((epochMs) => clock.handleNativeTick(epochMs));
  bridge.onRuntimeStateChange((next) => {
    state.runtimeState = next.state;
    redrawCtrl.onRuntimeStateChanged(next.state);
    if (next.state === 'ACTIVE') {
      // Sync clock/date first so todayDateStr is updated before stale-gallery check
      if (!clock._running) {
        clock.start();
      } else {
        clock.handleVisibilityChange(true);
      }
      weatherService.startPolling();
      newsService.startPolling();
      syncAutoRedrawTimer();
      if (shouldRefreshGallery(todayDateStr)) {
        galleryService.refresh({ force: false, dateStr: todayDateStr });
      }
    } else {
      clock.handleVisibilityChange(false);
      weatherService.stopPolling();
      newsService.stopPolling();
      syncAutoRedrawTimer();
    }
  });

  // Track user interactions for auto-redraw idle check
  const markActive = () => redrawCtrl.recordUserInteraction();
  window.addEventListener('pointerdown', markActive, { passive: true });
  window.addEventListener('keydown', markActive, { passive: true });
  window.addEventListener('resize', () => renderActiveView());
  window.addEventListener('online', () => {
    renderTopbar();
    if (state.runtimeState !== 'ACTIVE') return;
    weatherService.refresh({ force: false });
    newsService.refresh({ force: false });
    if (shouldRefreshGallery(todayDateStr)) {
      galleryService.refresh({ force: true, dateStr: todayDateStr });
    }
  });
  window.addEventListener('offline', () => renderTopbar());

  renderAll();
  if (state.runtimeState === 'ACTIVE') {
    clock.start();
    weatherService.startPolling();
    newsService.startPolling();
    syncAutoRedrawTimer();
    galleryService.refresh({ force: false, dateStr: todayDateStr });
  } else {
    clock.stop();
  }

  const instance = {
    destroy() {
      destroyed = true;
      syncAutoRedrawTimer();
      clock.stop();
      weatherService.stopPolling();
      newsService.stopPolling();
      galleryService.destroy();
      redrawCtrl.dispose();
      bridge.dispose();
    }
  };
  if (typeof window !== 'undefined') {
    window.__neo2App = instance;
  }
  return instance;
}

if (typeof document !== 'undefined' && document.getElementById('app')) {
  bootstrapApp(document.getElementById('app'));
}
