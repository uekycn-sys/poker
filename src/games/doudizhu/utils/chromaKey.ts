import { useEffect, useState } from 'react';
import { applyChromaKeyToImageData } from './chromaKeyCore';
import type { ChromaWorkerRequest, ChromaWorkerResponse } from './chromaKey.worker';

const MAX_PORTRAIT_DIM = 560;
const processedCache = new Map<string, string>();
const inflightCache = new Map<string, Promise<string>>();

let chromaWorker: Worker | null = null;
let chromaWorkerBroken = false;
let nextJobId = 1;
const pendingJobs = new Map<number, (blob: Blob | null) => void>();

function getChromaWorker(): Worker | null {
  if (
    chromaWorkerBroken ||
    typeof Worker === 'undefined' ||
    typeof OffscreenCanvas === 'undefined' ||
    typeof createImageBitmap !== 'function'
  ) {
    return null;
  }
  if (!chromaWorker) {
    try {
      const w = new Worker(new URL('./chromaKey.worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (event: MessageEvent<ChromaWorkerResponse>) => {
        const msg = event.data;
        if (!msg || typeof msg.id !== 'number') return;
        const resolve = pendingJobs.get(msg.id);
        if (!resolve) return;
        pendingJobs.delete(msg.id);
        resolve(msg.blob ?? null);
      };
      w.onerror = () => {
        chromaWorkerBroken = true;
        chromaWorker = null;
        for (const [, resolve] of pendingJobs) {
          resolve(null);
        }
        pendingJobs.clear();
      };
      chromaWorker = w;
    } catch {
      chromaWorkerBroken = true;
      return null;
    }
  }
  return chromaWorker;
}

function processInWorker(absUrl: string): Promise<string | null> {
  const w = getChromaWorker();
  if (!w) return Promise.resolve(null);
  return new Promise<string | null>((resolve) => {
    const id = nextJobId++;
    let settled = false;
    const timeoutId = setTimeout(() => {
      if (settled) return;
      settled = true;
      pendingJobs.delete(id);
      resolve(null);
    }, 3500);
    pendingJobs.set(id, (blob) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      if (blob && blob.size > 0 && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
        resolve(URL.createObjectURL(blob));
      } else {
        resolve(null);
      }
    });
    try {
      w.postMessage({ id, url: absUrl, maxDim: MAX_PORTRAIT_DIM } satisfies ChromaWorkerRequest);
    } catch {
      if (!settled) {
        settled = true;
        clearTimeout(timeoutId);
        pendingJobs.delete(id);
        resolve(null);
      }
    }
  });
}

function processOnMainThreadFallback(src: string): Promise<string> {
  return new Promise<string>((resolve) => {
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

        const scale = Math.min(1, MAX_PORTRAIT_DIM / Math.max(naturalW, naturalH));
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
        applyChromaKeyToImageData(imageData.data, w, h);
        ctx.putImageData(imageData, 0, 0);

        const isAppleWebKit =
          typeof navigator !== 'undefined' &&
          /AppleWebKit/i.test(navigator.userAgent) &&
          !/Chrome|Chromium|Edg|CriOS|FxiOS/i.test(navigator.userAgent);
        const mimeType = isAppleWebKit ? 'image/png' : 'image/webp';

        if (typeof canvas.toBlob === 'function' && typeof URL.createObjectURL === 'function') {
          canvas.toBlob(
            (blob) => {
              resolve(blob && blob.size > 0 ? URL.createObjectURL(blob) : canvas.toDataURL('image/png'));
            },
            mimeType,
            0.92,
          );
          return;
        }
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(src);
      }
    };

    img.onerror = () => resolve(src);
    img.src = src;
  });
}

async function processChromaKeyUrl(src: string): Promise<string> {
  const cached = processedCache.get(src);
  if (cached) return cached;

  const existing = inflightCache.get(src);
  if (existing) return existing;

  const promise = (async () => {
    let absUrl = src;
    if (typeof window !== 'undefined' && window.location) {
      try {
        absUrl = new URL(src, window.location.href).href;
      } catch {
        absUrl = src;
      }
    }

    const workerResult = await processInWorker(absUrl);
    const out = workerResult ?? (await processOnMainThreadFallback(src));
    processedCache.set(src, out);
    return out;
  })();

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
