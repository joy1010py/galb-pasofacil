// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  sanitizeExportFilename,
  saveOrDownloadFile,
} from '../exporter/nativeFileExport';

describe('sanitizeExportFilename', () => {
  it('appends extension cleanly and strips duplicate extension', () => {
    expect(sanitizeExportFilename('Manual Petrobras.pdf', 'manual', 'pdf')).toBe(
      'Manual Petrobras.pdf',
    );
    expect(sanitizeExportFilename('Manual Petrobras.PDF', 'manual', 'pdf')).toBe(
      'Manual Petrobras.pdf',
    );
    expect(sanitizeExportFilename('Guía Rápida', 'manual', 'pdf')).toBe(
      'Guía Rápida.pdf',
    );
  });

  it('replaces forbidden filesystem characters and trims edges', () => {
    expect(
      sanitizeExportFilename('  Manual: Venta/Compra *2026*?  ', 'manual', 'pdf'),
    ).toBe('Manual- Venta-Compra -2026.pdf');
    expect(sanitizeExportFilename('Guia: Paso 1 / 2', 'manual', 'pdf')).toBe(
      'Guia- Paso 1 - 2.pdf',
    );
  });

  it('uses fallback base when input is empty or only punctuation', () => {
    expect(sanitizeExportFilename('   ', 'manual-pasofacil', 'pdf')).toBe(
      'manual-pasofacil.pdf',
    );
    expect(sanitizeExportFilename('...---...', 'manual-pasofacil', 'pdf')).toBe(
      'manual-pasofacil.pdf',
    );
  });
});

describe('saveOrDownloadFile (web fallback)', () => {
  let clickSpy: ReturnType<typeof vi.fn>;
  let revokeSpy: ReturnType<typeof vi.fn>;
  let lastDownload = '';

  beforeEach(() => {
    vi.useFakeTimers();
    clickSpy = vi.fn();
    revokeSpy = vi.fn();
    lastDownload = '';

    vi.stubGlobal('URL', {
      createObjectURL: vi.fn(() => 'blob:test-pdf'),
      revokeObjectURL: revokeSpy,
    });

    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      if (tag === 'a') {
        return {
          href: '',
          set download(val: string) {
            lastDownload = val;
          },
          get download() {
            return lastDownload;
          },
          click: clickSpy,
        } as unknown as HTMLAnchorElement;
      }
      return document.createElementNS('http://www.w3.org/1999/xhtml', tag);
    });
  });

  afterEach(() => {
    if (vi.isFakeTimers()) {
      vi.runOnlyPendingTimers();
      vi.useRealTimers();
    }
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('triggers standard browser anchor download when not on native Android', async () => {
    const blob = new Blob(['%PDF-1.4'], { type: 'application/pdf' });
    const res = await saveOrDownloadFile(blob, 'Mi-Manual.pdf', 'application/pdf');

    expect(res.isNative).toBe(false);
    expect(res.filename).toBe('Mi-Manual.pdf');
    expect(lastDownload).toBe('Mi-Manual.pdf');
    expect(clickSpy).toHaveBeenCalledTimes(1);

    vi.runAllTimers();
    expect(revokeSpy).toHaveBeenCalledWith('blob:test-pdf');
  });
});
