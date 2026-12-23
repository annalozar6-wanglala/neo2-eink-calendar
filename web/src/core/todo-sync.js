export const BACKOFF_SCHEDULE_MS = [30000, 120000, 600000]; // 30s -> 2m -> 10m

/**
 * Determine whether a 409/412 conflict can be auto-rebased via three-way merge:
 * True ONLY when mutation is a patch, serverTodo is NOT deleted, and every field
 * modified by local mutation still matches mutation.baseValues on serverTodo.
 */
export function canAutoRebaseMutation(mutation, serverTodo) {
  if (!mutation || !serverTodo) return false;
  if (mutation.type !== 'patch') return false;
  if (serverTodo.deleted) return false;
  const baseValues = mutation.baseValues || {};
  const keys = Object.keys(mutation.payload || {});
  if (keys.length === 0) return false;
  for (let i = 0; i < keys.length; i += 1) {
    const k = keys[i];
    if (serverTodo[k] !== baseValues[k]) {
      return false;
    }
  }
  return true;
}

export class TodoSyncEngine {
  constructor({ store, apiClient, onStatusChange = null, maxRebaseRetries = 2 } = {}) {
    this._store = store;
    this._api = apiClient;
    this._onStatusChange = onStatusChange;
    this._maxRebaseRetries = maxRebaseRetries;
    this._inFlightIds = new Set();
    this._pausedAuth = false;
    this._failureCount = 0;
    this._nextRetryAtMs = 0;
    this._syncing = false;
  }

  getStatus() {
    return {
      pausedAuth: this._pausedAuth,
      failureCount: this._failureCount,
      nextRetryAtMs: this._nextRetryAtMs,
      pendingCount: this._store.getPendingMutations().length,
      conflictCount: this._store.getConflicts().length,
      syncing: this._syncing
    };
  }

  resumeAfterAuthUpdate() {
    this._pausedAuth = false;
    this._failureCount = 0;
    this._nextRetryAtMs = 0;
    this._emitStatus();
  }

  _emitStatus() {
    if (typeof this._onStatusChange === 'function') {
      this._onStatusChange(this.getStatus());
    }
  }

  /**
   * Flush pending mutations strictly FIFO per todoId (never more than 1 in-flight request per todoId).
   */
  async flush({ nowMs = Date.now(), ignoreBackoff = false } = {}) {
    if (this._pausedAuth) return { status: 'paused_auth' };
    if (!ignoreBackoff && this._nextRetryAtMs > nowMs) {
      return { status: 'backoff', retryAtMs: this._nextRetryAtMs };
    }
    if (!this._api || !this._api.isConfigured()) {
      return { status: 'offline_local' };
    }
    if (this._syncing) {
      return { status: 'already_syncing' };
    }

    this._syncing = true;
    this._emitStatus();
    let processed = 0;

    try {
      while (!this._pausedAuth) {
        const pending = this._store.getPendingMutations();
        // Pick the earliest mutation whose todoId has no in-flight request
        const next = pending.find((m) => !this._inFlightIds.has(m.todoId));
        if (!next) break;

        const outcome = await this._sendSingleMutation(next, 0, nowMs);
        processed += 1;
        if (outcome === 'network_error' || outcome === 'auth_error') {
          break;
        }
      }
      if (!this._pausedAuth && this._failureCount === 0) {
        return { status: 'ok', processed };
      }
      return {
        status: this._pausedAuth ? 'paused_auth' : 'backoff',
        processed,
        retryAtMs: this._nextRetryAtMs
      };
    } finally {
      this._syncing = false;
      this._emitStatus();
    }
  }

  async _sendSingleMutation(mutation, rebaseAttempt, nowMs) {
    this._inFlightIds.add(mutation.todoId);
    this._store.markMutationInFlight(mutation.operationId, true);

    try {
      const headers = {
        'X-Operation-Id': mutation.operationId
      };
      let method;
      let path;
      let body = null;

      if (mutation.type === 'create') {
        method = 'POST';
        path = '/api/v1/todos';
        body = {
          id: mutation.todoId,
          title: mutation.payload.title,
          done: Boolean(mutation.payload.done),
          priority: Number(mutation.payload.priority ?? 1)
        };
      } else if (mutation.type === 'patch') {
        method = 'PATCH';
        path = `/api/v1/todos/${encodeURIComponent(mutation.todoId)}`;
        headers['If-Match'] = `"${mutation.baseVersion}"`;
        body = { ...mutation.payload };
      } else if (mutation.type === 'delete') {
        method = 'DELETE';
        path = `/api/v1/todos/${encodeURIComponent(mutation.todoId)}`;
        headers['If-Match'] = `"${mutation.baseVersion}"`;
      } else {
        return 'unknown_type';
      }

      const res = await this._api.requestJson(method, path, { body, headers });

      if (res.ok) {
        this._failureCount = 0;
        this._nextRetryAtMs = 0;
        this._store.ackMutation(mutation.operationId, res.data);
        return 'acked';
      }

      if (res.status === 401 || res.status === 403) {
        this._pausedAuth = true;
        this._store.markMutationInFlight(mutation.operationId, false);
        return 'auth_error';
      }

      if (res.status === 409 || res.status === 412) {
        const conflictBody = res.data || {};
        const serverTodo = conflictBody.serverTodo;
        if (rebaseAttempt < this._maxRebaseRetries && canAutoRebaseMutation(mutation, serverTodo)) {
          const rebased = this._store.rebaseMutation(mutation.operationId, serverTodo);
          this._inFlightIds.delete(mutation.todoId);
          if (rebased) {
            return await this._sendSingleMutation(rebased, rebaseAttempt + 1, nowMs);
          }
        }
        this._store.recordConflict(
          mutation.operationId,
          serverTodo || { id: mutation.todoId, version: mutation.baseVersion, deleted: false },
          conflictBody.reason || `http_${res.status}`
        );
        this._failureCount = 0;
        this._nextRetryAtMs = 0;
        return 'conflict';
      }

      // 5xx or network error -> backoff
      this._recordNetworkFailure(mutation.operationId, nowMs);
      return 'network_error';
    } catch {
      this._recordNetworkFailure(mutation.operationId, nowMs);
      return 'network_error';
    } finally {
      this._inFlightIds.delete(mutation.todoId);
    }
  }

  _recordNetworkFailure(operationId, nowMs) {
    this._store.markMutationInFlight(operationId, false);
    const idx = Math.min(this._failureCount, BACKOFF_SCHEDULE_MS.length - 1);
    const delay = BACKOFF_SCHEDULE_MS[idx];
    this._failureCount += 1;
    this._nextRetryAtMs = nowMs + delay;
  }
}
