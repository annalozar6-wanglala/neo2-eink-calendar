/**
 * High-contrast black-and-white editorial geometric & East-Asian ink SVG artworks.
 * Stored as structured vector primitives so the renderer constructs safe SVG DOM nodes
 * without ever using innerHTML.
 */
export const OFFLINE_GALLERY = [
  {
    id: 'wuhan-river-moon',
    title: '江城月影',
    subtitle: 'Wuhan · Yangtze Horizon',
    viewBox: '0 0 480 280',
    shapes: [
      { tag: 'rect', attrs: { x: 0, y: 0, width: 480, height: 280, fill: '#FFFFFF' } },
      { tag: 'circle', attrs: { cx: 356, cy: 84, r: 44, fill: '#000000' } },
      { tag: 'circle', attrs: { cx: 372, cy: 76, r: 34, fill: '#FFFFFF' } },
      { tag: 'path', attrs: { d: 'M0 190 Q110 138 220 176 T480 162 L480 280 L0 280 Z', fill: '#000000' } },
      { tag: 'path', attrs: { d: 'M0 212 Q140 198 280 214 T480 206 L480 280 L0 280 Z', fill: '#FFFFFF' } },
      { tag: 'line', attrs: { x1: 28, y1: 230, x2: 452, y2: 230, stroke: '#000000', 'stroke-width': 2 } },
      { tag: 'line', attrs: { x1: 68, y1: 244, x2: 412, y2: 244, stroke: '#555555', 'stroke-width': 1.5 } },
      { tag: 'line', attrs: { x1: 120, y1: 258, x2: 360, y2: 258, stroke: '#888888', 'stroke-width': 1.5 } },
      { tag: 'rect', attrs: { x: 34, y: 34, width: 22, height: 56, fill: 'none', stroke: '#000000', 'stroke-width': 2 } },
      { tag: 'line', attrs: { x1: 45, y1: 42, x2: 45, y2: 82, stroke: '#000000', 'stroke-width': 1.5 } }
    ]
  },
  {
    id: 'swiss-solar-dial',
    title: '节律圭表',
    subtitle: 'Swiss Grid · Meridian',
    viewBox: '0 0 480 280',
    shapes: [
      { tag: 'rect', attrs: { x: 0, y: 0, width: 480, height: 280, fill: '#FFFFFF' } },
      { tag: 'line', attrs: { x1: 240, y1: 18, x2: 240, y2: 262, stroke: '#888888', 'stroke-width': 1 } },
      { tag: 'line', attrs: { x1: 40, y1: 140, x2: 440, y2: 140, stroke: '#888888', 'stroke-width': 1 } },
      { tag: 'circle', attrs: { cx: 240, cy: 140, r: 96, fill: 'none', stroke: '#000000', 'stroke-width': 2.5 } },
      { tag: 'circle', attrs: { cx: 240, cy: 140, r: 64, fill: 'none', stroke: '#000000', 'stroke-width': 1.5, 'stroke-dasharray': '4 6' } },
      { tag: 'path', attrs: { d: 'M240 44 A96 96 0 0 1 336 140 L240 140 Z', fill: '#000000' } },
      { tag: 'circle', attrs: { cx: 240, cy: 140, r: 10, fill: '#FFFFFF', stroke: '#000000', 'stroke-width': 2.5 } },
      { tag: 'rect', attrs: { x: 56, y: 44, width: 32, height: 32, fill: '#000000' } },
      { tag: 'rect', attrs: { x: 392, y: 204, width: 32, height: 32, fill: 'none', stroke: '#000000', 'stroke-width': 2.5 } }
    ]
  },
  {
    id: 'bamboo-window',
    title: '竹窗听雨',
    subtitle: 'Quiet Study · Ink Lines',
    viewBox: '0 0 480 280',
    shapes: [
      { tag: 'rect', attrs: { x: 0, y: 0, width: 480, height: 280, fill: '#FFFFFF' } },
      { tag: 'rect', attrs: { x: 48, y: 24, width: 384, height: 232, fill: 'none', stroke: '#000000', 'stroke-width': 3 } },
      { tag: 'line', attrs: { x1: 176, y1: 24, x2: 176, y2: 256, stroke: '#000000', 'stroke-width': 1.5 } },
      { tag: 'line', attrs: { x1: 304, y1: 24, x2: 304, y2: 256, stroke: '#000000', 'stroke-width': 1.5 } },
      { tag: 'line', attrs: { x1: 120, y1: 256, x2: 142, y2: 24, stroke: '#000000', 'stroke-width': 4 } },
      { tag: 'line', attrs: { x1: 214, y1: 256, x2: 204, y2: 24, stroke: '#222222', 'stroke-width': 3 } },
      { tag: 'path', attrs: { d: 'M132 140 Q168 118 196 122 Q166 138 132 140 Z', fill: '#000000' } },
      { tag: 'path', attrs: { d: 'M136 96 Q94 76 68 88 Q102 100 136 96 Z', fill: '#000000' } },
      { tag: 'path', attrs: { d: 'M208 168 Q254 148 286 154 Q248 172 208 168 Z', fill: '#222222' } },
      { tag: 'circle', attrs: { cx: 368, cy: 96, r: 28, fill: '#E5E5E5', stroke: '#000000', 'stroke-width': 2 } }
    ]
  },
  {
    id: 'bauhaus-blocks',
    title: '秩序构图',
    subtitle: 'Form Follows Calm',
    viewBox: '0 0 480 280',
    shapes: [
      { tag: 'rect', attrs: { x: 0, y: 0, width: 480, height: 280, fill: '#FFFFFF' } },
      { tag: 'rect', attrs: { x: 40, y: 36, width: 128, height: 208, fill: '#000000' } },
      { tag: 'circle', attrs: { cx: 104, cy: 140, r: 42, fill: '#FFFFFF' } },
      { tag: 'rect', attrs: { x: 188, y: 36, width: 252, height: 92, fill: '#E5E5E5', stroke: '#000000', 'stroke-width': 2.5 } },
      { tag: 'rect', attrs: { x: 188, y: 148, width: 116, height: 96, fill: 'none', stroke: '#000000', 'stroke-width': 2.5 } },
      { tag: 'polygon', attrs: { points: '324,244 382,148 440,244', fill: '#000000' } },
      { tag: 'line', attrs: { x1: 208, y1: 82, x2: 420, y2: 82, stroke: '#000000', 'stroke-width': 2 } }
    ]
  },
  {
    id: 'mist-peaks',
    title: '远山留白',
    subtitle: 'Silent Peaks · Carta 1300',
    viewBox: '0 0 480 280',
    shapes: [
      { tag: 'rect', attrs: { x: 0, y: 0, width: 480, height: 280, fill: '#FFFFFF' } },
      { tag: 'polygon', attrs: { points: '20,236 142,88 260,236', fill: '#E5E5E5', stroke: '#000000', 'stroke-width': 2 } },
      { tag: 'polygon', attrs: { points: '176,236 312,62 456,236', fill: '#000000' } },
      { tag: 'polygon', attrs: { points: '270,122 312,62 354,122 326,112 312,128 296,110', fill: '#FFFFFF' } },
      { tag: 'line', attrs: { x1: 20, y1: 236, x2: 460, y2: 236, stroke: '#000000', 'stroke-width': 3 } },
      { tag: 'circle', attrs: { cx: 96, cy: 68, r: 18, fill: '#000000' } }
    ]
  },
  {
    id: 'concentric-ripples',
    title: '静水微澜',
    subtitle: 'Still Water · Ripples',
    viewBox: '0 0 480 280',
    shapes: [
      { tag: 'rect', attrs: { x: 0, y: 0, width: 480, height: 280, fill: '#FFFFFF' } },
      { tag: 'ellipse', attrs: { cx: 240, cy: 170, rx: 196, ry: 68, fill: 'none', stroke: '#888888', 'stroke-width': 1.5 } },
      { tag: 'ellipse', attrs: { cx: 240, cy: 170, rx: 148, ry: 50, fill: 'none', stroke: '#555555', 'stroke-width': 2 } },
      { tag: 'ellipse', attrs: { cx: 240, cy: 170, rx: 100, ry: 34, fill: 'none', stroke: '#000000', 'stroke-width': 2.5 } },
      { tag: 'ellipse', attrs: { cx: 240, cy: 170, rx: 52, ry: 18, fill: '#000000' } },
      { tag: 'line', attrs: { x1: 240, y1: 28, x2: 240, y2: 148, stroke: '#000000', 'stroke-width': 2, 'stroke-dasharray': '3 6' } },
      { tag: 'circle', attrs: { cx: 240, cy: 56, r: 8, fill: '#000000' } }
    ]
  }
];

function hashStr(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i += 1) {
    h = ((h << 5) + h) ^ str.charCodeAt(i);
  }
  return Math.abs(h);
}

export function getDailyGalleryItem(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') {
    return OFFLINE_GALLERY[0];
  }
  return OFFLINE_GALLERY[hashStr(dateStr) % OFFLINE_GALLERY.length];
}
