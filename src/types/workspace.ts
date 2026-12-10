export interface Chapter {
  id: string;
  title: string;
  fileName: string;
  content: string;
  updatedAt: number;
}

export type NoteNodeType = 'folder' | 'note';

export interface NoteNode {
  id: string;
  parentId: string | null;
  name: string;
  type: NoteNodeType;
  relPath: string;
  content?: string;
  expanded?: boolean;
  updatedAt: number;
}

export interface CursorPosition {
  line: number; // 1-indexed line number
  col: number;  // 1-indexed column number
  offset: number;
}

export type VimModeState = 'NORMAL' | 'INSERT' | 'VISUAL' | 'VISUAL LINE' | 'REPLACE';

export type ProjectSource = 'electron' | 'fs-access' | 'browser';

export interface ProjectSummary {
  id: string;
  name: string;
  authorName: string;
  source: ProjectSource;
  path?: string;
  lastOpenedAt: number;
}

export interface ProjectLayoutConfig {
  leftWidthPct: number;
  topRightHeightPct: number;
  previewHidden: boolean;
  notesHidden: boolean;
  notesTreeOpen: boolean;
}

export interface ProjectConfigFile {
  version: 1;
  activeChapterFile: string | null;
  activeNoteRelPath: string | null;
  collapsedNoteFolders: string[];
  layout: ProjectLayoutConfig;
  authorName?: string;
}

export interface ProjectData {
  summary: ProjectSummary;
  chapters: Chapter[];
  activeChapterId: string;
  notes: NoteNode[];
  activeNoteId: string | null;
  layout?: ProjectLayoutConfig;
}

export interface AppPreferences {
  vimEnabled: boolean;
  theme: 'light' | 'dark';
  notesTreeOpen: boolean;
}
