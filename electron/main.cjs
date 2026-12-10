const {app, BrowserWindow, dialog, ipcMain, screen} = require('electron');
const fsSync = require('fs');
const fs = require('fs/promises');
const path = require('path');

let mainWindow = null;

const PROJECT_CONFIG_FILENAME = '.folio.json';
const WINDOW_STATE_FILENAME = 'window-state.json';
const MIN_WINDOW_WIDTH = 960;
const MIN_WINDOW_HEIGHT = 620;
const DEFAULT_WINDOW_STATE = {
  width : 1440,
  height : 900,
  isMaximized : false,
};
const DEFAULT_PROJECT_LAYOUT = {
  leftWidthPct : 50,
  topRightHeightPct : 56,
  previewHidden : false,
  notesHidden : false,
  notesTreeOpen : true,
};

function getWindowStatePath() {
  return path.join(app.getPath('userData'), WINDOW_STATE_FILENAME);
}

function isBoundsVisibleOnDisplays(bounds, displays) {
  if (!Number.isFinite(bounds.x) || !Number.isFinite(bounds.y))
    return false;
  return displays.some((display) => {
    const wa = display.workArea;
    const overlapX = Math.min(bounds.x + bounds.width, wa.x + wa.width) -
                     Math.max(bounds.x, wa.x);
    const overlapY = Math.min(bounds.y + bounds.height, wa.y + wa.height) -
                     Math.max(bounds.y, wa.y);
    return overlapX >= 60 && overlapY >= 60;
  });
}

function loadWindowState() {
  try {
    const raw = fsSync.readFileSync(getWindowStatePath(), 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return {...DEFAULT_WINDOW_STATE};
    }

    const displays = screen.getAllDisplays();
    const primaryWorkArea = screen.getPrimaryDisplay().workArea;

    let width =
        typeof parsed.width === 'number' && Number.isFinite(parsed.width)
            ? Math.round(parsed.width)
            : DEFAULT_WINDOW_STATE.width;
    let height =
        typeof parsed.height === 'number' && Number.isFinite(parsed.height)
            ? Math.round(parsed.height)
            : DEFAULT_WINDOW_STATE.height;

    width = Math.max(MIN_WINDOW_WIDTH, width);
    height = Math.max(MIN_WINDOW_HEIGHT, height);

    const candidate = {
      width,
      height,
      x : typeof parsed.x === 'number' ? Math.round(parsed.x) : NaN,
      y : typeof parsed.y === 'number' ? Math.round(parsed.y) : NaN,
    };

    const hasValidPosition = isBoundsVisibleOnDisplays(candidate, displays);
    const targetDisplay = hasValidPosition
                              ? screen.getDisplayMatching(candidate)
                              : screen.getPrimaryDisplay();
    const maxW = Math.max(MIN_WINDOW_WIDTH, targetDisplay?.workArea?.width ||
                                                primaryWorkArea.width);
    const maxH = Math.max(MIN_WINDOW_HEIGHT, targetDisplay?.workArea?.height ||
                                                 primaryWorkArea.height);

    const state = {
      width : Math.min(width, maxW),
      height : Math.min(height, maxH),
      isMaximized : Boolean(parsed.isMaximized),
    };

    if (hasValidPosition) {
      state.x = candidate.x;
      state.y = candidate.y;
    }

    return state;
  } catch {
    return {...DEFAULT_WINDOW_STATE};
  }
}

function saveWindowStateSync(state) {
  try {
    const filePath = getWindowStatePath();
    fsSync.mkdirSync(path.dirname(filePath), {recursive : true});
    fsSync.writeFileSync(filePath, JSON.stringify(state, null, 2) + '\n',
                         'utf8');
  } catch {
    // ignore window state persistence errors
  }
}

function createWindow() {
  let windowState = loadWindowState();
  let saveTimer = null;

  const browserWindowOptions = {
    width : windowState.width,
    height : windowState.height,
    minWidth : MIN_WINDOW_WIDTH,
    minHeight : MIN_WINDOW_HEIGHT,
    title : 'Folio',
    icon: path.join(__dirname, 'icon.png'),
    webPreferences : {
      preload : path.join(__dirname, 'preload.cjs'),
      contextIsolation : true,
      nodeIntegration : false,
      sandbox : false,
    },
  };

  if (typeof windowState.x === 'number' && typeof windowState.y === 'number') {
    browserWindowOptions.x = windowState.x;
    browserWindowOptions.y = windowState.y;
  }

  mainWindow = new BrowserWindow(browserWindowOptions);

  if (windowState.isMaximized) {
    mainWindow.maximize();
  }

  const captureWindowState = () => {
    if (!mainWindow || mainWindow.isDestroyed())
      return;
    const isMaximized = mainWindow.isMaximized();
    const isMinimized = mainWindow.isMinimized();
    const isFullScreen = mainWindow.isFullScreen();

    if (!isMaximized && !isMinimized && !isFullScreen) {
      const bounds = mainWindow.getBounds();
      windowState = {
        x : bounds.x,
        y : bounds.y,
        width : Math.max(MIN_WINDOW_WIDTH, bounds.width),
        height : Math.max(MIN_WINDOW_HEIGHT, bounds.height),
        isMaximized : false,
      };
    } else if (isMaximized) {
      const normal = typeof mainWindow.getNormalBounds === 'function'
                         ? mainWindow.getNormalBounds()
                         : null;
      if (normal && normal.width >= MIN_WINDOW_WIDTH &&
          normal.height >= MIN_WINDOW_HEIGHT) {
        windowState = {
          x : normal.x,
          y : normal.y,
          width : normal.width,
          height : normal.height,
          isMaximized : true,
        };
      } else {
        windowState = {
          ...windowState,
          isMaximized : true,
        };
      }
    }
  };

  const scheduleWindowStateSave = () => {
    captureWindowState();
    if (saveTimer)
      clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      saveWindowStateSync(windowState);
    }, 250);
  };

  mainWindow.on('resize', scheduleWindowStateSave);
  mainWindow.on('move', scheduleWindowStateSave);
  mainWindow.on('maximize', scheduleWindowStateSave);
  mainWindow.on('unmaximize', scheduleWindowStateSave);
  mainWindow.on('close', () => {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    captureWindowState();
    saveWindowStateSync(windowState);
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else if (process.argv.includes('--dev')) {
    mainWindow.loadURL('http://localhost:3000');
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }
}

async function isDirectory(targetPath) {
  try {
    const stat = await fs.stat(targetPath);
    return stat.isDirectory();
  } catch {
    return false;
  }
}

async function validateProjectDirectory(projectDir) {
  const exists = await isDirectory(projectDir);
  if (!exists) {
    return {
      ok : false,
      error : `Folder not found: ${projectDir}`,
    };
  }

  const chaptersDir = path.join(projectDir, 'Chapters');
  const notesDir = path.join(projectDir, 'Notes');
  const hasChapters = await isDirectory(chaptersDir);
  const hasNotes = await isDirectory(notesDir);

  if (!hasChapters || !hasNotes) {
    const missing = [];
    if (!hasChapters)
      missing.push('"Chapters"');
    if (!hasNotes)
      missing.push('"Notes"');
    return {
      ok : false,
      error :
          `Invalid project folder: missing required ${missing.join(' and ')} ${
              missing.length > 1 ? 'subdirectories' : 'subdirectory'}.`,
    };
  }

  return {ok : true, chaptersDir, notesDir};
}

function clampNumber(value, min, max, fallback) {
  if (typeof value !== 'number' || !Number.isFinite(value))
    return fallback;
  return Math.min(max, Math.max(min, value));
}

function normalizeProjectConfig(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const rawLayout =
      src.layout && typeof src.layout === 'object' ? src.layout : {};

  let previewHidden = Boolean(rawLayout.previewHidden);
  let notesHidden = Boolean(rawLayout.notesHidden);
  if (previewHidden && notesHidden) {
    notesHidden = false;
  }

  const layout = {
    leftWidthPct : clampNumber(rawLayout.leftWidthPct, 28, 72,
                               DEFAULT_PROJECT_LAYOUT.leftWidthPct),
    topRightHeightPct : clampNumber(rawLayout.topRightHeightPct, 22, 78,
                                    DEFAULT_PROJECT_LAYOUT.topRightHeightPct),
    previewHidden,
    notesHidden,
    notesTreeOpen : typeof rawLayout.notesTreeOpen === 'boolean'
                        ? rawLayout.notesTreeOpen
                        : DEFAULT_PROJECT_LAYOUT.notesTreeOpen,
  };

  const collapsedNoteFolders =
      Array.isArray(src.collapsedNoteFolders)
          ? Array.from(new Set(src.collapsedNoteFolders.filter(
                (item) => typeof item === 'string' && item.trim().length > 0)))
          : [];

  const normalized = {
    version : 1,
    activeChapterFile : typeof src.activeChapterFile === 'string' &&
                                src.activeChapterFile.length > 0
                            ? src.activeChapterFile
                            : null,
    activeNoteRelPath : typeof src.activeNoteRelPath === 'string' &&
                                src.activeNoteRelPath.length > 0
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

const configWriteQueues = new Map();

async function readProjectConfig(projectDir) {
  try {
    const configPath = resolveInside(projectDir, PROJECT_CONFIG_FILENAME);
    const raw = await fs.readFile(configPath, 'utf8');
    return normalizeProjectConfig(JSON.parse(raw));
  } catch {
    return null;
  }
}

function writeProjectConfig(projectDir, rawConfig) {
  if (!projectDir || typeof projectDir !== 'string') {
    return Promise.resolve({ok : false});
  }
  const resolvedDir = path.resolve(projectDir);
  const previous = configWriteQueues.get(resolvedDir) || Promise.resolve();
  const next = previous.catch(() => {}).then(async () => {
    if (!(await isDirectory(resolvedDir))) {
      return {ok : false};
    }
    const configPath = resolveInside(resolvedDir, PROJECT_CONFIG_FILENAME);
    const normalized = normalizeProjectConfig(rawConfig);
    await fs.writeFile(configPath, JSON.stringify(normalized, null, 2) + '\n',
                       'utf8');
    return {ok : true};
  });
  configWriteQueues.set(resolvedDir, next);
  return next;
}

async function readNotesRecursive(notesRoot, currentDir, parentId,
                                  collapsedSet) {
  const entries = await fs.readdir(currentDir, {withFileTypes : true});
  const nodes = [];

  for (const entry of entries) {
    if (entry.name.startsWith('.'))
      continue;
    const fullPath = path.join(currentDir, entry.name);
    const relPath =
        path.relative(notesRoot, fullPath).split(path.sep).join('/');

    if (entry.isDirectory()) {
      const folderId = `folder:${relPath}`;
      const stat = await fs.stat(fullPath);
      nodes.push({
        id : folderId,
        parentId,
        name : entry.name,
        type : 'folder',
        expanded : collapsedSet ? !collapsedSet.has(relPath) : true,
        relPath,
        updatedAt : stat.mtimeMs,
      });
      const children =
          await readNotesRecursive(notesRoot, fullPath, folderId, collapsedSet);
      nodes.push(...children);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
      const content = await fs.readFile(fullPath, 'utf8');
      const stat = await fs.stat(fullPath);
      nodes.push({
        id : `note:${relPath}`,
        parentId,
        name : entry.name,
        type : 'note',
        content,
        relPath,
        updatedAt : stat.mtimeMs,
      });
    }
  }

  return nodes;
}

async function loadProjectFromDisk(projectDir) {
  const validation = await validateProjectDirectory(projectDir);
  if (!validation.ok) {
    return validation;
  }

  const {chaptersDir, notesDir} = validation;
  const savedConfig = await readProjectConfig(projectDir);
  const collapsedSet = new Set(savedConfig?.collapsedNoteFolders || []);

  const chapterEntries = await fs.readdir(chaptersDir, {withFileTypes : true});
  const chapters = [];

  const mdFiles =
      chapterEntries
          .filter((e) => e.isFile() && e.name.toLowerCase().endsWith('.md'))
          .sort((a, b) =>
                    a.name.localeCompare(b.name, undefined, {numeric : true}));

  for (const entry of mdFiles) {
    const fullPath = path.join(chaptersDir, entry.name);
    const content = await fs.readFile(fullPath, 'utf8');
    const stat = await fs.stat(fullPath);
    const title = entry.name.replace(/\.md$/i, '');
    chapters.push({
      id : `chap:${entry.name}`,
      title,
      fileName : entry.name,
      content,
      updatedAt : stat.mtimeMs,
    });
  }

  if (chapters.length === 0) {
    const defaultFile = 'Chapter 1.md';
    const defaultContent = '# Chapter 1\n\n';
    await fs.writeFile(path.join(chaptersDir, defaultFile), defaultContent,
                       'utf8');
    chapters.push({
      id : `chap:${defaultFile}`,
      title : 'Chapter 1',
      fileName : defaultFile,
      content : defaultContent,
      updatedAt : Date.now(),
    });
  }

  const notes =
      await readNotesRecursive(notesDir, notesDir, null, collapsedSet);
  const firstNote = notes.find((n) => n.type === 'note') || null;
  const projectName = path.basename(projectDir);

  const matchedChapter =
      savedConfig?.activeChapterFile
          ? chapters.find((c) => c.fileName === savedConfig.activeChapterFile)
          : null;
  const matchedNote =
      savedConfig?.activeNoteRelPath
          ? notes.find((n) => n.type === 'note' &&
                              n.relPath === savedConfig.activeNoteRelPath)
          : null;

  return {
    ok : true,
    project : {
      summary : {
        id : `electron:${projectDir}`,
        name : projectName,
        authorName : savedConfig?.authorName || '',
        source : 'electron',
        path : projectDir,
        lastOpenedAt : Date.now(),
      },
      chapters,
      activeChapterId : matchedChapter ? matchedChapter.id : chapters[0].id,
      notes,
      activeNoteId : matchedNote ? matchedNote.id
                     : firstNote ? firstNote.id
                                 : null,
      ...(savedConfig ? {layout : savedConfig.layout} : {}),
    },
  };
}

function resolveInside(baseDir, relPath) {
  const resolved = path.resolve(baseDir, relPath);
  const normalizedBase = path.resolve(baseDir) + path.sep;
  if (resolved !== path.resolve(baseDir) &&
      !resolved.startsWith(normalizedBase)) {
    throw new Error('Path traversal outside project directory is forbidden.');
  }
  return resolved;
}

ipcMain.handle('folio:open-project-dialog', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title : 'Open Fiction Project Folder',
    properties : [ 'openDirectory' ],
  });
  if (result.canceled || result.filePaths.length === 0) {
    return {canceled : true};
  }
  return loadProjectFromDisk(result.filePaths[0]);
});

ipcMain.handle(
    'folio:load-project',
    async (_event, projectDir) => { return loadProjectFromDisk(projectDir); });

ipcMain.handle('folio:create-project-dialog', async (_event, {name}) => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title : 'Choose Parent Folder for New Project',
    buttonLabel : 'Create Project Here',
    properties : [ 'openDirectory', 'createDirectory' ],
  });
  if (result.canceled || result.filePaths.length === 0) {
    return {canceled : true};
  }

  const safeName =
      (name || 'Untitled Project').replace(/[<>:"/\\|?*]/g, '').trim() ||
      'Untitled Project';
  const projectDir = path.join(result.filePaths[0], safeName);

  await fs.mkdir(path.join(projectDir, 'Chapters'), {recursive : true});
  await fs.mkdir(path.join(projectDir, 'Notes'), {recursive : true});

  await fs.writeFile(path.join(projectDir, 'Chapters', 'Chapter 1.md'),
                     `# Chapter 1\n\n`, 'utf8');
  await fs.writeFile(path.join(projectDir, 'Notes', 'Characters.md'),
                     `# Characters\n\n- \n`, 'utf8');

  return loadProjectFromDisk(projectDir);
});

ipcMain.handle('folio:write-chapter',
               async (_event, {projectDir, fileName, content}) => {
                 const chaptersDir = path.join(projectDir, 'Chapters');
                 await fs.mkdir(chaptersDir, {recursive : true});
                 const target = resolveInside(chaptersDir, fileName);
                 await fs.writeFile(target, content, 'utf8');
                 return {ok : true};
               });

ipcMain.handle('folio:rename-chapter',
               async (_event, {projectDir, oldFileName, newFileName}) => {
                 const chaptersDir = path.join(projectDir, 'Chapters');
                 const fromPath = resolveInside(chaptersDir, oldFileName);
                 const toPath = resolveInside(chaptersDir, newFileName);
                 await fs.rename(fromPath, toPath);
                 return {ok : true};
               });

ipcMain.handle('folio:delete-chapter',
               async (_event, {projectDir, fileName}) => {
                 const chaptersDir = path.join(projectDir, 'Chapters');
                 const target = resolveInside(chaptersDir, fileName);
                 await fs.unlink(target);
                 return {ok : true};
               });

ipcMain.handle('folio:write-note',
               async (_event, {projectDir, relPath, content}) => {
                 const notesDir = path.join(projectDir, 'Notes');
                 const target = resolveInside(notesDir, relPath);
                 await fs.mkdir(path.dirname(target), {recursive : true});
                 await fs.writeFile(target, content, 'utf8');
                 return {ok : true};
               });

ipcMain.handle('folio:create-note-folder',
               async (_event, {projectDir, relPath}) => {
                 const notesDir = path.join(projectDir, 'Notes');
                 const target = resolveInside(notesDir, relPath);
                 await fs.mkdir(target, {recursive : true});
                 return {ok : true};
               });

ipcMain.handle('folio:rename-note-node',
               async (_event, {projectDir, oldRelPath, newRelPath}) => {
                 const notesDir = path.join(projectDir, 'Notes');
                 const fromPath = resolveInside(notesDir, oldRelPath);
                 const toPath = resolveInside(notesDir, newRelPath);
                 await fs.rename(fromPath, toPath);
                 return {ok : true};
               });

ipcMain.handle('folio:delete-note-node',
               async (_event, {projectDir, relPath}) => {
                 const notesDir = path.join(projectDir, 'Notes');
                 const target = resolveInside(notesDir, relPath);
                 await fs.rm(target, {recursive : true, force : true});
                 return {ok : true};
               });

ipcMain.handle(
    'folio:write-project-config',
    async (_event,
           {projectDir,
            config}) => { return writeProjectConfig(projectDir, config); });

ipcMain.on(
    'folio:send-project-config',
    (_event,
     {projectDir, config}) => { void writeProjectConfig(projectDir, config); });

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0)
      createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin')
    app.quit();
});
