/**
 * Museum-grade 16-level grayscale woodblock / sumi-e ink / Swiss engraving SVG artworks.
 * Designed specifically for 300 PPI E Ink Carta 1300 displays.
 * Stored as structured vector definitions (patterns + primitives + text) so the UI renders
 * strictly via createElementNS without ever using innerHTML.
 */
export const OFFLINE_GALLERY = [
  {
    id: 'wuhan-yellow-crane',
    title: '黄鹤晴川',
    subtitle: 'Wuhan · Yangtze Mist',
    viewBox: '0 0 480 300',
    patterns: [
      {
        id: 'stipple-light',
        width: 8,
        height: 8,
        shapes: [
          { tag: 'circle', attrs: { cx: 2, cy: 2, r: 0.7, fill: '#B0B0B0' } },
          { tag: 'circle', attrs: { cx: 6, cy: 6, r: 0.7, fill: '#C8C8C8' } }
        ]
      },
      {
        id: 'water-hatch',
        width: 12,
        height: 6,
        shapes: [
          { tag: 'line', attrs: { x1: 0, y1: 3, x2: 8, y2: 3, stroke: '#999999', 'stroke-width': 0.8 } }
        ]
      }
    ],
    shapes: [
      // Sky with subtle E-Ink halftone paper tone
      { tag: 'rect', attrs: { x: 0, y: 0, width: 480, height: 300, fill: '#F8F8F8' } },
      { tag: 'rect', attrs: { x: 0, y: 0, width: 480, height: 185, fill: 'url(#stipple-light)' } },
      // Luminous full moon with soft halo ring
      { tag: 'circle', attrs: { cx: 368, cy: 76, r: 42, fill: '#EAEAEA' } },
      { tag: 'circle', attrs: { cx: 368, cy: 76, r: 30, fill: '#FFFFFF', stroke: '#888888', 'stroke-width': 1 } },
      // Distant misty Yangtze hills (5 calibrated grayscale planes)
      { tag: 'path', attrs: { d: 'M0 165 Q75 118 165 148 T335 132 T480 154 L480 210 L0 210 Z', fill: '#E2E2E2' } },
      { tag: 'path', attrs: { d: 'M0 176 Q110 132 215 164 T425 144 L480 158 L480 215 L0 215 Z', fill: '#C8C8C8' } },
      { tag: 'path', attrs: { d: 'M0 186 Q95 154 195 178 T385 162 L480 178 L480 220 L0 220 Z', fill: '#9A9A9A' } },
      // Snake Hill promontory supporting Yellow Crane Pavilion
      { tag: 'path', attrs: { d: 'M0 198 Q68 156 146 156 Q205 156 262 198 L262 222 L0 222 Z', fill: '#4A4A4A' } },
      { tag: 'path', attrs: { d: 'M0 206 Q54 178 118 182 Q178 186 232 212 L0 218 Z', fill: '#1E1E1E' } },
      // Multi-tiered Yellow Crane Pavilion (黄鹤楼) crisp ink silhouette
      { tag: 'rect', attrs: { x: 112, y: 146, width: 64, height: 14, fill: '#111111' } },
      { tag: 'path', attrs: { d: 'M98 148 Q144 138 190 148 L184 143 Q144 135 104 143 Z', fill: '#000000' } },
      { tag: 'rect', attrs: { x: 118, y: 128, width: 52, height: 14, fill: '#1A1A1A' } },
      { tag: 'path', attrs: { d: 'M104 130 Q144 120 184 130 L178 124 Q144 116 110 124 Z', fill: '#000000' } },
      { tag: 'rect', attrs: { x: 125, y: 112, width: 38, height: 12, fill: '#1A1A1A' } },
      { tag: 'path', attrs: { d: 'M112 114 Q144 103 176 114 L169 107 Q144 98 119 107 Z', fill: '#000000' } },
      { tag: 'rect', attrs: { x: 132, y: 98, width: 24, height: 10, fill: '#111111' } },
      { tag: 'path', attrs: { d: 'M122 100 Q144 84 166 100 L158 93 L144 76 L130 93 Z', fill: '#000000' } },
      { tag: 'line', attrs: { x1: 144, y1: 68, x2: 144, y2: 78, stroke: '#000000', 'stroke-width': 2 } },
      // Pavilion lit window slits in crisp paper white
      { tag: 'rect', attrs: { x: 132, y: 132, width: 4, height: 6, fill: '#FFFFFF' } },
      { tag: 'rect', attrs: { x: 142, y: 132, width: 4, height: 6, fill: '#FFFFFF' } },
      { tag: 'rect', attrs: { x: 152, y: 132, width: 4, height: 6, fill: '#FFFFFF' } },
      { tag: 'rect', attrs: { x: 138, y: 115, width: 4, height: 5, fill: '#FFFFFF' } },
      { tag: 'rect', attrs: { x: 146, y: 115, width: 4, height: 5, fill: '#FFFFFF' } },
      // Yangtze river water plane with mist & ripples
      { tag: 'rect', attrs: { x: 0, y: 210, width: 480, height: 90, fill: '#FFFFFF' } },
      { tag: 'rect', attrs: { x: 0, y: 214, width: 480, height: 34, fill: 'url(#water-hatch)' } },
      { tag: 'line', attrs: { x1: 0, y1: 210, x2: 480, y2: 210, stroke: '#222222', 'stroke-width': 1.5 } },
      { tag: 'line', attrs: { x1: 24, y1: 232, x2: 220, y2: 232, stroke: '#555555', 'stroke-width': 1.2 } },
      { tag: 'line', attrs: { x1: 280, y1: 240, x2: 454, y2: 240, stroke: '#555555', 'stroke-width': 1.2 } },
      { tag: 'line', attrs: { x1: 60, y1: 258, x2: 396, y2: 258, stroke: '#888888', 'stroke-width': 1.2 } },
      { tag: 'line', attrs: { x1: 112, y1: 274, x2: 344, y2: 274, stroke: '#AAAAAA', 'stroke-width': 1 } },
      // Lone wooden river skiff & boatman
      { tag: 'path', attrs: { d: 'M304 248 Q334 256 364 246 L354 254 Q334 258 312 254 Z', fill: '#000000' } },
      { tag: 'path', attrs: { d: 'M326 248 Q332 238 342 248 Z', fill: '#333333' } },
      { tag: 'line', attrs: { x1: 318, y1: 241, x2: 318, y2: 249, stroke: '#000000', 'stroke-width': 2 } },
      { tag: 'line', attrs: { x1: 318, y1: 244, x2: 306, y2: 256, stroke: '#000000', 'stroke-width': 1.2 } },
      // Two distant cranes in sky
      { tag: 'path', attrs: { d: 'M246 82 Q252 76 258 81 Q264 76 270 82', fill: 'none', stroke: '#222222', 'stroke-width': 1.5 } },
      { tag: 'path', attrs: { d: 'M278 96 Q283 92 288 95 Q293 92 298 96', fill: 'none', stroke: '#444444', 'stroke-width': 1.3 } },
      // Vertical traditional colophon seal "江城"
      { tag: 'rect', attrs: { x: 26, y: 24, width: 26, height: 58, fill: '#FFFFFF', stroke: '#111111', 'stroke-width': 1.8 } },
      { tag: 'text', attrs: { x: 39, y: 47, 'text-anchor': 'middle', 'font-size': 16, 'font-weight': 700, fill: '#111111', 'font-family': 'serif' }, text: '江' },
      { tag: 'text', attrs: { x: 39, y: 71, 'text-anchor': 'middle', 'font-size': 16, 'font-weight': 700, fill: '#111111', 'font-family': 'serif' }, text: '城' }
    ]
  },
  {
    id: 'pine-moon-woodblock',
    title: '松月清影',
    subtitle: 'Woodblock · Pine & Full Moon',
    viewBox: '0 0 480 300',
    patterns: [
      {
        id: 'night-stars',
        width: 16,
        height: 16,
        shapes: [
          { tag: 'circle', attrs: { cx: 3, cy: 4, r: 0.6, fill: '#555555' } },
          { tag: 'circle', attrs: { cx: 12, cy: 11, r: 0.7, fill: '#666666' } }
        ]
      }
    ],
    shapes: [
      // Bright high-key woodblock paper sky (optimized for reflective E-Ink — never muddy dark)
      { tag: 'rect', attrs: { x: 0, y: 0, width: 480, height: 300, fill: '#F7F7F7' } },
      { tag: 'rect', attrs: { x: 0, y: 0, width: 480, height: 220, fill: 'url(#night-stars)' } },
      // Radiant white full moon with crisp ink ring
      { tag: 'circle', attrs: { cx: 296, cy: 132, r: 88, fill: '#EAEAEA' } },
      { tag: 'circle', attrs: { cx: 296, cy: 132, r: 74, fill: '#FFFFFF', stroke: '#222222', 'stroke-width': 1.5 } },
      // Subtle lunar mare texture in pale ink gray
      { tag: 'path', attrs: { d: 'M252 108 Q272 96 286 112 Q274 128 258 122 Z', fill: '#E8E8E8' } },
      { tag: 'path', attrs: { d: 'M314 142 Q336 132 346 156 Q326 172 308 160 Z', fill: '#ECECEC' } },
      // Distant misty ridge at bottom
      { tag: 'path', attrs: { d: 'M0 248 Q120 218 240 244 T480 232 L480 300 L0 300 Z', fill: '#CCCCCC' } },
      { tag: 'path', attrs: { d: 'M0 264 Q150 244 310 268 T480 258 L480 300 L0 300 Z', fill: '#222222' } },
      // Sculpted twisting pine bough entering from top-left
      { tag: 'path', attrs: { d: 'M0 44 Q72 64 136 96 Q196 126 264 114 Q314 106 344 122', fill: 'none', stroke: '#000000', 'stroke-width': 11, 'stroke-linecap': 'round' } },
      { tag: 'path', attrs: { d: 'M126 92 Q154 62 214 54', fill: 'none', stroke: '#000000', 'stroke-width': 6, 'stroke-linecap': 'round' } },
      { tag: 'path', attrs: { d: 'M184 114 Q162 152 118 168', fill: 'none', stroke: '#000000', 'stroke-width': 5, 'stroke-linecap': 'round' } },
      // Layered pine needle fan clusters
      { tag: 'path', attrs: { d: 'M172 56 L192 34 L204 54 L222 36 L232 58 L248 44 L244 64 L182 64 Z', fill: '#000000' } },
      { tag: 'path', attrs: { d: 'M242 112 L262 88 L274 108 L294 88 L306 112 L326 96 L332 118 L248 120 Z', fill: '#000000' } },
      { tag: 'path', attrs: { d: 'M316 122 L336 102 L348 120 L366 104 L374 126 L320 128 Z', fill: '#000000' } },
      { tag: 'path', attrs: { d: 'M74 166 L94 142 L112 162 L130 144 L144 168 L158 152 L156 176 L80 174 Z', fill: '#000000' } },
      { tag: 'path', attrs: { d: 'M16 74 L38 50 L56 72 L78 52 L92 78 L22 82 Z', fill: '#000000' } },
      // Crisp white highlight needles for woodblock depth
      { tag: 'line', attrs: { x1: 266, y1: 108, x2: 262, y2: 94, stroke: '#888888', 'stroke-width': 1 } },
      { tag: 'line', attrs: { x1: 294, y1: 108, x2: 294, y2: 92, stroke: '#888888', 'stroke-width': 1 } },
      // Soaring crane across the moon
      { tag: 'path', attrs: { d: 'M274 162 Q294 146 314 158 Q332 146 350 160 Q330 156 314 164 Q296 156 274 162 Z', fill: '#111111' } },
      // White hairline woodblock frame inset
      { tag: 'rect', attrs: { x: 12, y: 12, width: 456, height: 276, fill: 'none', stroke: '#CCCCCC', 'stroke-width': 1.2 } }
    ]
  },
  {
    id: 'ukiyo-wave-peak',
    title: '沧浪雪峰',
    subtitle: 'Engraving · Wave & Peak',
    viewBox: '0 0 480 300',
    patterns: [
      {
        id: 'sky-lines',
        width: 10,
        height: 6,
        shapes: [
          { tag: 'line', attrs: { x1: 0, y1: 3, x2: 10, y2: 3, stroke: '#DCDCDC', 'stroke-width': 1 } }
        ]
      }
    ],
    shapes: [
      { tag: 'rect', attrs: { x: 0, y: 0, width: 480, height: 300, fill: '#FFFFFF' } },
      { tag: 'rect', attrs: { x: 0, y: 0, width: 480, height: 170, fill: 'url(#sky-lines)' } },
      // Rising sun disc in deep charcoal
      { tag: 'circle', attrs: { cx: 374, cy: 76, r: 32, fill: '#222222' } },
      // Distant sharp snow-capped mountain peak
      { tag: 'polygon', attrs: { points: '234,218 332,96 436,218', fill: '#555555' } },
      { tag: 'polygon', attrs: { points: '302,134 332,96 364,134 344,126 332,140 318,126', fill: '#FFFFFF' } },
      // Layered monochrome woodblock waves (back -> front)
      { tag: 'path', attrs: { d: 'M0 198 Q88 158 186 196 T372 184 T480 202 L480 300 L0 300 Z', fill: '#BDBDBD' } },
      { tag: 'path', attrs: { d: 'M0 218 Q62 124 154 114 Q216 108 238 148 Q206 136 176 154 Q146 174 176 208 Q242 224 328 198 T480 218 L480 300 L0 300 Z', fill: '#333333' } },
      // White engraving foam claws on wave crest
      { tag: 'path', attrs: { d: 'M152 114 Q192 106 238 148 Q222 128 202 126 Q216 118 228 122 Q196 102 152 114 Z', fill: '#FFFFFF', stroke: '#111111', 'stroke-width': 1.2 } },
      { tag: 'circle', attrs: { cx: 248, cy: 136, r: 4, fill: '#FFFFFF', stroke: '#111111', 'stroke-width': 1.2 } },
      { tag: 'circle', attrs: { cx: 260, cy: 148, r: 3, fill: '#FFFFFF', stroke: '#111111', 'stroke-width': 1.2 } },
      { tag: 'circle', attrs: { cx: 234, cy: 118, r: 3.5, fill: '#FFFFFF', stroke: '#111111', 'stroke-width': 1.2 } },
      // Concentric inner wave stripes
      { tag: 'path', attrs: { d: 'M24 236 Q96 156 174 142', fill: 'none', stroke: '#888888', 'stroke-width': 2 } },
      { tag: 'path', attrs: { d: 'M46 254 Q112 184 184 168', fill: 'none', stroke: '#AAAAAA', 'stroke-width': 2 } },
      // Foreground deep-black surge
      { tag: 'path', attrs: { d: 'M0 248 Q128 214 256 252 T480 240 L480 300 L0 300 Z', fill: '#111111' } },
      { tag: 'path', attrs: { d: 'M24 274 Q140 248 264 278 T460 268', fill: 'none', stroke: '#777777', 'stroke-width': 1.8 } },
      { tag: 'path', attrs: { d: 'M64 290 Q180 272 308 292 T470 284', fill: 'none', stroke: '#CCCCCC', 'stroke-width': 1.5 } }
    ]
  },
  {
    id: 'rain-window-tea',
    title: '雨窗茶烟',
    subtitle: 'Quiet Study · Bamboo & Tea',
    viewBox: '0 0 480 300',
    patterns: [
      {
        id: 'rain-strokes',
        width: 24,
        height: 24,
        shapes: [
          { tag: 'line', attrs: { x1: 16, y1: 0, x2: 10, y2: 16, stroke: '#B4B4B4', 'stroke-width': 0.9 } },
          { tag: 'line', attrs: { x1: 6, y1: 8, x2: 0, y2: 24, stroke: '#CFCFCF', 'stroke-width': 0.8 } }
        ]
      }
    ],
    shapes: [
      // Misty garden backdrop with slanted rain
      { tag: 'rect', attrs: { x: 0, y: 0, width: 480, height: 300, fill: '#F4F4F4' } },
      { tag: 'rect', attrs: { x: 34, y: 20, width: 412, height: 204, fill: 'url(#rain-strokes)' } },
      // Exterior layered bamboo grove in 3 grayscale depths
      { tag: 'line', attrs: { x1: 104, y1: 224, x2: 118, y2: 20, stroke: '#BBBBBB', 'stroke-width': 5 } },
      { tag: 'line', attrs: { x1: 352, y1: 224, x2: 340, y2: 20, stroke: '#BBBBBB', 'stroke-width': 4 } },
      { tag: 'line', attrs: { x1: 154, y1: 224, x2: 146, y2: 20, stroke: '#666666', 'stroke-width': 6 } },
      { tag: 'line', attrs: { x1: 298, y1: 224, x2: 312, y2: 20, stroke: '#444444', 'stroke-width': 5 } },
      // Bamboo leaves
      { tag: 'path', attrs: { d: 'M148 92 Q186 70 220 78 Q186 92 148 92 Z', fill: '#555555' } },
      { tag: 'path', attrs: { d: 'M148 124 Q108 106 78 118 Q112 130 148 124 Z', fill: '#666666' } },
      { tag: 'path', attrs: { d: 'M304 114 Q346 96 382 104 Q344 120 304 114 Z', fill: '#333333' } },
      { tag: 'path', attrs: { d: 'M304 144 Q264 128 232 140 Q268 152 304 144 Z', fill: '#444444' } },
      // Architectural lattice window frame
      { tag: 'rect', attrs: { x: 0, y: 0, width: 480, height: 22, fill: '#1A1A1A' } },
      { tag: 'rect', attrs: { x: 0, y: 0, width: 34, height: 230, fill: '#1A1A1A' } },
      { tag: 'rect', attrs: { x: 446, y: 0, width: 34, height: 230, fill: '#1A1A1A' } },
      { tag: 'line', attrs: { x1: 172, y1: 22, x2: 172, y2: 224, stroke: '#222222', 'stroke-width': 4 } },
      { tag: 'line', attrs: { x1: 308, y1: 22, x2: 308, y2: 224, stroke: '#222222', 'stroke-width': 4 } },
      { tag: 'line', attrs: { x1: 34, y1: 120, x2: 446, y2: 120, stroke: '#222222', 'stroke-width': 2.5 } },
      // Study windowsill tabletop
      { tag: 'rect', attrs: { x: 0, y: 224, width: 480, height: 76, fill: '#E5E5E5' } },
      { tag: 'line', attrs: { x1: 0, y1: 224, x2: 480, y2: 224, stroke: '#000000', 'stroke-width': 3 } },
      { tag: 'line', attrs: { x1: 0, y1: 242, x2: 480, y2: 242, stroke: '#888888', 'stroke-width': 1 } },
      // Ceramic dark teapot & teacup on sill
      { tag: 'ellipse', attrs: { cx: 214, cy: 256, rx: 32, ry: 20, fill: '#111111' } },
      { tag: 'rect', attrs: { x: 196, y: 234, width: 36, height: 6, fill: '#222222' } },
      { tag: 'circle', attrs: { cx: 214, cy: 231, r: 4, fill: '#111111' } },
      { tag: 'path', attrs: { d: 'M244 248 Q262 246 258 260 Q254 268 242 264', fill: 'none', stroke: '#111111', 'stroke-width': 4 } },
      { tag: 'path', attrs: { d: 'M184 252 Q166 244 162 232', fill: 'none', stroke: '#111111', 'stroke-width': 4.5, 'stroke-linecap': 'round' } },
      // Small ceramic teacup
      { tag: 'path', attrs: { d: 'M284 252 L314 252 L310 272 Q299 276 288 272 Z', fill: '#333333' } },
      { tag: 'line', attrs: { x1: 278, y1: 274, x2: 320, y2: 274, stroke: '#000000', 'stroke-width': 2 } },
      // Delicate curling tea steam rising against window
      { tag: 'path', attrs: { d: 'M296 244 Q288 224 300 206 T294 170', fill: 'none', stroke: '#777777', 'stroke-width': 1.8, 'stroke-dasharray': '4 3' } },
      { tag: 'path', attrs: { d: 'M304 242 Q314 226 304 210 T310 182', fill: 'none', stroke: '#999999', 'stroke-width': 1.4 } }
    ]
  },
  {
    id: 'swiss-celestial-wuhan',
    title: '江城星象',
    subtitle: 'Swiss Grid · 30°35\'N 114°18\'E',
    viewBox: '0 0 480 300',
    patterns: [
      {
        id: 'dot-grid',
        width: 14,
        height: 14,
        shapes: [
          { tag: 'circle', attrs: { cx: 7, cy: 7, r: 0.75, fill: '#B8B8B8' } }
        ]
      }
    ],
    shapes: [
      { tag: 'rect', attrs: { x: 0, y: 0, width: 480, height: 300, fill: '#FFFFFF' } },
      { tag: 'rect', attrs: { x: 16, y: 16, width: 448, height: 268, fill: 'url(#dot-grid)', stroke: '#222222', 'stroke-width': 1.5 } },
      // Precision meridian axes
      { tag: 'line', attrs: { x1: 240, y1: 16, x2: 240, y2: 284, stroke: '#888888', 'stroke-width': 1 } },
      { tag: 'line', attrs: { x1: 16, y1: 150, x2: 464, y2: 150, stroke: '#888888', 'stroke-width': 1 } },
      // Concentric celestial astrolabe rings
      { tag: 'circle', attrs: { cx: 240, cy: 150, r: 108, fill: 'none', stroke: '#111111', 'stroke-width': 2.2 } },
      { tag: 'circle', attrs: { cx: 240, cy: 150, r: 96, fill: 'none', stroke: '#777777', 'stroke-width': 1, 'stroke-dasharray': '2 6' } },
      { tag: 'circle', attrs: { cx: 240, cy: 150, r: 66, fill: '#F2F2F2', stroke: '#222222', 'stroke-width': 1.5 } },
      // Bold Swiss quarter wedge
      { tag: 'path', attrs: { d: 'M240 84 A66 66 0 0 1 306 150 L240 150 Z', fill: '#111111' } },
      { tag: 'path', attrs: { d: 'M240 216 A66 66 0 0 1 174 150 L240 150 Z', fill: '#CCCCCC' } },
      { tag: 'circle', attrs: { cx: 240, cy: 150, r: 14, fill: '#FFFFFF', stroke: '#000000', 'stroke-width': 2.5 } },
      // 5 Moon Phases across top-left & bottom-right in calibrated grayscale
      { tag: 'circle', attrs: { cx: 56, cy: 52, r: 12, fill: '#111111' } },
      { tag: 'circle', attrs: { cx: 90, cy: 52, r: 12, fill: '#555555' } },
      { tag: 'circle', attrs: { cx: 124, cy: 52, r: 12, fill: '#999999' } },
      { tag: 'circle', attrs: { cx: 158, cy: 52, r: 12, fill: '#D8D8D8', stroke: '#555555', 'stroke-width': 1 } },
      { tag: 'circle', attrs: { cx: 192, cy: 52, r: 12, fill: '#FFFFFF', stroke: '#111111', 'stroke-width': 1.5 } },
      // Typography annotations
      { tag: 'text', attrs: { x: 34, y: 266, 'font-size': 12, 'font-weight': 700, fill: '#222222', 'letter-spacing': 2 }, text: 'WUHAN · 30°35\'N 114°18\'E' },
      { tag: 'text', attrs: { x: 444, y: 48, 'text-anchor': 'end', 'font-size': 12, 'font-weight': 700, fill: '#222222', 'letter-spacing': 2 }, text: 'CARTA 1300 · 300 PPI' }
    ]
  },
  {
    id: 'six-shade-mountains',
    title: '层峦叠嶂',
    subtitle: 'Song Shan-Shui · Six Shades',
    viewBox: '0 0 480 300',
    patterns: [
      {
        id: 'mist-stipple',
        width: 10,
        height: 10,
        shapes: [
          { tag: 'circle', attrs: { cx: 5, cy: 5, r: 0.65, fill: '#CCCCCC' } }
        ]
      }
    ],
    shapes: [
      { tag: 'rect', attrs: { x: 0, y: 0, width: 480, height: 300, fill: '#FFFFFF' } },
      // 6 calibrated ink-wash mountain planes receding into white mist
      { tag: 'path', attrs: { d: 'M0 156 Q68 82 148 124 Q224 64 316 116 Q396 76 480 128 L480 300 L0 300 Z', fill: '#EAEAEA' } },
      { tag: 'rect', attrs: { x: 0, y: 122, width: 480, height: 24, fill: 'url(#mist-stipple)' } },
      { tag: 'path', attrs: { d: 'M0 178 Q84 114 178 156 Q268 102 362 152 Q424 124 480 158 L480 300 L0 300 Z', fill: '#CCCCCC' } },
      { tag: 'path', attrs: { d: 'M0 202 Q104 148 212 184 Q314 134 414 182 L480 170 L480 300 L0 300 Z', fill: '#9A9A9A' } },
      { tag: 'path', attrs: { d: 'M0 226 Q92 178 192 214 Q298 172 406 218 L480 204 L480 300 L0 300 Z', fill: '#666666' } },
      { tag: 'path', attrs: { d: 'M0 250 Q126 208 248 242 Q358 206 480 238 L480 300 L0 300 Z', fill: '#333333' } },
      { tag: 'path', attrs: { d: 'M0 272 Q140 248 286 274 T480 264 L480 300 L0 300 Z', fill: '#111111' } },
      // Tiny lone pavilion on mid-ridge
      { tag: 'path', attrs: { d: 'M176 176 L192 168 L208 176 Z', fill: '#111111' } },
      { tag: 'line', attrs: { x1: 184, y1: 176, x2: 184, y2: 186, stroke: '#111111', 'stroke-width': 1.5 } },
      { tag: 'line', attrs: { x1: 200, y1: 176, x2: 200, y2: 186, stroke: '#111111', 'stroke-width': 1.5 } },
      // Distant wild geese in V formation
      { tag: 'path', attrs: { d: 'M324 58 Q329 53 334 57 Q339 53 344 58', fill: 'none', stroke: '#444444', 'stroke-width': 1.3 } },
      { tag: 'path', attrs: { d: 'M348 68 Q352 64 356 67 Q360 64 364 68', fill: 'none', stroke: '#666666', 'stroke-width': 1.2 } },
      { tag: 'path', attrs: { d: 'M368 56 Q372 52 376 55 Q380 52 384 56', fill: 'none', stroke: '#777777', 'stroke-width': 1.1 } },
      // Colophon seal "静观"
      { tag: 'rect', attrs: { x: 24, y: 22, width: 26, height: 56, fill: '#FFFFFF', stroke: '#222222', 'stroke-width': 1.5 } },
      { tag: 'text', attrs: { x: 37, y: 44, 'text-anchor': 'middle', 'font-size': 15, 'font-weight': 700, fill: '#222222', 'font-family': 'serif' }, text: '静' },
      { tag: 'text', attrs: { x: 37, y: 68, 'text-anchor': 'middle', 'font-size': 15, 'font-weight': 700, fill: '#222222', 'font-family': 'serif' }, text: '观' }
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
