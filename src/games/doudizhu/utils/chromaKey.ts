import { useEffect, useState } from 'react';

const processedCache = new Map<string, string>();
const inflightCache = new Map<string, Promise<string>>();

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
async function processChromaKeyUrl(src: string): Promise<string> {
  const cached = processedCache.get(src);
  if (cached) return cached;

  const existing = inflightCache.get(src);
  if (existing) return existing;

  const promise = new Promise<string>((resolve) => {
    if (typeof document === 'undefined' || typeof Image === 'undefined') {
      resolve(src);
      return;
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';

    img.onload = () => {
      try {
        const naturalW = img.naturalWidth || img.width;
        const naturalH = img.naturalHeight || img.height;
        if (naturalW <= 0 || naturalH <= 0) {
          resolve(src);
          return;
        }

        const maxDim = 560;
        const scale = Math.min(1, maxDim / Math.max(naturalW, naturalH));
        const w = Math.max(1, Math.round(naturalW * scale));
        const h = Math.max(1, Math.round(naturalH * scale));

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve(src);
          return;
        }

        ctx.drawImage(img, 0, 0, w, h);
        const imageData = ctx.getImageData(0, 0, w, h);
        const data = imageData.data;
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

        // Secondary pass for enclosed vivid chroma-green pockets (e.g. under bent arms)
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

        // 2-pixel boundary fringe feathering & green-spill suppression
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

        ctx.putImageData(imageData, 0, 0);
        const resultUrl = canvas.toDataURL('image/png');
        processedCache.set(src, resultUrl);
        resolve(resultUrl);
      } catch {
        resolve(src);
      }
    };

    img.onerror = () => resolve(src);
    img.src = src;
  });

  inflightCache.set(src, promise);
  promise.finally(() => inflightCache.delete(src));
  return promise;
}

export function useChromaKeyImage(src: string): {
  resolvedSrc: string;
  isProcessed: boolean;
} {
  const [resolvedSrc, setResolvedSrc] = useState<string>(() => processedCache.get(src) ?? src);
  const [isReady, setIsReady] = useState<boolean>(() => processedCache.has(src));

  useEffect(() => {
    const cached = processedCache.get(src);
    if (cached) {
      setResolvedSrc(cached);
      setIsReady(true);
      return;
    }

    setIsReady(false);
    let cancelled = false;
    processChromaKeyUrl(src).then((out) => {
      if (!cancelled) {
        setResolvedSrc(out);
        setIsReady(true);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [src]);

  return {
    resolvedSrc,
    isProcessed: isReady,
  };
}
