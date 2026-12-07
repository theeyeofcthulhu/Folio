const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const fs = require('fs/promises');
const path = require('path');

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 620,
    title: 'Folio',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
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
      ok: false,
      error: `Folder not found: ${projectDir}`,
    };
  }

  const chaptersDir = path.join(projectDir, 'Chapters');
  const notesDir = path.join(projectDir, 'Notes');
  const hasChapters = await isDirectory(chaptersDir);
  const hasNotes = await isDirectory(notesDir);

  if (!hasChapters || !hasNotes) {
    const missing = [];
    if (!hasChapters) missing.push('"Chapters"');
    if (!hasNotes) missing.push('"Notes"');
    return {
      ok: false,
      error: `Invalid project folder: missing required ${missing.join(' and ')} ${
        missing.length > 1 ? 'subdirectories' : 'subdirectory'
      }.`,
    };
  }

  return { ok: true, chaptersDir, notesDir };
}

async function readNotesRecursive(notesRoot, currentDir, parentId) {
  const entries = await fs.readdir(currentDir, { withFileTypes: true });
  const nodes = [];

  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const fullPath = path.join(currentDir, entry.name);
    const relPath = path.relative(notesRoot, fullPath).split(path.sep).join('/');

    if (entry.isDirectory()) {
      const folderId = `folder:${relPath}`;
      const stat = await fs.stat(fullPath);
      nodes.push({
        id: folderId,
        parentId,
        name: entry.name,
        type: 'folder',
        expanded: true,
        relPath,
        updatedAt: stat.mtimeMs,
      });
      const children = await readNotesRecursive(notesRoot, fullPath, folderId);
      nodes.push(...children);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
      const content = await fs.readFile(fullPath, 'utf8');
      const stat = await fs.stat(fullPath);
      nodes.push({
        id: `note:${relPath}`,
        parentId,
        name: entry.name,
        type: 'note',
        content,
        relPath,
        updatedAt: stat.mtimeMs,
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

  const { chaptersDir, notesDir } = validation;
  const chapterEntries = await fs.readdir(chaptersDir, { withFileTypes: true });
  const chapters = [];

  const mdFiles = chapterEntries
    .filter((e) => e.isFile() && e.name.toLowerCase().endsWith('.md'))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  for (const entry of mdFiles) {
    const fullPath = path.join(chaptersDir, entry.name);
    const content = await fs.readFile(fullPath, 'utf8');
    const stat = await fs.stat(fullPath);
    const title = entry.name.replace(/\.md$/i, '');
    chapters.push({
      id: `chap:${entry.name}`,
      title,
      fileName: entry.name,
      content,
      updatedAt: stat.mtimeMs,
    });
  }

  if (chapters.length === 0) {
    const defaultFile = 'Chapter 1.md';
    const defaultContent = '# Chapter 1\n\n';
    await fs.writeFile(path.join(chaptersDir, defaultFile), defaultContent, 'utf8');
    chapters.push({
      id: `chap:${defaultFile}`,
      title: 'Chapter 1',
      fileName: defaultFile,
      content: defaultContent,
      updatedAt: Date.now(),
    });
  }

  const notes = await readNotesRecursive(notesDir, notesDir, null);
  const firstNote = notes.find((n) => n.type === 'note') || null;
  const projectName = path.basename(projectDir);

  return {
    ok: true,
    project: {
      summary: {
        id: `electron:${projectDir}`,
        name: projectName,
        authorName: '',
        source: 'electron',
        path: projectDir,
        lastOpenedAt: Date.now(),
      },
      chapters,
      activeChapterId: chapters[0].id,
      notes,
      activeNoteId: firstNote ? firstNote.id : null,
    },
  };
}

function resolveInside(baseDir, relPath) {
  const resolved = path.resolve(baseDir, relPath);
  const normalizedBase = path.resolve(baseDir) + path.sep;
  if (resolved !== path.resolve(baseDir) && !resolved.startsWith(normalizedBase)) {
    throw new Error('Path traversal outside project directory is forbidden.');
  }
  return resolved;
}

ipcMain.handle('folio:open-project-dialog', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Open Fiction Project Folder',
    properties: ['openDirectory'],
  });
  if (result.canceled || result.filePaths.length === 0) {
    return { canceled: true };
  }
  return loadProjectFromDisk(result.filePaths[0]);
});

ipcMain.handle('folio:load-project', async (_event, projectDir) => {
  return loadProjectFromDisk(projectDir);
});

ipcMain.handle('folio:create-project-dialog', async (_event, { name }) => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Choose Parent Folder for New Project',
    buttonLabel: 'Create Project Here',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled || result.filePaths.length === 0) {
    return { canceled: true };
  }

  const safeName = (name || 'Untitled Project').replace(/[<>:"/\\|?*]/g, '').trim() || 'Untitled Project';
  const projectDir = path.join(result.filePaths[0], safeName);

  await fs.mkdir(path.join(projectDir, 'Chapters'), { recursive: true });
  await fs.mkdir(path.join(projectDir, 'Notes'), { recursive: true });

  await fs.writeFile(
    path.join(projectDir, 'Chapters', 'Chapter 1.md'),
    `# Chapter 1\n\n`,
    'utf8'
  );
  await fs.writeFile(
    path.join(projectDir, 'Notes', 'Characters.md'),
    `# Characters\n\n- \n`,
    'utf8'
  );

  return loadProjectFromDisk(projectDir);
});

ipcMain.handle('folio:write-chapter', async (_event, { projectDir, fileName, content }) => {
  const chaptersDir = path.join(projectDir, 'Chapters');
  await fs.mkdir(chaptersDir, { recursive: true });
  const target = resolveInside(chaptersDir, fileName);
  await fs.writeFile(target, content, 'utf8');
  return { ok: true };
});

ipcMain.handle('folio:rename-chapter', async (_event, { projectDir, oldFileName, newFileName }) => {
  const chaptersDir = path.join(projectDir, 'Chapters');
  const fromPath = resolveInside(chaptersDir, oldFileName);
  const toPath = resolveInside(chaptersDir, newFileName);
  await fs.rename(fromPath, toPath);
  return { ok: true };
});

ipcMain.handle('folio:delete-chapter', async (_event, { projectDir, fileName }) => {
  const chaptersDir = path.join(projectDir, 'Chapters');
  const target = resolveInside(chaptersDir, fileName);
  await fs.unlink(target);
  return { ok: true };
});

ipcMain.handle('folio:write-note', async (_event, { projectDir, relPath, content }) => {
  const notesDir = path.join(projectDir, 'Notes');
  const target = resolveInside(notesDir, relPath);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, content, 'utf8');
  return { ok: true };
});

ipcMain.handle('folio:create-note-folder', async (_event, { projectDir, relPath }) => {
  const notesDir = path.join(projectDir, 'Notes');
  const target = resolveInside(notesDir, relPath);
  await fs.mkdir(target, { recursive: true });
  return { ok: true };
});

ipcMain.handle('folio:rename-note-node', async (_event, { projectDir, oldRelPath, newRelPath }) => {
  const notesDir = path.join(projectDir, 'Notes');
  const fromPath = resolveInside(notesDir, oldRelPath);
  const toPath = resolveInside(notesDir, newRelPath);
  await fs.rename(fromPath, toPath);
  return { ok: true };
});

ipcMain.handle('folio:delete-note-node', async (_event, { projectDir, relPath }) => {
  const notesDir = path.join(projectDir, 'Notes');
  const target = resolveInside(notesDir, relPath);
  await fs.rm(target, { recursive: true, force: true });
  return { ok: true };
});

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
