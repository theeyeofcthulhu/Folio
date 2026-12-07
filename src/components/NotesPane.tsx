import React, { useEffect, useMemo, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import {
  Bold,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Edit3,
  FilePlus,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Heading1,
  Heading2,
  Italic,
  List,
  ListOrdered,
  Minus,
  PanelLeftClose,
  PanelLeftOpen,
  Quote,
  Trash2,
} from 'lucide-react';
import type { NoteNode } from '../types/workspace';
import { markdownToWysiwygHtml, wysiwygHtmlToMarkdown } from '../utils/markdown';

interface NotesPaneProps {
  projectId: string;
  notes: NoteNode[];
  activeNoteId: string | null;
  treeOpen: boolean;
  hidden: boolean;
  onToggleHide: () => void;
  onToggleTree: () => void;
  onSelectNote: (id: string) => void;
  onToggleFolder: (id: string) => void;
  onCreateNote: (parentId: string | null) => void;
  onCreateFolder: (parentId: string | null) => void;
  onRenameNode: (id: string, name: string) => void;
  onDeleteNode: (id: string) => void;
  onMoveNode: (id: string, targetParentId: string | null) => void;
  onUpdateNoteContent: (id: string, markdown: string) => void;
}

export function NotesPane({
  projectId,
  notes,
  activeNoteId,
  treeOpen,
  hidden,
  onToggleHide,
  onToggleTree,
  onSelectNote,
  onToggleFolder,
  onCreateNote,
  onCreateFolder,
  onRenameNode,
  onDeleteNode,
  onMoveNode,
  onUpdateNoteContent,
}: NotesPaneProps) {
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);

  const activeNote = useMemo(
    () => notes.find((n) => n.id === activeNoteId && n.type === 'note') || null,
    [notes, activeNoteId]
  );

  const activeNoteIdRef = useRef<string | null>(activeNote?.id || null);
  const onUpdateRef = useRef(onUpdateNoteContent);
  activeNoteIdRef.current = activeNote?.id || null;
  onUpdateRef.current = onUpdateNoteContent;

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      Placeholder.configure({
        placeholder: 'Write character arcs, lore, scene beats, or research notes… (supports Markdown shortcuts like #, **, *, -, >)',
      }),
    ],
    content: activeNote ? markdownToWysiwygHtml(activeNote.content || '') : '<p></p>',
    onUpdate: ({ editor: instance }) => {
      const currentId = activeNoteIdRef.current;
      if (!currentId) return;
      const md = wysiwygHtmlToMarkdown(instance.getHTML());
      onUpdateRef.current(currentId, md);
    },
  });

  // Sync TipTap document when switching to a different note
  useEffect(() => {
    if (!editor) return;
    if (!activeNote) {
      editor.commands.setContent('<p></p>', { emitUpdate: false });
      return;
    }
    const targetHtml = markdownToWysiwygHtml(activeNote.content || '');
    const currentMd = wysiwygHtmlToMarkdown(editor.getHTML());
    if (currentMd !== (activeNote.content || '').trim()) {
      editor.commands.setContent(targetHtml, { emitUpdate: false });
    }
  }, [projectId, activeNote?.id, editor]);

  // Determine target parent folder when creating new items
  const creationParentId = useMemo(() => {
    if (selectedFolderId && notes.some((n) => n.id === selectedFolderId && n.type === 'folder')) {
      return selectedFolderId;
    }
    if (activeNote?.parentId) {
      return activeNote.parentId;
    }
    return null;
  }, [selectedFolderId, activeNote, notes]);

  const getChildren = (parentId: string | null): NoteNode[] => {
    return notes
      .filter((n) => n.parentId === parentId)
      .sort((a, b) => {
        if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
  };

  const startRename = (node: NoteNode) => {
    setRenamingId(node.id);
    setDraftName(node.name);
  };

  const commitRename = (id: string) => {
    const trimmed = draftName.trim();
    if (trimmed) {
      onRenameNode(id, trimmed);
    }
    setRenamingId(null);
  };

  const isValidDrop = (sourceId: string | null, targetParentId: string | null): boolean => {
    if (!sourceId) return false;
    if (sourceId === targetParentId) return false;
    const sourceNode = notes.find((n) => n.id === sourceId);
    if (!sourceNode) return false;
    if (sourceNode.parentId === targetParentId) return false;

    if (targetParentId !== null && sourceNode.type === 'folder') {
      let cursorId: string | null = targetParentId;
      while (cursorId) {
        if (cursorId === sourceId) return false;
        const parentNode = notes.find((n) => n.id === cursorId);
        cursorId = parentNode ? parentNode.parentId : null;
      }
    }
    return true;
  };

  const renderTreeNodes = (parentId: string | null, depth = 0): React.ReactNode => {
    const children = getChildren(parentId);
    return children.map((node) => {
      const isFolder = node.type === 'folder';
      const isSelected = isFolder
        ? selectedFolderId === node.id
        : activeNoteId === node.id;
      const isRenaming = renamingId === node.id;
      const isDragging = draggedId === node.id;
      const isDropOver = isFolder && dropTargetId === node.id;

      return (
        <div key={node.id}>
          <div
            style={{ paddingLeft: `${8 + depth * 12}px` }}
            draggable={!isRenaming}
            onDragStart={(e) => {
              if (isRenaming) return;
              e.stopPropagation();
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData('text/plain', node.id);
              setDraggedId(node.id);
            }}
            onDragEnd={() => {
              setDraggedId(null);
              setDropTargetId(null);
            }}
            onDragOver={(e) => {
              if (!isFolder) return;
              if (isValidDrop(draggedId, node.id)) {
                e.preventDefault();
                e.stopPropagation();
                e.dataTransfer.dropEffect = 'move';
                if (dropTargetId !== node.id) {
                  setDropTargetId(node.id);
                }
              }
            }}
            onDragLeave={(e) => {
              if (!isFolder) return;
              e.stopPropagation();
              if (dropTargetId === node.id) {
                setDropTargetId(null);
              }
            }}
            onDrop={(e) => {
              if (!isFolder) return;
              e.preventDefault();
              e.stopPropagation();
              const id = draggedId || e.dataTransfer.getData('text/plain');
              if (id && isValidDrop(id, node.id)) {
                onMoveNode(id, node.id);
              }
              setDraggedId(null);
              setDropTargetId(null);
            }}
            className={`group flex h-7 items-center justify-between gap-1 rounded-md pr-1.5 text-xs transition-colors ${
              isDragging ? 'opacity-45' : ''
            } ${
              isDropOver
                ? 'bg-[#9f1239]/12 ring-1 ring-[#9f1239] text-[#1c1917] dark:bg-[#fb7185]/18 dark:ring-[#fb7185] dark:text-[#fafaf9]'
                : isSelected
                  ? 'bg-[#ebe6dc] font-medium text-[#1c1917] dark:bg-[#2a2825] dark:text-[#fafaf9]'
                  : 'text-[#44403c] hover:bg-[#f2efe8] dark:text-[#d6d3d1] dark:hover:bg-[#23211e]'
            }`}
          >
            {isRenaming ? (
              <form
                className="flex flex-1 items-center gap-1"
                onSubmit={(e) => {
                  e.preventDefault();
                  commitRename(node.id);
                }}
              >
                <input
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  autoFocus
                  onBlur={() => commitRename(node.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setRenamingId(null);
                  }}
                  className="w-full rounded border border-[#d6d0c4] bg-white px-1.5 py-0.5 text-xs text-[#1c1917] outline-none focus:border-[#9f1239] dark:border-[#3e3b37] dark:bg-[#171615] dark:text-[#e7e5e4]"
                />
                <button
                  type="submit"
                  aria-label="Confirm rename"
                  className="p-0.5 text-[#9f1239] dark:text-[#fb7185]"
                >
                  <Check className="h-3 w-3" />
                </button>
              </form>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    if (isFolder) {
                      setSelectedFolderId(node.id);
                      onToggleFolder(node.id);
                    } else {
                      setSelectedFolderId(node.parentId);
                      onSelectNote(node.id);
                    }
                  }}
                  onDoubleClick={() => startRename(node)}
                  className="flex min-w-0 flex-1 items-center gap-1.5 py-1 text-left"
                >
                  {isFolder ? (
                    <>
                      {node.expanded ? (
                        <ChevronDown className="h-3 w-3 shrink-0 text-[#78716c]" />
                      ) : (
                        <ChevronRight className="h-3 w-3 shrink-0 text-[#78716c]" />
                      )}
                      {node.expanded ? (
                        <FolderOpen className="h-3.5 w-3.5 shrink-0 text-[#9f1239] dark:text-[#fb7185]" />
                      ) : (
                        <Folder className="h-3.5 w-3.5 shrink-0 text-[#78716c] dark:text-[#a8a29e]" />
                      )}
                    </>
                  ) : (
                    <FileText
                      className={`ml-3.5 h-3.5 w-3.5 shrink-0 ${
                        activeNoteId === node.id
                          ? 'text-[#9f1239] dark:text-[#fb7185]'
                          : 'text-[#78716c] dark:text-[#a8a29e]'
                      }`}
                    />
                  )}
                  <span className="truncate">{node.name}</span>
                </button>

                <div className="flex items-center opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                  <button
                    type="button"
                    aria-label={`Rename ${node.name}`}
                    onClick={() => startRename(node)}
                    className="rounded p-0.5 text-[#78716c] hover:bg-black/5 hover:text-[#1c1917] dark:hover:bg-white/10 dark:hover:text-[#fafaf9]"
                  >
                    <Edit3 className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${node.name}`}
                    onClick={() => onDeleteNode(node.id)}
                    className="rounded p-0.5 text-[#78716c] hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </>
            )}
          </div>
          {isFolder && node.expanded && renderTreeNodes(node.id, depth + 1)}
        </div>
      );
    });
  };

  return (
    <section
      aria-label="Story notes and worldbuilding"
      className={`flex flex-col bg-white dark:bg-[#171615] ${
        hidden ? 'shrink-0' : 'h-full min-h-0'
      }`}
    >
      {/* Notes Top Bar */}
      <div
        className={`flex h-10 shrink-0 items-center justify-between gap-2 bg-[#f4f1ea] px-3 dark:bg-[#191817] ${
          hidden ? '' : 'border-b border-[#e4dfd5] dark:border-[#2e2c29]'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          {!hidden && (
            <button
              type="button"
              onClick={onToggleTree}
              aria-label={treeOpen ? 'Collapse notes file tree' : 'Expand notes file tree'}
              title={treeOpen ? 'Collapse file tree' : 'Expand file tree'}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#57534e] transition-colors hover:bg-[#e7e2d7] hover:text-[#1c1917] focus-visible:outline-2 focus-visible:outline-[#9f1239] dark:text-[#a8a29e] dark:hover:bg-[#2a2825] dark:hover:text-[#fafaf9]"
            >
              {treeOpen ? (
                <PanelLeftClose className="h-4 w-4" />
              ) : (
                <PanelLeftOpen className="h-4 w-4" />
              )}
            </button>
          )}

          <span className="text-xs font-medium text-[#57534e] whitespace-nowrap dark:text-[#a8a29e]">
            Notes
          </span>
          {activeNote && (
            <>
              <span aria-hidden="true" className="text-[#a8a29e] dark:text-[#57534e]">
                /
              </span>
              <span className="truncate text-xs font-medium text-[#1c1917] dark:text-[#e7e5e4]">
                {activeNote.name}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Compact WYSIWYG Formatting Toolbar */}
          {!hidden && activeNote && editor && (
            <div className="flex items-center gap-0.5 overflow-x-auto">
              <ToolbarButton
                label="Heading 1"
                active={editor.isActive('heading', { level: 1 })}
                onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
              >
                <Heading1 className="h-3.5 w-3.5" />
              </ToolbarButton>
              <ToolbarButton
                label="Heading 2"
                active={editor.isActive('heading', { level: 2 })}
                onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
              >
                <Heading2 className="h-3.5 w-3.5" />
              </ToolbarButton>
              <span className="mx-1 h-3.5 w-px bg-[#dcd6ca] dark:bg-[#2e2c29]" aria-hidden="true" />
              <ToolbarButton
                label="Bold"
                active={editor.isActive('bold')}
                onClick={() => editor.chain().focus().toggleBold().run()}
              >
                <Bold className="h-3.5 w-3.5" />
              </ToolbarButton>
              <ToolbarButton
                label="Italic"
                active={editor.isActive('italic')}
                onClick={() => editor.chain().focus().toggleItalic().run()}
              >
                <Italic className="h-3.5 w-3.5" />
              </ToolbarButton>
              <span className="mx-1 h-3.5 w-px bg-[#dcd6ca] dark:bg-[#2e2c29]" aria-hidden="true" />
              <ToolbarButton
                label="Bullet List"
                active={editor.isActive('bulletList')}
                onClick={() => editor.chain().focus().toggleBulletList().run()}
              >
                <List className="h-3.5 w-3.5" />
              </ToolbarButton>
              <ToolbarButton
                label="Numbered List"
                active={editor.isActive('orderedList')}
                onClick={() => editor.chain().focus().toggleOrderedList().run()}
              >
                <ListOrdered className="h-3.5 w-3.5" />
              </ToolbarButton>
              <ToolbarButton
                label="Blockquote"
                active={editor.isActive('blockquote')}
                onClick={() => editor.chain().focus().toggleBlockquote().run()}
              >
                <Quote className="h-3.5 w-3.5" />
              </ToolbarButton>
              <ToolbarButton
                label="Divider"
                active={false}
                onClick={() => editor.chain().focus().setHorizontalRule().run()}
              >
                <Minus className="h-3.5 w-3.5" />
              </ToolbarButton>
            </div>
          )}

          <button
            type="button"
            onClick={onToggleHide}
            aria-expanded={!hidden}
            aria-label={hidden ? 'Show notes pane' : 'Hide notes pane'}
            title={hidden ? 'Show notes' : 'Hide notes'}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#57534e] transition-colors hover:bg-[#e7e2d7] hover:text-[#1c1917] focus-visible:outline-2 focus-visible:outline-[#9f1239] dark:text-[#a8a29e] dark:hover:bg-[#2a2825] dark:hover:text-[#fafaf9]"
          >
            {hidden ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {/* Notes Split Body: Collapsible File Tree + WYSIWYG Markdown Surface */}
      {!hidden && (
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {treeOpen && (
            <aside
              aria-label="Notes file tree"
              className="flex w-52 shrink-0 flex-col border-r border-[#e4dfd5] bg-[#faf9f6] dark:border-[#2e2c29] dark:bg-[#151413]"
            >
              <div
                onDragOver={(e) => {
                  if (isValidDrop(draggedId, null)) {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dropTargetId !== 'ROOT') setDropTargetId('ROOT');
                  }
                }}
                onDragLeave={(e) => {
                  if (
                    !e.currentTarget.contains(e.relatedTarget as Node) &&
                    dropTargetId === 'ROOT'
                  ) {
                    setDropTargetId(null);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const id = draggedId || e.dataTransfer.getData('text/plain');
                  if (id && isValidDrop(id, null)) {
                    onMoveNode(id, null);
                  }
                  setDraggedId(null);
                  setDropTargetId(null);
                }}
                className={`flex items-center justify-between border-b border-[#e4dfd5]/70 px-2.5 py-1.5 transition-colors dark:border-[#2e2c29]/80 ${
                  dropTargetId === 'ROOT'
                    ? 'bg-[#9f1239]/10 text-[#9f1239] dark:bg-[#fb7185]/15 dark:text-[#fb7185]'
                    : ''
                }`}
              >
                <span className="text-[11px] font-medium text-[#78716c] dark:text-[#a8a29e]">
                  {dropTargetId === 'ROOT' ? 'Drop for root' : 'Files'}
                </span>
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => onCreateNote(creationParentId)}
                    title="New note"
                    aria-label="New note"
                    className="rounded p-1 text-[#57534e] transition-colors hover:bg-[#e7e2d7] hover:text-[#1c1917] dark:text-[#a8a29e] dark:hover:bg-[#2a2825] dark:hover:text-[#fafaf9]"
                  >
                    <FilePlus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onCreateFolder(null)}
                    title="New folder"
                    aria-label="New folder"
                    className="rounded p-1 text-[#57534e] transition-colors hover:bg-[#e7e2d7] hover:text-[#1c1917] dark:text-[#a8a29e] dark:hover:bg-[#2a2825] dark:hover:text-[#fafaf9]"
                  >
                    <FolderPlus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div
                onDragOver={(e) => {
                  if (isValidDrop(draggedId, null)) {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dropTargetId !== 'ROOT') setDropTargetId('ROOT');
                  }
                }}
                onDragLeave={(e) => {
                  if (
                    !e.currentTarget.contains(e.relatedTarget as Node) &&
                    dropTargetId === 'ROOT'
                  ) {
                    setDropTargetId(null);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const id = draggedId || e.dataTransfer.getData('text/plain');
                  if (id && isValidDrop(id, null)) {
                    onMoveNode(id, null);
                  }
                  setDraggedId(null);
                  setDropTargetId(null);
                }}
                className="folio-scroll flex min-h-0 flex-1 flex-col overflow-y-auto p-1.5"
              >
                {notes.length === 0 ? (
                  <div className="px-2 py-4 text-center text-xs text-[#78716c] dark:text-[#a8a29e]">
                    No notes yet.
                  </div>
                ) : (
                  renderTreeNodes(null, 0)
                )}

                {draggedId && isValidDrop(draggedId, null) && (
                  <div
                    className={`mt-2 flex-1 min-h-8 rounded-md border border-dashed px-2 py-2 text-center text-[11px] transition-colors ${
                      dropTargetId === 'ROOT'
                        ? 'border-[#9f1239] bg-[#9f1239]/8 text-[#9f1239] dark:border-[#fb7185] dark:bg-[#fb7185]/12 dark:text-[#fb7185]'
                        : 'border-[#d6d0c4] text-[#78716c] dark:border-[#3e3b37] dark:text-[#78716c]'
                    }`}
                  >
                    Drop here to move to root
                  </div>
                )}
              </div>
            </aside>
          )}

          {/* WYSIWYG Markdown Editor Canvas */}
          <div className="folio-scroll min-h-0 flex-1 overflow-y-auto px-6 py-4">
            {activeNote ? (
              <div className="folio-notes-editor mx-auto max-w-[65ch]">
                <EditorContent editor={editor} />
              </div>
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
                <p className="text-sm text-[#78716c] dark:text-[#a8a29e]">
                  Select a note from the file tree or create a new one.
                </p>
                <button
                  type="button"
                  onClick={() => onCreateNote(null)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#9f1239] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#881337] dark:bg-[#e11d48] dark:hover:bg-[#be123c]"
                >
                  <FilePlus className="h-3.5 w-3.5" />
                  <span>Create Note</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

interface ToolbarButtonProps {
  label: string;
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}

function ToolbarButton({ label, active, onClick, children }: ToolbarButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      aria-pressed={active}
      className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded transition-colors focus-visible:outline-2 focus-visible:outline-[#9f1239] ${
        active
          ? 'bg-[#9f1239]/15 text-[#9f1239] dark:bg-[#fb7185]/20 dark:text-[#fb7185]'
          : 'text-[#57534e] hover:bg-[#e7e2d7] hover:text-[#1c1917] dark:text-[#a8a29e] dark:hover:bg-[#2a2825] dark:hover:text-[#fafaf9]'
      }`}
    >
      {children}
    </button>
  );
}
