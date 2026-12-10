import { DEFAULT_PREFERENCES, DEFAULT_PROJECT_LAYOUT } from '../data/defaultWorkspace';
import type {
  AppPreferences,
  Chapter,
  NoteNode,
  ProjectConfigFile,
  ProjectData,
  ProjectLayoutConfig,
  ProjectSummary,
} from '../types/workspace';

const PREFS_KEY = 'folio-preferences-v2';
const LEGACY_PREFS_KEY = 'folio-preferences-v1';
const LEGACY_RECENT_KEY = 'folio-recent-projects-v1';
const RECENT_KEY = 'folio-recent-projects-v2';
const PROJECT_DATA_PREFIX = 'folio-project-data-v1:';
const LEGACY_V2_KEY = 'folio-studio-workspace-v2';
const REMOVED_STARTER_ID = 'project-glass-observatory';
const PROJECT_CONFIG_FILENAME = '.folio.json';

// IndexedDB store for browser FileSystemDirectoryHandle persistence
const IDB_NAME = 'folio-fs-handles';
const IDB_STORE = 'handles';

export type ProjectOpenResult =
  | { ok: true; project: ProjectData }
  | { ok: false; canceled?: boolean; error?: string };

export function isElectron(): boolean {
  return typeof window !== 'undefined' && Boolean(window.electronFS);
}

export function canUseDirectoryPicker(): boolean {
  if (typeof window === 'undefined') return false;
  if (isElectron()) return false;
  if (typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker !== 'function') {
    return false;
  }
  try {
    return window.self === window.top;
  } catch {
    return false;
  }
}

export function loadPreferences(): AppPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) {
      return { ...DEFAULT_PREFERENCES, ...(JSON.parse(raw) as Partial<AppPreferences>) };
    }
    const legacyPrefs = localStorage.getItem(LEGACY_PREFS_KEY);
    if (legacyPrefs) {
      const parsed = JSON.parse(legacyPrefs) as Partial<AppPreferences>;
      return {
        vimEnabled: parsed.vimEnabled ?? true,
        theme: 'dark',
        notesTreeOpen: parsed.notesTreeOpen ?? true,
      };
    }
    const legacy = localStorage.getItem(LEGACY_V2_KEY);
    if (legacy) {
      const parsed = JSON.parse(legacy) as Partial<AppPreferences>;
      return {
        vimEnabled: parsed.vimEnabled ?? true,
        theme: 'dark',
        notesTreeOpen: parsed.notesTreeOpen ?? true,
      };
    }
  } catch {
    // ignore
  }
  return DEFAULT_PREFERENCES;
}

export function savePreferences(prefs: AppPreferences): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

export function loadRecentProjects(): ProjectSummary[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ProjectSummary[];
      if (Array.isArray(parsed)) {
        return [...parsed]
          .filter((p) => p.id !== REMOVED_STARTER_ID)
          .sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
      }
    }

    // Migrate user-created projects from v1 recent list (excluding the old seeded starter)
    const legacyRaw = localStorage.getItem(LEGACY_RECENT_KEY);
    if (legacyRaw) {
      const parsed = JSON.parse(legacyRaw) as ProjectSummary[];
      if (Array.isArray(parsed)) {
        const filtered = parsed
          .filter((p) => p.id !== REMOVED_STARTER_ID)
          .sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
        saveRecentProjects(filtered);
        return filtered;
      }
    }
  } catch {
    // ignore
  }
  return [];
}

export function saveRecentProjects(list: ProjectSummary[]): ProjectSummary[] {
  const sorted = [...list]
    .filter((p) => p.id !== REMOVED_STARTER_ID)
    .sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(sorted));
  } catch {
    // ignore
  }
  return sorted;
}

export function recordRecentProject(summary: ProjectSummary): ProjectSummary[] {
  const existing = loadRecentProjects().filter((p) => p.id !== summary.id);
  const updated: ProjectSummary = { ...summary, lastOpenedAt: Date.now() };
  return saveRecentProjects([updated, ...existing].slice(0, 20));
}

export function removeRecentProject(id: string): ProjectSummary[] {
  const remaining = loadRecentProjects().filter((p) => p.id !== id);
  return saveRecentProjects(remaining);
}

export function saveBrowserProjectData(project: ProjectData): void {
  try {
    const toSave = project.layout
      ? project
      : { ...project, layout: loadBrowserProjectData(project.summary.id)?.layout };
    localStorage.setItem(`${PROJECT_DATA_PREFIX}${project.summary.id}`, JSON.stringify(toSave));
  } catch {
    // ignore
  }
}

export function loadBrowserProjectData(id: string): ProjectData | null {
  try {
    const raw = localStorage.getItem(`${PROJECT_DATA_PREFIX}${id}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ProjectData;
    if (!parsed.chapters || !Array.isArray(parsed.chapters)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function sanitizeFileName(name: string, fallback = 'Untitled'): string {
  const cleaned = name.replace(/[<>:"/\\|?*]/g, '').trim();
  return cleaned || fallback;
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

export function normalizeProjectLayout(
  raw: Partial<ProjectLayoutConfig> | null | undefined,
  fallbackNotesTreeOpen = DEFAULT_PROJECT_LAYOUT.notesTreeOpen
): ProjectLayoutConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  const previewHidden = Boolean(src.previewHidden);
  let notesHidden = Boolean(src.notesHidden);
  if (previewHidden && notesHidden) {
    notesHidden = false;
  }

  return {
    leftWidthPct: clampNumber(src.leftWidthPct, 28, 72, DEFAULT_PROJECT_LAYOUT.leftWidthPct),
    topRightHeightPct: clampNumber(
      src.topRightHeightPct,
      22,
      78,
      DEFAULT_PROJECT_LAYOUT.topRightHeightPct
    ),
    previewHidden,
    notesHidden,
    notesTreeOpen:
      typeof src.notesTreeOpen === 'boolean' ? src.notesTreeOpen : fallbackNotesTreeOpen,
  };
}

export function normalizeProjectConfig(
  raw: unknown,
  fallbackNotesTreeOpen = DEFAULT_PROJECT_LAYOUT.notesTreeOpen
): ProjectConfigFile {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const layout = normalizeProjectLayout(
    src.layout as Partial<ProjectLayoutConfig> | undefined,
    fallbackNotesTreeOpen
  );

  const collapsedNoteFolders = Array.isArray(src.collapsedNoteFolders)
    ? Array.from(
        new Set(
          src.collapsedNoteFolders.filter(
            (item): item is string => typeof item === 'string' && item.trim().length > 0
          )
        )
      )
    : [];

  const normalized: ProjectConfigFile = {
    version: 1,
    activeChapterFile:
      typeof src.activeChapterFile === 'string' && src.activeChapterFile.length > 0
        ? src.activeChapterFile
        : null,
    activeNoteRelPath:
      typeof src.activeNoteRelPath === 'string' && src.activeNoteRelPath.length > 0
        ? src.activeNoteRelPath
        : null,
    collapsedNoteFolders,
    layout,
  };

  if (typeof src.authorName === 'string' && src.authorName.trim().length > 0) {
    normalized.authorName = src.authorName.trim();
  }

  return normalized;
}

export function buildProjectConfig(
  project: ProjectData,
  layout: ProjectLayoutConfig
): ProjectConfigFile {
  const activeChapter =
    project.chapters.find((c) => c.id === project.activeChapterId) || project.chapters[0] || null;
  const activeNote = project.activeNoteId
    ? project.notes.find((n) => n.id === project.activeNoteId && n.type === 'note') || null
    : null;
  const collapsedNoteFolders = project.notes
    .filter((n) => n.type === 'folder' && n.expanded === false)
    .map((n) => n.relPath);

  const config: ProjectConfigFile = {
    version: 1,
    activeChapterFile: activeChapter ? activeChapter.fileName : null,
    activeNoteRelPath: activeNote ? activeNote.relPath : null,
    collapsedNoteFolders,
    layout: normalizeProjectLayout(layout),
  };

  const trimmedAuthor = project.summary.authorName.trim();
  if (trimmedAuthor) {
    config.authorName = trimmedAuthor;
  }

  return config;
}

function applyProjectConfig(
  chapters: Chapter[],
  notes: NoteNode[],
  config: ProjectConfigFile | null
): {
  activeChapterId: string;
  activeNoteId: string | null;
  notes: NoteNode[];
  layout?: ProjectLayoutConfig;
  authorName: string;
} {
  const collapsedSet = new Set(config?.collapsedNoteFolders || []);
  const hydratedNotes = notes.map((node) =>
    node.type === 'folder' ? { ...node, expanded: !collapsedSet.has(node.relPath) } : node
  );

  const matchedChapter = config?.activeChapterFile
    ? chapters.find((c) => c.fileName === config.activeChapterFile)
    : null;
  const firstNote = hydratedNotes.find((n) => n.type === 'note') || null;
  const matchedNote = config?.activeNoteRelPath
    ? hydratedNotes.find((n) => n.type === 'note' && n.relPath === config.activeNoteRelPath)
    : null;

  return {
    activeChapterId: matchedChapter ? matchedChapter.id : chapters[0].id,
    activeNoteId: matchedNote ? matchedNote.id : firstNote ? firstNote.id : null,
    notes: hydratedNotes,
    ...(config ? { layout: config.layout } : {}),
    authorName: config?.authorName || '',
  };
}

// --- IndexedDB helpers for FileSystemDirectoryHandle ---
function openHandleDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(IDB_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function storeDirHandle(id: string, handle: FileSystemDirectoryHandle): Promise<void> {
  try {
    const db = await openHandleDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(handle, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

async function loadDirHandle(id: string): Promise<FileSystemDirectoryHandle | null> {
  try {
    const db = await openHandleDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(id);
      req.onsuccess = () => resolve((req.result as FileSystemDirectoryHandle) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

const activeBrowserDirHandles = new Map<string, FileSystemDirectoryHandle>();

async function readNotesFromFsAccess(
  dirHandle: FileSystemDirectoryHandle,
  prefix: string,
  parentId: string | null
): Promise<NoteNode[]> {
  const nodes: NoteNode[] = [];
  const entries = (dirHandle as unknown as {
    values: () => AsyncIterable<FileSystemHandle>;
  }).values();

  for await (const handle of entries) {
    if (handle.name.startsWith('.')) continue;
    const relPath = prefix ? `${prefix}/${handle.name}` : handle.name;
    if (handle.kind === 'directory') {
      const folderId = `folder:${relPath}`;
      nodes.push({
        id: folderId,
        parentId,
        name: handle.name,
        type: 'folder',
        relPath,
        expanded: true,
        updatedAt: Date.now(),
      });
      const nested = await readNotesFromFsAccess(
        handle as FileSystemDirectoryHandle,
        relPath,
        folderId
      );
      nodes.push(...nested);
    } else if (handle.kind === 'file' && handle.name.toLowerCase().endsWith('.md')) {
      const file = await (handle as FileSystemFileHandle).getFile();
      const content = await file.text();
      nodes.push({
        id: `note:${relPath}`,
        parentId,
        name: handle.name,
        type: 'note',
        relPath,
        content,
        updatedAt: file.lastModified,
      });
    }
  }
  return nodes;
}

async function loadProjectFromFsAccessHandle(
  rootHandle: FileSystemDirectoryHandle,
  existingId?: string
): Promise<ProjectOpenResult> {
  let chaptersHandle: FileSystemDirectoryHandle;
  let notesHandle: FileSystemDirectoryHandle;
  let hasChapters = false;
  let hasNotes = false;

  try {
    chaptersHandle = await rootHandle.getDirectoryHandle('Chapters');
    hasChapters = true;
  } catch {
    chaptersHandle = undefined as unknown as FileSystemDirectoryHandle;
  }

  try {
    notesHandle = await rootHandle.getDirectoryHandle('Notes');
    hasNotes = true;
  } catch {
    notesHandle = undefined as unknown as FileSystemDirectoryHandle;
  }

  if (!hasChapters || !hasNotes) {
    const missing: string[] = [];
    if (!hasChapters) missing.push('"Chapters"');
    if (!hasNotes) missing.push('"Notes"');
    return {
      ok: false,
      error: `Invalid project folder "${rootHandle.name}": missing required ${missing.join(
        ' and '
      )} ${missing.length > 1 ? 'subdirectories' : 'subdirectory'}.`,
    };
  }

  const chapters: Chapter[] = [];
  const chapEntries = (chaptersHandle as unknown as {
    values: () => AsyncIterable<FileSystemHandle>;
  }).values();

  for await (const handle of chapEntries) {
    if (handle.kind === 'file' && handle.name.toLowerCase().endsWith('.md')) {
      const file = await (handle as FileSystemFileHandle).getFile();
      const content = await file.text();
      chapters.push({
        id: `chap:${handle.name}`,
        title: handle.name.replace(/\.md$/i, ''),
        fileName: handle.name,
        content,
        updatedAt: file.lastModified,
      });
    }
  }

  chapters.sort((a, b) => a.fileName.localeCompare(b.fileName, undefined, { numeric: true }));

  if (chapters.length === 0) {
    const fileHandle = await chaptersHandle.getFileHandle('Chapter 1.md', { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write('# Chapter 1\n\n');
    await writable.close();
    chapters.push({
      id: 'chap:Chapter 1.md',
      title: 'Chapter 1',
      fileName: 'Chapter 1.md',
      content: '# Chapter 1\n\n',
      updatedAt: Date.now(),
    });
  }

  const rawNotes = await readNotesFromFsAccess(notesHandle, '', null);
  let savedConfig: ProjectConfigFile | null = null;
  try {
    const configHandle = await rootHandle.getFileHandle(PROJECT_CONFIG_FILENAME);
    const configFile = await configHandle.getFile();
    savedConfig = normalizeProjectConfig(
      JSON.parse(await configFile.text()),
      loadPreferences().notesTreeOpen
    );
  } catch {
    savedConfig = null;
  }

  const applied = applyProjectConfig(chapters, rawNotes, savedConfig);
  const id = existingId || `fs:${rootHandle.name}:${Date.now()}`;

  activeBrowserDirHandles.set(id, rootHandle);
  await storeDirHandle(id, rootHandle);

  return {
    ok: true,
    project: {
      summary: {
        id,
        name: rootHandle.name,
        authorName: applied.authorName,
        source: 'fs-access',
        path: `Local folder: ${rootHandle.name}`,
        lastOpenedAt: Date.now(),
      },
      chapters,
      activeChapterId: applied.activeChapterId,
      notes: applied.notes,
      activeNoteId: applied.activeNoteId,
      layout: applied.layout,
    },
  };
}

/**
 * Validates and loads a project from a browser <input type="file" webkitdirectory> FileList.
 */
export async function importProjectFromFileList(files: FileList): Promise<ProjectOpenResult> {
  if (!files || files.length === 0) {
    return { ok: false, canceled: true };
  }

  const firstRel = files[0].webkitRelativePath || '';
  const rootName = firstRel.split('/')[0] || 'Imported Project';

  let hasChaptersDir = false;
  let hasNotesDir = false;

  const chapterFiles: Array<{ fileName: string; file: File }> = [];
  const noteFiles: Array<{ relPath: string; file: File }> = [];
  let configFile: File | null = null;

  for (const file of Array.from(files)) {
    const rel = file.webkitRelativePath || file.name;
    const parts = rel.split('/');
    if (parts.length === 2 && parts[1] === PROJECT_CONFIG_FILENAME) {
      configFile = file;
      continue;
    }
    if (parts.length < 3) continue;

    const topSubdir = parts[1];
    if (topSubdir === 'Chapters') {
      hasChaptersDir = true;
      const subPath = parts.slice(2).join('/');
      if (!subPath.includes('/') && subPath.toLowerCase().endsWith('.md')) {
        chapterFiles.push({ fileName: subPath, file });
      }
    } else if (topSubdir === 'Notes') {
      hasNotesDir = true;
      const subPath = parts.slice(2).join('/');
      if (subPath.toLowerCase().endsWith('.md')) {
        noteFiles.push({ relPath: subPath, file });
      }
    }
  }

  if (!hasChaptersDir || !hasNotesDir) {
    const missing: string[] = [];
    if (!hasChaptersDir) missing.push('"Chapters"');
    if (!hasNotesDir) missing.push('"Notes"');
    return {
      ok: false,
      error: `Invalid project folder "${rootName}": missing required ${missing.join(
        ' and '
      )} ${missing.length > 1 ? 'subdirectories' : 'subdirectory'} (or they contain no Markdown files).`,
    };
  }

  chapterFiles.sort((a, b) => a.fileName.localeCompare(b.fileName, undefined, { numeric: true }));

  const chapters: Chapter[] = await Promise.all(
    chapterFiles.map(async ({ fileName, file }) => ({
      id: `chap:${fileName}`,
      title: fileName.replace(/\.md$/i, ''),
      fileName,
      content: await file.text(),
      updatedAt: file.lastModified,
    }))
  );

  if (chapters.length === 0) {
    chapters.push({
      id: 'chap:Chapter 1.md',
      title: 'Chapter 1',
      fileName: 'Chapter 1.md',
      content: '# Chapter 1\n\n',
      updatedAt: Date.now(),
    });
  }

  const notes: NoteNode[] = [];
  const createdFolders = new Set<string>();

  for (const { relPath, file } of noteFiles) {
    const segments = relPath.split('/');
    let parentId: string | null = null;
    for (let i = 0; i < segments.length - 1; i++) {
      const folderPath = segments.slice(0, i + 1).join('/');
      const folderId = `folder:${folderPath}`;
      if (!createdFolders.has(folderPath)) {
        createdFolders.add(folderPath);
        notes.push({
          id: folderId,
          parentId,
          name: segments[i],
          type: 'folder',
          relPath: folderPath,
          expanded: true,
          updatedAt: Date.now(),
        });
      }
      parentId = folderId;
    }

    const name = segments[segments.length - 1];
    notes.push({
      id: `note:${relPath}`,
      parentId,
      name,
      type: 'note',
      relPath,
      content: await file.text(),
      updatedAt: file.lastModified,
    });
  }

  let savedConfig: ProjectConfigFile | null = null;
  if (configFile) {
    try {
      savedConfig = normalizeProjectConfig(
        JSON.parse(await configFile.text()),
        loadPreferences().notesTreeOpen
      );
    } catch {
      savedConfig = null;
    }
  }

  const applied = applyProjectConfig(chapters, notes, savedConfig);
  const project: ProjectData = {
    summary: {
      id: `browser:${sanitizeFileName(rootName)}:${Date.now()}`,
      name: rootName,
      authorName: applied.authorName,
      source: 'browser',
      path: `Imported folder: ${rootName}`,
      lastOpenedAt: Date.now(),
    },
    chapters,
    activeChapterId: applied.activeChapterId,
    notes: applied.notes,
    activeNoteId: applied.activeNoteId,
    layout: applied.layout,
  };

  saveBrowserProjectData(project);
  return { ok: true, project };
}

export async function createNewProject(params: {
  name: string;
  authorName: string;
}): Promise<ProjectOpenResult> {
  const cleanName = sanitizeFileName(params.name, 'Untitled Project');

  if (isElectron() && window.electronFS) {
    const res = await window.electronFS.createProjectDialog(cleanName);
    if (res.canceled) return { ok: false, canceled: true };
    if (!res.ok || !res.project) {
      return { ok: false, error: res.error || 'Could not create project.' };
    }
    const project: ProjectData = {
      ...res.project,
      summary: {
        ...res.project.summary,
        authorName: params.authorName.trim(),
      },
    };
    return { ok: true, project };
  }

  if (canUseDirectoryPicker()) {
    try {
      const picker = (window as unknown as {
        showDirectoryPicker: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
      }).showDirectoryPicker;
      const parentHandle = await picker({ mode: 'readwrite' });
      const projectHandle = await parentHandle.getDirectoryHandle(cleanName, { create: true });
      const chaptersHandle = await projectHandle.getDirectoryHandle('Chapters', { create: true });
      const notesHandle = await projectHandle.getDirectoryHandle('Notes', { create: true });

      const chFile = await chaptersHandle.getFileHandle('Chapter 1.md', { create: true });
      const chW = await chFile.createWritable();
      await chW.write(`# Chapter 1\n\n`);
      await chW.close();

      const noteFile = await notesHandle.getFileHandle('Characters.md', { create: true });
      const noteW = await noteFile.createWritable();
      await noteW.write(`# Characters\n\n- \n`);
      await noteW.close();

      const loaded = await loadProjectFromFsAccessHandle(projectHandle);
      if (loaded.ok) {
        loaded.project.summary.authorName = params.authorName.trim();
      }
      return loaded;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { ok: false, canceled: true };
      }
    }
  }

  // Browser workspace fallback with Chapters & Notes structure
  const now = Date.now();
  const id = `browser:${sanitizeFileName(cleanName).toLowerCase()}:${now}`;
  const project: ProjectData = {
    summary: {
      id,
      name: cleanName,
      authorName: params.authorName.trim(),
      source: 'browser',
      lastOpenedAt: now,
    },
    activeChapterId: 'chap-1',
    activeNoteId: 'note-characters',
    chapters: [
      {
        id: 'chap-1',
        title: 'Chapter 1',
        fileName: 'Chapter 1.md',
        content: `# Chapter 1\n\n`,
        updatedAt: now,
      },
    ],
    notes: [
      {
        id: 'note-characters',
        parentId: null,
        name: 'Characters.md',
        type: 'note',
        relPath: 'Characters.md',
        content: `# Characters\n\n- `,
        updatedAt: now,
      },
    ],
    layout: normalizeProjectLayout(undefined, loadPreferences().notesTreeOpen),
  };
  saveBrowserProjectData(project);
  return { ok: true, project };
}

export async function openProjectViaNativePicker(): Promise<ProjectOpenResult | 'use-file-input'> {
  if (isElectron() && window.electronFS) {
    const res = await window.electronFS.openProjectDialog();
    if (res.canceled) return { ok: false, canceled: true };
    if (!res.ok || !res.project) {
      return {
        ok: false,
        error: res.error || 'Selected folder must contain "Chapters" and "Notes" subdirectories.',
      };
    }
    return { ok: true, project: res.project };
  }

  if (canUseDirectoryPicker()) {
    try {
      const picker = (window as unknown as {
        showDirectoryPicker: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
      }).showDirectoryPicker;
      const rootHandle = await picker({ mode: 'readwrite' });
      return await loadProjectFromFsAccessHandle(rootHandle);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { ok: false, canceled: true };
      }
      return 'use-file-input';
    }
  }

  return 'use-file-input';
}

export async function openRecentProject(summary: ProjectSummary): Promise<ProjectOpenResult> {
  if (summary.source === 'electron') {
    if (!isElectron() || !window.electronFS || !summary.path) {
      return {
        ok: false,
        error: `Cannot access local disk path "${summary.path || summary.name}" outside the Electron desktop app.`,
      };
    }
    const res = await window.electronFS.loadProject(summary.path);
    if (!res.ok || !res.project) {
      return {
        ok: false,
        error: res.error || `Could not load "${summary.name}".`,
      };
    }
    return {
      ok: true,
      project: {
        ...res.project,
        summary: {
          ...res.project.summary,
          authorName: res.project.summary.authorName || summary.authorName,
        },
      },
    };
  }

  if (summary.source === 'fs-access') {
    const handle = activeBrowserDirHandles.get(summary.id) || (await loadDirHandle(summary.id));
    if (!handle) {
      return {
        ok: false,
        error: `Folder permission for "${summary.name}" expired. Re-open it via Open Existing Project.`,
      };
    }
    try {
      const perm = await (handle as unknown as {
        requestPermission: (opts: { mode: 'readwrite' }) => Promise<PermissionState>;
      }).requestPermission({ mode: 'readwrite' });
      if (perm !== 'granted') {
        return { ok: false, error: `Permission denied for folder "${summary.name}".` };
      }
      const loaded = await loadProjectFromFsAccessHandle(handle, summary.id);
      if (loaded.ok) {
        loaded.project.summary.authorName = loaded.project.summary.authorName || summary.authorName;
      }
      return loaded;
    } catch {
      return {
        ok: false,
        error: `Could not re-open folder "${summary.name}". Please choose it again via Open Existing Project.`,
      };
    }
  }

  const data = loadBrowserProjectData(summary.id);
  if (!data) {
    return {
      ok: false,
      error: `Saved browser project "${summary.name}" could not be found.`,
    };
  }
  return { ok: true, project: data };
}

// --- Real-time File Persistence Helpers ---

async function getFsAccessSubdir(
  project: ProjectData,
  subdir: 'Chapters' | 'Notes'
): Promise<FileSystemDirectoryHandle | null> {
  const root = activeBrowserDirHandles.get(project.summary.id);
  if (!root) return null;
  try {
    return await root.getDirectoryHandle(subdir, { create: true });
  } catch {
    return null;
  }
}

async function resolveNestedDir(
  base: FileSystemDirectoryHandle,
  segments: string[],
  create = false
): Promise<FileSystemDirectoryHandle> {
  let current = base;
  for (const seg of segments) {
    current = await current.getDirectoryHandle(seg, { create });
  }
  return current;
}

export async function persistProjectConfig(
  project: ProjectData,
  layout: ProjectLayoutConfig,
  options?: { fireAndForget?: boolean }
): Promise<void> {
  const normalizedLayout = normalizeProjectLayout(layout);
  const config = buildProjectConfig(project, normalizedLayout);

  if (project.summary.source === 'electron' && window.electronFS && project.summary.path) {
    if (options?.fireAndForget) {
      window.electronFS.sendProjectConfig(project.summary.path, config);
    } else {
      await window.electronFS.writeProjectConfig(project.summary.path, config);
    }
    return;
  }

  if (project.summary.source === 'fs-access') {
    const root = activeBrowserDirHandles.get(project.summary.id);
    if (root) {
      try {
        const fh = await root.getFileHandle(PROJECT_CONFIG_FILENAME, { create: true });
        const w = await fh.createWritable();
        await w.write(JSON.stringify(config, null, 2) + '\n');
        await w.close();
      } catch {
        // ignore if browser FS Access restricts hidden files
      }
    }
    return;
  }

  saveBrowserProjectData({ ...project, layout: normalizedLayout });
}

export async function persistProjectSnapshot(
  project: ProjectData,
  layout?: ProjectLayoutConfig
): Promise<void> {
  if (layout) {
    await persistProjectConfig(project, layout);
    return;
  }
  if (project.summary.source === 'browser') {
    saveBrowserProjectData(project);
  }
}

export async function persistChapterWrite(project: ProjectData, chapter: Chapter): Promise<void> {
  if (project.summary.source === 'electron' && window.electronFS && project.summary.path) {
    await window.electronFS.writeChapter(project.summary.path, chapter.fileName, chapter.content);
    return;
  }
  if (project.summary.source === 'fs-access') {
    const dir = await getFsAccessSubdir(project, 'Chapters');
    if (dir) {
      const fh = await dir.getFileHandle(chapter.fileName, { create: true });
      const w = await fh.createWritable();
      await w.write(chapter.content);
      await w.close();
    }
    return;
  }
  saveBrowserProjectData(project);
}

export async function persistChapterRename(
  project: ProjectData,
  oldFileName: string,
  chapter: Chapter
): Promise<void> {
  if (project.summary.source === 'electron' && window.electronFS && project.summary.path) {
    await window.electronFS.renameChapter(project.summary.path, oldFileName, chapter.fileName);
    return;
  }
  if (project.summary.source === 'fs-access') {
    const dir = await getFsAccessSubdir(project, 'Chapters');
    if (dir) {
      const fh = await dir.getFileHandle(chapter.fileName, { create: true });
      const w = await fh.createWritable();
      await w.write(chapter.content);
      await w.close();
      if (oldFileName !== chapter.fileName) {
        try {
          await dir.removeEntry(oldFileName);
        } catch {
          // ignore
        }
      }
    }
    return;
  }
  saveBrowserProjectData(project);
}

export async function persistChapterDelete(project: ProjectData, chapter: Chapter): Promise<void> {
  if (project.summary.source === 'electron' && window.electronFS && project.summary.path) {
    await window.electronFS.deleteChapter(project.summary.path, chapter.fileName);
    return;
  }
  if (project.summary.source === 'fs-access') {
    const dir = await getFsAccessSubdir(project, 'Chapters');
    if (dir) {
      try {
        await dir.removeEntry(chapter.fileName);
      } catch {
        // ignore
      }
    }
    return;
  }
  saveBrowserProjectData(project);
}

export async function persistNoteWrite(project: ProjectData, note: NoteNode): Promise<void> {
  if (note.type !== 'note') return;
  if (project.summary.source === 'electron' && window.electronFS && project.summary.path) {
    await window.electronFS.writeNote(project.summary.path, note.relPath, note.content || '');
    return;
  }
  if (project.summary.source === 'fs-access') {
    const notesRoot = await getFsAccessSubdir(project, 'Notes');
    if (notesRoot) {
      const parts = note.relPath.split('/');
      const fileName = parts.pop()!;
      const targetDir = await resolveNestedDir(notesRoot, parts, true);
      const fh = await targetDir.getFileHandle(fileName, { create: true });
      const w = await fh.createWritable();
      await w.write(note.content || '');
      await w.close();
    }
    return;
  }
  saveBrowserProjectData(project);
}

export async function persistNoteFolderCreate(
  project: ProjectData,
  folder: NoteNode
): Promise<void> {
  if (project.summary.source === 'electron' && window.electronFS && project.summary.path) {
    await window.electronFS.createNoteFolder(project.summary.path, folder.relPath);
    return;
  }
  if (project.summary.source === 'fs-access') {
    const notesRoot = await getFsAccessSubdir(project, 'Notes');
    if (notesRoot) {
      await resolveNestedDir(notesRoot, folder.relPath.split('/'), true);
    }
    return;
  }
  saveBrowserProjectData(project);
}

export async function persistNoteNodeRename(
  project: ProjectData,
  oldRelPath: string,
  node: NoteNode,
  descendantNotes: NoteNode[]
): Promise<void> {
  if (project.summary.source === 'electron' && window.electronFS && project.summary.path) {
    await window.electronFS.renameNoteNode(project.summary.path, oldRelPath, node.relPath);
    return;
  }
  if (project.summary.source === 'fs-access') {
    const notesRoot = await getFsAccessSubdir(project, 'Notes');
    if (notesRoot) {
      if (node.type === 'note') {
        await persistNoteWrite(project, node);
      } else {
        await resolveNestedDir(notesRoot, node.relPath.split('/'), true);
        for (const child of descendantNotes) {
          if (child.type === 'note') {
            await persistNoteWrite(project, child);
          } else {
            await resolveNestedDir(notesRoot, child.relPath.split('/'), true);
          }
        }
      }
      const oldParts = oldRelPath.split('/');
      const oldName = oldParts.pop()!;
      try {
        const parentDir = await resolveNestedDir(notesRoot, oldParts, false);
        await parentDir.removeEntry(oldName, { recursive: true });
      } catch {
        // ignore
      }
    }
    return;
  }
  saveBrowserProjectData(project);
}

export async function persistNoteNodeDelete(
  project: ProjectData,
  relPath: string
): Promise<void> {
  if (project.summary.source === 'electron' && window.electronFS && project.summary.path) {
    await window.electronFS.deleteNoteNode(project.summary.path, relPath);
    return;
  }
  if (project.summary.source === 'fs-access') {
    const notesRoot = await getFsAccessSubdir(project, 'Notes');
    if (notesRoot) {
      const parts = relPath.split('/');
      const name = parts.pop()!;
      try {
        const parentDir = await resolveNestedDir(notesRoot, parts, false);
        await parentDir.removeEntry(name, { recursive: true });
      } catch {
        // ignore
      }
    }
    return;
  }
  saveBrowserProjectData(project);
}
