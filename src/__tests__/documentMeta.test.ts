import { describe, expect, it } from 'vitest';
import type { Step } from '../types';
import {
  countActionSteps,
  estimateReadingTime,
  formatInstructionChipsHtml,
  formatRelativeDate,
  getInitials,
  getStepDisplayNumber,
  hexToRgb,
  normalizeAccentColor,
} from '../utils/documentMeta';

function makeStep(kind: Step['kind'] = 'step'): Step {
  return {
    id: 's',
    kind,
    title: 'Paso',
    description: '',
    imageDataUrl: kind === 'step' ? 'data:image/jpeg;base64,x' : '',
    width: 800,
    height: 600,
    annotations: [],
    createdAt: 1000,
  };
}

describe('documentMeta', () => {
  it('counts only action steps and computes sequential display numbers', () => {
    const steps: Step[] = [
      makeStep('section'),
      makeStep('step'),
      makeStep('tip'),
      makeStep('step'),
      { ...makeStep('step'), kind: undefined },
    ];

    expect(countActionSteps(steps)).toBe(3);
    expect(getStepDisplayNumber(steps, 0)).toBe(0);
    expect(getStepDisplayNumber(steps, 1)).toBe(1);
    expect(getStepDisplayNumber(steps, 2)).toBe(0);
    expect(getStepDisplayNumber(steps, 3)).toBe(2);
    expect(getStepDisplayNumber(steps, 4)).toBe(3);
  });

  it('estimates reading time in seconds and minutes', () => {
    expect(estimateReadingTime([])).toBe('0 segundos');
    expect(estimateReadingTime([makeStep('tip'), makeStep('section')])).toBe('0 segundos');
    expect(estimateReadingTime([makeStep(), makeStep(), makeStep(), makeStep()])).toBe(
      '40 segundos',
    );
    expect(estimateReadingTime(Array.from({ length: 6 }, () => makeStep()))).toBe(
      '1 minuto',
    );
    expect(estimateReadingTime(Array.from({ length: 12 }, () => makeStep()))).toBe(
      '2 minutos',
    );
  });

  it('formats relative dates in Spanish', () => {
    const now = new Date(2026, 11, 15, 15, 0, 0).getTime();
    const todayMorning = new Date(2026, 11, 15, 8, 0, 0).getTime();
    const yesterday = new Date(2026, 11, 14, 22, 0, 0).getTime();
    const threeDaysAgo = new Date(2026, 11, 12, 10, 0, 0).getTime();
    const older = new Date(2026, 10, 1, 10, 0, 0).getTime();

    expect(formatRelativeDate(todayMorning, now)).toBe('hoy');
    expect(formatRelativeDate(yesterday, now)).toBe('ayer');
    expect(formatRelativeDate(threeDaysAgo, now)).toBe('hace 3 días');
    expect(formatRelativeDate(older, now)).toMatch(/2026/);
  });

  it('computes initials cleanly', () => {
    expect(getInitials('Misiones Electronica')).toBe('ME');
    expect(getInitials('Fabio')).toBe('FA');
    expect(getInitials('   ')).toBe('GP');
  });

  it('formats URLs and «...» UI labels as safe HTML chips', () => {
    const raw =
      'Navega a https://misioneselectronica.com.py/tienda/. Luego haz clic en «Guardar <Ahora>»!';
    const html = formatInstructionChipsHtml(raw);

    expect(html).toContain(
      '<a href="https://misioneselectronica.com.py/tienda/" target="_blank" rel="noopener noreferrer" class="doc-chip doc-chip-url">https://misioneselectronica.com.py/tienda/ ↗</a>.',
    );
    expect(html).toContain('<span class="doc-chip doc-chip-ui">Guardar &lt;Ahora&gt;</span>!');
    expect(html).not.toContain('<Ahora>');
  });

  it('normalizes accent colors and converts hex to RGB safely', () => {
    expect(normalizeAccentColor('#f43f5e')).toBe('#f43f5e');
    expect(normalizeAccentColor('#abc')).toBe('#aabbcc');
    expect(normalizeAccentColor('invalid')).toBe('#4f46e5');
    expect(hexToRgb('#4f46e5')).toEqual([79, 70, 229]);
    expect(hexToRgb('#f0a')).toEqual([255, 0, 170]);
    expect(hexToRgb('bad')).toEqual([79, 70, 229]);
  });
});
