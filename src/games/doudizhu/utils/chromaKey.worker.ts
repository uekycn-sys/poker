import { applyChromaKeyToImageData } from './chromaKeyCore';

export interface ChromaWorkerRequest {
  id: number;
  url: string;
  maxDim: number;
}

export interface ChromaWorkerResponse {
  id: number;
  blob?: Blob;
  error?: string;
}

self.onmessage = async (event: MessageEvent<ChromaWorkerRequest>) => {
  const { id, url, maxDim } = event.data;
  try {
    if (typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap !== 'function') {
      self.postMessage({ id, error: 'OffscreenCanvas unsupported' } satisfies ChromaWorkerResponse);
      return;
    }

    const res = await fetch(url);
    if (!res.ok) {
      self.postMessage({ id, error: `HTTP ${res.status}` } satisfies ChromaWorkerResponse);
      return;
    }

    const srcBlob = await res.blob();
    const bitmap = await createImageBitmap(srcBlob);
    const naturalW = bitmap.width;
    const naturalH = bitmap.height;
    if (naturalW <= 0 || naturalH <= 0) {
      bitmap.close();
      self.postMessage({ id, error: 'Invalid bitmap size' } satisfies ChromaWorkerResponse);
      return;
    }

    const scale = Math.min(1, maxDim / Math.max(naturalW, naturalH));
    const w = Math.max(1, Math.round(naturalW * scale));
    const h = Math.max(1, Math.round(naturalH * scale));

    const canvas = new OffscreenCanvas(w, h);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      bitmap.close();
      self.postMessage({ id, error: 'No 2d context' } satisfies ChromaWorkerResponse);
      return;
    }

    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close();

    const imageData = ctx.getImageData(0, 0, w, h);
    applyChromaKeyToImageData(imageData.data, w, h);
    ctx.putImageData(imageData, 0, 0);

    const isAppleWebKit =
      typeof navigator !== 'undefined' &&
      /AppleWebKit/i.test(navigator.userAgent) &&
      !/Chrome|Chromium|Edg|CriOS|FxiOS/i.test(navigator.userAgent);

    let outBlob: Blob;
    if (isAppleWebKit) {
      outBlob = await canvas.convertToBlob({ type: 'image/png' });
    } else {
      try {
        const webpBlob = await canvas.convertToBlob({ type: 'image/webp', quality: 0.92 });
        outBlob =
          webpBlob && webpBlob.size > 0 && webpBlob.type === 'image/webp'
            ? webpBlob
            : await canvas.convertToBlob({ type: 'image/png' });
      } catch {
        outBlob = await canvas.convertToBlob({ type: 'image/png' });
      }
    }

    self.postMessage({ id, blob: outBlob } satisfies ChromaWorkerResponse);
  } catch (err) {
    self.postMessage({
      id,
      error: err instanceof Error ? err.message : String(err),
    } satisfies ChromaWorkerResponse);
  }
};
