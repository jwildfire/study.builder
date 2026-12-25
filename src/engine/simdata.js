// Run a study file in the page: sim.data's own engine from vendor/sim.data, on
// a DuckDB database from duckdb.js. sim.data reads the file and refuses it;
// its sentences, like its notes, are plain text and are passed on as they are.

import { sha256 } from '../shared/hash.js';
import { addressOf, fetchServed, loadServed, stopped } from './served.js';
import { tableCsv } from './csv.js';
import { isDatabase, openDatabase } from './duckdb.js';

/** The layers there are to run. */
const LAYERS = ['1_raw'];

/**
 * The largest study a tab is given. Before it starts: participants screened,
 * and those times the planned visits and the days asked for. As it goes: the
 * rows of the study, and those times the days, since every day's tables are
 * kept as text; rates and lengths make rows that no count of people tells.
 */
export const MOST_SCREENED = 5000;
export const MOST_VISITS = 96000;
export const MOST_ROWS = 2000000;
export const MOST_ROWS_KEPT = 5000000;

/** The study each database holds. */
const held = new WeakMap();

/** sim.data's engine, then the two modules it imports. */
const MODULES = ['sim.data-engine.mjs', 'config.mjs', 'protocol.mjs'];

async function loadSimData(base, signal) {
  if (signal?.aborted) throw stopped();
  const at = (file) => addressOf(base, `vendor/sim.data/${file}`);
  const json = (file) => fetchServed(at(file), (response) => response.json(), signal);
  const [sim, engine, { commit }] = await Promise.all([
    loadServed(MODULES.map(at), signal),
    json('engine.json'),
    json('SOURCE.json')
  ]);
  if (signal?.aborted) throw stopped();
  return { sim, engine, version: { version: engine.version, commit } };
}

/** The days a study file asks for, earliest first; none when it asks for none. */
function daysAsked(studyFile) {
  const asked = studyFile.build?.snapshots ?? [];
  // Some readers of YAML make a date of an unquoted day.
  const days = [asked]
    .flat()
    .map((day) => (day instanceof Date ? day.toJSON()?.slice(0, 10) : day));
  for (const day of days) {
    const time = /^\d{4}-\d\d-\d\d$/.test(day) ? Date.parse(day) : NaN;
    if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== day) {
      throw new Error('The study file’s build.snapshots must be days written YYYY-MM-DD.');
    }
  }
  return [...new Set(days)].sort();
}

/**
 * Whether a study's treatment codes are held, as study.portfolio keeps them:
 * the arms are then hidden before a table is written. A file that says nothing
 * of them has them released.
 */
function codesOf(studyFile) {
  const codes = studyFile.build?.treatment_codes ?? 'released';
  if (codes !== 'held' && codes !== 'released') {
    throw new Error('The study file’s build.treatment_codes must be held or released.');
  }
  return codes;
}

/** Where sim.data's tables say the arm: study.portfolio's ARM_COLUMNS, in its portfolio/run.R. */
const ARM_COLUMNS = { Raw_Randomization: ['arm'] };

const notHidden = (why) =>
  Object.assign(new Error(`Treatment codes are held, but ${why}.`), { isNotHidden: true });

/** A table with every arm hidden, in study.portfolio's word for it. Adds those it had to `arms`. */
function blinded(name, table, arms) {
  for (const column of ARM_COLUMNS[name] ?? []) {
    if (!table.columns.includes(column)) {
      throw notHidden(`${name} has no column ${column} to hide`);
    }
    for (const row of table.rows) {
      const arm = row[column];
      if (arm === null) continue;
      if (arm && arm !== 'Blinded') arms.add(arm);
      row[column] = 'Blinded';
    }
  }
  return table;
}

/** Like study.portfolio, refuses a study whose tables still say an arm: a later sim.data may say it in another column. */
function refuseArms(arms, tables) {
  for (const { table, day, csv } of tables) {
    for (const arm of arms) {
      if (csv.includes(arm.replaceAll('"', '""')))
        throw notHidden(
          `${table} on ${day} still says “${arm}”. If that is another word in the tables too, an arm with a name of its own avoids this`
        );
    }
  }
}

const tooLarge = (why, more = {}) =>
  Object.assign(
    new Error(`This study is too large for a browser tab: ${why}. Run it in R with sim.data.`),
    { isTooLarge: true, ...more }
  );
const count = (number) => number.toLocaleString('en-US');

function refuseTooLarge(settings, days) {
  const valueOf = (setting) => settings.find(({ name }) => name === setting).value;
  const screened = valueOf('n_participants');
  if (screened > MOST_SCREENED) {
    throw tooLarge(
      `it screens ${count(screened)} participants, and the most is ${count(MOST_SCREENED)}`
    );
  }
  const planned = valueOf('visit_plan');
  const visits = screened * planned * days;
  if (visits > MOST_VISITS) {
    throw tooLarge(
      `participants (${count(screened)}) × planned visits (${planned}) × snapshot days (${days}) is ` +
        `${count(visits)}, and the most is ${count(MOST_VISITS)}`
    );
  }
}

function refuseTooManyRows(rows, days) {
  if (rows <= MOST_ROWS && rows * days <= MOST_ROWS_KEPT) return;
  throw tooLarge(
    `it makes more than ${count(MOST_ROWS)} rows, or ${count(MOST_ROWS_KEPT)} over its snapshot days`
  );
}

/** What DuckDB says when it has no memory left, and what a browser says of the page. */
const NO_MEMORY =
  /\bout of memory( error)?\b|\binvalid (string|array) length\b|\ballocation (failed|size overflow)\b/i;

/**
 * What ended a run, marked with what it tells of the study: `ofStudy` for
 * words of sim.data's own, `where` for the part of a sentence that names the
 * workflow and the step. DuckDB's own words for too little memory are advice
 * to whoever runs a server. Where it happened is on the first line.
 */
function ofRun(error) {
  if (error.isTooLarge || error.isNotHidden) return error;
  const [found] = NO_MEMORY.exec(error.message) ?? [];
  if (!found) return Object.assign(error, { ofStudy: true });
  const [first] = error.message.split(/ \(chain|:?\n/);
  const where = first.includes(found) ? '' : ` (${first})`;
  const who = /error/i.test(found) ? 'DuckDB' : 'the page';
  return tooLarge(`${who} ran out of memory${where}`, { where, cause: error });
}

/** The last day of the study, as sim.data's Demo page has it. */
const LAST_DAY = 'SELECT CAST(start_dt + to_months(months) AS DATE) - 1 AS day FROM params';

/**
 * Make the tables of a study file, in this browser.
 * @param {Object} options
 * @param {Object} options.studyFile A study.yaml, already read into an object. As for `mountSettings`, a whole number that starts with a zero is for its reader to refuse.
 * @param {?Object} [options.protocol] The protocol its `protocol.file` names, read.
 * @param {string[]} [options.layers] The layers to run; `1_raw` is the only one so far.
 * @param {?Object} [options.database] For study.builder's own code and tests: a database from `openDatabase` in duckdb.js, which no bundle gives a page. Any other is refused with a sentence before anything is fetched or run, so a page that passes one gets that, and leaves this out. The one given holds no study yet. It stays open after a good run and after a file that is refused, and is closed after a run that failed or was stopped. One that holds another study is left as it is. Without it, one is opened and closed here.
 * @param {string} [options.base] Where study.builder's `vendor/` folder is served, on the page's own site. sim.data's files there are run as they are and given the database, so it is study.builder's own folder and no other.
 * @param {(at: Object) => void} [options.onProgress] Told `{ workflow, depth, events, rows, seconds }` as sim.data goes.
 * @param {?AbortSignal} [options.signal] Stops the run by ending the database's worker, whoever opened it.
 * @returns {Promise<{tables: Object, notes: string[], run: Object}>} `tables.read(name, day)` gives a table's `{ csv, rows, columns, sha256 }`, on the last day unless told; `notes` are sim.data's; `run` says what ran, with `treatmentCodes`, and lists the tables. Where the file holds them, every arm in a table is `Blinded`. Throws a sentence for a file it refuses, and names the workflow and the step where a run fails; `ofStudy` and `where` on the error mark what names a setting or a workflow.
 */
export async function runStudyFile({
  studyFile,
  protocol = null,
  layers = LAYERS,
  database = null,
  base = './',
  onProgress = null,
  signal = null
}) {
  const unknown = layers.find((layer) => !LAYERS.includes(layer));
  if (unknown !== undefined || !layers.length) {
    throw new Error(
      `The layer ${unknown ?? '(none)'} does not run here yet, only ${LAYERS.join()}.`
    );
  }
  if (database && !isDatabase(database)) {
    throw new Error('The database was not opened by openDatabase, so nothing is run on it.');
  }
  // Every table gets a checksum: on a page that can make none, say so before anything is fetched.
  await sha256('');
  const { sim, engine, version } = await loadSimData(base, signal).catch((error) => {
    if (signal?.aborted && !held.has(database)) database?.close();
    throw error;
  });
  const document = protocol
    ? { ...studyFile, protocol: { ...studyFile.protocol, file: protocol } }
    : studyFile;
  let config;
  try {
    config = sim.readConfig(document, engine);
  } catch (error) {
    throw ofRun(error);
  }
  const asked = daysAsked(studyFile);
  const treatmentCodes = codesOf(studyFile);
  refuseTooLarge(sim.settingsOf(config, engine), asked.length || 1);

  const db = database ?? (await openDatabase({ base, signal }));
  if (held.has(db)) {
    throw new Error(
      `This database holds the study ${held.get(db)}. Open another for ${config.id}.`
    );
  }
  held.set(db, config.id);
  const stop = () => db.close();
  signal?.addEventListener('abort', stop);
  try {
    if (signal?.aborted) throw stopped();
    const start = performance.now();
    const run = await sim.runStudy(db, engine, {
      config,
      onProgress(at) {
        refuseTooManyRows(at.rows, asked.length || 1);
        onProgress?.(at);
      }
    });
    const days = asked.length ? asked : [(await db.query(LAST_DAY)).rows[0].day];
    const made = new Map();
    const arms = new Set();
    for (const day of days) {
      const has = await sim.snapshot(run, day);
      for (const { name, gsm } of engine.tables.filter((table) => has.includes(table.name))) {
        const read = await db.query(sim.snapshotSql(engine, name));
        const table = treatmentCodes === 'held' ? blinded(gsm, read, arms) : read;
        const csv = tableCsv(table);
        const { columns, rows } = table;
        const kept = { csv, rows: rows.length, columns, sha256: await sha256(csv) };
        made.set(`${day} ${gsm ?? name}`, { table: gsm ?? name, day, ...kept });
      }
    }
    refuseArms(arms, made.values());
    if (signal?.aborted) throw stopped();
    const [{ duckdb }] = (await db.query('SELECT version() AS duckdb')).rows;
    if (!database) db.close();
    return {
      tables: {
        async read(name, day = days.at(-1)) {
          const found = made.get(`${day} ${name}`);
          if (!found) throw new Error(`The study has no table ${name} on ${day}.`);
          const { csv, rows, columns, sha256: sum } = found;
          return { csv, rows, columns, sha256: sum };
        }
      },
      notes: run.notes,
      run: {
        id: config.id,
        seed: config.seed,
        simData: version,
        duckdb,
        days,
        treatmentCodes,
        seconds: (performance.now() - start) / 1000,
        tables: [...made.values()].map(({ csv, ...table }) => table)
      }
    };
  } catch (error) {
    // Half a study is no study, and it cannot be told from a whole one later.
    db.close();
    throw signal?.aborted ? stopped() : ofRun(error);
  } finally {
    signal?.removeEventListener('abort', stop);
  }
}
