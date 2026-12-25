// One line for each place of the drawing, and where its values come from. The
// drawing, the list on a phone and a screen reader say the same.

import {
  FROM,
  PLACES,
  dateSaid,
  effectSaid,
  numberSaid,
  said,
  shareSaid,
  some,
  upper
} from './words.js';

const MISSING = ['burden_missing_rate', 'sdr_missing_rate', 'site_status_missing_rate'];

const people = (count) => (count === 1 ? '1 person' : `${numberSaid(Math.round(count))} people`);
const list = (names, most = 4) =>
  names.length > most
    ? `${names.slice(0, most).join(', ')} and ${names.length - most} more`
    : names.join(', ');

/** `About 300 enrolled`, and how far that is from the size planned. */
export function enrolledSaid({ people: { enrolled, short } }) {
  const said = `About ${numberSaid(Math.round(enrolled))} enrolled`;
  return short ? `${said}, ${numberSaid(short)} short` : said;
}

/**
 * How many sites the simulator picks to stand out: one or three in ten of all,
 * rounded up, out of those the study sets nothing for.
 */
export function pickedOf({ named }) {
  const tenths = { none: 0, few: 1, many: 3 }[named.outliers.value];
  const total = named.n_sites.value;
  const set = new Set(named.site_traits.rows.map((row) => row.trait_site));
  const taken = [...set].filter((site) => site >= 1 && site <= total).length;
  return Math.min(total - taken, Math.ceil((total * tenths) / 10));
}

/**
 * The average of a score that the settings aim for, as sim.data has it: the
 * full change is reached in a straight line on `score_day`, or else on the last
 * day the score is measured, treated or not.
 */
export function aimOf({ effects, plan }, { name, at, made }) {
  const base = made.score_base ?? 0;
  const change = made.score_change ?? 0;
  const days = plan.visits.filter((visit) => at.has(visit.key)).map(({ day }) => day);
  const reached = Math.max(2, made.score_day ?? days.at(-1) ?? plan.end);
  /** What an arm adds. */
  const added = (arm) =>
    effects
      .filter((row) => row.effect_on === 'score' && row.effect_of === name)
      .filter((row) => row.effect_arm === arm)
      .reduce((sum, row) => sum + (row.effect_add ?? 0), 0);
  const meanOn = (day, more) =>
    base + (change + more) * Math.min(1, Math.max(0, (day - 1) / (reached - 1)));
  /** The average at the end of treatment, which is where the lines end. */
  const atEnd = (more) =>
    reached > plan.end ? Number(meanOn(plan.end, more).toPrecision(4)) : base + change + more;
  return { base, days, reached, added, meanOn, atEnd };
}

/** What is said of a site with nothing set for it. */
export const plainSite = ({ named }, site) =>
  named.outliers.value === 'none' || named.site_traits.rows.some((row) => row.trait_site === site)
    ? 'Like the others.'
    : 'Not set to differ; the simulator may pick it.';

/** The share of sites with a record missing: one number, or that there are three. */
export function missingSaid({ named }) {
  const shares = MISSING.map((name) => named[name].value);
  return new Set(shares).size === 1 ? shareSaid(shares[0]) : 'mixed';
}

const SAID = {
  record: (view) => list(view.record),
  amendments: () => 'Switched off',
  planned: ({ people: { planned } }) => (planned ? `${people(planned)} planned` : 'No size given'),
  criteria: ({ criteria: { inclusion, exclusion, age } }) =>
    [some(inclusion.length + exclusion.length, 'criterion'), age && `age ${age}`]
      .filter(Boolean)
      .join(', ')
      .replace('criterions', 'criteria'),
  arms: ({ arms }) => `${some(arms.length, 'arm')}: ${list(arms.map((arm) => arm.short))}`,
  visits: ({ plan }) =>
    `${some(plan.visits.length, 'visit')}, up to day ${numberSaid(plan.visits.at(-1)?.day ?? 0)}`,
  done: ({ plan }) => list([...plan.checks, ...plan.scores].map((row) => row.label)),
  score: ({ named }) =>
    named.scores.rows.length
      ? list(named.scores.rows.map((row) => `${said({}, row.score_name)} is simulated`))
      : 'Not simulated',
  effects: ({ effects, arms }) => {
    const other = effects.filter((row) => !['score', 'liver'].includes(row.effect_on));
    const name = (row) =>
      arms.find((arm) => arm.key === row.effect_arm)?.short ?? said({}, row.effect_arm);
    return other.length ? list(other.map((row) => `${name(row)}: ${effectSaid(row)}`)) : 'Nothing';
  },
  screened: (view) => `${people(view.people.screened)} screened. ${enrolledSaid(view)}`,
  fail: ({ named }) => `${shareSaid(named.screen_fail_rate.value)} fail screening`,
  leave: ({ named }) =>
    `${shareSaid(named.dropout_rate.value)} leave early, ${shareSaid(named.death_rate.value)} die`,
  sites: ({ named }) => some(named.n_sites.value, 'site'),
  calendar: ({ named }) =>
    `Starts ${dateSaid(named.start_dt.value)}, enrolls for ${some(named.enroll_months.value, 'month')}`,
  events: ({ named }) =>
    `${some(named.ae_rate.value, 'adverse event')} in 30 days for each person${named.ae_screen_rate.value ? `, ${numberSaid(named.ae_screen_rate.value)} before the first dose` : ''}`,
  data: ({ named }) => `${some(named.entry_lag_mean.value, 'day')} to enter data`,
  gate: ({ named }) =>
    named.ie_violation_rate.value
      ? `${shareSaid(named.ie_violation_rate.value)} let in against a criterion`
      : 'Everyone enrolled meets every criterion',
  onesite: () => 'Pick a site, and what is wrong there',
  liver: ({ named, effects }) => {
    const arms = effects.filter((row) => row.effect_on === 'liver');
    const share = named.liver_rate.value;
    const by = arms.length ? `, not the same in every arm` : '';
    return share ? `${shareSaid(share)} get a liver signal${by}` : 'No liver signal';
  },
  labs: ({ named }) => `${shareSaid(named.lab_high_grade_rate.value)} of lab results are severe`,
  chance: ({ named }) => upper(said(named.outliers, named.outliers.value)),
  missing: (view) =>
    missingSaid(view) === 'mixed' ? 'Three different shares' : `${missingSaid(view)} of sites`,
  twice: ({ named }) => `${shareSaid(named.conmed_dup_rate.value)} of medication records`
};

/** What a place of the drawing shows now, in one line without its full stop. */
export const summaryOf = (view, place) => SAID[place](view);

/** Whether a place is worth its room: one that is set or can be seen in every study. */
export function isThere(view, place) {
  if (place === 'criteria') return Boolean(view.protocol?.eligibility || view.criteria.age);
  if (place === 'effects') return summaryOf(view, place) !== 'Nothing';
  if (place === 'score') return view.plan.scores.length > 0;
  if (place === 'labs') return view.named.lab_high_grade_rate?.planted === true;
  return view.shown || PLACES[place].section !== 'findings';
}

/**
 * Where a place's values come from.
 * @returns {string} `delta` with a planned deviation, `lock` from the protocol, or '' for the simulator's default.
 */
export function markOf(view, place) {
  if (view.deviations.some((one) => one.place === place)) return 'delta';
  if (['criteria', 'amendments'].includes(place)) return 'lock';
  const settings = PLACES[place].settings.map((name) => view.named[name]);
  return settings.some((row) => row?.from === 'protocol') ? 'lock' : '';
}

/** The settings that a place's line is about, where they are not all of the place's. */
const NAMED = {
  record: ['phase', 'indication', 'therapeutic_area'],
  visits: ['visit_plan'],
  done: ['visit_forms', 'visit_ecgs', 'visit_scores'],
  score: ['scores'],
  leave: ['dropout_rate', 'death_rate'],
  calendar: ['start_dt', 'enroll_months'],
  events: ['ae_rate', 'ae_screen_rate'],
  data: ['entry_lag_mean'],
  liver: ['liver_rate']
};
const SOURCE = { ...FROM, 'study file': 'Set in this study.', 'worked out': 'Worked out.' };
/** Where what a place's line says comes from; nothing where it comes from more than one place. */
function sourceOf(view, place) {
  if (view.deviations.some((one) => one.place === place)) return 'Planned deviation.';
  if (place === 'criteria') return FROM.protocol;
  const rows = (NAMED[place] ?? PLACES[place].settings).map((name) => view.named[name]);
  const from = new Set(rows.filter((row) => row && row.value !== '').map((row) => row.from));
  return from.size === 1 ? SOURCE[[...from][0]] : '';
}
/** A place in words, for one who does not see the drawing. */
export const labelOf = (view, place) =>
  `${PLACES[place].title}: ${summaryOf(view, place)}. ${sourceOf(view, place)}`.trim();
