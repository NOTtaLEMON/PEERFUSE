/**
 * Shared helpers: safe HTML templates, toasts, dates and AI text rendering.
 */
window.PF = window.PF || {};

(function (PF) {
  /** Marks text that is already safe HTML. Only html`` and renderMarkdown create it. */
  class SafeHtml {
    constructor(text) { this.text = text; }
    toString() { return this.text; }
  }

  const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c]);

  function toHtml(value) {
    if (value instanceof SafeHtml) return value.text;
    if (Array.isArray(value)) return value.map(toHtml).join('');
    if (value === null || value === undefined || value === false) return '';
    return escapeHtml(value);
  }

  /** Template tag that escapes every value, so names and messages can never become markup. */
  PF.html = (strings, ...values) => new SafeHtml(
    strings.reduce((out, part, i) => out + toHtml(values[i - 1]) + part));
  PF.escapeHtml = escapeHtml;

  /** Put a template into an element (an id or the element itself) and return the element. */
  PF.render = (target, content) => {
    const el = typeof target === 'string' ? document.getElementById(target) : target;
    if (el) el.innerHTML = toHtml(content);
    return el;
  };
  PF.$ = (id) => document.getElementById(id);

  /** Short message at the bottom of the screen; also announced by screen readers. */
  PF.toast = (message, type = 'info') => {
    const item = document.createElement('div');
    item.className = `toast toast-${type}`;
    item.textContent = message;
    PF.$('toasts').appendChild(item);
    setTimeout(() => item.remove(), 4500);
  };

  /** Run an async click handler with the button disabled, reporting failures as a toast. */
  PF.busy = async (button, work, failure = 'Something went wrong. Please try again.') => {
    if (button) button.disabled = true;
    try {
      return await work();
    } catch (error) {
      console.error(error);
      PF.toast(error.userMessage || failure, 'error');
      return undefined;
    } finally {
      if (button) button.disabled = false;
    }
  };

  PF.formatDate = (time) => new Date(time).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  PF.formatTime = (time) => new Date(time).toLocaleString(undefined,
    { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  PF.formatMinutes = (minutes) => minutes < 60 ? `${minutes} min`
    : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`;
  PF.plural = (count, word, many = `${word}s`) => `${count} ${count === 1 ? word : many}`;

  /** Name to show for another student. Old profiles sometimes stored an email: never show it. */
  PF.displayName = (name) => {
    const text = String(name || '').trim();
    return !text || text.includes('@') ? 'PeerFuse student' : text;
  };

  // ---------- AI text ----------

  // $...$ counts as maths only without a space just inside it or a digit right after it, so
  // "costs $500 and sells for $800" stays text. Spaces are fine when it clearly is a formula
  const MATH = new RegExp('(' + [
    /\$\$[\s\S]+?\$\$/, /\\\([\s\S]+?\\\)/, /\\\[[\s\S]+?\\\]/,
    /(?<!\\)\$(?=\S)[^$\n]*?[^\s$\\]\$(?!\d)/, /(?<!\\)\$ (?=[^$\n]*[\\^_=])[^$\n]+? \$(?!\d)/
  ].map((part) => part.source).join('|') + ')', 'g');

  /** Typeset maths inside an element. Without KaTeX the plain text stays readable. */
  PF.renderMath = (element) => {
    if (!element || !window.katex) return;
    const texts = [];
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) texts.push(walker.currentNode);
    texts.filter((node) => !node.parentElement.closest('code, pre')).forEach((node) => {
      const parts = node.data.split(MATH);
      if (parts.length === 1) return;
      node.replaceWith(...parts.map((part, i) => {
        if (i % 2 === 0) return part;
        const span = document.createElement('span');
        const wide = part.startsWith('$$') || !part.startsWith('$');
        window.katex.render(wide ? part.slice(2, -2) : part.slice(1, -1), span,
          { displayMode: part.startsWith('$$') || part.startsWith('\\['), throwOnError: false });
        return span;
      }));
    });
  };

  /**
   * Turn the AI's Markdown into safe HTML. Maths is set aside first so Markdown can't
   * mangle it; DOMPurify removes anything unsafe. Without the libraries, show plain text.
   */
  PF.renderMarkdown = (markdown) => {
    const source = String(markdown || '');
    if (!window.marked || !window.DOMPurify) {
      return PF.html`<div class="plain-text">${source}</div>`;
    }
    const maths = [];
    const text = source.replace(MATH, (m) => { maths.push(m); return `MATHBLOCK${maths.length - 1}END`; });
    const clean = window.DOMPurify.sanitize(window.marked.parse(text, { gfm: true, breaks: true }), { FORBID_TAGS: ['img', 'style', 'form', 'input'] });
    return new SafeHtml(clean.replace(/MATHBLOCK(\d+)END/g, (_, i) => escapeHtml(maths[Number(i)] ?? '')));
  };

  // Emphasis marks touch the words they surround. The ones in 2*3*4 or "int *p, *q" are content
  const BOLD = /(?<![\w*])\*\*(?=[^\s*])([^*]*[^\s*])\*\*(?![\w*])/g;
  const ITALIC = /(?<![\w*)\]])\*(?=[^\s*])([^*]*[^\s*])\*(?=$|[\s.,;:!?)])/g;

  /** Plain AI text for quizzes: drop bold, italic and code marks, but leave maths untouched. */
  PF.stripMarks = (text) => String(text || '').split(MATH).map((part, i) => (i % 2 ? part : part
    .replace(BOLD, '$1').replace(ITALIC, '$1').replace(/`([^`]+)`/g, '$1')))
    .join('').replace(/\s+/g, ' ').trim();
})(window.PF);
