// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildClipboardRichHtml,
  buildClipboardText,
  copyProjectToClipboard,
} from '../exporter/clipboardExporter';
import type { BrandConfig, Project } from '../types';

const sampleProject: Project = {
  id: 'proj_clip',
  title: 'Consultar productos <WhatsApp>',
  subtitle: 'Guía rápida para clientes',
  author: 'Fabio',
  appName: 'Misiones Electronica',
  updatedAt: 1000,
  steps: [
    {
      id: 'sec1',
      kind: 'section',
      title: 'Acceso a la tienda',
      description: '',
      imageDataUrl: '',
      width: 0,
      height: 0,
      annotations: [],
      createdAt: 1000,
    },
    {
      id: 's1',
      kind: 'step',
      title: 'Abre https://misioneselectronica.com.py/tienda/',
      description: 'Haz clic en «Contactar».',
      imageDataUrl: 'data:image/jpeg;base64,VERYLONGBASE64DATA',
      width: 800,
      height: 600,
      annotations: [],
      createdAt: 1000,
    },
    {
      id: 't1',
      kind: 'tip',
      title: 'Horario',
      description: 'Responden de lunes a sábado.',
      imageDataUrl: '',
      width: 0,
      height: 0,
      annotations: [],
      createdAt: 1000,
    },
  ],
};

const sampleBrand: BrandConfig = {
  author: 'Soporte',
  supportContact: 'soporte@galb.local',
  accentColor: '#f43f5e',
  theme: 'light',
};

describe('clipboardExporter', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('builds clean plain text without base64 blobs and with sequential numbering', () => {
    const txt = buildClipboardText(sampleProject, sampleBrand);
    expect(txt).toContain('Consultar productos <WhatsApp>');
    expect(txt).toContain('App/Sitio: Misiones Electronica');
    expect(txt).toContain('## Acceso a la tienda');
    expect(txt).toContain('1. Abre https://misioneselectronica.com.py/tienda/');
    expect(txt).toContain('> Consejo — Horario: Responden de lunes a sábado.');
    expect(txt).toContain('Soporte: soporte@galb.local');
    expect(txt).not.toContain('VERYLONGBASE64DATA');
  });

  it('builds escaped rich HTML with brand accent color', () => {
    const html = buildClipboardRichHtml(sampleProject, sampleBrand);
    expect(html).toContain('Consultar productos &lt;WhatsApp&gt;');
    expect(html).toContain('background:#f43f5e');
    expect(html).toContain('Acceso a la tienda');
  });

  it('throws on empty project and falls back to writeText when ClipboardItem is unavailable', async () => {
    await expect(
      copyProjectToClipboard({ ...sampleProject, steps: [] }, sampleBrand),
    ).rejects.toThrow();

    const writeTextSpy = vi.fn(async (_text: string) => {});
    vi.stubGlobal('ClipboardItem', undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextSpy },
    });

    const mode = await copyProjectToClipboard(sampleProject, sampleBrand);
    expect(mode).toBe('text');
    expect(writeTextSpy).toHaveBeenCalledOnce();
    expect(writeTextSpy.mock.calls[0][0]).toContain('1. Abre https://misioneselectronica.com.py/tienda/');
  });
});
