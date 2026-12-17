import { registerPlugin } from '@capacitor/core';
import { isNativeAndroidApp } from '../capture/nativeAndroidCapture';

interface FileExportPluginInterface {
  saveToDownloads(options: {
    filename: string;
    base64Data: string;
    mimeType: string;
  }): Promise<{ saved: boolean; filename: string; displayPath: string }>;
  shareFile(options: {
    filename: string;
    base64Data: string;
    mimeType: string;
    title?: string;
  }): Promise<{ shared: boolean; filename: string }>;
}

const FileExport = registerPlugin<FileExportPluginInterface>('FileExport');

/**
 * Sanitizes a user-provided filename while keeping readable letters, accents,
 * numbers, spaces, hyphens, and underscores, and ensures a single target extension.
 */
export function sanitizeExportFilename(
  rawName: string,
  fallbackBase: string,
  extension: string,
): string {
  const cleanExt = extension.replace(/^\.+/, '').trim() || 'bin';
  const safeFallback =
    fallbackBase.replace(/[/\\:*?"<>|]+/g, '-').trim() || 'archivo';

  let base = (rawName || '').trim();
  const escapedExt = cleanExt.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  base = base.replace(new RegExp(`\\.${escapedExt}$`, 'i'), '');
  base = base
    .replace(/[/\\:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.-]+|[\s.-]+$/g, '');

  if (!base) {
    base = safeFallback;
  }

  return `${base}.${cleanExt}`;
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => {
      reject(reader.error || new Error('No se pudo leer el archivo generado.'));
    };
    reader.readAsDataURL(blob);
  });
}

export function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface SaveFileResult {
  filename: string;
  location: string;
  isNative: boolean;
}

export async function saveOrDownloadFile(
  blob: Blob,
  filename: string,
  mimeType: string,
): Promise<SaveFileResult> {
  if (isNativeAndroidApp()) {
    const base64Data = await blobToBase64(blob);
    const res = await FileExport.saveToDownloads({
      filename,
      base64Data,
      mimeType,
    });
    return {
      filename: res.filename || filename,
      location: res.displayPath || `Descargas/GALB-PasoFacil/${filename}`,
      isNative: true,
    };
  }

  triggerBrowserDownload(blob, filename);
  return {
    filename,
    location: filename,
    isNative: false,
  };
}

export interface ShareFileResult {
  filename: string;
  mode: 'native_share' | 'web_share' | 'download';
  location: string;
}

export async function shareOrDownloadFile(
  blob: Blob,
  filename: string,
  mimeType: string,
  title?: string,
): Promise<ShareFileResult> {
  if (isNativeAndroidApp()) {
    const base64Data = await blobToBase64(blob);
    const res = await FileExport.shareFile({
      filename,
      base64Data,
      mimeType,
      title: title || filename,
    });
    return {
      filename: res.filename || filename,
      mode: 'native_share',
      location: res.filename || filename,
    };
  }

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof File !== 'undefined'
  ) {
    const file = new File([blob], filename, { type: mimeType });
    const shareData: ShareData = {
      title: title || filename,
      files: [file],
    };

    const canShareFiles =
      typeof navigator.canShare !== 'function' || navigator.canShare(shareData);

    if (canShareFiles) {
      try {
        await navigator.share(shareData);
        return {
          filename,
          mode: 'web_share',
          location: filename,
        };
      } catch (err) {
        if (
          typeof err === 'object' &&
          err !== null &&
          (err as { name?: string }).name === 'AbortError'
        ) {
          throw err;
        }
        // Other share errors fall back to regular browser download
      }
    }
  }

  triggerBrowserDownload(blob, filename);
  return {
    filename,
    mode: 'download',
    location: filename,
  };
}
