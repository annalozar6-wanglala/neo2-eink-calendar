import { PRESET_CITIES } from '../core/weather.js';

export function formatScreenOffTimeout(ms) {
  if (ms === null || ms === undefined || ms === '') return '未知';
  const num = Number(ms);
  if (!Number.isFinite(num) || num < 0) return '未知';
  if (num === 0 || num >= 2147000000) {
    return '永不（提示：系统休眠设为永不时，释放常亮锁后可能仍不会自动休眠，建议改为 5–15 分钟）';
  }
  if (num > 3600000) {
    return `${Math.round(num / 60000)} 分钟（提示：偏长，建议改为 5–15 分钟）`;
  }
  if (num >= 60000) {
    return `${Math.round(num / 60000)} 分钟`;
  }
  return `${Math.max(1, Math.round(num / 1000))} 秒`;
}

function formatKeepScreenOnModeLabel(mode) {
  if (mode === 'charging_only') return '仅充电常亮';
  if (mode === 'never') return '始终跟随系统';
  return '白天常亮';
}

function h(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  const keys = Object.keys(attrs);
  for (let i = 0; i < keys.length; i += 1) {
    const k = keys[i];
    const v = attrs[k];
    if (k === 'className') {
      node.className = v;
    } else if (k === 'textContent') {
      node.textContent = v;
    } else if (k.startsWith('on') && typeof v === 'function') {
      node.addEventListener(k.slice(2).toLowerCase(), v);
    } else if (v !== null && v !== undefined) {
      node.setAttribute(k, String(v));
    }
  }
  for (let i = 0; i < children.length; i += 1) {
    const c = children[i];
    if (c !== null && c !== undefined) {
      node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
  }
  return node;
}

export function renderSettingsModal(container, ctx) {
  container.textContent = '';
  const {
    config,
    storage,
    todoStore,
    holidayEngine,
    bridge,
    onClose,
    onUpdateConfig,
    onManualRedraw,
    onImportDone
  } = ctx;

  const header = h('div', { className: 'modal-header' }, [
    h('div', { className: 'modal-title', textContent: '设置与诊断' }),
    h('button', { className: 'modal-close-btn', type: 'button', textContent: '完成', onClick: onClose })
  ]);

  const body = h('div', { className: 'modal-body' });

  // 1. City & Weather Location
  const cityGroup = h('div', { className: 'settings-group' }, [
    h('div', { className: 'settings-group-title', textContent: '天气城市（Open-Meteo 免 Key）' }),
    h('div', {
      className: 'settings-note',
      textContent: `当前：${config.location.city} (${config.location.latitude}, ${config.location.longitude})`
    })
  ]);
  const cityGrid = h('div', { className: 'city-grid' });
  PRESET_CITIES.forEach((preset) => {
    const isActive = preset.city === config.location.city;
    cityGrid.appendChild(
      h('button', {
        type: 'button',
        className: `city-btn${isActive ? ' active' : ''}`,
        textContent: preset.city,
        onClick: () => {
          onUpdateConfig({ location: { ...preset } });
        }
      })
    );
  });
  cityGroup.appendChild(cityGrid);

  const customCityInput = h('input', {
    className: 'settings-input',
    type: 'text',
    placeholder: '城市名',
    value: config.location.city
  });
  const customLatInput = h('input', {
    className: 'settings-input',
    type: 'text',
    placeholder: '纬度',
    value: String(config.location.latitude)
  });
  const customLonInput = h('input', {
    className: 'settings-input',
    type: 'text',
    placeholder: '经度',
    value: String(config.location.longitude)
  });
  const applyLocBtn = h('button', {
    type: 'button',
    className: 'settings-btn primary',
    textContent: '保存坐标',
    onClick: () => {
      const lat = Number(customLatInput.value);
      const lon = Number(customLonInput.value);
      const city = customCityInput.value.trim() || config.location.city;
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
        return;
      }
      onUpdateConfig({
        location: { city, latitude: lat, longitude: lon, timezone: 'Asia/Shanghai' }
      });
    }
  });
  cityGroup.appendChild(h('div', { className: 'settings-inline-row' }, [customCityInput, customLatInput, customLonInput, applyLocBtn]));
  body.appendChild(cityGroup);

  // 2. Layout Mode (CSS layout vs Hardware orientation lock separated per Spec 2.4)
  const layoutGroup = h('div', { className: 'settings-group' }, [
    h('div', { className: 'settings-group-title', textContent: '排版模式（仅控制界面布局）' }),
    h('div', { className: 'settings-note', textContent: '自动模式根据屏幕宽高比在竖屏主构图与横屏双栏之间切换。' })
  ]);
  const layoutModes = [
    { key: 'auto', label: '自动' },
    { key: 'portrait', label: '竖屏布局' },
    { key: 'landscape', label: '横屏双栏' }
  ];
  const layoutRow = h('div', { className: 'city-grid' });
  layoutModes.forEach((m) => {
    layoutRow.appendChild(
      h('button', {
        type: 'button',
        className: `city-btn${config.layoutMode === m.key ? ' active' : ''}`,
        textContent: m.label,
        onClick: () => onUpdateConfig({ layoutMode: m.key })
      })
    );
  });
  layoutGroup.appendChild(layoutRow);
  body.appendChild(layoutGroup);

  // 2b. Native Android APK Controls (Hardware Orientation Lock, Keep-Screen-On & Night Policy)
  const caps = bridge.getCapabilities();
  const runtime = bridge.getRuntimeState();
  if (caps.isNativeShell) {
    const curOrient = bridge.getOrientationMode();
    const curNight = bridge.getNightPolicy();
    const curKeepMode = typeof bridge.getKeepScreenOnMode === 'function' ? bridge.getKeepScreenOnMode() : 'daytime';
    const nativeStatus = h('div', { className: 'settings-note', textContent: `当前运行态：${runtime.state}` });

    const orientRow = h('div', { className: 'city-grid' });
    [
      { key: 'auto', label: '跟随系统' },
      { key: 'portrait', label: '锁定竖屏' },
      { key: 'landscape', label: '锁定横屏' }
    ].forEach((o) => {
      orientRow.appendChild(
        h('button', {
          type: 'button',
          className: `city-btn${curOrient === o.key ? ' active' : ''}`,
          textContent: o.label,
          onClick: () => {
            if (bridge.setOrientationMode(o.key)) {
              onUpdateConfig({});
            }
          }
        })
      );
    });

    const keepModeRow = h('div', { className: 'city-grid' });
    [
      { key: 'daytime', label: '白天常亮' },
      { key: 'charging_only', label: '仅充电常亮' },
      { key: 'never', label: '始终跟随系统' }
    ].forEach((km) => {
      keepModeRow.appendChild(
        h('button', {
          type: 'button',
          className: `city-btn${curKeepMode === km.key ? ' active' : ''}`,
          textContent: km.label,
          onClick: () => {
            if (typeof bridge.setKeepScreenOnMode === 'function' && bridge.setKeepScreenOnMode(km.key)) {
              nativeStatus.textContent = `常亮锁策略已生效：${km.label}`;
              onUpdateConfig({});
            }
          }
        })
      );
    });

    const nightStartInput = h('input', {
      className: 'settings-input',
      type: 'text',
      placeholder: '开始 23:00',
      value: curNight.start || '23:00'
    });
    const nightEndInput = h('input', {
      className: 'settings-input',
      type: 'text',
      placeholder: '结束 07:00',
      value: curNight.end || '07:00'
    });

    const applyNightPolicy = (nextMode) => {
      const next = {
        mode: nextMode || curNight.mode || 'release',
        start: nightStartInput.value.trim() || '23:00',
        end: nightEndInput.value.trim() || '07:00',
        dimLevel: Number.isFinite(Number(curNight.dimLevel)) ? Number(curNight.dimLevel) : 0.08
      };
      if (bridge.setNightPolicy(next)) {
        nativeStatus.textContent = `夜间策略已生效：${next.mode} (${next.start}–${next.end})`;
        onUpdateConfig({});
      } else {
        nativeStatus.textContent = '时间格式无效，请使用 HH:mm（例如 23:00）';
      }
    };

    const nightModeRow = h('div', { className: 'city-grid' });
    [
      { key: 'off', label: '全天常亮' },
      { key: 'dim', label: '夜间降暗' },
      { key: 'release', label: '夜间允许休眠' }
    ].forEach((nm) => {
      nightModeRow.appendChild(
        h('button', {
          type: 'button',
          className: `city-btn${curNight.mode === nm.key ? ' active' : ''}`,
          textContent: nm.label,
          onClick: () => applyNightPolicy(nm.key)
        })
      );
    });

    const saveNightTimeBtn = h('button', {
      type: 'button',
      className: 'settings-btn primary',
      textContent: '保存时段',
      onClick: () => applyNightPolicy(curNight.mode)
    });

    const nativeGroup = h('div', { className: 'settings-group' }, [
      h('div', { className: 'settings-group-title', textContent: 'Neo 2 专属控制（APK 硬件与夜间策略）' }),
      h('div', { className: 'settings-note', textContent: '物理方向锁定（不随桌面摆放误旋转）：' }),
      orientRow,
      h('div', { className: 'settings-note', textContent: '常亮锁策略（纯电池续航关键）：' }),
      keepModeRow,
      h('div', { className: 'settings-note', textContent: '夜间省电策略（夜间自动暂停轮询，保护电池）：' }),
      nightModeRow,
      h('div', { className: 'settings-inline-row' }, [nightStartInput, nightEndInput, saveNightTimeBtn]),
      h('div', {
        className: 'settings-note',
        textContent: '提示：「夜间允许休眠」与「仅充电常亮」均需配合 Neo 2 系统设置中的「自动休眠（建议 5–15 分钟）」才会真正进入深度休眠。'
      }),
      nativeStatus
    ]);
    body.appendChild(nativeGroup);
  }

  // 3. Home Screen Bottom Extra
  const extraGroup = h('div', { className: 'settings-group' }, [
    h('div', { className: 'settings-group-title', textContent: '主屏信息带附加行' }),
    h('div', { className: 'settings-note', textContent: '默认留白以保证 6 寸桌面可读性；也可开启紧凑单行展示。' })
  ]);
  const extraOptions = [
    { key: 'none', label: '留白（推荐）' },
    { key: 'quote', label: '单行一言' },
    { key: 'huangli', label: '单行宜忌' }
  ];
  const extraRow = h('div', { className: 'city-grid' });
  extraOptions.forEach((o) => {
    extraRow.appendChild(
      h('button', {
        type: 'button',
        className: `city-btn${config.bottomExtra === o.key ? ' active' : ''}`,
        textContent: o.label,
        onClick: () => onUpdateConfig({ bottomExtra: o.key })
      })
    );
  });
  extraGroup.appendChild(extraRow);
  body.appendChild(extraGroup);

  // 4. Experimental Redraw (Spec 7.2)
  const redrawGroup = h('div', { className: 'settings-group' }, [
    h('div', { className: 'settings-group-title', textContent: '实验性全屏黑白重绘（非硬件波形）' }),
    h('div', { className: 'settings-note', textContent: '通过短时黑/白帧辅助减轻轻微残影；自动周期重绘默认关闭。' }),
    h('div', { className: 'city-grid' }, [
      h('button', {
        type: 'button',
        className: 'settings-btn primary',
        textContent: '立即执行清残影',
        onClick: () => {
          onClose();
          onManualRedraw();
        }
      }),
      h('button', {
        type: 'button',
        className: `settings-btn${config.autoRedraw ? ' primary' : ''}`,
        textContent: config.autoRedraw ? '自动重绘：已开启 (30m)' : '自动重绘：已关闭',
        onClick: () => onUpdateConfig({ autoRedraw: !config.autoRedraw })
      })
    ])
  ]);
  body.appendChild(redrawGroup);

  // 5. Data Migration & Backup (Spec 6.2)
  const backupStatus = h('div', { className: 'settings-note', textContent: '' });
  const backupArea = h('textarea', {
    className: 'settings-textarea',
    placeholder: '点击「导出 JSON」生成备份，或粘贴备份 JSON 后点击「导入恢复」'
  });
  const backupGroup = h('div', { className: 'settings-group' }, [
    h('div', { className: 'settings-group-title', textContent: '数据备份与跨模式迁移 (JSON)' }),
    h('div', {
      className: 'settings-note',
      textContent: storage.isPersistent()
        ? '本地持久化探测：正常 (localStorage 可读写)'
        : `本地持久化不可用 (${storage.getProbeError() || '受限模式'}) — 请使用 JSON 备份迁移`
    }),
    h('div', { className: 'city-grid' }, [
      h('button', {
        type: 'button',
        className: 'settings-btn',
        textContent: '导出 JSON',
        onClick: () => {
          backupArea.value = storage.exportBackup(todoStore.getSnapshot());
          backupStatus.textContent = '已生成当前配置与待办 JSON 备份（可复制保存）。';
        }
      }),
      h('button', {
        type: 'button',
        className: 'settings-btn primary',
        textContent: '导入恢复',
        onClick: () => {
          const res = storage.importBackup(backupArea.value, {
            onImportTodos: (snap) => todoStore.replaceSnapshot(snap),
            onImportHoliday: (ds) => holidayEngine.registerDataset(ds)
          });
          if (res.ok) {
            backupStatus.textContent = '导入成功，配置与待办已恢复。';
            onImportDone();
          } else {
            backupStatus.textContent = `导入失败：${res.error}`;
          }
        }
      })
    ]),
    backupArea,
    backupStatus
  ]);
  body.appendChild(backupGroup);

  // 6. WebView & Runtime Diagnostics (Spec S5)
  const years = holidayEngine.getRegisteredDatasets().map((d) => `${d.year}(v${d.dataVersion})`).join(', ');
  const gridSupport = typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('display', 'grid');
  const diagLines = [
    `Shell: ${caps.isNativeShell ? `Android Native (${caps.appVersion}, SDK ${caps.androidSdk || '?'})` : 'Browser Preview'}`,
    caps.isNativeShell ? `WebView: ${caps.webViewPackage || 'unknown'} (${caps.webViewVersion || 'unknown'})` : null,
    `RuntimeState: ${runtime.state}`,
    `Viewport: ${window.innerWidth}×${window.innerHeight} CSS px (DPR=${window.devicePixelRatio || 1})`,
    `Features: Intl=${typeof Intl !== 'undefined'}, Grid=${gridSupport}, Storage=${storage.isPersistent()}`,
    `Holiday Datasets: ${years}`,
    `UA: ${navigator.userAgent}`
  ].filter(Boolean);
  const diagBox = h('div', { className: 'diag-table', textContent: diagLines.join('\n') });
  const powerDiagBox = caps.isNativeShell
    ? h('div', { className: 'diag-table', textContent: '读取续航与休眠状态中…' })
    : null;
  const galleryLogBox = h('div', { className: 'diag-table', textContent: '加载画报与网络日志中…' });

  const renderPowerDiag = () => {
    if (!powerDiagBox || typeof bridge.getPowerDiagnostics !== 'function') return [];
    const pd = bridge.getPowerDiagnostics();
    if (!pd) {
      powerDiagBox.textContent = '续航与休眠诊断不可用';
      return [];
    }
    const batLabel = pd.batteryLevel !== null && pd.batteryLevel !== undefined && Number.isFinite(Number(pd.batteryLevel))
      ? `${Math.round(Number(pd.batteryLevel))}%`
      : '未知';
    const powerLines = [
      `系统配置自动休眠：${formatScreenOffTimeout(pd.screenOffTimeoutMs)}`,
      `常亮锁状态：${pd.keepScreenOnActive ? '开启' : '已释放'} · 常亮策略：${formatKeepScreenOnModeLabel(pd.keepScreenOnMode)} · 电量：${batLabel} (${pd.charging ? '充电中' : '电池供电'})`,
      `运行态：${pd.runtimeState || runtime.state} · 夜间策略：${pd.nightPolicy?.mode || 'release'} (${pd.nightPolicy?.start || '23:00'}–${pd.nightPolicy?.end || '07:00'})`
    ];
    powerDiagBox.textContent = powerLines.join('\n');
    return Array.isArray(pd.lifecycleLogs) ? pd.lifecycleLogs.slice(-30) : [];
  };

  const loadDiagLogs = () => {
    const lifecycleLogs = renderPowerDiag();
    const webLogs = (typeof window !== 'undefined' && Array.isArray(window.__neoGalleryDiag))
      ? window.__neoGalleryDiag.slice(-12)
      : [];
    const renderMerged = (nativeLogs = []) => {
      const merged = [
        ...(caps.isNativeShell ? [
          '--- 休眠与电量时间线 ---',
          ...(lifecycleLogs.length ? lifecycleLogs : ['(暂无休眠/电量切换事件)'])
        ] : []),
        '--- Web 画报日志 ---',
        ...(webLogs.length ? webLogs : ['(暂无 Web 画报事件)']),
        '--- Native 代理日志 ---',
        ...(nativeLogs.length ? nativeLogs : ['(暂无 Native 代理日志)'])
      ];
      galleryLogBox.textContent = merged.join('\n');
    };
    renderMerged([]);
    if (typeof fetch === 'function' && typeof window !== 'undefined' && window.location?.protocol !== 'file:') {
      fetch('/api/preview/diag')
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data && Array.isArray(data.logs)) {
            renderMerged(data.logs.slice(-14));
          }
        })
        .catch(() => {});
    }
  };
  loadDiagLogs();
  if (powerDiagBox) {
    setTimeout(() => {
      if (powerDiagBox.isConnected) {
        renderPowerDiag();
      }
    }, 150);
  }

  const diagGroupChildren = [
    h('div', { className: 'settings-group-title', textContent: '设备与引擎诊断 (真机核验用)' }),
    diagBox
  ];
  if (powerDiagBox) {
    diagGroupChildren.push(
      h('div', { className: 'settings-group-title', textContent: '续航与休眠诊断' }),
      powerDiagBox
    );
  }
  diagGroupChildren.push(
    h('div', { className: 'settings-group-title', textContent: '画报与休眠实时日志（无需电脑即可排错）' }),
    h('div', { className: 'city-grid' }, [
      h('button', {
        type: 'button',
        className: 'settings-btn',
        textContent: '刷新日志',
        onClick: loadDiagLogs
      }),
      h('button', {
        type: 'button',
        className: 'settings-btn primary',
        textContent: '强制重拉今日画报',
        onClick: () => {
          if (typeof ctx.onForceRefreshGallery === 'function') {
            ctx.onForceRefreshGallery();
          }
          setTimeout(loadDiagLogs, 1500);
        }
      })
    ]),
    galleryLogBox
  );
  const diagGroup = h('div', { className: 'settings-group' }, diagGroupChildren);
  body.appendChild(diagGroup);

  container.appendChild(header);
  container.appendChild(body);
}
