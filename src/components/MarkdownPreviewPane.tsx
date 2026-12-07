import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Crosshair, Eye } from 'lucide-react';
import type { CursorPosition } from '../types/workspace';
import { renderMarkdownForPreview } from '../utils/markdown';

interface MarkdownPreviewPaneProps {
  content: string;
  cursor: CursorPosition;
  hidden: boolean;
  onToggleHide: () => void;
  onJumpToLine: (line: number) => void;
}

export function MarkdownPreviewPane({
  content,
  cursor,
  hidden,
  onToggleHide,
  onJumpToLine,
}: MarkdownPreviewPaneProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const proseRef = useRef<HTMLDivElement | null>(null);

  const [isFollowing, setIsFollowing] = useState(true);
  const [scrolledAway, setScrolledAway] = useState(false);

  const isProgrammaticScrollRef = useRef(false);
  const programmaticTimerRef = useRef<number | null>(null);

  const renderedHtml = useMemo(() => renderMarkdownForPreview(content), [content]);

  const findTargetElement = useCallback((line: number): HTMLElement | null => {
    const prose = proseRef.current;
    if (!prose) return null;

    const blocks = Array.from(
      prose.querySelectorAll<HTMLElement>('[data-source-line-start]')
    );
    if (blocks.length === 0) return null;

    let bestMatch: HTMLElement | null = null;
    let closestPreceding: HTMLElement | null = null;

    for (const el of blocks) {
      const start = Number(el.dataset.sourceLineStart || 0);
      const end = Number(el.dataset.sourceLineEnd || start);

      if (line >= start && line <= end) {
        // Prefer the innermost block if nested (e.g. list_item inside bullet_list),
        // or top-level block for direct children. Let's pick the tightest range.
        if (!bestMatch) {
          bestMatch = el;
        } else {
          const prevStart = Number(bestMatch.dataset.sourceLineStart || 0);
          const prevEnd = Number(bestMatch.dataset.sourceLineEnd || prevStart);
          if (end - start <= prevEnd - prevStart) {
            bestMatch = el;
          }
        }
      }

      if (start <= line) {
        closestPreceding = el;
      }
    }

    return bestMatch || closestPreceding || blocks[0];
  }, []);

  const scrollToActiveElement = useCallback(
    (smooth = true) => {
      const container = scrollContainerRef.current;
      if (!container) return;

      const target = findTargetElement(cursor.line);
      if (!target) return;

      const containerRect = container.getBoundingClientRect();
      const targetRect = target.getBoundingClientRect();

      const startLine = Number(target.dataset.sourceLineStart || cursor.line);
      const endLine = Number(target.dataset.sourceLineEnd || startLine);
      const span = Math.max(1, endLine - startLine);
      const progress = Math.min(1, Math.max(0, (cursor.line - startLine) / span));

      // Offset within tall blocks so long paragraphs scroll proportionally
      const elementTopInScroll =
        targetRect.top - containerRect.top + container.scrollTop;
      const focalY = elementTopInScroll + targetRect.height * progress * 0.65;

      // Place focal point ~34% down the viewport
      const desiredScrollTop = Math.max(
        0,
        focalY - container.clientHeight * 0.34
      );

      isProgrammaticScrollRef.current = true;
      if (programmaticTimerRef.current) {
        window.clearTimeout(programmaticTimerRef.current);
      }

      container.scrollTo({
        top: desiredScrollTop,
        behavior: smooth ? 'smooth' : 'auto',
      });

      programmaticTimerRef.current = window.setTimeout(() => {
        isProgrammaticScrollRef.current = false;
      }, 480);
    },
    [cursor.line, findTargetElement]
  );

  // Highlight active cursor block in preview and auto-scroll if following
  useEffect(() => {
    const prose = proseRef.current;
    if (!prose) return;

    const prevActive = prose.querySelectorAll('[data-active-cursor="true"]');
    prevActive.forEach((node) => node.removeAttribute('data-active-cursor'));

    // Highlight the top-level block containing cursor.line
    const topLevelBlocks = Array.from(prose.children) as HTMLElement[];
    let activeTopBlock: HTMLElement | null = null;
    let precedingTopBlock: HTMLElement | null = null;

    for (const block of topLevelBlocks) {
      const start = Number(block.dataset.sourceLineStart || 0);
      const end = Number(block.dataset.sourceLineEnd || start);
      if (start > 0 && cursor.line >= start && cursor.line <= end) {
        activeTopBlock = block;
        break;
      }
      if (start > 0 && start <= cursor.line) {
        precedingTopBlock = block;
      }
    }

    const chosen = activeTopBlock || precedingTopBlock || topLevelBlocks[0];
    if (chosen) {
      chosen.setAttribute('data-active-cursor', 'true');
    }

    if (isFollowing) {
      scrollToActiveElement(true);
      setScrolledAway(false);
    } else {
      // Check if active element is currently outside the visible viewport
      const container = scrollContainerRef.current;
      if (container && chosen) {
        const cRect = container.getBoundingClientRect();
        const tRect = chosen.getBoundingClientRect();
        const outOfView = tRect.bottom < cRect.top + 24 || tRect.top > cRect.bottom - 24;
        setScrolledAway(outOfView || !isFollowing);
      }
    }
  }, [cursor.line, renderedHtml, isFollowing, scrollToActiveElement]);

  // Detect user-initiated scrolling in preview pane
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    const handleUserScrollIntent = () => {
      if (isProgrammaticScrollRef.current) return;
      setIsFollowing(false);
      setScrolledAway(true);
    };

    const handleScroll = () => {
      if (isProgrammaticScrollRef.current) return;
      if (!isFollowing) {
        setScrolledAway(true);
      }
    };

    container.addEventListener('wheel', handleUserScrollIntent, { passive: true });
    container.addEventListener('touchmove', handleUserScrollIntent, { passive: true });
    container.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      container.removeEventListener('wheel', handleUserScrollIntent);
      container.removeEventListener('touchmove', handleUserScrollIntent);
      container.removeEventListener('scroll', handleScroll);
    };
  }, [isFollowing]);

  const handleBackToCursor = () => {
    setIsFollowing(true);
    setScrolledAway(false);
    scrollToActiveElement(true);
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    let target = e.target as HTMLElement | null;
    while (target && target !== proseRef.current) {
      if (target.dataset.sourceLineStart) {
        const line = Number(target.dataset.sourceLineStart);
        if (!Number.isNaN(line) && line > 0) {
          onJumpToLine(line);
          setIsFollowing(true);
          setScrolledAway(false);
        }
        return;
      }
      target = target.parentElement;
    }
  };

  return (
    <section
      aria-label="Live Markdown preview"
      className={`relative flex flex-col bg-[#faf9f6] dark:bg-[#141413] ${
        hidden ? 'shrink-0' : 'h-full min-h-0'
      }`}
    >
      {/* Preview Header */}
      <div
        className={`flex h-11 shrink-0 items-center justify-between gap-3 bg-[#f4f1ea] px-4 dark:bg-[#191817] ${
          hidden ? '' : 'border-b border-[#e4dfd5] dark:border-[#2e2c29]'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2 text-xs font-medium text-[#57534e] dark:text-[#a8a29e]">
          <Eye className="h-3.5 w-3.5 shrink-0" />
          <span className="whitespace-nowrap">Preview</span>
          {!hidden && (
            <>
              <span aria-hidden="true" className="text-[#a8a29e] dark:text-[#57534e]">
                ·
              </span>
              <span className="truncate text-[11px] font-normal text-[#78716c] dark:text-[#78716c]">
                Double-click paragraph to jump editor
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!hidden && (
            scrolledAway || !isFollowing ? (
              <button
                type="button"
                onClick={handleBackToCursor}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#9f1239] px-2.5 py-1 text-xs font-medium text-white shadow-xs transition-colors hover:bg-[#881337] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#9f1239] dark:bg-[#e11d48] dark:hover:bg-[#be123c]"
              >
                <Crosshair className="h-3.5 w-3.5" />
                <span>Back to cursor</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setIsFollowing((f) => !f)}
                title="Preview automatically follows your editor cursor"
                className="inline-flex items-center gap-1.5 rounded-md border border-[#e4dfd5] bg-white px-2.5 py-1 text-xs font-medium text-[#44403c] transition-colors hover:text-[#1c1917] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#9f1239] dark:border-[#2e2c29] dark:bg-[#21201e] dark:text-[#d6d3d1] dark:hover:text-[#fafaf9]"
              >
                <Crosshair className="h-3.5 w-3.5 text-[#9f1239] dark:text-[#fb7185]" />
                <span>Following cursor</span>
              </button>
            )
          )}

          <button
            type="button"
            onClick={onToggleHide}
            aria-expanded={!hidden}
            aria-label={hidden ? 'Show preview pane' : 'Hide preview pane'}
            title={hidden ? 'Show preview' : 'Hide preview'}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#57534e] transition-colors hover:bg-[#e7e2d7] hover:text-[#1c1917] focus-visible:outline-2 focus-visible:outline-[#9f1239] dark:text-[#a8a29e] dark:hover:bg-[#2a2825] dark:hover:text-[#fafaf9]"
          >
            {hidden ? (
              <ChevronDown className="h-4 w-4" />
            ) : (
              <ChevronUp className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {/* Rendered Manuscript Container */}
      {!hidden && (
        <>
          <div
            ref={scrollContainerRef}
            className="folio-scroll min-h-0 flex-1 overflow-y-auto px-7 py-6 sm:px-10"
          >
            <div
              ref={proseRef}
              onDoubleClick={handleDoubleClick}
              className="folio-prose mx-auto max-w-[65ch] pb-24"
              dangerouslySetInnerHTML={{ __html: renderedHtml }}
            />
          </div>

          {/* Floating Back-to-Cursor action when user scrolls away */}
          {(scrolledAway || !isFollowing) && (
            <div className="pointer-events-none absolute right-5 bottom-4 z-10">
              <button
                type="button"
                onClick={handleBackToCursor}
                className="pointer-events-auto inline-flex items-center gap-1.5 rounded-md border border-[#9f1239]/25 bg-white/95 px-3 py-1.5 text-xs font-medium text-[#9f1239] shadow-md backdrop-blur-xs transition-transform hover:scale-[1.02] focus-visible:outline-2 focus-visible:outline-[#9f1239] dark:border-[#fb7185]/30 dark:bg-[#21201e]/95 dark:text-[#fb7185]"
              >
                <Crosshair className="h-3.5 w-3.5" />
                <span>Back to cursor (Ln {cursor.line})</span>
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
