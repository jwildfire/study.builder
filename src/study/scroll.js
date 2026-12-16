// A box for something wider than a phone: it scrolls sideways inside the page,
// never the page itself, and a keyboard can scroll it too. It takes focus and
// says what it holds only while it has something to scroll.

/**
 * Make a box scroll sideways on its own, with a name.
 * @param {Element} box The box: a table's wrapper, a chart's frame.
 * @param {string} label What it holds, for a screen reader.
 * @returns {Element} The same box.
 */
export function scrolling(box, label) {
  const name = () => {
    box.tabIndex = 0;
    box.setAttribute('role', 'region');
    box.setAttribute('aria-label', label);
  };
  name();
  // Where the page can watch sizes, a box that fits is no tab stop.
  const Watcher = box.ownerDocument.defaultView?.ResizeObserver;
  if (Watcher) {
    new Watcher(() => {
      if (box.scrollWidth > box.clientWidth + 1) name();
      else
        for (const attribute of ['tabindex', 'role', 'aria-label']) box.removeAttribute(attribute);
    }).observe(box);
  }
  return box;
}
