const SVG_NS = 'http://www.w3.org/2000/svg';

function el(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  const keys = Object.keys(attrs);
  for (let i = 0; i < keys.length; i += 1) {
    node.setAttribute(keys[i], String(attrs[keys[i]]));
  }
  return node;
}

/**
 * Create crisp monochrome line-art SVG weather icon using safe DOM APIs (no innerHTML).
 */
export function createWeatherIconSvg(iconKey, size = 28) {
  const svg = el('svg', {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: '#000000',
    'stroke-width': 2,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true'
  });

  if (iconKey === 'clear') {
    svg.appendChild(el('circle', { cx: 12, cy: 12, r: 4.5 }));
    const rays = [
      [12, 2.5, 12, 5], [12, 19, 12, 21.5], [2.5, 12, 5, 12], [19, 12, 21.5, 12],
      [5.3, 5.3, 7, 7], [17, 17, 18.7, 18.7], [18.7, 5.3, 17, 7], [7, 17, 5.3, 18.7]
    ];
    rays.forEach(([x1, y1, x2, y2]) => svg.appendChild(el('line', { x1, y1, x2, y2 })));
  } else if (iconKey === 'partly-cloudy') {
    svg.appendChild(el('circle', { cx: 8.5, cy: 8.5, r: 3 }));
    svg.appendChild(el('line', { x1: 8.5, y1: 2.5, x2: 8.5, y2: 4 }));
    svg.appendChild(el('line', { x1: 2.5, y1: 8.5, x2: 4, y2: 8.5 }));
    svg.appendChild(el('path', { d: 'M8 18h9.5a3.5 3.5 0 0 0 .5-6.95A5 5 0 0 0 8.5 10.5 3.5 3.5 0 0 0 8 18z', fill: '#FFFFFF' }));
  } else if (iconKey === 'rain' || iconKey === 'drizzle') {
    svg.appendChild(el('path', { d: 'M6.5 14h11a3.5 3.5 0 0 0 .4-6.98A5 5 0 0 0 8.2 6.6 3.5 3.5 0 0 0 6.5 14z' }));
    svg.appendChild(el('line', { x1: 8, y1: 17, x2: 7, y2: 20.5 }));
    svg.appendChild(el('line', { x1: 12.5, y1: 17, x2: 11.5, y2: 20.5 }));
    svg.appendChild(el('line', { x1: 17, y1: 17, x2: 16, y2: 20.5 }));
  } else if (iconKey === 'snow') {
    svg.appendChild(el('path', { d: 'M6.5 14h11a3.5 3.5 0 0 0 .4-6.98A5 5 0 0 0 8.2 6.6 3.5 3.5 0 0 0 6.5 14z' }));
    svg.appendChild(el('circle', { cx: 8, cy: 18.5, r: 1, fill: '#000000' }));
    svg.appendChild(el('circle', { cx: 12, cy: 19.5, r: 1, fill: '#000000' }));
    svg.appendChild(el('circle', { cx: 16, cy: 18.5, r: 1, fill: '#000000' }));
  } else if (iconKey === 'storm') {
    svg.appendChild(el('path', { d: 'M6.5 13.5h11a3.5 3.5 0 0 0 .4-6.98A5 5 0 0 0 8.2 6.1 3.5 3.5 0 0 0 6.5 13.5z' }));
    svg.appendChild(el('polyline', { points: '13 13.5 10 18 13.5 18 11 22' }));
  } else if (iconKey === 'fog') {
    svg.appendChild(el('line', { x1: 3, y1: 8, x2: 21, y2: 8 }));
    svg.appendChild(el('line', { x1: 5, y1: 12.5, x2: 19, y2: 12.5 }));
    svg.appendChild(el('line', { x1: 3, y1: 17, x2: 21, y2: 17 }));
  } else {
    svg.appendChild(el('path', { d: 'M6.5 16.5h11a3.5 3.5 0 0 0 .4-6.98A5 5 0 0 0 8.2 9.1 3.5 3.5 0 0 0 6.5 16.5z' }));
  }
  return svg;
}

export function createSettingsIconSvg() {
  const svg = el('svg', {
    width: 22,
    height: 22,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: '#000000',
    'stroke-width': 2,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true'
  });
  svg.appendChild(el('circle', { cx: 12, cy: 12, r: 3 }));
  svg.appendChild(el('path', {
    d: 'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z'
  }));
  return svg;
}

export function createRedrawIconSvg() {
  const svg = el('svg', {
    width: 20,
    height: 20,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: '#000000',
    'stroke-width': 2.2,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true'
  });
  svg.appendChild(el('polyline', { points: '23 4 23 10 17 10' }));
  svg.appendChild(el('path', { d: 'M20.49 15a9 9 0 1 1-2.12-9.36L23 10' }));
  return svg;
}

/**
 * Traditional Chinese moon phase label from lunar day (1..30).
 */
export function getMoonPhaseInfo(lunarDay) {
  const day = Math.max(1, Math.min(30, Number(lunarDay) || 1));
  let name = '残月';
  if (day === 1 || day >= 30) name = '朔月';
  else if (day <= 6) name = '蛾眉月';
  else if (day <= 9) name = '上弦月';
  else if (day <= 14) name = '盈凸月';
  else if (day <= 16) name = '望月';
  else if (day <= 21) name = '亏凸月';
  else if (day <= 24) name = '下弦月';
  return { day, name };
}

/**
 * Crisp 2-tone astronomical moon phase glyph for 300 PPI Carta 1300 screens.
 * Lit surface is pure paper white (#FFFFFF), shadow is pure ink black (#000000).
 */
export function createMoonPhaseSvg(lunarDay, size = 14) {
  const { day, name } = getMoonPhaseInfo(lunarDay);
  const svg = el('svg', {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    role: 'img',
    'aria-label': `月相：${name}`
  });

  // Base dark moon disc
  svg.appendChild(el('circle', {
    cx: 12,
    cy: 12,
    r: 9,
    fill: '#111111',
    stroke: '#000000',
    'stroke-width': 1.8
  }));

  if (day === 1 || day >= 30) {
    // New moon: dark disc with subtle hollow hairline ring for clarity on E-Ink
    svg.appendChild(el('circle', {
      cx: 12,
      cy: 12,
      r: 5.5,
      fill: 'none',
      stroke: '#FFFFFF',
      'stroke-width': 1,
      'stroke-dasharray': '2 2'
    }));
    return svg;
  }

  if (day === 15 || day === 16) {
    // Full moon: pure paper white disc with crisp black rim
    svg.appendChild(el('circle', {
      cx: 12,
      cy: 12,
      r: 8.6,
      fill: '#FFFFFF',
      stroke: '#000000',
      'stroke-width': 1.8
    }));
    return svg;
  }

  const phase = ((day - 1) % 29.53) / 29.53;
  const rx = Math.max(0.4, Math.abs(Math.cos(phase * 2 * Math.PI)) * 8.6).toFixed(2);
  let litPath = '';
  if (phase < 0.5) {
    // Waxing: right side illuminated
    const sweepBack = phase < 0.25 ? 0 : 1;
    litPath = `M 12 3.4 A 8.6 8.6 0 0 1 12 20.6 A ${rx} 8.6 0 0 ${sweepBack} 12 3.4 Z`;
  } else {
    // Waning: left side illuminated
    const sweepBack = phase < 0.75 ? 0 : 1;
    litPath = `M 12 3.4 A 8.6 8.6 0 0 0 12 20.6 A ${rx} 8.6 0 0 ${sweepBack} 12 3.4 Z`;
  }

  svg.appendChild(el('path', { d: litPath, fill: '#FFFFFF' }));
  // Re-stroke crisp outer rim so anti-aliasing never bleeds on E-Ink
  svg.appendChild(el('circle', {
    cx: 12,
    cy: 12,
    r: 9,
    fill: 'none',
    stroke: '#000000',
    'stroke-width': 1.8
  }));
  return svg;
}

/**
 * Minimalist Swiss geometric navigation icons (16x16) for bottom tab bar.
 */
export function createNavIconSvg(tabId, isActive = false) {
  const strokeColor = isActive ? '#000000' : '#555555';
  const strokeWidth = isActive ? 2.1 : 1.7;
  const svg = el('svg', {
    width: 16,
    height: 16,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: strokeColor,
    'stroke-width': strokeWidth,
    'stroke-linecap': 'square',
    'stroke-linejoin': 'miter',
    'aria-hidden': 'true'
  });

  if (tabId === 'calendar') {
    svg.appendChild(el('rect', { x: 3, y: 5, width: 18, height: 16 }));
    svg.appendChild(el('line', { x1: 3, y1: 10, x2: 21, y2: 10 }));
    svg.appendChild(el('line', { x1: 8, y1: 2.5, x2: 8, y2: 6 }));
    svg.appendChild(el('line', { x1: 16, y1: 2.5, x2: 16, y2: 6 }));
    svg.appendChild(el('rect', { x: 7, y: 13.5, width: 4, height: 4, fill: isActive ? '#000000' : 'none' }));
  } else if (tabId === 'agenda') {
    svg.appendChild(el('rect', { x: 3.5, y: 4.5, width: 5, height: 5, fill: isActive ? '#000000' : 'none' }));
    svg.appendChild(el('line', { x1: 12, y1: 7, x2: 20.5, y2: 7 }));
    svg.appendChild(el('rect', { x: 3.5, y: 14.5, width: 5, height: 5 }));
    svg.appendChild(el('line', { x1: 12, y1: 17, x2: 20.5, y2: 17 }));
  } else if (tabId === 'news') {
    svg.appendChild(el('rect', { x: 3.5, y: 4, width: 17, height: 16 }));
    svg.appendChild(el('rect', { x: 7, y: 7.5, width: 4.5, height: 4.5, fill: isActive ? '#000000' : 'none' }));
    svg.appendChild(el('line', { x1: 14, y1: 8.5, x2: 17.5, y2: 8.5 }));
    svg.appendChild(el('line', { x1: 14, y1: 12, x2: 17.5, y2: 12 }));
    svg.appendChild(el('line', { x1: 7, y1: 16, x2: 17.5, y2: 16 }));
  } else if (tabId === 'gallery') {
    svg.appendChild(el('rect', { x: 3, y: 4.5, width: 18, height: 15 }));
    svg.appendChild(el('circle', { cx: 9, cy: 9.5, r: 1.8, fill: isActive ? '#000000' : 'none' }));
    svg.appendChild(el('polyline', { points: '4 18 10.5 12.5 14.5 16 17 13.5 20 17' }));
  }
  return svg;
}
