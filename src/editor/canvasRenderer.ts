import { loadImage } from '../utils/image';
import type { Annotation, CropRect, Step } from '../types';

export interface RenderOptions {
  /** Previewing a pending crop rectangle before applying */
  pendingCrop?: CropRect;
  /** Previewing a zoom selection rectangle */
  pendingZoom?: CropRect;
  /** Previewing an in-progress annotation */
  draftAnnotation?: Annotation;
  /** Currently selected annotation ID (draws selection outline) */
  selectedAnnotationId?: string | null;
}

const imageCache = new Map<string, HTMLImageElement>();
const MAX_CACHE_ENTRIES = 15;

async function getCachedImage(
  cacheKey: string,
  dataUrl: string,
): Promise<HTMLImageElement> {
  const cached = imageCache.get(cacheKey);
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return cached;
  }
  const img = await loadImage(dataUrl);
  if (imageCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = imageCache.keys().next().value;
    if (oldestKey !== undefined) imageCache.delete(oldestKey);
  }
  imageCache.set(cacheKey, img);
  return img;
}

/**
 * Renders a step onto a target canvas:
 * 1. Base image (cropped if step.crop is set)
 * 2. Irreversible pixelation/blur boxes
 * 3. Highlight rectangles & arrows
 * 4. High-contrast Scribe-style numbered pins, hands & text boxes
 */
export async function renderStepToCanvas(
  step: Step,
  canvas: HTMLCanvasElement,
  stepNumber: number,
  options: RenderOptions = {},
): Promise<void> {
  const cacheKey = `${step.id}:${step.imageDataUrl.length}`;
  const img = await getCachedImage(cacheKey, step.imageDataUrl);
  const crop = step.crop;

  const sx = crop ? Math.round(crop.x * img.naturalWidth) : 0;
  const sy = crop ? Math.round(crop.y * img.naturalHeight) : 0;
  const sw = crop ? Math.max(20, Math.round(crop.w * img.naturalWidth)) : img.naturalWidth;
  const sh = crop ? Math.max(20, Math.round(crop.h * img.naturalHeight)) : img.naturalHeight;

  if (canvas.width !== sw) canvas.width = sw;
  if (canvas.height !== sh) canvas.height = sh;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, sw, sh);
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);

  const allAnnotations = options.draftAnnotation
    ? [...step.annotations, options.draftAnnotation]
    : step.annotations;

  // Scale stroke widths nicely relative to image size
  const baseUnit = Math.max(2, Math.min(sw, sh) * 0.0045);

  // 1. Apply Blur / Censura first (pixelation effect, irreversible on export)
  for (const ann of allAnnotations) {
    if (ann.type === 'blur') {
      applyPixelationBlur(ctx, sw, sh, ann.x, ann.y, ann.w, ann.h);
      if (ann.id === options.selectedAnnotationId) {
        drawSelectionBox(ctx, ann.x * sw, ann.y * sh, ann.w * sw, ann.h * sh, baseUnit);
      }
    }
  }

  // 2. Highlight Rectangles & Arrows
  for (const ann of allAnnotations) {
    if (ann.type === 'rect') {
      const rx = ann.x * sw;
      const ry = ann.y * sh;
      const rw = ann.w * sw;
      const rh = ann.h * sh;
      const color = ann.color || '#f43f5e';

      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = baseUnit * 1.4;
      ctx.fillStyle = hexToRgba(color, 0.11);
      ctx.beginPath();
      ctx.roundRect(rx, ry, rw, rh, baseUnit * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      if (ann.id === options.selectedAnnotationId) {
        drawSelectionBox(ctx, rx - 4, ry - 4, rw + 8, rh + 8, baseUnit);
      }
    } else if (ann.type === 'arrow') {
      drawArrow(
        ctx,
        ann.x1 * sw,
        ann.y1 * sh,
        ann.x2 * sw,
        ann.y2 * sh,
        baseUnit * 1.6,
        ann.color || '#f43f5e',
      );
      if (ann.id === options.selectedAnnotationId) {
        const minX = Math.min(ann.x1, ann.x2) * sw - 6;
        const minY = Math.min(ann.y1, ann.y2) * sh - 6;
        const boxW = Math.abs(ann.x2 - ann.x1) * sw + 12;
        const boxH = Math.abs(ann.y2 - ann.y1) * sh + 12;
        drawSelectionBox(ctx, minX, minY, boxW, boxH, baseUnit);
      }
    }
  }

  // 3. Numbered Pins (sub-numbered 1, 2, 3... when >= 2 pins in same step), Pointing Hands & Text Boxes
  const pinRadius = Math.max(14, Math.min(28, Math.min(sw, sh) * 0.028));
  const pinCount = allAnnotations.filter((a) => a.type === 'pin').length;
  let pinIdx = 0;

  for (const ann of allAnnotations) {
    if (ann.type === 'pin') {
      pinIdx++;
      const label = pinCount > 1 ? String(pinIdx) : String(stepNumber);
      const px = ann.x * sw;
      const py = ann.y * sh;
      const color = ann.color || '#f43f5e';
      const lightFill = isLightHex(color);

      ctx.save();
      // Outer halo
      ctx.beginPath();
      ctx.arc(px, py, pinRadius * 1.65, 0, Math.PI * 2);
      ctx.fillStyle = hexToRgba(color, 0.28);
      ctx.fill();

      // Main circle
      ctx.beginPath();
      ctx.arc(px, py, pinRadius, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.shadowColor = 'rgba(15, 23, 42, 0.45)';
      ctx.shadowBlur = 8;
      ctx.fill();

      // Crisp contrasting ring
      ctx.shadowBlur = 0;
      ctx.lineWidth = Math.max(2, pinRadius * 0.14);
      ctx.strokeStyle = lightFill ? '#0f172a' : '#ffffff';
      ctx.stroke();

      // Pin number
      ctx.fillStyle = lightFill ? '#0f172a' : '#ffffff';
      ctx.font = `700 ${Math.round(pinRadius * 1.05)}px system-ui, -apple-system, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, px, py + 1);
      ctx.restore();

      if (ann.id === options.selectedAnnotationId) {
        drawSelectionBox(
          ctx,
          px - pinRadius * 1.85,
          py - pinRadius * 1.85,
          pinRadius * 3.7,
          pinRadius * 3.7,
          baseUnit,
        );
      }
    } else if (ann.type === 'hand') {
      const handSize = Math.max(35, Math.min(62, Math.min(sw, sh) * 0.063));
      const hx = ann.x * sw;
      const hy = ann.y * sh;
      drawPointerHand(ctx, hx, hy, handSize, ann.color || '#ffffff');
      if (ann.id === options.selectedAnnotationId) {
        drawSelectionBox(
          ctx,
          hx - handSize * 0.45,
          hy - 6,
          handSize * 1.05,
          handSize * 1.05,
          baseUnit,
        );
      }
    } else if (ann.type === 'text') {
      const box = drawTextBox(
        ctx,
        ann.x * sw,
        ann.y * sh,
        sw,
        sh,
        ann.text,
        ann.color || '#f43f5e',
        ann.fontSize || 22,
        ann.withBackground !== false,
      );
      if (box && ann.id === options.selectedAnnotationId) {
        drawSelectionBox(ctx, box.x - 4, box.y - 4, box.w + 8, box.h + 8, baseUnit);
      }
    }
  }

  // 4. Pending Crop overlay (editor only)
  if (options.pendingCrop) {
    const c = options.pendingCrop;
    const cx = c.x * sw;
    const cy = c.y * sh;
    const cw = c.w * sw;
    const ch = c.h * sh;

    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
    ctx.fillRect(0, 0, sw, sh);
    ctx.clearRect(cx, cy, cw, ch);
    ctx.drawImage(img, sx + cx, sy + cy, cw, ch, cx, cy, cw, ch);
    ctx.strokeStyle = '#6366f1';
    ctx.lineWidth = Math.max(2, baseUnit);
    ctx.setLineDash([8, 6]);
    ctx.strokeRect(cx, cy, cw, ch);
    ctx.restore();
  }

  // 5. Pending Zoom selection overlay (editor only)
  if (options.pendingZoom) {
    const z = options.pendingZoom;
    const zx = z.x * sw;
    const zy = z.y * sh;
    const zw = z.w * sw;
    const zh = z.h * sh;

    ctx.save();
    ctx.fillStyle = 'rgba(14, 165, 233, 0.14)';
    ctx.fillRect(zx, zy, zw, zh);
    ctx.strokeStyle = '#0ea5e9';
    ctx.lineWidth = Math.max(2, baseUnit);
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(zx, zy, zw, zh);
    ctx.restore();
  }
}

function applyPixelationBlur(
  ctx: CanvasRenderingContext2D,
  sw: number,
  sh: number,
  nx: number,
  ny: number,
  nw: number,
  nh: number,
): void {
  const x = Math.max(0, Math.round(nx * sw));
  const y = Math.max(0, Math.round(ny * sh));
  const w = Math.min(sw - x, Math.round(nw * sw));
  const h = Math.min(sh - y, Math.round(nh * sh));
  if (w < 4 || h < 4) return;

  // Downscale to tiny canvas and upscale with imageSmoothingEnabled=false for clean irreversible pixelation
  const blockSize = Math.max(8, Math.round(Math.min(sw, sh) * 0.015));
  const tinyW = Math.max(1, Math.floor(w / blockSize));
  const tinyH = Math.max(1, Math.floor(h / blockSize));

  const temp = document.createElement('canvas');
  temp.width = tinyW;
  temp.height = tinyH;
  const tctx = temp.getContext('2d');
  if (!tctx) return;

  tctx.drawImage(ctx.canvas, x, y, w, h, 0, 0, tinyW, tinyH);

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(temp, 0, 0, tinyW, tinyH, x, y, w, h);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.5)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, w, h);
  ctx.restore();
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(244, 63, 94, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function isLightHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  return lum > 185;
}

/**
 * Draws a crisp pointing-hand cursor (matching classic pointer hand with index finger up),
 * anchored so the tip of the index finger points directly at (tipX, tipY).
 */
function drawPointerHand(
  ctx: CanvasRenderingContext2D,
  tipX: number,
  tipY: number,
  size: number,
  fillColor: string,
): void {
  // High-precision 32x32 vector pointer hand; index fingertip is at (12.5, 2.5)
  const scale = size / 32;
  const strokeColor = isLightHex(fillColor) ? '#0f172a' : '#ffffff';

  ctx.save();
  ctx.translate(tipX - 12.5 * scale, tipY - 2.5 * scale);
  ctx.scale(scale, scale);

  ctx.shadowColor = 'rgba(15, 23, 42, 0.45)';
  ctx.shadowBlur = 4.5;
  ctx.shadowOffsetX = 1.2;
  ctx.shadowOffsetY = 2.2;

  const handPath = new Path2D(
    'M10.4 16.5V4.8C10.4 3.5 11.35 2.5 12.5 2.5C13.65 2.5 14.6 3.5 14.6 4.8V12.2' +
      'C14.95 11.65 15.6 11.3 16.35 11.3C17.5 11.3 18.45 12.2 18.55 13.3' +
      'C18.95 12.75 19.6 12.4 20.35 12.4C21.5 12.4 22.45 13.3 22.55 14.4' +
      'C22.95 13.95 23.55 13.65 24.25 13.65C25.45 13.65 26.4 14.6 26.4 15.8V21.5' +
      'C26.4 25.4 23.6 28.4 19.7 28.4H14.5C11.9 28.4 9.7 27.1 8.2 25.0L4.3 19.6' +
      'C3.55 18.55 3.85 17.1 4.9 16.45C5.95 15.8 7.35 16.15 8.1 17.15L10.4 20.1V16.5Z',
  );

  ctx.fillStyle = fillColor;
  ctx.fill(handPath);

  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 2.0;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = strokeColor;
  ctx.stroke(handPath);

  // Clean stylized finger separation lines
  ctx.beginPath();
  ctx.moveTo(14.6, 12.2);
  ctx.lineTo(14.6, 17.5);
  ctx.moveTo(18.55, 13.3);
  ctx.lineTo(18.55, 18.0);
  ctx.moveTo(22.55, 14.4);
  ctx.lineTo(22.55, 18.5);
  ctx.lineWidth = 1.4;
  ctx.stroke();

  ctx.restore();
}

function drawSelectionBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  baseUnit: number,
): void {
  ctx.save();
  ctx.strokeStyle = '#6366f1';
  ctx.lineWidth = Math.max(2, baseUnit * 0.9);
  ctx.setLineDash([6, 4]);
  ctx.strokeRect(x, y, w, h);
  ctx.restore();
}

function drawTextBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  sw: number,
  sh: number,
  text: string,
  color: string,
  baseFontSize: number,
  withBackground: boolean,
): { x: number; y: number; w: number; h: number } | null {
  const lines = text.split('\n').filter((l) => l.length > 0);
  if (lines.length === 0) return null;

  // Scale font proportionally relative to a ~1200px reference image
  const scale = Math.max(0.75, Math.min(1.6, Math.min(sw, sh) / 800));
  const fontSize = Math.round(baseFontSize * scale);
  const lineHeight = Math.round(fontSize * 1.28);
  const padX = Math.round(fontSize * 0.55);
  const padY = Math.round(fontSize * 0.35);

  ctx.save();
  ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  let maxW = 0;
  for (const line of lines) {
    maxW = Math.max(maxW, ctx.measureText(line).width);
  }
  const boxW = maxW + padX * 2;
  const boxH = lines.length * lineHeight + padY * 2;

  // Keep inside canvas bounds
  const drawX = Math.max(4, Math.min(sw - boxW - 4, x));
  const drawY = Math.max(4, Math.min(sh - boxH - 4, y));

  if (withBackground) {
    const darkText = !isLightHex(color);
    ctx.fillStyle = darkText ? 'rgba(255, 255, 255, 0.92)' : 'rgba(15, 23, 42, 0.86)';
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.5, fontSize * 0.1);
    ctx.shadowColor = 'rgba(15, 23, 42, 0.25)';
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.roundRect(drawX, drawY, boxW, boxH, Math.max(6, fontSize * 0.35));
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.stroke();
  } else {
    ctx.shadowColor = isLightHex(color) ? 'rgba(15, 23, 42, 0.85)' : 'rgba(255, 255, 255, 0.85)';
    ctx.shadowBlur = 4;
  }

  ctx.fillStyle = color;
  lines.forEach((line, idx) => {
    ctx.fillText(line, drawX + padX, drawY + padY + idx * lineHeight);
  });
  ctx.restore();
  return { x: drawX, y: drawY, w: boxW, h: boxH };
}

function drawArrow(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  lineWidth: number,
  color = '#f43f5e',
): void {
  const headLen = Math.max(14, lineWidth * 4);
  const angle = Math.atan2(y2 - y1, x2 - x1);

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = 'rgba(15, 23, 42, 0.35)';
  ctx.shadowBlur = 4;

  // Line shortened slightly so arrowhead sits cleanly at tip
  const lineEndX = x2 - Math.cos(angle) * (headLen * 0.65);
  const lineEndY = y2 - Math.sin(angle) * (headLen * 0.65);

  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(lineEndX, lineEndY);
  ctx.stroke();

  // Arrowhead
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(
    x2 - headLen * Math.cos(angle - Math.PI / 6),
    y2 - headLen * Math.sin(angle - Math.PI / 6),
  );
  ctx.lineTo(
    x2 - headLen * Math.cos(angle + Math.PI / 6),
    y2 - headLen * Math.sin(angle + Math.PI / 6),
  );
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Exports a flattened, compressed JPEG DataURL of the annotated step
 * for PDF / HTML / Markdown output.
 */
export async function exportStepAsJpeg(
  step: Step,
  stepNumber: number,
  maxWidth = 1400,
  quality = 0.85,
): Promise<{ dataUrl: string; width: number; height: number }> {
  const fullCanvas = document.createElement('canvas');
  await renderStepToCanvas(step, fullCanvas, stepNumber);

  const scale = fullCanvas.width > maxWidth ? maxWidth / fullCanvas.width : 1;
  const outW = Math.max(1, Math.round(fullCanvas.width * scale));
  const outH = Math.max(1, Math.round(fullCanvas.height * scale));

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const ctx = outCanvas.getContext('2d');
  if (!ctx) throw new Error('Error al exportar paso');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, outW, outH);
  ctx.drawImage(fullCanvas, 0, 0, outW, outH);

  return {
    dataUrl: outCanvas.toDataURL('image/jpeg', quality),
    width: outW,
    height: outH,
  };
}
