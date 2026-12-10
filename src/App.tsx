import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Copy, Download, FileCode2, FileText, Moon, Sun, X } from 'lucide-react';
import type {
  AppPreferences,
  Chapter,
  CursorPosition,
  NoteNode,
  ProjectData,
  ProjectLayoutConfig,
  ProjectSummary,
} from './types/workspace';
import { DEFAULT_PROJECT_LAYOUT } from './data/defaultWorkspace';
import { MarkdownEditorPane, type MarkdownEditorHandle } from './components/MarkdownEditorPane';
import { MarkdownPreviewPane } from './components/MarkdownPreviewPane';
import { NotesPane } from './components/NotesPane';
import { ProjectSwitcher } from './components/ProjectSwitcher';
import { ProjectWelcomeView } from './components/ProjectWelcomeView';
import { buildExportHtmlFragment, exportStoryAsHtml, exportStoryAsRtf } from './utils/exporters';
import { countWords } from './utils/markdown';
import {
  createNewProject,
  importProjectFromFileList,
  loadPreferences,
  loadRecentProjects,
  normalizeProjectLayout,
  openProjectViaNativePicker,
  openRecentProject,
  persistChapterDelete,
  persistChapterRename,
  persistChapterWrite,
  persistNoteFolderCreate,
  persistNoteNodeDelete,
  persistNoteNodeRename,
  persistNoteWrite,
  persistProjectConfig,
  recordRecentProject,
  removeRecentProject,
  sanitizeFileName,
  savePreferences,
} from './services/projectStorage';

export default function App() {
  const [preferences, setPreferences] = useState<AppPreferences>(loadPreferences);
  const [project, setProject] = useState<ProjectData | null>(null);
  const [recentProjects, setRecentProjects] = useState<ProjectSummary[]>(loadRecentProjects);

  const [cursor, setCursor] = useState<CursorPosition>({ line: 1, col: 1, offset: 0 });

  // Resizable split ratios & pane visibility
  const [leftWidthPct, setLeftWidthPct] = useState(DEFAULT_PROJECT_LAYOUT.leftWidthPct);
  const [topRightHeightPct, setTopRightHeightPct] = useState(
    DEFAULT_PROJECT_LAYOUT.topRightHeightPct
  );
  const [previewHidden, setPreviewHidden] = useState(DEFAULT_PROJECT_LAYOUT.previewHidden);
  const [notesHidden, setNotesHidden] = useState(DEFAULT_PROJECT_LAYOUT.notesHidden);
  const [notesTreeOpen, setNotesTreeOpen] = useState(preferences.notesTreeOpen);

  // Header & error banner UI state
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [projectError, setProjectError] = useState<string | null>(null);

  const editorRef = useRef<MarkdownEditorHandle | null>(null);
  const mainContainerRef = useRef<HTMLDivElement | null>(null);
  const rightColumnRef = useRef<HTMLDivElement | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const projectRef = useRef<ProjectData | null>(project);
  projectRef.current = project;

  const currentLayout = useMemo<ProjectLayoutConfig>(
    () => ({
      leftWidthPct,
      topRightHeightPct,
      previewHidden,
      notesHidden,
      notesTreeOpen,
    }),
    [leftWidthPct, topRightHeightPct, previewHidden, notesHidden, notesTreeOpen]
  );
  const layoutRef = useRef<ProjectLayoutConfig>(currentLayout);
  layoutRef.current = currentLayout;

  const saveConfigForProject = useCallback(
    (proj: ProjectData, layoutOverride?: ProjectLayoutConfig) => {
      const nextLayout = layoutOverride ?? layoutRef.current;
      layoutRef.current = nextLayout;
      void persistProjectConfig(proj, nextLayout);
    },
    []
  );

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (preferences.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [preferences.theme]);

  // Persist user preferences
  useEffect(() => {
    savePreferences(preferences);
  }, [preferences]);

  // Close export menu when clicking outside
  useEffect(() => {
    if (!exportMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [exportMenuOpen]);

  const showNotice = useCallback((message: string) => {
    setSaveNotice(message);
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      setSaveNotice(null);
    }, 1800);
  }, []);

  // Intercept Cmd/Ctrl+S for instant save confirmation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        const current = projectRef.current;
        if (!current) return;
        void persistProjectConfig(current, layoutRef.current);
        const activeChap =
          current.chapters.find((c) => c.id === current.activeChapterId) || current.chapters[0];
        if (activeChap) {
          void persistChapterWrite(current, activeChap);
        }
        showNotice('Saved');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showNotice]);

  // Flush active project configuration on window unload
  useEffect(() => {
    const handleBeforeUnload = () => {
      const current = projectRef.current;
      if (current) {
        void persistProjectConfig(current, layoutRef.current, { fireAndForget: true });
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  const activeChapter = useMemo(() => {
    if (!project) return null;
    return (
      project.chapters.find((c) => c.id === project.activeChapterId) || project.chapters[0] || null
    );
  }, [project]);

  const totalManuscriptWords = useMemo(() => {
    if (!project) return 0;
    return project.chapters.reduce((sum, ch) => sum + countWords(ch.content), 0);
  }, [project]);

  // Dragging horizontal splitter (Left Editor | Right Preview+Notes)
  const startHorizontalResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const container = mainContainerRef.current;
    if (!container) return;

    let latestPct = layoutRef.current.leftWidthPct;
    const onMove = (moveEvent: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      const pct = ((moveEvent.clientX - rect.left) / rect.width) * 100;
      latestPct = Math.min(72, Math.max(28, pct));
      setLeftWidthPct(latestPct);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      document.body.style.cursor = '';
      if (projectRef.current) {
        saveConfigForProject(projectRef.current, {
          ...layoutRef.current,
          leftWidthPct: latestPct,
        });
      }
    };
    document.body.style.cursor = 'col-resize';
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Dragging vertical splitter (Top Preview | Bottom Notes)
  const startVerticalResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const column = rightColumnRef.current;
    if (!column) return;

    let latestPct = layoutRef.current.topRightHeightPct;
    const onMove = (moveEvent: PointerEvent) => {
      const rect = column.getBoundingClientRect();
      const pct = ((moveEvent.clientY - rect.top) / rect.height) * 100;
      latestPct = Math.min(78, Math.max(22, pct));
      setTopRightHeightPct(latestPct);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      document.body.style.cursor = '';
      if (projectRef.current) {
        saveConfigForProject(projectRef.current, {
          ...layoutRef.current,
          topRightHeightPct: latestPct,
        });
      }
    };
    document.body.style.cursor = 'row-resize';
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // --- Project Switching Actions ---
  const activateLoadedProject = (loaded: ProjectData) => {
    const restoredLayout = normalizeProjectLayout(loaded.layout, preferences.notesTreeOpen);
    setLeftWidthPct(restoredLayout.leftWidthPct);
    setTopRightHeightPct(restoredLayout.topRightHeightPct);
    setPreviewHidden(restoredLayout.previewHidden);
    setNotesHidden(restoredLayout.notesHidden);
    setNotesTreeOpen(restoredLayout.notesTreeOpen);
    layoutRef.current = restoredLayout;

    setProjectError(null);
    setProject(loaded);
    const updatedRecent = recordRecentProject(loaded.summary);
    setRecentProjects(updatedRecent);
    void persistProjectConfig(loaded, restoredLayout);
  };

  const handleCreateProject = async (params: { name: string; authorName: string }) => {
    const res = await createNewProject(params);
    if (!res.ok) {
      if (!res.canceled && res.error) {
        setProjectError(res.error);
      }
      return;
    }
    activateLoadedProject(res.project);
    showNotice(`Created "${res.project.summary.name}"`);
  };

  const handleOpenProjectPicker = async () => {
    const res = await openProjectViaNativePicker();
    if (res === 'use-file-input') {
      if (folderInputRef.current) {
        folderInputRef.current.value = '';
        folderInputRef.current.click();
      }
      return;
    }
    if (!res.ok) {
      if (!res.canceled && res.error) {
        setProjectError(res.error);
      }
      return;
    }
    activateLoadedProject(res.project);
    showNotice(`Opened "${res.project.summary.name}"`);
  };

  const handleFolderInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const res = await importProjectFromFileList(files);
    if (!res.ok) {
      if (!res.canceled && res.error) {
        setProjectError(res.error);
      }
      return;
    }
    activateLoadedProject(res.project);
    showNotice(`Opened "${res.project.summary.name}"`);
  };

  const handleSelectRecent = async (summary: ProjectSummary) => {
    const res = await openRecentProject(summary);
    if (!res.ok) {
      if (res.error) {
        setProjectError(res.error);
      }
      return;
    }
    activateLoadedProject(res.project);
    showNotice(`Opened "${res.project.summary.name}"`);
  };

  const handleRemoveRecent = (id: string) => {
    setRecentProjects(removeRecentProject(id));
  };

  const handleRenameActiveProject = (newName: string) => {
    setProject((prev) => {
      if (!prev) return prev;
      const next: ProjectData = {
        ...prev,
        summary: { ...prev.summary, name: newName },
      };
      saveConfigForProject(next);
      setRecentProjects(recordRecentProject(next.summary));
      return next;
    });
  };

  // --- Chapter Actions ---
  const handleSelectChapter = (id: string) => {
    setProject((prev) => {
      if (!prev) return prev;
      const next = { ...prev, activeChapterId: id };
      saveConfigForProject(next);
      return next;
    });
  };

  const handleAddChapter = () => {
    if (!project) return;
    const nextNum = project.chapters.length + 1;
    const baseTitle = `Chapter ${nextNum}: Untitled`;
    const fileName = `${sanitizeFileName(baseTitle, `Chapter ${nextNum}`)}.md`;
    const newId = `chap-${Date.now()}`;
    const newChapter: Chapter = {
      id: newId,
      title: baseTitle,
      fileName,
      content: `# ${baseTitle}\n\n`,
      updatedAt: Date.now(),
    };
    setProject((prev) => {
      if (!prev) return prev;
      const next = {
        ...prev,
        chapters: [...prev.chapters, newChapter],
        activeChapterId: newId,
      };
      void persistChapterWrite(next, newChapter);
      saveConfigForProject(next);
      return next;
    });
  };

  const handleRenameChapter = (id: string, newTitle: string) => {
    setProject((prev) => {
      if (!prev) return prev;
      const existing = prev.chapters.find((c) => c.id === id);
      if (!existing) return prev;
      const oldFileName = existing.fileName;
      const newFileName = `${sanitizeFileName(newTitle, 'Chapter')}.md`;
      const updatedChapter: Chapter = {
        ...existing,
        title: newTitle,
        fileName: newFileName,
        updatedAt: Date.now(),
      };
      const next = {
        ...prev,
        chapters: prev.chapters.map((c) => (c.id === id ? updatedChapter : c)),
      };
      void persistChapterRename(next, oldFileName, updatedChapter);
      saveConfigForProject(next);
      return next;
    });
  };

  const handleDeleteChapter = (id: string) => {
    setProject((prev) => {
      if (!prev || prev.chapters.length <= 1) return prev;
      const target = prev.chapters.find((c) => c.id === id);
      const remaining = prev.chapters.filter((c) => c.id !== id);
      const nextActive = prev.activeChapterId === id ? remaining[0].id : prev.activeChapterId;
      const next = {
        ...prev,
        chapters: remaining,
        activeChapterId: nextActive,
      };
      if (target) {
        void persistChapterDelete(next, target);
      }
      saveConfigForProject(next);
      return next;
    });
  };

  const handleUpdateChapterContent = useCallback((content: string) => {
    setProject((prev) => {
      if (!prev) return prev;
      let changedChapter: Chapter | null = null;
      const chapters = prev.chapters.map((c) => {
        if (c.id === prev.activeChapterId) {
          changedChapter = { ...c, content, updatedAt: Date.now() };
          return changedChapter;
        }
        return c;
      });
      const next = { ...prev, chapters };
      if (changedChapter) {
        void persistChapterWrite(next, changedChapter);
      }
      return next;
    });
  }, []);

  // --- Notes Tree Actions ---
  const handleToggleFolder = (id: string) => {
    setProject((prev) => {
      if (!prev) return prev;
      const next = {
        ...prev,
        notes: prev.notes.map((n) => (n.id === id ? { ...n, expanded: !n.expanded } : n)),
      };
      saveConfigForProject(next);
      return next;
    });
  };

  const handleCreateNote = (parentId: string | null) => {
    if (!project) return;
    const existingCount = project.notes.filter((n) => n.type === 'note').length + 1;
    const name = `Untitled Note ${existingCount}.md`;
    const parentFolder = parentId ? project.notes.find((n) => n.id === parentId) : null;
    const relPath = parentFolder ? `${parentFolder.relPath}/${name}` : name;
    const newId = `note-${Date.now()}`;
    const newNote: NoteNode = {
      id: newId,
      parentId,
      name,
      type: 'note',
      relPath,
      content: `# Untitled Note ${existingCount}\n\n`,
      updatedAt: Date.now(),
    };
    const nextLayout = { ...layoutRef.current, notesTreeOpen: true };
    setNotesTreeOpen(true);
    setPreferences((p) => ({ ...p, notesTreeOpen: true }));
    setProject((prev) => {
      if (!prev) return prev;
      const next = {
        ...prev,
        notes: [
          ...prev.notes.map((n) => (n.id === parentId ? { ...n, expanded: true } : n)),
          newNote,
        ],
        activeNoteId: newId,
      };
      void persistNoteWrite(next, newNote);
      saveConfigForProject(next, nextLayout);
      return next;
    });
  };

  const handleCreateFolder = (parentId: string | null) => {
    if (!project) return;
    const existingCount = project.notes.filter((n) => n.type === 'folder').length + 1;
    const name = `New Folder ${existingCount}`;
    const parentFolder = parentId ? project.notes.find((n) => n.id === parentId) : null;
    const relPath = parentFolder ? `${parentFolder.relPath}/${name}` : name;
    const newId = `folder-${Date.now()}`;
    const newFolder: NoteNode = {
      id: newId,
      parentId,
      name,
      type: 'folder',
      relPath,
      expanded: true,
      updatedAt: Date.now(),
    };
    const nextLayout = { ...layoutRef.current, notesTreeOpen: true };
    setNotesTreeOpen(true);
    setPreferences((p) => ({ ...p, notesTreeOpen: true }));
    setProject((prev) => {
      if (!prev) return prev;
      const next = {
        ...prev,
        notes: [...prev.notes, newFolder],
      };
      void persistNoteFolderCreate(next, newFolder);
      saveConfigForProject(next, nextLayout);
      return next;
    });
  };

  const handleRenameNode = (id: string, rawName: string) => {
    setProject((prev) => {
      if (!prev) return prev;
      const target = prev.notes.find((n) => n.id === id);
      if (!target) return prev;

      const cleanBase = sanitizeFileName(rawName, target.name);
      const finalName =
        target.type === 'note' && !cleanBase.toLowerCase().endsWith('.md')
          ? `${cleanBase}.md`
          : cleanBase;

      const oldRelPath = target.relPath;
      const slashIdx = oldRelPath.lastIndexOf('/');
      const newRelPath =
        slashIdx >= 0 ? `${oldRelPath.slice(0, slashIdx)}/${finalName}` : finalName;

      const oldPrefix = `${oldRelPath}/`;
      const newPrefix = `${newRelPath}/`;

      const descendantNotes: NoteNode[] = [];
      let updatedTarget: NoteNode = target;

      const updatedNotes = prev.notes.map((n) => {
        if (n.id === id) {
          updatedTarget = {
            ...n,
            name: finalName,
            relPath: newRelPath,
            updatedAt: Date.now(),
          };
          return updatedTarget;
        }
        if (target.type === 'folder' && n.relPath.startsWith(oldPrefix)) {
          const updatedChild: NoteNode = {
            ...n,
            relPath: `${newPrefix}${n.relPath.slice(oldPrefix.length)}`,
            updatedAt: Date.now(),
          };
          descendantNotes.push(updatedChild);
          return updatedChild;
        }
        return n;
      });

      const next = { ...prev, notes: updatedNotes };
      void persistNoteNodeRename(next, oldRelPath, updatedTarget, descendantNotes);
      saveConfigForProject(next);
      return next;
    });
  };

  const handleDeleteNode = (id: string) => {
    setProject((prev) => {
      if (!prev) return prev;
      const target = prev.notes.find((n) => n.id === id);
      const toDelete = new Set<string>([id]);
      let added = true;
      while (added) {
        added = false;
        for (const node of prev.notes) {
          if (node.parentId && toDelete.has(node.parentId) && !toDelete.has(node.id)) {
            toDelete.add(node.id);
            added = true;
          }
        }
      }
      const remaining = prev.notes.filter((n) => !toDelete.has(n.id));
      let nextActive = prev.activeNoteId;
      if (nextActive && toDelete.has(nextActive)) {
        const firstNote = remaining.find((n) => n.type === 'note');
        nextActive = firstNote ? firstNote.id : null;
      }
      const next = {
        ...prev,
        notes: remaining,
        activeNoteId: nextActive,
      };
      if (target) {
        void persistNoteNodeDelete(next, target.relPath);
      }
      saveConfigForProject(next);
      return next;
    });
  };

  const handleMoveNode = (nodeId: string, targetParentId: string | null) => {
    setProject((prev) => {
      if (!prev) return prev;
      const target = prev.notes.find((n) => n.id === nodeId);
      if (!target || target.parentId === targetParentId) return prev;

      let destFolder: NoteNode | null = null;
      if (targetParentId !== null) {
        destFolder =
          prev.notes.find((n) => n.id === targetParentId && n.type === 'folder') || null;
        if (!destFolder) return prev;

        // Guard against moving a folder into itself or a descendant
        if (target.type === 'folder') {
          let cursorId: string | null = destFolder.id;
          while (cursorId) {
            if (cursorId === target.id) return prev;
            const parent = prev.notes.find((n) => n.id === cursorId);
            cursorId = parent ? parent.parentId : null;
          }
        }
      }

      const duplicate = prev.notes.some(
        (n) =>
          n.id !== target.id &&
          n.parentId === targetParentId &&
          n.name.toLowerCase() === target.name.toLowerCase()
      );
      if (duplicate) {
        setProjectError(
          `Cannot move "${target.name}": an item with that name already exists in the destination.`
        );
        return prev;
      }

      const oldRelPath = target.relPath;
      const newRelPath = destFolder ? `${destFolder.relPath}/${target.name}` : target.name;
      const oldPrefix = `${oldRelPath}/`;
      const newPrefix = `${newRelPath}/`;

      const descendantNotes: NoteNode[] = [];
      let updatedTarget: NoteNode = target;

      const updatedNotes = prev.notes.map((n) => {
        if (n.id === target.id) {
          updatedTarget = {
            ...n,
            parentId: targetParentId,
            relPath: newRelPath,
            updatedAt: Date.now(),
          };
          return updatedTarget;
        }
        if (targetParentId && n.id === targetParentId && n.type === 'folder') {
          return { ...n, expanded: true };
        }
        if (target.type === 'folder' && n.relPath.startsWith(oldPrefix)) {
          const updatedChild: NoteNode = {
            ...n,
            relPath: `${newPrefix}${n.relPath.slice(oldPrefix.length)}`,
            updatedAt: Date.now(),
          };
          descendantNotes.push(updatedChild);
          return updatedChild;
        }
        return n;
      });

      const next = { ...prev, notes: updatedNotes };
      void persistNoteNodeRename(next, oldRelPath, updatedTarget, descendantNotes);
      saveConfigForProject(next);
      return next;
    });
  };

  const handleUpdateNoteContent = useCallback((id: string, markdown: string) => {
    setProject((prev) => {
      if (!prev) return prev;
      let updatedNote: NoteNode | null = null;
      const notes = prev.notes.map((n) => {
        if (n.id === id) {
          updatedNote = { ...n, content: markdown, updatedAt: Date.now() };
          return updatedNote;
        }
        return n;
      });
      const next = { ...prev, notes };
      if (updatedNote) {
        void persistNoteWrite(next, updatedNote);
      }
      return next;
    });
  }, []);

  const handleJumpToLine = useCallback((line: number) => {
    editorRef.current?.focusLine(line);
  }, []);

  const runExport = (format: 'html' | 'rtf', scope: 'chapter' | 'manuscript') => {
    if (!project || !activeChapter) return;
    const opts = {
      storyTitle: project.summary.name,
      authorName: project.summary.authorName,
      chapters: project.chapters,
      activeChapterId: activeChapter.id,
      scope,
    };
    if (format === 'html') {
      exportStoryAsHtml(opts);
      showNotice(`Exported ${scope === 'chapter' ? 'chapter' : 'manuscript'} HTML`);
    } else {
      exportStoryAsRtf(opts);
      showNotice(`Exported ${scope === 'chapter' ? 'chapter' : 'manuscript'} RTF`);
    }
    setExportMenuOpen(false);
  };

  const copyRawHtml = async (scope: 'chapter' | 'manuscript') => {
    if (!project || !activeChapter) return;
    const fragment = buildExportHtmlFragment({
      storyTitle: project.summary.name,
      authorName: project.summary.authorName,
      chapters: project.chapters,
      activeChapterId: activeChapter.id,
      scope,
    });
    try {
      await navigator.clipboard.writeText(fragment);
      showNotice('Copied Pandoc HTML');
    } catch {
      showNotice('Clipboard unavailable');
    }
    setExportMenuOpen(false);
  };

  const handleTogglePreviewHide = () => {
    const nextPreviewHidden = !previewHidden;
    const nextNotesHidden = nextPreviewHidden && notesHidden ? false : notesHidden;
    setPreviewHidden(nextPreviewHidden);
    if (nextNotesHidden !== notesHidden) {
      setNotesHidden(nextNotesHidden);
    }
    if (projectRef.current) {
      saveConfigForProject(projectRef.current, {
        ...layoutRef.current,
        previewHidden: nextPreviewHidden,
        notesHidden: nextNotesHidden,
      });
    }
  };

  const handleToggleNotesHide = () => {
    const nextNotesHidden = !notesHidden;
    const nextPreviewHidden = nextNotesHidden && previewHidden ? false : previewHidden;
    setNotesHidden(nextNotesHidden);
    if (nextPreviewHidden !== previewHidden) {
      setPreviewHidden(nextPreviewHidden);
    }
    if (projectRef.current) {
      saveConfigForProject(projectRef.current, {
        ...layoutRef.current,
        previewHidden: nextPreviewHidden,
        notesHidden: nextNotesHidden,
      });
    }
  };

  const handleToggleNotesTree = () => {
    const nextTreeOpen = !notesTreeOpen;
    setNotesTreeOpen(nextTreeOpen);
    setPreferences((prev) => ({
      ...prev,
      notesTreeOpen: nextTreeOpen,
    }));
    if (projectRef.current) {
      saveConfigForProject(projectRef.current, {
        ...layoutRef.current,
        notesTreeOpen: nextTreeOpen,
      });
    }
  };

  return (
    <>
      {/* Hidden browser folder picker fallback */}
      <input
        ref={folderInputRef}
        type="file"
        className="hidden"
        onChange={handleFolderInputChange}
        {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
      />

      {!project || !activeChapter ? (
        <ProjectWelcomeView
          recentProjects={recentProjects}
          theme={preferences.theme}
          error={projectError}
          onDismissError={() => setProjectError(null)}
          onToggleTheme={() =>
            setPreferences((prev) => ({
              ...prev,
              theme: prev.theme === 'light' ? 'dark' : 'light',
            }))
          }
          onCreateProject={handleCreateProject}
          onOpenProjectPicker={handleOpenProjectPicker}
          onSelectRecent={handleSelectRecent}
          onRemoveRecent={handleRemoveRecent}
        />
      ) : (
        <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#f7f5f0] text-[#1c1917] dark:bg-[#121211] dark:text-[#e7e5e4]">
          {/* Clean Workspace Top Bar */}
          <header className="flex h-12 shrink-0 items-center justify-between gap-6 border-b border-[#e4dfd5] bg-[#f4f1ea] px-4 dark:border-[#2e2c29] dark:bg-[#181716]">
            {/* Left: Brand Wordmark + Project Switcher */}
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="font-serif text-lg font-semibold tracking-tight text-[#1c1917] whitespace-nowrap shrink-0 dark:text-[#fafaf9]">
                Folio
              </span>
              <span aria-hidden="true" className="text-[#c5beb2] dark:text-[#3e3b37]">
                /
              </span>
              <ProjectSwitcher
                activeProject={project.summary}
                recentProjects={recentProjects}
                onCreateProject={handleCreateProject}
                onOpenProjectPicker={handleOpenProjectPicker}
                onSelectRecent={handleSelectRecent}
                onRemoveRecent={handleRemoveRecent}
                onRenameActiveProject={handleRenameActiveProject}
                onCloseProject={() => {
                  if (projectRef.current) {
                    saveConfigForProject(projectRef.current);
                  }
                  setProjectError(null);
                  setProject(null);
                }}
              />
            </div>

            {/* Center/Right Quiet Unboxed Metadata */}
            <div className="hidden md:flex items-center gap-2 text-xs text-[#78716c] tabular-nums dark:text-[#a8a29e]">
              {saveNotice ? (
                <span className="font-medium text-[#9f1239] dark:text-[#fb7185]">
                  {saveNotice}
                </span>
              ) : (
                <>
                  <span>{totalManuscriptWords.toLocaleString()} manuscript words</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {project.chapters.length}{' '}
                    {project.chapters.length === 1 ? 'chapter' : 'chapters'}
                  </span>
                </>
              )}
            </div>

            {/* Right: Theme Switch + Export Dropdown */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  setPreferences((prev) => ({
                    ...prev,
                    theme: prev.theme === 'light' ? 'dark' : 'light',
                  }))
                }
                aria-label={
                  preferences.theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'
                }
                title={preferences.theme === 'light' ? 'Dark mode' : 'Light mode'}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#e4dfd5] bg-white text-[#57534e] transition-colors hover:text-[#1c1917] focus-visible:outline-2 focus-visible:outline-[#9f1239] dark:border-[#2e2c29] dark:bg-[#21201e] dark:text-[#a8a29e] dark:hover:text-[#fafaf9]"
              >
                {preferences.theme === 'light' ? (
                  <Moon className="h-4 w-4" />
                ) : (
                  <Sun className="h-4 w-4" />
                )}
              </button>

              <div className="relative" ref={exportMenuRef}>
                <button
                  type="button"
                  onClick={() => setExportMenuOpen((o) => !o)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#9f1239] px-3 text-xs font-medium text-white transition-colors hover:bg-[#881337] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#9f1239] dark:bg-[#e11d48] dark:hover:bg-[#be123c]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export</span>
                </button>

                {exportMenuOpen && (
                  <div className="absolute top-full right-0 z-40 mt-1.5 w-64 rounded-lg border border-[#e4dfd5] bg-white p-1.5 shadow-lg dark:border-[#2e2c29] dark:bg-[#1e1d1b]">
                    <div className="px-2.5 py-1 text-[11px] font-medium text-[#78716c] dark:text-[#a8a29e]">
                      Current Chapter
                    </div>
                    <button
                      type="button"
                      onClick={() => runExport('html', 'chapter')}
                      className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-xs font-medium text-[#1c1917] transition-colors hover:bg-[#f4f1ea] dark:text-[#e7e5e4] dark:hover:bg-[#2a2825]"
                    >
                      <FileCode2 className="h-3.5 w-3.5 text-[#9f1239] dark:text-[#fb7185]" />
                      <span>Export Chapter as HTML (.html)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => runExport('rtf', 'chapter')}
                      className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-xs font-medium text-[#1c1917] transition-colors hover:bg-[#f4f1ea] dark:text-[#e7e5e4] dark:hover:bg-[#2a2825]"
                    >
                      <FileText className="h-3.5 w-3.5 text-[#9f1239] dark:text-[#fb7185]" />
                      <span>Export Chapter as RTF (.rtf)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => copyRawHtml('chapter')}
                      className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-xs font-medium text-[#1c1917] transition-colors hover:bg-[#f4f1ea] dark:text-[#e7e5e4] dark:hover:bg-[#2a2825]"
                    >
                      <Copy className="h-3.5 w-3.5 text-[#57534e] dark:text-[#a8a29e]" />
                      <span>Copy Chapter HTML</span>
                    </button>

                    {project.chapters.length > 1 && (
                      <>
                        <div className="my-1.5 h-px bg-[#e4dfd5] dark:bg-[#2e2c29]" />
                        <div className="px-2.5 py-1 text-[11px] font-medium text-[#78716c] dark:text-[#a8a29e]">
                          Full Manuscript ({project.chapters.length} chapters)
                        </div>
                        <button
                          type="button"
                          onClick={() => runExport('html', 'manuscript')}
                          className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-xs font-medium text-[#1c1917] transition-colors hover:bg-[#f4f1ea] dark:text-[#e7e5e4] dark:hover:bg-[#2a2825]"
                        >
                          <FileCode2 className="h-3.5 w-3.5 text-[#57534e] dark:text-[#a8a29e]" />
                          <span>Export All Chapters (.html)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => runExport('rtf', 'manuscript')}
                          className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-xs font-medium text-[#1c1917] transition-colors hover:bg-[#f4f1ea] dark:text-[#e7e5e4] dark:hover:bg-[#2a2825]"
                        >
                          <FileText className="h-3.5 w-3.5 text-[#57534e] dark:text-[#a8a29e]" />
                          <span>Export All Chapters (.rtf)</span>
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          </header>

          {/* Invalid Project Folder / Storage Error Banner */}
          {projectError && (
            <div
              role="alert"
              className="flex shrink-0 items-center justify-between gap-3 border-b border-red-200 bg-red-50 px-4 py-2 text-xs text-red-900 dark:border-red-900/50 dark:bg-red-950/60 dark:text-red-200"
            >
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                <span>{projectError}</span>
              </div>
              <button
                type="button"
                onClick={() => setProjectError(null)}
                aria-label="Dismiss error message"
                className="rounded p-1 hover:bg-red-200/50 dark:hover:bg-red-900/50"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Main Three-Pane Split Workbench */}
          <main
            ref={mainContainerRef}
            className="flex min-h-0 flex-1 flex-col lg:flex-row overflow-hidden"
          >
            {/* Left Pane: Monospace Plain-Text Markdown Editor */}
            <div
              style={{ ['--pane-w' as string]: `${leftWidthPct}%` }}
              className="h-1/2 lg:h-full w-full lg:w-[var(--pane-w)] shrink-0 min-h-0 min-w-0 overflow-hidden"
            >
              <MarkdownEditorPane
                ref={editorRef}
                projectId={project.summary.id}
                chapters={project.chapters}
                activeChapter={activeChapter}
                vimEnabled={preferences.vimEnabled}
                cursor={cursor}
                onSelectChapter={handleSelectChapter}
                onAddChapter={handleAddChapter}
                onRenameChapter={handleRenameChapter}
                onDeleteChapter={handleDeleteChapter}
                onChangeContent={handleUpdateChapterContent}
                onCursorChange={setCursor}
                onToggleVim={() =>
                  setPreferences((prev) => ({ ...prev, vimEnabled: !prev.vimEnabled }))
                }
                onSaveNotice={() => showNotice('Saved')}
              />
            </div>

            {/* Horizontal Resize Divider (Desktop) */}
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize editor and right panes"
              onPointerDown={startHorizontalResize}
              className="hidden lg:flex w-1.5 shrink-0 cursor-col-resize items-center justify-center border-x border-[#e4dfd5] bg-[#f4f1ea] transition-colors hover:bg-[#e5dfd2] dark:border-[#2e2c29] dark:bg-[#191817] dark:hover:bg-[#2a2825]"
            >
              <span className="h-8 w-0.5 rounded-full bg-[#c5beb2] dark:bg-[#3e3b37]" />
            </div>

            {/* Right Side: Vertically Split between Preview (Top) and Notes (Bottom) */}
            <div
              ref={rightColumnRef}
              className="flex h-1/2 lg:h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden border-t border-[#e4dfd5] lg:border-t-0 dark:border-[#2e2c29]"
            >
              {/* Top Right: Live Markdown Preview */}
              <div
                style={
                  !previewHidden && !notesHidden
                    ? { ['--pane-h' as string]: `${topRightHeightPct}%` }
                    : undefined
                }
                className={
                  previewHidden
                    ? 'shrink-0 border-b border-[#e4dfd5] dark:border-[#2e2c29]'
                    : notesHidden
                      ? 'min-h-0 flex-1 overflow-hidden'
                      : 'h-1/2 lg:h-[var(--pane-h)] shrink-0 min-h-0 overflow-hidden'
                }
              >
                <MarkdownPreviewPane
                  content={activeChapter.content}
                  cursor={cursor}
                  hidden={previewHidden}
                  onToggleHide={handleTogglePreviewHide}
                  onJumpToLine={handleJumpToLine}
                />
              </div>

              {/* Vertical Resize Divider (only shown when both right panes are visible) */}
              {!previewHidden && !notesHidden && (
                <div
                  role="separator"
                  aria-orientation="horizontal"
                  aria-label="Resize preview and notes panes"
                  onPointerDown={startVerticalResize}
                  className="flex h-1.5 shrink-0 cursor-row-resize items-center justify-center border-y border-[#e4dfd5] bg-[#f4f1ea] transition-colors hover:bg-[#e5dfd2] dark:border-[#2e2c29] dark:bg-[#191817] dark:hover:bg-[#2a2825]"
                >
                  <span className="h-0.5 w-8 rounded-full bg-[#c5beb2] dark:bg-[#3e3b37]" />
                </div>
              )}

              {/* Bottom Right: Notes with Collapsible File Tree + WYSIWYG Markdown */}
              <div
                className={
                  notesHidden
                    ? 'shrink-0 border-t border-[#e4dfd5] dark:border-[#2e2c29]'
                    : 'min-h-0 flex-1 overflow-hidden'
                }
              >
                <NotesPane
                  projectId={project.summary.id}
                  notes={project.notes}
                  activeNoteId={project.activeNoteId}
                  treeOpen={notesTreeOpen}
                  hidden={notesHidden}
                  onToggleHide={handleToggleNotesHide}
                  onToggleTree={handleToggleNotesTree}
                  onSelectNote={(id) =>
                    setProject((prev) => {
                      if (!prev) return prev;
                      const next = { ...prev, activeNoteId: id };
                      saveConfigForProject(next);
                      return next;
                    })
                  }
                  onToggleFolder={handleToggleFolder}
                  onCreateNote={handleCreateNote}
                  onCreateFolder={handleCreateFolder}
                  onRenameNode={handleRenameNode}
                  onDeleteNode={handleDeleteNode}
                  onMoveNode={handleMoveNode}
                  onUpdateNoteContent={handleUpdateNoteContent}
                />
              </div>
            </div>
          </main>
        </div>
      )}
    </>
  );
}
