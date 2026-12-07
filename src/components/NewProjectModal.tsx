import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';

interface NewProjectModalProps {
  open: boolean;
  defaultAuthor?: string;
  onClose: () => void;
  onCreate: (params: { name: string; authorName: string }) => Promise<void>;
}

export function NewProjectModal({
  open,
  defaultAuthor = '',
  onClose,
  onCreate,
}: NewProjectModalProps) {
  const [name, setName] = useState('');
  const [authorName, setAuthorName] = useState(defaultAuthor);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (open) {
      setName('');
      setAuthorName(defaultAuthor);
      setCreating(false);
    }
  }, [open, defaultAuthor]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || creating) return;
    setCreating(true);
    try {
      await onCreate({
        name: name.trim(),
        authorName: authorName.trim(),
      });
      onClose();
    } finally {
      setCreating(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-project-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[1px]"
    >
      <div className="w-full max-w-md rounded-lg border border-[#e4dfd5] bg-white p-5 shadow-xl dark:border-[#2e2c29] dark:bg-[#1c1b19]">
        <div className="mb-4 flex items-center justify-between">
          <h2
            id="new-project-modal-title"
            className="font-serif text-lg font-semibold text-[#1c1917] dark:text-[#fafaf9]"
          >
            Create New Project
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded p-1 text-[#78716c] hover:bg-black/5 hover:text-[#1c1917] dark:hover:bg-white/10 dark:hover:text-[#fafaf9]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="new-project-name"
              className="mb-1.5 block text-xs font-medium text-[#44403c] dark:text-[#d6d3d1]"
            >
              Project Name
            </label>
            <input
              id="new-project-name"
              type="text"
              required
              autoFocus
              placeholder="e.g., The Clockwork Harbor"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-md border border-[#d6d0c4] bg-[#faf9f6] px-3 py-2 text-sm text-[#1c1917] outline-none focus:border-[#9f1239] dark:border-[#3e3b37] dark:bg-[#121211] dark:text-[#fafaf9] dark:focus:border-[#fb7185]"
            />
            <p className="mt-1.5 text-[11px] text-[#78716c] dark:text-[#a8a29e]">
              Creates a project folder with <code className="font-mono">Chapters/</code> and{' '}
              <code className="font-mono">Notes/</code> subdirectories.
            </p>
          </div>

          <div>
            <label
              htmlFor="new-project-author"
              className="mb-1.5 block text-xs font-medium text-[#44403c] dark:text-[#d6d3d1]"
            >
              Author / Pen Name (optional, used in RTF header)
            </label>
            <input
              id="new-project-author"
              type="text"
              placeholder="e.g., A. Mercer"
              value={authorName}
              onChange={(e) => setAuthorName(e.target.value)}
              className="w-full rounded-md border border-[#d6d0c4] bg-[#faf9f6] px-3 py-2 text-sm text-[#1c1917] outline-none focus:border-[#9f1239] dark:border-[#3e3b37] dark:bg-[#121211] dark:text-[#fafaf9] dark:focus:border-[#fb7185]"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-[#e4dfd5] bg-white px-3.5 py-1.5 text-xs font-medium text-[#44403c] transition-colors hover:bg-[#f4f1ea] dark:border-[#2e2c29] dark:bg-[#21201e] dark:text-[#d6d3d1] dark:hover:bg-[#2a2825]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!name.trim() || creating}
              className="rounded-md bg-[#9f1239] px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#881337] disabled:opacity-50 dark:bg-[#e11d48] dark:hover:bg-[#be123c]"
            >
              {creating ? 'Creating…' : 'Create Project'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
