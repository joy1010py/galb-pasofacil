import { createWorker, type Worker } from 'tesseract.js';
import { loadImage } from '../utils/image';
import type { CropRect } from '../types';

let workerPromise: Promise<Worker> | null = null;
let ocrQueue: Promise<unknown> = Promise.resolve();

async function getOcrWorker(): Promise<Worker> {
  if (!workerPromise) {
    workerPromise = (async () => {
      const worker = await createWorker('spa+eng', 1, {
        workerPath: '/tesseract/worker.min.js',
        corePath: '/tesseract',
        langPath: '/tesseract/lang',
        logger: () => {
          // Silent background progress
        },
      });
      return worker;
    })();
  }
  return workerPromise;
}

function cleanOcrLine(raw: string): string {
  return raw
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
    .trim();
}

function isMeaningfulText(text: string): boolean {
  if (text.length < 2) return false;
  // Must contain at least 2 letters or digits, and not be mostly isolated 1-char tokens
  const alnumCount = (text.match(/[\p{L}\p{N}]/gu) || []).length;
  if (alnumCount < 2) return false;
  const tokens = text.split(' ').filter(Boolean);
  const singleCharTokens = tokens.filter((t) => t.length === 1).length;
  if (tokens.length >= 3 && singleCharTokens / tokens.length > 0.6) return false;
  return true;
}

/**
 * Extracts a tight region around (normX, normY) on the (possibly cropped) image,
 * runs local Tesseract OCR, and picks the single highest-relevance text line
 * closest to the click point while filtering out icon/graphic noise.
 */
export function recognizeTextNearPoint(
  imageDataUrl: string,
  normX: number,
  normY: number,
  crop?: CropRect,
  zoomLevel = 1,
): Promise<string> {
  const task = ocrQueue.then(() =>
    runOcrAtPoint(imageDataUrl, normX, normY, crop, zoomLevel),
  );
  ocrQueue = task.catch(() => '');
  return task;
}

async function runOcrAtPoint(
  imageDataUrl: string,
  normX: number,
  normY: number,
  crop?: CropRect,
  zoomLevel = 1,
): Promise<string> {
  try {
    const img = await loadImage(imageDataUrl);
    const sx = crop ? crop.x * img.naturalWidth : 0;
    const sy = crop ? crop.y * img.naturalHeight : 0;
    const sw = crop ? crop.w * img.naturalWidth : img.naturalWidth;
    const sh = crop ? crop.h * img.naturalHeight : img.naturalHeight;

    // Tighter ROI (~13% width, ~11% height), further narrowed when user zooms in
    const zoomFactor = Math.max(1, Math.min(3, zoomLevel));
    const baseRoiW = Math.max(150, Math.min(230, Math.round(sw * 0.13)));
    const baseRoiH = Math.max(80, Math.min(115, Math.round(sh * 0.11)));
    const roiW = Math.min(sw, Math.max(95, Math.round(baseRoiW / Math.sqrt(zoomFactor))));
    const roiH = Math.min(sh, Math.max(55, Math.round(baseRoiH / Math.sqrt(zoomFactor))));

    const centerX = sx + normX * sw;
    const centerY = sy + normY * sh;

    // Shift ROI slightly downward (+15% of roiH) so clicking a desktop/app icon catches its label underneath
    const rx = Math.max(sx, Math.min(sx + sw - roiW, centerX - roiW / 2));
    const ry = Math.max(sy, Math.min(sy + sh - roiH, centerY - roiH * 0.35));

    const clickInRoiX = centerX - rx;
    const clickInRoiY = centerY - ry;

    // Upscale 3x for crisp OCR on small UI labels
    const scale = 3;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(roiW * scale);
    canvas.height = Math.round(roiH * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, rx, ry, roiW, roiH, 0, 0, canvas.width, canvas.height);

    // Grayscale + mild contrast boost; invert if background is dark (helps white-on-blue/dark UI text)
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = imgData.data;
    let lumSum = 0;
    const pixelCount = d.length / 4;
    for (let i = 0; i < d.length; i += 4) {
      lumSum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    }
    const isDarkBg = lumSum / pixelCount < 128;

    for (let i = 0; i < d.length; i += 4) {
      let lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      if (isDarkBg) lum = 255 - lum;
      const contrasted = Math.max(0, Math.min(255, (lum - 128) * 1.45 + 128));
      d[i] = contrasted;
      d[i + 1] = contrasted;
      d[i + 2] = contrasted;
    }
    ctx.putImageData(imgData, 0, 0);

    const worker = await getOcrWorker();
    const result = await worker.recognize(canvas);

    const targetX = clickInRoiX * scale;
    const targetY = clickInRoiY * scale;

    // Score each detected line by confidence and proximity to the click point
    const lines = result.data.lines || [];
    let bestText = '';
    let bestScore = Infinity;

    for (const line of lines) {
      if (line.confidence < 50) continue;
      const cleaned = cleanOcrLine(line.text || '');
      if (!isMeaningfulText(cleaned)) continue;

      const boxCenterX = (line.bbox.x0 + line.bbox.x1) / 2;
      const boxCenterY = (line.bbox.y0 + line.bbox.y1) / 2;
      const dist = Math.hypot(boxCenterX - targetX, boxCenterY - targetY);

      // Prefer closer lines and higher confidence
      const score = dist - line.confidence * 1.5;
      if (score < bestScore) {
        bestScore = score;
        bestText = cleaned;
      }
    }

    if (bestText) {
      return bestText.slice(0, 42);
    }

    // Fallback to full text only if it's clean and short
    const fallback = cleanOcrLine(result.data.text || '');
    if (isMeaningfulText(fallback) && fallback.length <= 36) {
      return fallback;
    }
    return '';
  } catch (err) {
    console.warn('OCR local no disponible:', err);
    return '';
  }
}

export function buildStepInstruction(
  verb: string,
  ocrText?: string,
  stepNumber?: number,
): { title: string; description: string } {
  if (ocrText) {
    return {
      title: `${verb} «${ocrText}»`,
      description: `${verb} «${ocrText}» para continuar con el proceso.`,
    };
  }
  const nLabel = stepNumber ? ` (Paso ${stepNumber})` : '';
  return {
    title: `${verb} el elemento señalado`,
    description: `${verb} el elemento indicado en la captura${nLabel}.`,
  };
}
