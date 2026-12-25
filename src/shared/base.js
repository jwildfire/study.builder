// Where a bundle finds the files it fetches: its `vendor/`, `r/` and other
// folders are served beside it. study.builder's and study.settings' bundles each
// hold a copy of this file; study.viewer's fetches nothing and has none.

// The folder of the script that defined the global. The browser names a script
// only while it runs, so this is read as the bundle loads and not when it is
// called. A module is never named: there it is the page's own folder.
const scriptBase = (() => {
  try {
    const script = typeof document !== 'undefined' ? document.currentScript : null;
    return script && script.src ? new URL('.', script.src).href : './';
  } catch {
    return './';
  }
})();

/** What a page asked for, with that folder as `base` unless it names one. */
export const withBase = (options = {}) => ({ base: scriptBase, ...options });
