import { getDayLunarInfo } from '../core/lunar.js';
import { renderEinkCanvas } from '../core/eink-dither.js';
import { createMoonPhaseSvg, getMoonPhaseInfo } from '../components/weather-icons.js';
import { getDailyQuote, OFFLINE_QUOTES } from '../data/quotes-offline.js';
import { getDailyGalleryItem } from '../data/gallery-offline.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function h(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  const keys = Object.keys(attrs);
  for (let i = 0; i < keys.length; i += 1) {
    const k = keys[i];
    const v = attrs[k];
    if (k === 'className') node.className = v;
    else if (k === 'textContent') node.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v !== null && v !== undefined) node.setAttribute(k, String(v));
  }
  for (let i = 0; i < children.length; i += 1) {
    const c = children[i];
    if (c !== null && c !== undefined) {
      node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
  }
  return node;
}

function createSvgPrimitive(spec) {
  const node = document.createElementNS(SVG_NS, spec.tag);
  const attrs = spec.attrs || {};
  const keys = Object.keys(attrs);
  for (let j = 0; j < keys.length; j += 1) {
    node.setAttribute(keys[j], String(attrs[keys[j]]));
  }
  if (spec.text !== undefined) {
    node.textContent = String(spec.text);
  }
  return node;
}

function buildArtSvg(art) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', art.viewBox);
  svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', art.title);

  if (Array.isArray(art.patterns) && art.patterns.length > 0) {
    const defs = document.createElementNS(SVG_NS, 'defs');
    for (let i = 0; i < art.patterns.length; i += 1) {
      const p = art.patterns[i];
      const pat = document.createElementNS(SVG_NS, 'pattern');
      pat.setAttribute('id', p.id);
      pat.setAttribute('width', String(p.width));
      pat.setAttribute('height', String(p.height));
      pat.setAttribute('patternUnits', 'userSpaceOnUse');
      const pShapes = p.shapes || [];
      for (let j = 0; j < pShapes.length; j += 1) {
        pat.appendChild(createSvgPrimitive(pShapes[j]));
      }
      defs.appendChild(pat);
    }
    svg.appendChild(defs);
  }

  for (let i = 0; i < art.shapes.length; i += 1) {
    svg.appendChild(createSvgPrimitive(art.shapes[i]));
  }
  return svg;
}

function buildCandidateAttempts(item) {
  const urls = [];
  const pushUnique = (u) => {
    const clean = String(u || '').trim();
    if (clean && !urls.includes(clean)) urls.push(clean);
  };
  pushUnique(item.imageUrl);
  if (Array.isArray(item.fallbackImageUrls)) {
    item.fallbackImageUrls.forEach(pushUnique);
  }
  // If imageUrl is a /api/preview/image?url=... proxy URL, also add the decoded direct URL as fallback
  if (typeof item.imageUrl === 'string' && item.imageUrl.includes('/api/preview/image?url=')) {
    try {
      const encoded = item.imageUrl.split('/api/preview/image?url=')[1];
      const decoded = decodeURIComponent(encoded);
      pushUnique(decoded);
      if (decoded.includes('cdn.jsdelivr.net/')) {
        pushUnique(decoded.replace('cdn.jsdelivr.net/', 'fastly.jsdelivr.net/'));
        pushUnique(decoded.replace('cdn.jsdelivr.net/', 'gcore.jsdelivr.net/'));
      }
    } catch {
      // ignore
    }
  }

  const attempts = [];
  // Pass 1: same-origin or CORS-enabled (supports 16-level / Atkinson pixel canvas processing)
  urls.forEach((url) => {
    const isExternal = /^https?:\/\//i.test(url);
    attempts.push({ url, useCors: isExternal || Boolean(item.crossOrigin), directImg: false });
  });
  // Pass 2: plain <img> without CORS header (CSS grayscale oil fallback if Android WebView blocks CORS canvas)
  urls.forEach((url) => {
    if (/^https?:\/\//i.test(url)) {
      attempts.push({ url, useCors: false, directImg: true });
    }
  });
  return attempts;
}

function mountLiveArtwork(stage, item, ditherMode, fallbackArt) {
  const canvas = document.createElement('canvas');
  canvas.width = 660;
  canvas.height = 540;
  canvas.className = 'gallery-eink-canvas';
  canvas.setAttribute('aria-label', item.title || '每日画报');

  // Show the single crisp offline 300 PPI print immediately (zero blank flash while loading or offline)
  stage.appendChild(buildArtSvg(fallbackArt));

  const attempts = buildCandidateAttempts(item);
  if (attempts.length === 0) return;

  const tryAttempt = (idx) => {
    if (!stage.isConnected || idx >= attempts.length) return;
    const { url, useCors, directImg } = attempts[idx];
    const img = new Image();
    if (useCors) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      if (!stage.isConnected) return;
      stage.textContent = '';
      if (!directImg) {
        const ok = renderEinkCanvas(img, canvas, ditherMode, { fit: item.fit || 'cover' });
        if (ok) {
          stage.appendChild(canvas);
          return;
        }
      }
      const fallbackImg = document.createElement('img');
      fallbackImg.src = url;
      fallbackImg.alt = item.title || '每日画报';
      fallbackImg.className = 'gallery-fallback-img';
      stage.appendChild(fallbackImg);
    };
    img.onerror = () => {
      if (!stage.isConnected) return;
      if (idx + 1 < attempts.length) {
        tryAttempt(idx + 1);
      } else {
        stage.textContent = '';
        stage.appendChild(buildArtSvg(fallbackArt));
      }
    };
    img.src = url;
  };

  tryAttempt(0);
}

function dayOfYearIndex(dateStr) {
  const parts = String(dateStr || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return 0;
  const start = Date.UTC(parts[0], 0, 1);
  const cur = Date.UTC(parts[0], parts[1] - 1, parts[2]);
  return Math.max(0, Math.floor((cur - start) / 86400000));
}

function toShortWeekday(weekdayCn) {
  return String(weekdayCn || '').replace(/^星期/, '周');
}

export function renderGalleryView(container, ctx) {
  container.textContent = '';
  const {
    todayDateStr,
    galleryOffset = 0,
    ditherMode = null,
    galleryFeed = null,
    onShiftGallery,
    onToggleDitherMode
  } = ctx;

  const [y, m, d] = todayDateStr.split('-').map(Number);
  const lunar = getDayLunarInfo(y, m, d);

  const aiLive = (galleryFeed && Array.isArray(galleryFeed.items) ? galleryFeed.items : [])
    .filter((it) => it && it.imageUrl)
    .map((it) => ({ kind: 'live', ...it }));
  const singleOfflinePrint = getDailyGalleryItem(todayDateStr);

  // Clean focused playlist: ONLY today's AI artwork(s) + 1 single offline 300 PPI print
  const playlist = [
    ...aiLive,
    { kind: 'local', ...singleOfflinePrint, credit: '离线版画' }
  ];

  const artIdx = ((galleryOffset % playlist.length) + playlist.length) % playlist.length;
  const activeItem = playlist[artIdx];

  // Default to 16-level oil-painting grayscale for crisp tonal brushwork on Carta 1300
  const effectiveDither = ditherMode || activeItem.recommendedDither || 'grayscale16';

  const defaultQuote = getDailyQuote(todayDateStr);
  const qBaseIdx = Math.max(0, OFFLINE_QUOTES.findIndex((item) => item.text === defaultQuote.text));
  const qIdx = ((qBaseIdx + galleryOffset) % OFFLINE_QUOTES.length + OFFLINE_QUOTES.length) % OFFLINE_QUOTES.length;
  const quote = activeItem.quote && activeItem.quote.text ? activeItem.quote : OFFLINE_QUOTES[qIdx];

  const artStage = h('div', { className: 'gallery-art-stage' });
  if (activeItem.kind === 'live') {
    mountLiveArtwork(artStage, activeItem, effectiveDither, singleOfflinePrint);
  } else {
    artStage.appendChild(buildArtSvg(activeItem));
  }

  const controls = [];
  if (activeItem.kind === 'live') {
    controls.push(
      h('button', {
        type: 'button',
        className: 'gallery-mode-btn',
        textContent: effectiveDither === 'atkinson' ? '版画' : '油画',
        title: '切换 16阶油画灰阶 / 版画抖动',
        onClick: () => onToggleDitherMode(effectiveDither)
      })
    );
  }
  if (playlist.length > 1) {
    controls.push(
      h('button', {
        type: 'button',
        className: 'gallery-switch-btn',
        textContent: '换一幅',
        'aria-label': '切换下一幅画报',
        onClick: () => onShiftGallery(1)
      })
    );
  }

  const subLabel = activeItem.isAiEdition
    ? (activeItem.styleLabel ? `AI ${activeItem.styleLabel}` : 'AI 油画')
    : (activeItem.credit || '离线版画');

  const moonInfo = getMoonPhaseInfo(lunar.lunarDay);
  const frame = h('div', { className: 'gallery-frame' }, [
    h('div', { className: 'gallery-art-mat' }, [
      h('span', { className: 'gallery-corner gallery-corner-tl', 'aria-hidden': 'true' }),
      h('span', { className: 'gallery-corner gallery-corner-tr', 'aria-hidden': 'true' }),
      h('span', { className: 'gallery-corner gallery-corner-bl', 'aria-hidden': 'true' }),
      h('span', { className: 'gallery-corner gallery-corner-br', 'aria-hidden': 'true' }),
      artStage
    ]),
    h('div', { className: 'gallery-caption-bar' }, [
      h('div', { className: 'gallery-art-meta' }, [
        h('span', { className: 'gallery-art-title', textContent: activeItem.title }),
        h('span', { className: 'gallery-art-sub', textContent: subLabel })
      ]),
      h('div', { className: 'gallery-switch-group' }, controls)
    ])
  ]);

  const editorial = h('div', { className: 'gallery-editorial' }, [
    h('div', { className: 'gallery-masthead' }, [
      h('div', { className: 'gallery-date-row' }, [
        h('span', { className: 'gallery-day-giant tabular-nums', textContent: `${m}.${d}` }),
        h('span', { className: 'gallery-year-weekday', textContent: `${y} · ${toShortWeekday(lunar.weekdayCn)}` })
      ]),
      h('div', { className: 'gallery-lunar-bar' }, [
        h('span', { className: 'gallery-lunar-text', textContent: `${lunar.gzYear}${lunar.zodiac}年 · ${lunar.lunarFullCn}` }),
        h('span', { className: 'gallery-moon-pill', title: `月相：${moonInfo.name}` }, [
          createMoonPhaseSvg(lunar.lunarDay, 15),
          h('span', { className: 'gallery-moon-name', textContent: moonInfo.name })
        ])
      ])
    ]),
    h('div', { className: 'gallery-quote-block' }, [
      h('div', { className: 'gallery-quote-text', textContent: `「${quote.text}」` }),
      h('div', { className: 'gallery-quote-author', textContent: `—— ${quote.author} · ${quote.source}` })
    ]),
    h('div', { className: 'gallery-huangli' }, [
      h('div', { className: 'huangli-row' }, [
        h('span', { className: 'huangli-tag', textContent: '宜' }),
        h('span', { textContent: lunar.yi.length ? lunar.yi.slice(0, 5).join(' · ') : '诸事平顺' })
      ]),
      h('div', { className: 'huangli-row' }, [
        h('span', { className: 'huangli-tag ji', textContent: '忌' }),
        h('span', { textContent: lunar.ji.length ? lunar.ji.slice(0, 5).join(' · ') : '无明显禁忌' })
      ])
    ])
  ]);

  container.appendChild(h('div', { className: 'gallery-view' }, [frame, editorial]));
}
