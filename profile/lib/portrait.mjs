import { access } from 'node:fs/promises';
import sharp from 'sharp';

const GRID = 40;

function colorDist(a, b) {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

function luminance(r, g, b) {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export async function loadPortraitLevels(imagePath) {
  try {
    await access(imagePath);
  } catch {
    return null;
  }

  const { data, info } = await sharp(imagePath)
    .resize(GRID, GRID, {
      fit: 'cover',
      position: 'attention',
    })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const channels = info.channels;
  const pixels = [];
  for (let i = 0; i < GRID * GRID; i++) {
    const off = i * channels;
    pixels.push([data[off], data[off + 1], data[off + 2], data[off + 3]]);
  }

  // Sample top border + upper-left/upper-right edges so dark shoulders along the bottom
  // of a headshot never contaminate background color detection.
  const borderSamples = [];
  const upperH = Math.floor(GRID * 0.45);
  for (let x = 0; x < GRID; x++) {
    borderSamples.push(pixels[x]);
  }
  for (let y = 1; y < upperH; y++) {
    borderSamples.push(pixels[y * GRID]);
    borderSamples.push(pixels[y * GRID + (GRID - 1)]);
  }

  const opaqueBorder = borderSamples.filter((p) => p[3] > 20);
  const avgBg = opaqueBorder.reduce(
    (acc, p) => [acc[0] + p[0], acc[1] + p[1], acc[2] + p[2], acc[3] + 1],
    [0, 0, 0, 0]
  );
  const hasBgRef = avgBg[3] > 0;
  const bgColor = hasBgRef
    ? [avgBg[0] / avgBg[3], avgBg[1] / avgBg[3], avgBg[2] / avgBg[3]]
    : [255, 255, 255];

  // Check how uniform the upper border actually is
  const borderVariance = hasBgRef
    ? opaqueBorder.reduce((sum, p) => sum + colorDist(p, bgColor), 0) / opaqueBorder.length
    : 999;
  const plainBgDetected = borderVariance < 32;

  const isBg = Array(GRID * GRID).fill(false);
  for (let i = 0; i < pixels.length; i++) {
    if (pixels[i][3] < 32) isBg[i] = true;
  }

  // Flood-fill plain background from the outer border so interior light areas (e.g. shirt collar) stay intact
  if (plainBgDetected) {
    const threshold = 34;
    const queue = [];
    const seen = new Uint8Array(GRID * GRID);
    const tryPush = (idx) => {
      if (seen[idx]) return;
      seen[idx] = 1;
      if (colorDist(pixels[idx], bgColor) < threshold || pixels[idx][3] < 32) {
        isBg[idx] = true;
        queue.push(idx);
      }
    };
    for (let x = 0; x < GRID; x++) {
      tryPush(x);
      tryPush((GRID - 1) * GRID + x);
    }
    for (let y = 1; y < GRID - 1; y++) {
      tryPush(y * GRID);
      tryPush(y * GRID + (GRID - 1));
    }
    let head = 0;
    while (head < queue.length) {
      const idx = queue[head++];
      const x = idx % GRID;
      const y = (idx - x) / GRID;
      if (x > 0) tryPush(idx - 1);
      if (x < GRID - 1) tryPush(idx + 1);
      if (y > 0) tryPush(idx - GRID);
      if (y < GRID - 1) tryPush(idx + GRID);
    }
  }

  // Compute luminance range across foreground pixels (trimming 2% outliers from resizing)
  const fgLums = [];
  for (let i = 0; i < pixels.length; i++) {
    if (!isBg[i]) {
      fgLums.push(luminance(pixels[i][0], pixels[i][1], pixels[i][2]));
    }
  }
  fgLums.sort((a, b) => a - b);

  const loIdx = Math.floor(fgLums.length * 0.02);
  const hiIdx = Math.min(fgLums.length - 1, Math.floor(fgLums.length * 0.98));
  const minLum = fgLums.length ? fgLums[loIdx] : 0;
  const maxLum = fgLums.length ? fgLums[hiIdx] : 255;
  const span = Math.max(12, maxLum - minLum);
  const flatForeground = fgLums.length > 0 && maxLum - minLum < 22;

  // Returns grid of integers 0 (empty background) .. 7 (accent shades)
  // Note: 1 = lightest/lowest intensity, 7 = darkest/strongest intensity in light mode;
  // in dark mode render.mjs flips 1..7 so bright highlights read naturally as a face.
  const levels = [];
  for (let y = 0; y < GRID; y++) {
    const row = [];
    for (let x = 0; x < GRID; x++) {
      const idx = y * GRID + x;
      if (isBg[idx]) {
        row.push(0);
        continue;
      }
      if (flatForeground) {
        // Smooth radial shading across flat identicon/logo pixels (avoids bright corner spikes)
        const radial = Math.hypot((x - 19.5) / 20, (y - 19.5) / 20);
        const shade = Math.max(3, Math.min(6, Math.round(6.1 - radial * 2.2)));
        row.push(shade);
        continue;
      }
      const lum = luminance(pixels[idx][0], pixels[idx][1], pixels[idx][2]);
      const norm = Math.max(0, Math.min(1, (lum - minLum) / span));
      // Invert luminance so darker facial features map to higher shade numbers (7 = deepest)
      const shade = 1 + Math.round((1 - norm) * 6);
      row.push(shade);
    }
    levels.push(row);
  }

  return { size: GRID, levels, plainBgDetected };
}
