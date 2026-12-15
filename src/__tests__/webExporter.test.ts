// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BrandConfig, Project } from '../types';

vi.mock('../editor/canvasRenderer', () => ({
  exportStepAsJpeg: vi.fn(async (_step, num: number) => ({
    dataUrl: `data:image/jpeg;base64,STEP_${num}`,
    width: 800,
    height: 600,
  })),
}));

import {
  exportProjectToHtml,
  exportProjectToMarkdown,
} from '../exporter/webExporter';

function readBlobText(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

describe('webExporter', () => {
  let lastBlob: Blob | null = null;
  let lastDownload = '';
  let clickSpy: ReturnType<typeof vi.fn>;
  let revokeSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    lastBlob = null;
    lastDownload = '';
    clickSpy = vi.fn();
    revokeSpy = vi.fn();

    vi.stubGlobal('URL', {
      createObjectURL: vi.fn((blob: Blob) => {
        lastBlob = blob;
        return 'blob:mock-url';
      }),
      revokeObjectURL: revokeSpy,
    });

    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      if (tag === 'a') {
        const anchor = {
          href: '',
          set download(val: string) {
            lastDownload = val;
          },
          get download() {
            return lastDownload;
          },
          click: clickSpy,
        };
        return anchor as unknown as HTMLAnchorElement;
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

  const baseProject: Project = {
    id: 'proj_1',
    title: 'Manual <Prueba> & "Comillas"',
    subtitle: 'Subtítulo de ejemplo',
    author: 'Equipo QA',
    appName: 'Misiones Electronica',
    updatedAt: 1000,
    steps: [
      {
        id: 'sec_1',
        kind: 'section',
        title: 'Inicio rápido',
        description: '',
        imageDataUrl: '',
        width: 0,
        height: 0,
        annotations: [],
        createdAt: 900,
      },
      {
        id: 'step_1',
        kind: 'step',
        title: 'Haz clic en «<Guardar>»',
        description: 'Visita https://ejemplo.com/tienda/. Usa "Aceptar" & confirma.',
        imageDataUrl: 'data:image/jpeg;base64,orig',
        width: 800,
        height: 600,
        annotations: [],
        createdAt: 1000,
      },
      {
        id: 'tip_1',
        kind: 'tip',
        title: 'Usa WhatsApp',
        description: 'Abre «Contacto» para consultar stock.',
        imageDataUrl: '',
        width: 0,
        height: 0,
        annotations: [],
        createdAt: 1100,
      },
    ],
  };

  const brandWithoutContact: BrandConfig = {
    author: 'Soporte',
    supportContact: '',
    theme: 'dark',
  };

  it('throws when exporting empty projects', async () => {
    const emptyProj: Project = { ...baseProject, steps: [] };
    await expect(exportProjectToHtml(emptyProj, brandWithoutContact)).rejects.toThrow();
    await expect(exportProjectToMarkdown(emptyProj, brandWithoutContact)).rejects.toThrow();
  });

  it('exports self-contained Scribe-style HTML with chips, blocks, metadata, and fallback footer', async () => {
    await exportProjectToHtml(baseProject, brandWithoutContact);
    vi.advanceTimersByTime(1000);
    vi.useRealTimers();

    expect(revokeSpy).toHaveBeenCalledWith('blob:mock-url');
    expect(clickSpy).toHaveBeenCalledOnce();
    expect(lastDownload).toMatch(/\.html$/);
    expect(lastBlob).not.toBeNull();

    const html = await readBlobText(lastBlob!);
    expect(html).toContain('Manual &lt;Prueba&gt; &amp; &quot;Comillas&quot;');
    expect(html).toContain('Misiones Electronica');
    expect(html).toContain('10 segundos');
    expect(html).toContain('<h2 class="section-heading">Inicio rápido</h2>');
    expect(html).toContain('<span class="doc-chip doc-chip-ui">&lt;Guardar&gt;</span>');
    expect(html).toContain('href="https://ejemplo.com/tienda/"');
    expect(html).toContain('tip-card');
    expect(html).toContain('data:image/jpeg;base64,STEP_1');
    expect(html).toContain('Generado con GALB - PasoFácil');
  });

  it('exports Markdown with sections, tips, sequential step numbers, and support contact', async () => {
    const brand: BrandConfig = {
      ...brandWithoutContact,
      supportContact: 'soporte@galb.local',
    };
    await exportProjectToMarkdown(baseProject, brand);
    vi.advanceTimersByTime(1000);
    vi.useRealTimers();

    expect(revokeSpy).toHaveBeenCalledWith('blob:mock-url');
    expect(clickSpy).toHaveBeenCalledOnce();
    expect(lastDownload).toMatch(/\.md$/);

    const md = await readBlobText(lastBlob!);
    expect(md).toContain('# Manual <Prueba> & "Comillas"');
    expect(md).toContain('**App/Sitio:** Misiones Electronica');
    expect(md).toContain('## Inicio rápido');
    expect(md).toContain('## 1. Haz clic en «<Guardar>»');
    expect(md).toContain('![Paso 1](data:image/jpeg;base64,STEP_1)');
    expect(md).toContain('> **Consejo — Usa WhatsApp:** Abre «Contacto» para consultar stock.');
    expect(md).toContain('*Soporte: soporte@galb.local*');
  });
});
