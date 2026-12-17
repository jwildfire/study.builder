// @vitest-environment jsdom
// What the study view starts, it stops: the page's own part of the Overview
// (`overviewTop`) and the size watchers of the boxes that scroll sideways.

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mountStudy } from '../src/study/widget.js';
import { openStudy } from '../src/engine/saved.js';
import { scrolling, stopScrolling, watching } from '../src/study/scroll.js';

const file = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  'protocols/observational.study.json.gz'
);
let study;
let handle = null;
const q = (selector) => document.querySelector(selector);

// jsdom has no ResizeObserver: a stand-in that counts the ones running.
const running = new Set();
class FakeWatcher {
  constructor(callback) {
    this.callback = callback;
  }
  observe(box) {
    this.box = box;
    running.add(this);
  }
  disconnect() {
    running.delete(this);
  }
}

beforeAll(async () => {
  study = await openStudy(JSON.parse(gunzipSync(readFileSync(file)).toString()));
});
beforeEach(() => {
  document.body.innerHTML = '<div id="b"></div>';
  running.clear();
  window.ResizeObserver = FakeWatcher;
});
afterEach(() => {
  if (handle) handle.destroy();
  handle = null;
  delete window.ResizeObserver;
  vi.restoreAllMocks();
});

describe('the page’s own part of the Overview', () => {
  it('is drawn above the counts with the study, and stopped before each redraw and on destroy', () => {
    const stops = [];
    const overviewTop = vi.fn((box, shown) => {
      box.append(Object.assign(document.createElement('p'), { textContent: shown.id || 'drawn' }));
      const stop = vi.fn();
      stops.push(stop);
      return stop;
    });
    handle = mountStudy('#b', { study, overviewTop });
    expect(overviewTop).toHaveBeenCalledTimes(1);
    expect(q('.sb-host-top p')).not.toBeNull();
    expect(q('.sb-host-top').nextElementSibling.classList.contains('sb-tiles')).toBe(true);
    // Going to another view stops it; it is not drawn there.
    q('.sv-view[data-section="data"]').click();
    expect(stops[0]).toHaveBeenCalledTimes(1);
    expect(q('.sb-host-top')).toBeNull();
    // Back on the Overview it is drawn afresh, and destroy stops that one.
    q('.sv-view[data-section="overview"]').click();
    expect(overviewTop).toHaveBeenCalledTimes(2);
    expect(stops[1]).not.toHaveBeenCalled();
    handle.destroy();
    handle = null;
    expect(stops[1]).toHaveBeenCalledTimes(1);
  });

  it('says so in its place when it throws, and the rest of the Overview is drawn', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    handle = mountStudy('#b', {
      study,
      overviewTop: () => {
        throw new Error('The summary could not be read.');
      }
    });
    const slot = q('.sb-host-top');
    expect(slot.dataset.failed).toBe('true');
    expect(slot.textContent).toBe(
      'The page’s own part of the Overview did not draw. The summary could not be read.'
    );
    expect(q('.sb-tiles')).not.toBeNull();
    expect(q('.sb-next')).not.toBeNull();
    expect(error).toHaveBeenCalled();
  });

  it('may return nothing, as before', () => {
    handle = mountStudy('#b', { study, overviewTop: (box) => box.append('Hello') });
    expect(q('.sb-host-top').textContent).toBe('Hello');
    q('.sv-view[data-section="data"]').click();
    q('.sv-view[data-section="overview"]').click();
    expect(q('.sb-host-top').textContent).toBe('Hello');
  });
});

describe('the size watchers of the scrolling boxes', () => {
  it('are stopped when the view is drawn again and when the study view is destroyed', () => {
    handle = mountStudy('#b', { study });
    const first = running.size;
    expect(first).toBeGreaterThan(0);
    // Pressing between views many times does not pile them up.
    for (let i = 0; i < 5; i += 1) {
      q('.sv-view[data-section="operations"]').click();
      q('.sv-view[data-section="overview"]').click();
    }
    expect(running.size).toBe(first);
    handle.destroy();
    handle = null;
    expect(running.size).toBe(0);
  });

  it('stops one box, or every box inside an element, and a watcher stops itself once its box is gone', () => {
    const before = watching();
    const outer = document.createElement('div');
    const one = scrolling(document.createElement('div'), 'One');
    const two = scrolling(document.createElement('div'), 'Two');
    outer.append(one, two);
    document.body.append(outer);
    expect(watching()).toBe(before + 2);
    stopScrolling(one);
    expect(watching()).toBe(before + 1);
    two.remove();
    [...running].find((watcher) => watcher.box === two).callback();
    expect(watching()).toBe(before);
    expect(running.size).toBe(0);
    const three = scrolling(document.createElement('div'), 'Three');
    outer.append(three);
    stopScrolling(outer);
    expect(watching()).toBe(before);
  });
});
