import type { Token } from 'markdown-it';
import type { Chapter } from '../types/workspace';
import { countWords, exportMd } from './markdown';

export interface ExportOptions {
  storyTitle: string;
  authorName: string;
  chapters: Chapter[];
  scope: 'chapter' | 'manuscript';
  activeChapterId: string;
}

function sanitizeFilename(name: string): string {
  return (
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9\-_\s]+/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '') || 'manuscript'
  );
}

function getSelectedChapters(options: ExportOptions): Chapter[] {
  if (options.scope === 'chapter') {
    const found = options.chapters.find((c) => c.id === options.activeChapterId);
    return found ? [found] : options.chapters.slice(0, 1);
  }
  return options.chapters;
}

/**
 * Pandoc-style literal HTML translation:
 * - No injected <style> tags or decorative wrappers
 * - "---" on its own line renders as "<hr />"
 * - Straight quotes automatically convert to directional Unicode quotes (“like this”)
 */
export function buildExportHtmlFragment(options: ExportOptions): string {
  const selected = getSelectedChapters(options);
  return selected
    .map((chapter) => exportMd.render(chapter.content).trim())
    .filter(Boolean)
    .join('\n<hr />\n');
}

export function buildExportHtml(options: ExportOptions): string {
  const bodyHtml = buildExportHtmlFragment(options);
  return bodyHtml ? `${bodyHtml}\n` : '';
}

function encodeRtfText(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code === 0x5c) {
      out += '\\\\';
    } else if (code === 0x7b) {
      out += '\\{';
    } else if (code === 0x7d) {
      out += '\\}';
    } else if (code === 0x0a) {
      out += '\\line ';
    } else if (code === 0x09) {
      out += '\\tab ';
    } else if (code >= 0x20 && code <= 0x7e) {
      out += text[i];
    } else {
      // RTF signed 16-bit unicode escape with '?' fallback
      const signed = code > 32767 ? code - 65536 : code;
      out += `\\u${signed}?`;
    }
  }
  return out;
}

function renderInlineTokensToRtf(tokens: Token[]): string {
  let rtf = '';
  for (const token of tokens) {
    switch (token.type) {
      case 'text':
        rtf += encodeRtfText(token.content);
        break;
      case 'softbreak':
        rtf += ' ';
        break;
      case 'hardbreak':
        rtf += '\\line ';
        break;
      case 'code_inline':
        rtf += encodeRtfText(token.content);
        break;
      case 'strong_open':
        rtf += '{\\b ';
        break;
      case 'strong_close':
        rtf += '}';
        break;
      case 'em_open':
        rtf += '{\\i ';
        break;
      case 'em_close':
        rtf += '}';
        break;
      case 's_open':
        rtf += '{\\strike ';
        break;
      case 's_close':
        rtf += '}';
        break;
      case 'link_open':
        break;
      case 'link_close':
        break;
      default:
        if (token.content) {
          rtf += encodeRtfText(token.content);
        }
        break;
    }
  }
  return rtf;
}

/**
 * Converts Markdown into William Shunn's Classic Standard Manuscript Format:
 * - 12pt Courier New (\f0\fs24), double-spaced (\sl480\slmult1)
 * - 0.5" first-line paragraph indent (\fi720), no extra space between paragraphs (\sb0\sa0)
 * - Centered "#" for scene breaks (hr)
 * - Underlined italics (\ul)
 */
function markdownToShunnRtfBody(markdown: string): string {
  const tokens = exportMd.parse(markdown, {});
  let rtf = '';
  let inHeading = false;
  let inBlockquote = false;
  let listDepth = 0;
  const listStack: Array<{ type: 'ul' | 'ol'; index: number }> = [];
  let inListItem = false;

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    switch (token.type) {
      case 'heading_open':
        inHeading = true;
        rtf += '\\pard\\qc\\fi0\\sb480\\sa240\\sl480\\slmult1\\f0\\fs24 ';
        break;
      case 'heading_close':
        rtf += '\\par\n';
        inHeading = false;
        break;

      case 'blockquote_open':
        inBlockquote = true;
        break;
      case 'blockquote_close':
        inBlockquote = false;
        break;

      case 'bullet_list_open':
        listDepth++;
        listStack.push({ type: 'ul', index: 1 });
        break;
      case 'bullet_list_close':
        listDepth = Math.max(0, listDepth - 1);
        listStack.pop();
        break;

      case 'ordered_list_open': {
        listDepth++;
        const startAttr = token.attrGet('start');
        const start = startAttr ? Number(startAttr) || 1 : 1;
        listStack.push({ type: 'ol', index: start });
        break;
      }
      case 'ordered_list_close':
        listDepth = Math.max(0, listDepth - 1);
        listStack.pop();
        break;

      case 'list_item_open':
        inListItem = true;
        break;
      case 'list_item_close':
        inListItem = false;
        break;

      case 'paragraph_open': {
        if (inBlockquote) {
          rtf += '\\pard\\ql\\li720\\ri720\\fi0\\sb0\\sa0\\sl480\\slmult1\\f0\\fs24 ';
        } else if (listDepth > 0) {
          const leftIndent = listDepth * 720;
          let marker = '';
          if (inListItem && listStack.length > 0) {
            const top = listStack[listStack.length - 1];
            if (top.type === 'ul') {
              marker = '-\\tab ';
            } else {
              marker = `${top.index}.\\tab `;
              top.index += 1;
            }
            inListItem = false;
          }
          rtf += `\\pard\\ql\\li${leftIndent}\\fi-360\\sb0\\sa0\\sl480\\slmult1\\f0\\fs24 ${marker}`;
        } else {
          // Standard Shunn Classic body paragraph: 0.5" first-line indent, double-spaced, no gap
          rtf += '\\pard\\ql\\fi720\\sb0\\sa0\\sl480\\slmult1\\f0\\fs24 ';
        }
        break;
      }
      case 'paragraph_close':
        rtf += '\\par\n';
        break;

      case 'inline':
        if (token.children) {
          rtf += renderInlineTokensToRtf(token.children);
        } else {
          rtf += encodeRtfText(token.content);
        }
        break;

      case 'hr':
        // Shunn Classic: centered "#" on its own double-spaced line
        rtf += '\\pard\\qc\\fi0\\sb0\\sa0\\sl480\\slmult1\\f0\\fs24 #\\par\n';
        break;

      case 'fence':
      case 'code_block': {
        const lines = token.content.replace(/\n$/, '').split('\n');
        for (const line of lines) {
          rtf += `\\pard\\ql\\li720\\fi0\\sb0\\sa0\\sl480\\slmult1\\f0\\fs24 ${encodeRtfText(line)}\\par\n`;
        }
        break;
      }

      default:
        if (inHeading && token.content) {
          rtf += encodeRtfText(token.content);
        }
        break;
    }
  }

  return rtf;
}

function getSurname(authorName: string): string {
  const parts = authorName.trim().split(/\s+/).filter(Boolean);
  return parts.length > 0 ? parts[parts.length - 1] : '';
}

function getShortTitle(title: string): string {
  const words = title.trim().split(/\s+/).filter(Boolean);
  return words.slice(0, 3).join(' ') || 'Untitled';
}

function roundWordCount(words: number): number {
  if (words < 100) return words;
  return Math.round(words / 100) * 100;
}

export function buildExportRtf(options: ExportOptions): string {
  const selected = getSelectedChapters(options);
  const totalWords = selected.reduce((sum, ch) => sum + countWords(ch.content), 0);
  const roundedWords = roundWordCount(totalWords);

  const author = options.authorName.trim();
  const surname = getSurname(author);
  const title =
    options.scope === 'chapter' && selected[0]
      ? options.storyTitle.trim() || selected[0].title
      : options.storyTitle.trim() || 'Untitled';
  const shortTitle = getShortTitle(title);

  // Page 2+ running header (flush right): Surname / Short Title / PageNumber
  const headerPrefix = surname ? `${surname} / ${shortTitle} / ` : `${shortTitle} / `;
  const runningHeader = `{\\header \\pard\\qr\\fi0\\sb0\\sa0\\f0\\fs24 ${encodeRtfText(headerPrefix)}{\\field{\\*\\fldinst{PAGE}}}\\par}\n`;

  // Page 1 top line: Author on left, approximate word count on right (single-spaced)
  const wordLabel = `about ${roundedWords.toLocaleString()} words`;
  const firstPageTopLine = `\\pard\\ql\\fi0\\sb0\\sa0\\sl240\\slmult1\\tqr\\tx9360\\f0\\fs24 ${encodeRtfText(author)}\\tab ${encodeRtfText(wordLabel)}\\par\n`;

  // Page 1 centered title ~1/3 down page + byline
  const titleBlock = `\\pard\\qc\\fi0\\sb2880\\sa0\\sl480\\slmult1\\f0\\fs24 ${encodeRtfText(title.toUpperCase())}\\par\n${
    author
      ? `\\pard\\qc\\fi0\\sb0\\sa480\\sl480\\slmult1\\f0\\fs24 by ${encodeRtfText(author)}\\par\n`
      : '\\pard\\qc\\fi0\\sb0\\sa480\\sl480\\slmult1\\f0\\fs24 \\par\n'
  }`;

  const chaptersRtf = selected
    .map((chapter, idx) => {
      const prefix = idx > 0 ? '\\page\n' : '';
      return prefix + markdownToShunnRtfBody(chapter.content);
    })
    .join('\n');

  return `{\\rtf1\\ansi\\ansicpg1252\\deff0\\nouicompat
{\\fonttbl{\\f0\\froman\\fcharset0 Times New Roman;}}
\\viewkind4\\uc1
\\paperw12240\\paperh15840\\margl1440\\margr1440\\margt1440\\margb1440
\\titlepg
${runningHeader}\\f0\\fs24
${firstPageTopLine}${titleBlock}${chaptersRtf}}`;
}

export function triggerDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function exportStoryAsHtml(options: ExportOptions): void {
  const html = buildExportHtml(options);
  const selected = getSelectedChapters(options);
  const baseName =
    options.scope === 'chapter' && selected[0]
      ? `${options.storyTitle}-${selected[0].title}`
      : options.storyTitle;
  triggerDownload(`${sanitizeFilename(baseName)}.html`, html, 'text/html;charset=utf-8');
}

export function exportStoryAsRtf(options: ExportOptions): void {
  const rtf = buildExportRtf(options);
  const selected = getSelectedChapters(options);
  const baseName =
    options.scope === 'chapter' && selected[0]
      ? `${options.storyTitle}-${selected[0].title}`
      : options.storyTitle;
  triggerDownload(`${sanitizeFilename(baseName)}.rtf`, rtf, 'application/rtf;charset=utf-8');
}
