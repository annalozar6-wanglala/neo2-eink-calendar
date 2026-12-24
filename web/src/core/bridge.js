const DEFAULT_CAPABILITIES = Object.freeze({
  isNativeShell: false,
  appVersion: 'web-preview-1.0.0',
  androidSdk: 0,
  webViewPackage: 'browser',
  webViewVersion: typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown',
  capabilities: {
    brightness: false,
    tts: false,
    orientationLock: false,
    frontlight: false
  }
});

function safeJsonParse(raw, fallback) {
  if (!raw || typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export class NeoBridgeAdapter {
  constructor(win = typeof window !== 'undefined' ? window : globalThis) {
    this._win = win;
    this._tickListeners = new Set();
    this._stateListeners = new Set();
    this._runtimeState = {
      state: this._deriveBrowserVisibilityState(),
      updatedAtMs: Date.now()
    };
    this._mockNightPolicy = { mode: 'release', start: '23:00', end: '07:00', dimLevel: 0.08 };
    this._mockKeepScreenOnMode = 'daytime';
    this._visibilityHandler = null;
    this._bindGlobalCallbacks();
  }

  _rawBridge() {
    return this._win && this._win.NeoBridge ? this._win.NeoBridge : null;
  }

  isNativeShell() {
    const cap = this.getCapabilities();
    return Boolean(cap && cap.isNativeShell);
  }

  getCapabilities() {
    const raw = this._rawBridge();
    if (raw && typeof raw.getCapabilities === 'function') {
      const parsed = safeJsonParse(raw.getCapabilities(), null);
      if (parsed) return parsed;
    }
    return {
      ...DEFAULT_CAPABILITIES,
      webViewVersion: typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown'
    };
  }

  getBatteryInfo() {
    const raw = this._rawBridge();
    if (raw && typeof raw.getBatteryInfo === 'function') {
      const parsed = safeJsonParse(raw.getBatteryInfo(), null);
      if (parsed && parsed.level !== null && parsed.level !== undefined && Number.isFinite(Number(parsed.level))) {
        return { level: Math.round(Number(parsed.level)), charging: Boolean(parsed.charging), supported: true };
      }
    }
    return { level: null, charging: false, supported: false };
  }

  getRuntimeState() {
    const raw = this._rawBridge();
    if (raw && typeof raw.getRuntimeState === 'function') {
      const parsed = safeJsonParse(raw.getRuntimeState(), null);
      if (parsed && parsed.state) {
        this._runtimeState = parsed;
        return parsed;
      }
    }
    return { ...this._runtimeState };
  }

  setScreenBrightness(value) {
    const raw = this._rawBridge();
    if (!raw || typeof raw.setScreenBrightness !== 'function') return false;
    return Boolean(raw.setScreenBrightness(value));
  }

  setOrientationMode(mode) {
    const raw = this._rawBridge();
    if (!raw || typeof raw.setOrientationMode !== 'function') return false;
    return Boolean(raw.setOrientationMode(String(mode)));
  }

  getOrientationMode() {
    const raw = this._rawBridge();
    if (raw && typeof raw.getOrientationMode === 'function') {
      const m = String(raw.getOrientationMode() || 'auto');
      if (m === 'portrait' || m === 'landscape' || m === 'auto') return m;
    }
    const caps = this.getCapabilities();
    if (caps && (caps.orientationMode === 'portrait' || caps.orientationMode === 'landscape')) {
      return caps.orientationMode;
    }
    return 'auto';
  }

  setNightPolicy(policy) {
    const raw = this._rawBridge();
    if (raw && typeof raw.setNightPolicy === 'function') {
      return Boolean(raw.setNightPolicy(JSON.stringify(policy)));
    }
    this._mockNightPolicy = { ...this._mockNightPolicy, ...policy };
    return true;
  }

  getNightPolicy() {
    const raw = this._rawBridge();
    if (raw && typeof raw.getNightPolicy === 'function') {
      return safeJsonParse(raw.getNightPolicy(), this._mockNightPolicy);
    }
    return { ...this._mockNightPolicy };
  }

  setKeepScreenOnMode(mode) {
    const raw = this._rawBridge();
    if (raw && typeof raw.setKeepScreenOnMode === 'function') {
      return Boolean(raw.setKeepScreenOnMode(String(mode)));
    }
    if (mode === 'daytime' || mode === 'charging_only' || mode === 'never') {
      this._mockKeepScreenOnMode = mode;
      return true;
    }
    return false;
  }

  getKeepScreenOnMode() {
    const raw = this._rawBridge();
    if (raw && typeof raw.getKeepScreenOnMode === 'function') {
      const m = String(raw.getKeepScreenOnMode() || 'daytime');
      if (m === 'daytime' || m === 'charging_only' || m === 'never') return m;
    }
    return this._mockKeepScreenOnMode;
  }

  getPowerDiagnostics() {
    const raw = this._rawBridge();
    if (!raw || typeof raw.getPowerDiagnostics !== 'function') return null;
    return safeJsonParse(raw.getPowerDiagnostics(), null);
  }

  configureBackend(httpsBaseUrl, tokenOrEmpty) {
    const raw = this._rawBridge();
    if (!raw || typeof raw.configureBackend !== 'function') return false;
    return Boolean(raw.configureBackend(String(httpsBaseUrl || ''), String(tokenOrEmpty || '')));
  }

  getBackendStatus() {
    const raw = this._rawBridge();
    if (raw && typeof raw.getBackendStatus === 'function') {
      return safeJsonParse(raw.getBackendStatus(), { baseUrl: '', hasToken: false });
    }
    return { baseUrl: '', hasToken: false };
  }

  clearBackendCredentials() {
    const raw = this._rawBridge();
    if (!raw || typeof raw.clearBackendCredentials !== 'function') return false;
    return Boolean(raw.clearBackendCredentials());
  }

  proxyBackendRequest(requestId, method, path, bodyJson, headersJson, responseType) {
    const raw = this._rawBridge();
    if (!raw || typeof raw.proxyBackendRequest !== 'function') {
      throw new Error('Native proxyBackendRequest is unavailable in browser mode');
    }
    raw.proxyBackendRequest(requestId, method, path, bodyJson, headersJson, responseType);
  }

  speak(text) {
    const raw = this._rawBridge();
    if (!raw || typeof raw.speak !== 'function') return false;
    const clipped = String(text || '').slice(0, 80);
    return Boolean(raw.speak(clipped));
  }

  onTimeTick(listener) {
    this._tickListeners.add(listener);
    return () => this._tickListeners.delete(listener);
  }

  onRuntimeStateChange(listener) {
    this._stateListeners.add(listener);
    return () => this._stateListeners.delete(listener);
  }

  _deriveBrowserVisibilityState() {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      return 'BACKGROUND';
    }
    return 'ACTIVE';
  }

  _bindGlobalCallbacks() {
    if (!this._win) return;
    this._win.__neoOnTimeTick = (epochMs) => {
      const ts = Number(epochMs);
      this._tickListeners.forEach((fn) => fn(Number.isFinite(ts) ? ts : Date.now()));
    };
    this._win.__neoOnRuntimeStateChange = (stateJson) => {
      const parsed = typeof stateJson === 'string' ? safeJsonParse(stateJson, null) : stateJson;
      if (!parsed || !parsed.state) return;
      this._runtimeState = parsed;
      this._stateListeners.forEach((fn) => fn({ ...parsed }));
    };

    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      this._visibilityHandler = () => {
        if (this.isNativeShell()) return; // native shell owns runtime state
        const nextState = {
          state: this._deriveBrowserVisibilityState(),
          updatedAtMs: Date.now()
        };
        this._runtimeState = nextState;
        this._stateListeners.forEach((fn) => fn({ ...nextState }));
      };
      document.addEventListener('visibilitychange', this._visibilityHandler);
    }
  }

  dispose() {
    if (this._visibilityHandler && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this._visibilityHandler);
      this._visibilityHandler = null;
    }
    this._tickListeners.clear();
    this._stateListeners.clear();
  }
}
