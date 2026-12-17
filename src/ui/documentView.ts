import { isScreenCaptureSupported } from '../capture/screenRecorder';
import { exportStepAsJpeg } from '../editor/canvasRenderer';
import type { BrandConfig, Project, Step } from '../types';
import {
  countActionSteps,
  escapeHtml,
  estimateReadingTime,
  formatInstructionChipsHtml,
  formatRelativeDate,
  getInitials,
  getStepDisplayNumber,
  hexToRgb,
  normalizeAccentColor,
} from '../utils/documentMeta';
import { icons } from './icons';

export interface DocumentViewCallbacks {
  onProjectMetaChanged: (patch: {
    title?: string;
    subtitle?: string;
    appName?: string;
  }) => void;
  onStepTextChanged: (
    stepId: string,
    patch: { title?: string; description?: string },
  ) => void;
  onInsertAt: (index: number, action: 'image' | 'tip' | 'section') => void;
  onEditInCanvas: (
    stepId: string,
    cardEl: HTMLElement,
    slotEl: HTMLElement,
  ) => void;
  onMoveStep: (index: number, delta: -1 | 1) => void;
  onDeleteStep: (index: number) => void;
  onQuickRecord: () => void;
  onQuickImport: () => void;
  onCopyGuide: () => void;
  onPrintGuide: () => void;
  onOpenBrandSettings: () => void;
}

let renderGeneration = 0;

function renderInsertDivider(insertIndex: number): string {
  return `
  <div class="doc-insert-row relative flex items-center justify-center py-1 group">
    <div class="w-full border-t border-dashed border-slate-200 dark:border-slate-800 group-hover:border-indigo-300 dark:group-hover:border-indigo-700 transition-colors"></div>
    <button type="button" data-doc-insert-btn="${insertIndex}" title="Insertar aquí"
      class="absolute w-7 h-7 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:border-indigo-400 dark:hover:border-indigo-500 shadow-2xs flex items-center justify-center transition cursor-pointer">
      ${icons.plus}
    </button>
    <div data-doc-insert-menu="${insertIndex}" class="hidden absolute top-8 z-20 flex flex-col sm:flex-row items-stretch sm:items-center max-w-[92vw] gap-1 p-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl">
      <button type="button" data-insert-action="image" data-insert-idx="${insertIndex}"
        class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-indigo-50 dark:hover:bg-indigo-500/15 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer whitespace-nowrap">
        ${icons.image} Paso con captura
      </button>
      <button type="button" data-insert-action="tip" data-insert-idx="${insertIndex}"
        class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-amber-50 dark:hover:bg-amber-500/15 hover:text-amber-700 dark:hover:text-amber-300 cursor-pointer whitespace-nowrap">
        ${icons.lightbulb} Consejo / Nota
      </button>
      <button type="button" data-insert-action="section" data-insert-idx="${insertIndex}"
        class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap">
        ${icons.heading} Título de sección
      </button>
    </div>
  </div>`;
}

function renderCardActions(idx: number, canEditCanvas: boolean): string {
  return `
  <div class="flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover/card:opacity-100 transition-opacity shrink-0">
    ${
      canEditCanvas
        ? `<button type="button" data-doc-action="edit" data-idx="${idx}" title="Anotar en lienzo"
            class="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-500/15 text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer">
            ${icons.pencil} <span class="hidden sm:inline">Anotar</span>
          </button>`
        : ''
    }
    <button type="button" data-doc-action="up" data-idx="${idx}" title="Subir"
      class="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">${icons.up}</button>
    <button type="button" data-doc-action="down" data-idx="${idx}" title="Bajar"
      class="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">${icons.down}</button>
    <button type="button" data-doc-action="delete" data-idx="${idx}" title="Eliminar"
      class="p-1 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer">${icons.trash}</button>
  </div>`;
}

function renderStepBlock(
  step: Step,
  idx: number,
  steps: Step[],
  accent: string,
  rgb: [number, number, number],
): string {
  const kind = step.kind ?? 'step';

  if (kind === 'section') {
    return `
    <div class="group/card pt-4 pb-1 flex items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800" data-doc-step="${step.id}">
      <input type="text" data-doc-step-title="${step.id}" value="${escapeHtml(step.title)}"
        placeholder="Título de sección..."
        class="flex-1 text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 bg-transparent border-0 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 rounded-lg px-1.5 py-0.5 -mx-1.5" />
      ${renderCardActions(idx, false)}
    </div>`;
  }

  if (kind === 'tip') {
    const descChips = step.description
      ? formatInstructionChipsHtml(step.description)
      : '';
    return `
    <article class="group/card rounded-2xl border border-amber-300/70 dark:border-amber-500/30 bg-amber-50/75 dark:bg-amber-500/10 p-4 sm:p-5 space-y-2" data-doc-step="${step.id}">
      <div class="flex items-start justify-between gap-3">
        <div class="flex items-center gap-2.5 flex-1 min-w-0">
          <span class="w-8 h-8 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
            ${icons.lightbulb}
          </span>
          <input type="text" data-doc-step-title="${step.id}" value="${escapeHtml(step.title)}"
            placeholder="Consejo o nota importante..."
            class="flex-1 min-w-0 text-sm sm:text-base font-semibold text-amber-950 dark:text-amber-100 bg-transparent border-0 focus:outline-none focus:ring-2 focus:ring-amber-500/30 rounded-lg px-1.5 py-0.5 -mx-1.5" />
        </div>
        ${renderCardActions(idx, false)}
      </div>
      <div class="pl-0 sm:pl-10 space-y-1.5">
        <textarea data-doc-step-desc="${step.id}" rows="2" placeholder="Escribe una nota, advertencia o enlace útil..."
          class="w-full text-sm text-amber-900/90 dark:text-amber-100/90 bg-transparent border border-transparent focus:border-amber-400/60 focus:bg-white/60 dark:focus:bg-slate-900/40 rounded-lg px-2 py-1 -mx-2 focus:outline-none resize-y">${escapeHtml(step.description)}</textarea>
        ${
          descChips && (step.description.includes('http') || step.description.includes('«'))
            ? `<div data-doc-desc-preview="${step.id}" class="text-xs text-amber-900/80 dark:text-amber-200/80 leading-relaxed">${descChips}</div>`
            : ''
        }
      </div>
    </article>`;
  }

  const displayNum = getStepDisplayNumber(steps, idx);
  const titleHtml = formatInstructionChipsHtml(step.title || `Paso ${displayNum}`);
  const descHtml = step.description ? formatInstructionChipsHtml(step.description) : '';
  const [ar, ag, ab] = rgb;

  return `
  <article class="group/card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs p-5 sm:p-6 space-y-3.5 transition hover:border-slate-300 dark:hover:border-slate-700" data-doc-step="${step.id}">
    <div class="flex items-start justify-between gap-3">
      <div class="flex items-start gap-3 flex-1 min-w-0">
        <span class="w-8 h-8 rounded-full font-bold text-sm flex items-center justify-center shrink-0 mt-0.5" style="background:rgba(${ar},${ag},${ab},0.13);color:${accent}">${displayNum}</span>
        <div class="flex-1 min-w-0 space-y-1">
          <div data-doc-title-display="${step.id}" title="Haz clic para editar el título"
            class="text-base sm:text-[17px] font-semibold text-slate-900 dark:text-slate-100 leading-snug cursor-text rounded-lg px-1.5 py-0.5 -mx-1.5 hover:bg-slate-50 dark:hover:bg-slate-800/60">
            ${titleHtml}
          </div>
          <input type="text" data-doc-title-edit="${step.id}" value="${escapeHtml(step.title)}"
            class="hidden w-full text-base sm:text-[17px] font-semibold text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-slate-950 border border-indigo-400 rounded-lg px-2 py-0.5 -mx-1.5 focus:outline-none" />

          ${
            descHtml
              ? `<div data-doc-desc-display="${step.id}" title="Haz clic para editar la descripción"
                  class="text-sm text-slate-600 dark:text-slate-400 leading-relaxed cursor-text rounded-lg px-1.5 py-0.5 -mx-1.5 hover:bg-slate-50 dark:hover:bg-slate-800/60">${descHtml}</div>`
              : `<div data-doc-desc-display="${step.id}"
                  class="text-xs italic text-slate-400 cursor-text rounded-lg px-1.5 py-0.5 -mx-1.5 hover:bg-slate-50 dark:hover:bg-slate-800/60">+ Agregar detalle o URL...</div>`
          }
          <textarea data-doc-desc-edit="${step.id}" rows="2" placeholder="Descripción o nota adicional..."
            class="hidden w-full text-sm text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 border border-indigo-400 rounded-lg px-2 py-1 -mx-1.5 focus:outline-none resize-y">${escapeHtml(step.description)}</textarea>
        </div>
      </div>
      ${renderCardActions(idx, true)}
    </div>

    ${
      step.imageDataUrl
        ? `<div class="pl-0 sm:pl-11">
            <div class="relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 cursor-pointer group/img" data-doc-open-canvas="${step.id}">
              <img data-doc-step-img="${step.id}" src="${step.imageDataUrl}" alt="Paso ${displayNum}" class="w-full h-auto block" loading="lazy" />
              <span class="opacity-0 group-hover/img:opacity-100 transition-opacity absolute bottom-2.5 right-2.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900/80 text-white text-xs font-medium shadow">
                ${icons.pencil} Editar anotaciones
              </span>
            </div>
          </div>`
        : ''
    }
  </article>`;
}

export async function renderDocumentView(
  container: HTMLElement,
  project: Project,
  brand: BrandConfig,
  callbacks: DocumentViewCallbacks,
): Promise<void> {
  const currentGen = ++renderGeneration;
  const authorName = (project.author || brand.author || 'Soporte Técnico').trim();
  const accent = normalizeAccentColor(brand.accentColor);
  const rgb = hexToRgb(accent);
  const [ar, ag, ab] = rgb;
  const actionCount = countActionSteps(project.steps);
  const readingTime = estimateReadingTime(project.steps);
  const relativeDate = formatRelativeDate(project.updatedAt);
  const initials = getInitials(project.appName || authorName);
  const authorInitials = getInitials(authorName);

  const logoHtml = brand.logoDataUrl
    ? `<img src="${brand.logoDataUrl}" alt="Logo" class="w-full h-full object-contain p-1.5" />`
    : `<span class="text-xl font-extrabold tracking-tight" style="color:${accent}">${escapeHtml(initials)}</span>`;

  const outlineItemsHtml = project.steps
    .map((step, idx) => {
      const kind = step.kind ?? 'step';
      if (kind === 'tip') return '';
      const label =
        kind === 'section'
          ? `§ ${step.title || 'Sección'}`
          : `${getStepDisplayNumber(project.steps, idx)}. ${step.title || 'Paso'}`;
      return `<button type="button" data-doc-jump="${step.id}"
        class="w-full text-left px-2.5 py-1.5 rounded-lg text-xs truncate hover:bg-slate-100 dark:hover:bg-slate-800 ${
          kind === 'section'
            ? 'font-bold text-slate-900 dark:text-slate-100'
            : 'text-slate-600 dark:text-slate-300'
        } cursor-pointer">${escapeHtml(label)}</button>`;
    })
    .filter(Boolean)
    .join('');

  const canRecordScreen = isScreenCaptureSupported();
  const docImportCls = canRecordScreen
    ? 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700'
    : 'bg-indigo-600 hover:bg-indigo-500 text-white';

  const stepsHtml =
    project.steps.length === 0
      ? `
      ${renderInsertDivider(0)}
      <div class="rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-8 sm:p-10 text-center space-y-4">
        <div class="w-12 h-12 rounded-2xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto">
          ${icons.sparkles}
        </div>
        <div>
          <h2 class="text-base sm:text-lg font-bold">Tu documento está listo para empezar</h2>
          <p class="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-1">
            ${canRecordScreen ? 'Graba tu pantalla, importa capturas o haz clic en el botón <strong>+</strong> de arriba para insertar un paso, consejo o sección.' : 'Importa un video grabado desde tu celular o capturas sueltas, o pulsa <strong>+</strong> arriba para empezar.'}
          </p>
        </div>
        <div class="flex flex-wrap items-center justify-center gap-2.5">
          <button type="button" data-doc-empty-record class="${canRecordScreen ? 'inline-flex' : 'hidden'} items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold cursor-pointer">
            ${icons.monitor} Grabar Pantalla
          </button>
          <button type="button" data-doc-empty-import class="inline-flex items-center gap-2 px-4 py-2 rounded-xl ${docImportCls} text-sm font-semibold cursor-pointer">
            ${icons.video} Importar Video / Foto
          </button>
        </div>
      </div>`
      : `
      ${renderInsertDivider(0)}
      ${project.steps
        .map(
          (step, idx) =>
            `${renderStepBlock(step, idx, project.steps, accent, rgb)}\n${renderInsertDivider(idx + 1)}`,
        )
        .join('\n')}`;

  container.innerHTML = `
  <div class="relative max-w-[780px] mx-auto py-6 sm:py-8 px-4 sm:px-6 space-y-5">
    <!-- Top Compact Document Action Bar -->
    <div class="doc-topbar-actions flex flex-wrap items-center justify-end gap-2">
      ${
        outlineItemsHtml
          ? `<div class="relative xl:hidden mr-auto sm:mr-0">
              <button type="button" data-doc-mobile-outline-toggle class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 shadow-2xs transition cursor-pointer">
                ${icons.list} Índice
              </button>
              <div data-doc-mobile-outline-menu class="hidden absolute left-0 sm:left-auto sm:right-0 top-10 z-30 w-64 max-w-[85vw] max-h-72 overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-2 shadow-xl space-y-0.5">
                <div class="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">Índice de la guía</div>
                ${outlineItemsHtml}
              </div>
            </div>`
          : ''
      }
      <button type="button" data-doc-copy class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 shadow-2xs transition cursor-pointer">
        ${icons.copy} Copiar guía
      </button>
      <button type="button" data-doc-print class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 shadow-2xs transition cursor-pointer">
        ${icons.printer} Imprimir
      </button>
      <button type="button" data-doc-brand class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 shadow-2xs transition cursor-pointer">
        ${icons.settings} Marca
      </button>
    </div>

    <!-- Hero Header -->
    <section class="flex flex-col sm:flex-row items-start gap-3.5 sm:gap-5 pb-4">
      <div class="w-12 h-12 sm:w-16 sm:h-16 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex items-center justify-center overflow-hidden shrink-0" style="box-shadow: 0 0 0 5px rgba(${ar},${ag},${ab},0.14)">
        ${logoHtml}
      </div>

      <div class="flex-1 min-w-0 w-full space-y-2.5">
        <input type="text" data-doc-field="title" value="${escapeHtml(project.title)}"
          placeholder="Título del manual..."
          class="w-full text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 bg-transparent border-0 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 rounded-lg px-1.5 py-0.5 -mx-1.5" />

        <textarea data-doc-field="subtitle" rows="2"
          placeholder="Agrega una descripción breve de qué enseña esta guía..."
          class="w-full text-sm sm:text-[15px] text-slate-600 dark:text-slate-400 bg-transparent border-0 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 rounded-lg px-1.5 py-0.5 -mx-1.5 resize-none leading-relaxed">${escapeHtml(project.subtitle)}</textarea>

        <!-- Metadata Strip -->
        <div class="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500 dark:text-slate-400 pt-1">
          <span class="inline-flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200">
            <span class="w-6 h-6 rounded-full text-white text-[11px] font-bold flex items-center justify-center" style="background:${accent}">${escapeHtml(authorInitials)}</span>
            <span>${escapeHtml(authorName)}</span>
          </span>
          <span>${actionCount} ${actionCount === 1 ? 'paso' : 'pasos'}</span>
          <span>${escapeHtml(readingTime)}</span>
          <span class="inline-flex items-center gap-1">${icons.clock} ${escapeHtml(relativeDate)}</span>
        </div>

        <!-- App / Site Chip -->
        <div class="pt-1">
          <label class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs text-xs text-slate-600 dark:text-slate-300">
            <span class="w-2 h-2 rounded-full shrink-0" style="background:${accent}"></span>
            <input type="text" data-doc-field="appName" value="${escapeHtml(project.appName || '')}"
              placeholder="+ App o sitio (ej. Excel, Tienda Web)"
              class="bg-transparent border-0 focus:outline-none text-xs font-medium w-44 sm:w-56 max-w-full placeholder:text-slate-400" />
          </label>
        </div>
      </div>
    </section>

    <!-- Steps Stream -->
    <section class="space-y-2.5">
      ${stepsHtml}
    </section>
  </div>

  <!-- Scribe-style Floating Right Rail -->
  <aside class="doc-floating-rail hidden xl:flex fixed right-5 top-24 z-20 flex-col gap-2">
    ${
      outlineItemsHtml
        ? `<div class="relative bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-1 shadow-md flex flex-col gap-1">
            <button type="button" data-doc-outline-toggle title="Índice rápido"
              class="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer">
              ${icons.list}
            </button>
            <div data-doc-outline-menu class="hidden absolute right-12 top-0 w-64 max-h-80 overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-2 shadow-xl space-y-0.5">
              <div class="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">Índice de la guía</div>
              ${outlineItemsHtml}
            </div>
          </div>`
        : ''
    }
    <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-1 shadow-md flex flex-col gap-1">
      <button type="button" data-doc-copy title="Copiar guía al portapapeles"
        class="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer">
        ${icons.copy}
      </button>
      <button type="button" data-doc-print title="Imprimir / Guardar PDF"
        class="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer">
        ${icons.printer}
      </button>
      <button type="button" data-doc-brand title="Marca, color y portada"
        class="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer">
        ${icons.settings}
      </button>
    </div>
  </aside>`;

  // Bind Document Quick Actions & Floating Rail
  container.querySelectorAll('[data-doc-copy]').forEach((btn) => {
    btn.addEventListener('click', () => callbacks.onCopyGuide());
  });
  container.querySelectorAll('[data-doc-print]').forEach((btn) => {
    btn.addEventListener('click', () => callbacks.onPrintGuide());
  });
  container.querySelectorAll('[data-doc-brand]').forEach((btn) => {
    btn.addEventListener('click', () => callbacks.onOpenBrandSettings());
  });

  const outlineToggle = container.querySelector('[data-doc-outline-toggle]');
  const outlineMenu = container.querySelector('[data-doc-outline-menu]');
  const mobileOutlineToggle = container.querySelector('[data-doc-mobile-outline-toggle]');
  const mobileOutlineMenu = container.querySelector('[data-doc-mobile-outline-menu]');
  outlineToggle?.addEventListener('click', (e) => {
    e.stopPropagation();
    outlineMenu?.classList.toggle('hidden');
  });
  mobileOutlineToggle?.addEventListener('click', (e) => {
    e.stopPropagation();
    mobileOutlineMenu?.classList.toggle('hidden');
  });
  container.querySelectorAll<HTMLButtonElement>('[data-doc-jump]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.docJump;
      outlineMenu?.classList.add('hidden');
      mobileOutlineMenu?.classList.add('hidden');
      const target = container.querySelector<HTMLElement>(`[data-doc-step="${id}"]`);
      target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  });

  // Bind Hero Meta Inputs
  container
    .querySelector<HTMLInputElement>('[data-doc-field="title"]')
    ?.addEventListener('input', (e) => {
      callbacks.onProjectMetaChanged({ title: (e.target as HTMLInputElement).value });
    });
  container
    .querySelector<HTMLTextAreaElement>('[data-doc-field="subtitle"]')
    ?.addEventListener('input', (e) => {
      callbacks.onProjectMetaChanged({
        subtitle: (e.target as HTMLTextAreaElement).value,
      });
    });
  container
    .querySelector<HTMLInputElement>('[data-doc-field="appName"]')
    ?.addEventListener('change', (e) => {
      callbacks.onProjectMetaChanged({
        appName: (e.target as HTMLInputElement).value.trim() || undefined,
      });
    });

  // Empty state quick triggers
  container
    .querySelector('[data-doc-empty-record]')
    ?.addEventListener('click', () => callbacks.onQuickRecord());
  container
    .querySelector('[data-doc-empty-import]')
    ?.addEventListener('click', () => callbacks.onQuickImport());

  // Bind "+" insertion dividers
  container.querySelectorAll<HTMLButtonElement>('[data-doc-insert-btn]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const idx = btn.dataset.docInsertBtn;
      const targetMenu = container.querySelector<HTMLElement>(
        `[data-doc-insert-menu="${idx}"]`,
      );
      const willOpen = targetMenu?.classList.contains('hidden');
      container
        .querySelectorAll('[data-doc-insert-menu]')
        .forEach((m) => m.classList.add('hidden'));
      if (willOpen) targetMenu?.classList.remove('hidden');
    });
  });

  container.querySelectorAll<HTMLButtonElement>('[data-insert-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const action = btn.dataset.insertAction as 'image' | 'tip' | 'section';
      const idx = Number(btn.dataset.insertIdx);
      container
        .querySelectorAll('[data-doc-insert-menu]')
        .forEach((m) => m.classList.add('hidden'));
      callbacks.onInsertAt(idx, action);
    });
  });

  // Bind step inline editors & card actions
  container.querySelectorAll<HTMLInputElement>('[data-doc-step-title]').forEach((input) => {
    input.addEventListener('input', () => {
      const stepId = input.dataset.docStepTitle!;
      callbacks.onStepTextChanged(stepId, { title: input.value });
    });
  });

  container.querySelectorAll<HTMLTextAreaElement>('[data-doc-step-desc]').forEach((ta) => {
    ta.addEventListener('input', () => {
      const stepId = ta.dataset.docStepDesc!;
      callbacks.onStepTextChanged(stepId, { description: ta.value });
    });
  });

  // Click-to-edit formatted title & description on normal 'step' cards
  container.querySelectorAll<HTMLElement>('[data-doc-title-display]').forEach((disp) => {
    const stepId = disp.dataset.docTitleDisplay!;
    const editInput = container.querySelector<HTMLInputElement>(
      `[data-doc-title-edit="${stepId}"]`,
    );
    if (!editInput) return;

    disp.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('a')) return;
      disp.classList.add('hidden');
      editInput.classList.remove('hidden');
      editInput.focus();
      editInput.select();
    });

    const commitTitle = () => {
      editInput.classList.add('hidden');
      disp.classList.remove('hidden');
      disp.innerHTML = formatInstructionChipsHtml(editInput.value || 'Paso');
      callbacks.onStepTextChanged(stepId, { title: editInput.value });
    };

    editInput.addEventListener('blur', commitTitle);
    editInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        editInput.blur();
      }
    });
  });

  container.querySelectorAll<HTMLElement>('[data-doc-desc-display]').forEach((disp) => {
    const stepId = disp.dataset.docDescDisplay!;
    const editTa = container.querySelector<HTMLTextAreaElement>(
      `[data-doc-desc-edit="${stepId}"]`,
    );
    if (!editTa) return;

    disp.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('a')) return;
      disp.classList.add('hidden');
      editTa.classList.remove('hidden');
      editTa.focus();
    });

    editTa.addEventListener('blur', () => {
      editTa.classList.add('hidden');
      disp.classList.remove('hidden');
      if (editTa.value.trim()) {
        disp.className =
          'text-sm text-slate-600 dark:text-slate-400 leading-relaxed cursor-text rounded-lg px-1.5 py-0.5 -mx-1.5 hover:bg-slate-50 dark:hover:bg-slate-800/60';
        disp.innerHTML = formatInstructionChipsHtml(editTa.value);
      } else {
        disp.className =
          'text-xs italic text-slate-400 cursor-text rounded-lg px-1.5 py-0.5 -mx-1.5 hover:bg-slate-50 dark:hover:bg-slate-800/60';
        disp.textContent = '+ Agregar detalle o URL...';
      }
      callbacks.onStepTextChanged(stepId, { description: editTa.value });
    });
  });

  // Card action buttons & image click -> Inline Canvas Editor
  container.querySelectorAll<HTMLButtonElement>('[data-doc-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const action = btn.dataset.docAction;
      const idx = Number(btn.dataset.idx);
      const step = project.steps[idx];
      if (!step) return;
      if (action === 'edit') {
        const card = container.querySelector<HTMLElement>(`[data-doc-step="${step.id}"]`);
        const slot = card?.querySelector<HTMLElement>(`[data-doc-open-canvas="${step.id}"]`);
        if (card && slot) callbacks.onEditInCanvas(step.id, card, slot);
      } else if (action === 'up') callbacks.onMoveStep(idx, -1);
      else if (action === 'down') callbacks.onMoveStep(idx, 1);
      else if (action === 'delete') callbacks.onDeleteStep(idx);
    });
  });

  container.querySelectorAll<HTMLElement>('[data-doc-open-canvas]').forEach((box) => {
    box.addEventListener('click', () => {
      if (box.querySelector('.doc-inline-viewport')) return;
      const stepId = box.dataset.docOpenCanvas;
      const card = box.closest<HTMLElement>('[data-doc-step]');
      if (stepId && card) callbacks.onEditInCanvas(stepId, card, box);
    });
  });

  // Upgrade screenshots that have annotations or crops asynchronously
  for (let i = 0; i < project.steps.length; i++) {
    if (currentGen !== renderGeneration) return;
    const step = project.steps[i];
    if ((step.kind ?? 'step') !== 'step' || !step.imageDataUrl) continue;
    if (step.annotations.length === 0 && !step.crop) continue;

    const displayNum = getStepDisplayNumber(project.steps, i);
    try {
      const rendered = await exportStepAsJpeg(step, displayNum, 1200, 0.85);
      if (currentGen !== renderGeneration) return;
      const imgEl = container.querySelector<HTMLImageElement>(
        `[data-doc-step-img="${step.id}"]`,
      );
      if (imgEl) imgEl.src = rendered.dataUrl;
    } catch {
      // Keep base imageDataUrl on error
    }
  }
}
