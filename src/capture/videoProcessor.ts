import { canvasToCompressedJpeg, formatTime } from '../utils/image';
import { SceneChangeDetector } from './sceneDetector';

export interface ExtractedFrame {
  dataUrl: string;
  width: number;
  height: number;
  label: string;
}

export interface AnalyzeVideoOptions {
  stepMs?: number; // default 500ms
  thresholdPercent?: number; // default 7.5%
  maxFrames?: number; // safety cap e.g. 60
  onProgress?: (percent: number, found: number) => void;
  signal?: AbortSignal;
}

function waitForEvent(target: EventTarget, event: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const onOk = () => {
      cleanup();
      resolve();
    };
    const onErr = () => {
      cleanup();
      reject(new Error(`Error al decodificar video (${event})`));
    };
    const cleanup = () => {
      target.removeEventListener(event, onOk);
      target.removeEventListener('error', onErr);
    };
    target.addEventListener(event, onOk, { once: true });
    target.addEventListener('error', onErr, { once: true });
  });
}

/**
 * Scans an imported video file every `stepMs` (500ms) using a hidden <video>
 * and SceneChangeDetector to extract key frames automatically.
 */
export async function extractKeyFramesFromVideo(
  file: File,
  options: AnalyzeVideoOptions = {},
): Promise<ExtractedFrame[]> {
  const stepSec = (options.stepMs ?? 500) / 1000;
  const threshold = options.thresholdPercent ?? 7.5;
  const maxFrames = options.maxFrames ?? 50;

  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = objectUrl;

  const detector = new SceneChangeDetector();
  const frames: ExtractedFrame[] = [];

  try {
    await waitForEvent(video, 'loadeddata');
    const duration = video.duration;
    if (!Number.isFinite(duration) || duration <= 0) {
      throw new Error('No se pudo leer la duración del video.');
    }

    let lastCapturedTime = -999;

    for (let t = 0; t <= duration; t += stepSec) {
      if (options.signal?.aborted) break;
      if (frames.length >= maxFrames) break;

      video.currentTime = Math.min(t, Math.max(0, duration - 0.05));
      await waitForEvent(video, 'seeked');

      const diff = detector.computeDifference(video);
      // Capture initial frame or any frame exceeding change threshold (with >= 1s spacing)
      if (diff >= threshold && t - lastCapturedTime >= 1.0) {
        const compressed = canvasToCompressedJpeg(
          video,
          video.videoWidth,
          video.videoHeight,
          1600,
          0.85,
        );
        frames.push({
          ...compressed,
          label: `Video ${formatTime(t)}`,
        });
        lastCapturedTime = t;
      }

      const pct = Math.min(100, Math.round((t / duration) * 100));
      options.onProgress?.(pct, frames.length);

      // Yield briefly to keep UI responsive
      await new Promise((r) => setTimeout(r, 0));
    }

    return frames;
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(objectUrl);
  }
}

export function captureVideoElementFrame(video: HTMLVideoElement): ExtractedFrame | null {
  if (video.videoWidth === 0 || video.videoHeight === 0) return null;
  const compressed = canvasToCompressedJpeg(
    video,
    video.videoWidth,
    video.videoHeight,
    1600,
    0.85,
  );
  return {
    ...compressed,
    label: `Video ${formatTime(video.currentTime)}`,
  };
}
