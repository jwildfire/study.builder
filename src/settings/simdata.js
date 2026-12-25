// sim.data's own reading of a study.yaml: the one place that reads its copy in
// vendor/sim.data. Names, labels, defaults and limits of settings are its.
//
// `settingsOf` gives a table as its number of rows. The rows themselves come
// from the other functions sim.data exports, on the same document as read.

import {
  rangeProblem,
  readConfig,
  referenceTable,
  setReference,
  settingsOf
} from '../../vendor/sim.data/sim.data-engine.mjs';
import { oneLine } from '../../vendor/sim.data/protocol.mjs';
import engine from '../../vendor/sim.data/engine.json';
import { dayOf, macrosOf, queryOf } from './sql.js';

export { oneLine, rangeProblem };

/**
 * The limits and choices of a table's columns. sim.data has them in the SQL of
 * the table's checks alone, which no reader runs, so they are read out of it.
 */
function limitsOf({ checks = [] }) {
  const sql = checks.join('\n');
  const found = {};
  const add = (name, more) => (found[name] = { ...found[name], ...more });
  for (const [, name, min, max] of sql.matchAll(/\.(\w+) (?:NOT )?BETWEEN (-?\d+) AND (-?\d+)/g)) {
    add(name, { min: Number(min), max: Number(max) });
  }
  for (const [, name, max] of sql.matchAll(/\.(\w+)(?: AS v)?, (\d+)(?: AS most)? FROM/g)) {
    add(name, { min: 0, max: Number(max) });
  }
  // An effect may have a limit of its own.
  for (const [, name, min, on, most, max] of sql.matchAll(
    /\.(\w+) BETWEEN (-?\d+) AND CASE \w+\.effect_on WHEN '(\w+)' THEN (\d+) ELSE (\d+)/g
  )) {
    add(name, { min: Number(min), max: Number(max), maxOn: new Map([[on, Number(most)]]) });
  }
  for (const [, name, listed] of sql.matchAll(/\.(\w+) IN \(('[^)]*')\)/g)) {
    const choices = [...listed.matchAll(/'([^']*)'/g)].map((match) => match[1]);
    if (choices.length > (found[name]?.choices?.length ?? 0)) add(name, { choices });
  }
  return found;
}

const tableOf = (id) => engine.reference.find((table) => table.id === id);
const effectChecks = tableOf('arm_effects').checks.join('\n');
const measures = /ecg_n IN \(([\d, ]+)\)/.exec(effectChecks)[1].split(', ').map(Number);
/** What an effect may be on that no table of a study names. */
export const TERMS = referenceTable(engine, 'ae_terms')
  .filter((row) => row.study_n !== null)
  .map((row) => row.term);
export const ECG_MEASURES = referenceTable(engine, 'ecg_measures')
  .filter((row) => measures.includes(row.ecg_n))
  .map((row) => row.ecg_name);
/** The forms of sim.data's own visits: it has no other list of them. */
export const FORMS = [...new Set(referenceTable(engine, 'visit_forms').map((row) => row.form))];

/**
 * Every setting and table of a study file, as sim.data's `settingsOf` lists
 * them, with what the panel shows beside: a setting's description, type and
 * choices, and a table's columns and rows, now and without the file's own.
 * `unsaid` marks what sim.data sets because there is a protocol, though the
 * protocol does not say it, such as that a study runs to its last visit.
 * @param {Object} document A study file, read; its protocol, if any, in `protocol.file`.
 * @returns {Object[]} The rows, in sim.data's order. Throws sim.data's sentence for a file it refuses.
 */
export function settingsIn(document) {
  const config = readConfig(document, engine);
  const { params = {}, reference: planned = {} } = config.protocol ?? {};
  const now = setReference(engine, { ...planned, ...config.reference });
  const before = setReference(engine, planned);
  return settingsOf(config, engine).map((given) => {
    const isGiven = Object.hasOwn(given.kind === 'table' ? planned : params, given.name);
    const row = { ...given, unsaid: isGiven && given.planned === undefined };
    // The panel's lock is for what the protocol says.
    if (row.unsaid && row.from === 'protocol') row.from = 'default';
    if (row.kind === 'setting') {
      const { type, description, values, min, max, default: usual } = engine.params[row.name];
      return { ...row, type, description, choices: values, min, max, usual };
    }
    const table = tableOf(row.name);
    const limits = limitsOf(table);
    return {
      ...row,
      columns: table.columns.map((column) => ({ ...column, ...limits[column.name] })),
      rows: referenceTable(now, row.name),
      startRows: referenceTable(before, row.name)
    };
  });
}

/** sim.data's checks of the tables of a study, read once, and the settings each looks at. */
let checks = null;
function checksRead() {
  const macros = macrosOf(engine.macro_statements);
  return engine.reference.flatMap(({ id, replace, checks: queries = [] }) =>
    (replace ? queries : []).map((sql) => ({
      table: id,
      settings: [...new Set([...sql.matchAll(/\bq\.(\w+)/g)].map((match) => match[1]))],
      run: queryOf(sql, macros)
    }))
  );
}

/**
 * What sim.data says of a study's tables before it simulates it: its own
 * checks, that its reader of a study file leaves to a run.
 * @param {Object[]} settings The rows of `settingsIn`, all or those that may be seen.
 * @returns {{table: string, settings: string[], said: string[], limits: Function}[]} One for each check, in sim.data's order: the sentences of what is wrong, and `limits(row, name)`, whether it is that one cell's number, whatever stands beside it.
 */
export function checked(settings) {
  checks ??= checksRead();
  const tables = {
    ae_terms: referenceTable(engine, 'ae_terms'),
    ecg_measures: referenceTable(engine, 'ecg_measures'),
    params: [{}]
  };
  for (const { kind, name, type, value, rows } of settings) {
    if (kind === 'table') tables[name] = rows;
    else tables.params[0][name] = type === 'date' ? dayOf(value) : value;
  }
  const isWrong = ({ table, run }, row) => run({ ...tables, [table]: [row] }).length > 0;
  return checks
    .filter(({ table }) => tables[table])
    .map((check) => ({
      ...check,
      said: check.run(tables).map(({ problem }) => problem),
      // Wrong by itself, and right with another number there.
      limits: (row, name) =>
        typeof row[name] === 'number' &&
        isWrong(check, { [name]: row[name] }) &&
        !isWrong(check, { [name]: 1 })
    }));
}
