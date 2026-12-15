import { describe, expect, it } from 'vitest';
import {
  remapAnnotationsToSubCrop,
  unmapAnnotationsFromCrop,
} from '../editor/cropRemap';
import type { Annotation, CropRect } from '../types';

describe('cropRemap', () => {
  const subCrop: CropRect = { x: 0.2, y: 0.2, w: 0.5, h: 0.5 };

  it('remaps point, box, and arrow annotations into sub-crop and drops out-of-bounds items', () => {
    const annotations: Annotation[] = [
      { id: 'pin_in', type: 'pin', x: 0.45, y: 0.45 },
      { id: 'hand_out', type: 'hand', x: 0.1, y: 0.1 },
      { id: 'text_in', type: 'text', x: 0.2, y: 0.7, text: 'Hola' },
      { id: 'rect_clip', type: 'rect', x: 0.1, y: 0.3, w: 0.3, h: 0.2 },
      { id: 'blur_out', type: 'blur', x: 0.8, y: 0.8, w: 0.1, h: 0.1 },
      { id: 'arrow_in', type: 'arrow', x1: 0.3, y1: 0.3, x2: 0.6, y2: 0.6 },
      { id: 'arrow_far', type: 'arrow', x1: 0.0, y1: 0.0, x2: 0.05, y2: 0.05 },
    ];

    const remapped = remapAnnotationsToSubCrop(annotations, subCrop);
    expect(remapped.map((a) => a.id)).toEqual([
      'pin_in',
      'text_in',
      'rect_clip',
      'arrow_in',
    ]);

    const pin = remapped[0];
    expect(pin.type === 'pin' && pin.x).toBeCloseTo(0.5, 5);
    expect(pin.type === 'pin' && pin.y).toBeCloseTo(0.5, 5);

    const rect = remapped[2];
    if (rect.type === 'rect') {
      expect(rect.x).toBeCloseTo(0, 5);
      expect(rect.y).toBeCloseTo(0.2, 5);
      expect(rect.w).toBeCloseTo(0.4, 5);
      expect(rect.h).toBeCloseTo(0.4, 5);
    }
  });

  it('preserves coordinates across remap + unmap round-trip for in-bounds annotations', () => {
    const original: Annotation[] = [
      { id: 'p1', type: 'pin', x: 0.4, y: 0.5 },
      { id: 'r1', type: 'blur', x: 0.25, y: 0.3, w: 0.2, h: 0.25 },
      { id: 'a1', type: 'arrow', x1: 0.3, y1: 0.4, x2: 0.55, y2: 0.6 },
    ];

    const remapped = remapAnnotationsToSubCrop(original, subCrop);
    const restored = unmapAnnotationsFromCrop(remapped, subCrop);

    expect(restored).toHaveLength(3);
    expect(restored[0]).toMatchObject({ id: 'p1', type: 'pin' });
    if (restored[0].type === 'pin') {
      expect(restored[0].x).toBeCloseTo(0.4, 5);
      expect(restored[0].y).toBeCloseTo(0.5, 5);
    }
    expect(restored[1]).toMatchObject({ id: 'r1', type: 'blur' });
    if (restored[1].type === 'blur') {
      expect(restored[1].x).toBeCloseTo(0.25, 5);
      expect(restored[1].y).toBeCloseTo(0.3, 5);
      expect(restored[1].w).toBeCloseTo(0.2, 5);
      expect(restored[1].h).toBeCloseTo(0.25, 5);
    }
    expect(restored[2]).toMatchObject({ id: 'a1', type: 'arrow' });
    if (restored[2].type === 'arrow') {
      expect(restored[2].x1).toBeCloseTo(0.3, 5);
      expect(restored[2].y1).toBeCloseTo(0.4, 5);
      expect(restored[2].x2).toBeCloseTo(0.55, 5);
      expect(restored[2].y2).toBeCloseTo(0.6, 5);
    }
  });
});
