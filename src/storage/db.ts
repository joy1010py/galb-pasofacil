import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { uid } from '../utils/image';
import type { BrandConfig, Project } from '../types';

interface StepSnapDB extends DBSchema {
  projects: {
    key: string;
    value: Project;
  };
  settings: {
    key: string;
    value: BrandConfig;
  };
}

const DB_NAME = 'stepsnap-studio-db';
const DB_VERSION = 1;
const BRAND_KEY = 'brand-config';
const ACTIVE_PROJECT_KEY = 'stepsnap_active_project_id';

let dbPromise: Promise<IDBPDatabase<StepSnapDB>> | null = null;

function getDb(): Promise<IDBPDatabase<StepSnapDB>> {
  if (!dbPromise) {
    dbPromise = openDB<StepSnapDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('projects')) {
          db.createObjectStore('projects', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings');
        }
      },
    });
  }
  return dbPromise;
}

export function setActiveProjectId(id: string): void {
  localStorage.setItem(ACTIVE_PROJECT_KEY, id);
}

export async function listProjects(): Promise<Project[]> {
  const db = await getDb();
  const all = await db.getAll('projects');
  return all.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export async function createNewProject(
  title = 'Nuevo Manual Técnico',
  author = 'Soporte Técnico',
): Promise<Project> {
  const db = await getDb();
  const fresh: Project = {
    id: uid('proj'),
    title,
    subtitle: 'Guía paso a paso generada con GALB - PasoFácil',
    author,
    steps: [],
    updatedAt: Date.now(),
  };
  await db.put('projects', fresh);
  setActiveProjectId(fresh.id);
  return fresh;
}

export async function loadProject(id?: string): Promise<Project> {
  const db = await getDb();
  const targetId = id || localStorage.getItem(ACTIVE_PROJECT_KEY) || 'current-project';
  const existing = await db.get('projects', targetId);
  if (existing) {
    setActiveProjectId(existing.id);
    return existing;
  }

  const all = await listProjects();
  if (all.length > 0) {
    setActiveProjectId(all[0].id);
    return all[0];
  }

  return createNewProject('Manual de Procedimiento');
}

export async function saveProject(project: Project): Promise<void> {
  const db = await getDb();
  project.updatedAt = Date.now();
  await db.put('projects', project);
  setActiveProjectId(project.id);
}

export async function duplicateProjectById(sourceId: string): Promise<Project | null> {
  const db = await getDb();
  const src = await db.get('projects', sourceId);
  if (!src) return null;

  const copy: Project = {
    ...src,
    id: uid('proj'),
    title: `${src.title} (copia)`,
    steps: src.steps.map((s) => ({
      ...s,
      id: uid('step'),
      crop: s.crop ? { ...s.crop } : undefined,
      annotations: s.annotations.map((a) => ({ ...a, id: uid(a.type) })),
    })),
    updatedAt: Date.now(),
  };
  await db.put('projects', copy);
  setActiveProjectId(copy.id);
  return copy;
}

export async function deleteProjectById(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('projects', id);
  if (localStorage.getItem(ACTIVE_PROJECT_KEY) === id) {
    localStorage.removeItem(ACTIVE_PROJECT_KEY);
  }
}

export async function loadBrandConfig(): Promise<BrandConfig> {
  const db = await getDb();
  const saved = await db.get('settings', BRAND_KEY);
  if (saved) return saved;

  const lsLogo = localStorage.getItem('stepsnap_logo') || undefined;
  const fresh: BrandConfig = {
    author: 'Soporte Técnico',
    supportContact: 'soporte@empresa.com',
    logoDataUrl: lsLogo,
    accentColor: '#4f46e5',
    theme: 'dark',
  };
  await db.put('settings', fresh, BRAND_KEY);
  return fresh;
}

export async function saveBrandConfig(config: BrandConfig): Promise<void> {
  const db = await getDb();
  await db.put('settings', config, BRAND_KEY);
  if (config.logoDataUrl) {
    try {
      localStorage.setItem('stepsnap_logo', config.logoDataUrl);
    } catch {
      // Ignore quota errors in localStorage; IndexedDB holds the primary copy
    }
  } else {
    localStorage.removeItem('stepsnap_logo');
  }
}
