const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronFS', {
  openProjectDialog: () => ipcRenderer.invoke('folio:open-project-dialog'),
  loadProject: (projectDir) => ipcRenderer.invoke('folio:load-project', projectDir),
  createProjectDialog: (name) => ipcRenderer.invoke('folio:create-project-dialog', { name }),
  writeChapter: (projectDir, fileName, content) =>
    ipcRenderer.invoke('folio:write-chapter', { projectDir, fileName, content }),
  renameChapter: (projectDir, oldFileName, newFileName) =>
    ipcRenderer.invoke('folio:rename-chapter', { projectDir, oldFileName, newFileName }),
  deleteChapter: (projectDir, fileName) =>
    ipcRenderer.invoke('folio:delete-chapter', { projectDir, fileName }),
  writeNote: (projectDir, relPath, content) =>
    ipcRenderer.invoke('folio:write-note', { projectDir, relPath, content }),
  createNoteFolder: (projectDir, relPath) =>
    ipcRenderer.invoke('folio:create-note-folder', { projectDir, relPath }),
  renameNoteNode: (projectDir, oldRelPath, newRelPath) =>
    ipcRenderer.invoke('folio:rename-note-node', { projectDir, oldRelPath, newRelPath }),
  deleteNoteNode: (projectDir, relPath) =>
    ipcRenderer.invoke('folio:delete-note-node', { projectDir, relPath }),
  writeProjectConfig: (projectDir, config) =>
    ipcRenderer.invoke('folio:write-project-config', { projectDir, config }),
  sendProjectConfig: (projectDir, config) =>
    ipcRenderer.send('folio:send-project-config', { projectDir, config }),
});
