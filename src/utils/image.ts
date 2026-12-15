export function uid(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

/**
 * Compresses any canvas or image source into a JPEG DataURL capped at maxWidth
 * to keep memory low and PDFs under ~3 MB for 25+ steps.
 */
export function canvasToCompressedJpeg(
  source: HTMLCanvasElement | HTMLVideoElement | HTMLImageElement,
  srcWidth: number,
  srcHeight: number,
  maxWidth = 1600,
  quality = 0.85,
): { dataUrl: string; width: number; height: number } {
  const scale = srcWidth > maxWidth ? maxWidth / srcWidth : 1;
  const width = Math.max(1, Math.round(srcWidth * scale));
  const height = Math.max(1, Math.round(srcHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No se pudo obtener contexto 2D');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0, width, height);

  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  return { dataUrl, width, height };
}

export async function fileToCompressedStepImage(
  file: Blob,
  maxWidth = 1600,
  quality = 0.85,
): Promise<{ dataUrl: string; width: number; height: number }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImage(objectUrl);
    return canvasToCompressedJpeg(img, img.naturalWidth, img.naturalHeight, maxWidth, quality);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
