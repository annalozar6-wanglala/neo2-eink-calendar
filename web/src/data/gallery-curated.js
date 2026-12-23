/**
 * Hand-verified full-frame CC0 public domain artworks from The Cleveland Museum of Art
 * specifically curated for 300 PPI Carta 1300 E-Ink displays:
 * - Full-bleed balanced aspect ratios (0.68..1.50) — zero narrow pillar-print slivers
 * - Native ink-on-paper, woodblock print, and copperplate engraving media
 * - Authentic Chinese titles & concise artist credits
 */
export const CURATED_MUSEUM_GALLERY = [
  {
    id: 'cma-1948-306',
    title: '庄野白雨',
    artist: '歌川广重 · 1833',
    credit: '歌川广重',
    rawUrl: 'https://openaccess-cdn.clevelandart.org/1948.306/1948.306_web.jpg',
    fit: 'cover'
  },
  {
    id: 'cma-1930-189',
    title: '凯风快晴',
    artist: '葛饰北斋 · 1830s',
    credit: '葛饰北斋',
    rawUrl: 'https://openaccess-cdn.clevelandart.org/1930.189/1930.189_web.jpg',
    fit: 'cover'
  },
  {
    id: 'cma-1982-34',
    title: '戏笔水墨山水',
    artist: '元代水墨 · 14世纪',
    credit: '元代水墨',
    rawUrl: 'https://openaccess-cdn.clevelandart.org/1982.34/1982.34_web.jpg',
    fit: 'cover'
  },
  {
    id: 'cma-1985-312',
    title: '唐崎夜雨',
    artist: '歌川广重 · 1835',
    credit: '歌川广重',
    rawUrl: 'https://openaccess-cdn.clevelandart.org/1985.312/1985.312_web.jpg',
    fit: 'cover'
  },
  {
    id: 'cma-1975-22-2',
    title: '明清水墨杂画',
    artist: '水墨册页 · 1650s',
    credit: '水墨册页',
    rawUrl: 'https://openaccess-cdn.clevelandart.org/1975.22.2/1975.22.2_web.jpg',
    fit: 'cover'
  },
  {
    id: 'cma-1997-5',
    title: '白浪听涛',
    artist: '浮世绘版画',
    credit: '浮世绘',
    rawUrl: 'https://openaccess-cdn.clevelandart.org/1997.5/1997.5_web.jpg',
    fit: 'cover'
  },
  {
    id: 'cma-1921-1151',
    title: '协和神庙遗迹',
    artist: '皮拉内西 · 1756',
    credit: '皮拉内西',
    rawUrl: 'https://openaccess-cdn.clevelandart.org/1921.1151/1921.1151_web.jpg',
    fit: 'cover'
  },
  {
    id: 'cma-1955-302-2',
    title: '四季山水 · 春山',
    artist: '清代册页 · 1668',
    credit: '清代册页',
    rawUrl: 'https://openaccess-cdn.clevelandart.org/1955.302.2/1955.302.2_web.jpg',
    fit: 'cover'
  },
  {
    id: 'cma-1943-5',
    title: '花篮牡丹',
    artist: '葛饰北斋 · 1814',
    credit: '葛饰北斋',
    rawUrl: 'https://openaccess-cdn.clevelandart.org/1943.5/1943.5_web.jpg',
    fit: 'cover'
  },
  {
    id: 'cma-1926-211',
    title: '忧郁 I',
    artist: '丢勒铜版画 · 1514',
    credit: '丢勒',
    rawUrl: 'https://openaccess-cdn.clevelandart.org/1926.211/1926.211_web.jpg',
    fit: 'cover'
  },
  {
    id: 'cma-1985-320',
    title: '月之岬',
    artist: '歌川广重 · 1857',
    credit: '歌川广重',
    rawUrl: 'https://openaccess-cdn.clevelandart.org/1985.320/1985.320_web.jpg',
    fit: 'cover'
  },
  {
    id: 'cma-1975-22-10',
    title: '静林秋意图',
    artist: '水墨册页 · 1650s',
    credit: '水墨册页',
    rawUrl: 'https://openaccess-cdn.clevelandart.org/1975.22.10/1975.22.10_web.jpg',
    fit: 'cover'
  }
];

export function buildCuratedGalleryItems() {
  const isFileProtocol = typeof window !== 'undefined' && window.location && window.location.protocol === 'file:';
  return CURATED_MUSEUM_GALLERY.map((item) => ({
    id: item.id,
    title: item.title,
    subtitle: item.artist,
    credit: item.credit,
    fit: item.fit,
    imageUrl: isFileProtocol
      ? item.rawUrl
      : `/api/preview/image?url=${encodeURIComponent(item.rawUrl)}`,
    crossOrigin: isFileProtocol
  }));
}
