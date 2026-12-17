import { isScreenCaptureSupported } from '../capture/screenRecorder';
import { isSpeechRecognitionSupported } from '../voice/speechService';
import { icons } from './icons';

export const PRESET_COLORS = [
  { hex: '#f43f5e', label: 'Coral' },
  { hex: '#facc15', label: 'Amarillo' },
  { hex: '#ffffff', label: 'Blanco' },
  { hex: '#0f172a', label: 'Negro' },
  { hex: '#6366f1', label: 'Índigo' },
  { hex: '#10b981', label: 'Verde' },
];

export const QUICK_VERBS = [
  'Haz clic en',
  'Escribe en',
  'Selecciona',
  'Verifica',
  'Abre',
];

export function escapeAttr(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildShellHtml(): string {
  const canRecordScreen = isScreenCaptureSupported();
  const importHeaderCls = canRecordScreen
    ? 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700'
    : 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm';
  const importEmptyCls = canRecordScreen
    ? 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700'
    : 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm';

  return `
  <div class="min-h-screen flex flex-col overflow-x-clip bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
    <!-- Top Header -->
    <header class="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur">
      <div class="max-w-[1600px] mx-auto px-3 sm:px-5 py-2 lg:py-0 lg:min-h-14 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2 lg:gap-3">
        <div class="flex items-center gap-2.5 min-w-0 w-full lg:w-auto lg:flex-1">
          <div class="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-sm">
            ${icons.logo}
          </div>
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-2">
              <span class="font-bold tracking-tight text-sm sm:text-base truncate">GALB - PasoFácil</span>
              <span class="hidden md:inline-flex text-[11px] font-medium px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 shrink-0">100% Local</span>
            </div>
            <input id="project-title-input" type="text"
              class="text-xs text-slate-500 dark:text-slate-400 bg-transparent border-0 p-0 focus:outline-none focus:ring-0 w-full max-w-full sm:max-w-xs lg:max-w-sm truncate hover:text-slate-800 dark:hover:text-slate-200"
              placeholder="Título del manual..." />
          </div>
        </div>

        <div class="flex items-center justify-between sm:justify-end gap-1.5 sm:gap-2 w-full lg:w-auto overflow-x-auto no-scrollbar pb-0.5 lg:pb-0 shrink-0">
          <div class="inline-flex items-center rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 border border-slate-200 dark:border-slate-700 shrink-0" title="Cambiar entre Editor de anotaciones y Vista Documento estilo Scribe">
            <button id="btn-mode-editor" type="button" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-2xs transition cursor-pointer whitespace-nowrap">
              ${icons.pencil} <span class="hidden sm:inline">Editor</span>
            </button>
            <button id="btn-mode-document" type="button" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition cursor-pointer whitespace-nowrap">
              ${icons.document} <span class="hidden sm:inline">Documento</span>
            </button>
          </div>

          <button id="btn-projects-modal" title="Biblioteca de manuales y respaldo" class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition cursor-pointer shrink-0 whitespace-nowrap">
            ${icons.folder}
            <span class="hidden md:inline">Manuales</span>
          </button>

          <button id="btn-record-screen" class="${canRecordScreen ? 'inline-flex' : 'hidden'} items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm transition cursor-pointer shrink-0 whitespace-nowrap">
            ${icons.monitor}
            <span class="hidden sm:inline">Grabar Pantalla</span>
          </button>

          <label class="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium ${importHeaderCls} transition cursor-pointer shrink-0 whitespace-nowrap">
            ${icons.video}
            <span class="${canRecordScreen ? 'hidden sm:inline' : 'inline'}">Importar Video / Foto</span>
            <input id="file-import-input" type="file" accept="video/*,image/*" multiple class="hidden" />
          </label>

          <button id="btn-brand-modal" title="Marca y Portada" class="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-transparent hover:border-slate-200 dark:hover:border-slate-700 transition cursor-pointer shrink-0">
            ${icons.settings}
          </button>

          <button id="btn-theme-toggle" title="Cambiar tema" class="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer shrink-0">
            <span id="theme-icon-slot">${icons.sun}</span>
          </button>

          <div class="relative shrink-0" id="export-menu-wrapper">
            <button id="btn-export-pdf" class="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold bg-rose-500 hover:bg-rose-600 text-white shadow-sm transition cursor-pointer shrink-0 whitespace-nowrap">
              ${icons.download}
              <span class="sm:hidden">PDF</span>
              <span class="hidden sm:inline">Exportar PDF</span>
            </button>
          </div>
        </div>
      </div>

      <!-- Live Recording Bar -->
      <div id="recording-bar" class="hidden border-t border-rose-500/30 bg-rose-500/10 px-4 py-2">
        <div class="max-w-[1600px] mx-auto flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
          <div class="flex flex-wrap items-center gap-2.5">
            <span class="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse"></span>
            <span class="font-semibold text-rose-600 dark:text-rose-400">Grabación de pantalla activa</span>
            <label class="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 cursor-pointer ml-2">
              <input id="chk-live-autocapture" type="checkbox" checked class="rounded border-slate-400 text-indigo-600 focus:ring-indigo-500" />
              <span>Detección automática</span>
            </label>
            <label class="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <span class="text-xs">Sensibilidad:</span>
              <select id="sel-live-sensitivity" class="text-xs rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 px-2 py-1">
                <option value="high">Alta (menús)</option>
                <option value="medium" selected>Media (ventanas)</option>
                <option value="low">Baja (pantallas)</option>
              </select>
            </label>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button id="btn-live-pip" title="Abrir mini barra siempre visible encima de otras ventanas" class="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-medium cursor-pointer">
              ${icons.pip} Ventana Flotante
            </button>
            <button id="btn-live-snap" class="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-medium cursor-pointer hover:opacity-90">
              ${icons.camera} Capturar ahora
            </button>
            <button id="btn-live-stop" class="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-medium cursor-pointer">
              Detener
            </button>
          </div>
        </div>
      </div>
    </header>

    <!-- Main Content -->
    <main id="editor-main" class="flex-1 max-w-[1600px] w-full mx-auto p-3 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-4">
      <!-- Left: Steps Sidebar -->
      <aside class="lg:col-span-4 xl:col-span-3 flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden max-h-72 sm:max-h-80 lg:max-h-[calc(100vh-6.5rem)]">
        <div class="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 class="text-sm font-semibold">Pasos del Manual</h2>
            <p id="steps-count-label" class="text-xs text-slate-500 dark:text-slate-400">0 pasos</p>
          </div>
          <div class="flex items-center gap-1">
            <button id="btn-export-html" title="Exportar HTML" class="px-2 py-1 text-[11px] font-medium rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer">.HTML</button>
            <button id="btn-export-md" title="Exportar Markdown" class="px-2 py-1 text-[11px] font-medium rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer">.MD</button>
            <button id="btn-clear-project" title="Nuevo proyecto" class="p-1.5 rounded-md text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer">${icons.trash}</button>
          </div>
        </div>

        <div class="px-2.5 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1.5 bg-slate-50/70 dark:bg-slate-950/30">
          <div class="relative flex-1 min-w-0">
            <span class="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">${icons.search}</span>
            <input id="steps-search-input" type="text" placeholder="Buscar paso..."
              class="w-full pl-8 pr-7 py-1 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/40" />
            <button id="btn-clear-search" type="button" title="Limpiar búsqueda"
              class="hidden absolute right-1.5 top-1/2 -translate-y-1/2 text-[10px] px-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer">✕</button>
          </div>
          <button id="btn-toggle-steps-view" type="button" title="Cambiar entre lista y cuadrícula"
            class="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer shrink-0">
            ${icons.grid}
          </button>
        </div>

        <div id="steps-list" class="flex-1 overflow-y-auto p-2.5 space-y-2">
          <!-- Populated dynamically -->
        </div>
      </aside>

      <!-- Right: Active Step Editor or Empty Dropzone -->
      <section class="lg:col-span-8 xl:col-span-9 flex flex-col gap-4">
        <!-- Empty State -->
        <div id="empty-state" class="flex-1 flex flex-col items-center justify-center text-center p-8 sm:p-12 bg-white dark:bg-slate-900 border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-2xl">
          <div class="w-14 h-14 rounded-2xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mb-4">
            ${icons.sparkles}
          </div>
          <h1 class="text-xl sm:text-2xl font-bold mb-2">Crea tu manual paso a paso sin servidores</h1>
          <p class="text-sm text-slate-500 dark:text-slate-400 max-w-lg mb-6">
            Graba tu escritorio en Windows, importa una grabación de pantalla de iPhone o Android (<code class="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-xs">.mp4 .mov .webm</code>), o pega capturas directamente con <kbd class="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-mono">Ctrl+V</kbd>.
          </p>
          <div class="flex flex-wrap items-center justify-center gap-3">
            <button id="btn-empty-record" class="${canRecordScreen ? 'inline-flex' : 'hidden'} items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold shadow-sm cursor-pointer">
              ${icons.monitor} Grabar Pantalla (Escritorio)
            </button>
            <label class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl ${importEmptyCls} text-sm font-semibold cursor-pointer">
              ${icons.video} Abrir Video o Capturas
              <input id="empty-file-input" type="file" accept="video/*,image/*" multiple class="hidden" />
            </label>
          </div>
          ${
            canRecordScreen
              ? ''
              : `<p class="mt-4 text-xs text-slate-500 dark:text-slate-400 max-w-md">Tip móvil: graba tu pantalla con el grabador nativo de Android/iPhone y súbelo aquí para extraer los pasos automáticamente.</p>`
          }
        </div>

        <!-- Step Editor Card -->
        <div id="editor-workspace" class="hidden flex-col gap-4">
          <!-- Step Text & Verb Chips -->
          <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
            <div class="flex flex-wrap items-center gap-3">
              <span id="editor-step-badge" class="w-8 h-8 rounded-full bg-rose-500 text-white font-bold text-sm flex items-center justify-center shrink-0">1</span>
              <input id="step-title-input" type="text"
                class="flex-1 min-w-[140px] sm:min-w-[200px] text-base sm:text-lg font-semibold bg-transparent border-b border-transparent focus:border-indigo-500 focus:outline-none py-0.5"
                placeholder="Título del paso..." />
              <span id="step-source-badge" class="text-xs px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"></span>
            </div>

            <!-- Quick Verb Chips -->
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="text-[11px] font-medium text-slate-400 mr-1">Acción rápida:</span>
              ${QUICK_VERBS.map(
                (v) =>
                  `<button data-verb="${v}" class="verb-chip px-2.5 py-1 rounded-full text-xs font-medium bg-slate-100 hover:bg-indigo-500/15 hover:text-indigo-600 dark:bg-slate-800 dark:hover:text-indigo-400 text-slate-600 dark:text-slate-300 transition cursor-pointer">${v}</button>`,
              ).join('')}
              <span id="ocr-status" class="hidden ml-auto text-xs text-indigo-500 font-medium animate-pulse">Leyendo texto con OCR local...</span>
            </div>

            <div class="space-y-1.5">
              <div class="flex items-center justify-between gap-2">
                <span id="dictation-interim" class="hidden text-xs italic text-rose-500 dark:text-rose-400 truncate"></span>
                <button id="btn-voice-dictate" type="button"
                  title="${isSpeechRecognitionSupported() ? 'Dictar instrucción con micrófono' : 'Dictado por voz (requiere Chrome o Edge)'}"
                  class="ml-auto inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 hover:bg-indigo-500/15 hover:text-indigo-600 dark:bg-slate-800 dark:hover:text-indigo-400 text-slate-600 dark:text-slate-300 transition cursor-pointer">
                  ${icons.mic} <span>Dictar</span>
                </button>
              </div>
              <textarea id="step-desc-input" rows="2"
                class="w-full text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 resize-y"
                placeholder="Instrucción detallada del paso..."></textarea>
            </div>
          </div>

          <!-- Canvas Toolbar + Interactive Canvas -->
          <div id="canvas-card" class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 sm:p-4 flex flex-col gap-3">
            <div class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800/80">
              <!-- Herramientas de marcado -->
              <div class="flex flex-nowrap sm:flex-wrap items-center gap-1 overflow-x-auto no-scrollbar max-w-full bg-slate-100 dark:bg-slate-800/70 p-1 rounded-xl" id="tool-buttons">
                <button data-tool="select" title="Seleccionar, mover, cambiar color o doble clic para editar texto" class="tool-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition shrink-0 whitespace-nowrap">
                  ${icons.select} Mover
                </button>
                <button data-tool="pin" class="tool-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition shrink-0 whitespace-nowrap">
                  ${icons.pin} Pin + OCR
                </button>
                <button data-tool="hand" title="Señalar con manito de clic" class="tool-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition shrink-0 whitespace-nowrap">
                  ${icons.hand} Manito
                </button>
                <button data-tool="arrow" class="tool-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition shrink-0 whitespace-nowrap">
                  ${icons.arrow} Flecha
                </button>
                <button data-tool="rect" class="tool-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition shrink-0 whitespace-nowrap">
                  ${icons.rect} Recuadro
                </button>
                <button data-tool="text" title="Agregar cuadro de texto en la captura" class="tool-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition shrink-0 whitespace-nowrap">
                  ${icons.text} Texto
                </button>
                <button data-tool="blur" class="tool-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition shrink-0 whitespace-nowrap">
                  ${icons.blur} Censurar
                </button>
                <button data-tool="crop" class="tool-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition shrink-0 whitespace-nowrap">
                  ${icons.crop} Recortar
                </button>
                <button data-tool="zoom" title="Arrastra sobre una zona para acercar" class="tool-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition shrink-0 whitespace-nowrap">
                  ${icons.zoom} Lupa
                </button>
              </div>

              <!-- Color, Zoom y Acciones -->
              <div class="flex flex-wrap items-center gap-2">
                <div class="inline-flex items-center gap-1 bg-slate-100 dark:bg-slate-800/70 px-2 py-1 rounded-xl" title="Color de pin, flecha, recuadro y manito">
                  <span class="text-[11px] font-medium text-slate-500 dark:text-slate-400 mr-0.5">Color:</span>
                  ${PRESET_COLORS.map(
                    (c) =>
                      `<button data-color="${c.hex}" title="${c.label}" class="color-swatch w-4 h-4 rounded-full border border-slate-300 dark:border-slate-600 cursor-pointer transition-transform hover:scale-110" style="background:${c.hex}"></button>`,
                  ).join('')}
                  <input id="color-picker" type="color" value="#f43f5e" title="Color personalizado" class="w-5 h-5 rounded cursor-pointer border-0 bg-transparent p-0 ml-0.5" />
                </div>

                <div class="inline-flex items-center rounded-xl bg-slate-100 dark:bg-slate-800/70 p-0.5">
                  <button id="btn-zoom-out" title="Alejar (Zoom -)" class="px-2 py-1 text-xs font-bold rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer">−</button>
                  <button id="btn-zoom-reset" title="Restablecer zoom (100%)" class="px-2 py-1 text-xs font-medium min-w-[44px] text-center hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg cursor-pointer">100%</button>
                  <button id="btn-zoom-in" title="Acercar (Zoom +)" class="px-2 py-1 text-xs font-bold rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer">+</button>
                </div>

                <div class="flex items-center gap-1">
                  <button id="btn-delete-selected" title="Eliminar marca seleccionada (Supr)" class="hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-500 text-white hover:bg-rose-600 cursor-pointer">
                    ${icons.trash} Borrar marca
                  </button>
                  <button id="btn-apply-crop" class="hidden px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-500 cursor-pointer">Aplicar recorte</button>
                  <button id="btn-reset-crop" class="hidden px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer">Restablecer</button>
                  <button id="btn-undo-ann" title="Deshacer (Ctrl+Z)" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer">
                    ${icons.undo} Deshacer
                  </button>
                  <button id="btn-redo-ann" title="Rehacer (Ctrl+Y)" class="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer">
                    ${icons.redo}
                  </button>
                  <button id="btn-clear-ann" class="px-2.5 py-1.5 rounded-lg text-xs font-medium text-rose-500 hover:bg-rose-500/10 cursor-pointer">
                    Limpiar
                  </button>
                </div>
              </div>
            </div>

            <div id="canvas-viewport" class="relative w-full h-[46vh] sm:h-[56vh] lg:h-[64vh] bg-slate-100 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 overflow-auto p-3 flex">
              <canvas id="step-canvas" class="m-auto block rounded-lg shadow-sm shrink-0"></canvas>
            </div>
          </div>
        </div>
      </section>
    </main>

    <!-- Scribe-style Document View -->
    <div id="document-view" class="hidden flex-1 overflow-y-auto bg-slate-50/80 dark:bg-slate-950"></div>
    <input id="doc-insert-image-input" type="file" accept="image/*" class="hidden" />

    <!-- Video Analyzer Modal -->
    <div id="video-modal" class="hidden fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6">
      <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        <div class="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h3 class="font-bold text-base">Procesador de Video de Pantalla</h3>
            <p class="text-xs text-slate-500 dark:text-slate-400">Extrae escenas automáticamente o pulsa <kbd class="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono">Espacio</kbd> mientras reproduces.</p>
          </div>
          <button id="btn-close-video" class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer">Cerrar</button>
        </div>

        <div class="p-4 flex-1 overflow-y-auto space-y-4">
          <div class="relative bg-black rounded-xl overflow-hidden flex items-center justify-center">
            <video id="video-player" controls playsinline class="max-h-[52vh] w-full"></video>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex flex-wrap items-center gap-3">
              <div class="flex items-center gap-1.5">
                <span class="text-xs text-slate-500 mr-1">Velocidad:</span>
                <button data-speed="1" class="speed-btn px-2.5 py-1 rounded-lg text-xs font-medium bg-indigo-600 text-white cursor-pointer">1x</button>
                <button data-speed="1.5" class="speed-btn px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 cursor-pointer">1.5x</button>
                <button data-speed="2" class="speed-btn px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 cursor-pointer">2x</button>
              </div>
              <label class="inline-flex items-center gap-1.5 text-xs text-slate-500">
                <span>Sensibilidad:</span>
                <select id="sel-video-sensitivity" class="rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2 py-1 text-slate-700 dark:text-slate-200">
                  <option value="2.5">Alta (2.5%)</option>
                  <option value="7.5" selected>Media (7.5%)</option>
                  <option value="13">Baja (13%)</option>
                </select>
              </label>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <button id="btn-video-snap" class="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-sm font-semibold shadow-sm cursor-pointer">
                ${icons.camera} Capturar Fotograma (Espacio)
              </button>
              <button id="btn-video-auto" class="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold shadow-sm cursor-pointer">
                ${icons.sparkles} Detectar Cambios Auto
              </button>
            </div>
          </div>

          <div id="video-progress-box" class="hidden space-y-1.5">
            <div class="flex justify-between text-xs text-slate-500">
              <span id="video-progress-label">Analizando fotogramas...</span>
              <span id="video-progress-pct">0%</span>
            </div>
            <div class="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div id="video-progress-bar" class="h-full bg-indigo-600 transition-all duration-150" style="width: 0%"></div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Brand & PDF Settings Modal -->
    <div id="brand-modal" class="hidden fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-5 space-y-4 shadow-2xl">
        <div class="flex items-center justify-between">
          <h3 class="font-bold text-base">Marca, Portada y PDF</h3>
          <button id="btn-close-brand" class="text-xs px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 cursor-pointer">Cerrar</button>
        </div>

        <div class="space-y-3 text-sm">
          <div>
            <label class="block text-xs font-medium text-slate-500 mb-1">Subtítulo / Descripción del manual</label>
            <input id="brand-subtitle" type="text" class="w-full rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-3 py-2" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-500 mb-1">Aplicación o sitio documentado (opcional)</label>
            <input id="brand-app-name" type="text" placeholder="Ej. Tienda Online, Excel, Configuracion Windows" class="w-full rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-3 py-2" />
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-medium text-slate-500 mb-1">Autor / Técnico</label>
              <input id="brand-author" type="text" class="w-full rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-3 py-2" />
            </div>
            <div>
              <label class="block text-xs font-medium text-slate-500 mb-1">Contacto de soporte (pie de página)</label>
              <input id="brand-support" type="text" class="w-full rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-3 py-2" />
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label class="block text-xs font-medium text-slate-500 mb-1">Diseño de páginas PDF</label>
              <select id="brand-layout-select" class="w-full rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-3 py-1.5 text-xs">
                <option value="standard">Estándar (2 pasos por página)</option>
                <option value="detailed">Detallado (1 captura grande por página)</option>
                <option value="compact">Compacto (hasta 3 pasos por página)</option>
              </select>
            </div>
            <div class="flex flex-col justify-end gap-1.5">
              <label class="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input id="brand-cover-chk" type="checkbox" checked class="rounded text-indigo-600" />
                <span>Incluir página de portada</span>
              </label>
              <label class="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input id="brand-toc-chk" type="checkbox" class="rounded text-indigo-600" />
                <span>Incluir índice de pasos</span>
              </label>
            </div>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div class="flex items-center gap-1.5">
              <span class="text-xs font-medium text-slate-500 mr-1">Color de marca:</span>
              ${['#4f46e5', '#f43f5e', '#0ea5e9', '#10b981', '#f59e0b', '#0f172a']
                .map(
                  (hex) =>
                    `<button type="button" data-brand-accent="${hex}" class="brand-accent-swatch w-5 h-5 rounded-full border border-slate-300 dark:border-slate-600 cursor-pointer transition-transform hover:scale-110" style="background:${hex}" title="${hex}"></button>`,
                )
                .join('')}
              <input id="brand-accent-color" type="color" value="#4f46e5" title="Color personalizado" class="w-6 h-6 rounded cursor-pointer border-0 bg-transparent p-0 ml-0.5" />
            </div>
            <label class="text-xs font-medium text-indigo-600 dark:text-indigo-400 cursor-pointer hover:underline">
              Subir logotipo de empresa
              <input id="brand-logo-input" type="file" accept="image/*" class="hidden" />
            </label>
          </div>
        </div>

        <div class="flex justify-end gap-2 pt-2">
          <button id="btn-save-brand" class="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold cursor-pointer">Guardar</button>
        </div>
      </div>
    </div>

    <!-- Projects Library Modal -->
    <div id="projects-modal" class="hidden fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden shadow-2xl">
        <div class="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h3 class="font-bold text-base">Mis Manuales (Biblioteca Local)</h3>
            <p class="text-xs text-slate-500 dark:text-slate-400">Administra varios manuales o guarda un respaldo editable <code>.stepsnap.json</code>.</p>
          </div>
          <button id="btn-close-projects" class="text-xs px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 cursor-pointer">Cerrar</button>
        </div>

        <div class="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2 bg-slate-50/70 dark:bg-slate-950/40">
          <button id="btn-new-project" class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer">+ Nuevo Manual</button>
          <button id="btn-export-json" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer">${icons.download} Guardar .stepsnap.json</button>
          <label class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer">
            Importar .stepsnap.json
            <input id="file-import-json" type="file" accept=".json,application/json" class="hidden" />
          </label>
        </div>

        <div id="projects-library-list" class="flex-1 overflow-y-auto p-4 space-y-2">
          <!-- Populated dynamically -->
        </div>
      </div>
    </div>

    <!-- Text Annotation Modal -->
    <div id="text-modal" class="hidden fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full max-h-[90vh] overflow-y-auto p-5 space-y-4 shadow-2xl">
        <div class="flex items-center justify-between">
          <h3 class="font-bold text-base">Agregar Cuadro de Texto</h3>
          <button id="btn-close-text" class="text-xs px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 cursor-pointer">Cancelar</button>
        </div>

        <textarea id="text-ann-input" rows="3"
          class="w-full text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
          placeholder="Escribe la nota o etiqueta (Ctrl+Enter para insertar)..."></textarea>

        <div class="flex flex-wrap items-center justify-between gap-3 text-xs">
          <label class="inline-flex items-center gap-1.5">
            <span class="text-slate-500">Tamaño:</span>
            <select id="text-ann-size" class="rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2 py-1">
              <option value="16">Pequeño</option>
              <option value="22" selected>Mediano</option>
              <option value="30">Grande</option>
            </select>
          </label>

          <label class="inline-flex items-center gap-1.5 cursor-pointer">
            <span class="text-slate-500">Color fuente:</span>
            <input id="text-ann-color" type="color" value="#f43f5e" class="w-6 h-6 rounded cursor-pointer border-0 bg-transparent p-0" />
          </label>

          <label class="inline-flex items-center gap-1.5 cursor-pointer">
            <input id="text-ann-bg" type="checkbox" checked class="rounded text-indigo-600" />
            <span>Con recuadro</span>
          </label>
        </div>

        <div class="flex justify-end gap-2">
          <button id="btn-confirm-text" class="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold cursor-pointer">Insertar texto</button>
        </div>
      </div>
    </div>

    <!-- Pre-export PDF Modal -->
    <div id="pdf-export-modal" class="hidden fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full max-h-[90vh] overflow-y-auto p-5 space-y-4 shadow-2xl">
        <div class="flex items-center justify-between">
          <div>
            <h3 class="font-bold text-base">Exportar Manual a PDF</h3>
            <p class="text-xs text-slate-500 dark:text-slate-400">Elige el nombre del archivo y cómo deseas exportarlo.</p>
          </div>
          <button id="btn-close-pdf-modal" class="text-xs px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 cursor-pointer">Cancelar</button>
        </div>

        <div class="space-y-3 text-sm">
          <div>
            <label for="pdf-filename-input" class="block text-xs font-medium text-slate-500 mb-1">Nombre del archivo</label>
            <div class="flex items-center rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 overflow-hidden focus-within:ring-2 focus-within:ring-indigo-500/40">
              <input id="pdf-filename-input" type="text"
                class="flex-1 min-w-0 bg-transparent px-3 py-2 text-sm focus:outline-none"
                placeholder="Manual-PasoFacil" />
              <span class="px-3 py-2 text-xs font-semibold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 border-l border-slate-200 dark:border-slate-800 shrink-0">.pdf</span>
            </div>
          </div>

          <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-2.5">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              <label class="inline-flex items-center gap-2 cursor-pointer">
                <input id="pdf-opt-cover" type="checkbox" checked class="rounded text-indigo-600" />
                <span>Incluir portada</span>
              </label>
              <label class="inline-flex items-center gap-2 cursor-pointer">
                <input id="pdf-opt-toc" type="checkbox" class="rounded text-indigo-600" />
                <span>Índice de pasos</span>
              </label>
            </div>

            <div class="flex items-center justify-between gap-2 text-xs">
              <label for="pdf-opt-layout" class="text-slate-500">Diseño de página:</label>
              <select id="pdf-opt-layout" class="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs">
                <option value="standard">Estándar (equilibrado)</option>
                <option value="detailed">Detallado (captura grande)</option>
                <option value="compact">Compacto (varios por hoja)</option>
              </select>
            </div>
          </div>

          <div id="pdf-destination-hint" class="text-xs px-3 py-2 rounded-xl bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-500/20">
            Se guardará en Descargas/GALB-PasoFacil/
          </div>
        </div>

        <div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
          <button id="btn-pdf-share" type="button" class="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 text-sm font-semibold cursor-pointer">
            ${icons.share}
            <span>Compartir PDF</span>
          </button>
          <button id="btn-pdf-save" type="button" class="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-sm font-semibold shadow-sm cursor-pointer">
            ${icons.download}
            <span>Guardar PDF</span>
          </button>
        </div>
      </div>
    </div>

    <!-- Toasts -->
    <div id="toast-container" class="fixed bottom-4 right-4 z-50 flex flex-col gap-2"></div>
  </div>
  `;
}
