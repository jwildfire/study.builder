// Small things every screen draws with.

import { hostTheme } from './theme.js';

/** `3 sites`, `1 site`. */
export const count = (number, noun) =>
  `${Number(number).toLocaleString('en-US')} ${noun}${Number(number) === 1 ? '' : 's'}`;

/** What an error says. */
export const messageOf = (error) => (error && error.message ? error.message : String(error));

/** Where a page keeps its count of mounts: every bundle on it finds the same one by this name. */
const MOUNTS = Symbol.for('study-builder-mounts');

/**
 * The makers every screen uses.
 *
 * `more({ key, label, now, open, onToggle, body })` is the row that opens: a
 * full-width button that names a part (`label`) and says its current setting
 * (`now`), with the part's controls (`body`) under it. The body is always in
 * the page and `hidden` while the row is closed. Pressing the head calls
 * `onToggle(!open)`; the caller keeps which rows are open and draws again.
 *
 * `id(key)` is an element id made from a key, the same on every draw and
 * different in every mount on a page, whichever bundle it is of: one count is
 * kept for the page, on `globalThis`.
 * @param {Document} doc The document to make elements in.
 * @returns {{el: Function, button: Function, more: Function, id: Function}} `el(tag, className, text)`, `button(className, label, onClick, action)`, `more(options)` and `id(key)`.
 */
export function domOf(doc) {
  // Any script on the page can write there. What is no count is not counted on: ids need one.
  const before = globalThis[MOUNTS];
  const mount = (Number.isSafeInteger(before) ? before : 0) + 1;
  globalThis[MOUNTS] = mount;
  const prefix = `sb${mount}`;
  const el = (tag, className, text) => {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const button = (className, label, onClick, action) => {
    const made = el('button', `sb-button${className ? ` ${className}` : ''}`, label);
    made.type = 'button';
    made.onclick = onClick;
    if (action) made.dataset.action = action;
    return made;
  };
  const id = (key) =>
    `${prefix}-${String(key).replace(/[^\w-]/g, (c) => `_${c.charCodeAt(0).toString(16)}`)}`;
  const more = ({ key, label, now = '', open = false, onToggle = null, body = null }) => {
    const row = el('div', 'sb-more');
    row.dataset.more = key;
    row.dataset.open = String(Boolean(open));
    const head = el('button', 'sb-more-head');
    head.type = 'button';
    head.dataset.action = 'more';
    head.dataset.more = key;
    head.setAttribute('aria-expanded', String(Boolean(open)));
    const inside = el('div', 'sb-more-body');
    inside.id = id(`more-${key}`);
    head.setAttribute('aria-controls', inside.id);
    const mark = el('span', 'sb-more-mark');
    mark.setAttribute('aria-hidden', 'true');
    head.append(el('span', 'sb-more-label', label), el('span', 'sb-more-now', now || ''), mark);
    head.onclick = () => {
      if (onToggle) onToggle(!open);
    };
    if (body !== null && body !== undefined) {
      for (const part of [].concat(body)) {
        if (part !== null && part !== undefined && part !== false) inside.append(part);
      }
    }
    inside.hidden = !open;
    row.append(head, inside);
    return row;
  };
  return { el, button, more, id };
}

/**
 * Light or dark: what the page said, else what the page behind looks like.
 * @param {Element} shell The widget's outer element.
 * @param {?string} theme `light`, `dark`, or null to match the page.
 * @param {Element} root The element the widget is drawn in.
 * @returns {void}
 */
export function themed(shell, theme, root) {
  const shown = theme || hostTheme(root);
  if (shown) shell.dataset.theme = shown;
  else delete shell.dataset.theme;
}

/**
 * Save a file from the page: a link with the bytes behind it, pressed.
 * @param {string} name The file's name.
 * @param {Uint8Array|string} bytes What it holds.
 * @param {string} type Its media type.
 * @returns {void}
 */
export function saveFile(name, bytes, type) {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
