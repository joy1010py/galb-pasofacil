import './style.css';
import {
  createNewProject,
  deleteProjectById,
  duplicateProjectById,
  listProjects,
  loadBrandConfig,
  loadProject,
  saveBrandConfig,
  saveProject,
} from './storage/db';
import { ScreenRecorderSession } from './capture/screenRecorder';
import {
  drainNativeCaptures,
  isNativeAndroidApp,
  startNativeFloatingCapture,
} from './capture/nativeAndroidCapture';
import {
  captureVideoElementFrame,
  extractKeyFramesFromVideo,
} from './capture/videoProcessor';
import { StepCanvasController } from './editor/stepEditor';
import { buildStepInstruction } from './ocr/instructionBuilder';
import {
  exportProjectToHtml,
  exportProjectToMarkdown,
} from './exporter/webExporter';
import { copyProjectToClipboard } from './exporter/clipboardExporter';
import { fileToCompressedStepImage, uid } from './utils/image';
import {
  exportProjectAsJson,
  parseProjectBackupFile,
} from './storage/projectBackup';
import {
  VoiceDictationSession,
} from './voice/speechService';
import { icons } from './ui/icons';
import { showToast } from './ui/toast';
import { buildShellHtml, escapeAttr } from './ui/shellTemplate';
import { renderDocumentView } from './ui/documentView';
import { DocInlineEditorController } from './ui/docInlineEditor';
import {
  countActionSteps,
  getStepDisplayNumber,
  normalizeAccentColor,
} from './utils/documentMeta';
import { StepHistoryManager } from './editor/history';
import {
  remapAnnotationsToSubCrop,
  unmapAnnotationsFromCrop,
} from './editor/cropRemap';
import type {
  BrandConfig,
  CropRect,
  EditorTool,
  PdfLayoutMode,
  Project,
  SceneSensitivity,
  Step,
  TextAnnotation,
} from './types';

// --- State ---
let project: Project;
let brand: BrandConfig;
let activeStepId: string | null = null;
let activeTool: EditorTool = 'select';
let activeColor = '#f43f5e';
let canvasZoom = 1;
let includeCoverInPdf = true;
let includeTocInPdf = false;
let pdfLayoutMode: PdfLayoutMode = 'standard';
let liveSensitivity: SceneSensitivity = 'medium';
let stepSearchQuery = '';
let stepsViewMode: 'list' | 'grid' = 'list';
let workspaceMode: 'editor' | 'document' = 'editor';
let pendingInsertIndex: number | null = null;

const historyManager = new StepHistoryManager(40);
const docInlineEditor = new DocInlineEditorController({
  onBeforeMutate: (step) => pushUndoSnapshot(step),
  onUndo: (step) => historyManager.undo(step),
  onRedo: (step) => historyManager.redo(step),
  onChanged: () => {
    scheduleSave();
    renderStepsList();
  },
  onTextRequested: (step, x, y, color) => {
    activeStepId = step.id;
    openTextModal(x, y, color);
  },
  onEditTextRequested: (step, ann) => {
    activeStepId = step.id;
    openEditTextModal(ann);
  },
  onOcrCompleted: () => {
    scheduleSave();
    renderStepsList();
  },
});

const voiceDictation = new VoiceDictationSession({
  onFinalText: (text) => {
    const step = getActiveStep();
    if (!step) return;
    const current = step.description.trim();
    const formatted =
      current.length === 0
        ? text.charAt(0).toUpperCase() + text.slice(1)
        : text;
    step.description = current ? `${current} ${formatted}` : formatted;
    const dEl = document.getElementById('step-desc-input') as HTMLTextAreaElement | null;
    if (dEl) dEl.value = step.description;
    scheduleSave();
    renderStepsList();
  },
  onInterimText: (interim) => {
    const el = document.getElementById('dictation-interim');
    if (!el) return;
    if (interim) {
      el.textContent = `«${interim}»`;
      el.classList.remove('hidden');
    } else {
      el.textContent = '';
      el.classList.add('hidden');
    }
  },
  onStateChange: (listening) => {
    updateDictationUI(listening);
  },
  onError: (msg) => {
    showToast(msg, 'error');
  },
});

let saveTimer: number | null = null;
let canvasController: StepCanvasController | null = null;
let videoAbortController: AbortController | null = null;
let currentVideoUrl: string | null = null;
let currentVideoFile: File | null = null;

const screenRecorder = new ScreenRecorderSession({
  onFrameCaptured: (dataUrl, width, height, label) => {
    addStepFromImage(dataUrl, width, height, label);
  },
  onStateChange: (recording) => {
    updateRecordingUI(recording);
  },
  onError: (msg) => showToast(msg, 'error'),
  onSettingsChanged: (autoCapture, sensitivity) => {
    liveSensitivity = sensitivity;
    const chk = document.getElementById('chk-live-autocapture') as HTMLInputElement | null;
    const sel = document.getElementById('sel-live-sensitivity') as HTMLSelectElement | null;
    if (chk) chk.checked = autoCapture;
    if (sel) sel.value = sensitivity;
  },
});

// --- Persistence ---
function scheduleSave(): void {
  if (saveTimer !== null) clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    void saveProject(project);
  }, 350);
}

// --- Step Helpers ---
function getActiveStep(): Step | null {
  return project.steps.find((s) => s.id === activeStepId) ?? null;
}

function getActiveStepIndex(): number {
  return project.steps.findIndex((s) => s.id === activeStepId);
}

function addStepFromImage(
  dataUrl: string,
  width: number,
  height: number,
  sourceLabel: string,
): void {
  const num = countActionSteps(project.steps) + 1;
  const step: Step = {
    id: uid('step'),
    kind: 'step',
    title: `Paso ${num}`,
    description: 'Haz clic sobre la imagen para marcar la acción con un pin.',
    imageDataUrl: dataUrl,
    width,
    height,
    annotations: [],
    sourceLabel,
    createdAt: Date.now(),
  };
  project.steps.push(step);
  activeStepId = step.id;
  scheduleSave();
  renderStepsList();
  void syncActiveStepEditor();
  if (workspaceMode === 'document') void refreshDocumentView();
  screenRecorder.updatePipStepCount(project.steps.length);
  showToast(`Paso ${num} agregado (${sourceLabel})`, 'success');
}

function insertTipAt(index: number): void {
  const step: Step = {
    id: uid('step'),
    kind: 'tip',
    title: 'Consejo importante',
    description: 'Agrega una nota, advertencia o enlace útil para este punto.',
    imageDataUrl: '',
    width: 0,
    height: 0,
    annotations: [],
    sourceLabel: 'Consejo',
    createdAt: Date.now(),
  };
  const safeIdx = Math.max(0, Math.min(project.steps.length, index));
  project.steps.splice(safeIdx, 0, step);
  activeStepId = step.id;
  scheduleSave();
  renderStepsList();
  void syncActiveStepEditor();
  if (workspaceMode === 'document') void refreshDocumentView();
  showToast('Consejo insertado', 'success');
}

function insertSectionAt(index: number): void {
  const step: Step = {
    id: uid('step'),
    kind: 'section',
    title: 'Nueva sección',
    description: '',
    imageDataUrl: '',
    width: 0,
    height: 0,
    annotations: [],
    sourceLabel: 'Sección',
    createdAt: Date.now(),
  };
  const safeIdx = Math.max(0, Math.min(project.steps.length, index));
  project.steps.splice(safeIdx, 0, step);
  activeStepId = step.id;
  scheduleSave();
  renderStepsList();
  void syncActiveStepEditor();
  if (workspaceMode === 'document') void refreshDocumentView();
  showToast('Sección insertada', 'success');
}

async function insertImageStepAt(index: number, file: File): Promise<void> {
  const compressed = await fileToCompressedStepImage(file);
  const safeIdx = Math.max(0, Math.min(project.steps.length, index));
  const step: Step = {
    id: uid('step'),
    kind: 'step',
    title: `Paso ${countActionSteps(project.steps) + 1}`,
    description: 'Haz clic sobre la imagen para marcar la acción con un pin.',
    imageDataUrl: compressed.dataUrl,
    width: compressed.width,
    height: compressed.height,
    annotations: [],
    sourceLabel: file.name || 'Imagen',
    createdAt: Date.now(),
  };
  project.steps.splice(safeIdx, 0, step);
  activeStepId = step.id;
  scheduleSave();
  renderStepsList();
  void syncActiveStepEditor();
  if (workspaceMode === 'document') void refreshDocumentView();
  screenRecorder.updatePipStepCount(project.steps.length);
  showToast('Paso insertado', 'success');
}

function selectStep(stepId: string): void {
  if (voiceDictation.isListening) voiceDictation.stop();
  activeStepId = stepId;
  renderStepsList();
  void syncActiveStepEditor();
}

function moveStep(index: number, delta: -1 | 1): void {
  const target = index + delta;
  if (target < 0 || target >= project.steps.length) return;
  const [item] = project.steps.splice(index, 1);
  project.steps.splice(target, 0, item);
  scheduleSave();
  renderStepsList();
  void syncActiveStepEditor();
  if (workspaceMode === 'document') void refreshDocumentView();
}

function duplicateStep(index: number): void {
  const orig = project.steps[index];
  if (!orig) return;
  const cloned: Step = {
    ...orig,
    id: uid('step'),
    title: `${orig.title} (copia)`,
    crop: orig.crop ? { ...orig.crop } : undefined,
    annotations: orig.annotations.map((a) => ({ ...a, id: uid(a.type) })),
    createdAt: Date.now(),
  };
  project.steps.splice(index + 1, 0, cloned);
  activeStepId = cloned.id;
  scheduleSave();
  renderStepsList();
  void syncActiveStepEditor();
  if (workspaceMode === 'document') void refreshDocumentView();
  screenRecorder.updatePipStepCount(project.steps.length);
  showToast('Captura duplicada', 'success');
}

async function switchActiveProject(next: Project): Promise<void> {
  if (voiceDictation.isListening) voiceDictation.stop();
  project = next;
  stepSearchQuery = '';
  const searchEl = document.getElementById('steps-search-input') as HTMLInputElement | null;
  if (searchEl) searchEl.value = '';
  document.getElementById('btn-clear-search')?.classList.add('hidden');
  historyManager.clear();
  activeStepId = project.steps[0]?.id ?? null;
  const titleInput = document.getElementById('project-title-input') as HTMLInputElement | null;
  if (titleInput) titleInput.value = project.title;
  renderStepsList();
  await syncActiveStepEditor();
  if (workspaceMode === 'document') await refreshDocumentView();
  screenRecorder.updatePipStepCount(project.steps.length);
}

function deleteStep(index: number): void {
  if (voiceDictation.isListening) voiceDictation.stop();
  const removed = project.steps.splice(index, 1)[0];
  if (removed) {
    historyManager.deleteStep(removed.id);
    if (removed.id === activeStepId) {
      activeStepId =
        project.steps[Math.min(index, project.steps.length - 1)]?.id ?? null;
    }
  }
  scheduleSave();
  renderStepsList();
  void syncActiveStepEditor();
  if (workspaceMode === 'document') void refreshDocumentView();
  screenRecorder.updatePipStepCount(project.steps.length);
}

// --- DOM Shell ---
function applyTheme(theme: 'dark' | 'light'): void {
  const html = document.documentElement;
  if (theme === 'dark') {
    html.classList.add('dark');
  } else {
    html.classList.remove('dark');
  }
}

function renderShell(): void {
  const app = document.getElementById('app');
  if (!app) return;
  app.innerHTML = buildShellHtml();
}

async function refreshDocumentView(): Promise<void> {
  const docContainer = document.getElementById('document-view');
  if (!docContainer) return;
  if (docInlineEditor.isEditing()) {
    await docInlineEditor.close();
  }
  await renderDocumentView(docContainer, project, brand, {
    onProjectMetaChanged: (patch) => {
      if (patch.title !== undefined) {
        project.title = patch.title;
        const headerTitle = document.getElementById('project-title-input') as HTMLInputElement | null;
        if (headerTitle) headerTitle.value = patch.title;
      }
      if (patch.subtitle !== undefined) project.subtitle = patch.subtitle;
      if ('appName' in patch) project.appName = patch.appName;
      scheduleSave();
    },
    onStepTextChanged: (stepId, patch) => {
      const target = project.steps.find((s) => s.id === stepId);
      if (!target) return;
      if (patch.title !== undefined) target.title = patch.title;
      if (patch.description !== undefined) target.description = patch.description;
      scheduleSave();
      renderStepsList();
    },
    onInsertAt: (index, action) => {
      if (action === 'tip') {
        insertTipAt(index);
      } else if (action === 'section') {
        insertSectionAt(index);
      } else {
        pendingInsertIndex = index;
        document.getElementById('doc-insert-image-input')?.click();
      }
    },
    onEditInCanvas: (stepId, cardEl, slotEl) => {
      const idx = project.steps.findIndex((s) => s.id === stepId);
      const step = idx >= 0 ? project.steps[idx] : null;
      if (!step) return;
      activeStepId = stepId;
      const displayNum = getStepDisplayNumber(project.steps, idx) || idx + 1;
      void docInlineEditor.openStep(step, displayNum, cardEl, slotEl);
    },
    onMoveStep: (index, delta) => moveStep(index, delta),
    onDeleteStep: (index) => deleteStep(index),
    onQuickRecord: () => {
      void triggerScreenCapture();
    },
    onQuickImport: () => {
      document.getElementById('file-import-input')?.click();
    },
    onCopyGuide: () => {
      void copyProjectToClipboard(project, brand)
        .then(() => {
          showToast('Guía copiada al portapapeles', 'success');
        })
        .catch((err) => {
          showToast(
            err instanceof Error ? err.message : 'No se pudo copiar la guía',
            'error',
          );
        });
    },
    onPrintGuide: () => {
      window.print();
    },
    onOpenBrandSettings: () => {
      document.getElementById('btn-brand-modal')?.click();
    },
  });
}

function setWorkspaceMode(mode: 'editor' | 'document'): void {
  workspaceMode = mode;
  const editorMain = document.getElementById('editor-main');
  const docView = document.getElementById('document-view');
  const btnEditor = document.getElementById('btn-mode-editor');
  const btnDoc = document.getElementById('btn-mode-document');

  const activeCls = [
    'bg-white',
    'dark:bg-slate-900',
    'text-indigo-600',
    'dark:text-indigo-400',
    'shadow-2xs',
    'font-semibold',
  ];
  const inactiveCls = [
    'text-slate-600',
    'dark:text-slate-300',
    'font-medium',
  ];

  if (mode === 'document') {
    editorMain?.classList.add('hidden');
    docView?.classList.remove('hidden');
    btnEditor?.classList.remove(...activeCls);
    btnEditor?.classList.add(...inactiveCls);
    btnDoc?.classList.remove(...inactiveCls);
    btnDoc?.classList.add(...activeCls);
    void refreshDocumentView();
  } else {
    void docInlineEditor.close();
    docView?.classList.add('hidden');
    editorMain?.classList.remove('hidden');
    btnDoc?.classList.remove(...activeCls);
    btnDoc?.classList.add(...inactiveCls);
    btnEditor?.classList.remove(...inactiveCls);
    btnEditor?.classList.add(...activeCls);
    renderStepsList();
    void syncActiveStepEditor();
  }
}

// --- Render Dynamic Parts ---
function renderStepsList(): void {
  const list = document.getElementById('steps-list');
  const countLabel = document.getElementById('steps-count-label');
  if (!list || !countLabel) return;

  const query = stepSearchQuery.trim().toLowerCase();
  const entries = project.steps
    .map((step, idx) => ({ step, idx }))
    .filter(({ step }) => {
      if (!query) return true;
      return (
        step.title.toLowerCase().includes(query) ||
        step.description.toLowerCase().includes(query) ||
        (step.sourceLabel?.toLowerCase().includes(query) ?? false)
      );
    });

  const total = project.steps.length;
  const actionCount = countActionSteps(project.steps);
  const countText =
    actionCount === total
      ? `${actionCount} ${actionCount === 1 ? 'paso' : 'pasos'}`
      : `${actionCount} ${actionCount === 1 ? 'paso' : 'pasos'} (${total} bloques)`;
  countLabel.textContent = query
    ? `${entries.length} de ${total} bloques`
    : countText;

  list.className =
    stepsViewMode === 'grid' && entries.length > 0
      ? 'flex-1 overflow-y-auto p-2.5 grid grid-cols-2 gap-2 content-start'
      : 'flex-1 overflow-y-auto p-2.5 space-y-2';

  if (total === 0) {
    list.innerHTML = `<div class="text-center text-xs text-slate-400 py-10 px-4">Aún no hay pasos capturados.<br/>Graba tu pantalla, importa un video o pega una imagen con Ctrl+V.</div>`;
    return;
  }

  if (entries.length === 0) {
    list.innerHTML = `<div class="text-center text-xs text-slate-400 py-10 px-4">No hay pasos que coincidan con «${escapeAttr(stepSearchQuery.trim())}».</div>`;
    return;
  }

  list.innerHTML = entries
    .map(({ step, idx }) => {
      const isActive = step.id === activeStepId;
      const kind = step.kind ?? 'step';
      const displayNum = getStepDisplayNumber(project.steps, idx);
      const badgeText = kind === 'tip' ? '💡' : kind === 'section' ? '§' : String(displayNum);

      if (stepsViewMode === 'grid') {
        const previewHtml = step.imageDataUrl
          ? `<img src="${step.imageDataUrl}" alt="Paso ${displayNum}" class="w-full h-full object-cover" />`
          : `<div class="w-full h-full flex items-center justify-center ${
              kind === 'tip'
                ? 'bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-300'
                : 'bg-slate-100 dark:bg-slate-900 text-slate-500'
            }">${kind === 'tip' ? icons.lightbulb : icons.heading}</div>`;
        return `
        <div data-step-id="${step.id}" data-orig-idx="${idx}" draggable="true"
          class="step-card group relative flex flex-col rounded-xl border overflow-hidden transition cursor-pointer ${
            isActive
              ? 'border-indigo-500 ring-2 ring-indigo-500/30 bg-indigo-500/10'
              : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-slate-50/50 dark:bg-slate-950/40'
          }">
          <div class="relative aspect-video bg-slate-200 dark:bg-slate-950 overflow-hidden">
            ${previewHtml}
            <span class="absolute top-1.5 left-1.5 w-5 h-5 rounded-full ${isActive ? 'bg-rose-500 text-white' : 'bg-slate-900/80 text-white'} text-[10px] font-bold flex items-center justify-center shadow">${badgeText}</span>
            <div class="absolute top-1 right-1 flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition bg-slate-900/75 rounded-md p-0.5">
              <button data-action="duplicate" data-idx="${idx}" title="Duplicar" class="p-0.5 rounded text-slate-200 hover:text-indigo-300 cursor-pointer">${icons.copy}</button>
              <button data-action="delete" data-idx="${idx}" title="Eliminar" class="p-0.5 rounded text-slate-200 hover:text-rose-400 cursor-pointer">${icons.trash}</button>
            </div>
          </div>
          <div class="px-2 py-1.5">
            <div class="text-[11px] font-semibold truncate">${escapeAttr(step.title)}</div>
          </div>
        </div>`;
      }

      const thumbHtml = step.imageDataUrl
        ? `<img src="${step.imageDataUrl}" alt="Paso ${displayNum}" class="w-14 h-10 object-cover rounded-lg border border-slate-200 dark:border-slate-800 shrink-0" />`
        : `<div class="w-14 h-10 rounded-lg border flex items-center justify-center shrink-0 ${
            kind === 'tip'
              ? 'border-amber-300/70 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-300'
              : 'border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 text-slate-500'
          }">${kind === 'tip' ? icons.lightbulb : icons.heading}</div>`;

      return `
      <div data-step-id="${step.id}" data-orig-idx="${idx}" draggable="true"
        class="step-card group flex items-center gap-2.5 p-2 rounded-xl border transition cursor-pointer ${
          isActive
            ? 'border-indigo-500 bg-indigo-500/10'
            : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-slate-50/50 dark:bg-slate-950/40'
        }">
        <span class="w-6 h-6 rounded-full ${isActive ? 'bg-rose-500 text-white' : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'} text-xs font-bold flex items-center justify-center shrink-0">${badgeText}</span>
        ${thumbHtml}
        <div class="flex-1 min-w-0">
          <div class="text-xs font-semibold truncate">${escapeAttr(step.title)}</div>
          <div class="text-[11px] text-slate-500 dark:text-slate-400 truncate">${escapeAttr(step.description || (kind === 'section' ? 'Título de sección' : ''))}</div>
        </div>
        <div class="flex items-center gap-0.5 shrink-0">
          <div class="flex flex-col gap-0.5 opacity-80 group-hover:opacity-100">
            <button data-action="up" data-idx="${idx}" title="Subir" class="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer">${icons.up}</button>
            <button data-action="down" data-idx="${idx}" title="Bajar" class="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer">${icons.down}</button>
          </div>
          <button data-action="duplicate" data-idx="${idx}" title="Duplicar" class="p-1 rounded text-slate-400 hover:text-indigo-500 hover:bg-indigo-500/10 cursor-pointer">${icons.copy}</button>
          <button data-action="delete" data-idx="${idx}" title="Eliminar" class="p-1 rounded text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer">${icons.trash}</button>
        </div>
      </div>`;
    })
    .join('');

  // Bind step card events & Drag-and-Drop
  let dragFromIdx: number | null = null;
  list.querySelectorAll<HTMLElement>('.step-card').forEach((card) => {
    const origIdx = Number(card.dataset.origIdx);
    card.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest('button');
      if (btn) {
        e.stopPropagation();
        const action = btn.dataset.action;
        const i = Number(btn.dataset.idx);
        if (action === 'up') moveStep(i, -1);
        else if (action === 'down') moveStep(i, 1);
        else if (action === 'duplicate') duplicateStep(i);
        else if (action === 'delete') deleteStep(i);
        return;
      }
      if (card.dataset.stepId) selectStep(card.dataset.stepId);
    });

    card.addEventListener('dragstart', () => {
      dragFromIdx = origIdx;
      card.classList.add('opacity-50');
    });
    card.addEventListener('dragend', () => {
      card.classList.remove('opacity-50');
    });
    card.addEventListener('dragover', (e) => e.preventDefault());
    card.addEventListener('drop', (e) => {
      e.preventDefault();
      if (dragFromIdx === null || dragFromIdx === origIdx) return;
      const [moved] = project.steps.splice(dragFromIdx, 1);
      project.steps.splice(origIdx, 0, moved);
      dragFromIdx = null;
      scheduleSave();
      renderStepsList();
      void syncActiveStepEditor();
    });
  });
}

function pushUndoSnapshot(step: Step): void {
  historyManager.push(step);
}

async function performUndo(): Promise<void> {
  const step = getActiveStep();
  if (!step || !historyManager.undo(step)) return;
  scheduleSave();
  await syncActiveStepEditor();
}

async function performRedo(): Promise<void> {
  const step = getActiveStep();
  if (!step || !historyManager.redo(step)) return;
  scheduleSave();
  await syncActiveStepEditor();
}

async function syncActiveStepEditor(): Promise<void> {
  const empty = document.getElementById('empty-state');
  const workspace = document.getElementById('editor-workspace');
  const step = getActiveStep();
  const idx = getActiveStepIndex();

  if (!empty || !workspace) return;

  if (!step || idx < 0) {
    empty.classList.remove('hidden');
    workspace.classList.add('hidden');
    workspace.classList.remove('flex');
    if (canvasController) await canvasController.setStep(null, 1);
    return;
  }

  empty.classList.add('hidden');
  workspace.classList.remove('hidden');
  workspace.classList.add('flex');

  const badge = document.getElementById('editor-step-badge');
  const titleInput = document.getElementById('step-title-input') as HTMLInputElement | null;
  const descInput = document.getElementById('step-desc-input') as HTMLTextAreaElement | null;
  const sourceBadge = document.getElementById('step-source-badge');
  const resetCropBtn = document.getElementById('btn-reset-crop');
  const canvasCard = document.getElementById('canvas-card');

  const kind = step.kind ?? 'step';
  const isVisualStep = kind === 'step' && Boolean(step.imageDataUrl);
  const displayNum = getStepDisplayNumber(project.steps, idx);

  if (badge) {
    badge.textContent =
      kind === 'tip' ? '💡' : kind === 'section' ? '§' : String(displayNum);
  }
  if (titleInput) titleInput.value = step.title;
  if (descInput) descInput.value = step.description;
  if (sourceBadge) {
    sourceBadge.textContent =
      step.sourceLabel ||
      (kind === 'tip' ? 'Consejo' : kind === 'section' ? 'Sección' : 'Captura');
  }
  if (resetCropBtn) {
    resetCropBtn.classList.toggle('hidden', !isVisualStep || !step.crop);
  }
  if (canvasCard) {
    canvasCard.classList.toggle('hidden', !isVisualStep);
    canvasCard.classList.toggle('flex', isVisualStep);
  }

  if (canvasController) {
    if (isVisualStep) {
      await canvasController.setStep(step, displayNum);
      setCanvasZoom(1);
    } else {
      await canvasController.setStep(null, 1);
    }
  }
}

function updateColorUI(): void {
  document.querySelectorAll<HTMLButtonElement>('.color-swatch').forEach((btn) => {
    const isSelected = btn.dataset.color?.toLowerCase() === activeColor.toLowerCase();
    btn.classList.toggle('ring-2', isSelected);
    btn.classList.toggle('ring-indigo-500', isSelected);
    btn.classList.toggle('ring-offset-1', isSelected);
  });
  const picker = document.getElementById('color-picker') as HTMLInputElement | null;
  if (picker) picker.value = activeColor;
}

let pendingTextCoords: { x: number; y: number } | null = null;
let editingTextAnnotationId: string | null = null;

function openTextModal(x: number, y: number, colorOverride?: string): void {
  editingTextAnnotationId = null;
  pendingTextCoords = { x, y };
  const modal = document.getElementById('text-modal');
  const input = document.getElementById('text-ann-input') as HTMLTextAreaElement | null;
  const sizeSel = document.getElementById('text-ann-size') as HTMLSelectElement | null;
  const colorInput = document.getElementById('text-ann-color') as HTMLInputElement | null;
  const bgChk = document.getElementById('text-ann-bg') as HTMLInputElement | null;
  const confirmBtn = document.getElementById('btn-confirm-text');
  if (sizeSel) sizeSel.value = '22';
  if (colorInput) colorInput.value = colorOverride || activeColor;
  if (bgChk) bgChk.checked = true;
  if (confirmBtn) confirmBtn.textContent = 'Insertar texto';
  if (input) {
    input.value = '';
    setTimeout(() => input.focus(), 20);
  }
  modal?.classList.remove('hidden');
}

function openEditTextModal(annotation: TextAnnotation): void {
  editingTextAnnotationId = annotation.id;
  pendingTextCoords = { x: annotation.x, y: annotation.y };
  const modal = document.getElementById('text-modal');
  const input = document.getElementById('text-ann-input') as HTMLTextAreaElement | null;
  const sizeSel = document.getElementById('text-ann-size') as HTMLSelectElement | null;
  const colorInput = document.getElementById('text-ann-color') as HTMLInputElement | null;
  const bgChk = document.getElementById('text-ann-bg') as HTMLInputElement | null;
  const confirmBtn = document.getElementById('btn-confirm-text');
  if (sizeSel) sizeSel.value = String(annotation.fontSize || 22);
  if (colorInput) colorInput.value = annotation.color || activeColor;
  if (bgChk) bgChk.checked = annotation.withBackground !== false;
  if (confirmBtn) confirmBtn.textContent = 'Actualizar texto';
  if (input) {
    input.value = annotation.text;
    setTimeout(() => {
      input.focus();
      input.select();
    }, 20);
  }
  modal?.classList.remove('hidden');
}

function updateToolButtons(): void {
  document.querySelectorAll<HTMLButtonElement>('.tool-btn').forEach((btn) => {
    const isSelected = btn.dataset.tool === activeTool;
    btn.className = `tool-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition ${
      isSelected
        ? 'bg-indigo-600 text-white shadow-sm'
        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700/70'
    }`;
  });
}

function setCanvasZoom(zoom: number, focusCenter?: { x: number; y: number }): void {
  canvasZoom = Math.max(1, Math.min(4, Number(zoom.toFixed(2))));
  const canvas = document.getElementById('step-canvas') as HTMLCanvasElement | null;
  const viewport = document.getElementById('canvas-viewport');
  const label = document.getElementById('btn-zoom-reset');
  if (label) label.textContent = `${Math.round(canvasZoom * 100)}%`;
  if (!canvas || !viewport || canvas.width === 0 || canvas.height === 0) return;

  // Compute exact aspect-ratio-locked base size that fits inside viewport
  const pad = 24;
  const availW = Math.max(200, viewport.clientWidth - pad);
  const availH = Math.max(200, viewport.clientHeight - pad);
  const ratio = canvas.width / canvas.height;

  let fitW = availW;
  let fitH = fitW / ratio;
  if (fitH > availH) {
    fitH = availH;
    fitW = fitH * ratio;
  }

  const targetW = Math.round(fitW * canvasZoom);
  const targetH = Math.round(fitH * canvasZoom);

  canvas.style.maxWidth = 'none';
  canvas.style.maxHeight = 'none';
  canvas.style.width = `${targetW}px`;
  canvas.style.height = `${targetH}px`;

  if (focusCenter && canvasZoom > 1) {
    requestAnimationFrame(() => {
      const targetScrollLeft = Math.max(
        0,
        focusCenter.x * targetW - viewport.clientWidth / 2,
      );
      const targetScrollTop = Math.max(
        0,
        focusCenter.y * targetH - viewport.clientHeight / 2,
      );
      viewport.scrollTo({
        left: targetScrollLeft,
        top: targetScrollTop,
        behavior: 'smooth',
      });
    });
  }
}

function updateDictationUI(listening: boolean): void {
  const btn = document.getElementById('btn-voice-dictate');
  if (!btn) return;
  if (listening) {
    btn.className =
      'ml-auto inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-rose-600 text-white animate-pulse transition cursor-pointer';
    btn.innerHTML = `${icons.mic} <span>Escuchando...</span>`;
  } else {
    btn.className =
      'ml-auto inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 hover:bg-indigo-500/15 hover:text-indigo-600 dark:bg-slate-800 dark:hover:text-indigo-400 text-slate-600 dark:text-slate-300 transition cursor-pointer';
    btn.innerHTML = `${icons.mic} <span>Dictar</span>`;
  }
}

function updateRecordingUI(recording: boolean): void {
  const bar = document.getElementById('recording-bar');
  const btn = document.getElementById('btn-record-screen');
  if (bar) bar.classList.toggle('hidden', !recording);
  if (btn) {
    btn.innerHTML = recording
      ? `${icons.monitor}<span class="hidden sm:inline">Grabando...</span>`
      : `${icons.monitor}<span class="hidden sm:inline">Grabar Pantalla</span>`;
  }
}

// --- Video Modal ---
function openVideoModal(file: File): void {
  const modal = document.getElementById('video-modal');
  const player = document.getElementById('video-player') as HTMLVideoElement | null;
  const progressBox = document.getElementById('video-progress-box');
  if (!modal || !player) return;

  if (currentVideoUrl) URL.revokeObjectURL(currentVideoUrl);
  currentVideoFile = file;
  currentVideoUrl = URL.createObjectURL(file);
  player.src = currentVideoUrl;
  player.playbackRate = 1;
  progressBox?.classList.add('hidden');
  modal.classList.remove('hidden');
}

function closeVideoModal(): void {
  const modal = document.getElementById('video-modal');
  const player = document.getElementById('video-player') as HTMLVideoElement | null;
  videoAbortController?.abort();
  videoAbortController = null;
  if (player) {
    player.pause();
    player.removeAttribute('src');
    player.load();
  }
  if (currentVideoUrl) {
    URL.revokeObjectURL(currentVideoUrl);
    currentVideoUrl = null;
  }
  currentVideoFile = null;
  modal?.classList.add('hidden');
}

async function importBackupFile(file: File): Promise<Project> {
  const imported = await parseProjectBackupFile(file);
  await saveProject(imported);
  await switchActiveProject(imported);
  showToast(
    `Manual "${imported.title}" importado (${imported.steps.length} pasos)`,
    'success',
  );
  return imported;
}

// --- File Ingestion ---
async function handleFiles(files: FileList | File[]): Promise<void> {
  for (const file of Array.from(files)) {
    if (
      file.name.toLowerCase().endsWith('.json') ||
      file.type === 'application/json'
    ) {
      try {
        await importBackupFile(file);
        return;
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'No se pudo importar el respaldo .json',
          'error',
        );
        return;
      }
    }
    if (file.type.startsWith('video/')) {
      openVideoModal(file);
      return; // Process one video at a time in the modal
    }
    if (file.type.startsWith('image/')) {
      try {
        const compressed = await fileToCompressedStepImage(file);
        addStepFromImage(
          compressed.dataUrl,
          compressed.width,
          compressed.height,
          file.name || 'Imagen',
        );
      } catch {
        showToast(`No se pudo cargar ${file.name}`, 'error');
      }
    }
  }
}

// --- Bootstrap & Event Binding ---
async function init(): Promise<void> {
  brand = await loadBrandConfig();
  project = await loadProject();
  if (project.steps.length > 0) {
    activeStepId = project.steps[0].id;
  }

  applyTheme(brand.theme);
  document.documentElement.style.setProperty(
    '--brand-accent',
    normalizeAccentColor(brand.accentColor),
  );
  renderShell();

  const titleInput = document.getElementById('project-title-input') as HTMLInputElement;
  titleInput.value = project.title;
  titleInput.addEventListener('input', () => {
    project.title = titleInput.value;
    const docTitle = document.querySelector<HTMLInputElement>(
      '#document-view [data-doc-field="title"]',
    );
    if (docTitle && docTitle !== document.activeElement) {
      docTitle.value = project.title;
    }
    scheduleSave();
  });

  document.getElementById('btn-mode-editor')?.addEventListener('click', () => {
    setWorkspaceMode('editor');
  });
  document.getElementById('btn-mode-document')?.addEventListener('click', () => {
    setWorkspaceMode('document');
  });

  document
    .getElementById('doc-insert-image-input')
    ?.addEventListener('change', async (e) => {
      const input = e.target as HTMLInputElement;
      const file = input.files?.[0];
      const idx = pendingInsertIndex ?? project.steps.length;
      pendingInsertIndex = null;
      input.value = '';
      if (!file) return;
      try {
        await insertImageStepAt(idx, file);
      } catch {
        showToast('No se pudo insertar la imagen', 'error');
      }
    });

  const themeSlot = document.getElementById('theme-icon-slot');
  if (themeSlot) {
    themeSlot.innerHTML = brand.theme === 'dark' ? icons.sun : icons.moon;
  }

  // Initialize Canvas Controller
  const canvas = document.getElementById('step-canvas') as HTMLCanvasElement;
  canvasController = new StepCanvasController(canvas, {
    onBeforeMutate: () => {
      const step = getActiveStep();
      if (step) pushUndoSnapshot(step);
    },
    onAnnotationsChanged: () => {
      scheduleSave();
    },
    onSelectionChanged: (annotation) => {
      const delBtn = document.getElementById('btn-delete-selected');
      delBtn?.classList.toggle('hidden', !annotation);
      if (annotation && 'color' in annotation && annotation.color) {
        activeColor = annotation.color;
        updateColorUI();
      }
    },
    onEditTextRequested: (annotation) => {
      openEditTextModal(annotation);
    },
    onPinPlaced: async (x, y, pinId) => {
      const step = getActiveStep();
      const idx = getActiveStepIndex();
      if (!step) return;

      const ocrStatus = document.getElementById('ocr-status');
      ocrStatus?.classList.remove('hidden');

      let text = '';
      try {
        const { recognizeTextNearPoint } = await import('./ocr/tesseractService');
        text = await recognizeTextNearPoint(
          step.imageDataUrl,
          x,
          y,
          step.crop,
          canvasZoom,
        );
      } finally {
        ocrStatus?.classList.add('hidden');
      }

      const pin = step.annotations.find(
        (a) => a.id === pinId && (a.type === 'pin' || a.type === 'hand'),
      );
      if (pin && (pin.type === 'pin' || pin.type === 'hand') && text) {
        pin.ocrText = text;
      }

      const stepNum = getStepDisplayNumber(project.steps, idx) || idx + 1;
      const generated = buildStepInstruction('Haz clic en', text || undefined, stepNum);
      // Update title/description automatically when OCR detects text or step still has default placeholder
      if (text || step.title.startsWith('Paso ')) {
        step.title = generated.title;
        step.description = generated.description;
        const tEl = document.getElementById('step-title-input') as HTMLInputElement | null;
        const dEl = document.getElementById('step-desc-input') as HTMLTextAreaElement | null;
        if (tEl) tEl.value = step.title;
        if (dEl) dEl.value = step.description;
        renderStepsList();
      }
      showToast(
        text ? `OCR: «${text}»` : 'Pin colocado (sin texto detectado)',
        text ? 'success' : 'info',
      );
      scheduleSave();
    },
    onPendingCropChanged: (crop: CropRect | null) => {
      const applyBtn = document.getElementById('btn-apply-crop');
      applyBtn?.classList.toggle('hidden', !crop);
    },
    onTextRequested: (x: number, y: number) => {
      openTextModal(x, y);
    },
    onZoomSelection: (rect: CropRect) => {
      // Zoom cleanly onto the selected area without distortion and switch to Pin+OCR
      const neededZoom = Math.min(4, Math.max(1.25, Math.min(1 / rect.w, 1 / rect.h) * 0.85));
      setCanvasZoom(neededZoom, {
        x: rect.x + rect.w / 2,
        y: rect.y + rect.h / 2,
      });
      activeTool = 'pin';
      updateToolButtons();
      updateColorUI();
      canvasController?.setTool('pin');
      showToast(`Zoom ${Math.round(canvasZoom * 100)}% aplicado. Haz clic para colocar Pin + OCR.`);
    },
  });

  canvasController.setTool(activeTool);
  updateToolButtons();
  updateColorUI();
  renderStepsList();
  await syncActiveStepEditor();

  // --- Bind UI Events ---
  document.getElementById('btn-theme-toggle')?.addEventListener('click', () => {
    brand.theme = brand.theme === 'dark' ? 'light' : 'dark';
    applyTheme(brand.theme);
    if (themeSlot) themeSlot.innerHTML = brand.theme === 'dark' ? icons.sun : icons.moon;
    void saveBrandConfig(brand);
  });

  const startOrStopRecording = () => {
    void triggerScreenCapture();
  };
  document.getElementById('btn-record-screen')?.addEventListener('click', startOrStopRecording);
  document.getElementById('btn-empty-record')?.addEventListener('click', startOrStopRecording);

  document.getElementById('chk-live-autocapture')?.addEventListener('change', (e) => {
    screenRecorder.setAutoCapture((e.target as HTMLInputElement).checked);
  });
  document.getElementById('sel-live-sensitivity')?.addEventListener('change', (e) => {
    liveSensitivity = (e.target as HTMLSelectElement).value as SceneSensitivity;
    screenRecorder.setSensitivity(liveSensitivity);
  });
  document.getElementById('btn-live-pip')?.addEventListener('click', async () => {
    if (!screenRecorder.isPipSupported) {
      showToast('Tu navegador no soporta Ventana Flotante (usa Chrome o Edge).', 'error');
      return;
    }
    const ok = await screenRecorder.openFloatingControls(() => project.steps.length);
    if (!ok) {
      showToast('No se pudo abrir la ventana flotante.', 'error');
    }
  });
  document.getElementById('btn-live-snap')?.addEventListener('click', () => {
    screenRecorder.captureNow();
  });
  document.getElementById('btn-live-stop')?.addEventListener('click', () => {
    screenRecorder.stop();
  });

  const onFileChange = (e: Event) => {
    const input = e.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      void handleFiles(input.files);
      input.value = '';
    }
  };
  document.getElementById('file-import-input')?.addEventListener('change', onFileChange);
  document.getElementById('empty-file-input')?.addEventListener('change', onFileChange);

  // Drag & Drop anywhere on window
  window.addEventListener('dragover', (e) => {
    if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
  });
  window.addEventListener('drop', (e) => {
    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
      e.preventDefault();
      void handleFiles(e.dataTransfer.files);
    }
  });

  // Clipboard Ctrl+V paste
  window.addEventListener('paste', (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const blob = item.getAsFile();
        if (blob) {
          void fileToCompressedStepImage(blob).then((img) => {
            addStepFromImage(img.dataUrl, img.width, img.height, 'Portapapeles');
          });
        }
      }
    }
  });

  // Steps Search & Grid/List View Toggle
  const searchInput = document.getElementById('steps-search-input') as HTMLInputElement | null;
  const clearSearchBtn = document.getElementById('btn-clear-search');
  searchInput?.addEventListener('input', () => {
    stepSearchQuery = searchInput.value;
    clearSearchBtn?.classList.toggle('hidden', !stepSearchQuery.trim());
    renderStepsList();
  });
  clearSearchBtn?.addEventListener('click', () => {
    stepSearchQuery = '';
    if (searchInput) searchInput.value = '';
    clearSearchBtn.classList.add('hidden');
    renderStepsList();
  });

  const viewToggleBtn = document.getElementById('btn-toggle-steps-view');
  viewToggleBtn?.addEventListener('click', () => {
    stepsViewMode = stepsViewMode === 'list' ? 'grid' : 'list';
    viewToggleBtn.innerHTML = stepsViewMode === 'grid' ? icons.list : icons.grid;
    viewToggleBtn.title =
      stepsViewMode === 'grid' ? 'Cambiar a vista de lista' : 'Cambiar a vista de cuadrícula';
    renderStepsList();
  });

  // Step Title & Description Editing
  document.getElementById('step-title-input')?.addEventListener('input', (e) => {
    const step = getActiveStep();
    if (!step) return;
    step.title = (e.target as HTMLInputElement).value;
    scheduleSave();
    renderStepsList();
  });

  document.getElementById('step-desc-input')?.addEventListener('input', (e) => {
    const step = getActiveStep();
    if (!step) return;
    step.description = (e.target as HTMLTextAreaElement).value;
    scheduleSave();
    renderStepsList();
  });

  document.getElementById('btn-voice-dictate')?.addEventListener('click', () => {
    if (!getActiveStep()) return;
    if (voiceDictation.isListening) {
      voiceDictation.stop();
    } else {
      voiceDictation.start(navigator.language || 'es-ES');
    }
  });

  // Quick Verb Chips
  document.querySelectorAll<HTMLButtonElement>('.verb-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const step = getActiveStep();
      const idx = getActiveStepIndex();
      if (!step) return;
      const verb = chip.dataset.verb || 'Haz clic en';
      const lastPin = [...step.annotations]
        .reverse()
        .find((a) => a.type === 'pin' || a.type === 'hand');
      const ocrText =
        lastPin && (lastPin.type === 'pin' || lastPin.type === 'hand')
          ? lastPin.ocrText
          : undefined;
      const generated = buildStepInstruction(verb, ocrText, idx + 1);
      step.title = generated.title;
      step.description = generated.description;
      const tEl = document.getElementById('step-title-input') as HTMLInputElement | null;
      const dEl = document.getElementById('step-desc-input') as HTMLTextAreaElement | null;
      if (tEl) tEl.value = step.title;
      if (dEl) dEl.value = step.description;
      scheduleSave();
      renderStepsList();
    });
  });

  // Canvas Zoom Controls
  document.getElementById('btn-zoom-in')?.addEventListener('click', () => {
    setCanvasZoom(canvasZoom + 0.5);
  });
  document.getElementById('btn-zoom-out')?.addEventListener('click', () => {
    setCanvasZoom(canvasZoom - 0.5);
  });
  document.getElementById('btn-zoom-reset')?.addEventListener('click', () => {
    setCanvasZoom(1);
  });
  document.getElementById('canvas-viewport')?.addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey) {
        e.preventDefault();
        setCanvasZoom(canvasZoom + (e.deltaY < 0 ? 0.25 : -0.25));
      }
    },
    { passive: false },
  );

  // Text Annotation Modal Events
  const closeTextModal = () => {
    document.getElementById('text-modal')?.classList.add('hidden');
    pendingTextCoords = null;
    editingTextAnnotationId = null;
  };
  const confirmTextAnnotation = () => {
    const step = getActiveStep();
    const input = document.getElementById('text-ann-input') as HTMLTextAreaElement | null;
    const sizeSel = document.getElementById('text-ann-size') as HTMLSelectElement | null;
    const colorIn = document.getElementById('text-ann-color') as HTMLInputElement | null;
    const bgChk = document.getElementById('text-ann-bg') as HTMLInputElement | null;

    const text = input?.value.trim() || '';
    if (!step || !text) {
      closeTextModal();
      return;
    }

    pushUndoSnapshot(step);

    if (editingTextAnnotationId) {
      const target = step.annotations.find(
        (a) => a.id === editingTextAnnotationId && a.type === 'text',
      );
      if (target && target.type === 'text') {
        target.text = text;
        target.color = colorIn?.value || activeColor;
        target.fontSize = Number(sizeSel?.value || 22);
        target.withBackground = bgChk?.checked ?? true;
      }
    } else if (pendingTextCoords) {
      step.annotations.push({
        id: uid('text'),
        type: 'text',
        x: pendingTextCoords.x,
        y: pendingTextCoords.y,
        text,
        color: colorIn?.value || activeColor,
        fontSize: Number(sizeSel?.value || 22),
        withBackground: bgChk?.checked ?? true,
      });
    }

    scheduleSave();
    void canvasController?.render();
    void docInlineEditor.renderIfActive();
    closeTextModal();
  };

  document.getElementById('btn-close-text')?.addEventListener('click', closeTextModal);
  document.getElementById('btn-confirm-text')?.addEventListener('click', confirmTextAnnotation);
  document.getElementById('text-ann-input')?.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.key === 'Enter') {
      e.preventDefault();
      confirmTextAnnotation();
    } else if (e.key === 'Escape') {
      closeTextModal();
    }
  });

  // Color Swatches & Picker
  document.querySelectorAll<HTMLButtonElement>('.color-swatch').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeColor = btn.dataset.color || '#f43f5e';
      updateColorUI();
      canvasController?.setColor(activeColor);
    });
  });
  document.getElementById('color-picker')?.addEventListener('input', (e) => {
    activeColor = (e.target as HTMLInputElement).value;
    updateColorUI();
    canvasController?.setColor(activeColor);
  });

  // Canvas Tools
  document.querySelectorAll<HTMLButtonElement>('.tool-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tool = btn.dataset.tool as EditorTool;
      activeTool = tool;
      updateToolButtons();
      updateColorUI();
      canvasController?.setTool(tool);
    });
  });

  document.getElementById('btn-apply-crop')?.addEventListener('click', () => {
    const step = getActiveStep();
    const pending = canvasController?.getPendingCrop();
    if (!step || !pending) return;

    pushUndoSnapshot(step);
    step.annotations = remapAnnotationsToSubCrop(step.annotations, pending);

    // Compose relative to existing crop if already cropped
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
    canvasController?.clearPendingCrop();
    scheduleSave();
    void syncActiveStepEditor();
  });

  document.getElementById('btn-reset-crop')?.addEventListener('click', () => {
    const step = getActiveStep();
    if (!step) return;
    pushUndoSnapshot(step);
    if (step.crop) {
      step.annotations = unmapAnnotationsFromCrop(step.annotations, step.crop);
    }
    step.crop = undefined;
    scheduleSave();
    void syncActiveStepEditor();
  });

  document.getElementById('btn-delete-selected')?.addEventListener('click', () => {
    canvasController?.deleteSelectedAnnotation();
  });

  document.getElementById('btn-undo-ann')?.addEventListener('click', () => {
    void performUndo();
  });

  document.getElementById('btn-redo-ann')?.addEventListener('click', () => {
    void performRedo();
  });

  document.getElementById('btn-clear-ann')?.addEventListener('click', () => {
    const step = getActiveStep();
    if (!step || step.annotations.length === 0) return;
    pushUndoSnapshot(step);
    step.annotations = [];
    canvasController?.clearSelection();
    scheduleSave();
    void canvasController?.render();
  });

  // Clear Project
  document.getElementById('btn-clear-project')?.addEventListener('click', () => {
    if (project.steps.length === 0) return;
    if (!confirm('¿Limpiar todos los pasos actuales para iniciar un nuevo manual?')) return;
    project.steps = [];
    activeStepId = null;
    scheduleSave();
    renderStepsList();
    void syncActiveStepEditor();
  });

  // Video Modal Events
  document.getElementById('btn-close-video')?.addEventListener('click', closeVideoModal);
  document.querySelectorAll<HTMLButtonElement>('.speed-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const player = document.getElementById('video-player') as HTMLVideoElement | null;
      if (!player) return;
      player.playbackRate = Number(btn.dataset.speed || 1);
      document.querySelectorAll<HTMLButtonElement>('.speed-btn').forEach((b) => {
        b.className = `speed-btn px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer ${
          b === btn
            ? 'bg-indigo-600 text-white'
            : 'bg-slate-100 dark:bg-slate-800'
        }`;
      });
    });
  });

  const snapVideoFrame = () => {
    const player = document.getElementById('video-player') as HTMLVideoElement | null;
    if (!player) return;
    const frame = captureVideoElementFrame(player);
    if (frame) {
      addStepFromImage(frame.dataUrl, frame.width, frame.height, frame.label);
    }
  };
  document.getElementById('btn-video-snap')?.addEventListener('click', snapVideoFrame);

  // Global Keyboard Shortcuts (Space in Video Modal, Ctrl+Z / Ctrl+Y, Delete selected mark)
  window.addEventListener('keydown', (e) => {
    const videoModal = document.getElementById('video-modal');
    const tag = (e.target as HTMLElement)?.tagName;
    const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

    if (videoModal && !videoModal.classList.contains('hidden') && e.code === 'Space') {
      if (!isTyping) {
        e.preventDefault();
        snapVideoFrame();
      }
      return;
    }

    if (isTyping) return;

    if (
      e.key === 'Escape' &&
      workspaceMode === 'document' &&
      docInlineEditor.isEditing()
    ) {
      e.preventDefault();
      void docInlineEditor.close();
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (workspaceMode === 'document' && docInlineEditor.isEditing()) {
        if (e.shiftKey) void docInlineEditor.performRedo();
        else void docInlineEditor.performUndo();
      } else {
        if (e.shiftKey) void performRedo();
        else void performUndo();
      }
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      if (workspaceMode === 'document' && docInlineEditor.isEditing()) {
        void docInlineEditor.performRedo();
      } else {
        void performRedo();
      }
      return;
    }

    if (e.key === 'Delete' || e.key === 'Backspace') {
      const deleted =
        workspaceMode === 'document' && docInlineEditor.isEditing()
          ? docInlineEditor.deleteSelected()
          : canvasController?.deleteSelectedAnnotation();
      if (deleted) {
        e.preventDefault();
      }
    }
  });

  document.getElementById('btn-video-auto')?.addEventListener('click', async () => {
    if (!currentVideoFile) return;
    const progressBox = document.getElementById('video-progress-box');
    const progressBar = document.getElementById('video-progress-bar');
    const progressPct = document.getElementById('video-progress-pct');
    const progressLabel = document.getElementById('video-progress-label');
    const sensSel = document.getElementById('sel-video-sensitivity') as HTMLSelectElement | null;
    const thresholdPercent = Number(sensSel?.value || 7.5);

    progressBox?.classList.remove('hidden');
    videoAbortController = new AbortController();

    try {
      const frames = await extractKeyFramesFromVideo(currentVideoFile, {
        stepMs: 500,
        thresholdPercent,
        signal: videoAbortController.signal,
        onProgress: (pct, found) => {
          if (progressBar) progressBar.style.width = `${pct}%`;
          if (progressPct) progressPct.textContent = `${pct}%`;
          if (progressLabel) {
            progressLabel.textContent = `Analizando escenas... (${found} capturas detectadas)`;
          }
        },
      });
      for (const f of frames) {
        addStepFromImage(f.dataUrl, f.width, f.height, f.label);
      }
      showToast(`Se extrajeron ${frames.length} escenas clave del video.`, 'success');
      closeVideoModal();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al analizar video';
      showToast(msg, 'error');
    }
  });

  // Brand Modal Events
  const brandModal = document.getElementById('brand-modal');
  const subtitleInput = document.getElementById('brand-subtitle') as HTMLInputElement;
  const appNameInput = document.getElementById('brand-app-name') as HTMLInputElement;
  const authorInput = document.getElementById('brand-author') as HTMLInputElement;
  const supportInput = document.getElementById('brand-support') as HTMLInputElement;
  const accentInput = document.getElementById('brand-accent-color') as HTMLInputElement;
  const coverChk = document.getElementById('brand-cover-chk') as HTMLInputElement;
  const tocChk = document.getElementById('brand-toc-chk') as HTMLInputElement;
  const layoutSel = document.getElementById('brand-layout-select') as HTMLSelectElement;

  const updateBrandAccentUI = (hex: string) => {
    const norm = normalizeAccentColor(hex);
    if (accentInput) accentInput.value = norm;
    document
      .querySelectorAll<HTMLButtonElement>('.brand-accent-swatch')
      .forEach((btn) => {
        const match =
          btn.dataset.brandAccent?.toLowerCase() === norm.toLowerCase();
        btn.classList.toggle('ring-2', match);
        btn.classList.toggle('ring-indigo-500', match);
        btn.classList.toggle('ring-offset-1', match);
      });
  };

  document
    .querySelectorAll<HTMLButtonElement>('.brand-accent-swatch')
    .forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.brandAccent) updateBrandAccentUI(btn.dataset.brandAccent);
      });
    });
  accentInput?.addEventListener('input', () => {
    updateBrandAccentUI(accentInput.value);
  });

  document.getElementById('btn-brand-modal')?.addEventListener('click', () => {
    subtitleInput.value = project.subtitle;
    appNameInput.value = project.appName || '';
    authorInput.value = project.author || brand.author;
    supportInput.value = brand.supportContact;
    updateBrandAccentUI(normalizeAccentColor(brand.accentColor));
    coverChk.checked = includeCoverInPdf;
    tocChk.checked = includeTocInPdf;
    layoutSel.value = pdfLayoutMode;
    brandModal?.classList.remove('hidden');
  });
  document.getElementById('btn-close-brand')?.addEventListener('click', () => {
    brandModal?.classList.add('hidden');
  });
  document.getElementById('brand-logo-input')?.addEventListener('change', async (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    const compressed = await fileToCompressedStepImage(file, 400, 0.85);
    brand.logoDataUrl = compressed.dataUrl;
    showToast('Logotipo cargado', 'success');
  });
  document.getElementById('btn-save-brand')?.addEventListener('click', () => {
    project.subtitle = subtitleInput.value;
    project.appName = appNameInput.value.trim() || undefined;
    project.author = authorInput.value;
    brand.author = authorInput.value;
    brand.supportContact = supportInput.value;
    brand.accentColor = normalizeAccentColor(accentInput?.value);
    document.documentElement.style.setProperty('--brand-accent', brand.accentColor);
    includeCoverInPdf = coverChk.checked;
    includeTocInPdf = tocChk.checked;
    pdfLayoutMode = (layoutSel.value as PdfLayoutMode) || 'standard';
    scheduleSave();
    void saveBrandConfig(brand);
    if (workspaceMode === 'document') void refreshDocumentView();
    brandModal?.classList.add('hidden');
    showToast('Configuración guardada', 'success');
  });

  // Projects Library & .stepsnap.json Backup Events
  const projectsModal = document.getElementById('projects-modal');
  const renderProjectsLibrary = async () => {
    const container = document.getElementById('projects-library-list');
    if (!container) return;
    const all = await listProjects();
    if (all.length === 0) {
      container.innerHTML = `<div class="text-center text-xs text-slate-400 py-8">No hay manuales guardados.</div>`;
      return;
    }
    container.innerHTML = all
      .map((p) => {
        const isCurrent = p.id === project.id;
        const dateStr = new Date(p.updatedAt || Date.now()).toLocaleString('es-ES', {
          dateStyle: 'short',
          timeStyle: 'short',
        });
        return `
        <div class="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl border ${
          isCurrent
            ? 'border-indigo-500 bg-indigo-500/10'
            : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40'
        }">
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-2">
              <span class="text-sm font-semibold truncate">${escapeAttr(p.title || 'Sin título')}</span>
              ${isCurrent ? '<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-600 text-white">Activo</span>' : ''}
            </div>
            <div class="text-xs text-slate-500 dark:text-slate-400">${p.steps.length} pasos • Editado ${dateStr}</div>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            ${!isCurrent ? `<button data-paction="open" data-pid="${p.id}" class="px-2.5 py-1 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer">Abrir</button>` : ''}
            <button data-paction="backup" data-pid="${p.id}" title="Descargar respaldo .stepsnap.json" class="px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 cursor-pointer">.json</button>
            <button data-paction="dup" data-pid="${p.id}" class="px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 cursor-pointer">Duplicar</button>
            ${all.length > 1 ? `<button data-paction="del" data-pid="${p.id}" class="px-2.5 py-1 rounded-lg text-xs font-medium text-rose-500 hover:bg-rose-500/10 cursor-pointer">Eliminar</button>` : ''}
          </div>
        </div>`;
      })
      .join('');

    container.querySelectorAll<HTMLButtonElement>('button[data-paction]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const action = btn.dataset.paction;
        const pid = btn.dataset.pid;
        if (!pid) return;
        if (action === 'open') {
          await saveProject(project);
          const loaded = await loadProject(pid);
          await switchActiveProject(loaded);
          projectsModal?.classList.add('hidden');
          showToast(`Abierto: ${loaded.title}`, 'success');
        } else if (action === 'backup') {
          const target = pid === project.id ? project : await loadProject(pid);
          const res = await exportProjectAsJson(target);
          showToast(
            res.isNative
              ? `Respaldo guardado en ${res.location}`
              : `Respaldo de "${target.title}" descargado`,
            'success',
          );
        } else if (action === 'dup') {
          await saveProject(project);
          const dup = await duplicateProjectById(pid);
          if (dup) {
            await switchActiveProject(dup);
            await renderProjectsLibrary();
            showToast('Manual duplicado', 'success');
          }
        } else if (action === 'del') {
          if (!confirm('¿Eliminar este manual de la biblioteca?')) return;
          await deleteProjectById(pid);
          if (pid === project.id) {
            const next = await loadProject();
            await switchActiveProject(next);
          }
          await renderProjectsLibrary();
        }
      });
    });
  };

  document.getElementById('btn-projects-modal')?.addEventListener('click', async () => {
    await saveProject(project);
    await renderProjectsLibrary();
    projectsModal?.classList.remove('hidden');
  });
  document.getElementById('btn-close-projects')?.addEventListener('click', () => {
    projectsModal?.classList.add('hidden');
  });
  document.getElementById('btn-new-project')?.addEventListener('click', async () => {
    await saveProject(project);
    const created = await createNewProject('Nuevo Manual Técnico', brand.author);
    await switchActiveProject(created);
    projectsModal?.classList.add('hidden');
    showToast('Nuevo manual creado', 'success');
  });
  document.getElementById('btn-export-json')?.addEventListener('click', async () => {
    await saveProject(project);
    const res = await exportProjectAsJson(project);
    showToast(
      res.isNative
        ? `Respaldo guardado en ${res.location}`
        : 'Respaldo .stepsnap.json descargado',
      'success',
    );
  });
  document.getElementById('file-import-json')?.addEventListener('change', async (e) => {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    try {
      await importBackupFile(file);
      await renderProjectsLibrary();
      projectsModal?.classList.add('hidden');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No se pudo importar el archivo .stepsnap.json',
        'error',
      );
    } finally {
      input.value = '';
    }
  });

  // Pre-export PDF Modal & Exporters
  const pdfModal = document.getElementById('pdf-export-modal');
  const pdfFilenameInput = document.getElementById('pdf-filename-input') as HTMLInputElement | null;
  const pdfCoverChk = document.getElementById('pdf-opt-cover') as HTMLInputElement | null;
  const pdfTocChk = document.getElementById('pdf-opt-toc') as HTMLInputElement | null;
  const pdfLayoutSel = document.getElementById('pdf-opt-layout') as HTMLSelectElement | null;
  const pdfDestHint = document.getElementById('pdf-destination-hint');
  const pdfSaveBtn = document.getElementById('btn-pdf-save') as HTMLButtonElement | null;
  const pdfShareBtn = document.getElementById('btn-pdf-share') as HTMLButtonElement | null;

  const openPdfExportModal = () => {
    if (project.steps.length === 0) {
      showToast('Agrega al menos un paso antes de exportar el PDF.', 'error');
      return;
    }
    if (pdfFilenameInput) {
      pdfFilenameInput.value = (project.title || 'Manual-PasoFacil').trim();
    }
    if (pdfCoverChk) pdfCoverChk.checked = includeCoverInPdf;
    if (pdfTocChk) pdfTocChk.checked = includeTocInPdf;
    if (pdfLayoutSel) pdfLayoutSel.value = pdfLayoutMode;
    if (pdfDestHint) {
      pdfDestHint.textContent = isNativeAndroidApp()
        ? 'Al guardar, se creará en: Descargas/GALB-PasoFacil/'
        : 'Al guardar, se descargará en la carpeta de Descargas de tu navegador.';
    }
    pdfModal?.classList.remove('hidden');
    pdfFilenameInput?.focus();
    pdfFilenameInput?.select();
  };

  const closePdfExportModal = () => {
    pdfModal?.classList.add('hidden');
  };

  const runPdfExport = async (action: 'save' | 'share') => {
    if (pdfCoverChk) includeCoverInPdf = pdfCoverChk.checked;
    if (pdfTocChk) includeTocInPdf = pdfTocChk.checked;
    if (pdfLayoutSel) pdfLayoutMode = (pdfLayoutSel.value as PdfLayoutMode) || 'standard';

    const chosenName = pdfFilenameInput?.value.trim() || project.title || 'Manual-PasoFacil';
    if (pdfSaveBtn) pdfSaveBtn.disabled = true;
    if (pdfShareBtn) pdfShareBtn.disabled = true;

    try {
      showToast(action === 'share' ? 'Preparando PDF para compartir...' : 'Generando PDF...');
      const { exportProjectToPdf } = await import('./exporter/pdfExporter');
      const res = await exportProjectToPdf(project, brand, {
        includeCover: includeCoverInPdf,
        includeToc: includeTocInPdf,
        layoutMode: pdfLayoutMode,
        filename: chosenName,
        action,
      });
      closePdfExportModal();
      if (action === 'share') {
        if (res.mode === 'download') {
          showToast(
            `Compartir no disponible en este navegador; PDF "${res.filename}" descargado.`,
            'info',
          );
        } else {
          showToast(`Listo para compartir "${res.filename}"`, 'success');
        }
      } else if (res.isNative) {
        showToast(`PDF guardado en ${res.location}`, 'success');
      } else {
        showToast(`PDF "${res.filename}" descargado`, 'success');
      }
    } catch (err) {
      const isCancelled =
        typeof err === 'object' &&
        err !== null &&
        (err as { name?: string }).name === 'AbortError';
      if (!isCancelled) {
        showToast(err instanceof Error ? err.message : 'Error al exportar PDF', 'error');
      }
    } finally {
      if (pdfSaveBtn) pdfSaveBtn.disabled = false;
      if (pdfShareBtn) pdfShareBtn.disabled = false;
    }
  };

  document.getElementById('btn-export-pdf')?.addEventListener('click', openPdfExportModal);
  document.getElementById('btn-close-pdf-modal')?.addEventListener('click', closePdfExportModal);
  pdfSaveBtn?.addEventListener('click', () => void runPdfExport('save'));
  pdfShareBtn?.addEventListener('click', () => void runPdfExport('share'));
  pdfFilenameInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      void runPdfExport('save');
    } else if (e.key === 'Escape') {
      closePdfExportModal();
    }
  });

  document.getElementById('btn-export-html')?.addEventListener('click', async () => {
    try {
      const res = await exportProjectToHtml(project, brand);
      showToast(
        res.isNative ? `HTML guardado en ${res.location}` : 'HTML exportado correctamente',
        'success',
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al exportar HTML', 'error');
    }
  });

  document.getElementById('btn-export-md')?.addEventListener('click', async () => {
    try {
      const res = await exportProjectToMarkdown(project, brand);
      showToast(
        res.isNative
          ? `Markdown guardado en ${res.location}`
          : 'Markdown exportado correctamente',
        'success',
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al exportar Markdown', 'error');
    }
  });

  if (isNativeAndroidApp()) {
    await syncNativeCaptures();
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) void syncNativeCaptures();
    });
    window.addEventListener('focus', () => {
      void syncNativeCaptures();
    });
  }
}

let isSyncingNative = false;

async function syncNativeCaptures(): Promise<void> {
  if (isSyncingNative || !isNativeAndroidApp()) return;
  isSyncingNative = true;
  try {
    const frames = await drainNativeCaptures();
    for (const f of frames) {
      addStepFromImage(f.dataUrl, f.width, f.height, f.label || 'Android');
    }
  } catch {
    // Ignore transient resume drain errors
  } finally {
    isSyncingNative = false;
  }
}

async function triggerScreenCapture(): Promise<void> {
  if (isNativeAndroidApp()) {
    try {
      const status = await startNativeFloatingCapture();
      if (status === 'needs_overlay') {
        showToast(
          "Activa 'Mostrar sobre otras apps' para GALB - PasoFácil y vuelve a pulsar Grabar Pantalla.",
          'info',
        );
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No se pudo iniciar la burbuja de captura',
        'error',
      );
    }
    return;
  }

  if (screenRecorder.isRecording) screenRecorder.stop();
  else void screenRecorder.start(() => project.steps.length);
}

void init();
