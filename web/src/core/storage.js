import { DEFAULT_LOCATION } from './weather.js';
import { validateHolidayDataset } from '../data/holidays/index.js';

export const CONFIG_STORAGE_KEY = 'neo2_calendar_config_v1';
export const CUSTOM_HOLIDAYS_KEY = 'neo2_custom_holidays_v1';
export const PROBE_KEY = '__neo2_storage_probe__';

export const DEFAULT_CONFIG = Object.freeze({
  schemaVersion: 1,
  location: { ...DEFAULT_LOCATION },
  layoutMode: 'auto', // 'auto' | 'portrait' | 'landscape'
  bottomExtra: 'none', // 'none' | 'quote' | 'huangli'
  autoRedraw: false,
  autoRedrawIntervalMin: 30,
  redrawBlackMs: 250,
  redrawWhiteMs: 250,
  focusPresetMinutes: 25,
  nightPolicy: {
    mode: 'release', // 'off' | 'dim' | 'release'
    start: '23:00',
    end: '07:00',
    dimLevel: 0.08
  },
  backendBaseUrl: ''
});

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

export class StorageManager {
  constructor(backendStorage = null) {
    this._backend = backendStorage !== null
      ? backendStorage
      : (typeof globalThis !== 'undefined' && globalThis.localStorage ? globalThis.localStorage : null);
    this._memoryFallback = new Map();
    this._persistent = false;
    this._probeError = null;
    this.probe();
  }

  probe() {
    if (!this._backend) {
      this._persistent = false;
      this._probeError = 'Storage unavailable';
      return false;
    }
    const token = `probe-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    try {
      this._backend.setItem(PROBE_KEY, token);
      const readBack = this._backend.getItem(PROBE_KEY);
      this._backend.removeItem(PROBE_KEY);
      if (readBack !== token) {
        this._persistent = false;
        this._probeError = 'Storage read-back mismatch';
        return false;
      }
      this._persistent = true;
      this._probeError = null;
      return true;
    } catch (err) {
      this._persistent = false;
      this._probeError = err && err.name ? `${err.name}: ${err.message || ''}`.trim() : String(err);
      return false;
    }
  }

  isPersistent() {
    return this._persistent;
  }

  getProbeError() {
    return this._probeError;
  }

  getRaw(key) {
    if (this._persistent && this._backend) {
      try {
        const val = this._backend.getItem(key);
        if (val !== null) return val;
      } catch (err) {
        this._persistent = false;
        this._probeError = err && err.name ? err.name : String(err);
      }
    }
    return this._memoryFallback.has(key) ? this._memoryFallback.get(key) : null;
  }

  setRaw(key, value) {
    const str = String(value);
    this._memoryFallback.set(key, str);
    if (this._persistent && this._backend) {
      try {
        this._backend.setItem(key, str);
        return { ok: true, persistent: true };
      } catch (err) {
        this._persistent = false;
        this._probeError = err && err.name ? `${err.name}: ${err.message || ''}`.trim() : String(err);
        return { ok: false, persistent: false, error: this._probeError };
      }
    }
    return { ok: true, persistent: false };
  }

  removeRaw(key) {
    this._memoryFallback.delete(key);
    if (this._persistent && this._backend) {
      try {
        this._backend.removeItem(key);
      } catch {
        // ignore
      }
    }
  }

  loadConfig() {
    const raw = this.getRaw(CONFIG_STORAGE_KEY);
    const base = clone(DEFAULT_CONFIG);
    if (!raw) return base;
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return base;
      return {
        ...base,
        ...parsed,
        location: {
          ...base.location,
          ...(parsed.location && typeof parsed.location === 'object' ? parsed.location : {})
        },
        nightPolicy: {
          ...base.nightPolicy,
          ...(parsed.nightPolicy && typeof parsed.nightPolicy === 'object' ? parsed.nightPolicy : {})
        }
      };
    } catch {
      return base;
    }
  }

  saveConfig(partial) {
    const merged = {
      ...this.loadConfig(),
      ...partial,
      location: {
        ...this.loadConfig().location,
        ...(partial && partial.location ? partial.location : {})
      },
      nightPolicy: {
        ...this.loadConfig().nightPolicy,
        ...(partial && partial.nightPolicy ? partial.nightPolicy : {})
      }
    };
    const res = this.setRaw(CONFIG_STORAGE_KEY, JSON.stringify(merged));
    return { config: merged, ...res };
  }

  loadCustomHolidays() {
    const raw = this.getRaw(CUSTOM_HOLIDAYS_KEY);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter((d) => validateHolidayDataset(d).valid);
    } catch {
      return [];
    }
  }

  saveCustomHoliday(dataset) {
    const check = validateHolidayDataset(dataset);
    if (!check.valid) {
      return { ok: false, error: check.error };
    }
    const existing = this.loadCustomHolidays().filter((d) => d.year !== dataset.year);
    existing.push(dataset);
    const res = this.setRaw(CUSTOM_HOLIDAYS_KEY, JSON.stringify(existing));
    return { ok: true, persistent: res.persistent };
  }

  exportBackup(todoSnapshot) {
    return JSON.stringify(
      {
        exportSchemaVersion: 1,
        exportedAt: new Date().toISOString(),
        config: this.loadConfig(),
        todos: todoSnapshot || null,
        customHolidays: this.loadCustomHolidays()
      },
      null,
      2
    );
  }

  validateBackup(jsonStr) {
    let parsed;
    try {
      parsed = JSON.parse(jsonStr);
    } catch {
      return { valid: false, error: '无效的 JSON 格式' };
    }
    if (!parsed || typeof parsed !== 'object' || parsed.exportSchemaVersion !== 1) {
      return { valid: false, error: '不支持的备份格式或版本号' };
    }
    if (parsed.config && typeof parsed.config !== 'object') {
      return { valid: false, error: '配置字段损坏' };
    }
    if (parsed.customHolidays) {
      if (!Array.isArray(parsed.customHolidays)) {
        return { valid: false, error: '自定义假日字段必须为数组' };
      }
      for (let i = 0; i < parsed.customHolidays.length; i += 1) {
        const chk = validateHolidayDataset(parsed.customHolidays[i]);
        if (!chk.valid) {
          return { valid: false, error: `自定义假日校验失败: ${chk.error}` };
        }
      }
    }
    if (parsed.todos && (typeof parsed.todos !== 'object' || parsed.todos.schemaVersion !== 1)) {
      return { valid: false, error: '待办快照格式无效' };
    }
    return { valid: true, data: parsed };
  }

  importBackup(jsonStr, { onImportTodos = null, onImportHoliday = null } = {}) {
    const check = this.validateBackup(jsonStr);
    if (!check.valid) {
      return { ok: false, error: check.error };
    }
    const { config, todos, customHolidays } = check.data;
    if (config) {
      this.saveConfig(config);
    }
    if (Array.isArray(customHolidays)) {
      for (let i = 0; i < customHolidays.length; i += 1) {
        this.saveCustomHoliday(customHolidays[i]);
        if (typeof onImportHoliday === 'function') {
          onImportHoliday(customHolidays[i]);
        }
      }
    }
    if (todos && typeof onImportTodos === 'function') {
      onImportTodos(todos);
    }
    return { ok: true };
  }
}
