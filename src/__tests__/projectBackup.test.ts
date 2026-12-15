// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { parseProjectBackupFile } from '../storage/projectBackup';

function makeJsonFile(content: string, name = 'manual.stepsnap.json'): File {
  return {
    name,
    type: 'application/json',
    text: async () => content,
  } as unknown as File;
}

describe('parseProjectBackupFile', () => {
  it('parses a valid backup and regenerates all IDs without collisions', async () => {
    const original = {
      id: 'proj_old',
      title: 'Manual de Prueba',
      subtitle: 'Subtítulo',
      author: 'Ana',
      updatedAt: 1000,
      steps: [
        {
          id: 'step_old',
          title: 'Paso 1',
          description: 'Haz clic en Guardar',
          imageDataUrl: 'data:image/jpeg;base64,abc',
          width: 1280,
          height: 720,
          annotations: [{ id: 'pin_old', type: 'pin', x: 0.5, y: 0.5 }],
          createdAt: 1000,
        },
      ],
    };

    const parsed = await parseProjectBackupFile(makeJsonFile(JSON.stringify(original)));

    expect(parsed.id).not.toBe('proj_old');
    expect(parsed.title).toBe('Manual de Prueba');
    expect(parsed.steps).toHaveLength(1);
    expect(parsed.steps[0].id).not.toBe('step_old');
    expect(parsed.steps[0].annotations[0].id).not.toBe('pin_old');
  });

  it('filters out malformed steps without imageDataUrl', async () => {
    const payload = {
      title: 'Parcial',
      steps: [
        { title: 'Invalido' },
        { imageDataUrl: 'data:image/jpeg;base64,ok', annotations: [] },
      ],
    };

    const parsed = await parseProjectBackupFile(makeJsonFile(JSON.stringify(payload)));
    expect(parsed.steps).toHaveLength(1);
    expect(parsed.steps[0].title).toBe('Paso 1');
  });

  it('throws on invalid JSON or missing steps array', async () => {
    await expect(
      parseProjectBackupFile(makeJsonFile('{"title":"sin pasos"}')),
    ).rejects.toThrow();
    await expect(parseProjectBackupFile(makeJsonFile('not-json'))).rejects.toThrow();
  });
});
