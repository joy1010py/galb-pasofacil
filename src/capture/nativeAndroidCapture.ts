import { Capacitor, registerPlugin } from '@capacitor/core';

export interface NativeCapturedFrame {
  dataUrl: string;
  width: number;
  height: number;
  label: string;
}

interface ScreenCapturePluginInterface {
  checkOverlayPermission(): Promise<{ granted: boolean }>;
  requestOverlayPermission(): Promise<{ opened: boolean }>;
  startFloatingCapture(): Promise<{
    started: boolean;
    needsOverlayPermission?: boolean;
    cancelled?: boolean;
  }>;
  drainPendingCaptures(): Promise<{ frames: NativeCapturedFrame[] }>;
}

const ScreenCapture = registerPlugin<ScreenCapturePluginInterface>('ScreenCapture');

export function isNativeAndroidApp(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export async function startNativeFloatingCapture(): Promise<
  'started' | 'needs_overlay' | 'cancelled'
> {
  if (!isNativeAndroidApp()) return 'cancelled';

  const res = await ScreenCapture.startFloatingCapture();
  if (res.needsOverlayPermission) {
    await ScreenCapture.requestOverlayPermission();
    return 'needs_overlay';
  }
  return res.started ? 'started' : 'cancelled';
}

export async function drainNativeCaptures(): Promise<NativeCapturedFrame[]> {
  if (!isNativeAndroidApp()) return [];
  const res = await ScreenCapture.drainPendingCaptures();
  return Array.isArray(res?.frames) ? res.frames : [];
}
