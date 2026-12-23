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
