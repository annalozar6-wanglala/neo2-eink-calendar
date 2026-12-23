import { describe, expect, it } from 'vitest';
import { StorageManager } from '../src/core/storage.js';
import { TodoStore, TODO_STORE_MAX_ITEMS } from '../src/core/todo-store.js';

function createMemBackend() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

describe('todo-store.js', () => {
  it('coalesces create+patch and create+delete locally without dirty queue', () => {
    const storage = new StorageManager(createMemBackend());
    const store = new TodoStore({ storage });

    const c = store.createTodo({ title: '买支架', priority: 1 });
    expect(c.ok).toBe(true);

    const p = store.patchTodo(c.id, { title: '买金属支架', done: true });
    expect(p.coalesced).toBe('create+patch');
    expect(store.getPendingMutations()).toHaveLength(1);
    expect(store.getVisibleTodos()[0].title).toBe('买金属支架');
    expect(store.getVisibleTodos()[0].done).toBe(true);

    const d = store.deleteTodo(c.id);
    expect(d.coalesced).toBe('create+delete');
    expect(store.getPendingMutations()).toHaveLength(0);
    expect(store.getVisibleTodos()).toHaveLength(0);
  });

  it('coalesces patch+patch while preserving original immutable baseValues and survives reload', () => {
    const backend = createMemBackend();
    const storage = new StorageManager(backend);
    const store1 = new TodoStore({ storage });

    store1.applyServerTodos([
      { id: 't1', title: '原始标题', done: false, priority: 1, version: 3, updatedAt: '2026-12-23T08:00:00Z', deleted: false }
    ]);

    store1.patchTodo('t1', { done: true });
    store1.patchTodo('t1', { title: '改后标题' });
    store1.patchTodo('t1', { done: false }); // toggled back, baseValues.done must still be original false

    const pending = store1.getPendingMutations();
    expect(pending).toHaveLength(1);
    expect(pending[0].baseValues).toEqual({ done: false, title: '原始标题' });
    expect(pending[0].payload).toEqual({ done: false, title: '改后标题' });

    // Simulate app restart reload
    const store2 = new TodoStore({ storage: new StorageManager(backend) });
    expect(store2.getPendingMutations()).toHaveLength(1);
    expect(store2.getPendingMutations()[0].baseValues).toEqual({ done: false, title: '原始标题' });
    expect(store2.getVisibleTodos()[0].title).toBe('改后标题');
  });

  it('enforces monotonic version guard against stale dashboard snapshots and caps at 200 items', () => {
    const storage = new StorageManager(createMemBackend());
    const store = new TodoStore({ storage });

    store.applyServerTodos([
      { id: 't1', title: '新版标题', done: true, priority: 2, version: 5, updatedAt: '2026-12-23T09:00:00Z', deleted: false }
    ]);
    // Stale dashboard snapshot with version 4 must be ignored
    store.applyServerTodos([
      { id: 't1', title: '旧版标题', done: false, priority: 1, version: 4, updatedAt: '2026-12-23T08:00:00Z', deleted: false }
    ]);
    expect(store.getVisibleTodos()[0].title).toBe('新版标题');
    expect(store.getVisibleTodos()[0].version).toBe(5);

    // Fill up to 200 cap
    for (let i = 1; i < TODO_STORE_MAX_ITEMS; i += 1) {
      expect(store.createTodo({ title: `Item ${i}` }).ok).toBe(true);
    }
    const overflow = store.createTodo({ title: 'Over limit' });
    expect(overflow.ok).toBe(false);
  });
});
