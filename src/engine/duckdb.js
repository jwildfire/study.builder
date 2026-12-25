// DuckDB in the page: a database in this browser's memory, in a worker, from
// the copy in vendor/duckdb-wasm. It knows nothing of what is kept in it.
//
// SQL comes from two places only, for `query` and `exec` alike: the files of
// sim.data in vendor/ and study.builder's own code. Never from the text of a
// study file or from what a reader typed.

import { sha256 } from '../shared/hash.js';
import { addressOf, askServed, fetchServed, loadServed, stopped } from './served.js';

/** The checksums of DuckDB's worker and of its engine, to which scripts/simdata.mjs and scripts/files.mjs hold the files in vendor/duckdb-wasm. */
export const WORKER_SHA256 = 'f8ab72b6b90b3ad83077d47426d4a99d5d9a4c7e07cba1a2be37d655adc7c1ab';
export const ENGINE_SHA256 = '4c221bfa59c11f24dbd750e70c90b9252eca6eec5633936e6a2ec766e55fd879';

/** Run before any other SQL, in this order, as sim.data's Demo page does: no extensions, nothing outside the page's memory, and no way back. */
export const LOCKS = [
  'SET autoinstall_known_extensions = false',
  'SET autoload_known_extensions = false',
  'SET enable_external_access = false',
  'SET lock_configuration = true'
];

/** Whole numbers wider than 32 bits and decimals come as doubles, as DuckDB gives them to R. */
const CONFIG = { path: ':memory:', query: { castBigIntToDouble: true, castDecimalToDouble: true } };

/** Apache Arrow's type numbers: the DuckDB type, and how a value is given. */
// Rounded down, since part of a millisecond before 1970 is a minus.
const iso = (time) => new Date(Math.floor(Number(time))).toISOString();
const same = (value) => value;
const ARROW = {
  2: ['INTEGER', same],
  3: ['DOUBLE', same],
  5: ['VARCHAR', same],
  6: ['BOOLEAN', same],
  8: ['DATE', (value) => iso(value).slice(0, 10)],
  10: ['TIMESTAMP', (value) => iso(value).slice(0, 19).replace('T', ' ')]
};

/** A text whole: Arrow's own reader drops a byte order mark at its start. */
const utf8 = new TextDecoder('utf-8', { ignoreBOM: true });
function textAt(vector) {
  const [{ values, valueOffsets }] = vector.data;
  return (row) =>
    vector.isValid(row)
      ? utf8.decode(values.subarray(valueOffsets[row], valueOffsets[row + 1]))
      : null;
}

function readArrow({ schema: { fields }, batches }) {
  const kinds = fields.map(({ type }) => ARROW[type.typeId] ?? [String(type), same]);
  const columns = fields.map(({ name }) => name);
  const twice = columns.find((name, at) => columns.indexOf(name) !== at);
  if (twice !== undefined) {
    throw new Error(`The result has two columns called ${twice}, so it is not read.`);
  }
  // Plain loops: a table can have a million rows, and the page waits.
  const rows = [];
  for (const batch of batches) {
    const readers = kinds.map(([type, given], at) => {
      const vector = batch.getChildAt(at);
      if (type === 'VARCHAR') return textAt(vector);
      return (row) => {
        const value = vector.get(row) ?? null;
        return value === null ? null : given(value);
      };
    });
    for (let row = 0; row < batch.numRows; row += 1) {
      const values = {};
      for (let at = 0; at < columns.length; at += 1) values[columns[at]] = readers[at](row);
      rows.push(values);
    }
  }
  return { columns, types: kinds.map(([type]) => type), rows };
}

/** How long DuckDB may take to start once its files are there, as on sim.data's Demo page. In a page without an origin that is with its engine fetched again. Its worker does not say when it cannot. */
export const START_LIMIT = 120000;

const opened = new WeakSet();

/** Whether this is a database `openDatabase` gave, and so one with its locks on. */
export const isDatabase = (database) => opened.has(database);

/** The bytes of a vendored file: exactly the pinned one or nothing. */
async function checked(name, bytes, sum) {
  if ((await sha256(bytes)) !== sum) {
    throw new Error(`DuckDB’s ${name} is not the file it should be, so it was not started.`);
  }
  return bytes;
}

/** The bytes of DuckDB's engine, checked. The worker of a locked frame, which fetches it itself, starts it only when it is served as WebAssembly, and does not say so. */
async function checkedEngine(address, isLocked, signal) {
  let type;
  const read = (response) => {
    type = response.headers.get('content-type');
    return isLocked && type !== 'application/wasm' ? null : response.arrayBuffer();
  };
  const bytes = await fetchServed(address, read, signal);
  if (!bytes) {
    throw new Error(
      `${address} is served as ${type}, not as application/wasm, so DuckDB cannot start.`
    );
  }
  return checked('engine', bytes, ENGINE_SHA256);
}

/**
 * The one of the two files that is given from memory, as it was checked here.
 * A page with an origin starts the worker from its address and gives it the
 * engine, so the worker fetches nothing. A browser lets a page without one
 * start no worker from an address. It starts a copy, which is under the page's
 * policy, and that lets it read no address in memory: it fetches the engine
 * again, and that second copy is not checked. What is not given goes when this
 * returns.
 */
async function inMemory({ isLocked, wasm, script, signal }) {
  const engine = await checkedEngine(wasm, isLocked, signal);
  const worker = await askServed(script, signal);
  if (!isLocked) return new Blob([engine], { type: 'application/wasm' });
  const bytes = await checked('worker', worker, WORKER_SHA256);
  return new Blob([bytes], { type: 'text/javascript' });
}

/**
 * Start DuckDB in a worker. Nothing is fetched before this is called. It runs
 * any SQL it is given, so it is for the code here and is in no bundle's names.
 * @param {Object} [options]
 * @param {string} [options.base] Where study.builder's `vendor/` folder is served, on the page's own site.
 * @param {?AbortSignal} [options.signal] Stops the opening. An open database is ended with `close`.
 * @returns {Promise<{query: Function, exec: Function, close: Function}>} The database. `query(sql)` gives `{ columns, types, rows }`, as `tableCsv` takes them; `exec(sql)` the number of rows changed; `close()` ends the worker and all it held, and every later call says so.
 */
export async function openDatabase({ base = './', signal = null } = {}) {
  const [bundle, script, wasm] = [
    'duckdb-browser.bundle.mjs',
    'duckdb-browser-eh.worker.js',
    'duckdb-eh.wasm'
  ].map((file) => addressOf(base, `vendor/duckdb-wasm/${file}`));
  if (signal?.aborted) throw stopped();
  const duckdb = await loadServed([bundle], signal);
  if (!(await duckdb.getPlatformFeatures()).wasmExceptions) {
    throw new Error('This browser is too old to run DuckDB.');
  }
  const isLocked = globalThis.self.origin === 'null';
  const file = await inMemory({ isLocked, wasm, script, signal });
  if (signal?.aborted) throw stopped();

  const copy = URL.createObjectURL(file);
  let worker = null;
  // A worker that has ended answers nothing, so whoever waits is told here.
  const waiting = new Set();
  let ended = null;
  const end = (error) => {
    if (ended) return;
    ended = error;
    worker?.terminate();
    for (const refuse of waiting) refuse(error);
  };
  const ask = async (start) => {
    if (ended) throw ended;
    let refuse;
    const over = new Promise((_, reject) => {
      refuse = reject;
      waiting.add(refuse);
    });
    try {
      return await Promise.race([start(), over]);
    } finally {
      waiting.delete(refuse);
    }
  };
  const stop = () => end(stopped());
  signal?.addEventListener('abort', stop);
  const why = isLocked
    ? 'The connection may be too slow or gone, or the site did not give DuckDB’s engine to its worker.'
    : 'This computer may be too busy, or the site lets a worker read no blob: address.';
  const late = setTimeout(
    () => end(new Error(`DuckDB did not start within ${START_LIMIT / 60000} minutes. ${why}`)),
    START_LIMIT
  );
  try {
    worker = new Worker(isLocked ? copy : script);
    worker.addEventListener('error', (event) => {
      end(new Error(`DuckDB stopped: ${event.message || 'its worker did not start'}.`));
    });
    const engine = new duckdb.AsyncDuckDB(new duckdb.VoidLogger(), worker);
    await ask(() => engine.instantiate(isLocked ? wasm : copy));
    await ask(() => engine.open(CONFIG));
    const connection = await ask(() => engine.connect());
    for (const sql of LOCKS) await ask(() => connection.query(sql));
    const query = async (sql) => readArrow(await ask(() => connection.query(sql)));
    const database = Object.freeze({
      query,
      async exec(sql) {
        const { columns, rows } = await query(sql);
        return columns.join() === 'Count' && rows.length === 1 ? Number(rows[0].Count) : 0;
      },
      close: () => end(new Error('This database is closed.'))
    });
    opened.add(database);
    return database;
  } catch (error) {
    end(error);
    throw error;
  } finally {
    clearTimeout(late);
    signal?.removeEventListener('abort', stop);
    URL.revokeObjectURL(copy);
  }
}
