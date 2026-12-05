function isBorderGreenKey(r: number, g: number, b: number): boolean {
  const maxRB = Math.max(r, b);
  return g >= 115 && g - maxRB >= 32;
}

function isEnclosedChromaGreen(r: number, g: number, b: number): boolean {
  const maxRB = Math.max(r, b);
  return g >= 110 && g - maxRB >= 36 && g > r * 1.32 && g > b * 1.32;
}

/**
 * Removes uniform chroma-green (#00FF00) backdrops (both outer perimeter and enclosed
 * under-arm pockets) plus anti-aliased fringe feathering and green-spill suppression.
 */
export function applyChromaKeyToImageData(
  data: Uint8ClampedArray,
  w: number,
  h: number,
): void {
  const total = w * h;
  const bgMask = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const tryEnqueue = (x: number, y: number) => {
    if (x < 0 || x >= w || y < 0 || y >= h) return;
    const idx = y * w + x;
    if (bgMask[idx] !== 0) return;
    const p = idx * 4;
    if (isBorderGreenKey(data[p], data[p + 1], data[p + 2])) {
      bgMask[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < w; x++) {
    tryEnqueue(x, 0);
    tryEnqueue(x, h - 1);
  }
  for (let y = 1; y < h - 1; y++) {
    tryEnqueue(0, y);
    tryEnqueue(w - 1, y);
  }

  while (head < tail) {
    const idx = queue[head++];
    const x = idx % w;
    const y = (idx - x) / w;
    tryEnqueue(x + 1, y);
    tryEnqueue(x - 1, y);
    tryEnqueue(x, y + 1);
    tryEnqueue(x, y - 1);
  }

  for (let i = 0; i < total; i++) {
    if (bgMask[i] === 1) continue;
    const p = i * 4;
    if (isEnclosedChromaGreen(data[p], data[p + 1], data[p + 2])) {
      bgMask[i] = 1;
    }
  }

  for (let i = 0; i < total; i++) {
    if (bgMask[i] === 1) {
      data[i * 4 + 3] = 0;
    }
  }

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      if (bgMask[idx] === 1) continue;

      const hasBgNeighbor =
        bgMask[idx - 1] === 1 ||
        bgMask[idx + 1] === 1 ||
        bgMask[idx - w] === 1 ||
        bgMask[idx + w] === 1;

      if (!hasBgNeighbor) continue;

      const p = idx * 4;
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      const maxRB = Math.max(r, b);
      const greenExcess = g - maxRB;

      if (greenExcess > 6) {
        data[p + 1] = Math.min(g, Math.round((r + b) * 0.5));
        const alphaFactor = Math.max(0, Math.min(1, 1 - (greenExcess - 6) / 30));
        data[p + 3] = Math.round(data[p + 3] * alphaFactor);
      }
    }
  }
}
