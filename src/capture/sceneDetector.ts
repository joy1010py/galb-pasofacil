/**
 * Lightweight frame-differencing detector using a tiny 160x90 grayscale buffer.
 * Keeps CPU usage minimal so UI stays responsive.
 */
export class SceneChangeDetector {
  private readonly sampleW = 160;
  private readonly sampleH = 90;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private prevLuma: Uint8Array | null = null;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.sampleW;
    this.canvas.height = this.sampleH;
    const ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('No se pudo inicializar SceneChangeDetector');
    this.ctx = ctx;
  }

  reset(): void {
    this.prevLuma = null;
  }

  /**
   * Returns a normalized difference score between 0 and 100 (% of pixels changed significantly).
   * If this is the first frame, returns 100 so the initial frame can be captured if desired.
   */
  computeDifference(source: HTMLVideoElement | HTMLCanvasElement): number {
    this.ctx.drawImage(source, 0, 0, this.sampleW, this.sampleH);
    const data = this.ctx.getImageData(0, 0, this.sampleW, this.sampleH).data;
    const totalPixels = this.sampleW * this.sampleH;
    const currentLuma = new Uint8Array(totalPixels);

    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      // Fast integer luminance approximation
      currentLuma[p] = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
    }

    if (!this.prevLuma) {
      this.prevLuma = currentLuma;
      return 100;
    }

    let changed = 0;
    const pixelThreshold = 22; // Ignore minor compression/cursor flicker
    for (let p = 0; p < totalPixels; p++) {
      if (Math.abs(currentLuma[p] - this.prevLuma[p]) > pixelThreshold) {
        changed++;
      }
    }

    this.prevLuma = currentLuma;
    return (changed / totalPixels) * 100;
  }
}
