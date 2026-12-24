import { describe, expect, it, vi } from 'vitest';
import { processImageDataForEink } from '../src/core/eink-dither.js';
import { NewsService } from '../src/core/news.js';
import { DailyGalleryService } from '../src/core/gallery-feed.js';
import { StorageManager } from '../src/core/storage.js';
import { renderGalleryView } from '../src/views/gallery-view.js';
import { formatScreenOffTimeout } from '../src/components/settings-modal.js';

function createMemBackend() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

describe('eink-dither.js & news.js', () => {
  it('quantizes grayscale16 pixels strictly to 16-level E-Ink steps (multiples of 17)', () => {
    const data = new Uint8ClampedArray(4 * 4 * 4);
    for (let i = 0; i < 16; i += 1) {
      data[i * 4] = i * 16;
      data[i * 4 + 1] = i * 12;
      data[i * 4 + 2] = 255 - i * 10;
      data[i * 4 + 3] = 255;
    }
    const img = processImageDataForEink({ width: 4, height: 4, data }, 'grayscale16');
    for (let i = 0; i < 16; i += 1) {
      const r = img.data[i * 4];
      const g = img.data[i * 4 + 1];
      const b = img.data[i * 4 + 2];
      expect(r).toBe(g);
      expect(g).toBe(b);
      expect(r % 17).toBe(0);
    }
  });

  it('produces pure 0 or 255 1-bit monochrome ink pixels in Atkinson dithering mode', () => {
    const data = new Uint8ClampedArray(6 * 6 * 4);
    for (let i = 0; i < 36; i += 1) {
      data[i * 4] = 120;
      data[i * 4 + 1] = 120;
      data[i * 4 + 2] = 120;
      data[i * 4 + 3] = 255;
    }
    const img = processImageDataForEink({ width: 6, height: 6, data }, 'atkinson');
    let blacks = 0;
    let whites = 0;
    for (let i = 0; i < 36; i += 1) {
      const v = img.data[i * 4];
      expect(v === 0 || v === 255).toBe(true);
      if (v === 0) blacks += 1;
      else whites += 1;
    }
    // Mid-gray should diffuse into a balanced mix of black and white dots
    expect(blacks).toBeGreaterThan(0);
    expect(whites).toBeGreaterThan(0);
  });

  it('loads AI/Tech news from preview endpoint and caches across reloads', async () => {
    const backend = createMemBackend();
    const fetchFn = vi.fn(async (url) => {
      if (String(url).startsWith('/api/preview/news')) {
        return {
          ok: true,
          json: async () => ({
            items: [
              { id: '1', title: 'DeepSeek 发布新一代推理模型', source: '量子位', tag: 'AI', timeLabel: '10:30' },
              { id: '2', title: '新一代桌面端 AI Agent 开源框架发布', source: 'IT之家', tag: 'AI', timeLabel: '10:15' }
            ]
          })
        };
      }
      return { ok: false };
    });

    const svc1 = new NewsService({ storage: new StorageManager(backend), fetchFn });
    const snap = await svc1.refresh({ force: true });
    expect(snap.available).toBe(true);
    expect(snap.items).toHaveLength(2);
    expect(snap.items[0].source).toBe('量子位');

    // Reload from cache without fetching
    const svc2 = new NewsService({ storage: new StorageManager(backend), fetchFn: vi.fn() });
    expect(svc2.getSnapshot().items).toHaveLength(2);
  });

  it('loads AI daily gallery edition with contextual quote and renders it first in gallery view', async () => {
    const backend = createMemBackend();
    const fetchFn = vi.fn(async (url) => {
      if (String(url).startsWith('/api/preview/gallery')) {
        return {
          ok: true,
          json: async () => ({
            date: '2026-12-23',
            items: [
              {
                id: 'ai-2026-12-23-1',
                date: '2026-12-23',
                title: '冬晴残荷',
                styleId: 'sumie',
                styleLabel: '极简水墨',
                credit: 'AI 极简水墨 · 武汉冬晴',
                recommendedDither: 'grayscale16',
                fit: 'cover',
                isAiEdition: true,
                imageUrl: '/api/preview/image?url=https%3A%2F%2Fcdn.jsdelivr.net%2Ftest.png',
                quote: {
                  text: '江城冬晴微冷，窗边一盏清茶足以安顿今日。',
                  author: '今日短札',
                  source: '武汉 · 冬月十五'
                }
              }
            ]
          })
        };
      }
      return { ok: false };
    });

    const svc = new DailyGalleryService({ storage: new StorageManager(backend), fetchFn });
    const snap = await svc.refresh({ force: true, dateStr: '2026-12-23' });
    expect(snap.items).toHaveLength(1);
    expect(snap.cachedDate).toBe('2026-12-23');

    const root = document.createElement('div');
    renderGalleryView(root, {
      todayDateStr: '2026-12-23',
      galleryOffset: 0,
      ditherMode: null,
      galleryFeed: snap,
      onShiftGallery: () => {},
      onToggleDitherMode: () => {}
    });

    expect(root.querySelector('.gallery-art-title')?.textContent).toBe('冬晴残荷');
    expect(root.querySelector('.gallery-art-sub')?.textContent).toBe('AI 极简水墨');
    expect(root.querySelector('.gallery-mode-btn')?.textContent).toBe('水墨');
    expect(root.querySelector('.gallery-quote-text')?.textContent).toBe('「江城冬晴微冷，窗边一盏清茶足以安顿今日。」');
    expect(root.querySelector('.gallery-quote-author')?.textContent).toBe('—— 今日短札 · 武汉 · 冬月十五');

    // Cycling offset=1 should show ONLY the 1 offline fallback print (no 12 extra museum prints)
    renderGalleryView(root, {
      todayDateStr: '2026-12-23',
      galleryOffset: 1,
      ditherMode: null,
      galleryFeed: snap,
      onShiftGallery: () => {},
      onToggleDitherMode: () => {}
    });
    expect(root.querySelector('.gallery-art-sub')?.textContent).toBe('离线版画');
  });

  it('mounts inline imageDataUrl AFTER DOM attachment and replaces fallback SVG on load', () => {
    const loadedSrcs = [];
    const OrigImage = globalThis.Image;
    class FakeImage {
      constructor() {
        this.naturalWidth = 660;
        this.naturalHeight = 540;
        this.onload = null;
        this.onerror = null;
      }
      set src(val) {
        this._src = val;
        loadedSrcs.push(val);
        if (typeof this.onload === 'function') {
          this.onload();
        }
      }
      get src() {
        return this._src;
      }
    }
    globalThis.Image = FakeImage;
    const host = document.createElement('div');
    document.body.appendChild(host);
    try {
      const sampleDataUrl = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/';
      renderGalleryView(host, {
        todayDateStr: '2026-12-23',
        galleryOffset: 0,
        ditherMode: null,
        galleryFeed: {
          items: [
            {
              id: 'ai-inline-1',
              date: '2026-12-23',
              title: '江岸候渡',
              styleLabel: '钢笔线描',
              isAiEdition: true,
              imageDataUrl: sampleDataUrl,
              imageUrl: ''
            }
          ]
        },
        onShiftGallery: () => {},
        onToggleDitherMode: () => {}
      });
      expect(loadedSrcs[0]).toBe(sampleDataUrl);
      const stage = host.querySelector('.gallery-art-stage');
      expect(stage.querySelector('svg')).toBeNull();
      expect(stage.querySelector('canvas.gallery-eink-canvas, img.gallery-fallback-img')).not.toBeNull();
    } finally {
      host.remove();
      globalThis.Image = OrigImage;
    }
  });

  it('deduplicates concurrent gallery refreshes and coalesces force/date follow-ups cleanly', async () => {
    const makeDeferred = () => {
      let resolve;
      const promise = new Promise((r) => { resolve = r; });
      return { promise, resolve };
    };

    const backend = createMemBackend();
    const setSpy = vi.spyOn(backend, 'setItem');
    const calls = [];
    const deferreds = [];

    const fetchFn = vi.fn((url) => {
      calls.push(String(url));
      const d = makeDeferred();
      deferreds.push(d);
      return d.promise;
    });

    const loadingStates = [];
    const svc = new DailyGalleryService({
      storage: new StorageManager(backend),
      fetchFn,
      onUpdate: (snap) => loadingStates.push(snap.loading)
    });

    // 1. Two parallel same-date non-force refreshes share 1 fetch & 1 localStorage write
    const p1 = svc.refresh({ force: false, dateStr: '2026-12-23' });
    const p2 = svc.refresh({ force: false, dateStr: '2026-12-23' });
    expect(calls).toHaveLength(1);
    deferreds[0].resolve({
      ok: true,
      json: async () => ({
        date: '2026-12-23',
        items: [{ id: 'a1', date: '2026-12-23', title: '旧画', imageUrl: '/api/preview/image?url=https%3A%2F%2Fcdn.jsdelivr.net%2F1.jpg' }]
      })
    });
    const [s1, s2] = await Promise.all([p1, p2]);
    expect(s1.items[0].title).toBe('旧画');
    expect(s2.items[0].title).toBe('旧画');
    const galleryWrites1 = setSpy.mock.calls.filter(([k]) => k === 'neo2_daily_gallery_v2').length;
    expect(galleryWrites1).toBe(1);

    // 2. Non-force followed by force coalesces into a single follow-up without premature loading=false
    const p3 = svc.refresh({ force: false, dateStr: '2026-12-24' });
    const p4 = svc.refresh({ force: true, dateStr: '2026-12-24' });
    expect(calls).toHaveLength(2);
    deferreds[1].resolve({
      ok: true,
      json: async () => ({
        date: '2026-12-24',
        items: [{ id: 'a2', date: '2026-12-24', title: '新画一', imageUrl: '/api/preview/image?url=https%3A%2F%2Fcdn.jsdelivr.net%2F2.jpg' }]
      })
    });
    await p3;
    // Still loading while coalesced forced follow-up executes
    expect(svc.getSnapshot().loading).toBe(true);
    expect(calls).toHaveLength(3);
    expect(calls[2]).toContain('force=1');
    deferreds[2].resolve({
      ok: true,
      json: async () => ({
        date: '2026-12-24',
        items: [{ id: 'a3', date: '2026-12-24', title: '新画强制', imageUrl: '/api/preview/image?url=https%3A%2F%2Fcdn.jsdelivr.net%2F3.jpg' }]
      })
    });
    const s4 = await p4;
    expect(s4.items[0].title).toBe('新画强制');
    expect(s4.cachedDate).toBe('2026-12-24');
    expect(s4.loading).toBe(false);

    // 3. Force followed by same-date non-force shares the active forced flight (1 fetch)
    const p5 = svc.refresh({ force: true, dateStr: '2026-12-24' });
    const p6 = svc.refresh({ force: false, dateStr: '2026-12-24' });
    expect(calls).toHaveLength(4);
    deferreds[3].resolve({
      ok: true,
      json: async () => ({
        date: '2026-12-24',
        items: [{ id: 'a4', date: '2026-12-24', title: '共享强制', imageUrl: '/api/preview/image?url=https%3A%2F%2Fcdn.jsdelivr.net%2F4.jpg' }]
      })
    });
    const [s5, s6] = await Promise.all([p5, p6]);
    expect(s5.items[0].title).toBe('共享强制');
    expect(s6.items[0].title).toBe('共享强制');
    expect(calls).toHaveLength(4);

    // 4. Different dateStr arriving mid-flight triggers coalesced follow-up for the new date
    const p7 = svc.refresh({ force: true, dateStr: '2026-12-24' });
    const p8 = svc.refresh({ force: false, dateStr: '2026-12-25' });
    expect(calls).toHaveLength(5);
    deferreds[4].resolve({
      ok: true,
      json: async () => ({
        date: '2026-12-24',
        items: [{ id: 'a5', date: '2026-12-24', title: '24日', imageUrl: '/api/preview/image?url=https%3A%2F%2Fcdn.jsdelivr.net%2F5.jpg' }]
      })
    });
    await p7;
    expect(calls).toHaveLength(6);
    deferreds[5].resolve({
      ok: true,
      json: async () => ({
        date: '2026-12-25',
        items: [{ id: 'a6', date: '2026-12-25', title: '25日新画', imageUrl: '/api/preview/image?url=https%3A%2F%2Fcdn.jsdelivr.net%2F6.jpg' }]
      })
    });
    const s8 = await p8;
    expect(s8.cachedDate).toBe('2026-12-25');
    expect(s8.items[0].title).toBe('25日新画');
    expect(s8.loading).toBe(false);
  });

  it('formats Android SCREEN_OFF_TIMEOUT values and sentinel warnings consistently', () => {
    expect(formatScreenOffTimeout(-1)).toBe('未知');
    expect(formatScreenOffTimeout(null)).toBe('未知');
    expect(formatScreenOffTimeout(0)).toContain('永不');
    expect(formatScreenOffTimeout(2147483647)).toContain('永不');
    expect(formatScreenOffTimeout(7200000)).toContain('120 分钟');
    expect(formatScreenOffTimeout(300000)).toBe('5 分钟');
    expect(formatScreenOffTimeout(30000)).toBe('30 秒');
  });
});
