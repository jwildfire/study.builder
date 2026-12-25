// What DuckDB says when it runs sim.data's checks on made-up tables, kept for
// tests/settings-checks.test.js: the panel runs the same checks without a
// database (src/settings/sql.js). Run it after a new copy of sim.data.
//
//   npm run simdata:checks        needs R with duckdb and jsonlite

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import prettier from 'prettier';
import { referenceTable } from '../vendor/sim.data/sim.data-engine.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const engine = JSON.parse(readFileSync(path.join(root, 'vendor/sim.data/engine.json'), 'utf8'));
const TRIES = 500;

// The same tables in every run.
let state = 99;
function next() {
  state = (state + 0x6d2b79f5) | 0;
  let one = Math.imul(state ^ (state >>> 15), 1 | state);
  one = (one + Math.imul(one ^ (one >>> 7), 61 | one)) ^ one;
  return ((one ^ (one >>> 14)) >>> 0) / 4294967296;
}
const of = (list) => list[Math.floor(next() * list.length)];

const tableOf = (id) => engine.reference.find((table) => table.id === id);
const tables = engine.reference.filter((table) => table.replace);
const checks = tables.flatMap((table) => table.checks ?? []);
const looked = Object.fromEntries(
  ['ae_terms', 'ecg_measures'].map((id) => [id, referenceTable(engine, id)])
);

const VISITS = ['Screening', 'V1', 'V2', 'V3', ' ', ''];
const [TESTS, SCORES, ARMS] = [
  ['ALT', 'AST', 'Na', ''],
  ['Pain', 'ADAS'],
  ['A', 'B', 'C', '']
];
/** Few enough of each that rows name one another, and some that are wrong. */
const CELLS = {
  visit_name: VISITS,
  form_visit: VISITS,
  ecg_visit: VISITS,
  score_visit: VISITS,
  lab_visit: VISITS,
  pk_visit: VISITS,
  arm_name: ARMS,
  effect_arm: ARMS,
  score_name: SCORES,
  lab_name: TESTS,
  effect_on: ['ae', 'dropout', 'dropout', 'liver', 'score', 'lab', 'ecg', 'odd'],
  effect_of: ['Pain', 'ALT', 'Na', looked.ae_terms[0].term, looked.ecg_measures[0].ecg_name],
  form: ['LB', 'VS', ''],
  lb_side: ['H', 'L', 'x'],
  lb_dec: [0, 1, 2, 7],
  score_dec: [0, 1, 2, 7],
  trait_site: [0, 1, 2, 3, 4, 99],
  BOOLEAN: [true, false, false],
  INTEGER: [-20, -14, -1, 0, 1, 2, 8, 15, 29, 60, 183, 40000],
  DOUBLE: [-1, 0, 0.1, 0.25, 0.5, 1, 1.5, 2, 10, 11, 24, 100, 1000, 1000001, 2e9],
  VARCHAR: ['x', 'y', '']
};
const PARAMS = {
  n_sites: [1, 2, 3],
  study_end: ['months', 'last_visit'],
  months: [1, 12, 240],
  enroll_months: [1, 2, 3, 6, 230, 238, 240],
  start_dt: ['2024-01-31', '2023-11-30', '2024-02-29', '2100-12-31'],
  visit_gap_days: [1, 28, 365],
  ae_rate: [0, 0.5],
  liver_rate: [0, 0.02, 1],
  dropout_rate: [0, 0.15, 0.6],
  death_rate: [0, 0.05, 0.4]
};
const cell = ({ name, type, optional }) =>
  next() < (optional ? 0.35 : 0.08) ? null : of(CELLS[name] ?? CELLS[type]);
const numbered = (at) => (next() < 0.05 ? 1 : at + 1);
function rowsFor({ id, columns, rows }) {
  if (next() < 0.3 && rows.length < 20) return referenceTable(engine, id);
  return Array.from({ length: Math.floor(next() * 5) }, (_, at) =>
    Object.fromEntries(
      columns.map((column) => [column.name, column.number_rows ? numbered(at) : cell(column)])
    )
  );
}

const TYPES = { string: 'VARCHAR', integer: 'INTEGER', number: 'DOUBLE', date: 'DATE' };
const params = Object.keys(PARAMS).map((name) => ({ name, type: TYPES[engine.params[name].type] }));
const literal = (value, { type }) => {
  if (value === null || value === undefined) return 'NULL';
  return `CAST('${String(value).replaceAll("'", "''")}' AS ${type})`;
};
const create = (id, columns) =>
  `CREATE TABLE ${id} (${columns.map(({ name, type }) => `${name} ${type}`).join(', ')})`;
const insert = (id, columns, rows) =>
  rows.map(
    (row) =>
      `INSERT INTO ${id} VALUES (${columns.map((column) => literal(row[column.name], column)).join(', ')})`
  );

const cases = Array.from({ length: TRIES }, () => ({
  params: Object.fromEntries(Object.entries(PARAMS).map(([name, list]) => [name, of(list)])),
  tables: Object.fromEntries(tables.map((table) => [table.id, rowsFor(table)]))
}));
const work = {
  first: [
    ...engine.macro_statements.filter((statement) => statement.includes('MACRO plan_offset(')),
    ...tables.map(({ id, columns }) => create(id, columns)),
    create('params', params),
    ...Object.entries(looked).flatMap(([id, rows]) => [
      create(id, tableOf(id).columns),
      ...insert(id, tableOf(id).columns, rows)
    ])
  ],
  empty: [...tables.map(({ id }) => id), 'params'].map((id) => `DELETE FROM ${id}`),
  checks,
  cases: cases.map((one) => [
    ...insert('params', params, [one.params]),
    ...tables.flatMap(({ id, columns }) => insert(id, columns, one.tables[id]))
  ])
};
const R = `
args <- commandArgs(TRUE)
work <- jsonlite::fromJSON(args[1], simplifyVector = FALSE)
con <- DBI::dbConnect(duckdb::duckdb())
run <- function(all) for (sql in all) DBI::dbExecute(con, sql)
run(work$first)
said <- lapply(work$cases, function(rows) {
  run(work$empty)
  run(rows)
  lapply(work$checks, function(sql) as.list(as.character(DBI::dbGetQuery(con, sql)$problem)))
})
DBI::dbDisconnect(con, shutdown = TRUE)
writeLines(jsonlite::toJSON(said, auto_unbox = TRUE, na = "null"), args[2])
`;
const folder = mkdtempSync(path.join(tmpdir(), 'simdata-checks-'));
const [asked, answered, script] = ['work.json', 'said.json', 'run.R'].map((name) =>
  path.join(folder, name)
);
writeFileSync(asked, JSON.stringify(work));
writeFileSync(script, R);
execFileSync('Rscript', [script, asked, answered], { stdio: ['ignore', 'ignore', 'pipe'] });
const said = JSON.parse(readFileSync(answered, 'utf8')).map((found) =>
  Object.fromEntries(Object.entries(found).filter(([, sentences]) => sentences.length))
);

// The few that together hear every check, the shorter first.
const missing = new Set(checks.keys());
const kept = [];
const weigh = (at) =>
  Object.keys(said[at]).filter((check) => missing.has(Number(check))).length /
  JSON.stringify(cases[at]).length;
while (missing.size) {
  const best = [...cases.keys()].reduce((a, b) => (weigh(b) > weigh(a) ? b : a));
  if (!weigh(best)) throw new Error(`Never heard: ${[...missing].map((at) => checks[at])}`);
  kept.push(best);
  for (const check of Object.keys(said[best])) missing.delete(Number(check));
}
const filled = (row) => Object.fromEntries(Object.entries(row).filter(([, one]) => one !== null));
const fixture = {
  about:
    'What DuckDB says of these made-up tables, by the place of each check (npm run simdata:checks).',
  commit: JSON.parse(readFileSync(path.join(root, 'vendor/sim.data/SOURCE.json'), 'utf8')).commit,
  checks: checks.length,
  cases: kept.map((at) => ({
    params: cases[at].params,
    tables: Object.fromEntries(
      Object.entries(cases[at].tables).map(([id, rows]) => [id, rows.map(filled)])
    ),
    said: said[at]
  }))
};
const to = path.join(root, 'tests/fixtures/sim-data-checks.json');
const options = await prettier.resolveConfig(to);
writeFileSync(to, await prettier.format(JSON.stringify(fixture), { ...options, filepath: to }));
console.log(`✓ ${kept.length} of ${TRIES} studies hear all ${checks.length} checks`);
