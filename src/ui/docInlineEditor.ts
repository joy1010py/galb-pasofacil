import { exportStepAsJpeg } from '../editor/canvasRenderer';
import {
  remapAnnotationsToSubCrop,
  unmapAnnotationsFromCrop,
} from '../editor/cropRemap';
import { StepCanvasController } from '../editor/stepEditor';
import { buildStepInstruction } from '../ocr/instructionBuilder';
import type {
  CropRect,
  EditorTool,
  Step,
  TextAnnotation,
} from '../types';
import { escapeHtml, formatInstructionChipsHtml } from '../utils/documentMeta';
import { icons } from './icons';
import { PRESET_COLORS } from './shellTemplate';
import { showToast } from './toast';

export interface DocInlineEditorCallbacks {
  onBeforeMutate: (step: Step) => void;
  onUndo: (step: Step) => boolean;
  onRedo: (step: Step) => boolean;
  onChanged: (step: Step) => void;
  onTextRequested: (step: Step, x: number, y: number, color: string) => void;
  onEditTextRequested: (step: Step, annotation: TextAnnotation) => void;
  onOcrCompleted: (step: Step, title: string, description: string) => void;
}

export class DocInlineEditorController {
  private callbacks: DocInlineEditorCallbacks;
  private editingStep: Step | null = null;
  private editingStepNumber = 1;
  private controller: StepCanvasController | null = null;
  private tool: EditorTool = 'select';
  private color = '#f43f5e';
  private zoom = 1;

  private cardEl: HTMLElement | null = null;
  private slotEl: HTMLElement | null = null;
  private viewportEl: HTMLElement | null = null;
  private canvasEl: HTMLCanvasElement | null = null;
  private toolbarEl: HTMLElement | null = null;

  constructor(callbacks: DocInlineEditorCallbacks) {
    this.callbacks = callbacks;
  }

  isEditing(): boolean {
    return this.editingStep !== null;
  }

  getEditingStepId(): string | null {
    return this.editingStep?.id ?? null;
  }

  async openStep(
    step: Step,
    stepNumber: number,
    cardEl: HTMLElement,
    slotEl: HTMLElement,
  ): Promise<void> {
    if (this.editingStep?.id === step.id) return;
    if (this.editingStep) {
      await this.close();
    }

    this.editingStep = step;
    this.editingStepNumber = stepNumber;
    this.cardEl = cardEl;
    this.slotEl = slotEl;
    this.zoom = 1;

    cardEl.classList.add('ring-2', 'ring-indigo-500/40', 'border-indigo-500');
    document.getElementById('document-view')?.classList.add('pb-44');

    slotEl.classList.remove('cursor-pointer');
    slotEl.innerHTML = `
      <div class="doc-inline-viewport relative w-full max-h-[68vh] bg-slate-100 dark:bg-slate-950 overflow-auto p-1.5 sm:p-2 flex">
        <canvas class="m-auto block rounded-lg shadow-sm shrink-0"></canvas>
      </div>
    `;

    this.viewportEl = slotEl.querySelector<HTMLElement>('.doc-inline-viewport');
    this.canvasEl = slotEl.querySelector<HTMLCanvasElement>('canvas');
    if (!this.canvasEl) return;

    this.ensureToolbar();
    this.toolbarEl?.classList.remove('hidden');
    this.toolbarEl?.classList.add('flex');

    this.controller = new StepCanvasController(this.canvasEl, {
      onBeforeMutate: () => {
        if (this.editingStep) this.callbacks.onBeforeMutate(this.editingStep);
      },
      onAnnotationsChanged: () => {
        if (this.editingStep) this.callbacks.onChanged(this.editingStep);
      },
      onSelectionChanged: (annotation) => {
        this.toolbarEl
          ?.querySelector('#doc-tb-delete')
          ?.classList.toggle('hidden', !annotation);
        if (annotation && 'color' in annotation && annotation.color) {
          this.color = annotation.color;
          this.updateColorUI();
        }
      },
      onEditTextRequested: (annotation) => {
        if (this.editingStep) {
          this.callbacks.onEditTextRequested(this.editingStep, annotation);
        }
      },
      onPinPlaced: async (x, y, pinId) => {
        const active = this.editingStep;
        if (!active) return;

        const ocrStatus = this.toolbarEl?.querySelector('#doc-tb-ocr');
        ocrStatus?.classList.remove('hidden');

        let text = '';
        try {
          const { recognizeTextNearPoint } = await import('../ocr/tesseractService');
          text = await recognizeTextNearPoint(
            active.imageDataUrl,
            x,
            y,
            active.crop,
            this.zoom,
          );
        } finally {
          ocrStatus?.classList.add('hidden');
        }

        const pin = active.annotations.find(
          (a) => a.id === pinId && (a.type === 'pin' || a.type === 'hand'),
        );
        if (pin && (pin.type === 'pin' || pin.type === 'hand') && text) {
          pin.ocrText = text;
        }

        const generated = buildStepInstruction(
          'Haz clic en',
          text || undefined,
          this.editingStepNumber,
        );
        if (text || active.title.startsWith('Paso ')) {
          active.title = generated.title;
          active.description = generated.description;
          this.syncCardTextDisplay(active);
          this.callbacks.onOcrCompleted(active, active.title, active.description);
        }
        showToast(
          text ? `OCR: «${text}»` : 'Pin colocado (sin texto detectado)',
          text ? 'success' : 'info',
        );
        this.callbacks.onChanged(active);
      },
      onPendingCropChanged: (crop: CropRect | null) => {
        this.toolbarEl
          ?.querySelector('#doc-tb-apply-crop')
          ?.classList.toggle('hidden', !crop);
      },
      onTextRequested: (x, y) => {
        if (this.editingStep) {
          this.callbacks.onTextRequested(this.editingStep, x, y, this.color);
        }
      },
      onZoomSelection: (rect: CropRect) => {
        const neededZoom = Math.min(
          4,
          Math.max(1.25, Math.min(1 / rect.w, 1 / rect.h) * 0.85),
        );
        this.setZoom(neededZoom, {
          x: rect.x + rect.w / 2,
          y: rect.y + rect.h / 2,
        });
        this.tool = 'pin';
        this.controller?.setTool('pin');
        this.updateToolUI();
        showToast(
          `Zoom ${Math.round(this.zoom * 100)}% aplicado. Toca para colocar Pin + OCR.`,
        );
      },
    });

    this.controller.setTool(this.tool);
    this.controller.setColor(this.color);
    await this.controller.setStep(step, stepNumber);
    this.setZoom(1);
    this.updateToolbarState();
  }

  async close(): Promise<void> {
    const step = this.editingStep;
    const stepNum = this.editingStepNumber;
    const card = this.cardEl;
    const slot = this.slotEl;

    this.editingStep = null;
    this.controller = null;
    this.cardEl = null;
    this.slotEl = null;
    this.viewportEl = null;
    this.canvasEl = null;

    card?.classList.remove('ring-2', 'ring-indigo-500/40', 'border-indigo-500');
    document.getElementById('document-view')?.classList.remove('pb-44');
    this.toolbarEl?.classList.add('hidden');
    this.toolbarEl?.classList.remove('flex');

    if (step && slot) {
      let imgSrc = step.imageDataUrl;
      if (step.imageDataUrl && (step.annotations.length > 0 || step.crop)) {
        try {
          const rendered = await exportStepAsJpeg(step, stepNum, 1200, 0.85);
          imgSrc = rendered.dataUrl;
        } catch {
          // Keep original imageDataUrl on error
        }
      }
      slot.classList.add('cursor-pointer');
      slot.innerHTML = `
        <img data-doc-step-img="${step.id}" src="${imgSrc}" alt="Paso ${stepNum}" class="w-full h-auto block" loading="lazy" />
        <span class="opacity-0 group-hover/img:opacity-100 transition-opacity absolute bottom-2.5 right-2.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900/80 text-white text-xs font-medium shadow">
          ${icons.pencil} Editar anotaciones
        </span>
      `;
    }
  }

  async renderIfActive(): Promise<void> {
    if (!this.editingStep || !this.controller) return;
    await this.controller.render();
  }

  async performUndo(): Promise<void> {
    if (!this.editingStep || !this.controller) return;
    if (!this.callbacks.onUndo(this.editingStep)) return;
    this.callbacks.onChanged(this.editingStep);
    await this.controller.setStep(this.editingStep, this.editingStepNumber);
    this.setZoom(this.zoom);
    this.updateToolbarState();
  }

  async performRedo(): Promise<void> {
    if (!this.editingStep || !this.controller) return;
    if (!this.callbacks.onRedo(this.editingStep)) return;
    this.callbacks.onChanged(this.editingStep);
    await this.controller.setStep(this.editingStep, this.editingStepNumber);
    this.setZoom(this.zoom);
    this.updateToolbarState();
  }

  deleteSelected(): boolean {
    return this.controller?.deleteSelectedAnnotation() ?? false;
  }

  private syncCardTextDisplay(step: Step): void {
    if (!this.cardEl) return;
    const titleDisp = this.cardEl.querySelector<HTMLElement>(
      `[data-doc-title-display="${step.id}"]`,
    );
    const titleEdit = this.cardEl.querySelector<HTMLInputElement>(
      `[data-doc-title-edit="${step.id}"]`,
    );
    const descDisp = this.cardEl.querySelector<HTMLElement>(
      `[data-doc-desc-display="${step.id}"]`,
    );
    const descEdit = this.cardEl.querySelector<HTMLTextAreaElement>(
      `[data-doc-desc-edit="${step.id}"]`,
    );

    if (titleDisp) titleDisp.innerHTML = formatInstructionChipsHtml(step.title);
    if (titleEdit) titleEdit.value = step.title;
    if (descDisp) {
      if (step.description.trim()) {
        descDisp.className =
          'text-sm text-slate-600 dark:text-slate-400 leading-relaxed cursor-text rounded-lg px-1.5 py-0.5 -mx-1.5 hover:bg-slate-50 dark:hover:bg-slate-800/60';
        descDisp.innerHTML = formatInstructionChipsHtml(step.description);
      } else {
        descDisp.className =
          'text-xs italic text-slate-400 cursor-text rounded-lg px-1.5 py-0.5 -mx-1.5 hover:bg-slate-50 dark:hover:bg-slate-800/60';
        descDisp.textContent = '+ Agregar detalle o URL...';
      }
    }
    if (descEdit) descEdit.value = step.description;
  }

  private setZoom(zoom: number, focusCenter?: { x: number; y: number }): void {
    this.zoom = Math.max(1, Math.min(4, Number(zoom.toFixed(2))));
    const resetBtn = this.toolbarEl?.querySelector('#doc-tb-zoom-reset');
    if (resetBtn) resetBtn.textContent = `${Math.round(this.zoom * 100)}%`;

    if (!this.canvasEl || !this.viewportEl) return;
    if (this.zoom <= 1 || this.canvasEl.width === 0 || this.canvasEl.height === 0) {
      this.canvasEl.style.maxWidth = '100%';
      this.canvasEl.style.maxHeight = '65vh';
      this.canvasEl.style.width = 'auto';
      this.canvasEl.style.height = 'auto';
      return;
    }

    const pad = 16;
    const availW = Math.max(240, this.viewportEl.clientWidth - pad);
    const availH = Math.max(200, this.viewportEl.clientHeight - pad);
    const ratio = this.canvasEl.width / this.canvasEl.height;

    let fitW = availW;
    let fitH = fitW / ratio;
    if (fitH > availH) {
      fitH = availH;
      fitW = fitH * ratio;
    }

    const targetW = Math.round(fitW * this.zoom);
    const targetH = Math.round(fitH * this.zoom);

    this.canvasEl.style.maxWidth = 'none';
    this.canvasEl.style.maxHeight = 'none';
    this.canvasEl.style.width = `${targetW}px`;
    this.canvasEl.style.height = `${targetH}px`;

    if (focusCenter && this.viewportEl) {
      const vp = this.viewportEl;
      requestAnimationFrame(() => {
        vp.scrollLeft = Math.max(0, focusCenter.x * targetW - vp.clientWidth / 2);
        vp.scrollTop = Math.max(0, focusCenter.y * targetH - vp.clientHeight / 2);
      });
    }
  }

  private updateToolbarState(): void {
    this.updateToolUI();
    this.updateColorUI();
    const step = this.editingStep;
    this.toolbarEl
      ?.querySelector('#doc-tb-reset-crop')
      ?.classList.toggle('hidden', !step?.crop);
    this.toolbarEl?.querySelector('#doc-tb-apply-crop')?.classList.add('hidden');
    this.toolbarEl?.querySelector('#doc-tb-delete')?.classList.add('hidden');
    const stepLabel = this.toolbarEl?.querySelector('#doc-tb-step-label');
    if (stepLabel) {
      stepLabel.textContent = `Paso ${this.editingStepNumber}`;
    }
  }

  private updateToolUI(): void {
    this.toolbarEl
      ?.querySelectorAll<HTMLButtonElement>('[data-doc-tool]')
      .forEach((btn) => {
        const isActive = btn.dataset.docTool === this.tool;
        btn.className = `inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition shrink-0 whitespace-nowrap ${
          isActive
            ? 'bg-indigo-600 text-white shadow-xs'
            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700/70'
        }`;
      });
  }

  private updateColorUI(): void {
    this.toolbarEl
      ?.querySelectorAll<HTMLButtonElement>('[data-doc-color]')
      .forEach((btn) => {
        const isSelected =
          btn.dataset.docColor?.toLowerCase() === this.color.toLowerCase();
        btn.classList.toggle('ring-2', isSelected);
        btn.classList.toggle('ring-indigo-500', isSelected);
        btn.classList.toggle('ring-offset-1', isSelected);
      });
    const picker = this.toolbarEl?.querySelector<HTMLInputElement>(
      '#doc-tb-color-picker',
    );
    if (picker) picker.value = this.color;
  }

  private ensureToolbar(): void {
    if (this.toolbarEl && document.body.contains(this.toolbarEl)) return;
    const existing = document.getElementById('doc-floating-toolbar');
    if (existing) {
      this.toolbarEl = existing;
      return;
    }

    const bar = document.createElement('div');
    bar.id = 'doc-floating-toolbar';
    bar.className =
      'hidden fixed bottom-3 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-1rem)] max-w-4xl bg-white/95 dark:bg-slate-900/95 backdrop-blur border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-2 sm:p-2.5 flex-col gap-1.5';

    bar.innerHTML = `
      <div class="flex flex-nowrap sm:flex-wrap items-center gap-1 overflow-x-auto no-scrollbar bg-slate-100 dark:bg-slate-800/70 p-1 rounded-xl">
        <button type="button" data-doc-tool="select" title="Seleccionar o mover">${icons.select} Mover</button>
        <button type="button" data-doc-tool="pin" title="Pin numerado + OCR">${icons.pin} Pin + OCR</button>
        <button type="button" data-doc-tool="hand" title="Manito indicadora">${icons.hand} Manito</button>
        <button type="button" data-doc-tool="arrow" title="Flecha">${icons.arrow} Flecha</button>
        <button type="button" data-doc-tool="rect" title="Recuadro">${icons.rect} Recuadro</button>
        <button type="button" data-doc-tool="text" title="Texto">${icons.text} Texto</button>
        <button type="button" data-doc-tool="blur" title="Censurar">${icons.blur} Censurar</button>
        <button type="button" data-doc-tool="crop" title="Recortar">${icons.crop} Recortar</button>
        <button type="button" data-doc-tool="zoom" title="Lupa">${icons.zoom} Lupa</button>
      </div>

      <div class="flex flex-nowrap sm:flex-wrap items-center justify-between gap-2 overflow-x-auto no-scrollbar">
        <div class="flex items-center gap-1.5 shrink-0">
          <span id="doc-tb-step-label" class="text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">Paso 1</span>
          <div class="inline-flex items-center gap-1 bg-slate-100 dark:bg-slate-800/70 px-2 py-1 rounded-xl">
            ${PRESET_COLORS.map(
              (c) =>
                `<button type="button" data-doc-color="${c.hex}" title="${escapeHtml(c.label)}" class="w-4 h-4 rounded-full border border-slate-300 dark:border-slate-600 cursor-pointer transition-transform hover:scale-110" style="background:${c.hex}"></button>`,
            ).join('')}
            <input id="doc-tb-color-picker" type="color" value="${this.color}" title="Color personalizado" class="w-5 h-5 rounded cursor-pointer border-0 bg-transparent p-0 ml-0.5" />
          </div>
          <div class="inline-flex items-center rounded-xl bg-slate-100 dark:bg-slate-800/70 p-0.5">
            <button id="doc-tb-zoom-out" type="button" class="px-2 py-0.5 text-xs font-bold rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer">−</button>
            <button id="doc-tb-zoom-reset" type="button" class="px-2 py-0.5 text-xs font-medium min-w-[42px] text-center hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg cursor-pointer">100%</button>
            <button id="doc-tb-zoom-in" type="button" class="px-2 py-0.5 text-xs font-bold rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer">+</button>
          </div>
          <span id="doc-tb-ocr" class="hidden text-[11px] font-medium text-indigo-500 animate-pulse whitespace-nowrap">OCR...</span>
        </div>

        <div class="flex items-center gap-1 shrink-0">
          <button id="doc-tb-delete" type="button" class="hidden inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-rose-500 text-white hover:bg-rose-600 cursor-pointer whitespace-nowrap">
            ${icons.trash} Borrar
          </button>
          <button id="doc-tb-apply-crop" type="button" class="hidden px-2.5 py-1 rounded-lg text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-500 cursor-pointer whitespace-nowrap">Aplicar recorte</button>
          <button id="doc-tb-reset-crop" type="button" class="hidden px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer whitespace-nowrap">Restablecer</button>
          <button id="doc-tb-undo" type="button" title="Deshacer" class="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer">${icons.undo}</button>
          <button id="doc-tb-redo" type="button" title="Rehacer" class="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer">${icons.redo}</button>
          <button id="doc-tb-clear" type="button" class="px-2 py-1 rounded-lg text-xs font-medium text-rose-500 hover:bg-rose-500/10 cursor-pointer whitespace-nowrap">Limpiar</button>
          <button id="doc-tb-done" type="button" class="px-3 py-1 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs cursor-pointer whitespace-nowrap">Listo ✓</button>
        </div>
      </div>
    `;

    document.body.appendChild(bar);
    this.toolbarEl = bar;

    bar.querySelectorAll<HTMLButtonElement>('[data-doc-tool]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.tool = btn.dataset.docTool as EditorTool;
        this.updateToolUI();
        this.controller?.setTool(this.tool);
      });
    });

    bar.querySelectorAll<HTMLButtonElement>('[data-doc-color]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.color = btn.dataset.docColor || '#f43f5e';
        this.updateColorUI();
        this.controller?.setColor(this.color);
      });
    });

    bar
      .querySelector<HTMLInputElement>('#doc-tb-color-picker')
      ?.addEventListener('input', (e) => {
        this.color = (e.target as HTMLInputElement).value;
        this.updateColorUI();
        this.controller?.setColor(this.color);
      });

    bar.querySelector('#doc-tb-zoom-out')?.addEventListener('click', () => {
      this.setZoom(this.zoom - 0.25);
    });
    bar.querySelector('#doc-tb-zoom-reset')?.addEventListener('click', () => {
      this.setZoom(1);
    });
    bar.querySelector('#doc-tb-zoom-in')?.addEventListener('click', () => {
      this.setZoom(this.zoom + 0.25);
    });

    bar.querySelector('#doc-tb-delete')?.addEventListener('click', () => {
      this.deleteSelected();
    });
    bar.querySelector('#doc-tb-undo')?.addEventListener('click', () => {
      void this.performUndo();
    });
    bar.querySelector('#doc-tb-redo')?.addEventListener('click', () => {
      void this.performRedo();
    });

    bar.querySelector('#doc-tb-apply-crop')?.addEventListener('click', async () => {
      const step = this.editingStep;
      const pending = this.controller?.getPendingCrop();
      if (!step || !pending) return;

      this.callbacks.onBeforeMutate(step);
      step.annotations = remapAnnotationsToSubCrop(step.annotations, pending);
      if (step.crop) {
        step.crop = {
          x: step.crop.x + pending.x * step.crop.w,
          y: step.crop.y + pending.y * step.crop.h,
          w: pending.w * step.crop.w,
          h: pending.h * step.crop.h,
        };
      } else {
        step.crop = pending;
      }
      this.controller?.clearPendingCrop();
      this.callbacks.onChanged(step);
      await this.controller?.setStep(step, this.editingStepNumber);
      this.setZoom(1);
      this.updateToolbarState();
    });

    bar.querySelector('#doc-tb-reset-crop')?.addEventListener('click', async () => {
      const step = this.editingStep;
      if (!step) return;
      this.callbacks.onBeforeMutate(step);
      if (step.crop) {
        step.annotations = unmapAnnotationsFromCrop(step.annotations, step.crop);
      }
      step.crop = undefined;
      this.callbacks.onChanged(step);
      await this.controller?.setStep(step, this.editingStepNumber);
      this.setZoom(1);
      this.updateToolbarState();
    });

    bar.querySelector('#doc-tb-clear')?.addEventListener('click', () => {
      const step = this.editingStep;
      if (!step || step.annotations.length === 0) return;
      this.callbacks.onBeforeMutate(step);
      step.annotations = [];
      this.controller?.clearSelection();
      this.callbacks.onChanged(step);
      void this.controller?.render();
    });

    bar.querySelector('#doc-tb-done')?.addEventListener('click', () => {
      void this.close();
    });
  }
}
