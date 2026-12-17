// A box for something wider than a phone: it scrolls sideways inside the page,
// never the page itself, and a keyboard can scroll it too. It takes focus and
// says what it holds only while it has something to scroll.

// The size watchers that are running, by the box each watches. A view that
// draws boxes stops their watchers with `stopScrolling` before it is drawn
// again; a watcher that finds its box gone from the page stops itself.
const watchers = new Map();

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
    stopOne(box);
    const watcher = new Watcher(() => {
      // Gone from the page since: nothing more to watch.
      if (!box.isConnected) {
        stopOne(box);
        return;
      }
      if (box.scrollWidth > box.clientWidth + 1) name();
      else
        for (const attribute of ['tabindex', 'role', 'aria-label']) box.removeAttribute(attribute);
    });
    watcher.observe(box);
    watchers.set(box, watcher);
  }
  return box;
}

function stopOne(box) {
  const watcher = watchers.get(box);
  if (!watcher) return;
  watcher.disconnect();
  watchers.delete(box);
}

/**
 * Stop the size watchers of the scrolling boxes inside an element.
 * @param {Element} within The element whose boxes go: a view's body.
 * @returns {void}
 */
export function stopScrolling(within) {
  for (const box of [...watchers.keys()]) {
    if (box === within || within.contains(box)) stopOne(box);
  }
}

/**
 * How many size watchers are running, for the tests.
 * @returns {number}
 */
export const watching = () => watchers.size;
