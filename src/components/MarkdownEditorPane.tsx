import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Compartment, EditorState } from '@codemirror/state';
import {
  EditorView,
  drawSelection,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { searchKeymap } from '@codemirror/search';
import { Vim, getCM, vim } from '@replit/codemirror-vim';
import { Check, ChevronDown, Plus, Trash2, Edit3 } from 'lucide-react';
import type { Chapter, CursorPosition, VimModeState } from '../types/workspace';
import { countWords } from '../utils/markdown';

export interface MarkdownEditorHandle {
  focusLine: (lineNumber: number) => void;
  focusEditor: () => void;
}

interface MarkdownEditorPaneProps {
  projectId: string;
  chapters: Chapter[];
  activeChapter: Chapter;
  vimEnabled: boolean;
  cursor: CursorPosition;
  onSelectChapter: (id: string) => void;
  onAddChapter: () => void;
  onRenameChapter: (id: string, newTitle: string) => void;
  onDeleteChapter: (id: string) => void;
  onChangeContent: (content: string) => void;
  onCursorChange: (cursor: CursorPosition) => void;
  onToggleVim: () => void;
  onSaveNotice: () => void;
}

export const MarkdownEditorPane = React.forwardRef<MarkdownEditorHandle, MarkdownEditorPaneProps>(
  function MarkdownEditorPane(
    {
      projectId,
      chapters,
      activeChapter,
      vimEnabled,
      cursor,
      onSelectChapter,
      onAddChapter,
      onRenameChapter,
      onDeleteChapter,
      onChangeContent,
      onCursorChange,
      onToggleVim,
      onSaveNotice,
    },
    ref
  ) {
    const hostRef = useRef<HTMLDivElement | null>(null);
    const viewRef = useRef<EditorView | null>(null);
    const vimCompartmentRef = useRef(new Compartment());
    const [vimMode, setVimMode] = useState<VimModeState>('NORMAL');
    const [chapterMenuOpen, setChapterMenuOpen] = useState(false);
    const [editingChapterId, setEditingChapterId] = useState<string | null>(null);
    const [draftTitle, setDraftTitle] = useState('');
    const menuRef = useRef<HTMLDivElement | null>(null);

    const onChangeRef = useRef(onChangeContent);
    const onCursorRef = useRef(onCursorChange);
    const onSaveNoticeRef = useRef(onSaveNotice);
    const activeChapterIdRef = useRef(activeChapter.id);

    onChangeRef.current = onChangeContent;
    onCursorRef.current = onCursorChange;
    onSaveNoticeRef.current = onSaveNotice;
    activeChapterIdRef.current = activeChapter.id;

    useImperativeHandle(ref, () => ({
      focusLine: (lineNumber: number) => {
        const view = viewRef.current;
        if (!view) return;
        const clampedLine = Math.max(1, Math.min(lineNumber, view.state.doc.lines));
        const lineInfo = view.state.doc.line(clampedLine);
        view.dispatch({
          selection: { anchor: lineInfo.from },
          effects: EditorView.scrollIntoView(lineInfo.from, { y: 'center' }),
        });
        view.focus();
      },
      focusEditor: () => {
        viewRef.current?.focus();
      },
    }));

    // Close chapter dropdown when clicking outside
    useEffect(() => {
      if (!chapterMenuOpen) return;
      const handleOutside = (e: MouseEvent) => {
        if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
          setChapterMenuOpen(false);
          setEditingChapterId(null);
        }
      };
      document.addEventListener('mousedown', handleOutside);
      return () => document.removeEventListener('mousedown', handleOutside);
    }, [chapterMenuOpen]);

    // Initialize CodeMirror 6 once
    useEffect(() => {
      if (!hostRef.current) return;

      Vim.defineEx('write', 'w', () => {
        onSaveNoticeRef.current();
      });

      const updateListener = EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          onChangeRef.current(update.state.doc.toString());
        }
        if (update.selectionSet || update.docChanged) {
          const head = update.state.selection.main.head;
          const lineObj = update.state.doc.lineAt(head);
          onCursorRef.current({
            line: lineObj.number,
            col: head - lineObj.from + 1,
            offset: head,
          });
        }
      });

      const state = EditorState.create({
        doc: activeChapter.content,
        extensions: [
          vimCompartmentRef.current.of(vimEnabled ? vim() : []),
          lineNumbers(),
          highlightActiveLine(),
          highlightActiveLineGutter(),
          drawSelection(),
          history(),
          EditorView.lineWrapping,
          keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap, indentWithTab]),
          updateListener,
          EditorView.contentAttributes.of({
            'aria-label': 'Markdown story editor',
            spellcheck: 'true',
          }),
        ],
      });

      const view = new EditorView({
        state,
        parent: hostRef.current,
      });

      viewRef.current = view;

      // Initial cursor emission
      onCursorRef.current({ line: 1, col: 1, offset: 0 });

      return () => {
        view.destroy();
        viewRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Sync chapter switches into CodeMirror document
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      const currentText = view.state.doc.toString();
      if (currentText !== activeChapter.content) {
        view.dispatch({
          changes: { from: 0, to: view.state.doc.length, insert: activeChapter.content },
          selection: { anchor: 0 },
          effects: EditorView.scrollIntoView(0, { y: 'start' }),
        });
        onCursorRef.current({ line: 1, col: 1, offset: 0 });
      }
    }, [projectId, activeChapter.id]);

    // Toggle Vim extension dynamically via Compartment
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      view.dispatch({
        effects: vimCompartmentRef.current.reconfigure(vimEnabled ? vim() : []),
      });

      if (vimEnabled) {
        setVimMode('NORMAL');
        const cm = getCM(view);
        if (cm) {
          const onModeChange = (event: { mode?: string; subMode?: string }) => {
            if (event.mode === 'insert') setVimMode('INSERT');
            else if (event.mode === 'replace') setVimMode('REPLACE');
            else if (event.mode === 'visual') {
              setVimMode(event.subMode === 'linewise' ? 'VISUAL LINE' : 'VISUAL');
            } else {
              setVimMode('NORMAL');
            }
          };
          cm.on('vim-mode-change', onModeChange);
          return () => {
            cm.off('vim-mode-change', onModeChange);
          };
        }
      }
    }, [vimEnabled]);

    const wordCount = countWords(activeChapter.content);
    const readingMins = Math.max(1, Math.round(wordCount / 225));

    return (
      <section
        aria-label="Manuscript editor"
        className="flex h-full min-h-0 flex-col bg-white dark:bg-[#171615]"
      >
        {/* Editor Sub-header */}
        <div className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-[#e4dfd5] bg-[#faf9f6] px-4 dark:border-[#2e2c29] dark:bg-[#1b1a18]">
          <div className="relative flex min-w-0 items-center gap-2" ref={menuRef}>
            <button
              type="button"
              onClick={() => setChapterMenuOpen((o) => !o)}
              className="flex min-w-0 items-center gap-1.5 rounded-md px-2 py-1 text-sm font-medium text-[#1c1917] transition-colors hover:bg-[#efece4] focus-visible:outline-2 focus-visible:outline-[#9f1239] dark:text-[#e7e5e4] dark:hover:bg-[#272523]"
              title="Switch or manage chapters"
            >
              <span className="truncate max-w-[230px]">{activeChapter.title}</span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#78716c]" />
            </button>

            {chapterMenuOpen && (
              <div className="absolute top-full left-0 z-30 mt-1.5 w-72 rounded-lg border border-[#e4dfd5] bg-white p-1.5 shadow-lg dark:border-[#2e2c29] dark:bg-[#1e1d1b]">
                <div className="flex items-center justify-between px-2.5 py-1.5 text-xs font-medium text-[#78716c] dark:text-[#a8a29e]">
                  <span>Chapters</span>
                  <button
                    type="button"
                    onClick={() => {
                      onAddChapter();
                      setChapterMenuOpen(false);
                    }}
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium text-[#9f1239] hover:bg-[#9f1239]/10 dark:text-[#fb7185] dark:hover:bg-[#fb7185]/10 whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-3 w-3" />
                    New Chapter
                  </button>
                </div>
                <div className="max-h-60 overflow-y-auto folio-scroll">
                  {chapters.map((ch) => {
                    const isActive = ch.id === activeChapter.id;
                    const isEditing = editingChapterId === ch.id;
                    return (
                      <div
                        key={ch.id}
                        className={`group flex items-center justify-between gap-1.5 rounded-md px-2 py-1.5 text-sm ${
                          isActive
                            ? 'bg-[#f4f1ea] font-medium text-[#1c1917] dark:bg-[#2a2825] dark:text-[#fafaf9]'
                            : 'text-[#44403c] hover:bg-[#f7f5f0] dark:text-[#d6d3d1] dark:hover:bg-[#252320]'
                        }`}
                      >
                        {isEditing ? (
                          <form
                            className="flex flex-1 items-center gap-1"
                            onSubmit={(e) => {
                              e.preventDefault();
                              if (draftTitle.trim()) {
                                onRenameChapter(ch.id, draftTitle.trim());
                              }
                              setEditingChapterId(null);
                            }}
                          >
                            <input
                              type="text"
                              value={draftTitle}
                              onChange={(e) => setDraftTitle(e.target.value)}
                              autoFocus
                              onKeyDown={(e) => {
                                if (e.key === 'Escape') setEditingChapterId(null);
                              }}
                              className="w-full rounded border border-[#d6d0c4] bg-white px-1.5 py-0.5 text-xs text-[#1c1917] outline-none focus:border-[#9f1239] dark:border-[#3e3b37] dark:bg-[#171615] dark:text-[#e7e5e4]"
                            />
                            <button
                              type="submit"
                              aria-label="Save chapter title"
                              className="p-1 text-[#9f1239] dark:text-[#fb7185]"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                          </form>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                onSelectChapter(ch.id);
                                setChapterMenuOpen(false);
                              }}
                              className="flex-1 truncate text-left"
                            >
                              {ch.title}
                            </button>
                            <div className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                              <button
                                type="button"
                                aria-label={`Rename ${ch.title}`}
                                onClick={() => {
                                  setEditingChapterId(ch.id);
                                  setDraftTitle(ch.title);
                                }}
                                className="rounded p-1 text-[#78716c] hover:bg-black/5 hover:text-[#1c1917] dark:hover:bg-white/10 dark:hover:text-[#fafaf9]"
                              >
                                <Edit3 className="h-3 w-3" />
                              </button>
                              {chapters.length > 1 && (
                                <button
                                  type="button"
                                  aria-label={`Delete ${ch.title}`}
                                  onClick={() => {
                                    onDeleteChapter(ch.id);
                                  }}
                                  className="rounded p-1 text-[#78716c] hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <div className="hidden sm:flex items-center gap-2 text-xs text-[#78716c] tabular-nums dark:text-[#a8a29e]">
              <span>{wordCount.toLocaleString()} words</span>
              <span aria-hidden="true">·</span>
              <span>{readingMins} min read</span>
            </div>

            <button
              type="button"
              onClick={onToggleVim}
              aria-pressed={vimEnabled}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#9f1239] ${
                vimEnabled
                  ? 'border-[#9f1239]/35 bg-[#9f1239]/10 text-[#9f1239] dark:border-[#fb7185]/40 dark:bg-[#fb7185]/15 dark:text-[#fb7185]'
                  : 'border-[#e4dfd5] bg-white text-[#57534e] hover:text-[#1c1917] dark:border-[#2e2c29] dark:bg-[#21201e] dark:text-[#a8a29e] dark:hover:text-[#e7e5e4]'
              }`}
            >
              <span>Vim: {vimEnabled ? 'On' : 'Off'}</span>
            </button>
          </div>
        </div>

        {/* CodeMirror Plain Text Monospace Surface */}
        <div className="relative min-h-0 flex-1 overflow-hidden">
          <div ref={hostRef} className="folio-cm-host" />
        </div>

        {/* Quiet Editor Footer: Cursor Position & Vim Mode */}
        <div className="flex h-8 shrink-0 items-center justify-between border-t border-[#e4dfd5] bg-[#faf9f6] px-4 text-xs text-[#78716c] tabular-nums dark:border-[#2e2c29] dark:bg-[#1b1a18] dark:text-[#a8a29e]">
          <div className="flex items-center gap-2 font-mono">
            <span>Markdown</span>
            <span aria-hidden="true">·</span>
            <span>
              Ln {cursor.line}, Col {cursor.col}
            </span>
          </div>

          {vimEnabled ? (
            <div className="flex items-center gap-2 font-mono font-medium text-[#9f1239] dark:text-[#fb7185]">
              <span>{vimMode}</span>
            </div>
          ) : (
            <div className="font-mono text-[11px] text-[#a8a29e] dark:text-[#78716c]">
              Monospace plain text
            </div>
          )}
        </div>
      </section>
    );
  }
);
