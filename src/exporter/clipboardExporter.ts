import type { BrandConfig, Project } from '../types';
import {
  countActionSteps,
  escapeHtml,
  estimateReadingTime,
  getStepDisplayNumber,
  normalizeAccentColor,
} from '../utils/documentMeta';

export function buildClipboardText(project: Project, brand: BrandConfig): string {
  const lines: string[] = [project.title || 'Manual Técnico'];
  if (project.subtitle) {
    lines.push(project.subtitle);
  }

  const author = (project.author || brand.author || 'Soporte Técnico').trim();
  const metaParts = [
    `Autor: ${author}`,
    `${countActionSteps(project.steps)} pasos`,
    estimateReadingTime(project.steps),
  ];
  if (project.appName) {
    metaParts.push(`App/Sitio: ${project.appName}`);
  }
  lines.push(metaParts.join(' • '), '');

  for (let i = 0; i < project.steps.length; i++) {
    const step = project.steps[i];
    const kind = step.kind ?? 'step';
    if (kind === 'section') {
      lines.push(`## ${step.title}`, '');
      continue;
    }
    if (kind === 'tip') {
      lines.push(`> Consejo — ${step.title}: ${step.description}`.trim(), '');
      continue;
    }
    const num = getStepDisplayNumber(project.steps, i);
    lines.push(`${num}. ${step.title}`);
    if (step.description) {
      lines.push(`   ${step.description}`);
    }
  }

  if (brand.supportContact) {
    lines.push('', `Soporte: ${brand.supportContact}`);
  }
  return lines.join('\n').trim();
}

export function buildClipboardRichHtml(project: Project, brand: BrandConfig): string {
  const accent = normalizeAccentColor(brand.accentColor);
  const author = (project.author || brand.author || 'Soporte Técnico').trim();
  const metaParts = [
    escapeHtml(author),
    `${countActionSteps(project.steps)} pasos`,
    escapeHtml(estimateReadingTime(project.steps)),
  ];
  if (project.appName) {
    metaParts.push(escapeHtml(project.appName));
  }

  const blocks = project.steps
    .map((step, i) => {
      const kind = step.kind ?? 'step';
      if (kind === 'section') {
        return `<h2 style="margin:18px 0 8px;font-size:18px;border-bottom:1px solid #e2e8f0;padding-bottom:4px;color:#0f172a;">${escapeHtml(step.title)}</h2>`;
      }
      if (kind === 'tip') {
        return `<blockquote style="margin:12px 0;padding:10px 14px;background:#fffbeb;border-left:4px solid #f59e0b;border-radius:6px;color:#78350f;"><strong>💡 ${escapeHtml(step.title)}</strong>${step.description ? `<br/><span>${escapeHtml(step.description)}</span>` : ''}</blockquote>`;
      }
      const num = getStepDisplayNumber(project.steps, i);
      return `<div style="margin:10px 0;"><p style="margin:0;font-weight:600;color:#0f172a;"><span style="display:inline-block;min-width:22px;height:22px;line-height:22px;text-align:center;border-radius:999px;background:${accent};color:#ffffff;font-size:12px;margin-right:8px;">${num}</span>${escapeHtml(step.title)}</p>${step.description ? `<p style="margin:4px 0 0 30px;color:#475569;font-size:14px;">${escapeHtml(step.description)}</p>` : ''}</div>`;
    })
    .join('\n');

  const footerText = escapeHtml(brand.supportContact || 'Generado con GALB - PasoFácil');

  return `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:720px;color:#0f172a;">
  <h1 style="margin:0 0 6px;font-size:24px;color:#0f172a;">${escapeHtml(project.title || 'Manual Técnico')}</h1>
  ${project.subtitle ? `<p style="margin:0 0 8px;color:#475569;font-size:15px;">${escapeHtml(project.subtitle)}</p>` : ''}
  <p style="margin:0 0 16px;color:#64748b;font-size:13px;">${metaParts.join(' • ')}</p>
  ${blocks}
  <p style="margin-top:18px;font-size:12px;color:#64748b;">${footerText}</p>
</div>`;
}

export async function copyProjectToClipboard(
  project: Project,
  brand: BrandConfig,
): Promise<'rich' | 'text'> {
  if (project.steps.length === 0) {
    throw new Error('Agrega al menos un paso antes de copiar.');
  }

  const text = buildClipboardText(project, brand);
  const html = buildClipboardRichHtml(project, brand);

  if (
    typeof ClipboardItem !== 'undefined' &&
    typeof navigator.clipboard?.write === 'function'
  ) {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([text], { type: 'text/plain' }),
        }),
      ]);
      return 'rich';
    } catch {
      // Fall back to plain text copy
    }
  }

  if (typeof navigator.clipboard?.writeText === 'function') {
    await navigator.clipboard.writeText(text);
    return 'text';
  }

  throw new Error('Tu navegador no permite copiar al portapapeles.');
}
