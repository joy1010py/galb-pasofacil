import { renderStepToCanvas } from './canvasRenderer';
import { uid } from '../utils/image';
import type {
  Annotation,
  CropRect,
  EditorTool,
  Step,
  TextAnnotation,
} from '../types';

export interface StepEditorCallbacks {
  onAnnotationsChanged: () => void;
  onBeforeMutate: () => void;
  onPinPlaced: (x: number, y: number, pinId: string) => void;
  onTextRequested: (x: number, y: number) => void;
  onEditTextRequested: (annotation: TextAnnotation) => void;
  onSelectionChanged: (annotation: Annotation | null) => void;
  onPendingCropChanged: (crop: CropRect | null) => void;
  onZoomSelection: (rect: CropRect) => void;
}

export class StepCanvasController {
  private canvas: HTMLCanvasElement;
  private step: Step | null = null;
  private stepNumber = 1;
  private tool: EditorTool = 'select';
  private activeColor = '#f43f5e';
  private callbacks: StepEditorCallbacks;

  private selectedAnnotationId: string | null = null;
  private isDragging = false;
  private draggingAnnotationId: string | null = null;
  private dragMutated = false;
  private startX = 0;
  private startY = 0;
  private lastDragX = 0;
  private lastDragY = 0;
  private draftAnnotation: Annotation | undefined;
  private pendingCrop: CropRect | null = null;
  private pendingZoom: CropRect | null = null;
  private pendingTap: {
    x: number;
    y: number;
    clientX: number;
    clientY: number;
    pointerId: number;
  } | null = null;

  constructor(canvas: HTMLCanvasElement, callbacks: StepEditorCallbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.setTool(this.tool);
    this.bindEvents();
  }

  setColor(color: string): void {
    this.activeColor = color;
    const selected = this.getSelectedAnnotation();
    if (selected && 'color' in selected) {
      this.callbacks.onBeforeMutate();
      selected.color = color;
      this.callbacks.onAnnotationsChanged();
      void this.render();
    }
  }

  setTool(tool: EditorTool): void {
    this.tool = tool;
    if (tool !== 'crop' && this.pendingCrop) {
      this.pendingCrop = null;
      this.callbacks.onPendingCropChanged(null);
      void this.render();
    }
    this.pendingZoom = null;
    if (tool !== 'select' && this.selectedAnnotationId) {
      this.selectedAnnotationId = null;
      this.callbacks.onSelectionChanged(null);
      void this.render();
    }
    this.canvas.style.cursor =
      tool === 'zoom' ? 'zoom-in' : tool === 'select' ? 'default' : 'crosshair';
    this.canvas.style.touchAction = tool === 'select' ? 'pan-x pan-y' : 'none';
  }

  async setStep(step: Step | null, stepNumber: number): Promise<void> {
    this.step = step;
    this.stepNumber = stepNumber;
    this.pendingCrop = null;
    this.draftAnnotation = undefined;
    this.selectedAnnotationId = null;
    this.draggingAnnotationId = null;
    this.callbacks.onSelectionChanged(null);
    this.callbacks.onPendingCropChanged(null);
    await this.render();
  }

  getSelectedAnnotation(): Annotation | null {
    if (!this.step || !this.selectedAnnotationId) return null;
    return (
      this.step.annotations.find((a) => a.id === this.selectedAnnotationId) ?? null
    );
  }

  clearSelection(): void {
    if (!this.selectedAnnotationId) return;
    this.selectedAnnotationId = null;
    this.callbacks.onSelectionChanged(null);
    void this.render();
  }

  deleteSelectedAnnotation(): boolean {
    if (!this.step || !this.selectedAnnotationId) return false;
    const idx = this.step.annotations.findIndex(
      (a) => a.id === this.selectedAnnotationId,
    );
    if (idx < 0) return false;
    this.callbacks.onBeforeMutate();
    this.step.annotations.splice(idx, 1);
    this.selectedAnnotationId = null;
    this.callbacks.onSelectionChanged(null);
    this.callbacks.onAnnotationsChanged();
    void this.render();
    return true;
  }

  getPendingCrop(): CropRect | null {
    return this.pendingCrop;
  }

  clearPendingCrop(): void {
    this.pendingCrop = null;
    this.callbacks.onPendingCropChanged(null);
    void this.render();
  }

  async render(): Promise<void> {
    if (!this.step) {
      const ctx = this.canvas.getContext('2d');
      ctx?.clearRect(0, 0, this.canvas.width, this.canvas.height);
      return;
    }
    await renderStepToCanvas(this.step, this.canvas, this.stepNumber, {
      draftAnnotation: this.draftAnnotation,
      pendingCrop: this.pendingCrop ?? undefined,
      pendingZoom: this.pendingZoom ?? undefined,
      selectedAnnotationId: this.selectedAnnotationId,
    });
  }

  private getNormalizedCoords(e: PointerEvent | MouseEvent): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    return { x, y };
  }

  private distToSegment(
    px: number,
    py: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
  ): number {
    const l2 = (x2 - x1) ** 2 + (y2 - y1) ** 2;
    if (l2 === 0) return Math.hypot(px - x1, py - y1);
    let t = ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / l2;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (x1 + t * (x2 - x1)), py - (y1 + t * (y2 - y1)));
  }

  private findAnnotationAt(x: number, y: number): Annotation | null {
    if (!this.step) return null;
    for (let i = this.step.annotations.length - 1; i >= 0; i--) {
      const ann = this.step.annotations[i];
      if (ann.type === 'pin' || ann.type === 'hand') {
        if (Math.hypot(x - ann.x, y - ann.y) < 0.045) return ann;
      } else if (ann.type === 'text') {
        const lineCount = Math.max(1, ann.text.split('\n').length);
        const approxW = Math.min(0.45, Math.max(0.08, ann.text.length * 0.012));
        const approxH = Math.min(0.3, 0.045 * lineCount);
        if (
          x >= ann.x - 0.015 &&
          x <= ann.x + approxW &&
          y >= ann.y - 0.015 &&
          y <= ann.y + approxH
        ) {
          return ann;
        }
      } else if (ann.type === 'rect' || ann.type === 'blur') {
        if (
          x >= ann.x - 0.01 &&
          x <= ann.x + ann.w + 0.01 &&
          y >= ann.y - 0.01 &&
          y <= ann.y + ann.h + 0.01
        ) {
          return ann;
        }
      } else if (ann.type === 'arrow') {
        if (this.distToSegment(x, y, ann.x1, ann.y1, ann.x2, ann.y2) < 0.03) {
          return ann;
        }
      }
    }
    return null;
  }

  private moveAnnotationBy(ann: Annotation, dx: number, dy: number): void {
    if (ann.type === 'pin' || ann.type === 'hand' || ann.type === 'text') {
      ann.x = Math.max(0, Math.min(1, ann.x + dx));
      ann.y = Math.max(0, Math.min(1, ann.y + dy));
    } else if (ann.type === 'rect' || ann.type === 'blur') {
      ann.x = Math.max(0, Math.min(1 - ann.w, ann.x + dx));
      ann.y = Math.max(0, Math.min(1 - ann.h, ann.y + dy));
    } else if (ann.type === 'arrow') {
      ann.x1 = Math.max(0, Math.min(1, ann.x1 + dx));
      ann.y1 = Math.max(0, Math.min(1, ann.y1 + dy));
      ann.x2 = Math.max(0, Math.min(1, ann.x2 + dx));
      ann.y2 = Math.max(0, Math.min(1, ann.y2 + dy));
    }
  }

  private bindEvents(): void {
    this.canvas.addEventListener('dblclick', (e) => {
      if (!this.step) return;
      const { x, y } = this.getNormalizedCoords(e);
      const hit = this.findAnnotationAt(x, y);
      if (hit && hit.type === 'text') {
        this.selectedAnnotationId = hit.id;
        this.callbacks.onSelectionChanged(hit);
        void this.render();
        this.callbacks.onEditTextRequested(hit);
      }
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.step) return;
      const { x, y } = this.getNormalizedCoords(e);

      if (this.tool === 'select') {
        const hit = this.findAnnotationAt(x, y);
        this.selectedAnnotationId = hit ? hit.id : null;
        this.callbacks.onSelectionChanged(hit);
        if (hit) {
          e.preventDefault();
          this.canvas.setPointerCapture(e.pointerId);
          this.isDragging = true;
          this.draggingAnnotationId = hit.id;
          this.dragMutated = false;
          this.lastDragX = x;
          this.lastDragY = y;
        }
        void this.render();
        return;
      }

      e.preventDefault();
      this.canvas.setPointerCapture(e.pointerId);

      if (this.tool === 'text') {
        this.callbacks.onTextRequested(x, y);
        return;
      }

      if (this.tool === 'pin' || this.tool === 'hand') {
        this.pendingTap = {
          x,
          y,
          clientX: e.clientX,
          clientY: e.clientY,
          pointerId: e.pointerId,
        };
        return;
      }

      this.isDragging = true;
      this.draggingAnnotationId = null;
      this.startX = x;
      this.startY = y;
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (this.pendingTap && this.pendingTap.pointerId === e.pointerId) {
        if (
          Math.hypot(
            e.clientX - this.pendingTap.clientX,
            e.clientY - this.pendingTap.clientY,
          ) > 10
        ) {
          this.pendingTap = null;
        }
        return;
      }
      if (!this.isDragging || !this.step) return;
      const { x, y } = this.getNormalizedCoords(e);

      if (this.tool === 'select' && this.draggingAnnotationId) {
        const dx = x - this.lastDragX;
        const dy = y - this.lastDragY;
        if (Math.abs(dx) > 0.001 || Math.abs(dy) > 0.001) {
          const target = this.step.annotations.find(
            (a) => a.id === this.draggingAnnotationId,
          );
          if (target) {
            if (!this.dragMutated) {
              this.callbacks.onBeforeMutate();
              this.dragMutated = true;
            }
            this.moveAnnotationBy(target, dx, dy);
            this.lastDragX = x;
            this.lastDragY = y;
            void this.render();
          }
        }
        return;
      }

      if (this.tool === 'arrow') {
        this.draftAnnotation = {
          id: 'draft',
          type: 'arrow',
          x1: this.startX,
          y1: this.startY,
          x2: x,
          y2: y,
          color: this.activeColor,
        };
      } else if (this.tool === 'rect') {
        this.draftAnnotation = {
          id: 'draft',
          type: 'rect',
          x: Math.min(this.startX, x),
          y: Math.min(this.startY, y),
          w: Math.abs(x - this.startX),
          h: Math.abs(y - this.startY),
          color: this.activeColor,
        };
      } else if (this.tool === 'blur') {
        this.draftAnnotation = {
          id: 'draft',
          type: 'blur',
          x: Math.min(this.startX, x),
          y: Math.min(this.startY, y),
          w: Math.abs(x - this.startX),
          h: Math.abs(y - this.startY),
        };
      } else if (this.tool === 'crop') {
        this.pendingCrop = {
          x: Math.min(this.startX, x),
          y: Math.min(this.startY, y),
          w: Math.abs(x - this.startX),
          h: Math.abs(y - this.startY),
        };
      } else if (this.tool === 'zoom') {
        this.pendingZoom = {
          x: Math.min(this.startX, x),
          y: Math.min(this.startY, y),
          w: Math.abs(x - this.startX),
          h: Math.abs(y - this.startY),
        };
      }

      void this.render();
    });

    const finishDrag = (e: PointerEvent) => {
      try {
        this.canvas.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }

      if (this.pendingTap && this.pendingTap.pointerId === e.pointerId) {
        const tap = this.pendingTap;
        this.pendingTap = null;
        if (
          e.type === 'pointerup' &&
          this.step &&
          (this.tool === 'pin' || this.tool === 'hand')
        ) {
          this.callbacks.onBeforeMutate();
          const annId = uid(this.tool);
          this.step.annotations.push({
            id: annId,
            type: this.tool,
            x: tap.x,
            y: tap.y,
            color:
              this.tool === 'hand' && this.activeColor === '#f43f5e'
                ? '#ffffff'
                : this.activeColor,
          });
          void this.render();
          this.callbacks.onAnnotationsChanged();
          this.callbacks.onPinPlaced(tap.x, tap.y, annId);
        }
        return;
      }

      if (!this.isDragging || !this.step) return;
      this.isDragging = false;

      if (this.tool === 'select') {
        if (this.dragMutated) {
          this.callbacks.onAnnotationsChanged();
        }
        this.draggingAnnotationId = null;
        this.dragMutated = false;
        return;
      }

      const { x, y } = this.getNormalizedCoords(e);
      const dx = Math.abs(x - this.startX);
      const dy = Math.abs(y - this.startY);

      if (this.tool === 'zoom') {
        const zoomRect =
          dx > 0.02 && dy > 0.02
            ? {
                x: Math.min(this.startX, x),
                y: Math.min(this.startY, y),
                w: dx,
                h: dy,
              }
            : null;
        this.pendingZoom = null;
        void this.render();
        if (zoomRect) {
          this.callbacks.onZoomSelection(zoomRect);
        }
        return;
      }

      if (this.tool === 'crop') {
        if (dx > 0.04 && dy > 0.04) {
          this.pendingCrop = {
            x: Math.min(this.startX, x),
            y: Math.min(this.startY, y),
            w: dx,
            h: dy,
          };
          this.callbacks.onPendingCropChanged(this.pendingCrop);
        } else {
          this.pendingCrop = null;
          this.callbacks.onPendingCropChanged(null);
        }
        void this.render();
        return;
      }

      if (this.draftAnnotation && (dx > 0.015 || dy > 0.015)) {
        this.callbacks.onBeforeMutate();
        this.step.annotations.push({
          ...this.draftAnnotation,
          id: uid(this.draftAnnotation.type),
        });
        this.callbacks.onAnnotationsChanged();
      }
      this.draftAnnotation = undefined;
      void this.render();
    };

    this.canvas.addEventListener('pointerup', finishDrag);
    this.canvas.addEventListener('pointercancel', finishDrag);
  }
}
