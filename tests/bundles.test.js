import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM, VirtualConsole, requestInterceptor } from 'jsdom';

// The built bundles, as a page has them: what each gives to a page by name,
// and that its files are looked for beside the script and not beside the page.
// `npm run build:check` holds dist/ to src/.

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (name) => readFileSync(path.join(root, name), 'utf8');

/** Every public name. A new one is a promise to every page: it is written down here first. */
const NAMES = {
  StudySettings: ['mountSettings', 'runStudyFile', 'version'],
  StudyBuilder: [
    'ACTIVITY_DOMAINS',
    'AREAS',
    'ASSUMED',
    'CAVEATS',
    'CONFIG_FORMAT',
    'COPIED_FROM',
    'COUNTERPARTS',
    'DEFAULTS',
    'DEFAULT_ARMS',
    'DEFAULT_DOMAINS',
    'DOMAINS',
    'DOWNLOADS',
    'KEYS',
    'KIND_MARKS',
    'LIMITS',
    'MANIFEST_FORMAT',
    'OUTLIERS',
    'PACKAGES',
    'PHASES',
    'PRESETS_FORMAT',
    'PROFILE_SAID',
    'PROTOCOL_FORMAT',
    'ProtocolError',
    'RAW_LABELS',
    'READY_PROTOCOLS',
    'RESULT_LABELS',
    'SNAPSHOTS',
    'STANDARD',
    'STUDIES_FORMAT',
    'STUDY_FORMAT',
    'STUDY_KINDS',
    'STUDY_YAML_FORMAT',
    'StudyBuilderError',
    'WEBR_VERSION',
    'ageSaid',
    'armNames',
    'buildStudy',
    'columnsOf',
    'configOf',
    'createBuilder',
    'createConnection',
    'createShelf',
    'daysOf',
    'describeStudy',
    'designSaid',
    'domainOf',
    'efficacyOf',
    'endpointLink',
    'factsLine',
    'fetchPresets',
    'firstRows',
    'growthOf',
    'isUsdm',
    'keptStudies',
    'listStudies',
    'manifestOf',
    'markOf',
    'memoryBackend',
    'metadataOf',
    'mount',
    'mountPicker',
    'mountStudy',
    'openListed',
    'openPreset',
    'openStudy',
    'overviewOf',
    'pipelineOf',
    'planOf',
    'profileSaid',
    'protocolSaid',
    'protocolSettings',
    'rOptions',
    'readAssumptions',
    'readDocument',
    'readEfficacy',
    'readPresets',
    'readProtocol',
    'readSettings',
    'readStudies',
    'readTable',
    'readUsdm',
    'referenceArm',
    'savedOf',
    'settingsOfArgs',
    'studyOf',
    'studyPartsOf',
    'studyYamlOf',
    'version',
    'withLayerNeeds',
    'withNeeds',
    'withPhase',
    'yamlOf',
    'zipOf'
  ]
};
const FILES = { StudySettings: 'study.settings', StudyBuilder: 'study.builder' };

const PAGE = 'https://site.test/pages/one/page.html';
const KIT = 'https://site.test/kit/1.0';

/** A page with the bundle, and with `others` after it, from another folder of its site. `asked` has every address it fetches; no answer comes. */
async function pageWith(global, ...others) {
  const asked = [];
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (error) => errors.push(error.message));
  const files = new Map(
    [global, ...others].map((one) => [`${KIT}/${FILES[one]}.js`, `dist/${FILES[one]}.js`])
  );
  const scripts = [...files.keys()].map((src) => `<script src="${src}"></script>`).join('');
  const { window } = new JSDOM(`<div id="here"></div>${scripts}`, {
    url: PAGE,
    runScripts: 'dangerously',
    virtualConsole,
    resources: {
      interceptors: [
        requestInterceptor(({ url }) => {
          const text = files.has(url) ? read(files.get(url)) : '';
          return new Response(text, { headers: { 'content-type': 'text/javascript' } });
        })
      ]
    },
    beforeParse(page) {
      Object.defineProperty(page, 'crypto', { value: webcrypto });
      Object.assign(page, {
        TextEncoder,
        TextDecoder,
        fetch: async (address) => {
          asked.push(new URL(address, PAGE).href);
          throw new TypeError('no answer');
        }
      });
    }
  });
  await new Promise((done) => window.addEventListener('load', done));
  expect(errors).toEqual([]);
  // The script has ended, so no one can ask any more which it was.
  expect(window.document.currentScript).toBeNull();
  return { window, asked, bundle: window[global] };
}

let page;
afterEach(() => {
  page?.window.close();
  page = null;
  vi.unstubAllGlobals();
});

describe('the public names', () => {
  for (const [global, names] of Object.entries(NAMES)) {
    it(`of ${global} are these and no others, as a script and as a module`, async () => {
      page = await pageWith(global);
      expect(Object.keys(page.bundle).sort()).toEqual(names);
      const module = await import(`../dist/${FILES[global]}.mjs`);
      expect(Object.keys(module).sort()).toEqual(names);
      const { version } = JSON.parse(read('package.json'));
      expect([page.bundle.version, module.version]).toEqual([version, version]);
    });
  }

  it('are of these three bundles, and dist/ holds nothing else', () => {
    expect(readdirSync(path.join(root, 'dist')).sort()).toEqual([
      'study.builder.js',
      'study.builder.mjs',
      'study.settings.js',
      'study.settings.mjs',
      'study.viewer.js',
      'study.viewer.mjs'
    ]);
  });
});

describe('where a bundle looks for its files, on a page in another folder', () => {
  const studyFile = {
    format: 'study.portfolio/study/1',
    id: 'made-up',
    origin: 'simulated',
    seed: 1
  };

  it('is beside study.settings.js: for a run, and for Simulate on the panel', async () => {
    page = await pageWith('StudySettings');
    const { asked, bundle, window } = page;
    await expect(bundle.runStudyFile({ studyFile })).rejects.toThrow(`${KIT}/vendor/sim.data/`);
    const run = asked.splice(0);
    expect(run.length).toBeGreaterThan(0);
    for (const one of run) expect(one).toMatch(/^https:\/\/site\.test\/kit\/1\.0\/vendor\//);

    // An object of the page's own, as a page's script reads one.
    const document = window.JSON.parse(JSON.stringify(studyFile));
    const panel = bundle.mountSettings('#here', { document, simulate: true });
    expect(asked).toEqual([]);
    window.document.querySelector('[data-action=simulate]').click();
    await vi.waitFor(() => expect(panel.state().simulation).toBe('refused'));
    expect(asked.sort()).toEqual(run.sort());
    panel.destroy();
  });

  it('is beside study.builder.js: for the lists it opens with', async () => {
    page = await pageWith('StudyBuilder');
    const { asked, bundle } = page;
    bundle.mount('#here');
    await vi.waitFor(() => expect(asked).toContain(`${KIT}/presets/index.json`));
    bundle.mountPicker('#here');
    await vi.waitFor(() => expect(asked).toContain(`${KIT}/studies/index.json`));
    for (const one of asked) expect(one).toMatch(/^https:\/\/site\.test\/kit\/1\.0\//);
  });

  it('is what a page says where it says it', async () => {
    page = await pageWith('StudySettings');
    const { asked, bundle } = page;
    const base = 'https://site.test/elsewhere/';
    await expect(bundle.runStudyFile({ studyFile, base })).rejects.toThrow('did not load');
    for (const one of asked) expect(one.startsWith(`${base}vendor/`), one).toBe(true);
  });

  it('is beside the page for a module, since a browser names no module’s script', async () => {
    const asked = [];
    vi.stubGlobal('location', new URL(PAGE));
    vi.stubGlobal('fetch', async (address) => {
      asked.push(address);
      throw new TypeError('no answer');
    });
    const { runStudyFile } = await import('../dist/study.settings.mjs');
    await expect(runStudyFile({ studyFile })).rejects.toThrow('did not load');
    expect(asked.length).toBeGreaterThan(0);
    for (const one of asked) expect(one).toMatch(/^https:\/\/site\.test\/pages\/one\/vendor\//);
  });
});

describe('two bundles on one page', () => {
  it('give their elements different ids, since one count is kept for the page', async () => {
    page = await pageWith('StudyBuilder', 'StudySettings');
    const { StudyBuilder, StudySettings, document } = page.window;
    const [form, panel] = [1, 2].map(() =>
      document.body.appendChild(document.createElement('div'))
    );
    const idsIn = (box) => [...box.querySelectorAll('[id]')].map((one) => one.id);
    const countOf = (id) => id.split('-')[0];

    StudyBuilder.mount(form);
    await vi.waitFor(() => expect(idsIn(form).length).toBeGreaterThan(0));
    const given = {
      format: 'study.portfolio/study/1',
      id: 'made-up',
      origin: 'simulated',
      seed: 1
    };
    StudySettings.mountSettings(panel, { document: page.window.JSON.parse(JSON.stringify(given)) });
    expect(idsIn(panel).length).toBeGreaterThan(0);

    const ids = [...idsIn(form), ...idsIn(panel)];
    expect(new Set(ids.map(countOf)).size).toBe(2);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('a database that a page made', () => {
  it('is refused with a sentence, and nothing is fetched or run', async () => {
    page = await pageWith('StudySettings');
    const { asked, bundle } = page;
    const database = { query: vi.fn(), exec: vi.fn(), close: vi.fn() };
    const studyFile = { format: 'study.portfolio/study/1', id: 'made-up' };
    await expect(bundle.runStudyFile({ studyFile, database })).rejects.toThrow(
      'The database was not opened by openDatabase, so nothing is run on it.'
    );
    expect(asked).toEqual([]);
    for (const call of Object.values(database)) expect(call).not.toHaveBeenCalled();
  });
});
