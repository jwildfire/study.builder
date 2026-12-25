// The panel's words: a value as people read it, and the plain words for the
// places in the drawing. The labels and units of settings are sim.data's.

import { oneLine } from './simdata.js';

export const SECTIONS = Object.freeze([
  { id: 'protocol', number: 1, title: 'Protocol', says: 'What the protocol says' },
  { id: 'conduct', number: 2, title: 'Conduct', says: 'How we assume the trial goes' },
  { id: 'findings', number: 3, title: 'Findings', says: 'Problems planted on purpose' }
]);

/** A browser drops a file that such a frame saves, and tells the page nothing. */
export const LOCKED = 'This page is in a locked frame, and no file can be saved from it.';

/** Where a value that the file does not set comes from, by sim.data's word for it. */
export const FROM = Object.freeze({
  protocol: 'From the protocol.',
  default: 'The simulator’s default.',
  'worked out': 'Worked out from the other settings.'
});

/** A text of a file, on one line and without what turns the text around it. */
export const textOf = (value) =>
  // sim.data's own list lacks the Arabic letter mark.
  oneLine(String(value ?? '').replaceAll('\u061c', ' ')).trim();

/** A name of a file as a sentence or a title has it: one of 10,000 letters is no name to read. */
const NAME = 80;
export function nameSaid(value) {
  const text = textOf(value);
  if (text.length <= NAME) return text;
  // Not half of a letter that is two in a text.
  return `${text.slice(0, NAME - 1).replace(/[\ud800-\udbff]$/, '')}…`;
}

export const numberSaid = (value) =>
  Number(value).toLocaleString('en-US', { maximumFractionDigits: 6 });
export const shareSaid = (value) => `${numberSaid(value * 100)}%`;
export const some = (number, noun) =>
  `${numberSaid(number)} ${noun}${Number(number) === 1 ? '' : 's'}`;
export const upper = (text) => text.charAt(0).toUpperCase() + text.slice(1);
export const lower = (text) => text.charAt(0).toLowerCase() + text.slice(1);
/** A difference with its sign: `+8`, `−3`. */
export const signed = (value) => `${value < 0 ? '−' : '+'}${numberSaid(Math.abs(value))}`;

const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
export function dateSaid(value) {
  const [year, month, day] = String(value).split('-').map(Number);
  return MONTHS[month - 1] ? `${day} ${MONTHS[month - 1]} ${year}` : textOf(value);
}

/** Choices of sim.data's that are not plain words themselves. */
const CHOICES = {
  study_end: { last_visit: 'after the last visit', months: 'after a set length' },
  outliers: {
    none: 'none',
    few: 'few, 1 site in 10, rounded up',
    many: 'many, 3 sites in 10, rounded up'
  },
  n_planned: { 0: 'not given' },
  form: {
    VISIT: 'Visit date (VISIT)',
    DM: 'Demographics (DM)',
    IE: 'Eligibility (IE)',
    VS: 'Vital signs (VS)',
    LB: 'Labs (LB)',
    EX: 'Doses (EX)',
    DS: 'End of the study (DS)',
    PK: 'Drug levels (PK)',
    RS: 'Tumor scans (RS)'
  }
};
/** `P2` as people write it: `Phase 2`. */
export const phaseSaid = (phase) => textOf(phase).replace(/^P([1-4])$/, 'Phase $1');

/**
 * A value in words, by what sim.data says of its setting or column.
 * @param {{name: string, type?: string, unit?: string}} about The setting or the column.
 * @param {*} value The value.
 * @returns {string} Such as `25%`, `12 sites`, `×0.3` or `1 Jan 2024`.
 */
export function said(about, value) {
  if (value === null || value === undefined || value === '') return 'not given';
  const words = CHOICES[about.name];
  if (words && Object.hasOwn(words, value)) return words[value];
  if (about.name === 'phase') return phaseSaid(value);
  if (about.type === 'date') return dateSaid(value);
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  if (typeof value !== 'number') return textOf(value);
  const { unit } = about;
  if (unit === 'share') return shareSaid(value);
  if (unit === 'times') return `×${numberSaid(value)}`;
  if (!unit) return numberSaid(value);
  const one = value === 1 && !unit.startsWith('per ');
  return `${numberSaid(value)} ${one ? unit.replace(/s$/, '') : unit}`;
}

/** The value of a setting, or how many rows a table has. A text of a file stays as it is written. */
export function valueSaid(row) {
  if (row.kind === 'table') return row.rows.length ? some(row.rows.length, 'row') : 'None';
  if (row.value === null) return 'Worked out when the study runs';
  const words = said(row, row.value);
  return typeof row.value === 'string' && words === textOf(row.value) ? words : upper(words);
}

/** What an arm effect is on, in a word or two: `ALT`-like names stay as the file has them. */
export function effectOn({ effect_on: on, effect_of: of }) {
  if (on === 'ae') return of ? nameSaid(of) : 'adverse events';
  if (on === 'dropout') return 'leaving early';
  if (on === 'liver') return 'liver signal';
  return nameSaid(of)
    .replace(/ Interval, Aggregate$/, '')
    .replace(/^ECG Mean Heart Rate$/, 'heart rate');
}
/** An arm effect in words: `adverse events ×2`, `QTcF +8`. */
export const effectSaid = (row) =>
  `${effectOn(row)} ${row.effect_add === null ? `×${numberSaid(row.effect_times ?? 1)}` : signed(row.effect_add)}`;

/** What an empty cell stands for, as sim.data's descriptions of its tables say. */
export const EMPTY = Object.freeze({
  score_base_sd: 'Empty: the same as the spread of the change.',
  score_change: 'Empty: no change.',
  score_day: 'Empty: the last visit that measures the score.',
  score_own: 'Empty: 50%.',
  score_min: 'Empty: no lowest score.',
  score_max: 'Empty: no highest score.',
  score_dec: 'Empty: whole numbers.',
  pd_last_day: 'Empty: to the end of the study.'
});

/** What a higher score means, for the scales whose own scoring is well known. */
const HIGHER = {
  __proto__: null,
  'ADAS-Cog': 'worse',
  'CIBIC+': 'worse',
  'NPI-X': 'worse',
  DAD: 'better',
  MMSE: 'better'
};
/** `higher is worse`, or nothing where it is not known. */
export const directionSaid = (score) => (HIGHER[score] ? `higher is ${HIGHER[score]}` : '');

/** Whether a column of a site's row is a factor: 1 is an ordinary site. */
export const siteFactor = (column) => column.unit === 'times';

/** What a site's factor shows as, on its flag: below 1, then above 1. */
const FLAGS = {
  size: ['smaller', 'larger'],
  ae_factor: ['few events', 'many events'],
  pd_factor: ['few breaks', 'breaks rules'],
  lab_factor: ['few severe', 'severe labs'],
  lag_factor: ['early data', 'late data']
};
/** The same as a sentence says it of a site. */
const SITE_SAYS = {
  size: ['is smaller than the others', 'is larger than the others'],
  ae_factor: ['records too few adverse events', 'records many adverse events'],
  pd_factor: ['breaks the rules less', 'breaks the rules'],
  lab_factor: ['has fewer severe lab results', 'has more severe lab results'],
  lag_factor: ['enters data early', 'enters data late']
};
/** What a site does that the others do not: `Site 7 enters data late: ×5.` */
export const siteSaid = (site, factors) =>
  `Site ${numberSaid(site)} ${factors
    .map(({ name, value }) => `${SITE_SAYS[name][value > 1 ? 1 : 0]}: ×${numberSaid(value)}`)
    .join(', and ')}.`;

/** A site with a problem, in two words. */
export function flagSaid(factors) {
  if (factors.length !== 1) return `${factors.length} problems`;
  const [{ name, value }] = factors;
  return FLAGS[name]?.[value > 1 ? 1 : 0] ?? 'differs';
}

/**
 * The places of the drawing: what each is called, what it says of itself, and
 * the settings it shows. A setting in no place still stands in the list, and
 * opens there by its own name.
 */
export const PLACES = Object.freeze({
  record: {
    section: 'protocol',
    title: 'The study record',
    lead: 'Labels on the study record. They change no numbers.',
    settings: ['study_title', 'phase', 'indication', 'therapeutic_area', 'product', 'study_id']
  },
  amendments: {
    section: 'protocol',
    title: 'Protocol amendments',
    lead: 'Switched off. In a real trial a protocol can be amended while it runs. The simulator always follows the protocol as it was read.',
    settings: []
  },
  planned: {
    section: 'protocol',
    title: 'The size the study aims for',
    lead: 'The dashed line in the drawing marks this number. Conduct decides whether the trial gets there.',
    settings: ['n_planned']
  },
  criteria: {
    section: 'protocol',
    title: 'Who may take part',
    lead: 'Shown so you know the rules. The simulation does not follow these criteria or the planned age: it has general criteria of its own.',
    settings: []
  },
  arms: {
    section: 'protocol',
    title: 'Treatment arms',
    lead: 'Everyone enrolled goes to one of these arms.',
    settings: ['arms']
  },
  visits: {
    section: 'protocol',
    title: 'Visits and their windows',
    lead: 'The bar on a visit is its window: how many days early or late it may be.',
    settings: ['visit_plan', 'visit_gap_days']
  },
  done: {
    section: 'protocol',
    title: 'What is done at each visit',
    lead: 'Filled squares mark what each visit collects. A hollow square is a score that the protocol asks for and this study does not simulate.',
    settings: ['visit_forms', 'visit_ecgs', 'visit_scores', 'lab_tests', 'visit_labs', 'pk_samples']
  },
  score: {
    section: 'conduct',
    title: 'How the scores go',
    lead: 'The lines show the average score the settings aim for, by arm.',
    settings: ['scores', 'arm_effects']
  },
  effects: {
    section: 'conduct',
    title: 'What an arm changes',
    lead: 'How an arm differs from the study’s own rates and averages.',
    settings: ['arm_effects']
  },
  screened: {
    section: 'conduct',
    title: 'People who come in',
    lead: 'The wide end of the stream. Its scale belongs to the size planned: that line stays put, and the stream should reach it where people are enrolled.',
    settings: ['n_participants']
  },
  fail: {
    section: 'conduct',
    title: 'People who fail screening',
    lead: 'The part of the stream that turns away before enrollment.',
    settings: ['screen_fail_rate']
  },
  leave: {
    section: 'conduct',
    title: 'People who leave',
    lead: 'The stream gets thinner as people leave. The hatched part is people who have gone.',
    settings: ['dropout_rate', 'consent_withdrawal_share', 'death_rate', 'anticancer_prob']
  },
  sites: {
    section: 'conduct',
    title: 'Sites',
    lead: 'Where people take part. A problem at one site is planted in Findings.',
    settings: ['n_sites']
  },
  calendar: {
    section: 'conduct',
    title: 'Calendar',
    lead: 'These hold for the whole trial, so they sit in the margin.',
    settings: ['start_dt', 'enroll_months', 'study_end', 'months']
  },
  events: {
    section: 'conduct',
    title: 'Everyday events',
    lead: 'What happens to everybody, at every site. The dots on the stream are adverse events.',
    settings: [
      'ae_rate',
      'ae_screen_rate',
      'conmed_prob',
      'conmed_repeat_prob',
      'pd_rate',
      'lab_high_grade_rate'
    ]
  },
  data: {
    section: 'conduct',
    title: 'Data entry',
    lead: 'How data travels from the sites. A single late site is planted in Findings.',
    settings: ['entry_lag_mean', 'query_rate']
  },
  gate: {
    section: 'findings',
    title: 'Let in against a criterion',
    lead: 'The flag stands at the gate, where people are enrolled.',
    settings: ['ie_violation_rate']
  },
  // On a phone, that has no houses. The drawing has each site by itself.
  onesite: {
    section: 'findings',
    title: 'Problems at one site',
    lead: 'One site can be made to differ from the others.',
    settings: []
  },
  liver: {
    section: 'findings',
    title: 'A liver signal',
    lead: 'It can start at any point after the first dose, so the band covers the whole treatment.',
    settings: ['liver_rate', 'arm_effects']
  },
  labs: {
    section: 'findings',
    title: 'Severe lab results',
    lead: 'They can turn up at any visit that draws labs.',
    settings: ['lab_high_grade_rate']
  },
  chance: {
    section: 'findings',
    title: 'Sites that stand out by chance',
    lead: 'The simulator picks these sites when it runs. The file does not name them, so neither can this drawing. Sites planted by number stay as they are.',
    settings: ['outliers']
  },
  missing: {
    section: 'findings',
    title: 'Missing site records',
    lead: 'Some sites have a record missing in every study, unless it is set to 0.',
    settings: ['burden_missing_rate', 'sdr_missing_rate', 'site_status_missing_rate']
  },
  twice: {
    section: 'findings',
    title: 'Records entered twice',
    lead: 'Copies of a record, as a site makes when it enters a form again.',
    settings: ['conmed_dup_rate']
  }
});
