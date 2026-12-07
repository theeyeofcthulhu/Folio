import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Edit3,
  FolderOpen,
  FolderPlus,
  History,
  X,
} from 'lucide-react';
import type { ProjectSummary } from '../types/workspace';
import { NewProjectModal } from './NewProjectModal';

interface ProjectSwitcherProps {
  activeProject: ProjectSummary;
  recentProjects: ProjectSummary[];
  onCreateProject: (params: { name: string; authorName: string }) => Promise<void>;
  onOpenProjectPicker: () => void;
  onSelectRecent: (summary: ProjectSummary) => void;
  onRemoveRecent: (id: string) => void;
  onRenameActiveProject: (newName: string) => void;
  onCloseProject: () => void;
}

export function ProjectSwitcher({
  activeProject,
  recentProjects,
  onCreateProject,
  onOpenProjectPicker,
  onSelectRecent,
  onRemoveRecent,
  onRenameActiveProject,
  onCloseProject,
}: ProjectSwitcherProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [renamingActive, setRenamingActive] = useState(false);
  const [renameDraft, setRenameDraft] = useState(activeProject.name);

  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
        setRenamingActive(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [menuOpen]);

  return (
    <>
      <div className="relative flex min-w-0 items-center" ref={containerRef}>
        {renamingActive ? (
          <form
            className="flex items-center gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              if (renameDraft.trim()) {
                onRenameActiveProject(renameDraft.trim());
              }
              setRenamingActive(false);
            }}
          >
            <input
              type="text"
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              autoFocus
              onBlur={() => {
                if (renameDraft.trim()) {
                  onRenameActiveProject(renameDraft.trim());
                }
                setRenamingActive(false);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setRenameDraft(activeProject.name);
                  setRenamingActive(false);
                }
              }}
              className="w-52 rounded border border-[#d6d0c4] bg-white px-2 py-0.5 text-sm font-medium text-[#1c1917] outline-none focus:border-[#9f1239] dark:border-[#3e3b37] dark:bg-[#121211] dark:text-[#fafaf9]"
            />
            <button
              type="submit"
              aria-label="Save project name"
              className="rounded p-1 text-[#9f1239] dark:text-[#fb7185]"
            >
              <Check className="h-3.5 w-3.5" />
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-expanded={menuOpen}
            title="Switch, open, or create project"
            className="flex min-w-0 items-center gap-1.5 rounded-md px-2 py-1 text-sm font-medium text-[#1c1917] transition-colors hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-[#9f1239] dark:text-[#e7e5e4] dark:hover:bg-white/5"
          >
            <span className="truncate max-w-[240px]">{activeProject.name}</span>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#78716c]" />
          </button>
        )}

        {menuOpen && (
          <div className="absolute top-full left-0 z-50 mt-1.5 w-80 rounded-lg border border-[#e4dfd5] bg-white p-1.5 shadow-lg dark:border-[#2e2c29] dark:bg-[#1e1d1b]">
            {/* Primary Project Actions */}
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setModalOpen(true);
                }}
                className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-xs font-medium text-[#1c1917] transition-colors hover:bg-[#f4f1ea] dark:text-[#e7e5e4] dark:hover:bg-[#2a2825]"
              >
                <FolderPlus className="h-3.5 w-3.5 shrink-0 text-[#9f1239] dark:text-[#fb7185]" />
                <span>New Project…</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenProjectPicker();
                }}
                className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-xs font-medium text-[#1c1917] transition-colors hover:bg-[#f4f1ea] dark:text-[#e7e5e4] dark:hover:bg-[#2a2825]"
              >
                <FolderOpen className="h-3.5 w-3.5 shrink-0 text-[#57534e] dark:text-[#a8a29e]" />
                <span>Open Project Folder…</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setRenameDraft(activeProject.name);
                  setRenamingActive(true);
                }}
                className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-xs font-medium text-[#57534e] transition-colors hover:bg-[#f4f1ea] hover:text-[#1c1917] dark:text-[#a8a29e] dark:hover:bg-[#2a2825] dark:hover:text-[#e7e5e4]"
              >
                <Edit3 className="h-3.5 w-3.5 shrink-0" />
                <span>Rename Active Project</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onCloseProject();
                }}
                className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-xs font-medium text-[#57534e] transition-colors hover:bg-[#f4f1ea] hover:text-[#1c1917] dark:text-[#a8a29e] dark:hover:bg-[#2a2825] dark:hover:text-[#e7e5e4]"
              >
                <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
                <span>All Projects</span>
              </button>
            </div>

            <div className="my-1.5 h-px bg-[#e4dfd5] dark:bg-[#2e2c29]" />

            {/* Recent Projects List */}
            <div className="flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-[#78716c] dark:text-[#a8a29e]">
              <History className="h-3 w-3" />
              <span>Recent Projects</span>
            </div>

            <div className="max-h-60 overflow-y-auto folio-scroll">
              {recentProjects.length === 0 ? (
                <div className="px-2.5 py-2 text-xs text-[#78716c] dark:text-[#a8a29e]">
                  No recent projects yet.
                </div>
              ) : (
                recentProjects.map((proj) => {
                  const isCurrent = proj.id === activeProject.id;
                  const subtitle =
                    proj.path ||
                    (proj.source === 'browser' ? 'Browser workspace' : 'Local folder');

                  return (
                    <div
                      key={proj.id}
                      className={`group flex items-center justify-between gap-1 rounded-md px-2 py-1.5 ${
                        isCurrent
                          ? 'bg-[#f4f1ea] dark:bg-[#2a2825]'
                          : 'hover:bg-[#f7f5f0] dark:hover:bg-[#252320]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          if (!isCurrent) {
                            onSelectRecent(proj);
                          }
                        }}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`truncate text-xs ${
                              isCurrent
                                ? 'font-semibold text-[#9f1239] dark:text-[#fb7185]'
                                : 'font-medium text-[#1c1917] dark:text-[#e7e5e4]'
                            }`}
                          >
                            {proj.name}
                          </span>
                        </div>
                        <div className="truncate text-[11px] text-[#78716c] dark:text-[#a8a29e]">
                          {subtitle}
                        </div>
                      </button>

                      {!isCurrent && (
                        <button
                          type="button"
                          onClick={() => onRemoveRecent(proj.id)}
                          aria-label={`Remove ${proj.name} from recent projects`}
                          title="Remove from recent"
                          className="rounded p-1 text-[#78716c] opacity-0 transition-opacity hover:bg-black/5 hover:text-[#1c1917] group-hover:opacity-100 focus-visible:opacity-100 dark:hover:bg-white/10 dark:hover:text-[#fafaf9]"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      <NewProjectModal
        open={modalOpen}
        defaultAuthor={activeProject.authorName || ''}
        onClose={() => setModalOpen(false)}
        onCreate={onCreateProject}
      />
    </>
  );
}
