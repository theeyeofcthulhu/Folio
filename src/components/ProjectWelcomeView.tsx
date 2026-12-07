import React, { useState } from 'react';
import { AlertCircle, ArrowRight, FolderOpen, FolderPlus, Moon, Sun, X } from 'lucide-react';
import type { ProjectSummary } from '../types/workspace';
import { NewProjectModal } from './NewProjectModal';

interface ProjectWelcomeViewProps {
  recentProjects: ProjectSummary[];
  theme: 'light' | 'dark';
  error: string | null;
  onDismissError: () => void;
  onToggleTheme: () => void;
  onCreateProject: (params: { name: string; authorName: string }) => Promise<void>;
  onOpenProjectPicker: () => void;
  onSelectRecent: (summary: ProjectSummary) => void;
  onRemoveRecent: (id: string) => void;
}

function formatLastOpened(timestamp: number): string {
  const date = new Date(timestamp);
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (sameDay) {
    return date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  }
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });
}

export function ProjectWelcomeView({
  recentProjects,
  theme,
  error,
  onDismissError,
  onToggleTheme,
  onCreateProject,
  onOpenProjectPicker,
  onSelectRecent,
  onRemoveRecent,
}: ProjectWelcomeViewProps) {
  const [modalOpen, setModalOpen] = useState(false);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#f7f5f0] text-[#1c1917] dark:bg-[#121211] dark:text-[#e7e5e4]">
      {/* Minimal Header */}
      <header className="flex h-12 shrink-0 items-center justify-between px-6">
        <span className="font-serif text-lg font-semibold tracking-tight text-[#1c1917] dark:text-[#fafaf9]">
          Folio
        </span>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
          title={theme === 'light' ? 'Dark mode' : 'Light mode'}
          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#e4dfd5] bg-white text-[#57534e] transition-colors hover:text-[#1c1917] focus-visible:outline-2 focus-visible:outline-[#9f1239] dark:border-[#2e2c29] dark:bg-[#1c1b19] dark:text-[#a8a29e] dark:hover:text-[#fafaf9]"
        >
          {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
        </button>
      </header>

      {/* Centered Minimalist Project Selection */}
      <main className="folio-scroll flex min-h-0 flex-1 items-start justify-center overflow-y-auto px-6 pt-14 pb-16 sm:pt-20">
        <div className="w-full max-w-xl">
          <div className="mb-8">
            <h1 className="font-serif text-3xl font-semibold tracking-tight text-[#1c1917] dark:text-[#fafaf9]">
              Select a Project
            </h1>
            <p className="mt-2 text-sm text-[#57534e] dark:text-[#a8a29e]">
              Create a new story or open a project folder containing{' '}
              <code className="font-mono text-xs text-[#1c1917] dark:text-[#e7e5e4]">Chapters</code>{' '}
              and{' '}
              <code className="font-mono text-xs text-[#1c1917] dark:text-[#e7e5e4]">Notes</code>.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-6 flex items-start justify-between gap-3 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900 dark:border-red-900/50 dark:bg-red-950/60 dark:text-red-200"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                <span>{error}</span>
              </div>
              <button
                type="button"
                onClick={onDismissError}
                aria-label="Dismiss error"
                className="rounded p-0.5 hover:bg-red-200/50 dark:hover:bg-red-900/50"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Primary Actions */}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex h-10 items-center gap-2 rounded-md bg-[#9f1239] px-4 text-sm font-medium text-white transition-colors hover:bg-[#881337] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#9f1239] dark:bg-[#e11d48] dark:hover:bg-[#be123c]"
            >
              <FolderPlus className="h-4 w-4" />
              <span>New Project</span>
            </button>

            <button
              type="button"
              onClick={onOpenProjectPicker}
              className="inline-flex h-10 items-center gap-2 rounded-md border border-[#dcd6ca] bg-white px-4 text-sm font-medium text-[#1c1917] transition-colors hover:bg-[#f4f1ea] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#9f1239] dark:border-[#2e2c29] dark:bg-[#1c1b19] dark:text-[#e7e5e4] dark:hover:bg-[#252421]"
            >
              <FolderOpen className="h-4 w-4 text-[#57534e] dark:text-[#a8a29e]" />
              <span>Open Existing Project</span>
            </button>
          </div>

          {/* Recent Projects */}
          <div className="mt-10 border-t border-[#e4dfd5] pt-6 dark:border-[#2e2c29]">
            <h2 className="mb-3 text-xs font-medium text-[#78716c] dark:text-[#a8a29e]">
              Recent Projects
            </h2>

            {recentProjects.length === 0 ? (
              <p className="py-4 text-sm text-[#78716c] dark:text-[#78716c]">
                No recent projects yet.
              </p>
            ) : (
              <ul className="divide-y divide-[#e4dfd5]/70 rounded-md border border-[#e4dfd5] bg-white dark:divide-[#2e2c29]/80 dark:border-[#2e2c29] dark:bg-[#181716]">
                {recentProjects.map((proj) => {
                  const location =
                    proj.path ||
                    (proj.source === 'browser' ? 'Browser workspace' : 'Local folder');

                  return (
                    <li
                      key={proj.id}
                      className="group flex items-center justify-between gap-2 px-4 py-3 transition-colors hover:bg-[#faf9f6] dark:hover:bg-[#1f1e1c]"
                    >
                      <button
                        type="button"
                        onClick={() => onSelectRecent(proj)}
                        className="flex min-w-0 flex-1 items-center justify-between gap-4 text-left focus-visible:outline-2 focus-visible:outline-[#9f1239]"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium text-[#1c1917] dark:text-[#fafaf9]">
                            {proj.name}
                          </div>
                          <div className="mt-0.5 flex items-center gap-2 text-xs text-[#78716c] tabular-nums dark:text-[#a8a29e]">
                            <span className="truncate">{location}</span>
                            <span aria-hidden="true">·</span>
                            <span className="shrink-0">{formatLastOpened(proj.lastOpenedAt)}</span>
                          </div>
                        </div>

                        <ArrowRight className="h-4 w-4 shrink-0 text-[#a8a29e] opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 dark:text-[#78716c]" />
                      </button>

                      <button
                        type="button"
                        onClick={() => onRemoveRecent(proj.id)}
                        aria-label={`Remove ${proj.name} from recent projects`}
                        title="Remove from recent"
                        className="rounded p-1.5 text-[#78716c] opacity-0 transition-opacity hover:bg-black/5 hover:text-[#1c1917] group-hover:opacity-100 focus-visible:opacity-100 dark:hover:bg-white/10 dark:hover:text-[#fafaf9]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </main>

      <NewProjectModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onCreate={onCreateProject}
      />
    </div>
  );
}
