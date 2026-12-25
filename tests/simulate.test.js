import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { copyProblems } from '../scripts/files.mjs';
import { REVIEWED } from '../scripts/simdata.mjs';
import { tableCsv } from '../src/engine/csv.js';
import {
  ENGINE_SHA256,
  LOCKS,
  START_LIMIT,
  WORKER_SHA256,
  isDatabase,
  openDatabase
} from '../src/engine/duckdb.js';
import {
  MOST_ROWS,
  MOST_ROWS_KEPT,
  MOST_SCREENED,
  MOST_VISITS,
  runStudyFile
} from '../src/engine/simdata.js';
import { FETCH_LIMIT, addressOf, loadServed } from '../src/engine/served.js';
import { snapshotSql } from '../vendor/sim.data/sim.data-engine.mjs';

// DuckDB and sim.data's run need a browser: `npm run test:duckdb`, by hand,
// runs the real ones. Here the worker, the database and the run are stand-ins,
// and everything around them is the real code. sim.data's reading of the study
// file is its own.

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(path.join(root, file));
const json = (file) => JSON.parse(read(file));
const PAGE = 'https://site.test/study.builder/simulate.html';
const VENDOR = 'https://site.test/study.builder/vendor';
const WORKER = `${VENDOR}/duckdb-wasm/duckdb-browser-eh.worker.js`;
const WASM = `${VENDOR}/duckdb-wasm/duckdb-eh.wasm`;

/** What the stand-ins saw and what they are to do, new for every test. */
const seen = vi.hoisted(() => ({}));

vi.mock('https://site.test/study.builder/vendor/duckdb-wasm/duckdb-browser.bundle.mjs', () => {
  // Columns of a type, each with its rows in batches, as an Apache Arrow table
  // has them. Its own reader of a text drops a byte order mark, so `get` does.
  const column = (typeId, values) => {
    if (typeId !== 5) return { get: (row) => values[row] };
    const texts = values.map((value) => new TextEncoder().encode(value ?? ''));
    const valueOffsets = [0];
    for (const text of texts) valueOffsets.push(valueOffsets.at(-1) + text.length);
    const bytes = Uint8Array.from(texts.flatMap((text) => [...text]));
    return {
      data: [{ values: bytes, valueOffsets }],
      isValid: (row) => values[row] !== null,
      get: (row) => values[row]?.replace(/^\ufeff/, '') ?? null
    };
  };
  const arrow = (...columns) => ({
    schema: { fields: columns.map(([name, typeId]) => ({ name, type: { typeId } })) },
    batches: columns[0][2].map((_, part) => ({
      numRows: columns[0][2][part].length,
      getChildAt: (at) => column(columns[at][1], columns[at][2][part])
    }))
  });
  return {
    VoidLogger: class {},
    getPlatformFeatures: async () => ({ wasmExceptions: seen.modern }),
    AsyncDuckDB: class {
      constructor(_, worker) {
        worker.duckdb = this;
      }
      async instantiate(wasm) {
        seen.wasm = wasm;
        if (seen.hangs === 'start') await new Promise(() => {});
      }
      async open() {}
      async connect() {
        return {
          query: async (sql) => {
            seen.sql.push(sql);
            if (seen.hangs === sql) await new Promise(() => {});
            if (seen.answers[sql]) return arrow(...seen.answers[sql]);
            if (sql.includes('AS day')) return arrow(['day', 8, [[Date.UTC(2024, 11, 31)]]]);
            if (sql.includes('version()')) return arrow(['duckdb', 5, [['v0']]]);
            return arrow(['Count', 3, [[4]]]);
          }
        };
      }
    }
  };
});

vi.mock('https://site.test/study.builder/vendor/sim.data/sim.data-engine.mjs', async () => {
  const real = await vi.importActual('../vendor/sim.data/sim.data-engine.mjs');
  return {
    ...real,
    runStudy: async (db, engine, { config, onProgress }) => {
      await db.exec('a statement of sim.data');
      if (seen.breaks) throw new Error(seen.breaks);
      onProgress?.({ workflow: 'study', depth: 1, events: 1, rows: seen.rows, seconds: 0 });
      return { db, engine, config, notes: ['A note with <b>.'] };
    },
    snapshot: async (_, day) => {
      seen.days.push(day);
      return seen.has;
    }
  };
});

/**
 * Modules that are served when they are asked for, and whose import stands
 * still. Each is for one import: Vitest puts the mock in only once while the
 * first import of it is on its way, and a second one goes to the address.
 */
const STILL = 'https://site.test/still.mjs';
const STILL_TOO = 'https://site.test/still-too.mjs';
vi.mock('https://site.test/still.mjs', () => new Promise(() => {}));
vi.mock('https://site.test/still-too.mjs', () => new Promise(() => {}));

/** DuckDB's engine, read once: it is 34 MB. */
const ENGINE = read('vendor/duckdb-wasm/duckdb-eh.wasm');
const engine = (bytes = ENGINE, type = 'application/wasm') =>
  new Response(bytes, { headers: { 'content-type': type } });
/** What the page's own site answers. */
const served = (address) =>
  address === WASM ? engine() : new Response(read(`vendor/${address.slice(VENDOR.length + 1)}`));
let files;
beforeEach(() => {
  Object.assign(seen, { sql: [], days: [], workers: [], blobs: [], fetched: [], revoked: [] });
  Object.assign(seen, { modern: true, hangs: null, breaks: null, wasm: null, rows: 0 });
  Object.assign(seen, { answers: {}, has: ['raw_ae', 'raw_site'] });
  files = served;
  vi.stubGlobal('location', { href: PAGE });
  vi.stubGlobal('self', { origin: 'https://site.test' });
  vi.stubGlobal('fetch', async (address, options) => {
    seen.fetched.push([address, options]);
    return files(address, options.signal);
  });
  vi.stubGlobal(
    'Worker',
    class {
      constructor(address) {
        Object.assign(this, { address, ended: false, heard: {} });
        seen.workers.push(this);
      }
      addEventListener(name, then) {
        this.heard[name] = then;
      }
      terminate() {
        this.ended = true;
      }
    }
  );
  vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
    seen.blobs.push(blob);
    return 'blob:null/a-copy';
  });
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation((address) => seen.revoked.push(address));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const study = (parts = {}) => ({
  format: 'study.portfolio/study/1',
  id: 'made-up',
  origin: 'simulated',
  seed: 1,
  ...parts
});
const sized = (n_participants, days = ['2024-12-31']) =>
  study({ conduct: { n_participants }, build: { snapshots: days } });
const inFrame = () => vi.stubGlobal('self', { origin: 'null' });

describe('where the files come from', () => {
  it('is the page’s own scheme, host and port, and nothing else', () => {
    expect(addressOf('./', 'vendor/a.js')).toBe(`${VENDOR}/a.js`);
    expect(addressOf('/other/', 'a.js')).toBe('https://site.test/other/a.js');
    for (const base of [
      'http://site.test/',
      'https://site.test:8443/',
      'https://other.test/',
      '//other.test/',
      'data:text/javascript,',
      'blob:https://site.test/',
      'file:///'
    ]) {
      expect(() => addressOf(base, 'a.js'), base).toThrow();
    }
  });

  it('is nowhere for a page that is not on http or https', () => {
    vi.stubGlobal('location', { href: 'file:///page.html' });
    expect(() => addressOf('./', 'a.js')).toThrow('own site');
  });

  it('is no other site for the database or a run, which then fetch nothing', async () => {
    const base = 'https://other.test/';
    await expect(openDatabase({ base })).rejects.toThrow('own site');
    await expect(runStudyFile({ base, studyFile: study() })).rejects.toThrow('own site');
    expect(seen.fetched).toEqual([]);
    expect(seen.workers).toEqual([]);
  });

  it('fetches nothing until one of them is called, follows no redirect and sends no credentials', async () => {
    await import('../src/settings/index.js');
    expect(seen.fetched).toEqual([]);
    await runStudyFile({ studyFile: study() });
    for (const [address, options] of seen.fetched) {
      expect(address.startsWith(`${VENDOR}/`), address).toBe(true);
      expect(options, address).toMatchObject({ redirect: 'error', credentials: 'omit' });
      // The import and the worker GET what was asked for, so a HEAD would not do.
      expect(options.method, address).toBeUndefined();
    }
  });

  it('starts nothing when any one of the files is redirected, those a module imports too', async () => {
    const imported = (file) => {
      const text = String(read(`vendor/sim.data/${file}`));
      const names = [...text.matchAll(/^import .* from "\.\/(.+)";$/gm)].map(([, name]) => name);
      return [file, ...names.flatMap(imported)];
    };
    const modules = [...new Set(imported('sim.data-engine.mjs'))].map((file) => `sim.data/${file}`);
    expect(modules).toHaveLength(3);
    for (const file of [
      ...modules,
      'sim.data/engine.json',
      'sim.data/SOURCE.json',
      'duckdb-wasm/duckdb-browser.bundle.mjs',
      'duckdb-wasm/duckdb-browser-eh.worker.js',
      'duckdb-wasm/duckdb-eh.wasm'
    ]) {
      files = (address) => {
        if (address === `${VENDOR}/${file}`) throw new TypeError('redirected');
        return served(address);
      };
      await expect(runStudyFile({ studyFile: study() }), file).rejects.toThrow(
        `${file} did not load.`
      );
    }
    expect(seen.workers).toEqual([]);
  });

  it('shows and uses no name or password that the page was opened with', () => {
    expect(addressOf('https://me:secret@site.test/study.builder/', 'vendor/a.js')).toBe(
      `${VENDOR}/a.js`
    );
    expect(() => addressOf('https://me:secret@other.test/', 'a.js')).toThrow(
      /^https:\/\/other\.test\/a\.js is not/
    );
  });
});

describe('the worker', () => {
  it('starts from its address on a page with an origin, never from a copy', async () => {
    await openDatabase();
    expect(seen.workers.map(({ address }) => address)).toEqual([WORKER]);
    // Nor when the browser refuses it there: that stays an error.
    vi.stubGlobal('Worker', function refuse() {
      throw new Error('refused');
    });
    await expect(openDatabase()).rejects.toThrow('refused');
    // What is in memory is the engine alone.
    expect(seen.blobs.map(({ type }) => type)).toEqual(['application/wasm', 'application/wasm']);
    expect(seen.revoked).toHaveLength(2);
  });

  it('is given there the engine that was fetched once and checked, and has nothing to fetch', async () => {
    await openDatabase();
    expect(seen.wasm).toBe('blob:null/a-copy');
    expect(seen.blobs).toHaveLength(1);
    expect(Buffer.from(await seen.blobs[0].arrayBuffer()).equals(ENGINE)).toBe(true);
    expect(seen.fetched.filter(([address]) => address === WASM)).toHaveLength(1);
    expect(seen.revoked).toEqual(['blob:null/a-copy']);
  });

  it('is given there an engine that the site calls something else, which a locked frame refuses', async () => {
    for (const type of ['application/octet-stream', 'application/wasm; charset=utf-8']) {
      files = (address) => (address === WASM ? engine(ENGINE, type) : served(address));
      vi.stubGlobal('self', { origin: 'https://site.test' });
      seen.wasm = null;
      await openDatabase();
      expect(seen.wasm, type).toBe('blob:null/a-copy');
      expect(seen.blobs.at(-1).type).toBe('application/wasm');
      const { length } = seen.workers;
      // There the worker fetches it itself, and takes it by its type.
      inFrame();
      await expect(openDatabase()).rejects.toThrow(
        `${WASM} is served as ${type}, not as application/wasm, so DuckDB cannot start.`
      );
      expect(seen.workers).toHaveLength(length);
    }
  });

  it('is not started, on any page, when one byte of the engine is another', async () => {
    const bent = Buffer.from(ENGINE);
    bent[bent.length >> 1] ^= 1;
    files = (address) => (address === WASM ? engine(bent) : served(address));
    for (const origin of ['https://site.test', 'null']) {
      vi.stubGlobal('self', { origin });
      await expect(openDatabase(), origin).rejects.toThrow(
        'DuckDB’s engine is not the file it should be, so it was not started.'
      );
    }
    expect(seen.workers).toEqual([]);
    expect(seen.blobs).toEqual([]);
  });

  it('starts from one checked copy, of the file and nothing added, on a page without one', async () => {
    inFrame();
    await openDatabase();
    expect(seen.workers.map(({ address }) => address)).toEqual(['blob:null/a-copy']);
    expect(seen.wasm).toBe(WASM);
    expect(seen.blobs).toHaveLength(1);
    const copied = Buffer.from(await seen.blobs[0].arrayBuffer());
    expect(copied.equals(read('vendor/duckdb-wasm/duckdb-browser-eh.worker.js'))).toBe(true);
    expect(seen.fetched.filter(([address]) => address === WORKER)).toHaveLength(1);
    expect(seen.revoked).toEqual(['blob:null/a-copy']);
  });

  it('does not start there from another file, a failed fetch or with no way to check', async () => {
    inFrame();
    const worker = (answer) => (address) => (address === WORKER ? answer() : served(address));
    files = worker(() => new Response('self.onmessage = null;'));
    await expect(openDatabase()).rejects.toThrow('not the file it should be');
    files = worker(() => new Response('', { status: 404 }));
    await expect(openDatabase()).rejects.toThrow('worker.js did not load');
    files = served;
    vi.stubGlobal('crypto', {});
    await expect(openDatabase()).rejects.toThrow('cannot work out checksums');
    expect(seen.workers).toEqual([]);
    expect(seen.blobs).toEqual([]);
  });

  it('leaves no copy behind when it is stopped or refused before it starts', async () => {
    inFrame();
    const controller = new AbortController();
    const { subtle } = crypto;
    vi.stubGlobal('crypto', {
      subtle: {
        digest: (...asked) => {
          controller.abort();
          return subtle.digest(...asked);
        }
      }
    });
    await expect(openDatabase({ signal: controller.signal })).rejects.toThrow('Stopped.');
    expect(seen.blobs).toEqual([]);
    vi.stubGlobal('Worker', function refuse() {
      throw new Error('refused');
    });
    await expect(openDatabase()).rejects.toThrow('refused');
    expect(seen.blobs).toHaveLength(1);
    expect(seen.revoked).toHaveLength(1);
  });

  it('is the pinned file, in the code as in the record and the copy script', () => {
    const { files: held } = json('vendor/duckdb-wasm/SOURCE.json');
    const sums = Object.fromEntries(held.map(({ file, sha256 }) => [file, sha256]));
    expect(sums).toMatchObject(REVIEWED);
    expect(WORKER_SHA256).toBe(REVIEWED['duckdb-browser-eh.worker.js']);
    expect(ENGINE_SHA256).toBe(REVIEWED['duckdb-eh.wasm']);
    // `npm run files:check` and the build fail when one of the files is another.
    expect(copyProblems()).toEqual([]);
    expect(copyProblems({ ...REVIEWED, 'duckdb-eh.wasm': WORKER_SHA256 })).toEqual([
      'vendor/duckdb-wasm/duckdb-eh.wasm is not the reviewed file.'
    ]);
  });
});

describe('an open database', () => {
  it('has its four locks on before anyone can ask it anything', async () => {
    const database = await openDatabase();
    expect(seen.sql).toEqual(LOCKS);
    expect(LOCKS).toEqual([
      'SET autoinstall_known_extensions = false',
      'SET autoload_known_extensions = false',
      'SET enable_external_access = false',
      'SET lock_configuration = true'
    ]);
    expect(await database.exec('INSERT')).toBe(4);
    expect(isDatabase(database)).toBe(true);
    expect(isDatabase({ ...database })).toBe(false);
  });

  it('is ended by close: the worker stops, and whoever waits or asks later is told', async () => {
    const database = await openDatabase();
    seen.hangs = 'a long one';
    const waiting = database.query('a long one');
    database.close();
    await expect(waiting).rejects.toThrow('This database is closed.');
    await expect(database.query('SELECT 1')).rejects.toThrow('This database is closed.');
    await expect(database.exec('SELECT 1')).rejects.toThrow('This database is closed.');
    expect(seen.workers[0].ended).toBe(true);
  });

  it('says when its worker fails, and when the browser is too old', async () => {
    const database = await openDatabase();
    seen.workers[0].heard.error({ message: 'out of memory' });
    await expect(database.query('SELECT 1')).rejects.toThrow('DuckDB stopped: out of memory.');
    seen.modern = false;
    await expect(openDatabase()).rejects.toThrow('too old');
  });

  it('says when its engine cannot start, which the worker does not', async () => {
    files = (address) => (address === WASM ? new Response('<!doctype html>') : served(address));
    await expect(openDatabase()).rejects.toThrow('engine is not the file it should be');
    expect(seen.workers).toEqual([]);
    files = served;
    seen.hangs = 'start';
    vi.useFakeTimers();
    try {
      const opening = expect(openDatabase()).rejects.toThrow('did not start within 2 minutes');
      await vi.waitFor(() => expect(seen.wasm).toBe('blob:null/a-copy'));
      await vi.advanceTimersByTimeAsync(START_LIMIT);
      await opening;
    } finally {
      vi.useRealTimers();
    }
    expect(seen.workers[0].ended).toBe(true);
    expect(seen.revoked).toHaveLength(1);
  });

  it('waits two minutes for a file and no longer, and stops at once while it waits', async () => {
    const waits = (address, signal) =>
      new Promise((_, no) => signal.addEventListener('abort', () => no(signal.reason)));
    vi.useFakeTimers();
    try {
      for (const file of [WASM, WORKER, `${VENDOR}/sim.data/engine.json`]) {
        files = (address, signal) => (address === file ? waits(address, signal) : served(address));
        const asked = () => seen.fetched.filter(([address]) => address === file);
        seen.fetched.length = 0;
        const late = expect(runStudyFile({ studyFile: study() })).rejects.toMatchObject({
          message: `${file} did not come within 2 minutes.`,
          isNotLoaded: true
        });
        await vi.waitFor(() => expect(asked()).toHaveLength(1));
        await vi.advanceTimersByTimeAsync(FETCH_LIMIT);
        await late;
        const controller = new AbortController();
        const { signal } = controller;
        const stopped = expect(runStudyFile({ studyFile: study(), signal })).rejects.toThrow(
          'Stopped.'
        );
        await vi.waitFor(() => expect(asked()).toHaveLength(2));
        controller.abort();
        await stopped;
        // The browser is told as well, so nothing more of it comes.
        for (const [, options] of asked()) expect(options.signal.aborted).toBe(true);
      }
    } finally {
      vi.useRealTimers();
    }
    expect([seen.workers, seen.blobs]).toEqual([[], []]);
  });

  it('says of a module that its import failed or stands still, for which asking again is no help', async () => {
    files = () => new Response('');
    const gone = 'https://site.test/gone.mjs';
    const failed = { isNotLoaded: true, isModule: true };
    await expect(loadServed([gone])).rejects.toMatchObject({
      message: `${gone} did not load.`,
      ...failed
    });
    await expect(loadServed([gone, STILL])).rejects.toMatchObject({
      message: `${gone} or a module it imports did not load.`,
      ...failed
    });
    vi.useFakeTimers();
    try {
      const late = expect(loadServed([STILL])).rejects.toMatchObject({
        message: `${STILL} did not come within 2 minutes.`,
        isLate: true,
        ...failed
      });
      await vi.advanceTimersByTimeAsync(FETCH_LIMIT);
      await late;
      // The first request is asked again at a new press.
      files = () => new Response('', { status: 404 });
      const { isNotLoaded, isModule } = await loadServed([gone]).catch((error) => error);
      expect([isNotLoaded, isModule]).toEqual([true, undefined]);
      const controller = new AbortController();
      files = () => new Response('');
      const stopped = expect(loadServed([STILL_TOO], controller.signal)).rejects.toThrow(
        'Stopped.'
      );
      await vi.advanceTimersByTimeAsync(10);
      controller.abort();
      await stopped;
    } finally {
      vi.useRealTimers();
    }
  });

  it('gives every text whole, with a byte order mark at its start too', async () => {
    const database = await openDatabase();
    const texts = [
      ['\ufeffArm A', '', null],
      ['Ménière’s 🧪', '\ufeff', 'a\ufeffb']
    ];
    seen.answers.texts = [['text', 5, texts], ['n', 3, [[1, 2, 3], [4, 5, null]]]]; // prettier-ignore
    const table = await database.query('texts');
    expect(table.rows.map(({ text }) => text)).toEqual(texts.flat());
    expect(table.rows.map(({ n }) => n)).toEqual([1, 2, 3, 4, 5, null]);
    expect(tableCsv(table).split('\n')[1]).toBe('\ufeffArm A,1');
  });

  it('gives a time within the second it is in, before 1970 too', async () => {
    const database = await openDatabase();
    seen.answers.times = [['at', 10, [[-0.001, 999.999]]]];
    const { rows } = await database.query('times');
    expect(rows.map(({ at }) => at)).toEqual(['1969-12-31 23:59:59', '1970-01-01 00:00:00']);
  });

  it('refuses a result with two columns of one name, of which it could keep only one', async () => {
    const database = await openDatabase();
    seen.answers.twice = [['a', 3, [[1]]], ['a', 3, [[2]]]]; // prettier-ignore
    await expect(database.query('twice')).rejects.toThrow('two columns called a');
  });

  it('is stopped in the same words while a file is read', async () => {
    const controller = new AbortController();
    files = () => ({
      ok: true,
      async arrayBuffer() {
        controller.abort();
        throw new DOMException('signal is aborted without reason', 'AbortError');
      }
    });
    await expect(openDatabase({ signal: controller.signal })).rejects.toMatchObject({
      name: 'AbortError',
      message: 'Stopped.'
    });
  });

  it('can be stopped while it opens', async () => {
    seen.hangs = 'start';
    const controller = new AbortController();
    const opening = openDatabase({ signal: controller.signal });
    await vi.waitFor(() => expect(seen.wasm).toBe('blob:null/a-copy'));
    controller.abort();
    await expect(opening).rejects.toMatchObject({ name: 'AbortError' });
    expect(seen.workers[0].ended).toBe(true);
    expect(seen.revoked).toHaveLength(1);
  });
});

describe('a run of a study file', () => {
  it('gives the tables, the notes and what ran', async () => {
    const steps = [];
    const { tables, notes, run } = await runStudyFile({
      studyFile: study({ build: { snapshots: ['2024-12-31', '2024-06-30'] } }),
      onProgress: (step) => steps.push(step)
    });
    expect(run).toMatchObject({
      id: 'made-up',
      seed: 1,
      simData: {
        version: json('vendor/sim.data/engine.json').version,
        commit: json('vendor/sim.data/SOURCE.json').commit
      },
      duckdb: 'v0',
      days: ['2024-06-30', '2024-12-31'],
      treatmentCodes: 'released'
    });
    expect(run.tables.map(({ day, table }) => `${day} ${table}`)).toEqual([
      '2024-06-30 Raw_AE',
      '2024-06-30 Raw_SITE',
      '2024-12-31 Raw_AE',
      '2024-12-31 Raw_SITE'
    ]);
    const csv = 'Count\n4\n';
    const sha256 = createHash('sha256').update(csv).digest('hex');
    expect(await tables.read('Raw_AE')).toEqual({ csv, rows: 1, columns: ['Count'], sha256 });
    expect(run.tables[0]).toEqual({
      table: 'Raw_AE',
      day: '2024-06-30',
      rows: 1,
      columns: ['Count'],
      sha256
    });
    await expect(tables.read('Raw_AE', '2024-01-01')).rejects.toThrow('no table Raw_AE');
    // Text, for the page to show as text.
    expect(notes).toEqual(['A note with <b>.']);
    expect(steps).toHaveLength(1);
  });

  it('takes the last day of the study when the file asks for none, and refuses what is no day', async () => {
    expect((await runStudyFile({ studyFile: study() })).run.days).toEqual(['2024-12-31']);
    const dated = study({ build: { snapshots: [new Date('2024-06-30')] } });
    expect((await runStudyFile({ studyFile: dated })).run.days).toEqual(['2024-06-30']);
    for (const day of ['2024-02-30', "2024-01-01' OR 1", 20240101, null]) {
      const studyFile = study({ build: { snapshots: [day] } });
      await expect(runStudyFile({ studyFile }), String(day)).rejects.toThrow('YYYY-MM-DD');
    }
  });

  it('hides every arm where treatment codes are held, before a table is written', async () => {
    seen.has = ['raw_ae', 'raw_randomization'];
    const sql = snapshotSql(json('vendor/sim.data/engine.json'), 'raw_randomization');
    seen.answers[sql] = [
      ['subjid', 5, [['S1', 'S2', 'S3']]],
      ['arm', 5, [['Arm A', null, 'Placebo, "sugar"']]]
    ];
    const made = async (treatment_codes) => {
      const build = { snapshots: ['2024-12-31'], treatment_codes };
      const { run, tables } = await runStudyFile({ studyFile: study({ build }) });
      const { csv, sha256 } = await tables.read('Raw_Randomization');
      expect(sha256).toBe(createHash('sha256').update(csv).digest('hex'));
      expect((await tables.read('Raw_AE')).csv).toBe('Count\n4\n');
      return [run.treatmentCodes, csv];
    };
    const plain = 'subjid,arm\nS1,Arm A\nS2,\nS3,"Placebo, ""sugar"""\n';
    expect(await made('held')).toEqual(['held', 'subjid,arm\nS1,Blinded\nS2,\nS3,Blinded\n']);
    expect(await made('released')).toEqual(['released', plain]);
    expect(await made(undefined)).toEqual(['released', plain]);
    // No table goes out with codes that could not be hidden.
    seen.answers[sql] = [['subjid', 5, [['S1']]]];
    await expect(made('held')).rejects.toThrow('Raw_Randomization has no column arm to hide');
    // Nor one that says an arm in a place where none was looked for.
    seen.answers[sql] = [
      ['arm', 5, [['Placebo, "sugar"', 'Blinded', '']]],
      ['note', 5, [['no', 'on Placebo, "sugar"', null]]]
    ];
    await expect(made('held')).rejects.toThrow(
      'Treatment codes are held, but Raw_Randomization on 2024-12-31 still says “Placebo, "sugar"”.'
    );
    await expect(made('held')).rejects.toThrow('an arm with a name of its own avoids this.');
    expect((await made('released'))[1]).toContain('on Placebo');
    seen.workers.length = 0;
    for (const other of ['blinded', true, '']) {
      await expect(made(other)).rejects.toThrow('treatment_codes must be held or released');
    }
    expect(seen.workers).toEqual([]);
  });

  it('marks what in an error tells of the study', async () => {
    const said = (studyFile = study()) => runStudyFile({ studyFile }).catch((error) => error);
    expect(await said(study({ conduct: { nothing: 1 } }))).toMatchObject({ ofStudy: true });
    seen.breaks = "SQL failed in workflow 'liver_course', step 'x' (chain a > b):\nno";
    expect(await said()).toMatchObject({ ofStudy: true });
    seen.breaks =
      "SQL failed in workflow 'liver_course', step 'x' (chain a):\nOut of Memory Error: no";
    const { message, where, ofStudy } = await said();
    expect(message).toContain('too large for a browser tab: DuckDB ran out of memory (SQL failed');
    expect([where, ofStudy]).toEqual([
      " (SQL failed in workflow 'liver_course', step 'x')",
      undefined
    ]);
    // The page's own memory, in the words of Chrome, Firefox and Safari.
    for (const words of [
      'Invalid string length',
      'Array buffer allocation failed',
      'allocation size overflow',
      'Out of memory'
    ]) {
      seen.breaks = words;
      expect((await said()).message).toContain('the page ran out of memory. Run it in R');
    }
    expect((await said(sized(5001))).ofStudy).toBeUndefined();
  });

  it('refuses a layer it cannot run, and a file sim.data refuses, before DuckDB starts', async () => {
    const studyFile = study();
    const layered = (layers) => runStudyFile({ studyFile, layers });
    await expect(layered(['1_raw', '3_adam'])).rejects.toThrow('The layer 3_adam does not run');
    await expect(layered([])).rejects.toThrow('only 1_raw');
    const wrong = study({ conduct: { nonsense: 1 } });
    await expect(runStudyFile({ studyFile: wrong })).rejects.toThrow(
      'sim.data has no setting called nonsense'
    );
    expect(seen.workers).toEqual([]);
  });

  it('runs on a database openDatabase gave and on no other', async () => {
    const real = await openDatabase();
    for (const database of [{ ...real }, { query() {}, exec() {}, close() {} }]) {
      await expect(runStudyFile({ studyFile: study(), database })).rejects.toThrow(
        'not opened by openDatabase'
      );
    }
  });

  it('leaves a database handed in open, and refuses it a second study by the name of the first', async () => {
    const database = await openDatabase();
    await runStudyFile({ studyFile: study(), database });
    expect(seen.workers[0].ended).toBe(false);
    const before = seen.sql.length;
    const second = runStudyFile({ studyFile: study({ id: 'another' }), database });
    await expect(second).rejects.toThrow('holds the study made-up');
    expect(seen.sql).toHaveLength(before);
    expect(await database.exec('INSERT')).toBe(4);
  });

  it('closes one it opened itself, and any on which a run failed', async () => {
    await runStudyFile({ studyFile: study() });
    expect(seen.workers[0].ended).toBe(true);
    seen.breaks = 'SQL failed in workflow ‘visit’, step ‘labs’';
    const database = await openDatabase();
    await expect(runStudyFile({ studyFile: study(), database })).rejects.toThrow(seen.breaks);
    expect(seen.workers[1].ended).toBe(true);
  });

  it('stops at once by ending the worker, whoever opened it', async () => {
    const database = await openDatabase();
    seen.hangs = 'a statement of sim.data';
    const controller = new AbortController();
    const { signal } = controller;
    const running = runStudyFile({ studyFile: study(), database, signal });
    await vi.waitFor(() => expect(seen.sql).toContain(seen.hangs));
    controller.abort();
    await expect(running).rejects.toMatchObject({ name: 'AbortError', message: 'Stopped.' });
    expect(seen.workers[0].ended).toBe(true);
    await expect(runStudyFile({ studyFile: study(), signal })).rejects.toThrow('Stopped.');
    expect(seen.workers).toHaveLength(1);
  });

  it('closes a database handed in when it is stopped while sim.data loads, but not another study’s', async () => {
    const empty = await openDatabase();
    const other = await openDatabase();
    await runStudyFile({ studyFile: study(), database: other });
    for (const database of [empty, other]) {
      const controller = new AbortController();
      files = (address) => {
        controller.abort();
        return served(address);
      };
      const { signal } = controller;
      await expect(runStudyFile({ studyFile: study(), database, signal })).rejects.toThrow(
        'Stopped.'
      );
    }
    expect(seen.workers.map(({ ended }) => ended)).toEqual([true, false]);
  });

  it('leaves a database handed in open for another try when the file is refused', async () => {
    const database = await openDatabase();
    const wrong = study({ conduct: { nonsense: 1 } });
    await expect(runStudyFile({ studyFile: wrong, database })).rejects.toThrow('nonsense');
    await runStudyFile({ studyFile: study(), database });
  });

  it('says on a page that can make no checksum that it needs https, before anything is fetched', async () => {
    vi.stubGlobal('crypto', {});
    await expect(runStudyFile({ studyFile: study() })).rejects.toThrow('on https only');
    expect(seen.fetched).toEqual([]);
  });

  it('refuses a study too large for a tab before DuckDB starts', async () => {
    const days = (count) => Array.from({ length: count }, (_, at) => `2024-12-${10 + at}`);
    const most = MOST_SCREENED;
    for (const [n, count, said] of [
      [most + 1, 1, 'it screens 5,001 participants, and the most is 5,000'],
      [100000, 1, 'it screens 100,000 participants'],
      [most, 3, 'planned visits (8) × snapshot days (3) is 120,000, and the most is 96,000'],
      [1000, 13, 'is 104,000']
    ]) {
      await expect(runStudyFile({ studyFile: sized(n, days(count)) })).rejects.toThrow(said);
    }
    // A protocol's planned number and its visits count too, where the file gives none.
    const planned = study({ protocol: { file: 'cdisc-pilot.protocol.json', n_planned: 9000 } });
    const protocol = json('protocols/cdisc-pilot.protocol.json');
    await expect(runStudyFile({ studyFile: planned, protocol })).rejects.toThrow('12,000');
    const wilsons = json('protocols/alexion-wilsons.protocol.json');
    const long = { ...sized(most), protocol: { file: 'alexion-wilsons.protocol.json' } };
    await expect(runStudyFile({ studyFile: long, protocol: wilsons })).rejects.toThrow(
      'participants (5,000) × planned visits (51) × snapshot days (1) is 255,000'
    );
    expect(seen.workers).toEqual([]);
    expect(MOST_VISITS).toBe(96000);
    await runStudyFile({ studyFile: sized(most, days(2)) });
    await runStudyFile({ studyFile: sized(1000, days(12)) });
  });

  it('ends a study that grows too large as it runs, in the same words', async () => {
    const days = ['2024-10-31', '2024-11-30', '2024-12-31'];
    for (const [rows, asked] of [
      [MOST_ROWS + 1, days.slice(2)],
      [Math.ceil(MOST_ROWS_KEPT / 3), days]
    ]) {
      Object.assign(seen, { rows });
      await expect(runStudyFile({ studyFile: sized(100, asked) })).rejects.toThrow(
        'too large for a browser tab: it makes more than 2,000,000 rows, or 5,000,000 over'
      );
    }
    seen.rows = MOST_ROWS;
    await runStudyFile({ studyFile: sized(100, days.slice(1)) });
    // DuckDB's own words go on for a page, about its settings.
    const own = 'Out of Memory Error: could not allocate block\n\nPossible solutions:\n* ...';
    seen.breaks = `Call of 'raw_lb' failed in workflow 'lab_panel', step 'lab_results' (chain study > lab_panel):\n${own}`;
    await expect(runStudyFile({ studyFile: study() })).rejects.toThrow(
      /^This study is too large for a browser tab: DuckDB ran out of memory \(Call of 'raw_lb' failed in workflow 'lab_panel', step 'lab_results'\)\. Run it in R with sim\.data\.$/
    );
    seen.breaks = own;
    await expect(runStudyFile({ studyFile: study() })).rejects.toThrow('ran out of memory. Run');
    expect(seen.workers.every(({ ended }) => ended)).toBe(true);
  });
});

describe('a table as CSV', () => {
  const { columns, types, rows, csv } = json('tests/fixtures/table.csv.json');
  const named = rows.map((row) => Object.fromEntries(row.map((value, at) => [columns[at], value])));

  it('is byte for byte what study.portfolio’s table_csv() writes in R', () => {
    expect(tableCsv({ columns, types, rows: named })).toBe(csv);
    expect(tableCsv({ columns: ['a', 'b'], types: ['DATE', 'DOUBLE'], rows: [] })).toBe('a,b\n');
  });

  it('is refused for a column of a type the rule does not name', () => {
    const table = { columns: ['a'], types: ['List<Int32>'], rows: [{ a: [1] }] };
    expect(() => tableCsv(table)).toThrow('The column a is of type List<Int32>');
  });
});

describe('the copy of DuckDB', () => {
  const record = json('vendor/duckdb-wasm/SOURCE.json');

  it('is every file of its record and no other, by checksum, at sim.data’s own commit', () => {
    for (const { file, sha256, bytes } of record.files) {
      const held = read(`vendor/duckdb-wasm/${file}`);
      expect(held.length, file).toBe(bytes);
      expect(createHash('sha256').update(held).digest('hex'), file).toBe(sha256);
    }
    const names = ['SOURCE.json', ...record.files.map(({ file }) => file)];
    expect(readdirSync(path.join(root, 'vendor/duckdb-wasm')).sort()).toEqual(names.sort());
    const { commit, tree, tag } = json('vendor/sim.data/SOURCE.json');
    expect(record).toMatchObject({ commit, tree, tag });
    expect(json('tests/fixtures/simdata-study.sha256.json').simData.commit).toBe(commit);
  });

  it('is in no bundle: the settings panel’s names the files, and the others nothing', () => {
    // One of sim.data's own workflows: the settings panel has only the macros of its checks.
    expect(json('vendor/sim.data/engine.json').workflows).toHaveProperty('raw_sdrworkload');
    for (const name of readdirSync(path.join(root, 'dist'))) {
      const text = String(read(`dist/${name}`));
      expect(text, name).not.toContain('AsyncDuckDB=');
      expect(text, name).not.toContain('raw_sdrworkload');
      expect(text.includes('duckdb-eh.wasm'), name).toBe(name.startsWith('study.settings'));
    }
  });
});

describe('how the code under Simulate is kept', () => {
  const sources = ['engine/duckdb', 'engine/simdata', 'engine/csv', 'engine/served', 'shared/hash'];

  it('keeps nothing, makes no markup, and reads only src/shared/hash.js and its own files', () => {
    for (const name of sources) {
      const text = String(read(`src/${name}.js`));
      expect(text, name).not.toMatch(
        /innerHTML|outerHTML|insertAdjacent|localStorage|sessionStorage|indexedDB|caches\b|serviceWorker|getDirectory|importScripts/
      );
      for (const [, from] of text.matchAll(/from '([^']+)'/g)) {
        expect(from, name).toMatch(/^(\.\.\/shared\/hash|\.\/(csv|duckdb|served))\.js$/);
      }
    }
    expect(String(read('src/engine/duckdb.js'))).not.toContain('sim.data/');
  });
});
