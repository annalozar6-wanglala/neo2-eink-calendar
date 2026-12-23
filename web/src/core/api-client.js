import { generateUuid } from './todo-store.js';

const SESSION_TOKEN_KEY = 'neo2_preview_session_token';
const PROXY_TIMEOUT_MS = 10000;
const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

function decodeBase64ToUint8Array(base64) {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export class ApiClient {
  constructor({ bridge, fetchFn = typeof fetch === 'function' ? fetch.bind(globalThis) : null } = {}) {
    this._bridge = bridge;
    this._fetch = fetchFn;
    this._baseUrl = '';
    this._memoryToken = '';
    this._pendingProxy = new Map();
    this._activeBlobUrls = new Set();

    if (typeof globalThis !== 'undefined') {
      globalThis.__neoOnProxyResponse = (resJson) => this._handleProxyResponse(resJson);
    }
  }

  configureBrowserBackend(baseUrl, sessionToken = '') {
    this._baseUrl = String(baseUrl || '').trim().replace(/\/+$/, '');
    this._memoryToken = String(sessionToken || '');
    try {
      if (typeof sessionStorage !== 'undefined') {
        if (this._memoryToken) {
          sessionStorage.setItem(SESSION_TOKEN_KEY, this._memoryToken);
        } else {
          sessionStorage.removeItem(SESSION_TOKEN_KEY);
        }
      }
    } catch {
      // sessionStorage may be unavailable
    }
  }

  getBrowserToken() {
    if (this._memoryToken) return this._memoryToken;
    try {
      if (typeof sessionStorage !== 'undefined') {
        return sessionStorage.getItem(SESSION_TOKEN_KEY) || '';
      }
    } catch {
      return '';
    }
    return '';
  }

  isConfigured() {
    if (this._bridge && this._bridge.isNativeShell()) {
      const status = this._bridge.getBackendStatus();
      return Boolean(status && status.baseUrl && status.baseUrl.startsWith('https://'));
    }
    return Boolean(this._baseUrl);
  }

  async requestJson(method, path, { body = null, headers = {} } = {}) {
    if (!String(path).startsWith('/api/v1/')) {
      throw new Error('Backend API path must start with /api/v1/');
    }

    if (this._bridge && this._bridge.isNativeShell()) {
      const res = await this._proxyRequest(method, path, body ? JSON.stringify(body) : '', headers, 'json');
      let data = null;
      if (res.bodyText) {
        try {
          data = JSON.parse(res.bodyText);
        } catch {
          data = null;
        }
      }
      return { ok: Boolean(res.ok), status: Number(res.status || 0), data, error: res.errorMessage || null };
    }

    if (!this._baseUrl || !this._fetch) {
      return { ok: false, status: 0, data: null, error: 'Backend not configured' };
    }

    const reqHeaders = { ...headers };
    if (body !== null) {
      reqHeaders['Content-Type'] = 'application/json';
    }
    const token = this.getBrowserToken();
    if (token) {
      reqHeaders.Authorization = `Bearer ${token}`;
    }

    const res = await this._fetch(`${this._baseUrl}${path}`, {
      method,
      headers: reqHeaders,
      body: body !== null ? JSON.stringify(body) : undefined
    });

    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    return { ok: res.ok, status: res.status, data };
  }

  async fetchAuthenticatedImageUrl(path) {
    if (!String(path).startsWith('/api/v1/')) {
      throw new Error('Image path must start with /api/v1/');
    }

    let blob;
    if (this._bridge && this._bridge.isNativeShell()) {
      const res = await this._proxyRequest('GET', path, '', {}, 'binary');
      if (!res.ok || !res.bodyBase64) {
        throw new Error(res.errorMessage || `Image proxy failed (${res.status})`);
      }
      const mime = String(res.contentType || '').split(';')[0].trim().toLowerCase();
      if (!ALLOWED_IMAGE_MIMES.has(mime)) {
        throw new Error(`Unsupported image MIME: ${mime}`);
      }
      const bytes = decodeBase64ToUint8Array(res.bodyBase64);
      if (bytes.byteLength > MAX_IMAGE_BYTES) {
        throw new Error('Image exceeds 2MB safety cap');
      }
      blob = new Blob([bytes], { type: mime });
    } else {
      if (!this._baseUrl || !this._fetch) {
        throw new Error('Backend not configured');
      }
      const token = this.getBrowserToken();
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await this._fetch(`${this._baseUrl}${path}`, { method: 'GET', headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const mime = String(res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (!ALLOWED_IMAGE_MIMES.has(mime)) {
        throw new Error(`Unsupported image MIME: ${mime}`);
      }
      blob = await res.blob();
      if (blob.size > MAX_IMAGE_BYTES) {
        throw new Error('Image exceeds 2MB safety cap');
      }
    }

    const url = URL.createObjectURL(blob);
    this._activeBlobUrls.add(url);
    return url;
  }

  revokeImageUrl(url) {
    if (url && this._activeBlobUrls.has(url)) {
      URL.revokeObjectURL(url);
      this._activeBlobUrls.delete(url);
    }
  }

  revokeAllImageUrls() {
    this._activeBlobUrls.forEach((url) => URL.revokeObjectURL(url));
    this._activeBlobUrls.clear();
  }

  _proxyRequest(method, path, bodyJson, headers, responseType) {
    return new Promise((resolve, reject) => {
      const requestId = generateUuid();
      const timer = setTimeout(() => {
        this._pendingProxy.delete(requestId);
        reject(new Error('Native proxy request timed out'));
      }, PROXY_TIMEOUT_MS);

      this._pendingProxy.set(requestId, { resolve, reject, timer });
      try {
        this._bridge.proxyBackendRequest(
          requestId,
          method,
          path,
          bodyJson || '',
          JSON.stringify(headers || {}),
          responseType
        );
      } catch (err) {
        clearTimeout(timer);
        this._pendingProxy.delete(requestId);
        reject(err);
      }
    });
  }

  _handleProxyResponse(resJson) {
    let parsed;
    try {
      parsed = typeof resJson === 'string' ? JSON.parse(resJson) : resJson;
    } catch {
      return;
    }
    if (!parsed || !parsed.requestId) return;
    const entry = this._pendingProxy.get(parsed.requestId);
    if (!entry) return;
    clearTimeout(entry.timer);
    this._pendingProxy.delete(parsed.requestId);
    entry.resolve(parsed);
  }
}
