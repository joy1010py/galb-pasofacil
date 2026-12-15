import type { Annotation, CropRect, Step } from '../types';

interface StepSnapshot {
  annotations: Annotation[];
  crop?: CropRect;
}

/**
 * Manages per-step undo and redo stacks for annotations and crop state.
 */
export class StepHistoryManager {
  private undoStack = new Map<string, string[]>();
  private redoStack = new Map<string, string[]>();
  private readonly maxHistory: number;

  constructor(maxHistory = 40) {
    this.maxHistory = maxHistory;
  }

  push(step: Step): void {
    const stack = this.undoStack.get(step.id) ?? [];
    stack.push(
      JSON.stringify({
        annotations: step.annotations,
        crop: step.crop,
      }),
    );
    if (stack.length > this.maxHistory) stack.shift();
    this.undoStack.set(step.id, stack);
    this.redoStack.set(step.id, []);
  }

  undo(step: Step): boolean {
    const stack = this.undoStack.get(step.id);
    if (!stack || stack.length === 0) return false;

    const rStack = this.redoStack.get(step.id) ?? [];
    rStack.push(
      JSON.stringify({
        annotations: step.annotations,
        crop: step.crop,
      }),
    );
    this.redoStack.set(step.id, rStack);

    const prev = JSON.parse(stack.pop()!) as StepSnapshot;
    step.annotations = prev.annotations;
    step.crop = prev.crop;
    return true;
  }

  redo(step: Step): boolean {
    const rStack = this.redoStack.get(step.id);
    if (!rStack || rStack.length === 0) return false;

    const uStack = this.undoStack.get(step.id) ?? [];
    uStack.push(
      JSON.stringify({
        annotations: step.annotations,
        crop: step.crop,
      }),
    );
    this.undoStack.set(step.id, uStack);

    const next = JSON.parse(rStack.pop()!) as StepSnapshot;
    step.annotations = next.annotations;
    step.crop = next.crop;
    return true;
  }

  deleteStep(stepId: string): void {
    this.undoStack.delete(stepId);
    this.redoStack.delete(stepId);
  }

  clear(): void {
    this.undoStack.clear();
    this.redoStack.clear();
  }
}
