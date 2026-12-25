// A study.yaml, from what the form holds: one file that says what a study is,
// for the packages that read it. study.portfolio owns its layout
// (`study.portfolio/study/1`); sim.data reads its id, seed, protocol, conduct
// and findings. study.builder writes the file and does not read it: the
// studies built here are gsm.datasim's, made from the settings themselves.
//
// The two simulators are not asked for the same things. A setting is written
// only when sim.data has one that means the same, under sim.data's own name
// (`COUNTERPARTS` goes through them one by one). The others are left out and
// named, and nothing is made up in their place: where a line is missing,
// sim.data uses its own value.
//
//   studyPartsOf(settings)   the parts of the file, and what was left out
//   studyYamlOf(settings)    the same, with its text and the files to save
//   yamlOf(parts, comments)  the writer

import { PHASES, readEfficacy, readSettings } from './core.js';
import { StudyBuilderError } from './build.js';
import { efficacyOf, readProtocol } from './protocol.js';
import { assumptionsOfArgs } from './saved.js';

/** The layout of the file, as study.portfolio names it. */
export const STUDY_YAML_FORMAT = 'study.portfolio/study/1';

/**
 * Every setting of the form beside sim.data's. `match` is `same` (written),
 * `close` (a setting much like it that means something else: left out) or
 * `none` (left out). `to` is where it is written, or the setting that is
 * close; `why` says what is not the same, or what to know of one that is.
 */
export const COUNTERPARTS = Object.freeze(
  [
    {
      setting: 'name',
      label: 'the name',
      match: 'same',
      to: 'id, and study.title with no protocol',
      why: 'The id is the name in lower case, with a hyphen for anything but a letter or a digit.'
    },
    {
      setting: 'phase',
      label: 'the phase',
      match: 'same',
      to: 'study.phase, and protocol.phase where no protocol file says it',
      why: 'The phase on the study record. In sim.data it is a label; here it also shapes the results a little.'
    },
    {
      setting: 'area',
      label: 'the therapeutic area',
      match: 'same',
      to: 'study.area and protocol.therapeutic_area, with no protocol',
      why: 'A label in sim.data, as the phase is. With a protocol, only the area the protocol names is written: the form offers three, and one is always chosen.'
    },
    {
      setting: 'participants',
      label: 'the participants',
      match: 'same',
      to: 'conduct.n_participants',
      why: 'Both count the participants screened; about three in four are enrolled.'
    },
    { setting: 'sites', label: 'the sites', match: 'same', to: 'conduct.n_sites', why: '' },
    {
      setting: 'months',
      label: 'the months',
      match: 'same',
      to: 'conduct.months, with conduct.start_dt',
      why: 'The form has no start date. Every study built here counts its months from January 2012, so that is written: the snapshot dates need it.'
    },
    {
      setting: 'seed',
      label: 'the seed',
      match: 'same',
      to: 'seed',
      why: 'The file needs one, so one is drawn, and said, when the form has none. The same seed does not give the same rows in the two simulators.'
    },
    {
      setting: 'snapshots',
      label: 'the snapshots kept',
      match: 'same',
      to: 'build.snapshots',
      why: 'The last day of each month, or of the last month alone.'
    },
    {
      setting: 'protocol',
      label: 'the protocol',
      match: 'same',
      to: 'protocol.file, and the facts study holds',
      why: 'A file beside study.yaml. Its visits, arms and tests are not copied out of it.'
    },
    {
      setting: 'assumptions.dropout',
      label: 'the share who leave early',
      match: 'same',
      to: 'conduct.dropout_rate',
      why: 'Always written, as the form shows it. It starts at 0: nobody leaves early. With no line, sim.data would use its own share.'
    },
    {
      setting: 'efficacy',
      label: 'the efficacy score',
      match: 'same',
      to: 'conduct.scores and conduct.arm_effects',
      why: 'Written when its numbers were changed from the ones the form starts with, and sim.data would measure it at the same visits.'
    },
    {
      setting: 'efficacy.better',
      label: 'whether a lower or a higher score is better',
      match: 'none',
      to: '',
      why: 'It changes how a result is read here, and no row.'
    },
    {
      setting: 'outliers',
      label: 'outliers',
      match: 'close',
      to: 'conduct.outliers',
      why: 'Here it is how often odd values turn up at any site. In sim.data it is how many sites are made to stand out.'
    },
    {
      setting: 'assumptions.eventRatio',
      label: 'drug-type adverse events',
      match: 'close',
      to: 'conduct.arm_effects on ae',
      why: 'Here it changes which events an active arm has, not how many. In sim.data it changes how many.'
    },
    {
      setting: 'assumptions.dropoutByArm',
      label: 'a share who leave early for one arm',
      match: 'close',
      to: 'conduct.arm_effects on dropout',
      why: 'A share here; in sim.data, times the study’s own share. The form has no field for it: only a settings file can hold it.'
    },
    {
      setting: 'domains',
      label: 'raw domains',
      match: 'close',
      to: 'protocol.visit_ecgs, for ECGs alone',
      why: 'What is ticked here has no say in sim.data. It makes its raw tables itself, and ECGs only at the visits a protocol or visit_ecgs gives them; the form names no visits.'
    },
    {
      setting: 'layers',
      label: 'layers',
      match: 'none',
      to: '',
      why: 'sim.data makes raw tables alone; what is built from them is for the package that builds them.'
    }
  ].map((one) => Object.freeze(one))
);

const isText = (value) => typeof value === 'string' && value.trim() !== '';

/** The longest id made from a name: a folder and files are named by it. */
const ID_LIMIT = 60;

/**
 * A study's id from its name, by the layout's rule: lower-case letters, digits
 * and hyphens, starting with a letter or a digit.
 * @param {string} name The name.
 * @returns {{id: string, said: string}} The id, and what was changed, in a sentence: empty when nothing was.
 */
export function idOf(name) {
  const given = String(name ?? '').trim();
  const made = given
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-/, '');
  const id = made.slice(0, ID_LIMIT).replace(/-$/, '');
  if (!id) {
    return {
      id: 'study',
      said: 'Its id is study: the name has no letter from a to z and no digit, which are all an id may hold.'
    };
  }
  if (id === given) return { id, said: '' };
  return {
    id,
    said: `Its id is ${id}: the name in lower-case letters, digits and hyphens${made.length > ID_LIMIT ? `, cut at ${ID_LIMIT} characters` : ''}.`
  };
}

/** gsm.datasim's own first month: January of this year. */
const FIRST_YEAR = 2012;
/** The day sim.data is to count a study's months from. */
const FIRST_DAY = `${FIRST_YEAR}-01-01`;

const twoDigits = (number) => String(number).padStart(2, '0');

/**
 * The dates a study built here is cut at: gsm.datasim makes a snapshot on the
 * last day of each month, from January 2012.
 * @param {number} months The study's months.
 * @param {boolean} [every] Every month's date, or the last one alone.
 * @returns {string[]} The dates, earliest first.
 */
export function snapshotDates(months, every = true) {
  const ends = Array.from({ length: months }, (_, at) => {
    const end = new Date(Date.UTC(FIRST_YEAR, at + 1, 0));
    return `${end.getUTCFullYear()}-${twoDigits(end.getUTCMonth() + 1)}-${twoDigits(end.getUTCDate())}`;
  });
  return every ? ends : ends.slice(-1);
}
/**
 * Whether sim.data takes an activity of this name, with no domain of its own,
 * for a score. It goes by the words of the name, and these are the ones it
 * looks for. A score by any other name is left out: sim.data would refuse the
 * study, or measure it at every visit.
 */
function isScore(name) {
  const said = ` ${name.toLowerCase().replace(/[^a-z0-9+]+/g, ' ')} `;
  return (
    !/ (ecg|ekg|electrocardiogram)s? /.test(said) &&
    / (adas|cibic\+?|cibis|dad|npi|mmse|moca|cdr|hachinski|madrs|hamd|panss|updrs|edss|womac|haq|phq|sf 36|eq 5d|(questionnaire|scale|score|survey)s?|inventory|inventories) /.test(
      said
    )
  );
}

/** The largest number sim.data takes in a score. */
const SCORE_LIMIT = 1000000;

/**
 * An efficacy score as sim.data takes one, or why it is left out.
 * @param {Object} given The form's score.
 * @param {Object} protocol The protocol, read.
 * @returns {{conduct: Object, why: string}} The settings, and why there are none.
 */
function scoreParts(given, protocol) {
  const out = (why) => ({ conduct: {}, why });
  const { efficacy } = readEfficacy(given, protocol);
  const numbers = ({ baseline, sd, change, min, max, effects }) =>
    JSON.stringify([baseline, sd, change, min, max, Object.values(effects)]);
  const start = efficacyOf(protocol);
  if (start && numbers(readEfficacy(start, protocol).efficacy) === numbers(efficacy)) {
    return out('its numbers are the ones the form starts with, and nobody chose them');
  }
  const { name, baseline, sd, change, min, max, effects } = efficacy;
  const at = new Set(
    protocol.activities
      .filter((activity) => activity.name === name && !activity.domain)
      .map((activity) => activity.id)
  );
  const visits = protocol.visits
    .filter((visit) => protocol.schedule[visit.id].some((id) => at.has(id)))
    .map((visit) => visit.name);
  if (
    !isScore(name) ||
    JSON.stringify(visits) !== JSON.stringify(efficacy.visits) ||
    protocol.activities.some((activity) => activity.name === name && activity.domain)
  ) {
    return out('sim.data would not measure a score of that name at those visits');
  }
  if ([baseline, sd, change, min, max, ...Object.values(effects)].some(beyond)) {
    return out('sim.data takes numbers up to 1,000,000 in a score');
  }
  if (baseline < min || baseline > max || !Number.isInteger(min) || !Number.isInteger(max)) {
    return out(
      'sim.data needs whole numbers for the lowest and the highest score, and the baseline mean between them'
    );
  }
  const differ = Object.entries(effects).filter(([, effect]) => effect !== 0);
  return {
    why: '',
    conduct: {
      scores: [
        {
          score_name: name,
          score_base: baseline,
          score_sd: sd,
          score_change: change,
          score_min: min,
          score_max: max
        }
      ],
      ...(differ.length
        ? {
            arm_effects: differ.map(([arm, effect]) => ({
              effect_arm: arm,
              effect_on: 'score',
              effect_of: name,
              effect_add: effect
            }))
          }
        : {})
    }
  };
}
const beyond = (number) => Math.abs(number) > SCORE_LIMIT;

/** Said after saving a file that holds conduct.scores or conduct.arm_effects. */
export const NEEDS_SCORES_NOTE =
  'This file holds an efficacy score, so it needs sim.data 0.7.0 or later to run; an earlier sim.data refuses it.';
/** Said after saving a protocol that has no arms. */
export const NO_ARMS_NOTE =
  'This protocol has no arms, and sim.data needs at least one arm to run it.';

/** A whole number to seed a study with, for a form that has none. */
const drawnSeed = (random) => 1 + Math.floor(random() * 999999);

/**
 * The parts of a study.yaml, from the form's settings.
 * @param {Object} settings As `readSettings` takes them, and as the form holds them: a field nobody filled in is not taken for one.
 * @param {{random?: () => number}} [options] What draws a seed when the form has none; used by the tests.
 * @returns {{id: string, parts: Object, protocol: ?Object, left: Array<{setting: string, label: string, why: string}>, notes: string[]}} The file's parts, in its order; the protocol it points to; the settings left out, each with why; and what else to know, a sentence each. Throws a StudyBuilderError when the settings would not build.
 */
export function studyPartsOf(settings, { random = Math.random } = {}) {
  const held = settings || {};
  const read = readSettings(held);
  if (!read.args) {
    throw new StudyBuilderError(
      `These settings cannot be used. ${read.problems.join(' ')}`,
      read.problems
    );
  }
  const { args } = read;
  const notes = [];
  const left = [];
  const leave = (setting, why = '') => {
    const { label, why: known } = COUNTERPARTS.find((one) => one.setting === setting);
    left.push({ setting, label, why: why || known });
  };

  const { id, said } = idOf(args.study_name);
  if (said) notes.push(said);
  let { seed } = args;
  if (seed === undefined) {
    seed = drawnSeed(random);
    notes.push(`The form has no seed and the file needs one, so ${seed} was drawn.`);
  }

  const protocol = args.protocol ? readProtocol(held.protocol) : null;
  const facts = protocol || {};
  const phase = PHASES.find((one) => one.id === args.phase);
  const ownArea = protocol ? '' : args.therapeutic_area;
  const study = {
    title: facts.title || facts.short_title || args.study_name,
    acronym: facts.acronym,
    phase: phase.label,
    area: facts.therapeutic_area || ownArea,
    product: facts.product,
    indication: facts.indication
  };
  // The area chosen in the form gives way to the protocol's, and never unsaid.
  if (protocol && !facts.therapeutic_area) {
    notes.push(
      `The protocol names no therapeutic area, so none is written, and the form’s, ${args.therapeutic_area}, is left out.`
    );
  } else if (protocol && facts.therapeutic_area !== args.therapeutic_area) {
    notes.push(
      `The therapeutic area is the protocol’s, and not the form’s, ${args.therapeutic_area}.`
    );
  }
  // The protocol file says the phase, unless the form says another.
  const saysPhase = protocol && protocol.phase === args.phase;
  if (protocol && protocol.phase && !saysPhase) {
    notes.push(`The phase is the form’s, ${phase.label}, and not the protocol’s.`);
  }

  notes.push(`It starts on ${FIRST_DAY}, as every study built here does.`);
  notes.push(
    'Its treatment codes are held: study.portfolio hides which arm each participant is on.'
  );

  // As a study built here has them: nothing typed is a share of 0, not no share.
  const { dropout = 0, dropoutByArm } = assumptionsOfArgs(args) || {};
  leave('outliers');
  leave('assumptions.eventRatio');
  if (dropoutByArm) leave('assumptions.dropoutByArm');
  let score = {};
  if (args.efficacy) {
    const made = scoreParts(held.efficacy, protocol);
    leave(made.why ? 'efficacy' : 'efficacy.better', made.why);
    score = made.conduct;
  }
  leave('domains');
  leave('layers');
  if (score.scores || score.arm_effects) notes.push(NEEDS_SCORES_NOTE);
  if (protocol && !protocol.arms.length) notes.push(NO_ARMS_NOTE);

  return {
    id,
    protocol,
    left,
    notes,
    parts: {
      format: STUDY_YAML_FORMAT,
      id,
      origin: 'simulated',
      seed,
      study: Object.fromEntries(Object.entries(study).filter(([, value]) => isText(value))),
      protocol: {
        ...(protocol ? { file: `${id}.protocol.json` } : {}),
        ...(saysPhase ? {} : { phase: args.phase }),
        ...(ownArea ? { therapeutic_area: ownArea } : {})
      },
      conduct: {
        n_participants: args.participants,
        n_sites: args.sites,
        start_dt: FIRST_DAY,
        months: args.months,
        dropout_rate: dropout,
        ...score
      },
      build: {
        snapshots: snapshotDates(args.months, Boolean(args.history)),
        treatment_codes: 'held'
      }
    }
  };
}

/** What the file says of itself, in comments. No text of a study is ever in one. */
const SAID = Object.freeze({
  '': [
    'SIMULATED DATA. One study, for study.portfolio and sim.data to read.',
    'Written by study.builder from its form. The studies study.builder builds',
    'itself are not made from this file yet.'
  ],
  protocol: ["What the protocol says, by sim.data's setting names."],
  conduct: [
    "How the trial goes, by sim.data's setting names. Only what the form holds and",
    'sim.data has too: where a line is missing, sim.data uses its own value.',
    'start_dt: the form has no start date. study.builder counts the months of every',
    'study from January 2012, and the snapshots below are the ends of those months.',
    'There is no findings part: the form holds nothing that means the same there, so',
    "sim.data's own findings settings hold."
  ],
  build: ['When the study is cut, and whether its treatment arms are shown.']
});

/**
 * A study.yaml and what goes with it, from the form's settings.
 * @param {Object} settings As `studyPartsOf` takes them.
 * @param {{random?: () => number}} [options] As `studyPartsOf` takes them.
 * @returns {{id: string, text: string, parts: Object, files: Array<{name: string, text: string}>, left: Object[], notes: string[]}} The file's text and parts; every file to save, study.yaml first and then the protocol it points to, for one folder; what was left out, and what else to know.
 */
export function studyYamlOf(settings, options) {
  const { id, parts, protocol, left, notes } = studyPartsOf(settings, options);
  const text = yamlOf(parts, SAID);
  return {
    id,
    text,
    parts,
    left,
    notes,
    files: [
      { name: 'study.yaml', text },
      ...(protocol
        ? [{ name: parts.protocol.file, text: `${JSON.stringify(protocol, null, 2)}\n` }]
        : [])
    ]
  };
}

// ---- the writer ----
//
// As little of YAML as the file needs: names with values, lists, text, numbers,
// true and false. Read by YAML 1.1 (R's yaml) and by YAML 1.2 it gives the same
// values: a text stands bare only when it is words no version takes for
// anything else, and is in double quotes otherwise.

/** Words, with single marks between them. */
const BARE = /^[A-Za-z][A-Za-z0-9]*(?:[ ._/-][A-Za-z0-9]+)*$/;
/** Words that some version of YAML, or R, reads as something other than text. */
const TAKEN = /^(?:y|n|yes|no|on|off|true|false|null|na|nan|inf|infinity|e-?[0-9]+)$/i;
/** What does not show, or turns the text around it: written by its number. */
const UNSEEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}￾￿]/u;
const SHORT = Object.freeze({ '"': '\\"', '\\': '\\\\', '\n': '\\n', '\r': '\\r', '\t': '\\t' });

const refuse = (sentence) => {
  throw new StudyBuilderError(sentence, [sentence]);
};

function textOf(value, where) {
  if (BARE.test(value) && !TAKEN.test(value)) return value;
  // R cannot hold a NUL, and half of a surrogate pair is no character.
  if (/\0|\p{Cs}/u.test(value)) {
    refuse(`${where} holds a character that study.yaml cannot hold. Take it out and save again.`);
  }
  const written = Array.from(value, (one) => {
    if (SHORT[one]) return SHORT[one];
    if (!UNSEEN.test(one)) return one;
    const code = one.codePointAt(0).toString(16).toUpperCase();
    if (code.length <= 2) return `\\x${code.padStart(2, '0')}`;
    return code.length <= 4 ? `\\u${code.padStart(4, '0')}` : `\\U${code.padStart(8, '0')}`;
  });
  return `"${written.join('')}"`;
}

function numberOf(value, where) {
  const size = Math.abs(value);
  if (!Number.isFinite(value) || size >= 1e21 || (size > 0 && size < 1e-300)) {
    refuse(`${where} is not a number study.yaml can hold.`);
  }
  if (Number.isInteger(value)) {
    // A whole number past R's own is written as one with decimals.
    return `${value}${size > 2147483647 ? '.0' : ''}`;
  }
  // `1.5e-7` is a number to one version and text to another.
  const small = /^(-?)(\d)(?:\.(\d+))?e-(\d+)$/.exec(String(value));
  if (!small) return String(value);
  const [, sign, first, rest = '', places] = small;
  return `${sign}0.${'0'.repeat(Number(places) - 1)}${first}${rest}`;
}

const isMap = (value) =>
  Boolean(value) && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype;

function linesOf(value, where, nameSaid = nameOf) {
  if (typeof value === 'string') return [textOf(value, where)];
  if (typeof value === 'number') return [numberOf(value, where)];
  if (typeof value === 'boolean') return [String(value)];
  if (Array.isArray(value)) {
    if (!value.length) return ['[]'];
    return value.flatMap((one, at) =>
      linesOf(one, `${where}[${at + 1}]`, nameSaid).map(
        (line, row) => `${row ? '  ' : '- '}${line}`
      )
    );
  }
  if (!isMap(value)) refuse(`${where} is not something study.yaml can hold.`);
  const entries = Object.entries(value);
  if (!entries.length) return ['{}'];
  return entries.flatMap(([key, one]) => {
    const name = nameSaid(key);
    const lines = linesOf(one, where ? `${where}.${key}` : key, nameSaid);
    const block = typeof one === 'object' && lines[0] !== '[]' && lines[0] !== '{}';
    return block ? [`${name}:`, ...lines.map((line) => `  ${line}`)] : [`${name}: ${lines[0]}`];
  });
}

/** A name of the file: ours, and one word. */
function nameOf(key) {
  if (/^[A-Za-z][A-Za-z0-9_.]{0,99}$/.test(key) && !TAKEN.test(key)) return key;
  return refuse('A name in study.yaml may hold letters, digits, underscores and dots.');
}

/** Any name, in quotes where it needs them. A longer one is no name to YAML. */
const anyNameOf = (key) => (key.length > 1000 ? nameOf(key) : textOf(key, 'A name in study.yaml'));

/** A comment's lines: ours, plain, and never a line of the file. */
const commentOf = (lines = []) =>
  lines.map((line) =>
    /^[ -~]*$/.test(line)
      ? `# ${line}`.trimEnd()
      : refuse('A comment is one line of plain letters.')
  );

/**
 * Write parts as YAML text.
 * @param {Object} parts Names, each with a text, a number, true or false, a list or more names.
 * @param {Object} [comments] Lines of comment to put before a top-level part, by its name; those for the file itself under `''`.
 * @param {{anyName?: string[]}} [options] The top-level parts whose names are not ours, and may be any text.
 * @returns {string} The text, ending in a line break. Throws a StudyBuilderError, with a sentence, for a value it cannot write so that every reader has it back.
 */
export function yamlOf(parts, comments = {}, { anyName = [] } = {}) {
  if (!isMap(parts)) refuse('study.yaml is a set of names and values.');
  const blocks = Object.entries(parts).map(([key, value]) => {
    const before = commentOf(comments[key]);
    const lines = linesOf({ [key]: value }, '', anyName.includes(key) ? anyNameOf : nameOf);
    const apart = before.length || lines.length > 1;
    return `${apart ? '\n' : ''}${[...before, ...lines].join('\n')}\n`;
  });
  const top = commentOf(comments['']);
  return `${top.length ? `${top.join('\n')}\n\n` : ''}${blocks.join('').replace(/^\n/, '')}`;
}
