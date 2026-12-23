export const TODO_STORE_MAX_ITEMS = 200;

export function generateUuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : ((r & 0x3) | 0x8);
    return v.toString(16);
  });
}

function clone(v) {
  return JSON.parse(JSON.stringify(v));
}

function storageKeyFor(namespace) {
  return `neo2_todos_v1:${namespace || 'local'}`;
}

export class TodoStore {
  constructor({ storage = null, backendNamespace = 'local', nowProvider = () => new Date().toISOString() } = {}) {
    this._storage = storage;
    this._now = nowProvider;
    this._listeners = new Set();
    this._state = this._createEmptyState(backendNamespace);
    this._load();
  }

  _createEmptyState(namespace) {
    return {
      schemaVersion: 1,
      backendNamespace: namespace || 'local',
      confirmedTodos: {},
      pendingMutations: [],
      conflicts: {}
    };
  }

  subscribe(fn) {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  _notify() {
    const snapshot = this.getSnapshot();
    this._listeners.forEach((fn) => fn(snapshot));
  }

  _load() {
    if (!this._storage) return;
    const raw = this._storage.getRaw(storageKeyFor(this._state.backendNamespace));
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.schemaVersion === 1 && typeof parsed.confirmedTodos === 'object') {
        this._state = {
          schemaVersion: 1,
          backendNamespace: parsed.backendNamespace || this._state.backendNamespace,
          confirmedTodos: parsed.confirmedTodos || {},
          pendingMutations: Array.isArray(parsed.pendingMutations) ? parsed.pendingMutations : [],
          conflicts: parsed.conflicts && typeof parsed.conflicts === 'object' ? parsed.conflicts : {}
        };
      }
    } catch {
      // keep clean state on corrupt JSON
    }
  }

  _persist() {
    if (this._storage) {
      this._storage.setRaw(storageKeyFor(this._state.backendNamespace), JSON.stringify(this._state));
    }
    this._notify();
  }

  switchNamespace(namespace) {
    this._state = this._createEmptyState(namespace || 'local');
    this._load();
    this._notify();
  }

  getSnapshot() {
    return clone(this._state);
  }

  replaceSnapshot(snapshot) {
    if (!snapshot || snapshot.schemaVersion !== 1 || typeof snapshot.confirmedTodos !== 'object') {
      throw new Error('Invalid todo snapshot');
    }
    this._state = {
      schemaVersion: 1,
      backendNamespace: snapshot.backendNamespace || this._state.backendNamespace,
      confirmedTodos: clone(snapshot.confirmedTodos || {}),
      pendingMutations: clone(Array.isArray(snapshot.pendingMutations) ? snapshot.pendingMutations : []),
      conflicts: clone(snapshot.conflicts || {})
    };
    this._persist();
  }

  /**
   * Compute visible todos by replaying pendingMutations over confirmedTodos in memory.
   */
  getVisibleTodos({ includeDeleted = false } = {}) {
    const map = {};
    const confirmedKeys = Object.keys(this._state.confirmedTodos);
    for (let i = 0; i < confirmedKeys.length; i += 1) {
      const k = confirmedKeys[i];
      map[k] = { ...this._state.confirmedTodos[k], syncStatus: 'synced' };
    }

    for (let i = 0; i < this._state.pendingMutations.length; i += 1) {
      const mut = this._state.pendingMutations[i];
      if (mut.type === 'create') {
        map[mut.todoId] = {
          id: mut.todoId,
          title: mut.payload.title,
          done: Boolean(mut.payload.done),
          priority: Number(mut.payload.priority ?? 1),
          version: 0,
          updatedAt: mut.createdAt,
          deleted: false,
          syncStatus: 'pending'
        };
      } else if (mut.type === 'patch') {
        const cur = map[mut.todoId];
        if (cur) {
          map[mut.todoId] = {
            ...cur,
            ...mut.payload,
            updatedAt: mut.createdAt,
            syncStatus: 'pending'
          };
        }
      } else if (mut.type === 'delete') {
        const cur = map[mut.todoId];
        if (cur) {
          map[mut.todoId] = {
            ...cur,
            deleted: true,
            updatedAt: mut.createdAt,
            syncStatus: 'pending'
          };
        }
      }
    }

    const conflictIds = Object.keys(this._state.conflicts);
    for (let i = 0; i < conflictIds.length; i += 1) {
      const cid = conflictIds[i];
      if (map[cid]) {
        map[cid].syncStatus = 'conflict';
      }
    }

    return Object.values(map)
      .filter((t) => includeDeleted || !t.deleted)
      .sort((a, b) => {
        if (Boolean(a.done) !== Boolean(b.done)) return a.done ? 1 : -1;
        if ((b.priority || 0) !== (a.priority || 0)) return (b.priority || 0) - (a.priority || 0);
        return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
      });
  }

  getConflicts() {
    return Object.values(this._state.conflicts).map(clone);
  }

  getPendingMutations() {
    return clone(this._state.pendingMutations);
  }

  createTodo({ title, priority = 1, done = false, id = generateUuid() }) {
    const cleanTitle = String(title || '').trim();
    if (!cleanTitle) {
      return { ok: false, error: '待办标题不能为空' };
    }
    const activeCount = this.getVisibleTodos().length;
    if (activeCount >= TODO_STORE_MAX_ITEMS) {
      return { ok: false, error: `最多保存 ${TODO_STORE_MAX_ITEMS} 条待办` };
    }
    const now = this._now();
    const mutation = {
      operationId: generateUuid(),
      todoId: id,
      type: 'create',
      payload: {
        title: cleanTitle,
        done: Boolean(done),
        priority: Number(priority)
      },
      baseVersion: 0,
      baseValues: {},
      createdAt: now
    };
    this._state.pendingMutations.push(mutation);
    this._persist();
    return { ok: true, id, mutation: clone(mutation) };
  }

  patchTodo(todoId, patch) {
    const allowed = {};
    if (patch.title !== undefined) {
      const t = String(patch.title).trim();
      if (!t) return { ok: false, error: '待办标题不能为空' };
      allowed.title = t;
    }
    if (patch.done !== undefined) allowed.done = Boolean(patch.done);
    if (patch.priority !== undefined) allowed.priority = Number(patch.priority);

    const keys = Object.keys(allowed);
    if (keys.length === 0) return { ok: false, error: '无有效修改字段' };

    const now = this._now();
    // Offline coalescing: check existing unsent mutations for this todoId
    const existingIdx = this._state.pendingMutations.findIndex(
      (m) => m.todoId === todoId && !m.inFlight
    );

    if (existingIdx !== -1) {
      const existing = this._state.pendingMutations[existingIdx];
      if (existing.type === 'create') {
        existing.payload = { ...existing.payload, ...allowed };
        existing.createdAt = now;
        this._persist();
        return { ok: true, coalesced: 'create+patch', mutation: clone(existing) };
      }
      if (existing.type === 'patch') {
        const confirmed = this._state.confirmedTodos[todoId] || {};
        // Preserve original immutable baseValues for already-touched keys; record baseValue for new keys
        const nextBaseValues = { ...existing.baseValues };
        for (let i = 0; i < keys.length; i += 1) {
          const k = keys[i];
          if (!(k in nextBaseValues)) {
            nextBaseValues[k] = confirmed[k];
          }
        }
        existing.payload = { ...existing.payload, ...allowed };
        existing.baseValues = nextBaseValues;
        existing.createdAt = now;
        this._persist();
        return { ok: true, coalesced: 'patch+patch', mutation: clone(existing) };
      }
    }

    const confirmed = this._state.confirmedTodos[todoId];
    if (!confirmed) {
      // Check if an in-flight create exists
      const hasInFlight = this._state.pendingMutations.some((m) => m.todoId === todoId);
      if (!hasInFlight) {
        return { ok: false, error: '待办不存在' };
      }
    }

    const baseValues = {};
    for (let i = 0; i < keys.length; i += 1) {
      const k = keys[i];
      baseValues[k] = confirmed ? confirmed[k] : undefined;
    }

    const mutation = {
      operationId: generateUuid(),
      todoId,
      type: 'patch',
      payload: allowed,
      baseVersion: confirmed ? confirmed.version : 0,
      baseValues,
      createdAt: now
    };
    this._state.pendingMutations.push(mutation);
    this._persist();
    return { ok: true, mutation: clone(mutation) };
  }

  deleteTodo(todoId) {
    const now = this._now();
    // Coalesce create + delete locally if create is not in flight
    const createIdx = this._state.pendingMutations.findIndex(
      (m) => m.todoId === todoId && m.type === 'create' && !m.inFlight
    );
    if (createIdx !== -1 && !this._state.confirmedTodos[todoId]) {
      this._state.pendingMutations = this._state.pendingMutations.filter((m) => m.todoId !== todoId);
      delete this._state.conflicts[todoId];
      this._persist();
      return { ok: true, coalesced: 'create+delete' };
    }

    // Remove unsent patches for this todoId since delete supersedes them
    this._state.pendingMutations = this._state.pendingMutations.filter(
      (m) => !(m.todoId === todoId && m.type === 'patch' && !m.inFlight)
    );

    const confirmed = this._state.confirmedTodos[todoId];
    const mutation = {
      operationId: generateUuid(),
      todoId,
      type: 'delete',
      payload: { deleted: true },
      baseVersion: confirmed ? confirmed.version : 0,
      baseValues: confirmed
        ? { title: confirmed.title, done: confirmed.done, priority: confirmed.priority, deleted: confirmed.deleted }
        : {},
      createdAt: now
    };
    this._state.pendingMutations.push(mutation);
    this._persist();
    return { ok: true, mutation: clone(mutation) };
  }

  /**
   * Monotonic dashboard snapshot merge: only update confirmedTodos when incoming.version >= existing.version.
   */
  applyServerTodos(serverList) {
    if (!Array.isArray(serverList)) return;
    let changed = false;
    for (let i = 0; i < serverList.length; i += 1) {
      const incoming = serverList[i];
      if (!incoming || !incoming.id) continue;
      const existing = this._state.confirmedTodos[incoming.id];
      if (!existing || Number(incoming.version) >= Number(existing.version)) {
        this._state.confirmedTodos[incoming.id] = clone(incoming);
        changed = true;
      }
    }
    if (changed) {
      this._persist();
    }
  }

  markMutationInFlight(operationId, inFlight) {
    const m = this._state.pendingMutations.find((item) => item.operationId === operationId);
    if (m) {
      m.inFlight = Boolean(inFlight);
    }
  }

  /**
   * Commit a confirmed server entity for an acknowledged mutation, remove the mutation,
   * and rebase all subsequent queued mutations for the same todoId to the new server version.
   */
  ackMutation(operationId, serverTodo) {
    const idx = this._state.pendingMutations.findIndex((m) => m.operationId === operationId);
    let todoId = serverTodo ? serverTodo.id : null;
    if (idx !== -1) {
      todoId = this._state.pendingMutations[idx].todoId;
      this._state.pendingMutations.splice(idx, 1);
    }
    if (serverTodo && serverTodo.id) {
      const existing = this._state.confirmedTodos[serverTodo.id];
      if (!existing || Number(serverTodo.version) >= Number(existing.version)) {
        this._state.confirmedTodos[serverTodo.id] = clone(serverTodo);
      }
    }
    if (todoId && serverTodo && Number.isFinite(Number(serverTodo.version))) {
      for (let i = 0; i < this._state.pendingMutations.length; i += 1) {
        const next = this._state.pendingMutations[i];
        if (next.todoId === todoId) {
          next.baseVersion = serverTodo.version;
        }
      }
      delete this._state.conflicts[todoId];
    }
    this._persist();
  }

  /**
   * Auto-rebase a non-overlapping patch mutation onto a newer serverTodo version.
   */
  rebaseMutation(operationId, serverTodo) {
    const m = this._state.pendingMutations.find((item) => item.operationId === operationId);
    if (!m) return null;
    if (serverTodo && serverTodo.id) {
      const existing = this._state.confirmedTodos[serverTodo.id];
      if (!existing || Number(serverTodo.version) >= Number(existing.version)) {
        this._state.confirmedTodos[serverTodo.id] = clone(serverTodo);
      }
      m.baseVersion = serverTodo.version;
    }
    m.operationId = generateUuid();
    m.inFlight = false;
    this._persist();
    return clone(m);
  }

  /**
   * Persist an unresolvable conflict (overlapping field edits or remote deletion)
   * so it survives restarts and lets the user decide in Agenda view.
   */
  recordConflict(operationId, serverTodo, reason = 'field_conflict') {
    const idx = this._state.pendingMutations.findIndex((m) => m.operationId === operationId);
    if (idx === -1) return null;
    const mut = this._state.pendingMutations[idx];
    const confirmed = this._state.confirmedTodos[mut.todoId] || {};
    const localCandidate = {
      title: mut.payload.title !== undefined ? mut.payload.title : confirmed.title,
      done: mut.payload.done !== undefined ? mut.payload.done : confirmed.done,
      priority: mut.payload.priority !== undefined ? mut.payload.priority : confirmed.priority,
      deleted: mut.type === 'delete' ? true : Boolean(confirmed.deleted)
    };

    if (serverTodo && serverTodo.id) {
      const existing = this._state.confirmedTodos[serverTodo.id];
      if (!existing || Number(serverTodo.version) >= Number(existing.version)) {
        this._state.confirmedTodos[serverTodo.id] = clone(serverTodo);
      }
    }

    // Remove the failed mutation so queue does not deadlock; candidate is safely persisted in conflicts
    this._state.pendingMutations.splice(idx, 1);
    const conflict = {
      todoId: mut.todoId,
      reason: serverTodo && serverTodo.deleted ? 'remote_deleted' : reason,
      mutationType: mut.type,
      localCandidate,
      serverSnapshot: clone(serverTodo),
      detectedAt: this._now()
    };
    this._state.conflicts[mut.todoId] = conflict;
    this._persist();
    return clone(conflict);
  }

  /**
   * Resolve a persisted conflict:
   * - 'use_server': accept serverSnapshot and clear conflict
   * - 'keep_local': if server deleted, recreate as a new todo; else queue a patch against serverSnapshot.version
   */
  resolveConflict(todoId, strategy) {
    const conflict = this._state.conflicts[todoId];
    if (!conflict) return { ok: false, error: '冲突记录不存在' };

    delete this._state.conflicts[todoId];
    if (strategy === 'use_server') {
      if (conflict.serverSnapshot) {
        this._state.confirmedTodos[todoId] = clone(conflict.serverSnapshot);
      }
      this._state.pendingMutations = this._state.pendingMutations.filter((m) => m.todoId !== todoId);
      this._persist();
      return { ok: true, strategy };
    }

    if (strategy === 'keep_local') {
      const server = conflict.serverSnapshot || {};
      const local = conflict.localCandidate || {};
      if (server.deleted) {
        // Recreate with new UUID to avoid tombstone collision
        const newId = generateUuid();
        this._state.pendingMutations.push({
          operationId: generateUuid(),
          todoId: newId,
          type: 'create',
          payload: {
            title: local.title || server.title || '未命名待办',
            done: Boolean(local.done),
            priority: Number(local.priority ?? 1)
          },
          baseVersion: 0,
          baseValues: {},
          createdAt: this._now()
        });
      } else if (local.deleted) {
        this._state.pendingMutations.push({
          operationId: generateUuid(),
          todoId,
          type: 'delete',
          payload: { deleted: true },
          baseVersion: server.version || 0,
          baseValues: { title: server.title, done: server.done, priority: server.priority, deleted: false },
          createdAt: this._now()
        });
      } else {
        this._state.pendingMutations.push({
          operationId: generateUuid(),
          todoId,
          type: 'patch',
          payload: {
            title: local.title,
            done: Boolean(local.done),
            priority: Number(local.priority ?? 1)
          },
          baseVersion: server.version || 0,
          baseValues: { title: server.title, done: server.done, priority: server.priority },
          createdAt: this._now()
        });
      }
      this._persist();
      return { ok: true, strategy };
    }

    return { ok: false, error: `未知冲突策略: ${strategy}` };
  }
}
