import { describe, expect, it } from 'vitest';
import { StepHistoryManager } from '../editor/history';
import type { Step } from '../types';

function makeStep(id = 'step_1'): Step {
  return {
    id,
    title: 'Paso 1',
    description: '',
    imageDataUrl: 'data:image/jpeg;base64,abc',
    width: 1280,
    height: 720,
    annotations: [],
    createdAt: 1000,
  };
}

describe('StepHistoryManager', () => {
  it('pushes snapshots, undoes, and redoes annotations and crop', () => {
    const history = new StepHistoryManager(40);
    const step = makeStep();

    history.push(step);
    step.annotations.push({ id: 'pin_1', type: 'pin', x: 0.2, y: 0.3 });
    step.crop = { x: 0.1, y: 0.1, w: 0.8, h: 0.8 };

    expect(history.undo(step)).toBe(true);
    expect(step.annotations).toHaveLength(0);
    expect(step.crop).toBeUndefined();

    expect(history.redo(step)).toBe(true);
    expect(step.annotations).toHaveLength(1);
    expect(step.crop).toEqual({ x: 0.1, y: 0.1, w: 0.8, h: 0.8 });
  });

  it('clears redo stack when a new snapshot is pushed', () => {
    const history = new StepHistoryManager();
    const step = makeStep();

    history.push(step);
    step.annotations.push({ id: 'pin_1', type: 'pin', x: 0.5, y: 0.5 });

    expect(history.undo(step)).toBe(true);
    history.push(step);
    step.annotations.push({ id: 'pin_2', type: 'pin', x: 0.1, y: 0.1 });

    expect(history.redo(step)).toBe(false);
  });

  it('enforces maxHistory limit and supports deleteStep and clear', () => {
    const history = new StepHistoryManager(2);
    const step1 = makeStep('step_1');
    const step2 = makeStep('step_2');

    history.push(step1);
    step1.annotations.push({ id: 'p1', type: 'pin', x: 0.1, y: 0.1 });
    history.push(step1);
    step1.annotations.push({ id: 'p2', type: 'pin', x: 0.2, y: 0.2 });
    history.push(step1);
    step1.annotations.push({ id: 'p3', type: 'pin', x: 0.3, y: 0.3 });

    // Only 2 undo snapshots kept
    expect(history.undo(step1)).toBe(true);
    expect(step1.annotations).toHaveLength(2);
    expect(history.undo(step1)).toBe(true);
    expect(step1.annotations).toHaveLength(1);
    expect(history.undo(step1)).toBe(false);

    history.push(step2);
    history.deleteStep('step_2');
    expect(history.undo(step2)).toBe(false);

    history.push(step1);
    history.clear();
    expect(history.undo(step1)).toBe(false);
    expect(history.redo(step1)).toBe(false);
  });
});
