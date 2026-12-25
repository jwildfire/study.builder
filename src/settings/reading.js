// What the panel knows of a study: sim.data's list of its settings, and out of
// that the planned deviations, the planted problems and the numbers the drawing
// needs. Nothing here draws.
//
// A screen is given `viewOf(study, shown)` and never the study itself: while
// the planted problems are covered they are not in it, so no part of a screen
// can tell what it does not have.

import { ageSaid, readProtocol } from '../engine/protocol.js';
import { settingsIn } from './simdata.js';
import {
  FROM,
  PLACES,
  effectSaid,
  flagSaid,
  lower,
  numberSaid,
  phaseSaid,
  said,
  siteFactor,
  some,
  textOf,
  upper
} from './words.js';

/** Of sim.data's group conduct, what plants a problem. */
const PLANTED = ['site_traits', 'outliers', 'liver_rate'];
const isPlanted = ({ name, group, from }) =>
  group === 'findings' ||
  PLANTED.includes(name) ||
  (name === 'lab_high_grade_rate' && from === 'study file');
/**
 * What is not shown while covered. A setting that plants a problem only when
 * it is set is covered in every study: its absence would tell.
 */
export const isCovered = (row) => row.planted || row.name === 'lab_high_grade_rate';

/** In every study, and no choice of how the trial goes: not counted. */
const OWN = ['study_id', 'start_dt'];
const OWN_SAID = 'Every study has its own.';

/** The columns of a table that say something: its row numbers do not. */
export const columnsOf = (table) => table.columns.filter((column) => !column.number_rows);
/** The column that names what a row is about. */
export const keyOf = (table) =>
  table.name === 'lab_tests' ? 'lab_name' : columnsOf(table)[0].name;

/** Rows by what they are about, in their order. */
function groupsOf(rows, key) {
  const groups = new Map();
  for (const row of rows) {
    if (groups.has(row[key])) groups.get(row[key]).push(row);
    else groups.set(row[key], [row]);
  }
  return groups;
}

const rowSaid = (row, columns) =>
  columns
    .filter(({ name }) => row[name] !== null)
    .map((column) => `${column.label ?? column.name}: ${said(column, row[column.name])}`)
    .join('. ');

/** A cell as the simulator takes it: an empty yes or no is no, and an empty window beside a study day is 0. */
function cellOf(row, { name, type }) {
  if (type === 'BOOLEAN') return row[name] ?? false;
  if (/^visit_(before|after)$/.test(name) && row.visit_day !== null) return row[name] ?? 0;
  return row[name];
}

/**
 * Whether a study brings rows of its own where the simulator's only made room.
 * What the protocol has and the file leaves out always differs.
 */
function isOwn(table) {
  const key = keyOf(table);
  const before = new Set(table.startRows.map((row) => row[key]));
  return table.departs === 'default' && table.rows.some((row) => !before.has(row[key]));
}

const numberOf = (table) => table.columns.find((column) => column.number_rows)?.name;

/** Lab tests that are worked out from another one with its name: its number is the table's own. */
function withNames(rows, table) {
  if (table.name !== 'lab_tests') return rows;
  const names = new Map(rows.map((row) => [row[numberOf(table)], row[keyOf(table)]]));
  return rows.map((row) => ({ ...row, lb_from: names.get(row.lb_from) ?? row.lb_from }));
}

/** What of a table is not as the protocol, or else the simulator, has it. */
function changedIn(table) {
  const key = keyOf(table);
  const now = groupsOf(withNames(table.rows, table), key);
  const before = groupsOf(withNames(table.startRows, table), key);
  const cells = (rows) => {
    const texts = rows?.map((row) =>
      JSON.stringify(columnsOf(table).map((column) => cellOf(row, column)))
    );
    // Without a number the simulator goes by no order.
    return String(numberOf(table) ? texts : texts?.sort());
  };
  const changed = [...now]
    .filter(([about, rows]) => cells(rows) !== cells(before.get(about)))
    .map(([about, rows]) => ({ about, rows, before: before.get(about) ?? [] }));
  if (isOwn(table)) return changed;
  const gone = [...before].filter(([about]) => !now.has(about));
  return [...changed, ...gone.map(([about, rows]) => ({ about, rows: [], before: rows }))];
}

/**
 * Whether the rows that were there before have other numbers. The simulator
 * draws by a row's number, not by where it stands in the file. A row put in or
 * taken out moves the numbers after it, so then only the order counts; but lab
 * tests keep theirs.
 */
function isRenumbered(table) {
  const [number, key] = [numberOf(table), keyOf(table)];
  if (!number) return false;
  const { rows, startRows } = table;
  const names = (list) => list.map((row) => row[key]);
  const all = (list) => JSON.stringify(names(list).sort());
  const isWhole = table.name === 'lab_tests' || all(rows) === all(startRows);
  const listed = (list, others) => {
    const known = new Set(names(others));
    const both = list.filter((row) => known.has(row[key])).sort((a, b) => a[number] - b[number]);
    return JSON.stringify(
      isWhole ? both.map((row) => [row[number], row[key]]) : [...new Set(names(both))]
    );
  };
  return listed(rows, startRows) !== listed(startRows, rows);
}

/** Whose a value is that the study has without the file's line, where the protocol does not say it. */
function whose({ kind, unsaid, start, usual }) {
  if (unsaid) return 'the simulator’s default with a protocol';
  if (kind === 'setting' && start !== usual) return 'what the other settings give';
  return 'the simulator’s default';
}
const tableWhose = (table) => (table.planned === undefined ? whose(table) : 'as the protocol says');

/** An effect on the liver signal is a planted problem; the others are not. */
export const isLiver = (row) => row.effect_on === 'liver';

const nameOf = (value) => textOf(value) || '(no name)';
const wordsOf = (value) => (['string', 'number'].includes(typeof value) ? textOf(value) : '');
const changesNothing = (row) => (row.effect_times ?? 1) === 1 && (row.effect_add ?? 0) === 0;

/** What a row sets apart at a site: a factor of 1 is as every site. */
export const isOrdinary = (row, table) =>
  columnsOf(table).every((column) => !siteFactor(column) || (row[column.name] ?? 1) === 1);

function siteDeviation({ about, rows }, table) {
  const factors = columnsOf(table).flatMap((column) =>
    rows
      .filter((row) => siteFactor(column) && (row[column.name] ?? 1) !== 1)
      .map((row) => ({ name: column.name, value: row[column.name] }))
  );
  if (!factors.length) return null;
  const others = columnsOf(table).slice(1);
  return {
    id: `site:${about}`,
    site: about,
    place: `site:${about}`,
    title: `Site ${about ?? '(no number)'}: ${flagSaid(factors)}`,
    now: `${rows.map((row) => rowSaid(row, others)).join('. ')}.`,
    was: 'Was a site like the others.',
    factors
  };
}

/** An arm counts once in Conduct, and once more in Findings for what is planted there. */
function armDeviations({ about, rows }) {
  const effects = rows.filter((row) => !changesNothing(row));
  const open = effects.filter((row) => !isLiver(row));
  const place = open.every((row) => row.effect_on === 'score') ? 'score' : 'effects';
  const deviation = (found, more) =>
    found.length > 0 && {
      title: `${nameOf(about)}: ${found.map(effectSaid).join(', ')}`,
      now: '',
      was: 'Was no different from the other arms, the simulator’s default.',
      ...more
    };
  return [
    deviation(open, { id: `arm:${about}`, planted: false, place }),
    deviation(effects.filter(isLiver), { id: `liver:${about}`, planted: true, place: 'liver' })
  ];
}

const scoreDeviation = ({ about, rows }, table) => ({
  id: `score:${about}`,
  place: 'score',
  title: `${nameOf(about)} is simulated`,
  now: `${rows.map((row) => rowSaid(row, columnsOf(table).slice(1))).join('. ')}.`,
  was: 'Was not simulated, the simulator’s default.'
});

/** The most values a changed row names. */
const NAMED = 5;
const listed = (texts) =>
  texts.length > NAMED
    ? `${texts.slice(0, NAMED).join(', ')} and ${numberSaid(texts.length - NAMED)} more`
    : texts.join(', ');

/** What a row is now and what it was, column by column; of several rows, those that came and went. */
function changeSaid({ rows, before }, table) {
  const from = tableWhose(table);
  if (!rows.length) return `taken out in this study. Was in the table, ${from}.`;
  if (!before.length) {
    return `${some(rows.length, 'row')} set in this study. Was not in the table, ${from}.`;
  }
  const others = columnsOf(table).filter(({ name }) => name !== keyOf(table));
  if (rows.length === 1 && before.length === 1) {
    const changed = others.filter(
      (column) => cellOf(rows[0], column) !== cellOf(before[0], column)
    );
    const labels = changed.map(({ name, label }) => lower(label ?? name));
    const values = ([row]) => changed.map((column) => said(column, cellOf(row, column)));
    const now = values(rows).map((value, at) => `${labels[at]} ${value}`);
    const was = values(before).map((value, at) => (at ? `${labels[at]} ${value}` : value));
    return `${now.join(', ')}. Was ${was.join(', ')}, ${from}.`;
  }
  const texts = (list) =>
    list.map((row) => others.map((column) => said(column, row[column.name])).join(' '));
  const [now, was] = [texts(rows), texts(before)];
  const without = (list, other) => {
    const known = new Set(other);
    return list.filter((text) => !known.has(text));
  };
  const parts = [
    ['added', without(now, was)],
    ['taken out', without(was, now)]
  ].filter(([, texts_]) => texts_.length);
  if (!parts.length) return 'the same rows, in another order or number.';
  const said_ = parts.map(([word, texts_]) => `${word} ${listed(texts_)}`).join('; ');
  return `${said_}. The rest is ${from}.`;
}

const rowDeviation = (change, table) => ({
  // A visit is one thing, whichever of its tables was changed.
  id: `${/_visit$|^visit_name$/.test(keyOf(table)) ? 'visit' : table.name}:${change.about}`,
  place: table.place,
  title: nameOf(change.about),
  now: `${table.label ?? table.name}: ${changeSaid(change, table)}`,
  was: '',
  // A row that is not in the file has no line to mark but its table's.
  ...(!change.rows.length && { marks: [table.name] })
});

const OF_TABLE = { site_traits: siteDeviation, arm_effects: armDeviations, scores: scoreDeviation };
function tableDeviations(table) {
  const found = changedIn(table)
    .flatMap((change) => {
      // Which of the simulator's rows made room for this one is not known: all come back.
      const whole = isOwn(table) && table.startRows.length > 0;
      const backs = [{ name: table.name, ...(!whole && { about: change.about }) }];
      return [(OF_TABLE[table.name] ?? rowDeviation)(change, table)]
        .flat()
        .map((one) => one && { marks: [`${table.name}:${change.about}`], backs, ...one });
    })
    .filter(Boolean);
  if (isOwn(table) || !isRenumbered(table)) return found;
  return [
    ...found,
    {
      id: `rows:${table.name}`,
      place: table.place,
      title: `${table.label ?? table.name}: rows in another order or with other numbers`,
      now: '',
      was: `Was ${tableWhose(table)}.`,
      backs: [{ name: table.name }]
    }
  ];
}

/** What a setting is when a study file does not set it, and whose that is. */
function basisSaid(row) {
  if (row.planned !== undefined) return `${said(row, row.planned)}, as the protocol says`;
  if (row.sized) {
    return row.start === null
      ? 'not given, and no number reaches the size planned'
      : `${said(row, row.start)}, enough to reach the size planned`;
  }
  return `${said(row, row.start)}, ${whose(row)}`;
}
const MUST_MEET = ' The protocol says every criterion must be met.';

/**
 * The sites that a study keeps from the simulator's pick: a site with a row is
 * not picked, also when it differs in nothing. That and the pick are one choice.
 */
function withKept(deviation, table) {
  const kept = table.rows.filter((row) => isOrdinary(row, table));
  if (!kept.length) return deviation;
  const sites = listed(kept.map((row) => `Site ${row.trait_site ?? '(no number)'}`));
  return {
    ...deviation,
    now: `Not to be picked: ${sites}.`,
    marks: ['outliers', ...kept.map((row) => `site_traits:${row.trait_site}`)],
    backs: [...deviation.backs, { name: 'site_traits', goes: (row) => isOrdinary(row, table) }]
  };
}

const settingDeviation = (row, setLength) => ({
  id: row.name,
  place: row.place,
  title: `${row.label ?? row.name}: ${said(row, row.value)}`,
  now: '',
  // What "Go back" takes out of the file.
  backs: (setLength ? ['months', 'study_end'] : [row.name]).map((name) => ({ name })),
  ...(setLength
    ? {
        was: 'Ran to the last visit, the simulator’s default with a protocol.',
        marks: ['months', 'study_end']
      }
    : { was: `Was ${basisSaid(row)}.${row.mustMeet ? MUST_MEET : ''}` })
});

/** Where the value of a setting or a table comes from, when it is no planned deviation. */
export function sourceSaid(row) {
  if (row.name === 'study_id') return OWN_SAID;
  const more = row.mustMeet ? MUST_MEET : '';
  if (row.from === 'default') return `${upper(whose(row))}.${more}`;
  if (row.from !== 'study file') return `${FROM[row.from]}${more}`;
  if (row.picked && row.rows.length) {
    return 'Set in this study: the simulator does not pick these sites. Counted with those it picks.';
  }
  if (row.departs && row.kind === 'table') {
    return 'Set in this study. It changes nothing. Not counted as a planned deviation.';
  }
  if (row.departs) {
    const why = row.mustMeet ? `${MUST_MEET} So this is no planned deviation.` : '';
    return `Set in this study. Was ${basisSaid(row)}.${OWN.includes(row.name) ? ` ${OWN_SAID}` : why}`;
  }
  const same = row.sized ? 'the size planned asks for' : whose(row);
  return `Set in this study, same as ${row.planned === undefined ? same : 'the protocol says'}.${more}`;
}

/** Whether a setting was set on purpose to something else. */
function differs(row, setLength) {
  if (OWN.includes(row.name)) return false;
  // A protocol's criteria are there to be met.
  if (row.mustMeet && row.value === 0) return false;
  // How long the study is and what ends it are one choice, counted once. Where
  // the file sets both, neither departs: without one of them the other holds.
  if (setLength && ['months', 'study_end'].includes(row.name)) return row.name === 'months';
  return Boolean(row.departs);
}

/** Changes of one thing, put together: one visit counts once. */
function oneOfEach(deviations) {
  const seen = new Map();
  for (const one of deviations) {
    const same = seen.get(one.id);
    if (same) {
      same.now = `${same.now} ${one.now}`;
      same.marks.push(...one.marks);
      same.backs.push(...one.backs);
    } else seen.set(one.id, one);
  }
  // The tables of the visits name the same visits: where one goes back whole, all do.
  const visits = [...seen.values()].filter(({ id }) => id.startsWith('visit:'));
  const backs = visits.flatMap((one) => one.backs);
  if (backs.some((back) => !Object.hasOwn(back, 'about'))) {
    const names = [...new Set(backs.map(({ name }) => name))];
    for (const one of visits) one.backs = names.map((name) => ({ name }));
  }
  return [...seen.values()];
}

/** The place in the drawing that shows a setting, or one of its own. */
const placeOf = (row) =>
  Object.keys(PLACES).find(
    (id) =>
      PLACES[id].settings.includes(row.name) &&
      (row.name !== 'lab_high_grade_rate' || row.planted === (id === 'labs'))
  ) ?? `setting:${row.name}`;

/**
 * Read a study for the panel.
 * @param {Object} document A study.yaml, already read.
 * @param {?Object} given The protocol it follows, in study.builder's own shape.
 * @returns {Object} Every setting with its section and place, the deviations, and the protocol. Throws a sentence for a file or a protocol that cannot be used.
 */
export function readStudy(document, given = null) {
  const file = document?.protocol?.file;
  const source = given ?? (typeof file === 'object' ? file : null);
  if (!source && typeof file === 'string') {
    throw new Error(
      `This study follows a protocol, ${textOf(file).slice(0, 200)}, which was not given with it.`
    );
  }
  const protocol = source ? readProtocol(source) : null;
  const { inclusion = [], exclusion = [] } = protocol?.eligibility ?? {};
  const rows = settingsIn(
    source ? { ...document, protocol: { ...document.protocol, file: source } } : document
  );
  const find = (name) => rows.find((row) => row.name === name);
  const settings = rows.map((row) => {
    const planted = isPlanted(row);
    const placed = {
      ...row,
      planted,
      section: planted ? 'findings' : row.group,
      // The number screened that sim.data works out, and the share it has no planned value for.
      sized: row.name === 'n_participants' && Boolean(protocol) && find('n_planned').value > 0,
      mustMeet: row.name === 'ie_violation_rate' && inclusion.length + exclusion.length > 0,
      // The simulator picks sites, but none that has a row.
      picked: row.name === 'site_traits' && find('outliers').value !== 'none'
    };
    return { ...placed, place: placeOf(placed) };
  });
  // With a protocol a study runs to the last visit, unless it is given a length.
  const setLength = Boolean(protocol) && find('study_end').value === 'months';
  const deviations = settings.flatMap((row) => {
    let found = [];
    if (row.kind === 'table') found = row.departs ? tableDeviations(row) : [];
    else if (differs(row, setLength)) {
      const one = settingDeviation(row, setLength && row.name === 'months');
      found = [row.name === 'outliers' ? withKept(one, find('site_traits')) : one];
    }
    return found.map((one) => {
      const planted = one.planted ?? row.planted;
      return { marks: [row.name], ...one, planted, section: planted ? 'findings' : row.section };
    });
  });
  return { document, protocol, settings, deviations: oneOfEach(deviations) };
}

/** The deviations that each setting or table has a part in, by its name. */
function bySetting(deviations) {
  const found = new Map();
  for (const one of deviations) {
    for (const name of new Set(one.marks.map((mark) => mark.split(':')[0]))) {
      if (found.has(name)) found.get(name).push(one);
      else found.set(name, [one]);
    }
  }
  return found;
}

const countOf = (deviations) =>
  Object.fromEntries(
    ['protocol', 'conduct', 'findings'].map((section) => [
      section,
      deviations.filter((one) => one.section === section).length
    ])
  );

/** An arm's effects without what is planted; with none left, as if nothing was set. */
function openEffects(row) {
  const rows = row.rows.filter((one) => !isLiver(one));
  if (rows.length === row.rows.length) return row;
  const none = rows.length ? {} : { from: 'default', departs: null };
  // Where each stands in the file's own table, which has the planted ones too.
  const at = rows.map((one) => row.rows.indexOf(one));
  return { ...row, rows, at, value: rows.length, ...none };
}

/** The settings and tables that may be seen: while covered, without what is planted. */
export const seenOf = ({ settings }, shown) =>
  shown
    ? settings
    : settings
        .filter((row) => !isCovered(row))
        .map((row) => (row.name === 'arm_effects' ? openEffects(row) : row));

/**
 * What a screen may show of a study.
 * @param {Object} study What `readStudy` returned.
 * @param {boolean} shown Whether the planted problems are open.
 * @returns {Object} The settings and deviations that may be seen, the count by section, and what the drawing needs.
 */
export function viewOf(study, shown) {
  const { protocol } = study;
  // sim.data never looks into this part, so anything may stand in it.
  const about = study.document.study ?? {};
  const settings = seenOf(study, shown);
  const deviations = study.deviations.filter((one) => shown || !one.planted);
  const named = Object.fromEntries(settings.map((row) => [row.name, row]));
  const arms = armsOf(named.arms.rows);
  const effects = named.arm_effects.rows.filter((row) => !changesNothing(row));
  const { inclusion = [], exclusion = [] } = protocol?.eligibility ?? {};
  return {
    shown,
    protocol,
    settings,
    named,
    deviations,
    bySetting: bySetting(deviations),
    /** Of the whole study: the number of the planted problems is told while they are covered. */
    counts: countOf(study.deviations),
    arms,
    effects,
    plan: planOf(named),
    people: peopleOf(named, arms, effects),
    sites: new Map(deviations.filter((one) => one.factors).map((one) => [one.site, one])),
    title: [protocol?.acronym, about.acronym, about.title, study.document.id]
      .map(wordsOf)
      .find(Boolean),
    seed: textOf(study.document.seed),
    record: [
      phaseSaid(named.phase.value),
      textOf(named.indication.value || named.therapeutic_area.value),
      textOf(protocol?.design?.blinding).replace(/ Study$/, '')
    ].filter(Boolean),
    criteria: { inclusion, exclusion, age: ageSaid(protocol?.age) }
  };
}

/** The arms; a first word that several share is left out of the short name. */
function armsOf(rows) {
  const names = rows.map((arm) => nameOf(arm.arm_name));
  const first = names.map((name) => name.split(' ')[0]);
  return rows.map((arm, at) => {
    const rest = names[at].slice(first[at].length + 1);
    const shared = first.indexOf(first[at]) !== first.lastIndexOf(first[at]);
    return {
      key: arm.arm_name,
      name: names[at],
      short: shared && rest.length > 3 ? upper(rest) : names[at],
      weight: arm.arm_weight > 0 ? arm.arm_weight : 1
    };
  });
}

/** The forms of a visit that check something, as the drawing names them. */
const CHECKS = { VS: 'Vital signs', LB: 'Labs', PK: 'Drug levels', RS: 'Tumor scans' };

/** The visits by day, and what is done at each. */
function planOf(named) {
  const gap = named.visit_gap_days.value;
  const visits = named.visit_plan.rows
    .map((row) => ({
      key: row.visit_name,
      name: textOf(row.visit_name),
      // A screening visit of a plan by gaps has no day of its own.
      day: row.visit_day ?? (row.visit_gaps === null ? -14 : row.visit_gaps * gap + 1),
      dated: (row.visit_day ?? row.visit_gaps) !== null,
      early: Math.max(0, row.visit_before ?? 0),
      late: Math.max(0, row.visit_after ?? 0),
      ends: row.ends_treatment === true
    }))
    .sort((a, b) => a.day - b.day);
  const last = Math.max(2, visits.at(-1)?.day ?? 2);
  const at = (rows, key) => new Set(rows.map((row) => row[key]));
  const forms = groupsOf(named.visit_forms.rows, 'form');
  const checks = Object.entries(CHECKS)
    .filter(([form]) => forms.has(form))
    .map(([form, label]) => ({ label, at: at(forms.get(form), 'form_visit') }));
  if (named.visit_ecgs.rows.length) {
    checks.push({ label: 'ECG', at: at(named.visit_ecgs.rows, 'ecg_visit') });
  }
  const made = named.scores.rows;
  const asked = [...groupsOf(named.visit_scores.rows, 'score_name')].map(([name, rows]) => ({
    name,
    label: nameOf(name),
    at: at(rows, 'score_visit'),
    made: made.find((row) => row.score_name === name)
  }));
  // The protocol's order, but for a score that only says who may take part.
  const treated = new Set(visits.filter((visit) => visit.day > 1).map((visit) => visit.key));
  const followed = (score) => [...score.at].some((visit) => treated.has(visit));
  const left = asked.filter((score) => !score.made);
  // With no visits listed for any score, sim.data measures each at every visit.
  const everywhere = asked.length ? [] : made;
  const scores = [
    ...asked.filter((score) => score.made),
    ...everywhere.map((row) => ({
      name: row.score_name,
      label: nameOf(row.score_name),
      at: new Set(visits.map((visit) => visit.key)),
      made: row
    })),
    ...left.filter(followed),
    ...left.filter((score) => !followed(score))
  ];
  return {
    visits,
    first: Math.min(-1, visits[0]?.day ?? -1),
    last,
    end: Math.max(2, Math.min(last, visits.find((visit) => visit.ends)?.day ?? last)),
    checks,
    scores
  };
}

/** How many are enrolled and how many finish, on average. */
function peopleOf(named, arms, effects) {
  const value = (name) => named[name].value;
  const enrolled = value('n_participants') * (1 - value('screen_fail_rate'));
  const all = arms.reduce((sum, arm) => sum + arm.weight, 0) || 1;
  const gone = (arm) => {
    const effect = effects.find((row) => row.effect_on === 'dropout' && row.effect_arm === arm.key);
    return Math.min(1, value('death_rate') + value('dropout_rate') * (effect?.effect_times ?? 1));
  };
  const leaving = (arms.length ? arms : [{ weight: 1 }]).reduce(
    (sum, arm) => sum + (arm.weight / all) * gone(arm),
    0
  );
  const planned = value('n_planned');
  return {
    screened: value('n_participants'),
    enrolled,
    finish: enrolled * (1 - leaving),
    planned,
    short: planned ? Math.max(0, Math.round(planned - enrolled)) : 0
  };
}

/** `4 planned deviations`. */
export const deviationsSaid = (count) =>
  count ? some(count, 'planned deviation') : 'No planned deviations';
/** What is said of the first section, and of where its values come from. */
export const protocolSaid = ({ protocol }) =>
  protocol
    ? { says: 'What the protocol says', status: 'From the protocol' }
    : { says: 'No protocol is given', status: 'The simulator’s own' };
/** All that is said of the planted problems while they are covered. */
export const plantedSaid = (count) =>
  count
    ? `${numberSaid(count)} ${count === 1 ? 'problem is' : 'problems are'} planted`
    : 'No problems are planted beyond the simulator’s defaults';
