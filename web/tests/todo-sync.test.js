import { describe, expect, it, vi } from 'vitest';
import { StorageManager } from '../src/core/storage.js';
import { TodoStore } from '../src/core/todo-store.js';
import { BACKOFF_SCHEDULE_MS, TodoSyncEngine } from '../src/core/todo-sync.js';
import { ScreenRedrawController } from '../src/core/screen-redraw.js';

function createMemBackend() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

describe('todo-sync.js', () => {
  it('auto-rebases non-overlapping 412 patch conflicts using immutable baseValues', async () => {
    const storage = new StorageManager(createMemBackend());
    const store = new TodoStore({ storage });
    store.applyServerTodos([
      { id: 't1', title: '旧标题', done: false, priority: 1, version: 3, updatedAt: '2026-12-23T08:00:00Z', deleted: false }
    ]);

    // Local changes only `done` (baseValues.done === false)
    store.patchTodo('t1', { done: true });

    const calls = [];
    const apiClient = {
      isConfigured: () => true,
      requestJson: vi.fn(async (method, path, opts) => {
        calls.push({ method, path, opts });
        if (calls.length === 1) {
          // Server changed only `title` to v4, `done` is still false -> non-overlapping!
          return {
            ok: false,
            status: 412,
            data: {
              reason: 'version_mismatch',
              serverTodo: { id: 't1', title: '手机改了标题', done: false, priority: 1, version: 4, updatedAt: '2026-12-23T08:05:00Z', deleted: false }
            }
          };
        }
        return {
          ok: true,
          status: 200,
          data: { id: 't1', title: '手机改了标题', done: true, priority: 1, version: 5, updatedAt: '2026-12-23T08:06:00Z', deleted: false }
        };
      })
    };

    const sync = new TodoSyncEngine({ store, apiClient });
    const res = await sync.flush();
    expect(res.status).toBe('ok');
    expect(calls).toHaveLength(2);
    expect(calls[0].opts.headers['If-Match']).toBe('"3"');
    expect(calls[1].opts.headers['If-Match']).toBe('"4"');
    expect(calls[0].opts.headers['X-Operation-Id']).toBeTruthy();
    expect(store.getConflicts()).toHaveLength(0);
    expect(store.getVisibleTodos()[0]).toMatchObject({ title: '手机改了标题', done: true, version: 5 });
  });

  it('persists overlapping field conflict and remote deletion conflict across restart', async () => {
    const backend = createMemBackend();
    const storage = new StorageManager(backend);
    const store = new TodoStore({ storage });
    store.applyServerTodos([
      { id: 't1', title: '原标题', done: false, priority: 1, version: 2, updatedAt: '2026-12-23T08:00:00Z', deleted: false }
    ]);
    store.patchTodo('t1', { title: '本机修改' });

    const apiClient = {
      isConfigured: () => true,
      requestJson: vi.fn(async () => ({
        ok: false,
        status: 409,
        data: {
          reason: 'field_conflict',
          serverTodo: { id: 't1', title: '手机也改了', done: false, priority: 1, version: 3, updatedAt: '2026-12-23T08:02:00Z', deleted: false }
        }
      }))
    };

    const sync = new TodoSyncEngine({ store, apiClient });
    await sync.flush();

    // Reload from persistent storage -> conflict must survive restart
    const reloaded = new TodoStore({ storage: new StorageManager(backend) });
    const conflicts = reloaded.getConflicts();
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].localCandidate.title).toBe('本机修改');
    expect(conflicts[0].serverSnapshot.title).toBe('手机也改了');

    // Resolve by keeping local
    reloaded.resolveConflict('t1', 'keep_local');
    expect(reloaded.getConflicts()).toHaveLength(0);
    expect(reloaded.getPendingMutations()[0].baseVersion).toBe(3);
  });

  it('pauses on 401 and applies exponential backoff on network errors', async () => {
    const storage = new StorageManager(createMemBackend());
    const store = new TodoStore({ storage });
    store.createTodo({ title: '断网待办' });

    const apiNetErr = {
      isConfigured: () => true,
      requestJson: vi.fn(async () => { throw new Error('offline'); })
    };
    const sync = new TodoSyncEngine({ store, apiClient: apiNetErr });
    const r1 = await sync.flush({ nowMs: 1000 });
    expect(r1.status).toBe('backoff');
    expect(r1.retryAtMs).toBe(1000 + BACKOFF_SCHEDULE_MS[0]);

    const r2 = await sync.flush({ nowMs: 2000 });
    expect(r2.status).toBe('backoff'); // skipped due to backoff window

    const api401 = {
      isConfigured: () => true,
      requestJson: vi.fn(async () => ({ ok: false, status: 401, data: null }))
    };
    const sync401 = new TodoSyncEngine({ store, apiClient: api401 });
    const rAuth = await sync401.flush({ nowMs: 999999, ignoreBackoff: true });
    expect(rAuth.status).toBe('paused_auth');
    expect(sync401.getStatus().pausedAuth).toBe(true);
  });

  it('enforces ScreenRedrawController manual/auto/cancel safety invariants', () => {
    vi.useFakeTimers();
    let state = 'ACTIVE';
    let now = 0;
    const phases = [];
    const ctrl = new ScreenRedrawController({
      getRuntimeState: () => state,
      onOverlayPhase: (p) => phases.push(p),
      nowProvider: () => now
    });

    expect(ctrl.isAutoEnabled()).toBe(false);
    // Manual redraw allowed immediately in ACTIVE even without idle wait
    expect(ctrl.triggerManual()).toBe(true);
    expect(phases).toEqual(['black']);

    // Switching to NIGHT_DIM cancels active redraw immediately and hides overlay
    state = 'NIGHT_DIM';
    ctrl.onRuntimeStateChanged('NIGHT_DIM');
    expect(phases).toEqual(['black', 'hidden']);
    expect(ctrl.isRunning()).toBe(false);

    // Auto redraw requires enabled + ACTIVE + idle >= 15s
    state = 'ACTIVE';
    ctrl.setAutoEnabled(true);
    ctrl.recordUserInteraction();
    now = 5000;
    expect(ctrl.triggerAutoIfIdle()).toBe(false);
    now = 16000;
    expect(ctrl.triggerAutoIfIdle()).toBe(true);
    vi.advanceTimersByTime(600);
    expect(ctrl.isRunning()).toBe(false);
    vi.useRealTimers();
  });
});
