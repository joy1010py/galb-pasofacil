import { describe, expect, it } from 'vitest';
import {
  fitImageInBox,
  formatPdfStepTitle,
  getPairedPortraitMaxImgHeight,
  getSingleStepMaxImgHeight,
  isPortraitDimensions,
} from '../exporter/pdfLayout';

describe('pdfLayout', () => {
  it('detects portrait vs landscape dimensions accurately', () => {
    expect(isPortraitDimensions(1080, 2400)).toBe(true);
    expect(isPortraitDimensions(1080, 1920)).toBe(true);
    expect(isPortraitDimensions(1920, 1080)).toBe(false);
    expect(isPortraitDimensions(1000, 1000)).toBe(false);
    expect(isPortraitDimensions(0, 1000)).toBe(false);
  });

  it('scales images proportionally to maximize space inside bounding box', () => {
    // 9:20 portrait screenshot inside 78mm x 192mm column
    const phoneInCol = fitImageInBox(1080, 2400, 78, 192);
    expect(phoneInCol.drawW).toBeCloseTo(78, 2);
    expect(phoneInCol.drawH).toBeCloseTo(173.33, 1);

    // 16:9 desktop screenshot inside 172mm x 112mm single column
    const desktop = fitImageInBox(1920, 1080, 172, 112);
    expect(desktop.drawW).toBeCloseTo(172, 2);
    expect(desktop.drawH).toBeCloseTo(96.75, 2);

    // Very tall 9:24 screenshot capped by maxH
    const ultraTall = fitImageInBox(900, 2400, 78, 192);
    expect(ultraTall.drawH).toBeCloseTo(192, 2);
    expect(ultraTall.drawW).toBeCloseTo(72, 2);
  });

  it('provides large image heights for portrait steps across modes', () => {
    expect(getPairedPortraitMaxImgHeight('standard')).toBeGreaterThanOrEqual(175);
    expect(getPairedPortraitMaxImgHeight('compact')).toBeLessThanOrEqual(105);
    expect(getSingleStepMaxImgHeight('standard', true, 210)).toBeGreaterThanOrEqual(175);
    expect(getSingleStepMaxImgHeight('detailed', true, 225)).toBeGreaterThanOrEqual(200);
    expect(getSingleStepMaxImgHeight('standard', false, 210)).toBe(112);
  });

  it('avoids repeating the step number prefix in PDF headings', () => {
    expect(formatPdfStepTitle('1. Paso 1', 1)).toBe('Paso 1');
    expect(formatPdfStepTitle('2) Abrir menú', 2)).toBe('Abrir menú');
    expect(formatPdfStepTitle('4 - Confirmar carga', 4)).toBe('Confirmar carga');
    expect(formatPdfStepTitle('5. Paso diferente', 3)).toBe('5. Paso diferente');
    expect(formatPdfStepTitle('   ', 3)).toBe('Paso 3');
  });
});
