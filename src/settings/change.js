// Changing a study. One function, `changed`, turns "set this to that" into a
// new study file; the places, the list and the tables all go through it. The
// others here only say what to set: each gives `{ name: value }`, where
// `undefined` takes the setting's line out of the file.
//
// sim.data reads every new file before it is taken, and its sentence says why
// one is not. What its reader leaves to a run is asked here: that a row names
// something the study has, and sim.data's own checks. A number that can never
// be right is refused; what is only wrong beside something else may be on the
// way to right, so it is taken and the panel says that the study will not run.

import { yamlOf } from '../engine/studyyaml.js';
import { plain } from './file.js';
import { columnsOf, isCovered, isLiver, isOrdinary, keyOf, seenOf } from './reading.js';
import { ECG_MEASURES, FORMS, TERMS, checked, rangeProblem } from './simdata.js';
import {
  effectSaid,
  nameSaid,
  numberSaid,
  said,
  shareSaid,
  siteFactor,
  some,
  textOf
} from './words.js';

/** The parts of a study file that hold settings, and what may stand after them. */
const PARTS = ['protocol', 'conduct', 'findings', 'build', 'source'];
const SETTINGS = PARTS.slice(0, 3);

const same = (one, other) => JSON.stringify(plain(one)) === JSON.stringify(plain(other));

/** The planted effects after the others. The simulator goes by no order there, and where one stands would tell of it. */
const plantedLast = (rows) =>
  Array.isArray(rows) ? [...rows.filter((row) => !isLiver(row)), ...rows.filter(isLiver)] : rows;
const textOfFile = ({ conduct, ...document }) =>
  JSON.stringify([
    document,
    conduct && { ...conduct, arm_effects: plantedLast(conduct.arm_effects) }
  ]);
/** Whether two files are the same study, wherever a planted effect stands among the others. */
export const isSameFile = (one, other) => one === other || textOfFile(one) === textOfFile(other);
const byName = (rows) => Object.fromEntries(rows.map((row) => [row.name, row]));
const isEmpty = (part) => !Object.keys(part ?? {}).length;

/** The names of an object in the order of `names`, and after them those it does not have. */
const inOrder = (object, names) =>
  Object.fromEntries(
    [...new Set([...names, ...Object.keys(object)])]
      .filter((name) => Object.hasOwn(object, name))
      .map((name) => [name, object[name]])
  );

/** The parts in the order of the file as opened, with room for those it does not have. */
function partsOf(opened) {
  const names = Object.keys(opened);
  for (const part of SETTINGS.filter((one) => !Object.hasOwn(opened, one))) {
    const later = PARTS.slice(PARTS.indexOf(part) + 1);
    const at = names.findIndex((name) => later.includes(name));
    names.splice(at < 0 ? names.length : at, 0, part);
  }
  return names;
}

/** The file with one line set or taken out, and every other line where it was. */
function withLine(document, opened, { name, group }, value) {
  if (name === 'study_id') {
    const { protocol } = document;
    const twice = protocol && Object.hasOwn(protocol, name);
    return {
      ...document,
      id: value,
      ...(twice && { protocol: { ...protocol, study_id: value } })
    };
  }
  const part = { ...document[group], [name]: value };
  if (value === undefined) delete part[name];
  const next = { ...document, [group]: inOrder(part, Object.keys(opened[group] ?? {})) };
  if (isEmpty(part)) {
    if (Object.hasOwn(opened, group) && isEmpty(opened[group])) next[group] = opened[group];
    else delete next[group];
  }
  return inOrder(next, partsOf(opened));
}

/** A sentence's numbers as they are typed: a share is typed in percent. */
const asTyped = (words, { unit }) =>
  unit === 'share'
    ? words.replace(/\b\d+(\.\d+)?\b/g, (number) => shareSaid(Number(number)))
    : words;

/** sim.data's sentence with its names of settings and columns as the panel has them, and shares as they are typed. */
export function plainly(message, settings) {
  const known = new Map();
  for (const row of settings) {
    known.set(row.name, row);
    for (const column of row.columns ?? []) known.set(column.name, column);
    for (const choice of row.choices ?? []) {
      if (choice.includes('_')) known.set(choice, { label: said(row, choice) });
    }
  }
  const named = [];
  const words = message
    .replace(/^Reference table \w+, row \d+: /, 'Parameter ')
    .replace(/^Reference table \w+ needs the column (\w+)/, 'Parameter $1 is needed')
    .replace(
      /(Parameters? |at most |give )?\b([a-z]\w*)( of [\d.]*\d)?/g,
      (all, before = '', name, number = '') => {
        if (!known.has(name) || !(before || name.includes('_'))) return all;
        const one = known.get(name);
        named.push(one);
        return `${before.replace(/^Param.*/, '')}“${one.label ?? name}”${asTyped(number, one)}`;
      }
    );
  // A number that stands beside no name is that of the one the sentence is about.
  return named.length && named.every(({ unit }) => unit === 'share')
    ? asTyped(words, named[0])
    : words;
}

// ---- what a row may name ----

// A file may say that an effect is on `constructor`: these have no such name.
/** What these effects multiply; the others are added to a result. */
const RATES = {
  __proto__: null,
  ae: 'ae_rate',
  dropout: 'dropout_rate',
  liver: 'liver_rate'
};
const listOf = (named, table, column) => [...new Set(named[table].rows.map((row) => row[column]))];
const EFFECTS_ON = {
  __proto__: null,
  ae: () => TERMS,
  score: (named) => listOf(named, 'scores', 'score_name'),
  // A test with a range and a result of its own.
  lab: ({ lab_tests }) =>
    lab_tests.rows
      .filter((row) => row.lb_lo !== null && row.lb_from === null)
      .map((row) => row.lab_name),
  ecg: () => ECG_MEASURES
};

/**
 * What a cell may be, where the study or sim.data has a list of it.
 * @param {Object} named The settings and tables, by name.
 * @param {Object} table The table.
 * @param {Object} column The column.
 * @param {Object} row The row.
 * @returns {?Array} The choices, or null for a cell that is typed.
 */
export function choicesOf(named, table, { name, choices }, row) {
  if (name === 'effect_arm') return listOf(named, 'arms', 'arm_name');
  if (name === 'effect_of') return EFFECTS_ON[row.effect_on]?.(named) ?? [];
  if (name === 'form') return FORMS;
  if (name === 'lab_visit') {
    return named.visit_forms.rows.filter((one) => one.form === 'LB').map((one) => one.form_visit);
  }
  if (/_visit$/.test(name)) return listOf(named, 'visit_plan', 'visit_name');
  if (name === 'lab_name' && table.name === 'visit_labs') {
    return listOf(named, 'lab_tests', 'lab_name');
  }
  if (name === 'score_name' && table.name === 'scores' && named.visit_scores.rows.length) {
    return listOf(named, 'visit_scores', 'score_name');
  }
  return choices ?? null;
}

/** Whether this study has something for an effect of this kind to change. */
export const canChange = (named, on) =>
  (!EFFECTS_ON[on] || EFFECTS_ON[on](named).length > 0) &&
  (on !== 'ecg' || named.visit_ecgs.rows.length > 0);

/** Whether a cell has a say beside the others of its row. */
export function fits({ effect_on: on, ...row }, { name }) {
  if (name === 'effect_times') return on in RATES;
  if (name === 'effect_add') return !(on in RATES);
  if (name === 'effect_of') return on in EFFECTS_ON;
  if (name === 'pd_last_day') return typeof row.pd_factor === 'number';
  return true;
}

/** Whether a row cannot be without a cell. */
export const isNeeded = (table, row, { name, optional }) =>
  table.name === 'arm_effects'
    ? fits(row, { name }) && !(name === 'effect_of' && row.effect_on === 'ae')
    : // A lab test may be listed with no range at all.
      !optional && (table.name !== 'lab_tests' || /^lab_/.test(name));

/** A limit of a cell: an effect may have one of its own. */
export const mostOf = ({ max, maxOn }, row) => maxOn?.get(row.effect_on) ?? max;

/** The columns that no two rows have the same in; of the rest, a whole row. */
const ALONE = { arm_effects: ['effect_arm', 'effect_on', 'effect_of'] };
const aloneIn = (table) =>
  ALONE[table.name] ??
  (/^visit_(?!plan)|^pk_/.test(table.name)
    ? columnsOf(table).map((column) => column.name)
    : [keyOf(table)]);

/** A row in a few words. */
export const rowSaid = (table, row) =>
  table.name === 'arm_effects'
    ? `${nameSaid(row.effect_arm)}: ${effectSaid(row)}`
    : ['arms', 'visit_plan', 'scores', 'lab_tests', 'site_traits'].includes(table.name)
      ? nameSaid(row[keyOf(table)])
      : columnsOf(table)
          .filter(({ name }) => row[name] !== null && row[name] !== false)
          .slice(0, 3)
          .map((column) => nameSaid(said(column, row[column.name])))
          .join(', ');

/** What is wrong with a cell, in a sentence, or nothing. `sites` says that the number of sites was changed, not the row. */
function cellProblem(named, table, column, row, choices, sites) {
  const value = row[column.name];
  const label = `“${column.label ?? column.name}”`;
  if (value === null || !String(value).trim())
    return isNeeded(table, row, column) ? `${label} is needed.` : '';
  if (!fits(row, column)) {
    return column.name === 'pd_last_day'
      ? `${label} needs “${table.columns.find(({ name }) => name === 'pd_factor').label}” beside it.`
      : `${label} has no say in this row. Empty it.`;
  }
  if (column.name === 'trait_site') {
    const { value: count } = named.n_sites;
    if (value >= 1 && value <= count) return '';
    return sites
      ? `Site ${value} ${isOrdinary(row, table) ? 'is set to be like the others' : 'has a planted problem'}, and there would be ${some(count, 'site')}. Open Site ${value} in Findings and press “Go back” there first.`
      : `There is no site ${numberSaid(value)}: this study has ${some(count, 'site')}.`;
  }
  if (choices && !choices.has(value)) {
    return `“${nameSaid(value)}” is still named in “${table.label}” (${rowSaid(table, row)}). Change that or take it out first.`;
  }
  const range = typeof value === 'number' && rangeProblem(value, column.min, mostOf(column, row));
  return range ? `${label} ${asTyped(range, column)}` : '';
}

/** What is wrong between an effect and the rate it multiplies. */
function rateProblem(named, row) {
  const rate = named[RATES[row.effect_on]];
  if (!rate) return '';
  const about = `“${rate.label}”`;
  if (rate.value === 0) {
    return `${nameSaid(row.effect_arm)} changes ${about}, so that cannot be 0. Set it first, or take the effect out.`;
  }
  const others = row.effect_on === 'dropout' ? named.death_rate.value : 0;
  if (row.effect_on === 'ae' || others + rate.value * row.effect_times <= 1 + 1e-9) return '';
  return `On ${nameSaid(row.effect_arm)}, ${about} ×${numberSaid(row.effect_times)}${others ? ' and those who die' : ''} would be more than everybody.`;
}

/**
 * What of a study a run would not take though the reader does, by an id that
 * stays the same while it is wrong.
 * @param {Object[]} settings As `readStudy` gives them.
 * @param {boolean} [sites] Whether the number of sites was just changed.
 * @returns {Map<string, {said: string, table: string, column?: string}>} The sentences, and what each is about.
 */
export function problemsOf(settings, sites = false) {
  const named = byName(settings);
  const found = new Map();
  for (const table of settings.filter((row) => row.kind === 'table')) {
    const add = (said_, id, column) =>
      found.set(JSON.stringify([table.name, ...id]), { said: said_, table: table.name, column });
    if (!table.rows.length && /^(arms|visit_plan)$/.test(table.name)) {
      add(`“${table.label}” needs at least one row.`, []);
    }
    const alone = aloneIn(table);
    const seen = new Set();
    const lists = new Map();
    const choicesIn = (column, row) => {
      const id = `${column.name}:${row.effect_on}`;
      if (!lists.has(id)) {
        const choices = choicesOf(named, table, column, row);
        lists.set(id, choices && new Set(choices));
      }
      return lists.get(id);
    };
    for (const row of table.rows) {
      const key = alone.map((name) => row[name]);
      for (const column of columnsOf(table)) {
        const words = cellProblem(named, table, column, row, choicesIn(column, row), sites);
        if (words) add(words, [...key, column.name, row[column.name]], column.name);
      }
      if (table.name === 'arm_effects') {
        const words = rateProblem(named, row);
        if (words) add(words, key);
      }
      const id = JSON.stringify(key);
      if (seen.has(id)) add(`There is a row for this already: ${rowSaid(table, row)}.`, [id]);
      seen.add(id);
    }
  }
  return found;
}

/** What was found of a study while its planted problems are shown, and while they are not. */
const checkedBefore = new WeakMap();
function checksOf(study, shown) {
  if (!checkedBefore.has(study)) checkedBefore.set(study, new Map());
  const found = checkedBefore.get(study);
  if (!found.has(shown)) found.set(shown, checked(seenOf(study, shown)));
  return found.get(shown);
}

/** The longest sentence of sim.data's that is shown: it has the names of a file in it. */
const LONG = 600;
export function spoken(words, settings) {
  const text = textOf(plainly(words, settings));
  return text.length > LONG ? `${text.slice(0, LONG)}…` : text;
}

/**
 * Why sim.data would not run a study, as far as it may be told.
 * @param {Object} study What `readStudy` returned.
 * @param {boolean} shown Whether the planted problems are open.
 * @returns {{about: string[], said: string}[]} sim.data's sentences, each with the table and the settings it is about.
 */
export const stopsOf = (study, shown) =>
  checksOf(study, shown).flatMap(({ table, settings, said: found }) =>
    found.map((words) => ({ about: [table, ...settings], said: spoken(words, study.settings) }))
  );

/**
 * What sim.data said when it did not run a study.
 * @param {Object} study What `readStudy` returned.
 * @param {boolean} shown Whether the planted problems are open.
 * @param {string} message Its error.
 * @returns {string} Its sentence; none while it may name what is covered, which only what its checks say of the rest of the study does not.
 */
export function runRefusal(study, shown, message) {
  // After it comes the SQL that failed.
  const words = spoken(message.split('\n\nStatement:')[0], study.settings);
  return shown || stopsOf(study, false).some(({ said: open }) => open === words) ? words : '';
}

/** A number of a row that sim.data never takes, whatever stands beside it, when it was not there before. */
function limitBroken(study, next, shown) {
  const before = checksOf(study, shown);
  for (const [at, { table, said: found, limits }] of checksOf(next, shown).entries()) {
    if (found.length <= before[at].said.length) continue;
    const { rows, columns } = next.settings.find(({ name }) => name === table);
    for (const row of rows) {
      const column = columns.find(({ name }) => limits(row, name))?.name;
      const known = new Set(before[at].said);
      const words = found.find((one) => !known.has(one)) ?? found[0];
      if (column) return { said: spoken(words, next.settings), column };
    }
  }
  return null;
}

/**
 * Set some settings or tables of a study.
 * @param {Object} study What `readStudy` returned.
 * @param {Object} first The study as it was opened: a line it came with stays as it is written there.
 * @param {(document: Object) => Object} read `readStudy`, with the study's protocol.
 * @param {Object} changes What to set, by name: a value, the rows of a table, or `undefined` to take the line out.
 * @param {Object} [seen]
 * @param {boolean} [seen.shown] Whether the planted problems are open, and may be named.
 * @param {(next: Object) => void} [seen.check] May throw a sentence of its own, before what is wrong is said by name.
 * @returns {Object} The new study, read. Throws a sentence where it cannot be used, with the `column` it is about where it is one; the study given is not touched.
 */
export function changed(study, first, read, changes, { shown = true, check = () => {} } = {}) {
  const { document: opened } = first;
  const rows = byName(study.settings);
  const set = (from, name, value) => withLine(from, opened, rows[name], value);
  const readPlainly = (document) => {
    try {
      return read(document);
    } catch (error) {
      throw new Error(plainly(error.message, study.settings), { cause: error });
    }
  };
  let { document } = study;
  for (const [name, value] of Object.entries(changes)) document = set(document, name, value);
  let next = readPlainly(document);
  // What holds without a line needs none, unless the file came with one.
  const [came, now] = [byName(first.settings), byName(next.settings)];
  const isAsOpened = (name) =>
    now[name].kind === 'table'
      ? same(plantedLast(now[name].rows), plantedLast(came[name].rows))
      : same(now[name].value, opened[now[name].group][name]);
  for (const name of Object.keys(changes).filter((one) => one !== 'study_id')) {
    const { group, departs } = now[name];
    const line = opened[group]?.[name];
    if (line !== undefined && isAsOpened(name)) {
      document = set(document, name, line);
    } else if (!departs) {
      document = set(document, name, undefined);
    }
  }
  if (document !== next.document) next = readPlainly(document);

  check(next);
  const before = problemsOf(study.settings);
  const found = [...problemsOf(next.settings, Object.hasOwn(changes, 'n_sites'))];
  const wrong = found.find(([id]) => !before.has(id))?.[1] ?? limitBroken(study, next, shown);
  if (wrong) throw Object.assign(new Error(wrong.said), { column: wrong.column });
  for (const [name, value] of Object.entries(changes)) {
    if (value !== undefined) yamlOf({ [rows[name].group]: { [name]: plain(value) } });
  }
  return next;
}

// ---- what to set ----

/**
 * The rows of a table as the file has them, or, where it has none, as it would.
 * Row numbers are written out where the file does, and for lab tests, whose
 * rows point at one another by number.
 */
function rowsOf(study, name) {
  const table = byName(study.settings)[name];
  const own = study.document[table.group]?.[name];
  const number = table.columns.find((column) => column.number_rows)?.name;
  const numbered =
    number && (name === 'lab_tests' || own?.some((row) => Object.hasOwn(row, number)));
  const rows = table.rows.map((row, at) => {
    const { [number]: n, ...cells } = row;
    return { ...(numbered && { [number]: n }), ...(own?.[at] ?? plain(cells)) };
  });
  return { table, rows, number: numbered && number };
}

/** An effect with what it needs, and without what has no say in it: to begin with it changes nothing. */
export function completed(named, row) {
  const next = { ...row };
  for (const name of ['effect_of', 'effect_times', 'effect_add']) {
    if (!fits(next, { name })) delete next[name];
  }
  const of = EFFECTS_ON[next.effect_on]?.(named) ?? [];
  if (!of.includes(next.effect_of)) {
    delete next.effect_of;
    if (next.effect_on !== 'ae' && of.length) [next.effect_of] = of;
  }
  const amount = next.effect_on in RATES ? 'effect_times' : 'effect_add';
  return { ...next, [amount]: next[amount] ?? (amount === 'effect_times' ? 1 : 0) };
}

function withValue(row, name, value) {
  const next = { ...row, [name]: value };
  if (value === null) delete next[name];
  return next;
}

/** Where the name of an arm, a visit, a score or a lab test stands again: a new name goes there too. */
const NAMED_IN = {
  arms: (row, column) => column === 'effect_arm',
  visit_plan: (row, column) => /_visit$/.test(column),
  scores: (row, column) => column === 'effect_of' && row.effect_on === 'score',
  lab_tests: (row, column, table) =>
    (table === 'visit_labs' && column === 'lab_name') ||
    (column === 'effect_of' && row.effect_on === 'lab')
};
function renamedIn(study, table, from, to) {
  const changes = {};
  const isIt = NAMED_IN[table.name];
  const once = table.rows.filter((row) => row[keyOf(table)] === from).length === 1;
  if (!isIt || !once || !textOf(from) || !textOf(to)) return changes;
  for (const { name, kind } of study.settings) {
    if (kind !== 'table' || name === table.name) continue;
    const { rows } = rowsOf(study, name);
    let isThere = false;
    const next = rows.map((row) => {
      const cells = Object.entries(row).map(([column, value]) => {
        if (value !== from || !isIt(row, column, name)) return [column, value];
        isThere = true;
        return [column, to];
      });
      return Object.fromEntries(cells);
    });
    if (isThere) changes[name] = next;
  }
  return changes;
}

/** One cell of a table set to a value; `null` empties it. A name that other tables have is changed there too. */
export function cellSet(study, name, at, column, value) {
  const { rows, table } = rowsOf(study, name);
  const from = rows[at]?.[column];
  rows[at] = withValue(rows[at], column, value);
  if (column === 'effect_on') rows[at] = completed(byName(study.settings), rows[at]);
  const others = column === keyOf(table) ? renamedIn(study, table, from, value) : {};
  return { [name]: rows, ...others };
}

/** A row put in: a visit before the first that is later, any other at the end. */
export function rowAdded(study, name, row) {
  const { rows, table, number } = rowsOf(study, name);
  // sim.data takes no row with nothing in it, not even to say what is missing.
  row = isEmpty(plain(row)) ? { [keyOf(table)]: null } : plain(row);
  const dayOf = (one) => one.visit_day ?? one.visit_gaps ?? -Infinity;
  const later = rows.findIndex((one) => dayOf(one) > dayOf(row));
  if (number)
    row = { [number]: rows.reduce((most, one) => Math.max(most, one[number]), 0) + 1, ...row };
  rows.splice(later < 0 || number ? rows.length : later, 0, row);
  return { [name]: rows };
}

export function rowTaken(study, name, at) {
  const { rows } = rowsOf(study, name);
  return { [name]: rows.filter((_, index) => index !== at) };
}

/**
 * What sets one site apart. A factor of 1 is as every site, and a site with
 * nothing left has no row, unless it came with one that sets nothing apart:
 * that keeps it from the simulator's pick.
 */
export function siteSet(study, site, values, opened) {
  const { rows, table } = rowsOf(study, 'site_traits');
  const at = rows.findIndex((row) => row.trait_site === site);
  let row = rows[at] ?? { trait_site: site };
  let isTakenBack = true;
  for (const [name, value] of Object.entries(values)) {
    const isUsual = value === 1 && siteFactor(table.columns.find((one) => one.name === name));
    row = withValue(row, name, isUsual ? null : value);
    isTakenBack &&= isUsual;
  }
  const came = rowsOf(opened, 'site_traits').rows.find((one) => one.trait_site === site);
  const isAsItCame = isTakenBack && isOrdinary(row, table) && came && isOrdinary(came, table);
  const left = isAsItCame ? [came] : Object.keys(row).length > 1 ? [row] : [];
  rows.splice(at < 0 ? rows.length : at, 1, ...left);
  return { site_traits: rows };
}

/** The number that the lab test which another is worked out from has in these rows. */
function workedOutFrom({ startRows }, rows, { lab_name, lb_from }) {
  const from = startRows.find((row) => row.lb_test_n === lb_from).lab_name;
  const found = rows.find((row) => row.lab_name === from);
  if (found) return found.lb_test_n;
  throw new Error(
    `“${nameSaid(lab_name)}” is worked out from “${nameSaid(from)}”, which this study does not have. Put that back first.`
  );
}

/** The rows of a table with those of one thing as the protocol, or else the simulator, has them. */
function groupBack({ table, rows, number }, about, goes) {
  const key = keyOf(table);
  const own = table.columns.find((column) => column.number_rows)?.name;
  const isIt = (row) => row[key] === about;
  const back = table.startRows.filter(isIt).map((row) => {
    const { [own]: n, ...cells } = row;
    const from = row.lb_from && { lb_from: workedOutFrom(table, rows, row) };
    return { ...(number && { [number]: n }), ...plain(cells), ...from };
  });
  if (number) {
    // A file may have numbers of its own: rows that are there keep theirs, and
    // rows that come back take their old ones only where nothing else has them.
    const held = rows.filter(isIt).map((row) => row[number]);
    const others = new Set(rows.filter((row) => !isIt(row)).map((row) => row[number]));
    const isTaken = back.some((row) => others.has(row[number]));
    const last = Math.max(0, ...others);
    back.forEach((row, at) => {
      if (held.length === back.length) row[number] = held[at];
      else if (isTaken) row[number] = last + at + 1;
    });
  }
  // One that was taken out comes back after those that stood before it.
  const { startRows } = table;
  const earlier = new Set(startRows.slice(0, startRows.findIndex(isIt)).map((row) => row[key]));
  const after = rows.reduce((at, row, index) => (earlier.has(row[key]) ? index + 1 : at), 0);
  const first = rows.findIndex(goes);
  const at = first < 0 ? after : first;
  const kept = (list) => list.filter((row) => !goes(row));
  return [...kept(rows.slice(0, at)), ...back, ...kept(rows.slice(at))];
}

/**
 * Undo a planned deviation: as the protocol, or else the simulator, has it.
 * Each of `backs` is a setting, a whole table, the rows of a table that are
 * `about` one thing, or those that go by `goes`.
 */
export function backTo(study, { backs, planted }) {
  const changes = {};
  for (const { name, goes: isOne, ...back } of backs) {
    if (isOne) {
      changes[name] = rowsOf(study, name).rows.filter((row) => !isOne(row));
      continue;
    }
    if (!Object.hasOwn(back, 'about')) {
      changes[name] = undefined;
      continue;
    }
    const { about } = back;
    const held = rowsOf(study, name);
    const key = keyOf(held.table);
    // An arm's effect on the liver signal goes back by itself.
    const goes = (row) =>
      row[key] === about && (name !== 'arm_effects' || isLiver(row) === Boolean(planted));
    changes[name] = groupBack({ ...held, rows: changes[name] ?? held.rows }, about, goes);
  }
  return changes;
}

// ---- while the planted problems are covered ----

/** All that is planted, to tell whether a step would change it. */
export const plantedIn = ({ settings }) =>
  JSON.stringify(
    settings
      .filter((row) => isCovered(row) || row.name === 'arm_effects')
      .map((row) =>
        row.kind === 'table' ? row.rows.filter((one) => row.planted || isLiver(one)) : row.value
      )
  );

/** What a planted problem may hold on to: the number of sites and the names of the arms. */
export function holdsOf({ settings, deviations }) {
  const { n_sites, arms, site_traits, arm_effects } = byName(settings);
  return {
    sites: n_sites.value,
    arms: arms.rows.map((row) => row.arm_name),
    any:
      deviations.some((one) => one.planted) ||
      site_traits.rows.length > 0 ||
      arm_effects.rows.some(isLiver)
  };
}
