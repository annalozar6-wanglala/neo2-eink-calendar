const GALLERY_CACHE_KEY = 'neo2_daily_gallery_v2';
const GALLERY_TTL_MS = 30 * 60 * 1000;
const GALLERY_TIMEOUT_MS = 14000;
const CDN_DAILY_BASES = [
  'https://cdn.jsdelivr.net/gh/annalozar6-wanglala/neo2-eink-calendar@daily-edition/',
  'https://fastly.jsdelivr.net/gh/annalozar6-wanglala/neo2-eink-calendar@daily-edition/',
  'https://gcore.jsdelivr.net/gh/annalozar6-wanglala/neo2-eink-calendar@daily-edition/'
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
    this._loadCache();
  }

  destroy() {
    this._destroyed = true;
    this._onUpdate = null;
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
    const now = this._now();
    const dateMatched = !dateStr || this._cachedDate === dateStr;
    if (!force && dateMatched && this._items.length > 0 && (now - this._fetchedAtMs) < GALLERY_TTL_MS) {
      return this.getSnapshot();
    }

    this._loading = true;
    this._notify();

    try {
      // 1. Primary: same-origin NativeFeedProxy / LAN preview server AI Daily Edition
      const localItems = await this._tryFetchPreviewGallery(force);
      if (this._destroyed) return this.getSnapshot();
      if (localItems && localItems.length > 0) {
        pushGalleryDiag(`feed proxy OK: ${localItems.length} items (inline=${Boolean(localItems[0].imageDataUrl)})`);
        this._items = localItems;
        this._fetchedAtMs = this._now();
        this._cachedDate = dateStr || localItems[0].date || '';
        this._saveCache();
        return this.getSnapshot();
      }
      pushGalleryDiag('feed proxy empty/fail, trying direct CDN');

      // 2. Fallback: direct CORS jsDelivr CDN (for standalone browser hosting without proxy)
      const cdnItems = await this._tryFetchCdnDirect(dateStr);
      if (this._destroyed) return this.getSnapshot();
      if (cdnItems && cdnItems.length > 0) {
        pushGalleryDiag(`feed CDN direct OK: ${cdnItems.length} items (inline=${Boolean(cdnItems[0].imageDataUrl)})`);
        this._items = cdnItems;
        this._fetchedAtMs = this._now();
        this._cachedDate = dateStr || cdnItems[0].date || '';
        this._saveCache();
      } else {
        pushGalleryDiag('feed CDN direct failed');
      }
      return this.getSnapshot();
    } finally {
      this._loading = false;
      this._notify();
    }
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
    const paths = /^\d{4}-\d{2}-\d{2}$/.test(dateStr)
      ? [`editions/${dateStr}/manifest.json`, 'daily.json']
      : ['daily.json'];

    for (let p = 0; p < paths.length; p += 1) {
      for (let b = 0; b < CDN_DAILY_BASES.length; b += 1) {
        const base = CDN_DAILY_BASES[b];
        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = ctrl ? setTimeout(() => ctrl.abort(), 5000) : null;
        try {
          const res = await this._fetch(base + paths[p], { signal: ctrl ? ctrl.signal : undefined });
          if (!res || !res.ok) continue;
          const manifest = await res.json();
          if (manifest && Array.isArray(manifest.items) && manifest.items.length > 0) {
            return manifest.items
              .map((it, idx) => {
                const rel = String(it.imagePath || '').replace(/^\/+/, '');
                const src = rel ? `${base}${rel}` : it.imageUrl;
                if (!src) return null;
                return {
                  ...it,
                  id: it.id || `ai-cdn-${idx}`,
                  isAiEdition: true,
                  fit: it.fit || 'cover',
                  imageUrl: src,
                  fallbackImageUrls: rel ? CDN_DAILY_BASES.map((m) => `${m}${rel}`) : [src],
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
