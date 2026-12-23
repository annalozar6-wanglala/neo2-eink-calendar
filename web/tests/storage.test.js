import { describe, expect, it } from 'vitest';
import { StorageManager } from '../src/core/storage.js';
import { DEFAULT_LOCATION } from '../src/core/weather.js';

function createMemoryStorage(shouldThrowOnSet = null) {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      if (shouldThrowOnSet) throw shouldThrowOnSet();
      map.set(k, String(v));
    },
    removeItem: (k) => map.delete(k)
  };
}

describe('storage.js', () => {
  it('defaults city configuration to Wuhan (武汉)', () => {
    const sm = new StorageManager(createMemoryStorage());
    expect(sm.isPersistent()).toBe(true);
    const cfg = sm.loadConfig();
    expect(cfg.location.city).toBe('武汉');
    expect(cfg.location.latitude).toBeCloseTo(DEFAULT_LOCATION.latitude, 4);
    expect(cfg.location.longitude).toBeCloseTo(DEFAULT_LOCATION.longitude, 4);
    expect(cfg.autoRedraw).toBe(false);
  });

  it('degrades gracefully when startup probe throws SecurityError or QuotaExceededError', () => {
    const secErr = () => {
      const e = new Error('Blocked by opaque origin');
      e.name = 'SecurityError';
      return e;
    };
    const sm = new StorageManager(createMemoryStorage(secErr));
    expect(sm.isPersistent()).toBe(false);
    expect(sm.getProbeError()).toContain('SecurityError');

    // Still operates in-memory during session without crashing
    sm.saveConfig({ layoutMode: 'landscape' });
    expect(sm.loadConfig().layoutMode).toBe('landscape');
  });

  it('exports and imports validated backup snapshots and rejects corrupt JSON', () => {
    const sm1 = new StorageManager(createMemoryStorage());
    sm1.saveConfig({ layoutMode: 'portrait', bottomExtra: 'quote' });
    const todoSnap = {
      schemaVersion: 1,
      backendNamespace: 'local',
      confirmedTodos: {},
      pendingMutations: [],
      conflicts: {}
    };
    const json = sm1.exportBackup(todoSnap);

    const sm2 = new StorageManager(createMemoryStorage());
    let importedTodos = null;
    const ok = sm2.importBackup(json, { onImportTodos: (t) => { importedTodos = t; } });
    expect(ok.ok).toBe(true);
    expect(sm2.loadConfig().bottomExtra).toBe('quote');
    expect(importedTodos).toEqual(todoSnap);

    const bad = sm2.importBackup('{"exportSchemaVersion":99}');
    expect(bad.ok).toBe(false);
  });
});
