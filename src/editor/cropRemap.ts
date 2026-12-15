import type { Annotation, CropRect } from '../types';

/**
 * Remaps normalized annotation coordinates (0..1) from the current view
 * into a sub-crop rectangle, dropping items outside the crop area.
 */
export function remapAnnotationsToSubCrop(
  annotations: Annotation[],
  sub: CropRect,
): Annotation[] {
  const result: Annotation[] = [];
  const mapX = (x: number) => (x - sub.x) / sub.w;
  const mapY = (y: number) => (y - sub.y) / sub.h;

  for (const ann of annotations) {
    if (ann.type === 'pin' || ann.type === 'hand' || ann.type === 'text') {
      const nx = mapX(ann.x);
      const ny = mapY(ann.y);
      if (nx >= 0 && nx <= 1 && ny >= 0 && ny <= 1) {
        result.push({ ...ann, x: nx, y: ny });
      }
    } else if (ann.type === 'rect' || ann.type === 'blur') {
      const x1 = Math.max(0, mapX(ann.x));
      const y1 = Math.max(0, mapY(ann.y));
      const x2 = Math.min(1, mapX(ann.x + ann.w));
      const y2 = Math.min(1, mapY(ann.y + ann.h));
      if (x2 - x1 > 0.01 && y2 - y1 > 0.01) {
        result.push({ ...ann, x: x1, y: y1, w: x2 - x1, h: y2 - y1 });
      }
    } else if (ann.type === 'arrow') {
      const x1 = mapX(ann.x1);
      const y1 = mapY(ann.y1);
      const x2 = mapX(ann.x2);
      const y2 = mapY(ann.y2);
      const inBounds = (v: number) => v >= -0.25 && v <= 1.25;
      if (inBounds(x1) && inBounds(y1) && inBounds(x2) && inBounds(y2)) {
        result.push({
          ...ann,
          x1: Math.max(0, Math.min(1, x1)),
          y1: Math.max(0, Math.min(1, y1)),
          x2: Math.max(0, Math.min(1, x2)),
          y2: Math.max(0, Math.min(1, y2)),
        });
      }
    }
  }
  return result;
}

/**
 * Restores normalized annotation coordinates from a cropped view back
 * to the uncropped full-image coordinate space.
 */
export function unmapAnnotationsFromCrop(
  annotations: Annotation[],
  crop: CropRect,
): Annotation[] {
  return annotations.map((ann) => {
    if (ann.type === 'pin' || ann.type === 'hand' || ann.type === 'text') {
      return { ...ann, x: crop.x + ann.x * crop.w, y: crop.y + ann.y * crop.h };
    }
    if (ann.type === 'rect' || ann.type === 'blur') {
      return {
        ...ann,
        x: crop.x + ann.x * crop.w,
        y: crop.y + ann.y * crop.h,
        w: ann.w * crop.w,
        h: ann.h * crop.h,
      };
    }
    return {
      ...ann,
      x1: crop.x + ann.x1 * crop.w,
      y1: crop.y + ann.y1 * crop.h,
      x2: crop.x + ann.x2 * crop.w,
      y2: crop.y + ann.y2 * crop.h,
    };
  });
}
