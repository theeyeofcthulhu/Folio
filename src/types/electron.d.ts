import type { ProjectConfigFile, ProjectData } from './workspace';

export interface ElectronLoadResult {
  ok?: boolean;
  canceled?: boolean;
  error?: string;
  project?: ProjectData;
}

export interface ElectronFSBridge {
  openProjectDialog: () => Promise<ElectronLoadResult>;
  loadProject: (projectDir: string) => Promise<ElectronLoadResult>;
  createProjectDialog: (name: string) => Promise<ElectronLoadResult>;
  writeChapter: (projectDir: string, fileName: string, content: string) => Promise<{ ok: boolean }>;
  renameChapter: (
    projectDir: string,
    oldFileName: string,
    newFileName: string
  ) => Promise<{ ok: boolean }>;
  deleteChapter: (projectDir: string, fileName: string) => Promise<{ ok: boolean }>;
  writeNote: (projectDir: string, relPath: string, content: string) => Promise<{ ok: boolean }>;
  createNoteFolder: (projectDir: string, relPath: string) => Promise<{ ok: boolean }>;
  renameNoteNode: (
    projectDir: string,
    oldRelPath: string,
    newRelPath: string
  ) => Promise<{ ok: boolean }>;
  deleteNoteNode: (projectDir: string, relPath: string) => Promise<{ ok: boolean }>;
  writeProjectConfig: (projectDir: string, config: ProjectConfigFile) => Promise<{ ok: boolean }>;
  sendProjectConfig: (projectDir: string, config: ProjectConfigFile) => void;
}

declare global {
  interface Window {
    electronFS?: ElectronFSBridge;
  }
}

export {};
