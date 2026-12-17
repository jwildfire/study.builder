// @vitest-environment jsdom
// The site's study and builder pages read the address. One that is not well
// formed, such as one ending "#%E0", must not stop either page loading.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const site = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'site');
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const run = (source) => new Function(source)();

afterEach(() => {
  delete window.StudyBuilder;
  delete window.__studyBuilder;
  window.location.hash = '';
  document.body.innerHTML = '';
});

describe('a malformed address', () => {
  it('opens the first study on the study page', async () => {
    document.body.innerHTML =
      '<p id="said"></p><select id="which"></select><h1 id="title"></h1><div id="study"></div>';
    const preset = { id: 'cdisc-pilot-protocol', name: 'CDISC pilot', study: 'x.json.gz' };
    const mountStudy = vi.fn(() => ({ destroy() {} }));
    window.StudyBuilder = {
      createShelf: () => ({ available: false }),
      fetchPresets: async () => [preset],
      listStudies: async () => [],
      openPreset: async () => ({ study: { name: 'CDISC pilot' } }),
      mountStudy
    };
    window.location.hash = '%E0';
    run(readFileSync(path.join(site, 'study-page.js'), 'utf8'));
    for (let i = 0; i < 5; i += 1) await settle();
    expect(mountStudy).toHaveBeenCalled();
    expect(document.getElementById('which').value).toBe('preset:cdisc-pilot-protocol');
    expect(document.getElementById('title').textContent).toBe('CDISC pilot');
  });

  it('opens the empty form on the builder page', async () => {
    document.body.innerHTML = '<p id="said"></p><div id="builder"></div>';
    const page = readFileSync(path.join(site, 'builder.html'), 'utf8');
    const source = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)]
      .map((match) => match[1])
      .find((one) => one.includes('StudyBuilder.mount('));
    expect(source).toBeTruthy();
    const mount = vi.fn(() => ({ build() {}, open() {} }));
    window.StudyBuilder = { createShelf: () => ({ available: false }), mount };
    window.location.hash = '%E0';
    run(source);
    for (let i = 0; i < 5; i += 1) await settle();
    expect(mount).toHaveBeenCalledTimes(1);
    expect(mount.mock.calls[0][1].settings).toBeUndefined();
    expect(document.getElementById('said').textContent).toBe('');
  });
});
