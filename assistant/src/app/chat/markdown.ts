import createDOMPurify from 'dompurify';
import { Marked } from 'marked';

// Model output is untrusted. Markdown goes to HTML through marked, with any
// raw HTML in the source escaped so it reads as text, then through DOMPurify,
// which keeps only the formatting a chat reply needs.
const marked = new Marked({
  gfm: true,
  async: false,
  renderer: {
    html: ({ text }) => escapeHtml(text),
  },
});

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// Its own instance, so the hooks below don't leak into any other use of
// DOMPurify on the page.
const purify = createDOMPurify(window);

purify.addHook('afterSanitizeAttributes', node => {
  // A code block scrolls sideways, so it has to take focus for keyboard users
  // to scroll it (WCAG 2.1.1; axe's scrollable-region-focusable).
  if (node.tagName === 'PRE') {
    node.setAttribute('tabindex', '0');
    return;
  }
  if (node.tagName !== 'A') return;
  const href = node.getAttribute('href') ?? '';
  if (!/^https?:\/\//i.test(href)) {
    node.removeAttribute('href');
    return;
  }
  node.setAttribute('rel', 'noopener noreferrer');
  node.setAttribute('target', '_blank');
});

const ALLOWED_TAGS = [
  'p', 'br', 'strong', 'em', 'del', 'code', 'pre', 'blockquote',
  'ul', 'ol', 'li', 'a', 'h3', 'h4', 'h5', 'h6', 'hr',
  'table', 'thead', 'tbody', 'tr', 'th', 'td',
];

/**
 * Images are left out: a reply could otherwise make the page load any URL.
 * h1 and h2 are left out because the page's own outline owns those levels.
 */
export function renderMarkdown(source: string): string {
  const html = marked.parse(source) as string;
  return purify.sanitize(html, {
    ALLOWED_TAGS,
    ALLOWED_ATTR: ['href', 'rel', 'target', 'start'],
  });
}
