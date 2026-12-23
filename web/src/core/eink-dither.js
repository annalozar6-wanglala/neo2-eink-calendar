/**
 * Real-time client-side E-Ink Image Processing Engine for 300 PPI Carta 1300.
 * Incorporates TRMNL e-paper imaging best practices:
 * 1. Adaptive percentile white-point & black-point stretching (turns aged paper / dim skies crisp white)
 * 2. Reflective E-Ink Gamma Lift (gamma 1.38..1.72) so shadows never crush into muddy charcoal
 * 3. Choice of Atkinson 1-bit monochrome woodblock dithering (default for crisp e-paper prints)
 *    or 16-level Carta 1300 sumi-e grayscale quantization
 * 4. Contain-fit museum mat framing on pure #FFFFFF paper (no awkward artwork cropping)
 */

function clampByte(v) {
  if (v < 0) return 0;
  if (v > 255) return 255;
  return v;
}

/**
 * Pure pixel buffer processor (testable in Node & JSDOM).
 * Mutates `data` (Uint8ClampedArray RGBA) in place.
 */
export function processImageDataForEink(imageData, mode = 'atkinson') {
  const { width, height, data } = imageData;
  const len = width * height;
  const lum = new Float32Array(len);
  const hist = new Uint32Array(256);

  let sumLum = 0;
  for (let i = 0; i < len; i += 1) {
    const p = i * 4;
    const raw = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
    lum[i] = raw;
    sumLum += raw;
    hist[Math.min(255, Math.max(0, Math.round(raw)))] += 1;
  }

  // Compute 4th and 92nd luminance percentiles for TRMNL-style paper-white normalization
  const lowTarget = Math.floor(len * 0.04);
  const highTarget = Math.floor(len * 0.92);
  let acc = 0;
  let p04 = 0;
  let p92 = 255;
  let foundLow = false;
  for (let b = 0; b < 256; b += 1) {
    acc += hist[b];
    if (!foundLow && acc >= lowTarget) {
      p04 = b;
      foundLow = true;
    }
    if (acc >= highTarget) {
      p92 = b;
      break;
    }
  }

  const meanLum = len > 0 ? sumLum / len : 128;
  // High-key crisp ink-on-white illustrations (AI woodcut/sumi-e/line art) need minimal gamma lift so delicate strokes stay deep black
  const isHighKeyInkArt = meanLum >= 195 && p92 >= 245;
  const gamma = isHighKeyInkArt ? 1.06 : (meanLum < 95 ? 1.68 : (meanLum < 135 ? 1.48 : 1.32));
  const invGamma = 1 / gamma;
  const shouldStretch = !isHighKeyInkArt && (p92 - p04) >= 24;
  const range = Math.max(1, p92 - p04);

  for (let i = 0; i < len; i += 1) {
    let norm = shouldStretch ? (lum[i] - p04) / range : (lum[i] / 255);
    if (norm < 0) norm = 0;
    else if (norm > 1) norm = 1;
    // Gamma lift opens up dark midtones on e-paper, followed by crisp highlight/ink contrast
    const lifted = Math.pow(norm, invGamma);
    const boosted = (lifted - 0.5) * 1.12 + 0.5;
    lum[i] = clampByte(boosted * 255);
  }

  if (mode === 'atkinson') {
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const idx = y * width + x;
        const oldVal = lum[idx];
        const newVal = oldVal >= 128 ? 255 : 0;
        lum[idx] = newVal;
        const err = (oldVal - newVal) / 8; // Atkinson diffuses 6/8 of error for airy paper whites & sharp ink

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

  // 16-level Carta 1300 sumi-e grayscale with gentle Floyd-Steinberg diffusion across 16 steps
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
 * Draw an HTMLImageElement onto target canvas using TRMNL-style contain framing
 * on crisp white museum mat paper, then apply E-Ink pixel processing to the artwork region.
 */
export function renderEinkCanvas(img, canvas, mode = 'atkinson', options = {}) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return false;

  const tw = canvas.width;
  const th = canvas.height;
  const sw = img.naturalWidth || img.width;
  const sh = img.naturalHeight || img.height;
  if (!sw || !sh || !tw || !th) return false;

  const fitMode = options.fit || 'contain';

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, tw, th);

  let dx = 0;
  let dy = 0;
  let dw = tw;
  let dh = th;

  if (fitMode === 'cover') {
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
    ctx.drawImage(img, sx, sy, cw, ch, 0, 0, tw, th);
  } else {
    // TRMNL museum mat: contain whole print cleanly with generous crisp white breathing margin
    const pad = 10;
    const availW = Math.max(1, tw - pad * 2);
    const availH = Math.max(1, th - pad * 2);
    const scale = Math.min(availW / sw, availH / sh);
    dw = Math.max(1, Math.round(sw * scale));
    dh = Math.max(1, Math.round(sh * scale));
    dx = Math.floor((tw - dw) / 2);
    dy = Math.floor((th - dh) / 2);
    ctx.drawImage(img, 0, 0, sw, sh, dx, dy, dw, dh);
  }

  try {
    const imageData = ctx.getImageData(dx, dy, dw, dh);
    processImageDataForEink(imageData, mode);
    ctx.putImageData(imageData, dx, dy);
    return true;
  } catch {
    // Canvas tainted (e.g. external image without CORS); CSS grayscale filter handles fallback cleanly
    return false;
  }
}
