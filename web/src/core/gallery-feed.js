const GALLERY_CACHE_KEY = 'neo2_daily_gallery_v2';
const GALLERY_TTL_MS = 30 * 60 * 1000;
const GALLERY_TIMEOUT_MS = 28000;
const CDN_REPO_PREFIXES = [
  'https://cdn.jsdelivr.net/gh/annalozar6-wanglala/neo2-eink-calendar@',
  'https://fastly.jsdelivr.net/gh/annalozar6-wanglala/neo2-eink-calendar@'
];

export function pushGalleryDiag(msg) {
  try {
    if (typeof window === 'undefined') return;
    if (!Array.isArray(window.__neoGalleryDiag)) {
      window.__neoGalleryDiag = [];
    }
    const d = new Date();
    const ts = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
    window.__neoGalleryDiag.push(`${ts} ${msg}`);
    if (window.__neoGalleryDiag.length > 30) {
      window.__neoGalleryDiag.shift();
    }
  } catch {
    // ignore
  }
}

function isFileProtocol() {
  try {
    return typeof window !== 'undefined' && Boolean(window.location) && window.location.protocol === 'file:';
  } catch {
    return true;
  }
}

export class DailyGalleryService {
  constructor({
    storage = null,
    fetchFn = typeof fetch === 'function' ? fetch.bind(globalThis) : null,
    nowProvider = () => Date.now(),
    onUpdate = null
  } = {}) {
    this._storage = storage;
    this._fetch = fetchFn;
    this._now = nowProvider;
    this._onUpdate = onUpdate;
    this._items = [];
    this._fetchedAtMs = 0;
    this._cachedDate = '';
    this._loading = false;
    this._destroyed = false;
    this._inFlightPromise = null;
    this._inFlightDateStr = '';
    this._inFlightForce = false;
    this._requestSeq = 0;
    this._pendingRequest = null;
    this._pendingFollowUpPromise = null;
    this._loadCache();
  }

  destroy() {
    this._destroyed = true;
    this._onUpdate = null;
    this._requestSeq += 1;
    this._pendingRequest = null;
    this._inFlightPromise = null;
    this._inFlightDateStr = '';
    this._inFlightForce = false;
    this._pendingFollowUpPromise = null;
  }

  getSnapshot() {
    return {
      items: this._items.slice(),
      loading: this._loading,
      fetchedAtMs: this._fetchedAtMs,
      cachedDate: this._cachedDate
    };
  }

  async refresh({ force = false, dateStr = '' } = {}) {
    if (this._destroyed || !this._fetch) return this.getSnapshot();
    const normDate = String(dateStr || '');
    const wantForce = Boolean(force);

    if (this._inFlightPromise) {
      if (normDate === this._inFlightDateStr && (!wantForce || this._inFlightForce)) {
        return this._inFlightPromise;
      }
      if (!this._pendingRequest) {
        this._pendingRequest = { force: wantForce, dateStr: normDate };
      } else {
        this._pendingRequest = {
          force: this._pendingRequest.force || wantForce,
          dateStr: normDate || this._pendingRequest.dateStr
        };
      }
      if (!this._pendingFollowUpPromise) {
        const waitFlight = this._inFlightPromise;
        this._pendingFollowUpPromise = waitFlight.then(() => {
          this._pendingFollowUpPromise = null;
          if (this._destroyed) return this.getSnapshot();
          const nextReq = this._pendingRequest;
          this._pendingRequest = null;
          if (nextReq) {
            return this.refresh(nextReq);
          }
          if (this._loading) {
            this._loading = false;
            this._notify();
          }
          return this.getSnapshot();
        });
      }
      return this._pendingFollowUpPromise;
    }

    const now = this._now();
    const dateMatched = !normDate || this._cachedDate === normDate;
    if (!wantForce && dateMatched && this._items.length > 0 && (now - this._fetchedAtMs) < GALLERY_TTL_MS) {
      if (this._loading) {
        this._loading = false;
        this._notify();
      }
      return this.getSnapshot();
    }

    const seq = ++this._requestSeq;
    this._inFlightDateStr = normDate;
    this._inFlightForce = wantForce;

    const runPromise = (async () => {
      try {
        // 1. Primary: same-origin NativeFeedProxy / LAN preview server AI Daily Edition
        const localItems = await this._tryFetchPreviewGallery(wantForce);
        if (!this._destroyed && seq === this._requestSeq) {
          if (localItems && localItems.length > 0) {
            pushGalleryDiag(`feed proxy OK: ${localItems.length} items (inline=${Boolean(localItems[0].imageDataUrl)})`);
            this._items = localItems;
            this._fetchedAtMs = this._now();
            this._cachedDate = normDate || localItems[0].date || '';
            this._saveCache();
          } else {
            pushGalleryDiag('feed proxy empty/fail, trying direct CDN');
            // 2. Fallback: direct CORS jsDelivr CDN (for standalone browser hosting without proxy)
            const cdnItems = await this._tryFetchCdnDirect(normDate);
            if (!this._destroyed && seq === this._requestSeq) {
              if (cdnItems && cdnItems.length > 0) {
                pushGalleryDiag(`feed CDN direct OK: ${cdnItems.length} items (inline=${Boolean(cdnItems[0].imageDataUrl)})`);
                this._items = cdnItems;
                this._fetchedAtMs = this._now();
                this._cachedDate = normDate || cdnItems[0].date || '';
                this._saveCache();
              } else {
                pushGalleryDiag('feed CDN direct failed');
              }
            }
          }
        }
      } finally {
        if (seq === this._requestSeq) {
          this._inFlightPromise = null;
          this._inFlightDateStr = '';
          this._inFlightForce = false;
          if (!this._pendingRequest || this._destroyed) {
            this._loading = false;
            this._notify();
          }
        }
      }
      return this.getSnapshot();
    })();

    // Register in-flight promise BEFORE synchronous _notify() to prevent re-entrant duplicate fetches
    this._inFlightPromise = runPromise;
    this._loading = true;
    this._notify();
    return runPromise;
  }

  async _tryFetchPreviewGallery(force = false) {
    if (this._destroyed || isFileProtocol()) {
      return null;
    }
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), GALLERY_TIMEOUT_MS) : null;
    try {
      const endpoint = force ? '/api/preview/gallery?force=1' : '/api/preview/gallery';
      const res = await this._fetch(endpoint, { signal: ctrl ? ctrl.signal : undefined });
      if (!res || !res.ok) return null;
      const json = await res.json();
      if (json && Array.isArray(json.items) && json.items.length > 0) {
        return json.items;
      }
      return null;
    } catch {
      return null;
    } finally {
      if (timer !== null) clearTimeout(timer);
    }
  }

  async _tryFetchCdnDirect(dateStr) {
    if (this._destroyed || isFileProtocol()) {
      return null;
    }
    const refs = /^\d{4}-\d{2}-\d{2}$/.test(dateStr)
      ? [`daily-${dateStr}`, 'daily-edition']
      : ['daily-edition'];

    for (let r = 0; r < refs.length; r += 1) {
      for (let b = 0; b < CDN_REPO_PREFIXES.length; b += 1) {
        const base = `${CDN_REPO_PREFIXES[b]}${refs[r]}/`;
        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = ctrl ? setTimeout(() => ctrl.abort(), 12000) : null;
        try {
          const res = await this._fetch(`${base}daily.json`, { signal: ctrl ? ctrl.signal : undefined });
          if (!res || !res.ok) continue;
          const manifest = await res.json();
          if (manifest && Array.isArray(manifest.items) && manifest.items.length > 0) {
            return manifest.items
              .map((it, idx) => {
                const rel = String(it.imagePath || '').replace(/^\/+/, '');
                const src = rel ? `${base}${rel}` : it.imageUrl;
                if (!src && !it.imageDataUrl) return null;
                return {
                  ...it,
                  id: it.id || `ai-cdn-${idx}`,
                  isAiEdition: true,
                  fit: it.fit || 'cover',
                  imageUrl: src || '',
                  fallbackImageUrls: rel ? CDN_REPO_PREFIXES.map((p) => `${p}${refs[r]}/${rel}`) : (src ? [src] : []),
                  crossOrigin: true
                };
              })
              .filter(Boolean);
          }
        } catch {
          // try next mirror
        } finally {
          if (timer !== null) clearTimeout(timer);
        }
      }
    }
    return null;
  }

  _loadCache() {
    if (!this._storage) return;
    try {
      const raw = this._storage.getRaw(GALLERY_CACHE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.items)) {
        this._items = parsed.items;
        this._fetchedAtMs = Number(parsed.fetchedAtMs || 0);
        this._cachedDate = String(parsed.cachedDate || '');
      }
    } catch {
      // ignore
    }
  }

  _saveCache() {
    if (!this._storage) return;
    try {
      this._storage.setRaw(
        GALLERY_CACHE_KEY,
        JSON.stringify({
          fetchedAtMs: this._fetchedAtMs,
          cachedDate: this._cachedDate,
          items: this._items
        })
      );
    } catch {
      // ignore
    }
  }

  _notify() {
    if (!this._destroyed && typeof this._onUpdate === 'function') {
      this._onUpdate(this.getSnapshot());
    }
  }
}
