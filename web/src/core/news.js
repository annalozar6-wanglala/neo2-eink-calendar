const NEWS_CACHE_KEY = 'neo2_ai_news_v1';
export const NEWS_REFRESH_MS = 30 * 60 * 1000; // 30 min
const NEWS_TIMEOUT_MS = 12000;

export class NewsService {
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
    this._timerId = null;
    this._loadCache();
  }

  getSnapshot() {
    const now = this._now();
    const stale = this._fetchedAtMs > 0 && (now - this._fetchedAtMs) > 3 * 60 * 60 * 1000;
    return {
      available: this._items.length > 0,
      items: this._items.slice(),
      fetchedAtMs: this._fetchedAtMs || null,
      stale
    };
  }

  async refresh({ force = false } = {}) {
    if (!this._fetch) return this.getSnapshot();
    const now = this._now();
    if (!force && this._items.length > 0 && (now - this._fetchedAtMs) < NEWS_REFRESH_MS) {
      return this.getSnapshot();
    }

    // 1. Primary: same-origin LAN preview / backend AI Tech aggregator (量子位 + IT之家 + 少数派 + HN)
    const serverItems = await this._tryFetchPreviewNews(force);
    if (serverItems && serverItems.length > 0) {
      this._items = serverItems;
      this._fetchedAtMs = this._now();
      this._saveCache();
      this._notify();
      return this.getSnapshot();
    }

    // 2. Fallback: direct browser CORS Hacker News AI stories
    const hnItems = await this._tryFetchHnAiDirect();
    if (hnItems && hnItems.length > 0) {
      this._items = hnItems;
      this._fetchedAtMs = this._now();
      this._saveCache();
      this._notify();
    }
    return this.getSnapshot();
  }

  startPolling() {
    this.stopPolling();
    this.refresh({ force: false });
    this._timerId = setInterval(() => {
      this.refresh({ force: false });
    }, NEWS_REFRESH_MS);
  }

  stopPolling() {
    if (this._timerId !== null) {
      clearInterval(this._timerId);
      this._timerId = null;
    }
  }

  async _tryFetchPreviewNews(force = false) {
    if (typeof window !== 'undefined' && window.location && window.location.protocol === 'file:') {
      return null;
    }
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), NEWS_TIMEOUT_MS) : null;
    try {
      const endpoint = force ? '/api/preview/news?force=1' : '/api/preview/news';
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

  async _tryFetchHnAiDirect() {
    const url = 'https://hn.algolia.com/api/v1/search_by_date?query=AI&tags=story&numericFilters=points%3E35&hitsPerPage=8';
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), NEWS_TIMEOUT_MS) : null;
    try {
      const res = await this._fetch(url, { signal: ctrl ? ctrl.signal : undefined });
      if (!res || !res.ok) return null;
      const json = await res.json();
      if (!json || !Array.isArray(json.hits)) return null;
      return json.hits
        .filter((h) => h && h.title)
        .map((h, idx) => ({
          id: `hn-${h.objectID || idx}`,
          title: String(h.title).trim(),
          source: 'HN',
          tag: '全球AI',
          timeLabel: '今日',
          link: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`
        }));
    } catch {
      return null;
    } finally {
      if (timer !== null) clearTimeout(timer);
    }
  }

  _loadCache() {
    if (!this._storage) return;
    try {
      const raw = this._storage.getRaw(NEWS_CACHE_KEY);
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
        NEWS_CACHE_KEY,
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
