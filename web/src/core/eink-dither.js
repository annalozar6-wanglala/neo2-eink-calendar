/**
 * Real-time client-side E-Ink Image Processing Engine for 300 PPI Carta 1300.
 * Modes:
 * - 'grayscale16': High-contrast editorial S-curve + 16-level E-Ink quantization (0,17,34,...,255)
 * - 'atkinson': Classic Atkinson error-diffusion 1-bit monochrome engraving dithering (InkyPi / TRMNL style)
 */

function clampByte(v) {
  if (v < 0) return 0;
  if (v > 255) return 255;
  return v;
}

/**
 * Subtle editorial S-curve contrast enhancement tailored for reflective e-paper.
 */
function enhanceContrast(luma) {
  const x = luma / 255;
  // Mild S-curve around midpoint to make highlights crisp paper-white and shadows rich ink
  const curved = x < 0.5
    ? 0.5 * Math.pow(2 * x, 1.18)
    : 1 - 0.5 * Math.pow(2 * (1 - x), 1.18);
  return clampByte(curved * 255);
}

/**
 * Pure pixel buffer processor (testable in Node & JSDOM).
 * Mutates `data` (Uint8ClampedArray RGBA) in place.
 */
export function processImageDataForEink(imageData, mode = 'grayscale16') {
  const { width, height, data } = imageData;
  const len = width * height;
  const lum = new Float32Array(len);

  for (let i = 0; i < len; i += 1) {
    const p = i * 4;
    const raw = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
    lum[i] = enhanceContrast(raw);
  }

  if (mode === 'atkinson') {
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const idx = y * width + x;
        const oldVal = lum[idx];
        const newVal = oldVal >= 128 ? 255 : 0;
        lum[idx] = newVal;
        const err = (oldVal - newVal) / 8; // Atkinson diffuses 6/8 of error for crisp whites & blacks

        if (x + 1 < width) lum[idx + 1] += err;
        if (x + 2 < width) lum[idx + 2] += err;
        if (y + 1 < height) {
          if (x > 0) lum[idx + width - 1] += err;
          lum[idx + width] += err;
          if (x + 1 < width) lum[idx + width + 1] += err;
        }
        if (y + 2 < height) {
          lum[idx + width * 2] += err;
        }
      }
    }

    for (let i = 0; i < len; i += 1) {
      const p = i * 4;
      const v = lum[i] >= 128 ? 255 : 0;
      data[p] = v;
      data[p + 1] = v;
      data[p + 2] = v;
      data[p + 3] = 255;
    }
    return imageData;
  }

  // Default: 16-level Carta 1300 grayscale with gentle Floyd-Steinberg error diffusion across 16 steps
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = y * width + x;
      const oldVal = clampByte(lum[idx]);
      const level = Math.round(oldVal / 17);
      const newVal = level * 17;
      lum[idx] = newVal;
      const err = (oldVal - newVal) * 0.5;
      if (x + 1 < width) lum[idx + 1] += (err * 7) / 16;
      if (y + 1 < height) {
        if (x > 0) lum[idx + width - 1] += (err * 3) / 16;
        lum[idx + width] += (err * 5) / 16;
        if (x + 1 < width) lum[idx + width + 1] += err / 16;
      }
    }
  }

  for (let i = 0; i < len; i += 1) {
    const p = i * 4;
    const v = Math.round(clampByte(lum[i]) / 17) * 17;
    data[p] = v;
    data[p + 1] = v;
    data[p + 2] = v;
    data[p + 3] = 255;
  }
  return imageData;
}

/**
 * Draw an HTMLImageElement onto target canvas with center-cover crop and E-Ink pixel processing.
 */
export function renderEinkCanvas(img, canvas, mode = 'grayscale16') {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return false;

  const tw = canvas.width;
  const th = canvas.height;
  const sw = img.naturalWidth || img.width;
  const sh = img.naturalHeight || img.height;
  if (!sw || !sh || !tw || !th) return false;

  // Cover-crop calculation
  const targetRatio = tw / th;
  const srcRatio = sw / sh;
  let sx = 0;
  let sy = 0;
  let cw = sw;
  let ch = sh;
  if (srcRatio > targetRatio) {
    cw = Math.round(sh * targetRatio);
    sx = Math.round((sw - cw) / 2);
  } else {
    ch = Math.round(sw / targetRatio);
    sy = Math.round((sh - ch) / 2);
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, tw, th);
  ctx.drawImage(img, sx, sy, cw, ch, 0, 0, tw, th);

  try {
    const imageData = ctx.getImageData(0, 0, tw, th);
    processImageDataForEink(imageData, mode);
    ctx.putImageData(imageData, 0, 0);
    return true;
  } catch {
    // Canvas tainted (e.g. external image without CORS); CSS grayscale filter handles fallback cleanly
    return false;
  }
}
