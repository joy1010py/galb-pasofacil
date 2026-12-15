// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { SceneChangeDetector } from '../capture/sceneDetector';

function createMockFrameBuffer(lumaValue: number, width = 160, height = 90): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = lumaValue;
    data[i + 1] = lumaValue;
    data[i + 2] = lumaValue;
    data[i + 3] = 255;
  }
  return data;
}

describe('SceneChangeDetector', () => {
  let currentBuffer: Uint8ClampedArray;

  beforeEach(() => {
    currentBuffer = createMockFrameBuffer(100);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
      return {
        drawImage: vi.fn(),
        getImageData: () => ({ data: currentBuffer }),
      } as unknown as CanvasRenderingContext2D;
    });
  });

  it('returns 100 on the first frame and 0 on an identical frame', () => {
    const detector = new SceneChangeDetector();
    const source = document.createElement('canvas');

    expect(detector.computeDifference(source)).toBe(100);
    expect(detector.computeDifference(source)).toBe(0);
  });

  it('computes exact percentage of changed pixels above threshold', () => {
    const detector = new SceneChangeDetector();
    const source = document.createElement('canvas');

    detector.computeDifference(source); // baseline: luma 100

    // Change half of the pixels by +50 (above pixelThreshold=22)
    const next = createMockFrameBuffer(100);
    const halfBytes = (160 * 90 * 4) / 2;
    for (let i = 0; i < halfBytes; i += 4) {
      next[i] = 150;
      next[i + 1] = 150;
      next[i + 2] = 150;
    }
    currentBuffer = next;

    const diff = detector.computeDifference(source);
    expect(diff).toBeCloseTo(50, 1);
  });

  it('resets baseline when reset() is called', () => {
    const detector = new SceneChangeDetector();
    const source = document.createElement('canvas');

    expect(detector.computeDifference(source)).toBe(100);
    expect(detector.computeDifference(source)).toBe(0);

    detector.reset();
    expect(detector.computeDifference(source)).toBe(100);
  });
});
