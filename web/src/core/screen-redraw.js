/**
 * Experimental Web-layer full-screen black/white redraw helper.
 * Explicitly non-hardware (does not invoke proprietary EPD HAL).
 * - Auto periodic redraw is OFF by default.
 * - Manual trigger is allowed anytime in ACTIVE foreground state.
 * - Auto trigger runs ONLY in ACTIVE state when idle >= 15s.
 * - Strictly cancellable on NIGHT_* / BACKGROUND / visibilitychange / dispose.
 * - 1500ms normal-scheduling recovery timeout guarantees overlay never stays stuck.
 */
export class ScreenRedrawController {
  constructor({
    getRuntimeState = () => 'ACTIVE',
    onOverlayPhase = () => {},
    blackMs = 250,
    whiteMs = 250,
    recoveryTimeoutMs = 1500,
    idleThresholdMs = 15000,
    nowProvider = () => Date.now()
  } = {}) {
    this._getRuntimeState = getRuntimeState;
    this._onOverlayPhase = onOverlayPhase;
    this._blackMs = blackMs;
    this._whiteMs = whiteMs;
    this._recoveryTimeoutMs = recoveryTimeoutMs;
    this._idleThresholdMs = idleThresholdMs;
    this._now = nowProvider;

    this._autoEnabled = false;
    this._lastInteractionMs = this._now();
    this._activeJob = null;
    this._disposed = false;
  }

  setAutoEnabled(enabled) {
    this._autoEnabled = Boolean(enabled);
  }

  isAutoEnabled() {
    return this._autoEnabled;
  }

  isRunning() {
    return this._activeJob !== null;
  }

  recordUserInteraction() {
    this._lastInteractionMs = this._now();
  }

  onRuntimeStateChanged(state) {
    if (state !== 'ACTIVE') {
      this.cancel();
    }
  }

  /**
   * Manual redraw trigger — always allowed in ACTIVE state (not blocked by idle threshold).
   */
  triggerManual() {
    if (this._disposed) return false;
    if (this._getRuntimeState() !== 'ACTIVE') return false;
    return this._startJob();
  }

  /**
   * Auto periodic redraw trigger — only when autoEnabled, ACTIVE, and idle >= 15s.
   */
  triggerAutoIfIdle() {
    if (this._disposed || !this._autoEnabled) return false;
    if (this._getRuntimeState() !== 'ACTIVE') return false;
    if (this._now() - this._lastInteractionMs < this._idleThresholdMs) return false;
    return this._startJob();
  }

  cancel() {
    if (!this._activeJob) return;
    const job = this._activeJob;
    job.cancelled = true;
    for (let i = 0; i < job.timers.length; i += 1) {
      clearTimeout(job.timers[i]);
    }
    job.timers = [];
    this._activeJob = null;
    this._onOverlayPhase('hidden');
  }

  dispose() {
    this._disposed = true;
    this.cancel();
  }

  _startJob() {
    if (this._activeJob) {
      return false; // mutex: do not overlap redraws
    }
    const job = { cancelled: false, timers: [] };
    this._activeJob = job;

    // Hard recovery guard under normal main-thread scheduling
    const guardTimer = setTimeout(() => {
      if (!job.cancelled && this._activeJob === job) {
        this.cancel();
      }
    }, this._recoveryTimeoutMs);
    job.timers.push(guardTimer);

    // Phase 1: full black frame
    this._onOverlayPhase('black');

    const t1 = setTimeout(() => {
      if (job.cancelled || this._disposed || this._getRuntimeState() !== 'ACTIVE') {
        this.cancel();
        return;
      }
      // Phase 2: full white frame
      this._onOverlayPhase('white');

      const t2 = setTimeout(() => {
        if (job.cancelled) return;
        this.cancel();
      }, this._whiteMs);
      job.timers.push(t2);
    }, this._blackMs);
    job.timers.push(t1);

    return true;
  }
}
