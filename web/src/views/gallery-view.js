import { getDayLunarInfo, pad2 } from '../core/lunar.js';
import { getDailyQuote, OFFLINE_QUOTES } from '../data/quotes-offline.js';
import { getDailyGalleryItem, OFFLINE_GALLERY } from '../data/gallery-offline.js';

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

export function renderGalleryView(container, ctx) {
  container.textContent = '';
  const { todayDateStr, galleryOffset = 0, onShiftGallery } = ctx;
  const [y, m, d] = todayDateStr.split('-').map(Number);
  const lunar = getDayLunarInfo(y, m, d);

  const defaultArt = getDailyGalleryItem(todayDateStr);
  const baseIdx = Math.max(0, OFFLINE_GALLERY.findIndex((item) => item.id === defaultArt.id));
  const artIdx = ((baseIdx + galleryOffset) % OFFLINE_GALLERY.length + OFFLINE_GALLERY.length) % OFFLINE_GALLERY.length;
  const art = OFFLINE_GALLERY[artIdx];

  const defaultQuote = getDailyQuote(todayDateStr);
  const qBaseIdx = Math.max(0, OFFLINE_QUOTES.findIndex((item) => item.text === defaultQuote.text));
  const qIdx = ((qBaseIdx + galleryOffset) % OFFLINE_QUOTES.length + OFFLINE_QUOTES.length) % OFFLINE_QUOTES.length;
  const quote = OFFLINE_QUOTES[qIdx];

  const artStage = h('div', { className: 'gallery-art-stage' });
  artStage.appendChild(buildArtSvg(art));

  const frame = h('div', { className: 'gallery-frame' }, [
    h('div', { className: 'gallery-art-mat' }, [artStage]),
    h('div', { className: 'gallery-caption-bar' }, [
      h('div', { className: 'gallery-art-meta' }, [
        h('span', { className: 'gallery-art-index tabular-nums', textContent: `${pad2(artIdx + 1)}/${pad2(OFFLINE_GALLERY.length)}` }),
        h('span', { className: 'gallery-art-title', textContent: art.title }),
        h('span', { className: 'gallery-art-sub', textContent: art.subtitle })
      ]),
      h('div', { className: 'gallery-switch-group' }, [
        h('button', {
          type: 'button',
          className: 'gallery-switch-btn',
          textContent: '‹',
          'aria-label': '上一幅画报',
          onClick: () => onShiftGallery(-1)
        }),
        h('button', {
          type: 'button',
          className: 'gallery-switch-btn',
          textContent: '›',
          'aria-label': '下一幅画报',
          onClick: () => onShiftGallery(1)
        })
      ])
    ])
  ]);

  const editorial = h('div', { className: 'gallery-editorial' }, [
    h('div', { className: 'gallery-date-row' }, [
      h('span', { className: 'gallery-day-giant tabular-nums', textContent: `${m}.${d}` }),
      h('div', { className: 'gallery-date-meta' }, [
        h('div', { textContent: `${y} · ${lunar.weekdayCn}` }),
        h('div', { textContent: `${lunar.gzYear}${lunar.zodiac}年 ${lunar.lunarFullCn}` })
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
