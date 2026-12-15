import { describe, expect, it } from 'vitest';
import { buildStepInstruction } from '../ocr/tesseractService';
import { formatTime, uid } from '../utils/image';

describe('buildStepInstruction', () => {
  it('formats title and description when OCR text is present', () => {
    const res = buildStepInstruction('Haz clic en', 'Guardar cambios', 2);
    expect(res.title).toBe('Haz clic en «Guardar cambios»');
    expect(res.description).toContain('«Guardar cambios»');
  });

  it('falls back cleanly when OCR text is empty', () => {
    const res = buildStepInstruction('Selecciona', undefined, 4);
    expect(res.title).toBe('Selecciona el elemento señalado');
    expect(res.description).toContain('Paso 4');
  });
});

describe('image utils', () => {
  it('formats seconds as mm:ss.t', () => {
    expect(formatTime(0)).toBe('00:00.0');
    expect(formatTime(65.4)).toBe('01:05.4');
    expect(formatTime(NaN)).toBe('00:00');
  });

  it('generates unique prefixed IDs', () => {
    const a = uid('step');
    const b = uid('step');
    expect(a.startsWith('step_')).toBe(true);
    expect(a).not.toBe(b);
  });
});
