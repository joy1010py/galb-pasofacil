import { canvasToCompressedJpeg } from '../utils/image';
import { isNativeAndroidApp } from './nativeAndroidCapture';
import { SceneChangeDetector } from './sceneDetector';
import type { SceneSensitivity } from '../types';

export interface LiveCaptureCallbacks {
  onFrameCaptured: (dataUrl: string, width: number, height: number, label: string) => void;
  onStateChange: (recording: boolean) => void;
  onError: (message: string) => void;
  onSettingsChanged?: (autoCapture: boolean, sensitivity: SceneSensitivity) => void;
}

interface DocumentPictureInPictureApi {
  requestWindow(options?: { width?: number; height?: number }): Promise<Window>;
}

export function isScreenCaptureSupported(): boolean {
  return (
    isNativeAndroidApp() ||
    (typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getDisplayMedia))
  );
}

const SENSITIVITY_THRESHOLDS: Record<SceneSensitivity, number> = {
  high: 2.2,
  medium: 6.5,
  low: 12.0,
};

export class ScreenRecorderSession {
  private stream: MediaStream | null = null;
  private video: HTMLVideoElement | null = null;
  private timerId: number | null = null;
  private detector = new SceneChangeDetector();
  private startedAt = 0;
  private autoCapture = true;
  private sensitivity: SceneSensitivity = 'medium';
  private thresholdPercent = SENSITIVITY_THRESHOLDS.medium;
  private lastCaptureAt = 0;
  private pipWindow: Window | null = null;
  private getStepCountFn: (() => number) | null = null;
  private callbacks: LiveCaptureCallbacks;

  constructor(callbacks: LiveCaptureCallbacks) {
    this.callbacks = callbacks;
  }

  get isRecording(): boolean {
    return this.stream !== null;
  }

  get isPipSupported(): boolean {
    return 'documentPictureInPicture' in window;
  }

  setAutoCapture(enabled: boolean): void {
    this.autoCapture = enabled;
    const pipChk = this.pipWindow?.document.getElementById(
      'pip-auto-chk',
    ) as HTMLInputElement | null;
    if (pipChk) pipChk.checked = enabled;
  }

  setSensitivity(level: SceneSensitivity): void {
    this.sensitivity = level;
    this.thresholdPercent = SENSITIVITY_THRESHOLDS[level];
    const pipSel = this.pipWindow?.document.getElementById(
      'pip-sens-select',
    ) as HTMLSelectElement | null;
    if (pipSel) pipSel.value = level;
  }

  updatePipStepCount(count: number): void {
    const badge = this.pipWindow?.document.getElementById('pip-step-count');
    if (badge) badge.textContent = `${count} ${count === 1 ? 'paso' : 'pasos'}`;
  }

  async openFloatingControls(getStepCount: () => number): Promise<boolean> {
    this.getStepCountFn = getStepCount;
    const pipApi = (
      window as unknown as { documentPictureInPicture?: DocumentPictureInPictureApi }
    ).documentPictureInPicture;
    if (!pipApi) return false;

    try {
      if (this.pipWindow && !this.pipWindow.closed) {
        this.pipWindow.focus();
        return true;
      }

      const pipWin = await pipApi.requestWindow({ width: 340, height: 165 });
      this.pipWindow = pipWin;
      const doc = pipWin.document;

      doc.head.innerHTML = `
        <title>GALB - PasoFácil — Grabando</title>
        <style>
          * { box-sizing: border-box; font-family: system-ui, -apple-system, sans-serif; }
          body { margin: 0; padding: 10px 12px; background: #0f172a; color: #f8fafc; display: flex; flex-direction: column; gap: 8px; height: 100vh; justify-content: space-between; }
          .row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
          .status { display: flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 600; color: #fb7185; }
          .dot { width: 8px; height: 8px; border-radius: 999px; background: #f43f5e; }
          .badge { font-size: 11px; padding: 2px 8px; border-radius: 999px; background: #1e293b; color: #cbd5e1; border: 1px solid #334155; }
          .btn { border: 0; border-radius: 10px; font-weight: 600; cursor: pointer; font-size: 12px; padding: 8px 12px; }
          .btn-snap { flex: 1; background: #4f46e5; color: #fff; }
          .btn-snap:hover { background: #6366f1; }
          .btn-stop { background: #e11d48; color: #fff; }
          .btn-stop:hover { background: #f43f5e; }
          label { display: flex; align-items: center; gap: 5px; font-size: 11px; color: #cbd5e1; cursor: pointer; }
          select { background: #1e293b; color: #f8fafc; border: 1px solid #334155; border-radius: 6px; padding: 3px 6px; font-size: 11px; }
        </style>
      `;

      const count = getStepCount();
      doc.body.innerHTML = `
        <div class="row">
          <div class="status"><span class="dot"></span> Grabando pantalla</div>
          <span id="pip-step-count" class="badge">${count} ${count === 1 ? 'paso' : 'pasos'}</span>
        </div>
        <div class="row">
          <button id="pip-snap-btn" class="btn btn-snap">Capturar Paso Ahora</button>
          <button id="pip-stop-btn" class="btn btn-stop">Detener</button>
        </div>
        <div class="row">
          <label><input id="pip-auto-chk" type="checkbox" ${this.autoCapture ? 'checked' : ''} /> Auto-captura</label>
          <label>Sensibilidad:
            <select id="pip-sens-select">
              <option value="high" ${this.sensitivity === 'high' ? 'selected' : ''}>Alta</option>
              <option value="medium" ${this.sensitivity === 'medium' ? 'selected' : ''}>Media</option>
              <option value="low" ${this.sensitivity === 'low' ? 'selected' : ''}>Baja</option>
            </select>
          </label>
        </div>
      `;

      doc.getElementById('pip-snap-btn')?.addEventListener('click', () => {
        this.captureNow();
      });
      doc.getElementById('pip-stop-btn')?.addEventListener('click', () => {
        this.stop();
      });
      doc.getElementById('pip-auto-chk')?.addEventListener('change', (e) => {
        this.autoCapture = (e.target as HTMLInputElement).checked;
        this.callbacks.onSettingsChanged?.(this.autoCapture, this.sensitivity);
      });
      doc.getElementById('pip-sens-select')?.addEventListener('change', (e) => {
        const val = (e.target as HTMLSelectElement).value as SceneSensitivity;
        this.setSensitivity(val);
        this.callbacks.onSettingsChanged?.(this.autoCapture, this.sensitivity);
      });

      pipWin.addEventListener('pagehide', () => {
        this.pipWindow = null;
      });
      return true;
    } catch {
      return false;
    }
  }

  async start(getStepCount?: () => number): Promise<void> {
    if (!isScreenCaptureSupported()) {
      this.callbacks.onError(
        'En celulares (Android/iPhone), los navegadores bloquean la grabación directa. Graba tu pantalla con el grabador integrado de tu celular e importa el video aquí.',
      );
      return;
    }

    if (getStepCount) this.getStepCountFn = getStepCount;

    try {
      this.stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          displaySurface: 'monitor',
          frameRate: { ideal: 15, max: 30 },
        } as MediaTrackConstraints,
        audio: false,
      });

      const video = document.createElement('video');
      video.srcObject = this.stream;
      video.muted = true;
      video.playsInline = true;
      await video.play();

      this.video = video;
      this.detector.reset();
      this.startedAt = Date.now();
      this.lastCaptureAt = 0;

      // Stop cleanly if user clicks browser's "Stop sharing" bar
      const track = this.stream.getVideoTracks()[0];
      track.addEventListener('ended', () => {
        this.stop();
      });

      this.callbacks.onStateChange(true);

      // Try opening floating PiP controls right away (gracefully ignored if blocked)
      if (this.getStepCountFn) {
        void this.openFloatingControls(this.getStepCountFn);
      }

      // Check every 500ms for scene changes
      this.timerId = window.setInterval(() => {
        this.tick();
      }, 500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Permiso de pantalla cancelado';
      if (!msg.toLowerCase().includes('cancel') && !msg.toLowerCase().includes('abort')) {
        this.callbacks.onError(`No se pudo iniciar la captura: ${msg}`);
      }
      this.stop();
    }
  }

  captureNow(): void {
    if (!this.video || this.video.videoWidth === 0) return;
    const elapsedSec = ((Date.now() - this.startedAt) / 1000).toFixed(1);
    const { dataUrl, width, height } = canvasToCompressedJpeg(
      this.video,
      this.video.videoWidth,
      this.video.videoHeight,
      1600,
      0.85,
    );
    this.lastCaptureAt = Date.now();
    this.callbacks.onFrameCaptured(dataUrl, width, height, `Pantalla ${elapsedSec}s`);
    if (this.getStepCountFn) {
      this.updatePipStepCount(this.getStepCountFn());
    }
  }

  private tick(): void {
    if (!this.autoCapture || !this.video || this.video.videoWidth === 0) return;
    const now = Date.now();
    // Minimum 1.2s cooldown between auto-captures to avoid burst duplicates
    if (now - this.lastCaptureAt < 1200) return;

    const diff = this.detector.computeDifference(this.video);
    if (diff >= this.thresholdPercent) {
      this.captureNow();
    }
  }

  stop(): void {
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    if (this.pipWindow && !this.pipWindow.closed) {
      try {
        this.pipWindow.close();
      } catch {
        // ignore
      }
      this.pipWindow = null;
    }
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    if (this.video) {
      this.video.pause();
      this.video.srcObject = null;
      this.video = null;
    }
    this.callbacks.onStateChange(false);
  }
}
