import { uid } from '../utils/image';
import type { Project, Step, StepKind } from '../types';

/**
 * Exports an editable project backup as a `.stepsnap.json` file.
 */
export function exportProjectAsJson(project: Project): void {
  const slug =
    (project.title || 'manual')
      .toLowerCase()
      .replace(/[^a-z0-9áéíóúñ]+/gi, '-')
      .replace(/^-|-$/g, '') || 'manual';

  const blob = new Blob([JSON.stringify(project, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slug}.stepsnap.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Parses and validates a `.stepsnap.json` backup file, regenerating all
 * project/step/annotation IDs so imports never collide with existing data.
 */
export async function parseProjectBackupFile(file: File): Promise<Project> {
  const text = await file.text();
  const parsed = JSON.parse(text) as Partial<Project> | null;

  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.steps)) {
    throw new Error('El archivo no tiene el formato de respaldo válido.');
  }

  const sanitizedSteps: Step[] = parsed.steps
    .filter((s): s is Step => Boolean(s && typeof s === 'object' && typeof s.imageDataUrl === 'string'))
    .map((s, idx) => {
      const kind: StepKind | undefined =
        s.kind === 'tip' || s.kind === 'section' || s.kind === 'step' ? s.kind : undefined;
      return {
        id: uid('step'),
        kind,
        title: typeof s.title === 'string' ? s.title : `Paso ${idx + 1}`,
        description: typeof s.description === 'string' ? s.description : '',
        imageDataUrl: s.imageDataUrl,
        width: typeof s.width === 'number' && s.width > 0 ? s.width : 1280,
        height: typeof s.height === 'number' && s.height > 0 ? s.height : 720,
        annotations: Array.isArray(s.annotations)
          ? s.annotations.map((a) => ({ ...a, id: uid(a.type || 'ann') }))
          : [],
        crop: s.crop ? { ...s.crop } : undefined,
        sourceLabel: typeof s.sourceLabel === 'string' ? s.sourceLabel : undefined,
        createdAt: typeof s.createdAt === 'number' ? s.createdAt : Date.now(),
      };
    });

  return {
    id: uid('proj'),
    title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title : 'Manual Importado',
    subtitle: typeof parsed.subtitle === 'string' ? parsed.subtitle : '',
    author: typeof parsed.author === 'string' ? parsed.author : 'Soporte Técnico',
    appName:
      typeof parsed.appName === 'string' && parsed.appName.trim()
        ? parsed.appName.trim()
        : undefined,
    steps: sanitizedSteps,
    updatedAt: Date.now(),
  };
}
