const GALLERY_CACHE_KEY = 'neo2_daily_gallery_v1';
const GALLERY_TTL_MS = 30 * 60 * 1000;
const GALLERY_TIMEOUT_MS = 12000;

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
    this._loading = false;
    this._loadCache();
  }

  getSnapshot() {
    return {
      items: this._items.slice(),
      loading: this._loading,
      fetchedAtMs: this._fetchedAtMs
    };
  }

  async refresh({ force = false, dateStr = '' } = {}) {
    if (!this._fetch) return this.getSnapshot();
    const now = this._now();
    if (!force && this._items.length > 0 && (now - this._fetchedAtMs) < GALLERY_TTL_MS) {
      return this.getSnapshot();
    }

    this._loading = true;
    this._notify();

    try {
      // 1. Primary: same-origin preview / backend gallery aggregator (Bing zh-CN 8-day + Wikimedia POTD)
      const localItems = await this._tryFetchPreviewGallery(force);
      if (localItems && localItems.length > 0) {
        this._items = localItems;
        this._fetchedAtMs = this._now();
        this._saveCache();
        return this.getSnapshot();
      }

      // 2. Fallback: direct browser CORS Wikimedia daily featured image
      const wikiItems = await this._tryFetchWikiDirect(dateStr);
      if (wikiItems && wikiItems.length > 0) {
        this._items = wikiItems;
        this._fetchedAtMs = this._now();
        this._saveCache();
      }
      return this.getSnapshot();
    } finally {
      this._loading = false;
      this._notify();
    }
  }

  async _tryFetchPreviewGallery(force = false) {
    if (typeof window !== 'undefined' && window.location && window.location.protocol === 'file:') {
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

  async _tryFetchWikiDirect(dateStr) {
    const parts = /^\d{4}-\d{2}-\d{2}$/.test(dateStr)
      ? dateStr.split('-')
      : [
          String(new Date().getFullYear()),
          String(new Date().getMonth() + 1).padStart(2, '0'),
          String(new Date().getDate()).padStart(2, '0')
        ];
    const url = `https://zh.wikipedia.org/api/rest_v1/feed/featured/${parts[0]}/${parts[1]}/${parts[2]}`;
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), GALLERY_TIMEOUT_MS) : null;
    try {
      const res = await this._fetch(url, { signal: ctrl ? ctrl.signal : undefined });
      if (!res || !res.ok) return null;
      const json = await res.json();
      const wImg = json && json.image;
      const src = wImg && (wImg.thumbnail?.source || wImg.image?.source);
      if (!src) return null;
      const desc = String(wImg.description?.text || '维基共享资源每日精选').replace(/<[^>]+>/g, '').trim();
      return [
        {
          id: `wiki-${parts.join('')}`,
          date: parts.join('-'),
          title: desc.slice(0, 28) || '每日精选画报',
          subtitle: desc.slice(0, 64),
          credit: 'Wikimedia 每日图片',
          imageUrl: src,
          crossOrigin: true
        }
      ];
    } catch {
      return null;
    } finally {
      if (timer !== null) clearTimeout(timer);
    }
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
        JSON.stringify({ fetchedAtMs: this._fetchedAtMs, items: this._items })
      );
    } catch {
      // ignore
    }
  }

  _notify() {
    if (typeof this._onUpdate === 'function') {
      this._onUpdate(this.getSnapshot());
    }
  }
}
