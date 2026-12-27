// @vitest-environment jsdom
import { describe, it, expect, vi, afterAll, afterEach, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { StudyBuilderError, createBuilder, rOptions, studyOf } from '../src/engine/build.js';
import { createConnection, foldersOf } from '../src/engine/r.js';
import { FILES_STAMP } from '../src/engine/files.js';
import { mount } from '../src/app/widget.js';
import { mountStudy } from '../src/study/widget.js';
import { readSettings } from '../src/engine/core.js';
import { domOf } from '../src/shared/dom.js';
import {
  CONFIG_FORMAT,
  PRESETS_FORMAT,
  STUDY_FORMAT,
  configOf,
  createShelf,
  fetchPresets,
  memoryBackend,
  openPreset,
  openStudy,
  readDocument,
  readPresets,
  savedOf
} from '../src/engine/saved.js';

// The build function and the widget, with a stand-in for R: the connection
// answers with a small study in the shape r/builder.R returns. Real R is held
// by a run in a browser.

/** CDISC's pilot protocol, as the page lists it. */
const PILOT = readFileSync(
  path.join(
    path.dirname(fileURLToPath(import.meta.url)),
    '..',
    'protocols/cdisc-pilot.protocol.json'
  ),
  'utf8'
);

/** The sections of a study with no protocol, no site metrics and no results by arm. */
const SECTIONS = ['Overview', 'Data', 'One participant'];
const column = (name, type = 'character') => ({ name, type });
const ANSWER = {
  study_id: 'BUILT-001',
  snapshot_date: '2012-09-30',
  snapshots: 9,
  seconds: 1.3,
  simulator: '2.1.0',
  notes: ['Site ids are written SITE1234 where gsm.datasim writes 0X1234.'],
  packages: { 'gsm.datasim': '2.1.0', 'gsm.mapping': '1.1.6', 'gsm.core': '1.3.1', workr: '1.1.0' },
  layers: [
    {
      id: 'raw',
      label: 'Raw',
      tables: [
        {
          id: 'SUBJ',
          table: 'Raw_SUBJ',
          name: 'Raw_SUBJ.csv',
          layer: 'raw',
          rows: 2,
          columns: [column('studyid'), column('subjid'), column('agerep', 'integer')],
          text: '"studyid","subjid","agerep"\n"BUILT-001","S1",40\n"BUILT-001","S2",51\n',
          made: { workflow: 'gsm.datasim', from: [] }
        },
        {
          id: 'AE',
          table: 'Raw_AE',
          name: 'Raw_AE.csv',
          layer: 'raw',
          rows: 1,
          columns: [column('subjid'), column('aetoxgr', 'integer')],
          text: '"subjid","aetoxgr"\n"S1",2\n',
          made: { workflow: 'gsm.datasim', from: [] }
        }
      ]
    },
    {
      id: 'raw.rbqm',
      label: 'Raw.RBQM',
      tables: [
        {
          id: 'AE',
          table: 'Mapped_AE',
          name: 'Mapped_AE.csv',
          layer: 'raw.rbqm',
          description: 'AE Data Mapping',
          rows: 1,
          columns: [column('subjid'), column('aetoxgr', 'integer')],
          text: '"subjid","aetoxgr"\n"S1",2\n',
          // One table read: R hands a list of one as it is.
          made: { workflow: 'Mapped_AE', from: 'Raw_AE' }
        }
      ]
    },
    {
      id: 'adam',
      label: 'ADaM',
      tables: [
        {
          id: 'ADAE',
          table: 'ADaM_ADAE',
          name: 'adae.csv',
          layer: 'adam',
          domain: 'ae',
          description: 'Adverse events analysis table',
          rows: 1,
          columns: [column('USUBJID'), column('AESEV')],
          text: '"USUBJID","AESEV"\n"S1","MODERATE"\n',
          made: { workflow: 'ADaM_ADAE', from: ['Raw_AE', 'ADaM_ADSL'] },
          definition: {
            meta: [
              { key: 'Type', value: 'ADaM' },
              { key: 'ID', value: 'ADAE' }
            ],
            spec: [
              { table: 'Raw_AE', columns: [{ name: 'subjid', type: 'character', required: true }] }
            ],
            steps: [
              {
                output: 'ADaM_ADAE',
                name: 'workr::RunQuery',
                params: [
                  { key: 'df', value: 'Raw_AE' },
                  { key: 'strQuery', value: 'SELECT subjid AS USUBJID FROM df' }
                ]
              }
            ]
          },
          mapping: [
            { column: 'USUBJID', from: 'Raw_AE.subjid', how: 'Copied' },
            { column: 'AESEV', from: 'Raw_AE.aetoxgr', how: 'Derived: the toxicity grade in words' }
          ]
        }
      ]
    }
  ]
};
const RAW = ANSWER.layers[0].tables;
const ADAE = ANSWER.layers[2].tables[0];

function fakeR(answer = { status: 'ok', value: ANSWER }) {
  const made = [];
  const connect = vi.fn((options) => {
    const connection = {
      options,
      runs: [],
      run: vi.fn(async (name, request) => {
        connection.runs.push({ name, request });
        return typeof answer === 'function' ? answer() : answer;
      }),
      close: vi.fn(async () => {})
    };
    made.push(connection);
    return connection;
  });
  return { connect, made };
}

describe('what R is given', () => {
  it('is the builder’s R, gsm.datasim’s own files and the vital signs spec, served under one address', () => {
    const options = rOptions('https://example.org/sb');
    expect(options.files[0]).toEqual({
      path: '/study.builder/r/builder.R',
      url: `https://example.org/sb/r/builder.R?v=${FILES_STAMP}`
    });
    expect(options.files.filter((file) => /gsm\.datasim\/R\/.+\.R$/.test(file.path))).toHaveLength(
      45
    );
    expect(options.files.map((file) => file.path)).toContain(
      '/study.builder/vendor/gsm.mapping-vitals/workflow/1_mappings/VS.yaml'
    );
    expect(options.files.slice(-19).map((file) => file.path)).toEqual([
      '/study.builder/workflows/adam/ADAE.yaml',
      '/study.builder/workflows/adam/ADEG.yaml',
      '/study.builder/workflows/adam/ADLB.yaml',
      '/study.builder/workflows/adam/ADQS.yaml',
      '/study.builder/workflows/adam/ADSL.yaml',
      '/study.builder/workflows/adam/ADVS.yaml',
      '/study.builder/workflows/admiral/ADAE.yaml',
      '/study.builder/workflows/admiral/ADLB.yaml',
      '/study.builder/workflows/admiral/ADLBHY.yaml',
      '/study.builder/workflows/admiral/ADSL.yaml',
      '/study.builder/workflows/analysis/AESummary.yaml',
      '/study.builder/workflows/analysis/AESummaryByArm.yaml',
      '/study.builder/workflows/analysis/EfficacySummary.yaml',
      '/study.builder/workflows/sdtm/AE.yaml',
      '/study.builder/workflows/sdtm/DM.yaml',
      '/study.builder/workflows/sdtm/LB.yaml',
      // The R files beside them: the functions the pharmaverse layers' steps call, and the one
      // the efficacy workflow's model step calls.
      '/study.builder/workflows/admiral/Admiral.R',
      '/study.builder/workflows/analysis/EfficacyModel.R',
      '/study.builder/workflows/sdtm/Sdtm.R'
    ]);
    // gsm's metric and reporting workflows, and the one R file the reporting needs.
    const paths = options.files.map((file) => file.path);
    expect(paths).toContain('/study.builder/vendor/gsm.kri/workflow/2_metrics/kri0001.yaml');
    expect(paths).toContain('/study.builder/vendor/gsm.kri/R/util-Report.R');
    expect(paths).toContain(
      '/study.builder/vendor/gsm.reporting/workflow/3_reporting/Results.yaml'
    );
    expect(options.source).toEqual(['/study.builder/r/builder.R']);
    expect(options.repos).toEqual([
      'https://example.org/sb/vendor/r-wasm/repo',
      'https://repo.r-wasm.org'
    ]);
  });

  it('installs gsm’s packages from where a page already serves them, when told', () => {
    expect(rOptions('./sb/', { repository: './r-wasm' }).repos).toEqual([
      './r-wasm',
      'https://repo.r-wasm.org'
    ]);
  });

  it('lists a path’s folders shallowest first', () => {
    expect(foldersOf('/a/b/c.R')).toEqual(['/a', '/a/b']);
  });
});

describe('a study with no page', () => {
  it('starts R on the first build, asks for the study, and returns its domains and files', async () => {
    const r = fakeR();
    const stages = [];
    const builder = createBuilder({
      base: './',
      createConnection: r.connect,
      onStage: (name) => stages.push(name)
    });
    expect(builder.started()).toBe(false);
    const study = await builder.build({ participants: 60, sites: 6, months: 4, domains: ['AE'] });
    expect(r.connect).toHaveBeenCalledTimes(1);
    expect(r.made[0].runs[0]).toEqual({
      name: 'builder_run',
      request: {
        args: {
          simulator: '/study.builder/vendor/gsm.datasim',
          study_name: 'BUILT-001',
          participants: 60,
          sites: 6,
          months: 4,
          outlier_intensity: 1,
          phase: 'P2',
          workflows: '/study.builder/workflows',
          therapeutic_area: 'Oncology',
          domains: ['AE'],
          kri: '/study.builder/vendor/gsm.kri',
          qtl: '/study.builder/vendor/gsm.qtl',
          reporting: '/study.builder/vendor/gsm.reporting',
          layers: ['raw', 'raw.rbqm', 'adam', 'analysis', 'reporting']
        }
      }
    });
    expect(study.id).toBe('BUILT-001');
    expect(
      study.domains.map((domain) => [domain.id, domain.label, domain.rows, domain.core])
    ).toEqual([
      ['SUBJ', 'Participants', 2, true],
      ['AE', 'Adverse events', 1, false]
    ]);
    expect(study.standard[0]).toMatchObject({ id: 'ae', name: 'adae.csv', from: ['AE', 'ADSL'] });
    expect(study.standard[0].mapping[1]).toEqual({
      column: 'AESEV',
      label: '',
      from: 'Raw_AE.aetoxgr',
      how: 'Derived: the toxicity grade in words'
    });
    expect(study.files()).toEqual({
      raw: [
        { name: 'Raw_SUBJ.csv', text: RAW[0].text },
        { name: 'Raw_AE.csv', text: RAW[1].text }
      ],
      standard: [{ name: 'adae.csv', text: ADAE.text }],
      layers: {
        raw: [
          { name: 'Raw_SUBJ.csv', text: RAW[0].text },
          { name: 'Raw_AE.csv', text: RAW[1].text }
        ],
        'raw.rbqm': [{ name: 'Mapped_AE.csv', text: RAW[1].text }],
        adam: [{ name: 'adae.csv', text: ADAE.text }]
      }
    });
    // Every layer, and one table by its layer and its id.
    expect(study.layers.map((layer) => [layer.id, layer.label, layer.tables.length])).toEqual([
      ['raw', 'Raw', 2],
      ['raw.rbqm', 'Raw.RBQM', 1],
      ['adam', 'ADaM', 1]
    ]);
    expect(study.table('adam', 'ADAE').rows).toBe(1);
    expect(study.table('raw.rbqm', 'AE').made).toEqual({ workflow: 'Mapped_AE', from: ['Raw_AE'] });
    expect(study.table('adam', 'ADVS')).toBeNull();
    expect(study.table('sdtm', 'AE')).toBeNull();
    // The manifest: a checksum for each table, and one key for the study.
    expect(study.manifest.format).toBe('study.builder/manifest/1');
    expect(study.manifest.key).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(study.manifest.tables.map((table) => table.file)).toEqual([
      'raw/Raw_SUBJ.csv',
      'raw/Raw_AE.csv',
      'raw.rbqm/Mapped_AE.csv',
      'adam/adae.csv'
    ]);
    expect(study.manifest.tables[3].made).toEqual({
      workflow: 'ADaM_ADAE',
      from: ['Raw_AE', 'ADaM_ADSL']
    });
    expect(study.manifest.packages['gsm.datasim']).toBe('2.1.0');
    expect(study.manifest.simulation.participants).toBe(60);
    // The metadata: a spec for every table, with its key and what each column joins to.
    expect(study.metadata.tables).toHaveLength(4);
    expect(study.spec('raw', 'SUBJ')).toMatchObject({ keys: ['subjid'], rows: 2 });
    expect(study.spec('raw', 'AE').columns[0]).toEqual({
      name: 'subjid',
      type: 'character',
      label: 'Participant id',
      key: false,
      joins: { layer: 'raw', id: 'SUBJ', column: 'subjid' }
    });
    expect(study.spec('adam', 'ADAE').columns[1]).toMatchObject({
      name: 'AESEV',
      from: 'Raw_AE.aetoxgr',
      how: 'Derived: the toxicity grade in words'
    });
    expect(study.spec('adam', 'ADVS')).toBeNull();
    expect(study.said).toContain(
      '60 participants at 6 sites over 4 months, in 2 domains and 3 layers'
    );
    // A second study is built on the same R, and says only that it is simulating.
    await builder.build();
    expect(r.connect).toHaveBeenCalledTimes(1);
    expect(stages).toEqual(['simulate']);
  });

  it('hands R the vital signs spec only when vital signs are wanted', async () => {
    const r = fakeR();
    const builder = createBuilder({ createConnection: r.connect });
    await builder.build({ domains: ['VS'] });
    await builder.build({ domains: ['AE'] });
    expect(r.made[0].runs[0].request.args.vitals).toBe(
      '/study.builder/vendor/gsm.mapping-vitals/workflow/1_mappings/VS.yaml'
    );
    expect(r.made[0].runs[1].request.args).not.toHaveProperty('vitals');
    // And its own workflows only when the ADaM layer is.
    await builder.build({ layers: ['raw.rbqm'] });
    expect(r.made[0].runs[0].request.args.workflows).toBe('/study.builder/workflows');
    expect(r.made[0].runs[2].request.args).not.toHaveProperty('workflows');
    // Raw is always named, so a study of raw alone is not asked for with an empty list.
    await builder.build({ layers: [] });
    expect(r.made[0].runs[3].request.args.layers).toEqual(['raw']);
  });

  it('uses a connection the page already has, and never closes it', async () => {
    const r = fakeR();
    const connection = r.connect({});
    const builder = createBuilder({ connection, createConnection: r.connect });
    expect(builder.started()).toBe(true);
    await builder.build();
    await builder.close();
    expect(r.connect).toHaveBeenCalledTimes(1);
    expect(connection.close).not.toHaveBeenCalled();
  });

  it('refuses settings R would refuse, without starting R', async () => {
    const r = fakeR();
    const builder = createBuilder({ createConnection: r.connect });
    await expect(builder.build({ sites: 900 })).rejects.toMatchObject({
      name: 'StudyBuilderError',
      problems: ['Sites must be a whole number from 1 to 100.']
    });
    expect(r.connect).not.toHaveBeenCalled();
  });

  it('says what R said when the build stops, and that R did not start when it did not', async () => {
    const stopped = createBuilder({
      createConnection: fakeR({ status: 'error', message: 'no visits' }).connect
    });
    await expect(stopped.build()).rejects.toThrow('The study was not built. R said: no visits');
    const offline = fakeR({ status: 'unavailable', message: 'Failed to fetch' });
    const builder = createBuilder({ createConnection: offline.connect });
    await expect(builder.build()).rejects.toThrow(
      'R could not be started in this browser: Failed to fetch'
    );
    // The next build starts R again.
    expect(builder.started()).toBe(false);
    await expect(builder.build()).rejects.toBeInstanceOf(StudyBuilderError);
    expect(offline.connect).toHaveBeenCalledTimes(2);
  });

  it('refuses an answer with no domains, or a table it cannot read', () => {
    const { args } = readSettings();
    expect(() => studyOf({ layers: [] }, args)).toThrow('R returned no domains');
    expect(() => studyOf({ layers: [{ id: 'raw', tables: [] }] }, args)).toThrow(
      'R returned no domains'
    );
    expect(() =>
      studyOf({ layers: [{ id: 'raw', tables: [{ id: 'AE', name: 'Raw_AE.csv' }] }] }, args)
    ).toThrow('a table that cannot be read');
  });
});

describe('the connection to R', () => {
  // A webR that records what is asked of it and answers with JSON text.
  function standIn(json = '{"ok":true}') {
    const calls = [];
    class WebR {
      constructor(options) {
        calls.push(['new', options]);
        this.FS = {
          mkdir: async (folder) => calls.push(['mkdir', folder]),
          writeFile: async (file, bytes) =>
            calls.push(['write', file, new TextDecoder().decode(bytes)])
        };
        this.Shelter = class {
          constructor() {
            return Promise.resolve({
              RList: class {
                constructor(value) {
                  return Promise.resolve({ rList: value });
                }
              },
              evalR: async (code, options) => {
                calls.push(['evalR', code, options.env]);
                return { toString: async () => json };
              },
              purge: async () => {}
            });
          }
        };
      }
      async init() {
        calls.push(['init']);
      }
      async installPackages(packages, options) {
        calls.push(['install', packages, options]);
      }
      async evalRVoid(code) {
        calls.push(['evalRVoid', code]);
      }
      close() {
        calls.push(['close']);
      }
    }
    return {
      calls,
      importWebR: async () => ({ WebR, ChannelType: { PostMessage: 'post-message' } })
    };
  }
  const fetchOf = (texts) => async (url) =>
    url in texts
      ? { ok: true, status: 200, text: async () => texts[url] }
      : { ok: false, status: 404, text: async () => '' };

  it('starts R once, installs the packages, writes the files, sources the R and carries the answer back', async () => {
    const webR = standIn('{"study_id":"A","rows":[1,2]}');
    const stages = [];
    const connection = createConnection({
      packages: ['workr'],
      repos: ['https://example.org/repo/'],
      files: [{ path: '/sb/r/builder.R', url: 'u1' }],
      source: ['/sb/r/builder.R'],
      onStage: (name) => stages.push(name),
      importWebR: webR.importWebR,
      fetch: fetchOf({ u1: 'builder_run <- function() 1' })
    });
    expect(webR.calls).toEqual([]);
    const answer = await connection.run('builder_run', { args: { participants: 20 } });
    expect(answer).toEqual({ status: 'ok', value: { study_id: 'A', rows: [1, 2] } });
    await connection.run('builder_run');
    const names = webR.calls.map(([name]) => name);
    expect(names.filter((name) => name === 'new')).toHaveLength(1);
    expect(webR.calls.find(([name]) => name === 'install')).toEqual([
      'install',
      ['workr', 'jsonlite'],
      { quiet: true, repos: ['https://example.org/repo'] }
    ]);
    expect(webR.calls).toContainEqual(['write', '/sb/r/builder.R', 'builder_run <- function() 1']);
    expect(webR.calls).toContainEqual(['evalRVoid', 'source("/sb/r/builder.R", local = FALSE)']);
    expect(stages).toEqual(['runtime', 'packages', 'files', 'source']);
  });

  it('answers that R did not start when a file cannot be fetched, closes it, and tries again next time', async () => {
    const webR = standIn();
    const connection = createConnection({
      files: [{ path: '/sb/x.R', url: 'missing' }],
      importWebR: webR.importWebR,
      fetch: fetchOf({})
    });
    expect(await connection.run('f')).toEqual({
      status: 'unavailable',
      message: 'missing answered 404'
    });
    await connection.run('f');
    expect(webR.calls.filter(([name]) => name === 'new')).toHaveLength(2);
    expect(webR.calls.filter(([name]) => name === 'close')).toHaveLength(2);
  });
});

describe('the loader on a page', () => {
  let handle = null;
  afterEach(() => {
    if (handle) handle.destroy();
    handle = null;
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
  });

  function mounted(options = {}, answer) {
    document.body.innerHTML = '<div id="b"></div>';
    const r = fakeR(answer);
    const saved = [];
    handle = mount('#b', {
      createBuilder: (given) => createBuilder({ ...given, createConnection: r.connect }),
      save: (name, bytes, type) => saved.push({ name, bytes, type }),
      presets: false,
      shelf: false,
      ...options
    });
    return { r, saved };
  }
  const q = (selector) => document.querySelector(selector);
  const press = (action) => q(`[data-action="${action}"]`).click();
  // A checksum is worked out off the page's thread and takes as long as it takes
  // on a busy machine: the six turns are counted once none is on its way.
  const { subtle } = globalThis.crypto;
  let digest;
  let own;
  let summing = 0;
  beforeAll(() => {
    own = Object.hasOwn(subtle, 'digest');
    digest = subtle.digest;
    subtle.digest = (...given) => {
      summing += 1;
      return digest.apply(subtle, given).finally(() => (summing -= 1));
    };
  });
  afterAll(() => {
    if (own) subtle.digest = digest;
    else delete subtle.digest;
  });
  const settle = async () => {
    for (let turn = 0; turn < 6; turn = summing ? 0 : turn + 1)
      await new Promise((resolve) => setTimeout(resolve, 0));
  };
  const SETTINGS_ONLY = {
    id: 'big',
    name: 'Big settings',
    about: 'Too large to host.',
    settings: { ...readSettingsOf({ participants: 400, sites: 40 }) },
    study: null
  };

  function readSettingsOf(settings) {
    return configOf(settings).settings;
  }

  it('with nothing to list, opens on the form: six basics, the options closed with what each is set to, and what building gives; nothing is asked of R', () => {
    const { r } = mounted();
    expect(handle.state().screen).toBe('describe');
    expect(q('[data-action="back"]')).toBeNull();
    expect([...document.querySelectorAll('.sb h3')].map((h) => h.textContent)).toEqual([
      'Options',
      'What you will get'
    ]);
    // The form holds the six basics and nothing else.
    expect(
      [...document.querySelectorAll('form.sb-trial .sb-field')].map((one) => one.dataset.field)
    ).toEqual(['name', 'phase', 'area', 'participants', 'sites', 'months']);
    expect(
      [...document.querySelectorAll('form.sb-trial .sb-label')].map((one) => one.textContent)
    ).toEqual(['Name', 'Phase', 'Therapeutic area', 'Participants', 'Sites', 'Months']);
    expect(q('[data-field="participants"] .sb-hint').textContent).toBe('20 to 500');
    expect(q('[data-field="phase"] .sb-hint').textContent).toBe(
      'Choosing a phase fills in a typical size.'
    );
    // Every option is a row, closed, whose head says what it is set to now.
    expect(
      [...document.querySelectorAll('.sb-options > .sb-more')].map((row) => [
        row.dataset.more,
        row.querySelector('.sb-more-label').textContent,
        row.querySelector('.sb-more-now').textContent
      ])
    ).toEqual([
      ['protocol', 'Protocol', 'None: a typical schedule for the phase'],
      ['layers', 'Layers', 'Raw, Raw.RBQM, ADaM, Analysis, Reporting'],
      ['domains', 'Raw domains', '12 of 20'],
      [
        'assumptions',
        'Assumptions',
        'Nobody leaves early · drug-type adverse events 1.5 times placebo'
      ],
      ['run', 'Run settings', 'Typical outliers · last snapshot only · seed chosen for you']
    ]);
    // One Build button, with what building gives beside it.
    expect(document.querySelectorAll('[data-action="build"]')).toHaveLength(1);
    expect([...document.querySelectorAll('.sb-facts dt')].map((term) => term.textContent)).toEqual([
      'Participants',
      'Sites',
      'Months',
      'Snapshots',
      'Raw domains',
      'Layers'
    ]);
    expect(
      [...document.querySelectorAll('.sb-facts dd')].map((value) => value.textContent)
    ).toEqual(['150', '20', '9', '1', '12', '5']);
    expect(q('.sb-dock-line').textContent).toBe('150 participants · 20 sites · 9 months');
    expect(q('[name="participants"]').value).toBe('150');
    expect(q('[data-phase="P2"]').getAttribute('aria-pressed')).toBe('true');
    expect([...document.querySelectorAll('.sb-layer')].map((layer) => layer.dataset.layer)).toEqual(
      ['raw', 'raw.rbqm', 'adam', 'analysis', 'reporting', 'sdtm', 'adam.admiral']
    );
    expect(q('[data-layer="raw"]').disabled).toBe(true);
    expect(q('.sb-note').textContent).toContain('First build in this browser');
    expect(r.connect).not.toHaveBeenCalled();
  });

  it('a phase fills in a typical size; a layer another is built from stays in; a domain another needs stays in', () => {
    mounted();
    // The form says what the phase and the area change: Oncology as it opens, Phase 1 once pressed.
    expect(q('.sb-summary').textContent).toContain('Oncology: more gastrointestinal');
    expect(q('.sb-summary').textContent).not.toContain('Phase 1:');
    q('[data-phase="P1"]').click();
    expect(q('[name="participants"]').value).toBe('40');
    expect(q('.sb-summary').textContent).toContain('Phase 1: labs are out of range less often');
    expect(q('.sb-summary').textContent).not.toContain('are labels');
    // Reporting is built from Analysis, which is built from Raw.RBQM and ADaM.
    expect(q('[data-layer="analysis"]').disabled).toBe(true);
    q('[data-layer="reporting"]').click();
    expect(q('[data-layer="reporting"]').getAttribute('aria-pressed')).toBe('false');
    expect(q('[data-layer="analysis"]').disabled).toBe(false);
    expect(handle.settings().layers).toEqual(['raw.rbqm', 'adam', 'analysis']);
    expect(q('[data-domain="SUBJ"]').disabled).toBe(true);
    q('[data-domain="AE"]').click();
    expect(handle.settings().domains).not.toContain('AE');
    expect(q('[data-more="domains"] .sb-more-now').textContent).toBe('11 of 20');
    // A pharmaverse layer is left out until pressed, and admiral's ADaM brings its SDTM.
    expect(q('[data-layer="sdtm"]').getAttribute('aria-pressed')).toBe('false');
    q('[data-layer="adam.admiral"]').click();
    expect(handle.settings().layers).toEqual(['raw.rbqm', 'adam', 'adam.admiral', 'analysis']);
    expect(q('[data-layer="sdtm"]').getAttribute('aria-pressed')).toBe('true');
    expect(q('[data-layer="sdtm"]').disabled).toBe(true);
  });

  it('starts with every option row closed, its body in the page and hidden; pressing a head opens it, and the state says so', () => {
    mounted();
    const rows = [...document.querySelectorAll('.sb-options > .sb-more')];
    expect(rows.map((row) => row.dataset.more)).toEqual([
      'protocol',
      'layers',
      'domains',
      'assumptions',
      'run'
    ]);
    for (const row of rows) {
      const head = row.querySelector('[data-action="more"]');
      const body = row.querySelector('.sb-more-body');
      expect(row.dataset.open).toBe('false');
      expect(head.getAttribute('aria-expanded')).toBe('false');
      expect(head.getAttribute('aria-controls')).toBe(body.id);
      expect(body.hidden).toBe(true);
    }
    // The controls are in the page while closed, so nothing that can be set is lost.
    expect(document.querySelectorAll('.sb-more-body [data-layer]')).toHaveLength(7);
    expect(document.querySelectorAll('.sb-more-body [data-domain]')).toHaveLength(20);
    expect(q('.sb-more-body [name="seed"]')).not.toBeNull();
    expect(q('.sb-more-body [name="assumptions-dropout"]')).not.toBeNull();
    expect(handle.state().opened).toEqual([]);
    q('[data-action="more"][data-more="layers"]').click();
    expect(handle.state().opened).toEqual(['layers']);
    expect(q('[data-more="layers"]').dataset.open).toBe('true');
    expect(q('[data-action="more"][data-more="layers"]').getAttribute('aria-expanded')).toBe(
      'true'
    );
    expect(q('[data-more="layers"] .sb-more-body').hidden).toBe(false);
    expect(q('[data-more="layers"] .sb-more-body h4').textContent).toBe(
      'Pharmaverse: SDTM and ADaM by sdtm.oak and admiral'
    );
    q('[data-action="more"][data-more="run"]').click();
    expect(handle.state().opened).toEqual(['layers', 'run']);
    q('[data-action="more"][data-more="layers"]').click();
    expect(handle.state().opened).toEqual(['run']);
    expect(q('[data-more="layers"] .sb-more-body').hidden).toBe(true);
  });

  it('opens with the rows a page asks for already open', () => {
    mounted({ opened: ['layers'] });
    expect(handle.state().opened).toEqual(['layers']);
    expect(q('[data-more="layers"] .sb-more-body').hidden).toBe(false);
    expect(q('[data-more="domains"] .sb-more-body').hidden).toBe(true);
  });

  it('shows the Schedule and Efficacy rows only with a protocol, and says the protocol was taken without opening anything', async () => {
    mounted();
    expect(q('[data-more="schedule"]')).toBeNull();
    expect(q('[data-more="efficacy"]')).toBeNull();
    expect(q('[data-more="protocol"] .sb-protocol-ask')).not.toBeNull();
    await handle.open(PILOT);
    expect(handle.state().opened).toEqual([]);
    expect(
      [...document.querySelectorAll('.sb-options > .sb-more')].map((row) => row.dataset.more)
    ).toEqual(['protocol', 'schedule', 'efficacy', 'layers', 'domains', 'assumptions', 'run']);
    expect(q('[data-more="protocol"] .sb-more-now').textContent).toBe(
      'CDISC PILOT - LZZT · 3 arms · 16 visits'
    );
    expect(q('[data-more="schedule"] .sb-more-now').textContent).toBe('16 visits · 30 activities');
    expect(q('[data-more="efficacy"] .sb-more-now').textContent).toBe('ADAS-Cog · lower is better');
    expect(q('.sb-said').textContent).toContain('CDISC PILOT - LZZT');
    expect(q('.sb-facts').textContent).toContain('Planned visits');
    // The protocol's own row says what it is and offers it back as a file, or to remove it.
    expect(
      q('[data-more="protocol"] [data-protocol] [data-action="download-protocol"]')
    ).not.toBeNull();
    expect(q('[data-more="schedule"] .sb-schedule .sb-grid')).not.toBeNull();
    expect(q('[data-more="schedule"] [data-action="add-visit"]')).not.toBeNull();
    q('[data-efficacy="off"]').click();
    expect(q('[data-more="efficacy"] .sb-more-now').textContent).toBe('Off');
    q('[data-action="remove-protocol"]').click();
    expect(q('[data-more="schedule"]')).toBeNull();
    expect(q('[data-more="efficacy"]')).toBeNull();
    expect(q('[data-more="protocol"] .sb-more-now').textContent).toBe(
      'None: a typical schedule for the phase'
    );
  });

  it('says under the sites, at one site and not at two, that there are no site comparisons', async () => {
    mounted();
    const note = () => q('[data-field="sites"] [data-note="one-site"]');
    const sites = () => q('[name="sites"]');
    const set = async (value) => {
      sites().value = value;
      sites().dispatchEvent(new Event('input'));
      sites().dispatchEvent(new Event('change'));
      await settle();
    };
    expect(note()).toBeNull();
    expect(q('[data-field="sites"] .sb-hint').textContent).toBe('1 to 100');
    await set('1');
    expect(note().textContent).toBe(
      'With one site there are no site comparisons: the site metrics measure that site against itself.'
    );
    expect(note().children).toHaveLength(0);
    expect(sites().getAttribute('aria-describedby').split(' ')).toContain(note().id);
    expect(handle.settings()).toMatchObject({ sites: '1' });
    await set('2');
    expect(note()).toBeNull();
  });

  it('keeps each row’s head true to what it is set to: layers, domains, outliers, snapshots, seed and assumptions', async () => {
    mounted();
    const now = (key) => q(`[data-more="${key}"] .sb-more-now`).textContent;
    q('[data-layer="reporting"]').click();
    expect(now('layers')).toBe('Raw, Raw.RBQM, ADaM, Analysis');
    q('[data-layer="sdtm"]').click();
    expect(now('layers')).toBe('Raw, Raw.RBQM, ADaM, Analysis · with SDTM');
    q('[data-layer="adam.admiral"]').click();
    expect(now('layers')).toBe('Raw, Raw.RBQM, ADaM, Analysis · with SDTM and ADaM by admiral');
    q('[data-domain="AE"]').click();
    expect(now('domains')).toBe('11 of 20');
    q('[data-domain="AE"]').click();
    expect(now('domains')).toBe('12 of 20');
    q('[data-outliers="many"]').click();
    expect(now('run')).toBe('Many outliers · last snapshot only · seed chosen for you');
    q('[data-snapshots="all"]').click();
    expect(now('run')).toBe('Many outliers · every monthly snapshot · seed chosen for you');
    expect(q('.sb-facts').textContent).toContain('Snapshots9');
    const seed = q('[name="seed"]');
    seed.value = '42';
    seed.dispatchEvent(new Event('input'));
    seed.dispatchEvent(new Event('change'));
    await settle();
    expect(now('run')).toBe('Many outliers · every monthly snapshot · seed 42');
    const dropout = q('[name="assumptions-dropout"]');
    dropout.value = '0.2';
    dropout.dispatchEvent(new Event('input'));
    dropout.dispatchEvent(new Event('change'));
    await settle();
    expect(now('assumptions')).toBe(
      'About 20 in 100 leave early · drug-type adverse events 1.5 times placebo'
    );
    expect(handle.settings()).toMatchObject({ outliers: 'many', snapshots: 'all', seed: '42' });
  });

  it('a refused build opens the row with the field to change, once, and lists the problem by the Build button', async () => {
    const { r } = mounted();
    const seed = q('[name="seed"]');
    seed.value = '-1';
    seed.dispatchEvent(new Event('input'));
    const events = q('[name="assumptions-events"]');
    events.value = '9';
    events.dispatchEvent(new Event('input'));
    expect(await handle.build()).toBeNull();
    expect(handle.state().opened).toEqual(['assumptions', 'run']);
    expect(q('[data-more="run"] .sb-more-body').hidden).toBe(false);
    expect(q('[data-more="assumptions"] .sb-more-body').hidden).toBe(false);
    expect(q('[data-more="layers"] .sb-more-body').hidden).toBe(true);
    expect(q('[data-more="run"] .sb-more-now').textContent).toContain('the seed needs a change');
    expect(q('[data-more="assumptions"] .sb-more-now').textContent).toBe(
      'Needs a change before a build'
    );
    const problems = q('.sb-summary ul.sb-problems[role="alert"]');
    expect([...problems.querySelectorAll('li')].map((item) => item.textContent)).toEqual([
      'The seed must be a whole number, or left empty.',
      'How many times as common drug events are on an active arm must be above 0, to 5.'
    ]);
    // Listed beside the one Build button.
    expect(problems.closest('.sb-dock').querySelector('[data-action="build"]')).not.toBeNull();
    // A row closed after the refusal stays closed until the next refusal.
    q('[data-action="more"][data-more="run"]').click();
    expect(handle.state().opened).toEqual(['assumptions']);
    q('[data-layer="reporting"]').click();
    expect(handle.state().opened).toEqual(['assumptions']);
    expect(await handle.build()).toBeNull();
    expect(handle.state().opened).toEqual(['assumptions', 'run']);
    // A problem with a basic opens nothing: the basics are always in view.
    handle.destroy();
    mounted({ settings: { participants: 5 } });
    expect(await handle.build()).toBeNull();
    expect(handle.state().opened).toEqual([]);
    expect(r.connect).not.toHaveBeenCalled();
  });

  it('a refused build with a protocol opens the efficacy row when the score needs a change', async () => {
    mounted();
    await handle.open(PILOT);
    const sd = q('[name="efficacy-sd"]');
    sd.value = '0';
    sd.dispatchEvent(new Event('input'));
    expect(await handle.build()).toBeNull();
    expect(handle.state().opened).toEqual(['efficacy']);
    expect(q('[data-more="efficacy"] .sb-more-body').hidden).toBe(false);
    expect(q('.sb-problems li').textContent).toBe(
      'The standard deviation of the efficacy score must be above 0.'
    );
  });

  it('says every problem with the settings and asks nothing of R', async () => {
    const { r } = mounted({ settings: { participants: 5, sites: 9 } });
    expect(await handle.build()).toBeNull();
    expect(
      [...document.querySelectorAll('.sb-problems li')].map((item) => item.textContent)
    ).toEqual(['Participants must be a whole number from 20 to 500.']);
    expect(r.connect).not.toHaveBeenCalled();
  });

  it('builds the study, says each step as R takes it, and opens the study: its name, how it was made, its key, its settings, and study.viewer on its overview', async () => {
    const onBuilt = vi.fn();
    const { r } = mounted({ onBuilt });
    const building = handle.build();
    expect(handle.state()).toMatchObject({ phase: 'building', stage: 'runtime' });
    expect([...document.querySelectorAll('.sb-steps li')].map((step) => step.dataset.step)).toEqual(
      ['now', 'next', 'next', 'next']
    );
    expect(q('[data-action="build"]').disabled).toBe(true);
    expect(q('[data-action="build"]').textContent).toBe('Building…');
    expect(document.querySelectorAll('[data-action="build"]')).toHaveLength(1);
    // The bar a narrow page keeps in view says the step, with a spinner, in place of the size.
    expect(q('.sb-dock-line .sb-spin')).not.toBeNull();
    expect(q('.sb-dock-line').textContent).toBe('Start R in this browser');
    r.made[0].options.onStage('packages');
    expect(q('.sb-steps li[data-step="now"]').textContent).toBe('Install R’s packages');
    expect(q('.sb-dock-line').textContent).toBe('Install R’s packages');
    const study = await building;
    expect(onBuilt).toHaveBeenCalledWith(study);
    expect(handle.state().screen).toBe('study');
    expect(q('.sb-title h2').textContent).toBe('BUILT-001');
    expect(q('.sb-title .sb-pill').textContent).toBe('Built in 1.3 s');
    expect(q('[data-key]').dataset.key).toBe(study.manifest.key);
    expect([...document.querySelectorAll('.sb-fact')].map((fact) => fact.textContent)).toEqual([
      'Phase 2',
      'Oncology',
      '150 participants',
      '20 sites',
      '9 months',
      'No seed'
    ]);
    // The viewer: the study's layers in its rail, and the overview first.
    // The views sit under sections; a section's views show when it is open.
    expect([...document.querySelectorAll('.sv-view')].map((tab) => tab.textContent)).toEqual(
      SECTIONS
    );
    // Data opens on its tables; how they were made is the last of its views.
    q('.sv-view[data-section="data"]').click();
    expect(
      [...document.querySelectorAll('.sv-subviews .sv-view')].map((tab) => tab.textContent)
    ).toEqual(['Tables', 'Columns', 'Pipeline']);
    expect(handle.state().viewing.view).toBe('tables');
    q('.sv-view[data-section="overview"]').click();
    expect(q('[data-own="overview"] .sb-tile-label').textContent).toBe('Participants');
    expect(q('.sb-caveats').textContent).toContain('Every row is synthetic');
    // The rail of tables shows in the Tables view: the study's layers, each with its tables.
    q('.sv-view[data-section="data"]').click();
    q('[data-view="tables"]').click();
    expect([...document.querySelectorAll('.sv-group')].map((group) => group.textContent)).toEqual(
      ANSWER.layers.map((layer) => `${layer.label}${layer.tables.length}`)
    );
    // The rail folds by layer: the first is unfolded, and a press unfolds another.
    expect(q('[data-table="adam:ADAE"]')).toBeNull();
    expect(q('[data-group="Raw"]').getAttribute('aria-expanded')).toBe('true');
    q('[data-group="ADaM"]').click();
    q('[data-table="adam:ADAE"]').click();
    expect(q('.sv-title').textContent).toContain('ADAE');
    expect(handle.state().viewing).toMatchObject({ view: 'tables', table: 'adam:ADAE' });
  });

  it('hands a page the row to show or to take settings from, when the page shows studies and the form elsewhere', async () => {
    const study = vi.fn();
    const builder = vi.fn();
    const hosted = { ...SETTINGS_ONLY, id: 'small', study: './small.study.json' };
    const { r } = mounted({ presets: [SETTINGS_ONLY, hosted], links: { study, builder } });
    q('[data-study="preset:small"] [data-action="open"]').click();
    expect(study).toHaveBeenCalledWith('preset:small');
    // Every row opens in the builder; only one with data has Open too.
    expect(q('[data-settings="preset:big"] [data-action="open"]')).toBeNull();
    q('[data-settings="preset:big"] [data-action="configure"]').click();
    expect(builder).toHaveBeenLastCalledWith('preset:big', {});
    q('[data-study="preset:small"] [data-action="configure"]').click();
    expect(builder).toHaveBeenLastCalledWith('preset:small', {});
    expect(
      [...document.querySelectorAll('[data-study="preset:small"] .sb-study-act button')].map(
        (one) => one.textContent
      )
    ).toEqual(['Open', 'Customize', 'Details']);
    // A row with no data: setting it up is the main thing it does.
    expect(
      [...document.querySelectorAll('[data-settings="preset:big"] .sb-study-act button')].map(
        (one) => one.textContent
      )
    ).toEqual(['Set up and build', 'Details']);
    expect(
      q('[data-settings="preset:big"] [data-action="configure"]').classList.contains('sb-primary')
    ).toBe(true);
    expect(q('[data-study="preset:small"] [data-action="open"]').getAttribute('aria-label')).toBe(
      'Open the study Big settings'
    );
    expect(
      q('[data-study="preset:small"] [data-action="configure"]').getAttribute('aria-label')
    ).toBe('Customize Big settings in the study builder');
    press('new');
    expect(builder).toHaveBeenLastCalledWith(null, {});
    // The page stays on the portfolio, and R was never asked.
    await settle();
    expect(handle.state().screen).toBe('library');
    expect(r.connect).not.toHaveBeenCalled();
  });

  it('lists the ready-made protocols as rows of the studies list, and hands the page the one to use', async () => {
    const listed = [
      {
        id: 'pilot',
        file: 'pilot.protocol.json',
        name: 'CDISC PILOT',
        title: 'LZZT',
        phase: 'P2',
        indication: 'Alzheimer’s disease',
        participants: 300,
        arms: ['Placebo', 'Low', 'High'],
        visits: 16,
        activities: 30,
        simulated: 6
      }
    ];
    const fetched = vi.fn(async () => ({ ok: true, json: async () => listed }));
    vi.stubGlobal('fetch', fetched);
    const builder = vi.fn();
    mounted({ presets: [SETTINGS_ONLY], links: { builder } });
    await settle();
    vi.unstubAllGlobals();
    expect(fetched).toHaveBeenCalledWith(expect.stringMatching(/protocols\/index\.json$/));
    expect(handle.state().protocols).toEqual(['pilot']);
    const row = q('[data-protocol="protocol:pilot"]');
    expect(row.querySelector('strong').textContent).toBe('LZZT (CDISC PILOT)');
    expect(row.querySelector('.sb-pill').textContent).toBe('Protocol');
    expect(row.querySelector('.sb-data').textContent).toBe('Protocol only');
    expect(row.textContent).toContain('300 participants planned · 3 arms · 16 visits');
    expect(row.textContent).toContain('Phase 2, Alzheimer’s disease. 30 activities scheduled');
    row.querySelector('[data-action="configure"]').click();
    expect(builder).toHaveBeenLastCalledWith('protocol:pilot', {});
    // No study is kept for it on this page, so it has no Open.
    expect(row.querySelector('[data-action="open"]')).toBeNull();
    expect(row.querySelector('[data-action="configure"]').textContent).toBe('Set up and build');
    expect(q('[data-list="protocols"] h3').textContent).toBe('From real protocols 1');
    // A page with protocols of its own, or none, lists none.
    handle.destroy();
    mounted({ presets: [SETTINGS_ONLY], protocols: false });
    await settle();
    expect(q('[data-protocol]')).toBeNull();
  });

  it('a protocol whose study is kept opens as a study too: Data ready, with what was simulated', async () => {
    const listed = [
      {
        id: 'pilot',
        file: 'pilot.protocol.json',
        name: 'CDISC PILOT',
        title: 'LZZT',
        phase: 'P2',
        participants: 300,
        arms: ['A', 'B'],
        visits: 16,
        activities: 30,
        simulated: 6
      }
    ];
    const built = {
      builds: [
        {
          id: 'pilot',
          study: 'pilot.study.json.gz',
          key: 'sha256:abc',
          megabytes: 2.4,
          settings: { name: 'SIM-PILOT', participants: 120, sites: 12 }
        }
      ]
    };
    const fetched = vi.fn(async (url) => ({
      ok: true,
      json: async () => (String(url).endsWith('built.json') ? built : listed)
    }));
    vi.stubGlobal('fetch', fetched);
    const study = vi.fn();
    mounted({ presets: [SETTINGS_ONLY], links: { study } });
    await settle();
    await settle();
    vi.unstubAllGlobals();
    expect(fetched).toHaveBeenCalledWith(expect.stringMatching(/protocols\/built\.json$/));
    const row = q('[data-protocol="protocol:pilot"]');
    expect(row.dataset.data).toBe('ready');
    expect(row.querySelector('.sb-data').textContent).toBe('Data ready');
    expect(row.textContent).toContain('2.4 MB: SIM-PILOT, 120 participants simulated');
    row.querySelector('[data-action="open"]').click();
    expect(study).toHaveBeenLastCalledWith('protocol:pilot');
    // It still opens in the builder, as its protocol.
    expect(row.querySelector('[data-action="configure"]')).not.toBeNull();
  });

  it('shows the pipeline: what the study was asked to be, a card for every workflow by layer, and a workflow as it is written', async () => {
    const { saved } = mounted();
    const study = await handle.build();
    expect(study.table('adam', 'ADAE').definition.steps[0].name).toBe('workr::RunQuery');
    q('.sv-view[data-section="data"]').click();
    q('.sv-view[data-view="pipeline"]').click();
    expect(q('.sb-config-facts').textContent).toContain('BUILT-001');
    expect([...document.querySelectorAll('.sb-lane')].map((lane) => lane.dataset.layer)).toEqual(
      study.layers.map((layer) => layer.id)
    );
    expect(document.querySelectorAll('.sb-lane[data-layer="raw"] .sb-node')).toHaveLength(2);
    // Pick the ADaM workflow: what it was built from is marked, and its steps are shown.
    q('.sb-node[data-card="adam:ADaM_ADAE"]').click();
    expect(q('.sb-node[data-card="raw:Raw_AE"]').dataset.role).toBe('reads');
    expect(q('.sb-node[data-card="raw:Raw_SUBJ"]').dataset.role).toBe('other');
    expect(q('.sb-workflow h4').textContent).toBe('ADaM_ADAE');
    expect(q('.sb-workflow-steps').textContent).toContain('SELECT subjid AS USUBJID FROM df');
    expect(
      [...document.querySelectorAll('.sb-workflow-reads li')].map((li) => li.textContent)
    ).toEqual(['Raw_AE', 'ADaM_ADSL']);
    // Picked from the raw side, what is built from it is marked.
    q('.sb-node[data-card="raw:Raw_AE"]').click();
    expect(q('.sb-node[data-card="adam:ADaM_ADAE"]').dataset.role).toBe('feeds');
    // The settings can be saved from here, and a table opened in the Tables view.
    press('pipeline-settings');
    expect(saved.at(-1).name).toBe('BUILT-001.settings.json');
    q('[data-action="pipeline-open"]').click();
    expect(q('.sv-view[data-section][aria-selected="true"]').textContent).toBe('Data');
    expect(q('.sv-subviews .sv-view[aria-selected="true"]').textContent).toBe('Tables');
    expect(handle.state().viewing).toMatchObject({ view: 'tables', table: 'raw:AE' });
  });

  it('takes what the simulator is to assume: the share who leave early and how adverse events follow the arm, sent to R only when they say something of their own', async () => {
    const { r } = mounted();
    expect(q('[name="assumptions-dropout"]').value).toBe('0');
    expect(q('[name="assumptions-events"]').value).toBe('1.5');
    const leave = q('[name="assumptions-dropout"]');
    leave.value = '0.25';
    leave.dispatchEvent(new Event('input'));
    leave.dispatchEvent(new Event('change'));
    // The form is drawn again once focus has settled, not in the middle of the change.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(q('.sb-efficacy-form p').textContent).toContain('About 25 in 100 enrolled participants');
    expect(handle.settings().assumptions).toEqual({ dropout: '0.25' });
    const study = await handle.build();
    expect(JSON.parse(r.made[0].runs[0].request.args.assumptions)).toEqual({
      dropout: { rate: 0.25, day: 270 }
    });
    // The study says so in its config, and a saved study's settings carry it.
    q('.sv-view[data-section="data"]').click();
    q('.sv-view[data-view="pipeline"]').click();
    expect(q('.sb-config-facts').textContent).toContain('0.25 of enrolled participants by day 270');
    expect(savedOf(study).settings.assumptions).toEqual({ dropout: 0.25 });
  });

  it('a changed field does not cost the reader the next one: the form is drawn again after focus lands, and focus is kept', async () => {
    mounted();
    const participants = q('[name="participants"]');
    participants.focus();
    participants.value = '30';
    participants.dispatchEvent(new Event('input', { bubbles: true }));
    // Leaving the field: the change is told first, then focus goes to the next field.
    participants.dispatchEvent(new Event('change', { bubbles: true }));
    const sites = q('[name="sites"]');
    sites.focus();
    // The field the reader moved to is still the one on the page, so typing reaches it.
    expect(sites.isConnected).toBe(true);
    sites.value = '7';
    sites.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    // Drawn again: both values held, and focus on the same field of the new form.
    expect(q('[name="sites"]')).not.toBe(sites);
    expect(document.activeElement).toBe(q('[name="sites"]'));
    expect(handle.settings()).toMatchObject({ participants: '30', sites: '7' });
  });

  it('a choice button keeps focus when the form is drawn again: a phase, a layer and a raw domain', () => {
    mounted();
    // Focus a button that is not the current choice and press it, as a keyboard reader does.
    const phase = q('[data-phase="P1"]');
    phase.focus();
    phase.click();
    expect(q('[data-phase="P1"]')).not.toBe(phase);
    expect(document.activeElement).toBe(q('[data-phase="P1"]'));
    expect(document.activeElement.getAttribute('aria-pressed')).toBe('true');
    // A layer box and a raw-domain chip sit in rows that open.
    q('[data-action="more"][data-more="layers"]').click();
    const layer = q('[data-layer="reporting"]');
    layer.focus();
    layer.click();
    expect(q('[data-layer="reporting"]')).not.toBe(layer);
    expect(document.activeElement).toBe(q('[data-layer="reporting"]'));
    q('[data-action="more"][data-more="domains"]').click();
    const chip = q('[data-domain="AE"]');
    chip.focus();
    chip.click();
    expect(q('[data-domain="AE"]')).not.toBe(chip);
    expect(document.activeElement).toBe(q('[data-domain="AE"]'));
    expect(document.activeElement.getAttribute('aria-pressed')).toBe('false');
  });

  it('keeps every monthly snapshot when asked, and shows the study as it stood at any', async () => {
    // An earlier snapshot: one participant, no adverse event yet. And one that could not be built.
    const earlier = {
      snapshot_date: '2012-07-31',
      layers: ANSWER.layers.map((layer) => ({
        ...layer,
        tables: layer.tables.map((table) =>
          table.id === 'SUBJ' && layer.id === 'raw'
            ? { ...table, rows: 1, text: '"studyid","subjid","agerep"\n"BUILT-001","S1",40\n' }
            : table
        )
      }))
    };
    const history = [
      { snapshot_date: '2012-06-30', problem: 'no visits yet', layers: [] },
      earlier
    ];
    const { r, saved } = mounted({}, { status: 'ok', value: { ...ANSWER, snapshots: 3, history } });
    q('[data-snapshots="all"]').click();
    expect(handle.settings().snapshots).toBe('all');
    const study = await handle.build();
    expect(r.made[0].runs[0].request.args.history).toBe(true);
    expect(
      study.history.map((entry) => [entry.date, entry.number, Boolean(entry.problem)])
    ).toEqual([
      ['2012-06-30', 1, true],
      ['2012-07-31', 2, false],
      ['2012-09-30', 3, false]
    ]);
    expect(study.at('2012-07-31').table('raw', 'SUBJ').rows).toBe(1);
    expect(study.at('2012-06-30')).toBeNull();
    expect(study.at('2012-09-30')).toBe(study);
    expect(study.manifest.snapshots.map((one) => one.snapshot_date)).toEqual([
      '2012-06-30',
      '2012-07-31'
    ]);
    // The key covers the earlier snapshots: the same study with none kept has another.
    const alone = await openStudy({ ...savedOf(study), key: null, study: { ...ANSWER } });
    expect(alone.manifest.key).not.toBe(study.manifest.key);
    expect(alone.history).toHaveLength(1);
    // A saved study keeps them.
    const again = await openStudy(JSON.parse(JSON.stringify(savedOf(study))));
    expect(again.manifest.key).toBe(study.manifest.key);
    expect(again.history).toHaveLength(3);

    const pick = q('select[name="snapshot"]');
    expect([...pick.options].map((option) => [option.value, option.disabled])).toEqual([
      ['2012-06-30', true],
      ['2012-07-31', false],
      ['2012-09-30', false]
    ]);
    expect(pick.value).toBe('2012-09-30');
    expect(document.querySelectorAll('.sb-growth tbody tr')).toHaveLength(3);
    // The growth table has a row of its own and scrolls inside itself, so a
    // narrow host page (safety.viz's tab is about 1,336 pixels) is not pushed wider.
    const css = document.getElementById('study-builder-styles').textContent;
    expect(css).toContain('.sb-growth{grid-column:1/-1}');
    expect(css).toContain('.sb-over{min-width:0;overflow-x:auto}');
    expect(q('.sb-tile-value').textContent).toBe('2');
    pick.value = '2012-07-31';
    pick.dispatchEvent(new Event('change'));
    expect(q('.sb-screen').dataset.snapshot).toBe('2012-07-31');
    expect(q('.sb-tile-value').textContent).toBe('1');
    expect(q('.sb-growth tr[aria-current="true"]').dataset.snapshot).toBe('2012-07-31');
    expect(handle.state().viewing.snapshot).toBe('2012-07-31');
    // The download holds the earlier snapshot in a folder of its date.
    press('zip');
    const names = new TextDecoder('latin1').decode(saved[0].bytes);
    expect(names).toContain('snapshots/2012-07-31/raw/Raw_SUBJ.csv');
    expect(names).not.toContain('snapshots/2012-06-30/');
  });

  it('draws one built study alone for a page with its own list: its facts and its views, no head, no way to the form', async () => {
    mounted();
    const study = await handle.build();
    handle.destroy();
    const onView = vi.fn();
    document.body.innerHTML = '<div id="b"></div>';
    handle = mountStudy('#b', { study, viewing: { view: 'tables' }, onView });
    expect(handle.state().screen).toBe('study');
    expect(q('.sb-head')).toBeNull();
    expect(q('[data-action="change"]')).toBeNull();
    expect(q('[data-action="back"]')).toBeNull();
    expect(q('[data-action="files"]')).toBeNull();
    expect(q('.sb-files')).toBeNull();
    expect(q('[data-key]')).toBeNull();
    expect(document.querySelectorAll('.sb-fact')).toHaveLength(6);
    expect([...document.querySelectorAll('.sv-view')].map((tab) => tab.textContent)).toContain(
      'Overview'
    );
    expect(q('.sv-subviews .sv-view[aria-selected="true"]').textContent).toBe('Tables');
    q('.sv-view[data-section="overview"]').click();
    expect(onView).toHaveBeenCalled();
    expect(() => mountStudy('#b', {})).toThrow(/needs a study/);
  });

  it('hands the study to the page, downloads it whole, and goes back to its settings to change them', async () => {
    const onStudy = vi.fn();
    const { saved } = mounted({ onStudy, useLabel: 'Load into the demo' });
    expect(q('[data-action="use"]')).toBeNull();
    await handle.build();
    expect(q('[data-action="use"]').textContent).toBe('Load into the demo');
    press('use');
    expect(onStudy).toHaveBeenCalledWith(handle.study());
    press('zip');
    expect(saved[0]).toMatchObject({ name: 'BUILT-001.zip', type: 'application/zip' });
    press('change');
    expect(handle.state().screen).toBe('describe');
    expect(q('[data-action="to-study"]').textContent).toBe('Back to BUILT-001');
    press('to-study');
    expect(handle.state().screen).toBe('study');
  });

  it('heads the study with one main action, and keeps its files one press away in a panel that opens and closes in place', async () => {
    const onStudy = vi.fn();
    const { saved } = mounted({ onStudy, useLabel: 'Load into the demo' });
    const study = await handle.build();
    // At most three buttons, in order: the settings, the files, and the page's main action.
    expect(
      [...document.querySelectorAll('.sb-study-actions > button')].map((one) => [
        one.dataset.action,
        one.textContent
      ])
    ).toEqual([
      ['change', 'Customize and rebuild'],
      ['files', 'Save or download'],
      ['use', 'Load into the demo']
    ]);
    expect([...document.querySelectorAll('.sb-primary')].map((one) => one.dataset.action)).toEqual([
      'use'
    ]);
    // The facts row holds facts only, and the title no key.
    expect(q('.sb-facts-row button')).toBeNull();
    expect(q('.sb-title [data-key]')).toBeNull();
    // The panel is in the page, closed, and named by the button that opens it.
    const files = q('[data-action="files"]');
    const panel = document.getElementById(files.getAttribute('aria-controls'));
    expect(panel.classList.contains('sb-files')).toBe(true);
    expect(panel.hidden).toBe(true);
    expect(files.getAttribute('aria-expanded')).toBe('false');
    expect(handle.state().opened).not.toContain('files');
    // Opened where it is: the viewer below is the same node, not drawn again.
    const viewer = q('.sv');
    files.click();
    expect(q('.sv')).toBe(viewer);
    expect(q('[data-action="files"]')).toBe(files);
    expect(panel.hidden).toBe(false);
    expect(panel.dataset.open).toBe('true');
    expect(files.getAttribute('aria-expanded')).toBe('true');
    expect(handle.state().opened).toContain('files');
    // Each choice is a button with one line on what it gives; then the key.
    expect(
      [...panel.querySelectorAll('button')].map((one) => [
        one.dataset.action,
        one.textContent,
        document.getElementById(one.getAttribute('aria-describedby')).textContent
      ])
    ).toEqual([
      ['download-study', 'Study file', 'One .json file that opens here again, on any computer.'],
      [
        'zip',
        'Download all (.zip)',
        'Every table as a file, layer by layer, with the settings that made them.'
      ]
    ]);
    expect(panel.querySelector('[data-key]').dataset.key).toBe(study.manifest.key);
    expect(panel.textContent).toContain('The same tables always give the same key.');
    press('download-study');
    expect(saved.at(-1).name).toBe('BUILT-001.study.json');
    // Closed where it is too.
    files.click();
    expect(q('.sv')).toBe(viewer);
    expect(panel.hidden).toBe(true);
    expect(files.getAttribute('aria-expanded')).toBe('false');
    expect(handle.state().opened).not.toContain('files');
    // Left open, it is open when the screen is drawn again; Customize goes to the form.
    files.click();
    press('change');
    expect(handle.state().screen).toBe('describe');
    expect(q('.sb-files')).toBeNull();
    press('to-study');
    expect(handle.state().screen).toBe('study');
    // A full draw makes a new viewer, which is what opening the panel must not do.
    expect(q('.sv')).not.toBe(viewer);
    expect(q('.sb-files').hidden).toBe(false);
    expect(q('[data-action="files"]').getAttribute('aria-expanded')).toBe('true');
    expect(handle.state().opened).toContain('files');
  });

  it('opens on a study with its files panel open when the page asks', async () => {
    mounted();
    const study = await handle.build();
    handle.destroy();
    document.body.innerHTML = '<div id="b"></div>';
    handle = mount('#b', { study, opened: ['files'], presets: false, shelf: false });
    expect(handle.state().screen).toBe('study');
    expect(q('.sb-files').hidden).toBe(false);
    expect(q('[data-action="files"]').getAttribute('aria-expanded')).toBe('true');
    expect(handle.state().opened).toEqual(['files']);
  });

  it('says under each section what it holds, and the overview where to go next, for the parts the study has', async () => {
    mounted();
    await handle.build();
    const about = () => (q('.sv-about') ? q('.sv-about').textContent : null);
    // The overview needs no line; Data and One participant each have one.
    expect(about()).toBeNull();
    const cards = () => [...document.querySelectorAll('.sb-next [data-action="next"]')];
    // No protocol, no site metrics, no results: two places, not four.
    expect(
      cards().map((one) => [
        one.dataset.view,
        one.querySelector('.sb-next-title').textContent,
        one.querySelector('.sb-next-line').textContent
      ])
    ).toEqual([
      ['tables', 'Browse the tables', '4 tables in 3 layers, raw to ADaM.'],
      ['participant', 'Follow one participant', 'Every record of one participant, table by table.']
    ]);
    // A card opens its view in place, with the keyboard on that view's tab.
    cards()[0].focus();
    cards()[0].click();
    expect(handle.state().viewing.view).toBe('tables');
    expect(q('.sv-view[data-section][aria-selected="true"]').textContent).toBe('Data');
    expect(document.activeElement).toBe(q('.sv-subviews [data-view="tables"]'));
    expect(about()).toBe('Every table, layer by layer, and how each was made.');
    q('.sv-view[data-section="overview"]').click();
    cards()[1].click();
    expect(handle.state().viewing.view).toBe('participant');
    expect(q('.sv-view[data-section][aria-selected="true"]').textContent).toBe('One participant');
    expect(document.activeElement).toBe(q('[data-section="operations"]'));
    expect(about()).toBe('One participant at a time.');
  });

  it('sets the overview’s numbers to the right, and a layer’s name opens its first table', async () => {
    mounted();
    await handle.build();
    const [countries, layers] = document.querySelectorAll('.sb-over-lower > .sb-over');
    for (const box of [countries, layers]) {
      // A table that is wider than the screen scrolls inside its own box, which the keyboard reaches.
      expect([box.getAttribute('role'), box.tabIndex]).toEqual(['region', 0]);
      expect(box.getAttribute('aria-label')).toBe(box.querySelector('h4').textContent);
      expect(
        [...box.querySelectorAll('th')].map((cell) => cell.classList.contains('sb-num'))
      ).toEqual([false, true, true]);
      for (const line of box.querySelectorAll('tbody tr')) {
        expect([...line.cells].map((cell) => cell.classList.contains('sb-num'))).toEqual([
          false,
          true,
          true
        ]);
      }
    }
    const css = document.getElementById('study-builder-styles').textContent;
    expect(css).toContain('.sb-table .sb-num{text-align:right}');
    const adam = layers.querySelector('[data-action="layer"][data-layer="adam"]');
    expect(adam.textContent).toBe('ADaM');
    adam.click();
    expect(handle.state().viewing).toMatchObject({ view: 'tables', table: 'adam:ADAE' });
    expect(q('.sv-title').textContent).toContain('ADAE');
  });

  it('a study with a protocol, site metrics and adverse events by arm offers four places to go, each a section of its own', async () => {
    const { gunzipSync } = await import('node:zlib');
    const file = path.join(
      path.dirname(fileURLToPath(import.meta.url)),
      '..',
      'protocols/observational.study.json.gz'
    );
    const study = await openStudy(JSON.parse(gunzipSync(readFileSync(file)).toString()));
    document.body.innerHTML = '<div id="b"></div>';
    handle = mountStudy('#b', { study });
    expect(
      [...document.querySelectorAll('.sb-next [data-action="next"]')].map((one) => [
        one.dataset.view,
        one.querySelector('.sb-next-title').textContent,
        one.querySelector('.sb-next-line').textContent
      ])
    ).toEqual([
      ['tables', 'Browse the tables', '59 tables in 5 layers, raw to reporting.'],
      [
        'rbqm',
        'Check the sites',
        'Risk metrics for 12 sites, with the ones that stand out flagged.'
      ],
      ['adverse', 'See the results', 'Adverse events by arm.'],
      ['protocol', 'Read the protocol', '2 arms, 6 visits on its schedule.']
    ]);
    const about = () => q('.sv-about').textContent;
    q('.sb-next [data-view="rbqm"]').click();
    expect(q('.sv-view[data-section][aria-selected="true"]').textContent).toBe('Operations');
    expect(q('.sv-subviews .sv-view[aria-selected="true"]').textContent).toBe('RBQM');
    expect(about()).toBe('Site metrics and flags, safety, and one participant at a time.');
    q('.sv-view[data-section="reporting"]').click();
    expect(q('.sv-subviews')).toBeNull();
    expect(about()).toBe('Adverse events by arm.');
    q('.sv-view[data-section="design"]').click();
    expect(about()).toBe('The protocol this study was simulated from.');
    // The wide tables of these views scroll in boxes of their own.
    q('.sv-view[data-section="operations"]').click();
    expect(q('[data-own="rbqm"] [role="region"]').getAttribute('aria-label')).toBe(
      'Risk metrics by site'
    );
    // Addresses kept from before still open the view they named.
    for (const [view, tab] of [
      ['design', 'Protocol'],
      ['pipeline', 'Pipeline']
    ]) {
      handle.destroy();
      handle = mountStudy('#b', { study, viewing: { view } });
      expect(q('.sv-subviews .sv-view[aria-selected="true"]').textContent).toBe(tab);
    }
  });

  it('says what R said when the build stops, and keeps the last study', async () => {
    let answer = { status: 'ok', value: ANSWER };
    mounted({}, () => answer);
    await handle.build();
    answer = { status: 'error', message: 'no visits' };
    expect(await handle.build()).toBeNull();
    expect(handle.state()).toMatchObject({ phase: 'failed', screen: 'describe' });
    expect(q('p.sb-problems').textContent).toBe('The study was not built. R said: no visits');
    expect(handle.study().id).toBe('BUILT-001');
  });

  it('opens on the settings and the theme a page gives it', () => {
    mounted({
      settings: { participants: 60, phase: 'P1', domains: ['AE'], layers: ['adam'] },
      theme: 'dark'
    });
    expect(q('[name="participants"]').value).toBe('60');
    expect(handle.settings().domains).toEqual(['AE']);
    expect(handle.settings().layers).toEqual(['adam']);
    expect(q('[data-layer="raw.rbqm"]').getAttribute('aria-pressed')).toBe('false');
    expect(q('[data-domain="LB"]').getAttribute('aria-pressed')).toBe('false');
    expect(q('.sb').dataset.theme).toBe('dark');
  });

  // ---- the library: ready-made and saved studies, and settings ----

  it('with something to list, opens on the library: a ready-made study opens at once with no R, and settings only fill the form or build', async () => {
    const hosted = savedOf(await openStudy(savedOf(studyOf(ANSWER, readSettings({}).args))));
    const presets = readPresets({
      format: PRESETS_FORMAT,
      presets: [
        {
          id: 'ready',
          name: 'Ready study',
          about: 'Hosted.',
          settings: {},
          study: 'ready.json',
          key: hosted.key,
          megabytes: 1.1
        },
        { id: 'big', name: 'Big settings', settings: { participants: 400, sites: 40 } },
        { id: 'bad', name: 'Will not build', settings: { participants: 1 } }
      ]
    });
    expect(presets.map((preset) => preset.id)).toEqual(['ready', 'big']);
    const fetched = vi.fn(async () => ({ ok: true, json: async () => hosted }));
    vi.stubGlobal('fetch', fetched);
    const { r } = mounted({ presets });
    expect(handle.state().screen).toBe('library');
    // One list of rows, no table: a ready-made study, then settings to build one.
    expect(q('[data-screen="library"] table')).toBeNull();
    expect(
      [...document.querySelectorAll('[data-list="ready"] .sb-study')].map((row) => row.dataset.data)
    ).toEqual(['ready', 'settings']);
    expect(q('[data-study="preset:ready"] .sb-data').textContent).toBe('Data ready');
    expect(q('[data-settings="preset:big"] .sb-data').textContent).toBe('Settings only');
    expect(q('[data-study="preset:ready"] .sb-pill').textContent).toBe('Ready-made');
    expect(q('[data-study="preset:ready"]').textContent).toContain(
      '150 participants · 20 sites · 9 months'
    );
    // Every fact the table had is on the row or in its details.
    expect(q('[data-study="preset:ready"]').textContent).toContain('Hosted.');
    expect(q('[data-study="preset:ready"]').textContent).toContain('Opens at once, 1.1 MB.');
    expect(q('[data-settings="preset:big"]').textContent).toContain(
      'The builder makes the data: about a minute the first time.'
    );
    q('[data-settings="preset:big"] [data-action="configure"]').click();
    await settle();
    expect(handle.state().screen).toBe('describe');
    expect(q('[name="participants"]').value).toBe('400');
    press('back');
    q('[data-study="preset:ready"] [data-action="open"]').click();
    await settle();
    expect(fetched).toHaveBeenCalledWith('ready.json');
    expect(handle.state().screen).toBe('study');
    expect(handle.study().opened).toBe(true);
    expect(q('.sb-title .sb-pill').textContent).toBe('Opened, not built');
    expect(handle.state().said).toBe('Opened Ready study, a ready-made study. Nothing was built.');
    expect(r.connect).not.toHaveBeenCalled();
    // A row with data opens in the builder too, with its settings in the form.
    press('back');
    q('[data-study="preset:ready"] [data-action="configure"]').click();
    await settle();
    expect(handle.state().screen).toBe('describe');
    expect(r.made).toHaveLength(0);
  });

  it('saves a built study in this browser, lists it in the library, opens it again with no R, and removes it', async () => {
    const shelf = createShelf({ backend: memoryBackend() });
    const { r } = mounted({ shelf });
    await handle.build();
    // Saving here is the first choice in the files panel, with a line on what it gives.
    press('files');
    const first = q('.sb-files button');
    expect([first.dataset.action, first.textContent]).toEqual([
      'save-study',
      'Save in this browser'
    ]);
    expect(document.getElementById(first.getAttribute('aria-describedby')).textContent).toBe(
      'Added to your study list, in this browser only.'
    );
    press('save-study');
    await settle();
    // Drawn again once saved: the panel is still open.
    expect(q('.sb-files').hidden).toBe(false);
    expect(handle.state().shelved).toEqual(['study:BUILT-001']);
    expect(handle.state().said).toContain('saved in this browser as BUILT-001');
    const key = handle.study().manifest.key;
    handle.destroy();
    // Another visit: the same shelf, a new loader, and R never asked.
    const again = mounted({ shelf });
    await settle();
    expect(handle.state().screen).toBe('library');
    expect(q('[data-study="shelf:study:BUILT-001"] .sb-pill').textContent).toBe('Saved by you');
    q('[data-study="shelf:study:BUILT-001"] [data-action="open"]').click();
    await settle();
    expect(again.r.connect).not.toHaveBeenCalled();
    expect(handle.study().opened).toBe(true);
    expect(handle.study().manifest.key).toBe(key);
    expect(handle.state().said).toBe('Opened BUILT-001, saved in this browser. Nothing was built.');
    press('back');
    q('[data-study="shelf:study:BUILT-001"] [data-action="remove"]').click();
    await settle();
    expect(handle.state().shelved).toEqual([]);
    expect(r.made).toHaveLength(1);
  });

  it('saves the settings in this browser and as a file, and lists them under Settings only', async () => {
    const shelf = createShelf({ backend: memoryBackend() });
    const { saved } = mounted({
      shelf,
      settings: { name: 'SMALL-1', participants: 40, sites: 4, seed: 11 }
    });
    press('save-settings');
    press('download-settings');
    await settle();
    expect(saved[0].name).toBe('SMALL-1.settings.json');
    const file = JSON.parse(saved[0].bytes);
    expect(file.format).toBe(CONFIG_FORMAT);
    expect(file.settings).toMatchObject({ name: 'SMALL-1', participants: 40, sites: 4, seed: 11 });
    handle.show('library');
    expect(q('[data-settings="shelf:config:SMALL-1"]').textContent).toContain(
      '40 participants · 4 sites · 9 months'
    );
    expect(SETTINGS_ONLY.settings.participants).toBe(400);
  });

  it('lists what was saved here first, then the ready-made studies, then the protocols, each under its heading; an empty group is left out', async () => {
    const shelf = createShelf({ backend: memoryBackend() });
    await shelf.save(configOf({ name: 'MINE-1', participants: 40, sites: 4 }));
    const listed = [
      {
        id: 'pilot',
        file: 'pilot.protocol.json',
        name: 'CDISC PILOT',
        phase: 'P2',
        participants: 300,
        arms: ['A', 'B'],
        visits: 16,
        activities: 30,
        simulated: 6
      }
    ];
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => listed }))
    );
    mounted({ shelf, presets: [SETTINGS_ONLY] });
    await settle();
    await settle();
    expect(
      [...document.querySelectorAll('[data-screen="library"] [data-list]')].map(
        (group) => group.dataset.list
      )
    ).toEqual(['saved', 'ready', 'protocols']);
    expect([...document.querySelectorAll('.sb-list h3')].map((h) => h.textContent)).toEqual([
      'Saved in this browser 1',
      'Ready-made studies 1',
      'From real protocols 1'
    ]);
    const mine = q('[data-list="saved"] [data-settings="shelf:config:MINE-1"]');
    expect(mine.querySelector('.sb-pill').textContent).toBe('Saved by you');
    expect(mine.querySelector('.sb-data').textContent).toBe('Settings only');
    expect(mine.querySelector('[data-action="remove"]').getAttribute('aria-label')).toBe(
      'Remove MINE-1 from this browser'
    );
    expect(q('[data-list="ready"] [data-settings="preset:big"]')).not.toBeNull();
    expect(q('[data-list="protocols"] [data-protocol="protocol:pilot"]')).not.toBeNull();
    expect(q('[data-screen="library"] .sb-head h2').textContent).toBe('Studies');
    expect(q('[data-screen="library"] .sb-head .sb-lede').textContent).toBe(
      'Open one that is ready, or build your own.'
    );
    expect(q('[data-action="open-file"]').classList.contains('sb-quiet')).toBe(true);
    expect(q('[data-action="new"]').classList.contains('sb-primary')).toBe(true);
    expect(q('.sb-foot').textContent).toContain('Every row is synthetic.');
    // A group with nothing in it is not drawn.
    handle.destroy();
    mounted({ presets: [SETTINGS_ONLY], protocols: false });
    expect(
      [...document.querySelectorAll('[data-list]')].map((group) => group.dataset.list)
    ).toEqual(['ready']);
  });

  it('a row’s details start closed, open on a press with focus kept on Details, and the state says which are open', () => {
    const hosted = {
      ...SETTINGS_ONLY,
      id: 'small',
      name: 'Phase 9: 400 participants at 40 sites',
      study: './small.study.json',
      megabytes: 1.3
    };
    mounted({ presets: [hosted, SETTINGS_ONLY], protocols: false });
    const details = q('[data-study="preset:small"] [data-action="details"]');
    const panel = q('[data-study="preset:small"] .sb-study-more');
    expect(details.textContent).toBe('Details');
    expect(details.getAttribute('aria-expanded')).toBe('false');
    expect(details.getAttribute('aria-controls')).toBe(panel.id);
    expect(panel.hidden).toBe(true);
    expect(handle.state().opened).toEqual([]);
    details.focus();
    details.click();
    const again = q('[data-study="preset:small"] [data-action="details"]');
    expect(again).not.toBe(details);
    expect(document.activeElement).toBe(again);
    expect(again.getAttribute('aria-expanded')).toBe('true');
    expect(q('[data-study="preset:small"] .sb-study-more').hidden).toBe(false);
    expect(handle.state().opened).toEqual(['row:preset:small']);
    // A name that ends in the size the row says already is shown without it;
    // the details and the buttons' labels keep the whole name.
    expect(q('[data-study="preset:small"] .sb-study-name').textContent).toBe('Phase 9');
    expect(q('[data-study="preset:small"] .sb-study-more').textContent).toContain(
      'Phase 9: 400 participants at 40 sites'
    );
    expect(q('[data-study="preset:small"] .sb-study-more').textContent).toContain(
      'Opens at once, 1.3 MB.'
    );
    expect(q('[data-study="preset:small"] [data-action="open"]').getAttribute('aria-label')).toBe(
      'Open the study Phase 9: 400 participants at 40 sites'
    );
    // The other row stays closed; a second press closes this one.
    expect(q('[data-settings="preset:big"] .sb-study-more').hidden).toBe(true);
    q('[data-study="preset:small"] [data-action="details"]').click();
    expect(handle.state().opened).toEqual([]);
    expect(q('[data-study="preset:small"] .sb-study-more').hidden).toBe(true);
  });

  it('starts with the rows a page names open', () => {
    mounted({
      presets: [SETTINGS_ONLY],
      protocols: false,
      opened: ['row:preset:big', 'files']
    });
    expect(q('[data-settings="preset:big"] .sb-study-more').hidden).toBe(false);
    expect(
      q('[data-settings="preset:big"] [data-action="details"]').getAttribute('aria-expanded')
    ).toBe('true');
    expect(handle.state().opened).toEqual(['files', 'row:preset:big']);
  });

  it('downloads a study file, which opens to the same study; a file that is neither kind is refused in a sentence', async () => {
    const { saved } = mounted();
    await handle.build();
    expect(q('[data-action="save-study"]')).toBeNull();
    press('download-study');
    expect(saved[0].name).toBe('BUILT-001.study.json');
    const key = handle.study().manifest.key;
    handle.destroy();
    const { r } = mounted();
    await handle.open(saved[0].bytes);
    expect(handle.study().manifest.key).toBe(key);
    expect(handle.state().screen).toBe('study');
    expect(r.connect).not.toHaveBeenCalled();
    await expect(handle.open('{"format":"other"}')).rejects.toThrow(/not one study.builder saved/);
  });
});

describe('saving and opening, with no page', () => {
  const built = async () => {
    const study = studyOf(ANSWER, readSettings({ seed: 3 }).args);
    study.manifest = await (await import('../src/engine/manifest.js')).manifestOf(study);
    return study;
  };

  it('a saved study opens to the same tables, metadata and key', async () => {
    const study = await built();
    const document = JSON.parse(JSON.stringify(savedOf(study, { name: 'Mine' })));
    expect(document).toMatchObject({ format: STUDY_FORMAT, name: 'Mine', key: study.manifest.key });
    expect(document.settings.seed).toBe(3);
    const opened = await openStudy(document);
    expect(opened.manifest).toEqual(study.manifest);
    expect(opened.metadata).toEqual(study.metadata);
    expect(opened.files()).toEqual(study.files());
    expect(readDocument(JSON.stringify(document)).kind).toBe('study');
  });

  it('a study file that was changed is refused', async () => {
    const document = JSON.parse(JSON.stringify(savedOf(await built())));
    document.study.layers[0].tables[0].text += '"X","S3",9\n';
    await expect(openStudy(document)).rejects.toThrow(/not as it was saved/);
    await expect(openStudy({ format: 'nope' })).rejects.toThrow(/not a study file/);
  });

  it('settings that would not build are not saved, and say why', () => {
    expect(() => configOf({ participants: 1 })).toThrow(/Participants must be a whole number/);
    expect(configOf({ name: 'A', seed: '5' }).settings.seed).toBe(5);
    expect(() => readDocument('not json')).toThrow(/not JSON/);
  });

  it('a shelf lists what it holds, newest first, and replaces one of the same name', async () => {
    let clock = 0;
    const shelf = createShelf({
      backend: memoryBackend(),
      now: () => new Date(Date.UTC(2026, 0, 1, 0, 0, (clock += 1)))
    });
    await shelf.save(configOf({ name: 'A' }));
    await shelf.save(savedOf(await built()));
    await shelf.save(configOf({ name: 'A', participants: 60 }));
    const listed = await shelf.list();
    expect(listed.map((entry) => entry.id)).toEqual(['config:A', 'study:BUILT-001']);
    expect(listed[0].size).toBe('60 participants, 20 sites, 9 months');
    expect((await shelf.open('config:A')).settings.participants).toBe(60);
    await shelf.remove('config:A');
    expect(await shelf.open('config:A')).toBeNull();
    // With nowhere to keep them, a shelf says so.
    const none = createShelf();
    expect(none.available).toBe(false);
    await expect(none.save(configOf({}))).rejects.toThrow(/nowhere to keep it/);
  });

  it('a page with no presets has none, and a hosted study that is not the one listed is refused', async () => {
    expect(await fetchPresets('x', { fetch: async () => ({ ok: false }) })).toEqual([]);
    expect(
      await fetchPresets('x', {
        fetch: async () => {
          throw new Error('offline');
        }
      })
    ).toEqual([]);
    const document = savedOf(await built());
    const preset = {
      id: 'p',
      name: 'P',
      settings: document.settings,
      study: 'p.json',
      key: 'sha256:other'
    };
    await expect(
      openPreset(preset, { fetch: async () => ({ ok: true, json: async () => document }) })
    ).rejects.toThrow(/not the one its list names/);
  });

  it('a hosted study is unpacked when it is gzipped, and read as it is when it is not', async () => {
    const { gzipSync } = await import('node:zlib');
    const document = savedOf(await built());
    const text = JSON.stringify(document);
    const answer = (bytes) => ({
      ok: true,
      arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)
    });
    const preset = {
      id: 'p',
      name: 'P',
      settings: document.settings,
      study: 'p.json.gz',
      key: document.key
    };
    for (const bytes of [gzipSync(Buffer.from(text)), Buffer.from(text)]) {
      const opened = await openPreset(preset, { fetch: async () => answer(bytes) });
      expect(opened.study.manifest.key).toBe(document.key);
    }
  });
});

describe('the row that opens', () => {
  it('is a button that names a part and says its setting, over a body that is always in the page', () => {
    const { more, id } = domOf(document);
    const toggled = vi.fn();
    const body = document.createElement('p');
    const row = more({
      key: 'schedule',
      label: 'Schedule',
      now: '16 visits',
      onToggle: toggled,
      body
    });
    expect(row.matches('div.sb-more[data-more="schedule"][data-open="false"]')).toBe(true);
    const head = row.querySelector('button.sb-more-head');
    expect(head.type).toBe('button');
    expect(head.dataset.action).toBe('more');
    expect(head.dataset.more).toBe('schedule');
    expect(head.getAttribute('aria-expanded')).toBe('false');
    expect([...head.children].map((part) => part.className)).toEqual([
      'sb-more-label',
      'sb-more-now',
      'sb-more-mark'
    ]);
    expect(head.querySelector('.sb-more-label').textContent).toBe('Schedule');
    expect(head.querySelector('.sb-more-now').textContent).toBe('16 visits');
    expect(head.querySelector('.sb-more-mark').getAttribute('aria-hidden')).toBe('true');
    const inside = row.querySelector('div.sb-more-body');
    expect(head.getAttribute('aria-controls')).toBe(inside.id);
    expect(inside.hidden).toBe(true);
    expect(inside.firstChild).toBe(body);
    head.click();
    expect(toggled).toHaveBeenLastCalledWith(true);
    // Drawn again open: the same id, so the head still points at its body.
    const open = more({ key: 'schedule', label: 'Schedule', open: true, onToggle: toggled });
    expect(open.dataset.open).toBe('true');
    expect(open.querySelector('.sb-more-head').getAttribute('aria-expanded')).toBe('true');
    expect(open.querySelector('.sb-more-body').hidden).toBe(false);
    expect(open.querySelector('.sb-more-body').id).toBe(inside.id);
    open.querySelector('.sb-more-head').click();
    expect(toggled).toHaveBeenLastCalledWith(false);
    // Ids differ between mounts, and a key of any text makes a usable one.
    expect(domOf(document).id('schedule')).not.toBe(id('schedule'));
    expect(id('row:preset:a b"c')).toMatch(/^[\w-]+$/);
  });

  it('has ids that work and differ, whatever a page has put where the count is kept', () => {
    const key = Symbol.for('study-builder-mounts');
    const before = globalThis[key];
    const odds = [NaN, Infinity, 1.5, 2 ** 53, '7', 'a b', null, true, {}, 1n, Symbol('q')];
    try {
      for (const odd of odds) {
        globalThis[key] = odd;
        const ids = [1, 2].map(() => domOf(document).id('hatch'));
        expect(ids, String(odd)).toEqual(['sb1-hatch', 'sb2-hatch']);
      }
    } finally {
      globalThis[key] = before;
    }
  });
});
