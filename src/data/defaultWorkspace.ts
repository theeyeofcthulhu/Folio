import type { AppPreferences, ProjectLayoutConfig } from '../types/workspace';

export const DEFAULT_PREFERENCES: AppPreferences = {
  vimEnabled: true,
  theme: 'dark',
  notesTreeOpen: true,
};

export const DEFAULT_PROJECT_LAYOUT: ProjectLayoutConfig = {
  leftWidthPct: 50,
  topRightHeightPct: 56,
  previewHidden: false,
  notesHidden: false,
  notesTreeOpen: true,
};
