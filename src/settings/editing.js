// What "This place" has where a study can be changed: a field for each setting,
// the rows of a table, the problems of one site, and the way back. Each says
// what to set and leaves the rest to `edit.change` (widget.js).

import {
  backTo,
  canChange,
  cellSet,
  choicesOf,
  completed,
  fits,
  isNeeded,
  mostOf,
  rowAdded,
  rowSaid,
  rowTaken,
  siteSet
} from './change.js';
import { fieldOf, refusalOf } from './controls.js';
import { columnsOf } from './reading.js';
import { aimOf, plainSite } from './summary.js';
import {
  EMPTY,
  directionSaid,
  lower,
  nameSaid,
  numberSaid,
  said,
  siteFactor,
  siteSaid,
  some,
  upper,
  valueSaid
} from './words.js';

/** Up to so many rows show their fields; of more, one at a time does. */
const FEW = 2;
/** How many rows are listed before more are asked for. */
const ROWS = 60;

/** sim.data's words for what an effect is on, in plain ones. */
const ON = {
  ae: 'adverse events',
  dropout: 'leaving early',
  liver: 'the liver signal',
  score: 'a score',
  lab: 'a lab test',
  ecg: 'an ECG measure'
};
const NONE = { effect_of: 'all adverse events' };
const SIDES = { H: 'high', L: 'low' };
const WORDED = { effect_on: ON, lb_side: SIDES };
/** A choice of a cell in words. A name of the study's own stays as it is, `H` and `constructor` too. */
const worded = (column) => (one) =>
  Object.hasOwn(WORDED[column.name] ?? {}, one)
    ? WORDED[column.name][one]
    : nameSaid(said(column, one));

/** Whether a setting is the protocol's to say. */
export const isLocked = ({ edit, view }, row) =>
  !edit || (row.group === 'protocol' && Boolean(view.protocol));

/** What a way back is called: where it is refused, that is said beside it. */
export const backKey = ({ backs, planted }) =>
  `back:${backs.map(({ name, about }) => `${name}:${about ?? ''}`).join()}${planted ? ':planted' : ''}`;

/** Whether a way back is that of a whole table. */
const isWhole =
  ({ named }) =>
  ({ name, ...back }) =>
    named[name]?.kind === 'table' && !Object.hasOwn(back, 'about');

/** The button that takes a planned deviation back. */
export function goBack({ el, icon, view, edit }, one, to = '') {
  // Of a table that is the study's own all rows go back, so it does not say one of them.
  const tables = one.backs.every(isWhole(view))
    ? one.backs.map(({ name }) => view.named[name])
    : [];
  const whole = tables.map((row) => `“${row.label ?? row.name}”`);
  const title = whole.length ? `all of ${whole.join(' and ')}` : nameSaid(one.title);
  const made = el('button', 'sb-button st-back');
  made.type = 'button';
  const key = backKey(one);
  made.dataset.action = key;
  if (one.place) made.dataset.of = one.place;
  made.append(icon('back'), whole.length ? 'Go back, all rows' : `Go back${to && ` to ${to}`}`);
  if (title) made.setAttribute('aria-label', `Go back: ${title}`);
  const words = title ? `${upper(title)}: gone back.` : 'Gone back.';
  made.onclick = () => edit.change((study) => backTo(study, one), { key, words });
  return made;
}

/** The effects of an arm that a place shows: they stand in three. */
const effectsIn = (place) =>
  ['liver', 'score'].includes(place) ? (on) => on === place : (on) => on !== 'liver';

/** The way back of a setting or a table: all of it that the place shows. */
export function goBackOf(tools, row, place) {
  const { edit, view } = tools;
  if (!edit) return null;
  if (row.kind === 'table') {
    if (row.name !== 'arm_effects') {
      const own = view.bySetting.get(row.name) ?? [];
      // Tables that name the same visits go back together, where one goes back whole.
      const one = own.find(({ backs }) => backs.length > 1 && backs.every(isWhole(view)));
      const { backs } = one ?? { backs: [{ name: row.name }] };
      return row.departs ? goBack(tools, { backs }) : null;
    }
    const goes = (one) => effectsIn(place)(one.effect_on);
    return row.rows.some(goes) ? goBack(tools, { backs: [{ name: row.name, goes }] }) : null;
  }
  const own = view.bySetting.get(row.name) ?? [];
  const backs = own.flatMap((one) => one.backs);
  // Two settings that are one choice go back together.
  if (backs.length > 1) return goBack(tools, { backs });
  if (!row.departs) return null;
  const to = row.start === null || row.start === '' ? '' : said(row, row.start);
  return goBack(tools, { backs: [{ name: row.name }] }, to);
}

/** The field of a setting, under its name as a heading. */
export function settingField(tools, row) {
  const { edit } = tools;
  return fieldOf(tools, {
    key: row.name,
    label: row.label ?? row.name,
    level: 'h4',
    about: row,
    value: row.value,
    choices: row.choices,
    usual: row.usual,
    set: (value, how) =>
      edit.change(() => ({ [row.name]: value }), {
        ...how,
        still: row.value === null ? '' : said(row, row.value),
        words: ({ named }) => `${row.label ?? row.name}: ${valueSaid(named[row.name])}.`
      })
  });
}

/** What a cell may be here. A planted effect is only to choose among the planted ones. */
function choicesIn(view, table, column, row) {
  const choices = choicesOf(view.named, table, column, row);
  if (column.name !== 'effect_on') return choices;
  return choices.filter((one) => table.on(one) && canChange(view.named, one));
}

/** What the panel knows of a cell beside sim.data's own: its unit, what − and + go by, and what it means. */
function aboutCell(view, table, column, row) {
  const { name, unit } = column;
  const isEmpty = (row[name] ?? null) === null;
  const about = { ...column, max: mostOf(column, row), hint: isEmpty ? (EMPTY[name] ?? '') : '' };
  const inPoints = { ...about, unit: 'points', step: 0.5 };
  if (table.name === 'scores' && column.type === 'DOUBLE' && !unit) {
    // A score of whole numbers has whole limits.
    return /_(min|max)$/.test(name) && !row.score_dec ? { ...inPoints, step: 1 } : inPoints;
  }
  if (name !== 'effect_add') return about;
  if (row.effect_on === 'score') return { ...inPoints, hint: scoreSaid(view, row) };
  const test = view.named.lab_tests.rows.find((one) => one.lab_name === row.effect_of);
  return row.effect_on === 'lab' ? { ...about, unit: nameSaid(test?.lb_unit) } : about;
}

/** Which way an arm's effect moves a score, and where it brings that arm. */
function scoreSaid(view, { effect_arm: arm, effect_of: name, effect_add: more }) {
  const higher = directionSaid(name);
  const way = `A minus makes the score lower${higher && `. On ${nameSaid(name)}, ${higher}`}.`;
  const score = view.plan.scores.find((one) => one.name === name && one.made);
  if (!score || !more) return way;
  const { atEnd } = aimOf(view, score);
  const far = Math.abs(atEnd(more) - atEnd(0));
  const beside = `${numberSaid(far)} ${more < 0 ? 'lower' : 'higher'} than with no effect`;
  return `${way} ${nameSaid(arm)} ends at ${numberSaid(atEnd(more))}, ${beside}.`;
}

/** The fields of a row, by the columns that have a say in it. */
function rowFields(tools, table, row, key, set, columns = columnsOf(table)) {
  const { view } = tools;
  return columns
    .filter((column) => fits(row, column) || (row[column.name] ?? null) !== null)
    .map((column) => {
      const { name } = column;
      const about = aboutCell(view, table, column, row);
      return fieldOf(tools, {
        key: `${key}:${name}`,
        label: column.label ?? name,
        hint: about.hint,
        about,
        value: row[name] ?? null,
        choices: choicesIn(view, table, column, row),
        none: NONE[name],
        canBeEmpty: Boolean(column.optional) && !(name === 'effect_of' && row.effect_on !== 'ae'),
        usual: siteFactor(column) ? 1 : 0,
        worded: worded(column),
        // An empty field is an empty cell.
        set: (value, how) => set(name, value === '' ? null : value, how)
      });
    });
}

/** `“A” is needed.`, `“A” and “B” are needed.` */
function neededSaid(columns) {
  const names = columns.map((column) => `“${column.label ?? column.name}”`);
  const all = [names.slice(0, -1).join(', '), names.at(-1)].filter(Boolean).join(' and ');
  return `${all} ${names.length > 1 ? 'are' : 'is'} needed.`;
}

/** The row that is being made, with its fields: it is in the study once it is put in. */
function draftOf(tools, table) {
  const { el, button, view, edit } = tools;
  const { name } = table;
  const draft = edit.drafts.get(name);
  const key = `new:${name}`;
  const box = el('div', 'st-row st-row-new');
  const set = (column, value, how) => {
    const next = { ...edit.drafts.get(name), [column]: value };
    if (value === null) delete next[column];
    edit.draft(name, column === 'effect_on' ? completed(view.named, next) : next, how);
  };
  const isLater = (column) => Boolean(column.optional) && !isNeeded(table, draft, column);
  const columns = columnsOf(table);
  const later = columns.filter(isLater);
  // One or two that may stay empty are no reason to fold them away.
  const first = later.length > FEW ? columns.filter((column) => !isLater(column)) : columns;
  box.append(
    el('p', 'st-row-name', 'A new row'),
    ...rowFields(tools, table, draft, key, set, first)
  );
  if (first !== columns) {
    const more = el('details', 'st-more');
    const isUsed = ({ name: column }) =>
      draft[column] !== undefined || edit.refused.has(`${key}:${column}`);
    more.open = edit.opened.has(key) || later.some(isUsed);
    more.ontoggle = () => (more.open ? edit.opened.set(key, true) : edit.opened.delete(key));
    more.append(
      el('summary', '', `${numberSaid(later.length)} more, that may stay empty`),
      ...rowFields(tools, table, draft, key, set, later)
    );
    box.append(more);
  }
  box.append(...refusalOf(tools, key));
  const add = () => {
    const now = edit.drafts.get(name);
    const missing = columns.filter(
      (column) => isNeeded(table, now, column) && !String(now[column.name] ?? '').trim()
    );
    // Said at once, at the first of them.
    if (missing.length) {
      edit.refuse({ key: `${key}:${missing[0].name}`, focus: true }, neededSaid(missing));
      return;
    }
    edit.change((study) => rowAdded(study, name, now), {
      key,
      cell: (column) => `${key}:${column}`,
      words: 'The row is added.',
      done: () => {
        edit.drafts.delete(name);
        // The rows after it have moved.
        edit.opened.delete(name);
      }
    });
  };
  const line = el('div', 'sb-row');
  line.append(
    button('sb-primary', 'Add it', add, `put:${name}`),
    button('sb-quiet', 'Cancel', () => edit.draft(name, null), `drop:${name}`)
  );
  box.append(line);
  return box;
}

/** What a new row starts with: the first of each list, and an effect that changes nothing. */
function startOf(view, table) {
  const row = {};
  for (const column of columnsOf(table)) {
    const choices = choicesIn(view, table, column, row);
    if (choices?.length && !column.optional) [row[column.name]] = choices;
  }
  return table.name === 'arm_effects' ? completed(view.named, row) : row;
}

/**
 * The rows of a table, each to change and to take out, and the way to add one.
 * @param {Object} tools The makers, with `view` and `edit`.
 * @param {Object} row The table.
 * @param {string} place The place it stands in: an arm's effects stand in three.
 * @returns {Element[]} The rows.
 */
export function rowsEditor(tools, row, place) {
  const { el, button, view, edit } = tools;
  const table = { ...row, on: effectsIn(place) };
  const isEffects = row.name === 'arm_effects';
  // `index` is where a row stands among those that may be seen, `at` where in
  // the file: that number would tell of a planted one before it, so only the
  // change itself is given it.
  const held = row.rows
    .map((one, index) => ({ one, index, at: row.at?.[index] ?? index }))
    .filter(({ one }) => !isEffects || table.on(one.effect_on));
  const parts = [];
  const isFolded = held.length > FEW;
  const most = edit.opened.get(`rows:${row.name}`) ?? ROWS;
  for (const { one, index, at } of held.slice(0, most)) {
    const title = rowSaid(table, one);
    const key = `${row.name}:${index}`;
    const isOpen = !isFolded || edit.opened.get(row.name) === index;
    const box = el('div', 'st-row');
    const head = el('div', 'st-row-head');
    head.append(el('span', 'st-row-name', title));
    if (isFolded) {
      const words = isOpen ? 'Close' : 'Change';
      const fold = () => edit.open(row.name, isOpen ? null : index);
      const made = button('', words, fold, `open:${key}`);
      made.setAttribute('aria-expanded', String(isOpen));
      made.setAttribute('aria-label', `${words}: ${title}`);
      head.append(made);
    }
    const take = button(
      '',
      'Take out',
      () =>
        edit.change((study) => rowTaken(study, row.name, at), {
          key,
          words: `${title}: taken out.`,
          done: () => edit.opened.delete(row.name)
        }),
      `take:${key}`
    );
    take.setAttribute('aria-label', `Take out: ${title}`);
    head.append(take);
    box.append(head);
    box.append(...refusalOf(tools, key));
    if (isOpen) {
      const set = (column, value, how) => {
        let changes;
        const about = columnsOf(row).find(({ name }) => name === column);
        edit.change((study) => (changes = cellSet(study, row.name, at, column, value)), {
          ...how,
          // Once the planted ones are shown, this row stands where the file has it.
          shownKey: `${row.name}:${at}:${column}`,
          still: (one[column] ?? null) === null ? '' : said(about, one[column]),
          words: (now) => {
            const others = Object.keys(changes).filter((name) => name !== row.name);
            const where = others.map((name) => `“${now.named[name].label}”`).join(' and ');
            const cells = now.named[row.name].rows[index];
            const { hint } = aboutCell(now, table, about, cells);
            const next = `${about.label ?? column}: ${worded(about)(cells[column])}.`;
            return `${next}${where && ` Changed in ${where} too.`} ${hint}`.trim();
          }
        });
      };
      box.append(...rowFields(tools, table, one, key, set));
    }
    parts.push(box);
  }
  if (held.length > most) {
    const more = () => edit.open(`rows:${row.name}`, most + ROWS);
    const words = `Show more of the ${numberSaid(held.length)} rows`;
    parts.push(button('', words, more, `more-rows:${row.name}`));
  }
  if (!held.length) parts.push(el('p', 'st-value', 'None'));
  if (edit.drafts.has(row.name)) parts.push(draftOf(tools, table));
  else if (isEffects && !view.arms.length) parts.push(el('p', '', 'There is no arm to change.'));
  else if (place === 'score' && isEffects && !view.named.scores.rows.length) {
    parts.push(el('p', 'sb-soft', 'Add a score first: an arm can then change it.'));
  } else {
    const make = () => edit.draft(row.name, startOf(view, table));
    parts.push(button('', isEffects ? 'Add an effect' : 'Add a row', make, `add:${row.name}`));
  }
  return parts;
}

/** The problems that are planted most, each by one press: a factor and how strong. */
const PROBLEMS = [
  ['Too few adverse events', 'ae_factor', 0.3],
  ['Enters data late', 'lag_factor', 5],
  ['Breaks the rules', 'pd_factor', 3],
  ['Twice the size', 'size', 2]
];

/** One site: its problems by one press, and every way it can differ. */
export function siteEditor(tools, site) {
  const { el, view, edit } = tools;
  const table = view.named.site_traits;
  const [key, ...columns] = columnsOf(table);
  const row = table.rows.find((one) => one[key.name] === site) ?? { [key.name]: site };
  const set = (values, how) =>
    edit.change((study, opened) => siteSet(study, site, values, opened), {
      ...how,
      words: (now) =>
        now.sites.has(site)
          ? siteSaid(site, now.sites.get(site).factors)
          : `Site ${site} is ${lower(plainSite(now, site))}`
    });
  // Those that differ come first, as they were when the place was opened or a
  // problem pressed: a field that jumps while its − and + are used is no help.
  const order = `order:${site}`;
  if (!edit.opened.has(order)) {
    const differs = ({ name }) => (row[name] ?? 1) !== 1;
    edit.opened.set(
      order,
      [...columns].sort((a, b) => differs(b) - differs(a))
    );
  }

  const choice = el('div', 'st-problems');
  choice.setAttribute('role', 'group');
  choice.setAttribute('aria-label', 'Problem');
  for (const [words, name, strong] of PROBLEMS) {
    const now = row[name] ?? 1;
    const isOn = strong > 1 ? now > 1 : now < 1;
    const made = el('button', 'sb-button', words);
    made.type = 'button';
    made.dataset.action = `problem:${name}`;
    made.setAttribute('aria-pressed', String(isOn));
    made.onclick = () =>
      set({ [name]: isOn ? 1 : strong }, { done: () => edit.opened.delete(order) });
    choice.append(made);
  }
  const fields = edit.opened
    .get(order)
    .filter((column) => fits(row, column) || (row[column.name] ?? null) !== null)
    .map((column) => {
      const value = row[column.name] ?? (siteFactor(column) ? 1 : null);
      const [words, , strong] = PROBLEMS.find(([, name]) => name === column.name) ?? [];
      return fieldOf(tools, {
        hint: words
          ? `“${words}” sets this to ${numberSaid(strong)}.`
          : value === null
            ? EMPTY[column.name]
            : '',
        key: `site_traits:${site}:${column.name}`,
        label: column.label ?? column.name,
        about: column,
        value,
        usual: 1,
        set: (to, how) => set({ [column.name]: to === '' ? null : to }, how)
      });
    });
  return [
    el('h4', '', 'Problem'),
    choice,
    el('h4', '', 'Exact amounts'),
    el('p', 'sb-soft', '1 is the same as an ordinary site. 0.3 is 3 in 10. 5 is five times.'),
    ...fields
  ];
}

/** The way to a site by its number, to plant a problem there. */
export function siteChooser(tools) {
  const { el, button, view, press, edit } = tools;
  const count = view.named.n_sites.value;
  const key = 'which-site';
  const box = el('div', 'st-setting');
  const go = (site, how) => {
    const isOne = Number.isInteger(site) && site >= 1 && site <= count;
    if (isOne) {
      edit.refused.delete(key);
      press(`site:${site}`, true);
    } else {
      const none = how.text ? `There is no site ${nameSaid(how.text)}. ` : '';
      edit.refuse(how, `${none}This study has ${some(count, 'site')}: type a number from 1.`);
    }
  };
  const field = fieldOf(tools, {
    key,
    label: 'Plant a problem at one site',
    hint: `Its number, from 1 to ${numberSaid(count)}.`,
    level: 'h4',
    about: { type: 'integer' },
    value: null,
    steps: false,
    set: go
  });
  const input = field.querySelector('input');
  input.setAttribute('aria-label', 'Plant a problem at one site: its number');
  // The number alone changes nothing; the button, or Enter, goes there.
  input.onchange = null;
  const open = button(
    '',
    'Go to the site',
    () => {
      const number = Number(input.value);
      go(number, { key, text: input.value });
    },
    'go-site'
  );
  field.querySelector('.st-control').append(open);
  box.append(field);
  return box;
}
