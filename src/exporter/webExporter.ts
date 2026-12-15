import { exportStepAsJpeg } from '../editor/canvasRenderer';
import type { BrandConfig, Project } from '../types';
import {
  countActionSteps,
  escapeHtml,
  estimateReadingTime,
  formatInstructionChipsHtml,
  getInitials,
  getStepDisplayNumber,
  hexToRgb,
  normalizeAccentColor,
} from '../utils/documentMeta';

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9áéíóúñ]+/gi, '-')
      .replace(/^-|-$/g, '') || 'manual'
  );
}

export async function exportProjectToHtml(
  project: Project,
  brand: BrandConfig,
): Promise<void> {
  if (project.steps.length === 0) {
    throw new Error('Agrega al menos un paso antes de exportar.');
  }

  const renderedBlocks = await Promise.all(
    project.steps.map(async (step, idx) => {
      const kind = step.kind ?? 'step';
      const displayNum = getStepDisplayNumber(project.steps, idx);
      let dataUrl = '';
      if (kind === 'step' && step.imageDataUrl) {
        const img = await exportStepAsJpeg(step, displayNum, 1400, 0.85);
        dataUrl = img.dataUrl;
      }
      return {
        kind,
        num: displayNum,
        title: step.title,
        description: step.description,
        dataUrl,
      };
    }),
  );

  const authorName = (project.author || brand.author || 'Soporte Técnico').trim();
  const accent = normalizeAccentColor(brand.accentColor);
  const [ar, ag, ab] = hexToRgb(accent);
  const actionCount = countActionSteps(project.steps);
  const readingTime = estimateReadingTime(project.steps);
  const dateStr = new Date().toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const logoBadge = brand.logoDataUrl
    ? `<img src="${brand.logoDataUrl}" alt="Logo" />`
    : `<span>${escapeHtml(getInitials(project.appName || authorName))}</span>`;

  const blocksHtml = renderedBlocks
    .map((b) => {
      if (b.kind === 'section') {
        return `
    <h2 class="section-heading">${escapeHtml(b.title)}</h2>`;
      }
      if (b.kind === 'tip') {
        return `
    <aside class="tip-card">
      <div class="tip-head">
        <span class="tip-icon" aria-hidden="true">💡</span>
        <h3>${escapeHtml(b.title)}</h3>
      </div>
      ${b.description ? `<p class="tip-body">${formatInstructionChipsHtml(b.description)}</p>` : ''}
    </aside>`;
      }
      return `
    <section class="step">
      <div class="step-head">
        <span class="badge">${b.num}</span>
        <div class="step-text">
          <h2>${formatInstructionChipsHtml(b.title)}</h2>
          ${b.description ? `<p>${formatInstructionChipsHtml(b.description)}</p>` : ''}
        </div>
      </div>
      ${b.dataUrl ? `<img src="${b.dataUrl}" alt="Paso ${b.num}" loading="lazy" />` : ''}
    </section>`;
    })
    .join('\n');

  const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(project.title)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; background: #f8fafc; color: #0f172a; margin: 0; padding: 1.5rem 1rem 3rem; line-height: 1.55; }
    .topbar { max-width: 780px; margin: 0 auto 1.25rem; display: flex; justify-content: flex-end; }
    .print-btn { border: 1px solid #cbd5e1; background: #ffffff; color: #0f172a; border-radius: 10px; padding: 0.45rem 0.9rem; font-size: 0.85rem; font-weight: 600; cursor: pointer; }
    .print-btn:hover { background: #f1f5f9; }
    .container { max-width: 780px; margin: 0 auto; }
    .hero { display: flex; align-items: flex-start; gap: 1.25rem; margin-bottom: 2rem; }
    .hero-logo { width: 64px; height: 64px; border-radius: 999px; background: #ffffff; border: 1px solid #e2e8f0; box-shadow: 0 0 0 5px rgba(${ar}, ${ag}, ${ab}, 0.14); display: flex; align-items: center; justify-content: center; overflow: hidden; flex-shrink: 0; font-size: 1.25rem; font-weight: 800; color: ${accent}; }
    .hero-logo img { width: 100%; height: 100%; object-fit: contain; padding: 6px; }
    .hero-body { flex: 1; min-width: 0; }
    .hero h1 { margin: 0 0 .45rem; font-size: 1.85rem; line-height: 1.2; letter-spacing: -0.02em; }
    .subtitle { color: #475569; margin: 0 0 .85rem; font-size: .98rem; }
    .meta { display: flex; flex-wrap: wrap; align-items: center; gap: .6rem 1rem; color: #64748b; font-size: .85rem; }
    .author-pill { display: inline-flex; align-items: center; gap: .45rem; color: #1e293b; font-weight: 600; }
    .author-avatar { width: 22px; height: 22px; border-radius: 999px; background: ${accent}; color: #ffffff; font-size: .7rem; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; }
    .app-chip { display: inline-flex; align-items: center; gap: .4rem; margin-top: .75rem; padding: .28rem .65rem; border-radius: 8px; background: #ffffff; border: 1px solid #e2e8f0; font-size: .8rem; font-weight: 600; color: #334155; }
    .app-dot { width: 8px; height: 8px; border-radius: 999px; background: ${accent}; }
    .section-heading { margin: 2rem 0 .75rem; padding-bottom: .4rem; border-bottom: 1px solid #e2e8f0; font-size: 1.25rem; font-weight: 700; color: #0f172a; }
    .tip-card { background: #fffbeb; border: 1px solid #fcd34d; border-radius: 16px; padding: 1.1rem 1.25rem; margin-bottom: 1.25rem; }
    .tip-head { display: flex; align-items: center; gap: .55rem; margin-bottom: .35rem; }
    .tip-head h3 { margin: 0; font-size: 1rem; color: #78350f; }
    .tip-body { margin: 0 0 0 1.85rem; font-size: .92rem; color: #92400e; }
    .step { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 1.35rem 1.5rem; margin-bottom: 1.25rem; box-shadow: 0 1px 2px rgba(15, 23, 42, 0.03); }
    .step-head { display: flex; align-items: flex-start; gap: .85rem; margin-bottom: 1rem; }
    .badge { width: 30px; height: 30px; border-radius: 999px; background: rgba(${ar}, ${ag}, ${ab}, 0.12); color: ${accent}; font-weight: 700; font-size: .9rem; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; margin-top: 2px; }
    .step-text { flex: 1; min-width: 0; }
    .step h2 { margin: 0 0 .25rem; font-size: 1.05rem; font-weight: 600; line-height: 1.4; }
    .step p { color: #475569; margin: 0; font-size: .92rem; }
    .step img { width: 100%; height: auto; border-radius: 10px; border: 1px solid #e2e8f0; display: block; }
    .doc-chip { display: inline-flex; align-items: center; gap: .2rem; padding: .08rem .45rem; border-radius: 6px; font-size: .92em; font-weight: 500; border: 1px solid transparent; word-break: break-word; }
    .doc-chip-url { background: #f0f9ff; color: #0369a1; border-color: #bae6fd; text-decoration: none; }
    .doc-chip-url:hover { text-decoration: underline; }
    .doc-chip-ui { background: #eef2ff; color: #4338ca; border-color: #c7d2fe; font-weight: 600; }
    footer { text-align: center; color: #64748b; font-size: .85rem; margin-top: 2.25rem; }
    @media print { .topbar { display: none; } body { background: #ffffff; padding: 0; } .step { break-inside: avoid; box-shadow: none; } }
  </style>
</head>
<body>
  <div class="topbar">
    <button class="print-btn" onclick="window.print()">Imprimir / Guardar PDF</button>
  </div>
  <div class="container">
    <header class="hero">
      <div class="hero-logo">${logoBadge}</div>
      <div class="hero-body">
        <h1>${escapeHtml(project.title)}</h1>
        ${project.subtitle ? `<p class="subtitle">${escapeHtml(project.subtitle)}</p>` : ''}
        <div class="meta">
          <span class="author-pill"><span class="author-avatar">${escapeHtml(getInitials(authorName))}</span>${escapeHtml(authorName)}</span>
          <span>${actionCount} ${actionCount === 1 ? 'paso' : 'pasos'}</span>
          <span>${escapeHtml(readingTime)}</span>
          <span>${escapeHtml(dateStr)}</span>
        </div>
        ${project.appName ? `<div class="app-chip"><span class="app-dot"></span>${escapeHtml(project.appName)}</div>` : ''}
      </div>
    </header>
    ${blocksHtml}
    <footer>${escapeHtml(brand.supportContact || 'Generado con GALB - PasoFácil')}</footer>
  </div>
</body>
</html>`;

  downloadBlob(new Blob([html], { type: 'text/html;charset=utf-8' }), `${slugify(project.title)}.html`);
}

export async function exportProjectToMarkdown(
  project: Project,
  brand: BrandConfig,
): Promise<void> {
  if (project.steps.length === 0) {
    throw new Error('Agrega al menos un paso antes de exportar.');
  }

  const lines: string[] = [`# ${project.title}`, ''];
  if (project.subtitle) {
    lines.push(`> ${project.subtitle}`, '');
  }
  const appMeta = project.appName ? ` | **App/Sitio:** ${project.appName}` : '';
  lines.push(
    `**Autor:** ${project.author || brand.author} | **Duración:** ${estimateReadingTime(project.steps)}${appMeta} | **Fecha:** ${new Date().toLocaleDateString('es-ES')}`,
    '',
    '---',
    '',
  );

  for (let i = 0; i < project.steps.length; i++) {
    const step = project.steps[i];
    const kind = step.kind ?? 'step';
    if (kind === 'section') {
      lines.push(`## ${step.title}`, '');
      continue;
    }
    if (kind === 'tip') {
      lines.push(`> **Consejo — ${step.title}:** ${step.description}`, '');
      continue;
    }

    const num = getStepDisplayNumber(project.steps, i);
    lines.push(`## ${num}. ${step.title}`, '');
    if (step.description) {
      lines.push(step.description, '');
    }
    if (step.imageDataUrl) {
      const img = await exportStepAsJpeg(step, num, 1400, 0.85);
      lines.push(`![Paso ${num}](${img.dataUrl})`, '');
    }
  }

  if (brand.supportContact) {
    lines.push('---', `*Soporte: ${brand.supportContact}*`);
  }

  downloadBlob(
    new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' }),
    `${slugify(project.title)}.md`,
  );
}
