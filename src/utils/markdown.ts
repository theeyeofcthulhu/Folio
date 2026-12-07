import MarkdownIt, {
  type MarkdownIt as MarkdownItInstance,
  type MarkdownItOptions,
  type Renderer,
  type Token,
} from 'markdown-it';
import TurndownService from 'turndown';

const BLOCK_LINE_TOKENS = [
  'paragraph_open',
  'heading_open',
  'blockquote_open',
  'bullet_list_open',
  'ordered_list_open',
  'list_item_open',
  'table_open',
];

function createPreviewMarkdownParser(): MarkdownItInstance {
  const md = new MarkdownIt({
    html: false,
    xhtmlOut: true,
    breaks: true,
    linkify: true,
    typographer: true,
  });

  // Annotate block-level tokens with source line ranges (1-indexed)
  for (const tokenType of BLOCK_LINE_TOKENS) {
    const defaultRender =
      md.renderer.rules[tokenType] ||
      function (
        tokens: Token[],
        idx: number,
        options: Required<MarkdownItOptions>,
        _env: unknown,
        self: Renderer
      ) {
        return self.renderToken(tokens, idx, options);
      };

    md.renderer.rules[tokenType] = (tokens, idx, options, env, self) => {
      const token = tokens[idx];
      if (token.map && token.map.length === 2) {
        token.attrSet('data-source-line-start', String(token.map[0] + 1));
        token.attrSet('data-source-line-end', String(Math.max(token.map[0] + 1, token.map[1])));
      }
      return defaultRender(tokens, idx, options, env, self);
    };
  }

  // Self-closing block tokens: hr, fence, code_block
  const defaultHr =
    md.renderer.rules.hr ||
    function (tokens, idx, options, _env, self) {
      return self.renderToken(tokens, idx, options);
    };
  md.renderer.rules.hr = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    if (token.map && token.map.length === 2) {
      token.attrSet('data-source-line-start', String(token.map[0] + 1));
      token.attrSet('data-source-line-end', String(Math.max(token.map[0] + 1, token.map[1])));
    }
    return defaultHr(tokens, idx, options, env, self);
  };

  const defaultFence = md.renderer.rules.fence;
  md.renderer.rules.fence = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    const lineAttrs =
      token.map && token.map.length === 2
        ? ` data-source-line-start="${token.map[0] + 1}" data-source-line-end="${Math.max(token.map[0] + 1, token.map[1])}"`
        : '';
    const html = defaultFence ? defaultFence(tokens, idx, options, env, self) : self.renderToken(tokens, idx, options);
    return html.replace(/^<pre>/, `<pre${lineAttrs}>`);
  };

  const defaultCodeBlock = md.renderer.rules.code_block;
  md.renderer.rules.code_block = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    const lineAttrs =
      token.map && token.map.length === 2
        ? ` data-source-line-start="${token.map[0] + 1}" data-source-line-end="${Math.max(token.map[0] + 1, token.map[1])}"`
        : '';
    const html = defaultCodeBlock
      ? defaultCodeBlock(tokens, idx, options, env, self)
      : self.renderToken(tokens, idx, options);
    return html.replace(/^<pre>/, `<pre${lineAttrs}>`);
  };

  return md;
}

export const previewMd = createPreviewMarkdownParser();

// Pandoc-mirrored parser: literal translation, <hr />, smart directional quotes
export const exportMd = new MarkdownIt({
  html: false,
  xhtmlOut: true,
  breaks: false,
  linkify: false,
  typographer: true,
});

export const cleanMd = new MarkdownIt({
  html: false,
  xhtmlOut: true,
  breaks: true,
  linkify: true,
  typographer: true,
});

const turndown = new TurndownService({
  headingStyle: 'atx',
  hr: '---',
  bulletListMarker: '-',
  codeBlockStyle: 'fenced',
  emDelimiter: '*',
  strongDelimiter: '**',
});

// Keep TipTap empty paragraphs as blank lines cleanly
turndown.addRule('emptyParagraph', {
  filter: (node) =>
    node.nodeName === 'P' &&
    node.textContent === '' &&
    node.childNodes.length <= 1,
  replacement: () => '\n\n',
});

export function renderMarkdownForPreview(markdown: string): string {
  return previewMd.render(markdown);
}

export function renderMarkdownAsPandocHtml(markdown: string): string {
  return exportMd.render(markdown);
}

export function markdownToWysiwygHtml(markdown: string): string {
  if (!markdown.trim()) {
    return '<p></p>';
  }
  return cleanMd.render(markdown);
}

export function wysiwygHtmlToMarkdown(html: string): string {
  if (!html || html === '<p></p>') {
    return '';
  }
  return turndown.turndown(html).trim();
}

export function countWords(text: string): number {
  const cleaned = text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#*_~`>\[\]()]/g, ' ')
    .trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}
