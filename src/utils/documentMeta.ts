import type { Step } from '../types';

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function countActionSteps(steps: Step[]): number {
  let count = 0;
  for (const s of steps) {
    if ((s.kind ?? 'step') === 'step') count++;
  }
  return count;
}

export function getStepDisplayNumber(steps: Step[], index: number): number {
  const target = steps[index];
  if (!target || (target.kind ?? 'step') !== 'step') return 0;
  let num = 0;
  for (let i = 0; i <= index; i++) {
    if ((steps[i].kind ?? 'step') === 'step') num++;
  }
  return num;
}

export function estimateReadingTime(steps: Step[], secondsPerStep = 10): string {
  const n = countActionSteps(steps);
  if (n <= 0) return '0 segundos';
  const totalSec = n * secondsPerStep;
  if (totalSec < 60) return `${totalSec} segundos`;
  const mins = Math.round(totalSec / 60);
  return mins === 1 ? '1 minuto' : `${mins} minutos`;
}

export function formatRelativeDate(timestamp: number, now = Date.now()): string {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return 'hoy';
  const d = new Date(timestamp);
  const n = new Date(now);
  const dDay = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const nDay = new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime();
  const diffDays = Math.round((nDay - dDay) / 86_400_000);

  if (diffDays <= 0) return 'hoy';
  if (diffDays === 1) return 'ayer';
  if (diffDays < 7) return `hace ${diffDays} días`;
  return d.toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function getInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return 'GP';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function formatInstructionChipsHtml(text: string): string {
  if (!text) return '';
  const escaped = escapeHtml(text);

  const withUrls = escaped.replace(/https?:\/\/[^\s<>"']+/g, (match) => {
    let url = match;
    let trailing = '';
    while (
      url.length > 0 &&
      (/[.,:!?)]/.test(url[url.length - 1]) ||
        (url.endsWith(';') && !/&(?:amp|lt|gt|quot);$/.test(url)))
    ) {
      trailing = url[url.length - 1] + trailing;
      url = url.slice(0, -1);
    }
    if (!url) return match;
    return `<a href="${url}" target="_blank" rel="noopener noreferrer" class="doc-chip doc-chip-url">${url} ↗</a>${trailing}`;
  });

  return withUrls.replace(
    /«([^»]+)»/g,
    '<span class="doc-chip doc-chip-ui">$1</span>',
  );
}

const DEFAULT_ACCENT = '#4f46e5';

export function normalizeAccentColor(hex?: string): string {
  if (!hex) return DEFAULT_ACCENT;
  const trimmed = hex.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    return trimmed.toLowerCase();
  }
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return DEFAULT_ACCENT;
}

export function hexToRgb(hex: string): [number, number, number] {
  const norm = normalizeAccentColor(hex);
  const r = parseInt(norm.slice(1, 3), 16);
  const g = parseInt(norm.slice(3, 5), 16);
  const b = parseInt(norm.slice(5, 7), 16);
  return [r, g, b];
}
