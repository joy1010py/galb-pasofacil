import type { PdfLayoutMode } from '../types';

export const PORTRAIT_RATIO_THRESHOLD = 0.85;

export function isPortraitDimensions(width: number, height: number): boolean {
  if (width <= 0 || height <= 0) return false;
  return width / height < PORTRAIT_RATIO_THRESHOLD;
}

export function fitImageInBox(
  imgW: number,
  imgH: number,
  maxW: number,
  maxH: number,
): { drawW: number; drawH: number } {
  if (imgW <= 0 || imgH <= 0 || maxW <= 0 || maxH <= 0) {
    return { drawW: Math.max(0, maxW), drawH: Math.max(0, maxH) };
  }
  const ratio = imgW / imgH;
  let drawW = maxW;
  let drawH = drawW / ratio;
  if (drawH > maxH) {
    drawH = maxH;
    drawW = drawH * ratio;
  }
  return { drawW, drawH };
}

export function getSingleStepMaxImgHeight(
  layoutMode: PdfLayoutMode,
  isPortrait: boolean,
  availableH: number,
): number {
  if (layoutMode === 'detailed') {
    return isPortrait ? Math.min(222, Math.max(175, availableH)) : 190;
  }
  if (layoutMode === 'compact') {
    return isPortrait ? 102 : 74;
  }
  return isPortrait ? Math.min(208, Math.max(165, availableH)) : 112;
}

export function getPairedPortraitMaxImgHeight(layoutMode: PdfLayoutMode): number {
  if (layoutMode === 'compact') return 98;
  if (layoutMode === 'detailed') return 220;
  return 192;
}

export function formatPdfStepTitle(title: string, stepNum: number): string {
  const trimmed = (title || '').trim();
  if (!trimmed) return `Paso ${stepNum}`;
  const prefixPattern = new RegExp(`^${stepNum}\\s*[.)-]\\s+`);
  const stripped = trimmed.replace(prefixPattern, '').trim();
  return stripped || trimmed;
}
