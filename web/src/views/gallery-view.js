import { getDayLunarInfo } from '../core/lunar.js';
import { renderEinkCanvas } from '../core/eink-dither.js';
import { createMoonPhaseSvg, getMoonPhaseInfo } from '../components/weather-icons.js';
import { getDailyQuote, OFFLINE_QUOTES } from '../data/quotes-offline.js';
import { getDailyGalleryItem, OFFLINE_GALLERY } from '../data/gallery-offline.js';
import { buildCuratedGalleryItems } from '../data/gallery-curated.js';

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

function mountLiveArtwork(stage, item, ditherMode, fallbackArt) {
  const canvas = document.createElement('canvas');
  canvas.width = 660;
  canvas.height = 540;
  canvas.className = 'gallery-eink-canvas';
  canvas.setAttribute('aria-label', item.title || '每日画报');

  // Show crisp offline 300 PPI woodblock print immediately (zero blank flash while loading or offline)
  stage.appendChild(buildArtSvg(fallbackArt));

  const img = new Image();
  if (item.crossOrigin) {
    img.crossOrigin = 'anonymous';
  }
  img.onload = () => {
    if (!stage.isConnected) return;
    stage.textContent = '';
    const ok = renderEinkCanvas(img, canvas, ditherMode, { fit: item.fit || 'contain' });
    if (ok) {
      stage.appendChild(canvas);
    } else {
      const fallbackImg = document.createElement('img');
      fallbackImg.src = item.imageUrl;
      fallbackImg.alt = item.title || '每日画报';
      fallbackImg.className = 'gallery-fallback-img';
      stage.appendChild(fallbackImg);
    }
  };
  img.onerror = () => {
    if (!stage.isConnected) return;
    stage.textContent = '';
    stage.appendChild(buildArtSvg(fallbackArt));
  };
  img.src = item.imageUrl;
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
  const curatedLive = buildCuratedGalleryItems();
  const defaultLocal = getDailyGalleryItem(todayDateStr);

  // Priority: 1. Today's AI Daily Editions (with contextual quotes) -> 2. Curated museum woodblock/ink -> 3. Offline 300 PPI vectors
  const playlist = [
    ...aiLive,
    ...curatedLive.map((it) => ({ kind: 'live', ...it })),
    ...OFFLINE_GALLERY.map((it) => ({ kind: 'local', ...it, credit: '馆藏版画' }))
  ];

  // When AI daily edition is available, open straight onto today's AI #1; otherwise rotate daily museum masterpieces
  const baseIdx = aiLive.length > 0 ? 0 : (dayOfYearIndex(todayDateStr) % curatedLive.length);
  const artIdx = ((baseIdx + galleryOffset) % playlist.length + playlist.length) % playlist.length;
  const activeItem = playlist[artIdx];

  const effectiveDither = ditherMode || activeItem.recommendedDither || 'atkinson';

  const defaultQuote = getDailyQuote(todayDateStr);
  const qBaseIdx = Math.max(0, OFFLINE_QUOTES.findIndex((item) => item.text === defaultQuote.text));
  const qIdx = ((qBaseIdx + galleryOffset) % OFFLINE_QUOTES.length + OFFLINE_QUOTES.length) % OFFLINE_QUOTES.length;
  const quote = activeItem.quote && activeItem.quote.text ? activeItem.quote : OFFLINE_QUOTES[qIdx];

  const artStage = h('div', { className: 'gallery-art-stage' });
  if (activeItem.kind === 'live') {
    mountLiveArtwork(artStage, activeItem, effectiveDither, defaultLocal);
  } else {
    artStage.appendChild(buildArtSvg(activeItem));
  }

  const controls = [];
  if (activeItem.kind === 'live') {
    controls.push(
      h('button', {
        type: 'button',
        className: 'gallery-mode-btn',
        textContent: effectiveDither === 'atkinson' ? '版画' : '水墨',
        title: '切换 TRMNL 版画抖动 / 16阶水墨',
        onClick: () => onToggleDitherMode(effectiveDither)
      })
    );
  }
  controls.push(
    h('button', {
      type: 'button',
      className: 'gallery-switch-btn',
      textContent: '换一幅',
      'aria-label': '切换下一幅画报',
      onClick: () => onShiftGallery(1)
    })
  );

  const subLabel = activeItem.isAiEdition
    ? (activeItem.styleLabel ? `AI ${activeItem.styleLabel}` : (activeItem.credit || 'AI 今日画报'))
    : (activeItem.credit || '');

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
