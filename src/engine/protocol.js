// A protocol, as study.builder reads one: the design of a trial that a build
// follows. For now it is the schedule of activities: the visits, when each is
// planned and with what window, the activities, which activity is at which
// visit, and what an activity collects.
//
//   const protocol = readUsdm(usdmJson);      // a CDISC USDM study definition
//   const study = await buildStudy({ ...protocolSettings(protocol), protocol });
//
// The model here is study.builder's own and is small on purpose. One reader
// fills it from CDISC's Unified Study Definitions Model (USDM), the data form
// of an ICH M11 protocol; nothing else in study.builder knows USDM. M11's own
// technical specification leaves the schedule of activities as a table or an
// image, so there is nothing of it to read there.
//
// What a build does with it: visits, vital signs and labs are made on the
// schedule, and its arms are the study's. Everything else a protocol says is
// kept and shown, and simulates nothing yet: activities of no domain the
// simulator makes, and its `design`: what each arm gets in each epoch, its
// objectives with their endpoints, its estimands and its population; and its
// titles, product, therapeutic area, planned age and eligibility criteria.
//
// The format is written down in protocols/protocol.schema.json.

import {
  SOURCE_LIMIT,
  TEXT_LIMIT,
  attributesOf,
  cut,
  isLonger,
  oneLine,
  plainText,
  tidy
} from './plain.js';

/** The most eligibility criteria of one kind a protocol keeps. */
export const CRITERIA_LIMIT = 1000;

/**
 * The most text read for markup in one file, in characters. CDISC's longest
 * example has 33 thousand in its criteria. A file may point at one long text
 * from many places, so its own size is no bound on the work.
 */
export const READ_LIMIT = 10000000;

/** The most characters of a text that a reference within another text brings. */
const REFERRED_LIMIT = 1000;

/** The protocol document's format, by name and version. */
export const PROTOCOL_FORMAT = 'study.builder/protocol/1';

/** The domains an activity can stand for, each with the words that name it. */
export const ACTIVITY_DOMAINS = Object.freeze([
  Object.freeze({
    id: 'VS',
    label: 'Vital signs',
    words: /vital|blood pressure|temperature|weight|height|pulse|heart rate|respirat/i
  }),
  Object.freeze({
    id: 'LB',
    label: 'Labs',
    words:
      /hematolog|haematolog|chemistry|urinalysis|uninalysis|laborator|\blab\b|\blabs\b|a1c|serolog|coagulation|specimen|blood sample|serum|plasma/i
  }),
  Object.freeze({ id: 'AE', label: 'Adverse events', words: /adverse/i })
]);

/**
 * The protocols that come ready-made: CDISC's five example study definitions,
 * each as the reader makes it (`protocols/<id>.protocol.json`, written by
 * `npm run protocols`).
 */
export const READY_PROTOCOLS = Object.freeze([
  Object.freeze({ id: 'cdisc-pilot', label: 'CDISC pilot protocol' }),
  Object.freeze({ id: 'cdisc-pilot-devices', label: 'CDISC pilot protocol with devices' }),
  Object.freeze({ id: 'alexion-wilsons', label: 'Alexion Wilson’s disease protocol' }),
  Object.freeze({ id: 'lilly-nasal-glucagon', label: 'Lilly nasal glucagon protocol' }),
  Object.freeze({ id: 'observational', label: 'observational study example' })
]);

const isRecord = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const list = (value) => (Array.isArray(value) ? value : []);
const text = (value) => (typeof value === 'string' ? value.trim() : '');
const whole = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.round(number) : null;
};

/** An error whose message is a sentence a page can show. */
export class ProtocolError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ProtocolError';
  }
}

/** The domain an activity stands for, by its name and what it collects; null when the simulator makes none for it. */
export function domainOf(name, collects = []) {
  const said = [name, ...collects].join(' ');
  const found = ACTIVITY_DOMAINS.find((domain) => domain.words.test(said));
  return found ? found.id : null;
}

/**
 * An ISO 8601 duration in whole days: `P2W` is 14, `P3D` is 3, `PT4H` is 0.
 * @param {string} value The duration.
 * @returns {?number} The days, or null when it is not a duration this reads.
 */
export function daysOf(value) {
  const match =
    /^P(?:(\d+(?:\.\d+)?)Y)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)W)?(?:(\d+(?:\.\d+)?)D)?(?:T.*)?$/.exec(
      text(value)
    );
  if (!match || !text(value)) return null;
  const [, years = 0, months = 0, weeks = 0, days = 0] = match;
  return Math.round(Number(years) * 365 + Number(months) * 30 + Number(weeks) * 7 + Number(days));
}

/** A design's text on one line, as typed: plain text, so a `<` stays. */
const words = (value) => oneLine(text(value));

/**
 * A protocol's design, read and written back whole: what the protocol says of
 * arms, epochs, objectives, endpoints, estimands and the population. Nothing
 * here is simulated; it is kept to be shown. Its texts are plain text, as the
 * other fields' are: a `<` stays as typed.
 * @param {*} given A design, as `readUsdm` makes one.
 * @returns {?Object} The design, or null when there is none to keep.
 */
function designOf(given) {
  if (!isRecord(given)) return null;
  const named = (entry) => ({
    name: words(entry && entry.name),
    ...(words(entry && entry.type) ? { type: words(entry.type) } : {}),
    ...(words(entry && entry.about) ? { about: words(entry.about) } : {})
  });
  const arms = list(given.arms)
    .map(named)
    .filter((arm) => arm.name);
  const epochs = list(given.epochs)
    .map(named)
    .filter((epoch) => epoch.name);
  const cells = list(given.cells)
    .map((cell) => ({
      arm: words(cell && cell.arm),
      epoch: words(cell && cell.epoch),
      elements: list(cell && cell.elements)
        .map(named)
        .filter((element) => element.name)
    }))
    .filter(
      (cell) =>
        arms.some((arm) => arm.name === cell.arm) &&
        epochs.some((epoch) => epoch.name === cell.epoch)
    );
  const endpoint = (entry) => ({
    id: words(entry && entry.id),
    level: words(entry && entry.level),
    text: words(entry && entry.text)
  });
  const objectives = list(given.objectives)
    .map((objective) => ({
      level: words(objective && objective.level),
      text: words(objective && objective.text),
      endpoints: list(objective && objective.endpoints)
        .map(endpoint)
        .filter((one) => one.text)
    }))
    .filter((objective) => objective.text);
  const estimands = list(given.estimands).map((estimand) => ({
    name: words(estimand && estimand.name),
    summary: words(estimand && estimand.summary),
    population: words(estimand && estimand.population),
    // The endpoint the estimand is of, by its id among the objectives' endpoints.
    endpoint: words(estimand && estimand.endpoint),
    interventions: list(estimand && estimand.interventions)
      .map(words)
      .filter(Boolean),
    events: list(estimand && estimand.events)
      .map((event) => ({
        text: words(event && event.text),
        strategy: words(event && event.strategy)
      }))
      .filter((event) => event.text || event.strategy)
  }));
  const population = isRecord(given.population) ? given.population : {};
  const design = {
    model: words(given.model),
    blinding: words(given.blinding),
    arms,
    epochs,
    cells,
    objectives,
    estimands,
    population: {
      about: words(population.about),
      completes: whole(population.completes),
      sex: words(population.sex),
      analysis: list(population.analysis).map(words).filter(Boolean)
    }
  };
  const holds =
    cells.length ||
    objectives.length ||
    estimands.length ||
    design.population.about ||
    design.model;
  return holds ? design : null;
}

/**
 * What a protocol's design comes to, counted.
 * @param {Object} protocol The protocol.
 * @returns {?{arms: number, epochs: number, objectives: number, endpoints: number, estimands: number}} The counts, or null when the protocol keeps no design.
 */
export function designSaid(protocol) {
  const design = protocol && protocol.design;
  if (!design) return null;
  return {
    arms: design.arms.length,
    epochs: design.epochs.length,
    objectives: design.objectives.length,
    endpoints: design.objectives.reduce((sum, objective) => sum + objective.endpoints.length, 0),
    estimands: design.estimands.length
  };
}

/** The words by which an endpoint names a domain outright. */
const ENDPOINT_DOMAINS = Object.freeze([
  Object.freeze({ id: 'AE', words: /adverse event|\bTEAEs?\b|\bSAEs?\b/i }),
  Object.freeze({ id: 'VS', words: /vital sign/i }),
  Object.freeze({
    id: 'LB',
    words: /laborator|\blabs?\b|hematolog|haematolog|clinical chemistry|urinalysis/i
  })
]);

/**
 * What the schedule and the simulator have for an endpoint. The protocol does
 * not join an endpoint to an activity, so this goes by words: an activity
 * whose name is in the endpoint's text, or a domain the text names.
 * @param {Object} protocol The protocol.
 * @param {string} said The endpoint's text.
 * @returns {{activity: ?string, visits: number, simulated: boolean}} The activity found, the visits it is scheduled at, and whether its data is simulated.
 */
export function endpointLink(protocol, said) {
  const lower = text(said).toLowerCase();
  // An endpoint is tied to a domain only when it names it outright. An
  // activity's looser words (plasma, serum, a sample) would tie a copper
  // balance or a PK parameter to the labs, which simulate neither.
  const named = ENDPOINT_DOMAINS.find((one) => one.words.test(said));
  const visitsOf = (id) => Object.values(protocol.schedule).filter((at) => at.includes(id)).length;
  const scheduledOnes = protocol.activities.filter((activity) => visitsOf(activity.id) > 0);
  // The longest name that is in the text is the nearest.
  const byName = scheduledOnes
    .filter((activity) => activity.name.length > 2 && lower.includes(activity.name.toLowerCase()))
    .sort((a, b) => b.name.length - a.name.length)[0];
  const domain = named ? named.id : null;
  const byDomain =
    !byName && domain && domain !== 'AE'
      ? scheduledOnes.find((one) => one.domain === domain)
      : null;
  const found = byName || byDomain || null;
  // Adverse events are collected throughout: no visit schedules them.
  if (!found) return { activity: null, visits: 0, simulated: domain === 'AE' };
  const visits = byName
    ? visitsOf(found.id)
    : Object.values(protocol.schedule).filter((at) =>
        at.some((id) => scheduledOnes.some((one) => one.id === id && one.domain === domain))
      ).length;
  return { activity: byName ? found.name : null, visits, simulated: Boolean(found.domain) };
}

/**
 * The efficacy score a protocol points at, with plain numbers to start from:
 * the endpoint its first estimand is of, or else its first primary endpoint,
 * whose activity is on the schedule and is not simulated. The protocol says which
 * score and where it is measured; it holds no assumed effect, so every
 * difference starts at 0.
 * @param {Object} protocol The protocol.
 * @returns {?Object} Settings for `efficacy`, or null when the protocol points at no such score.
 */
export function efficacyOf(protocol) {
  const design = protocol && protocol.design;
  if (!design || protocol.arms.length < 2) return null;
  const endpoints = design.objectives.flatMap((objective) => objective.endpoints);
  const first = design.estimands
    .map((estimand) => endpoints.find((endpoint) => endpoint.id === estimand.endpoint))
    .filter(Boolean);
  // After the estimands' endpoints, only a primary endpoint counts: an
  // exploratory lab or PK endpoint is not the trial's efficacy score.
  const primary = endpoints.filter((endpoint) => /primary/i.test(endpoint.level));
  for (const endpoint of [...first, ...primary]) {
    const link = endpointLink(protocol, endpoint.text);
    if (!link.activity || link.simulated) continue;
    const activity = protocol.activities.find((one) => one.name === link.activity);
    const visits = protocol.visits
      .filter((visit) => (protocol.schedule[visit.id] || []).includes(activity.id))
      .map((visit) => visit.name);
    return {
      name: activity.name,
      endpoint: endpoint.text,
      visits,
      baseline: 50,
      sd: 10,
      change: 0,
      effects: {},
      min: 0,
      max: 100,
      better: 'lower'
    };
  }
  return null;
}

/** A text of the format's later fields: tidied, and refused when it is too long to keep. */
function kept(value, what, tidied = oneLine) {
  const said = tidied(value);
  if (isLonger(said, TEXT_LIMIT)) {
    throw new ProtocolError(
      `${what} is longer than ${TEXT_LIMIT.toLocaleString('en-US')} characters.`
    );
  }
  return said;
}

/** An arm as a protocol holds one: its name, or its name with a weight where one was given. */
function armOf(given) {
  if (!isRecord(given)) return text(given);
  const name = text(given.name);
  if (!name || given.weight === undefined || given.weight === null) return name;
  // Only a finite number, or a string of a plain decimal number: not true, [3] or 0x10.
  const weight =
    typeof given.weight === 'number'
      ? given.weight
      : typeof given.weight === 'string' && /^(\d+(\.\d+)?|\.\d+)$/.test(given.weight.trim())
        ? Number(given.weight)
        : NaN;
  if (!Number.isFinite(weight) || weight <= 0) {
    throw new ProtocolError(`The arm ${name} needs a weight above 0, or none.`);
  }
  return { name, weight };
}

/**
 * The names of a protocol's arms. An arm is a name, or `{ name, weight }`
 * where a person gave the randomization ratio, which no USDM file holds.
 * @param {Array<string|{name: string, weight: number}>} arms A protocol's `arms`.
 * @returns {string[]} Their names, in order.
 */
export const armNames = (arms) => list(arms).map((arm) => (isRecord(arm) ? text(arm.name) : arm));

/** A protocol's arms in a line, with the weight of each that has one. */
export function armsSaid(arms) {
  const weighted = list(arms).some((arm) => isRecord(arm) && arm.weight !== undefined);
  const said = list(arms).map((arm) =>
    isRecord(arm)
      ? arm.weight === undefined
        ? arm.name
        : `${arm.name} (weight ${arm.weight})`
      : arm
  );
  return `${said.join(', ')}${weighted ? '. Weights are kept, not simulated: a build makes arms of about equal size' : ''}`;
}

/** Where a protocol was read from, as it says: texts, and whether it was edited. Anything else in it is dropped. */
const sourceOf = (given) =>
  Object.fromEntries(
    Object.entries(given).filter(([key, value]) =>
      key === 'edited' ? typeof value === 'boolean' : typeof value === 'string'
    )
  );

/** The eligibility criteria a protocol keeps, or null when it has none. */
function eligibilityOf(given) {
  if (!isRecord(given)) return null;
  const read = (kind) => {
    const criteria = list(given[kind])
      .map((one) => kept(one, `One of the protocol’s ${kind} criteria`, tidy))
      .filter(Boolean);
    if (criteria.length > CRITERIA_LIMIT) {
      throw new ProtocolError(
        `The protocol has ${criteria.length.toLocaleString('en-US')} ${kind} criteria; study.builder keeps up to ${CRITERIA_LIMIT.toLocaleString('en-US')}.`
      );
    }
    return criteria;
  };
  const inclusion = read('inclusion');
  const exclusion = read('exclusion');
  return inclusion.length || exclusion.length ? { inclusion, exclusion } : null;
}

/** The planned age a protocol keeps, or null when it has none. */
function ageOf(given) {
  if (!isRecord(given)) return null;
  const number = (value) => (typeof value === 'number' && value >= 0 && value < 1e6 ? value : null);
  const age = {
    min: number(given.min),
    max: number(given.max),
    unit: kept(given.unit, 'The unit of the planned age')
  };
  if (age.min === null && age.max === null) return null;
  if (age.min !== null && age.max !== null && age.min > age.max) {
    throw new ProtocolError(
      `The planned age runs from ${age.min} to ${age.max}: the lowest must be no more than the highest.`
    );
  }
  return age;
}

/** A quantity's unit as words after a number: `Year` is `years`, `kg/m2` is itself. */
const unitSaid = (unit, value) => {
  if (!/^[A-Za-z][a-z]{2,}$/.test(unit)) return unit;
  const one = unit.toLowerCase().replace(/s$/, '');
  return value === 1 ? one : `${one}s`;
};

/** A planned age in words: `50 to 100 years`, `18 years and over`, `up to 17 years`. */
export function ageSaid(age) {
  if (!age) return '';
  const { min, max, unit } = age;
  const said = (words, value) => `${words} ${unitSaid(unit, value)}`.trim();
  if (min !== null && max !== null) return said(`${min} to ${max}`, max);
  return min !== null ? `${said(String(min), min)} and over` : said(`Up to ${max}`, max);
}

/**
 * Read a protocol and write it back whole, or say what is wrong with it.
 * @param {Object} given A protocol, as `readUsdm` makes one or as a page edited it.
 * @returns {Object} The protocol: every visit with a whole study day and windows, in day order; every activity with its domain; the schedule naming only visits and activities it has.
 */
export function readProtocol(given) {
  if (!isRecord(given)) throw new ProtocolError('This is not a protocol.');
  const visits = [];
  for (const visit of list(given.visits)) {
    const id = text(visit && visit.id);
    const day = whole(visit && visit.day);
    if (!id || visits.some((other) => other.id === id)) continue;
    if (day === null || day === 0) {
      throw new ProtocolError(
        `The visit ${text(visit.name) || id} needs a study day: a whole number that is not 0. Day 1 is the first dose; the day before it is -1.`
      );
    }
    visits.push({
      id,
      name: text(visit.name) || id,
      epoch: text(visit.epoch),
      day,
      before: Math.max(0, whole(visit.before) || 0),
      after: Math.max(0, whole(visit.after) || 0)
    });
  }
  if (!visits.length) throw new ProtocolError('The protocol has no visits.');
  visits.sort((a, b) => a.day - b.day);
  const names = new Set();
  for (const visit of visits) {
    if (names.has(visit.name)) {
      throw new ProtocolError(
        `Two visits are called ${visit.name}. Each visit needs a name of its own.`
      );
    }
    names.add(visit.name);
  }
  const activities = [];
  for (const activity of list(given.activities)) {
    const id = text(activity && activity.id);
    if (!id || activities.some((other) => other.id === id)) continue;
    const collects = list(activity.collects).map(text).filter(Boolean);
    const name = text(activity.name) || id;
    const told = ACTIVITY_DOMAINS.some((domain) => domain.id === activity.domain);
    activities.push({
      id,
      name,
      // A domain a page chose stands; `null` is a choice too.
      domain: told || activity.domain === null ? activity.domain : domainOf(name, collects),
      collects
    });
  }
  const known = new Set(activities.map((activity) => activity.id));
  const schedule = {};
  for (const visit of visits) {
    const at = isRecord(given.schedule) ? list(given.schedule[visit.id]) : [];
    schedule[visit.id] = [...new Set(at.filter((id) => known.has(id)))];
  }
  const design = designOf(given.design);
  const notes = list(given.notes).map(text).filter(Boolean);
  // A planned number below 0 is none. It is left out here, with a note, for a
  // protocol of any origin.
  const planned = (number, what, none) => {
    if (!(number < 0)) return number;
    notes.push(
      `The planned number of participants${what} is below 0 in the file and was left out.`
    );
    return none;
  };
  const participants = planned(whole(given.participants), '', 0);
  if (design) {
    design.population.completes = planned(design.population.completes, ' to complete', null);
  }
  // Facts a protocol may lack, and one made before they were read does.
  const facts = {
    acronym: kept(given.acronym, 'The protocol’s acronym'),
    short_title: kept(given.short_title, 'The protocol’s short title')
  };
  const treats = {
    therapeutic_area: kept(given.therapeutic_area, 'The protocol’s therapeutic area'),
    product: kept(given.product, 'The protocol’s product')
  };
  const said = (fields) => Object.fromEntries(Object.entries(fields).filter(([, value]) => value));
  return {
    format: PROTOCOL_FORMAT,
    name: text(given.name) || 'Protocol',
    title: text(given.title),
    ...said(facts),
    source: isRecord(given.source) ? sourceOf(given.source) : { kind: 'edited' },
    phase: text(given.phase),
    indication: text(given.indication),
    ...said(treats),
    participants,
    ...said({ age: ageOf(given.age) }),
    arms: list(given.arms).map(armOf).filter(Boolean),
    epochs: list(given.epochs).map(text).filter(Boolean),
    visits,
    activities,
    schedule,
    // What else the protocol says, kept to be shown. Left out when it says none.
    ...(design ? { design } : {}),
    ...said({ eligibility: eligibilityOf(given.eligibility) }),
    // What the reader left out of the file it read, a sentence each.
    ...(notes.length ? { notes } : {})
  };
}

/** The fields R is not sent: no build follows them, so R has what it had before they were read. */
const NOT_SENT = ['acronym', 'short_title', 'therapeutic_area', 'product', 'age', 'eligibility'];

/**
 * What R is sent of a protocol: the protocol and its plan, less the fields no
 * build follows, and every arm by its name alone. For a protocol without them
 * it is the same text.
 * @param {string} asked The protocol among the arguments `readSettings` makes.
 * @returns {string} The text for R.
 */
export function protocolSent(asked) {
  const protocol = JSON.parse(asked);
  for (const field of NOT_SENT) delete protocol[field];
  return JSON.stringify({ ...protocol, arms: armNames(protocol.arms) });
}

/** A phase as study.builder names one, from USDM's words for it. */
function phaseOf(decode) {
  const said = text(decode).toUpperCase();
  const match = /PHASE\s+(IV|III|II|I|[1-4])\b/.exec(said);
  if (!match) return '';
  return { I: 'P1', II: 'P2', III: 'P3', IV: 'P4', 1: 'P1', 2: 'P2', 3: 'P3', 4: 'P4' }[match[1]];
}

/** A list's entries that are records: a damaged file may hold anything between them. */
const records = (value) => list(value).filter(isRecord);

/** The words of a coded value, and what a USDM entry is called: its label, or its name. */
const decode = (code) => text(isRecord(code) ? code.decode : '');
const called = (entry) => text(entry && entry.label) || text(entry && entry.name);

const counted = (count, noun, nouns = `${noun}s`) =>
  `${count.toLocaleString('en-US')} ${count === 1 ? noun : nouns}`;

/** Names in a line, for a note: the first few, each kept short, and how many more. */
function named(names, most = 20) {
  const said = names.map((name) => cut(oneLine(name), 80)).filter(Boolean);
  const more = said.length - most;
  return `${said.slice(0, most).join(', ')}${more > 0 ? ` and ${more} more` : ''}`;
}

/** The kinds of title USDM's code list has, by code and by its words. */
const TITLES = Object.freeze({
  acronym: Object.freeze({ code: 'C94108', words: /^study acronym$/i }),
  brief: Object.freeze({ code: 'C99905x1', words: /^brief study title$/i }),
  official: Object.freeze({ code: 'C99905x2', words: /^official study title$/i }),
  public: Object.freeze({ code: 'C99905x3', words: /^public study title$/i })
});

/** A coded value of a kind: by its code, or by its words where it has another code. */
const isOf = (given, { code, words: said }) =>
  isRecord(given) && (given.code === code || said.test(decode(given)));

const EXPERIMENTAL = Object.freeze({ code: 'C41161', words: /^experimental intervention$/i });
const INTERVENTIONAL = Object.freeze({ code: 'C98388', words: /^interventional/i });
const SPONSOR = Object.freeze({ code: 'C70793', words: /^(clinical study )?sponsor$/i });
const INVESTIGATIONAL = Object.freeze({ code: 'C99909x1', words: /^IMP$/ });
const INCLUSION = Object.freeze({ code: 'C25532', words: /^inclusion/i });
const EXCLUSION = Object.freeze({ code: 'C25370', words: /^exclusion/i });

/** A USDM quantity: its value and its unit's words, or null. A range's own unit stands for both its ends. */
function quantityOf(given, unit = '') {
  const value = isRecord(given) ? given.value : given;
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const own = isRecord(given) && isRecord(given.unit) ? given.unit : {};
  return { value, unit: oneLine(decode(own.standardCode) || decode(own)) || unit };
}

/** A USDM range of ages as `{ min, max, unit }`; null when it is none, or its ends have two units. */
function rangeOf(given) {
  if (!isRecord(given)) return null;
  const unit = isRecord(given.unit) ? decode(given.unit.standardCode) || decode(given.unit) : '';
  const low = quantityOf(given.minValue, unit);
  const high = quantityOf(given.maxValue, unit);
  if ((!low && !high) || (low && high && low.unit !== high.unit)) return null;
  const age = { min: low && low.value, max: high && high.value, unit: (low || high).unit };
  const right = [age.min, age.max].every((end) => end === null || (end >= 0 && end < 1e6));
  return right && !(age.min !== null && age.max !== null && age.min > age.max) ? age : null;
}

/**
 * The one reader of a file's texts, which keeps count of how much it has read:
 * past `READ_LIMIT` it reads no more of that file, and `over` says so.
 */
function readerOf() {
  const texts = {
    left: READ_LIMIT,
    over: false,
    /** As `plainText`; null once the file's texts have come to more than are read. */
    read(given, refer, options) {
      if (typeof given !== 'string') return plainText('');
      // Something for a text however short, so that their number is bounded too.
      texts.left -= Math.min(given.length, SOURCE_LIMIT) + 100;
      texts.over ||= texts.left < 0;
      return texts.over ? null : plainText(given, refer, options);
    }
  };
  return texts;
}

/** What an element of the file comes to, for a text that refers to it, in the form `plainText` returns; null when it has no words. */
function wordsOf(value, texts) {
  if (typeof value === 'string') {
    const read = texts.read(value, undefined, { limit: REFERRED_LIMIT });
    return read && read.text ? read : null;
  }
  const say = (said) => {
    const short = cut(oneLine(said.slice(0, SOURCE_LIMIT)), REFERRED_LIMIT);
    return short ? { text: short, unresolved: [], cut: false, out: {} } : null;
  };
  if (typeof value === 'number') return Number.isFinite(value) ? say(String(value)) : null;
  if (!isRecord(value)) return null;
  const range = value.minValue || value.maxValue ? rangeOf(value) : null;
  if (range) return say(ageSaid(range));
  const quantity = quantityOf(value);
  if (quantity) return say(`${quantity.value} ${unitSaid(quantity.unit, quantity.value)}`);
  return say(decode(value) || decode(value.standardCode));
}

/** What stands in no text as words, by what `plainText` calls it: a sentence for what was left out and one for the images. */
function outSaid(out) {
  const { img = 0, struck = 0, comment = 0, ...hidden } = out;
  const left = [
    struck ? counted(struck, 'struck-out part') : '',
    comment ? counted(comment, 'comment') : '',
    ...Object.entries(hidden).map(([name, count]) => counted(count, `${name} element`))
  ].filter(Boolean);
  return [
    left.length
      ? `Left out of the titles, the eligibility criteria and the design: ${left.join(', ')}.`
      : '',
    img
      ? `The titles, the eligibility criteria and the design hold ${counted(img, 'image')}; ${img === 1 ? 'it stands' : 'each stands'} as the words the file gives for it, or as [image].`
      : ''
  ].filter(Boolean);
}

/** What `make` gives for a key, made once. */
function once(made, key, make) {
  if (!made.has(key)) made.set(key, make());
  return made.get(key);
}

/**
 * Every element of a USDM file by its id, for the references a text holds,
 * and how many sponsor's extensions it carries. A list of what is left to look
 * at and not recursion, so a deep file is no trouble; each object is looked at
 * once, so one whose parts are shared, or that loops, is no trouble either.
 */
function elementsOf(study) {
  const byId = new Map();
  let extensions = 0;
  const seen = new Set();
  const left = [study];
  while (left.length) {
    const one = left.pop();
    if (seen.has(one)) continue;
    seen.add(one);
    if (isRecord(one) && typeof one.id === 'string' && !byId.has(one.id)) byId.set(one.id, one);
    if (isRecord(one)) extensions += list(one.extensionAttributes).length;
    for (const value of Object.values(one)) {
      if (typeof value === 'object' && value !== null) left.push(value);
    }
  }
  return { byId, extensions };
}

/** Criteria in the order the file links them in, `nextId` to `nextId`; those with no link stay where they are. */
function inOrder(criteria) {
  const byId = new Map(criteria.map((one) => [one.id, one]));
  const done = new Set();
  const follow = (one) => {
    for (let at = one; at && !done.has(at); at = byId.get(at.nextId)) done.add(at);
  };
  for (const one of criteria) if (!byId.has(one.previousId)) follow(one);
  for (const one of criteria) follow(one);
  return [...done];
}

/**
 * What the references in a file's texts stand for: `referIn(dictionaryId)`
 * gives the `refer` that `plainText` takes, for a text of that dictionary.
 * Each reference and each text is worked out once: a file may repeat one at will.
 */
function referencesOf(version, byId, texts) {
  const dictionaries = new Map(records(version.dictionaries).map((one) => [one.id, one]));
  const pointedTo = new Map();
  const pointed = (attributes) => {
    const id = attributes.get('id');
    const attribute = attributes.get('attribute');
    const element = byId.get(id);
    if (!element || !Object.prototype.hasOwnProperty.call(element, attribute)) return null;
    const ofElement = once(pointedTo, id, () => new Map());
    return once(ofElement, attribute, () => wordsOf(element[attribute], texts));
  };
  const tagsOf = new Map();
  const meant = new Map();
  const tagged = (dictionary, name) => {
    const tags = once(tagsOf, dictionary, () => {
      const first = new Map();
      for (const { tag, reference } of records(dictionary.parameterMaps)) {
        if (!first.has(tag)) first.set(tag, text(reference));
      }
      return first;
    });
    const reference = tags.get(name);
    if (!reference) return null;
    return once(meant, reference, () =>
      reference.includes('<usdm:ref')
        ? pointed(attributesOf(reference.slice(0, 1000)))
        : wordsOf(reference, texts)
    );
  };
  return (dictionaryId) => {
    const dictionary = dictionaries.get(dictionaryId);
    return (element, attributes) => {
      if (element === 'usdm:ref') return pointed(attributes);
      if (element !== 'usdm:tag' || !dictionary) return null;
      return tagged(dictionary, attributes.get('name'));
    };
  };
}

/**
 * A USDM file's eligibility criteria, as plain text.
 * @returns {{eligibility: Object, notes: string[], out: Object<string, number>}} The criteria, a sentence for what could not be read of them, and how many parts are not in them as words.
 */
function criteriaOf(version, design, referIn, texts) {
  const items = new Map(records(version.eligibilityCriterionItems).map((item) => [item.id, item]));
  const readOnce = new Map();
  const eligibility = { inclusion: [], exclusion: [] };
  const out = {};
  // How many of each kind were looked at: one that comes to nothing is work too.
  const looked = { inclusion: 0, exclusion: 0 };
  const unresolved = new Set();
  let references = 0;
  let unread = 0;
  let empty = 0;
  let neither = 0;
  let shortened = 0;
  let many = 0;
  for (const criterion of inOrder(records(design.eligibilityCriteria))) {
    const kind = isOf(criterion.category, INCLUSION)
      ? 'inclusion'
      : isOf(criterion.category, EXCLUSION)
        ? 'exclusion'
        : null;
    if (!kind) {
      neither += 1;
      continue;
    }
    looked[kind] += 1;
    if (looked[kind] > CRITERIA_LIMIT) {
      many += 1;
      continue;
    }
    const item = items.get(criterion.criterionItemId);
    const read = once(readOnce, item, () =>
      texts.read(item && item.text, referIn(item && item.dictionaryId))
    );
    if (!read) {
      unread += 1;
      continue;
    }
    for (const [what, count] of Object.entries(read.out)) out[what] = (out[what] || 0) + count;
    if (!read.text) {
      empty += 1;
      continue;
    }
    eligibility[kind].push(read.text);
    references += read.unresolved.length;
    for (const name of read.unresolved) unresolved.add(name);
    if (read.cut) shortened += 1;
  }
  const notes = [];
  if (references) {
    const its = references === 1 ? 'its name stands' : 'their names stand';
    notes.push(
      `${counted(references, 'reference')} in the eligibility criteria could not be resolved; ${its} in square brackets in the text (${named([...unresolved], 6)}).`
    );
  }
  const lost = [
    empty ? `${empty} with no text` : '',
    neither ? `${neither} marked neither inclusion nor exclusion` : '',
    many ? `${many} past the first ${CRITERIA_LIMIT.toLocaleString('en-US')}` : '',
    unread ? `${unread} not reached` : ''
  ].filter(Boolean);
  if (lost.length) notes.push(`Eligibility criteria left out: ${lost.join(', ')}.`);
  if (shortened) {
    notes.push(
      `${counted(shortened, 'eligibility criterion was', 'eligibility criteria were')} shortened, with an ellipsis where the text ends: a criterion is cut at ${TEXT_LIMIT.toLocaleString('en-US')} characters, a text it refers to at ${REFERRED_LIMIT.toLocaleString('en-US')}, and either at a comment, or a part that is left out, that never ends.`
    );
  }
  return { eligibility, notes, out };
}

/** The planned age: the population's, or the lowest and the highest of its cohorts', with a note that says so. */
function plannedAge(population) {
  const cohorts = records(population.cohorts).filter((cohort) => cohort.plannedAge);
  if (population.plannedAge) {
    const age = rangeOf(population.plannedAge);
    return { age, notes: age ? [] : ['The planned age in the file could not be read as a range.'] };
  }
  if (!cohorts.length) return { age: null, notes: [] };
  const ages = cohorts.map((cohort) => rangeOf(cohort.plannedAge));
  if (ages.some((age) => !age || age.unit !== ages[0].unit)) {
    return {
      age: null,
      notes: ['The planned ages of the cohorts could not be read as one range.']
    };
  }
  const ends = (end) => ages.map((age) => age[end]);
  // A cohort with no lowest or no highest age leaves that end open.
  const age = {
    min: ends('min').includes(null) ? null : Math.min(...ends('min')),
    max: ends('max').includes(null) ? null : Math.max(...ends('max')),
    unit: ages[0].unit
  };
  const each = cohorts.map((cohort, index) => `${called(cohort)} ${ageSaid(ages[index])}`);
  return {
    age,
    notes: [
      `The planned age is given by cohort (${named(each, 6)}); the lowest and the highest of them were read.`
    ]
  };
}

/**
 * The investigational product's name: the product the first experimental
 * intervention gives, or else that intervention. A file that marks no
 * intervention so may mark a product as investigational.
 */
function productOf(version, design) {
  const chosen = new Set(list(design.studyInterventionIds));
  const interventions = records(version.studyInterventions).filter(
    (one) => !chosen.size || chosen.has(one.id)
  );
  const products = records(version.administrableProducts);
  const tested = interventions.filter((one) => isOf(one.role, EXPERIMENTAL));
  if (!tested.length) {
    const marked = products.find((one) => isOf(one.productDesignation, INVESTIGATIONAL));
    return { product: called(marked), notes: [] };
  }
  const given = records(tested[0].administrations).map((one) => one.administrableProductId);
  const product = called(products.find((one) => given.includes(one.id))) || called(tested[0]);
  return {
    product,
    notes:
      tested.length > 1
        ? [
            `The file marks ${tested.length} interventions as experimental (${named(tested.map(called), 6)}); the first was read as the product.`
          ]
        : []
  };
}

/** The organizations of a file in words: the sponsor by name, and how many others. */
function organizationsSaid(version) {
  const all = records(version.organizations);
  // The sponsor is the one in that role. A file that gives no roles has a
  // sponsor among those of that type, the sites too, and it is the one the
  // study has a number of.
  const inRole = records(version.roles)
    .filter((role) => isOf(role.code, SPONSOR))
    .flatMap((role) => list(role.organizationIds));
  const numbered = records(version.studyIdentifiers).map((one) => one.scopeId);
  const sponsor =
    all.find((one) => inRole.includes(one.id)) ||
    all.find((one) => isOf(one.type, SPONSOR) && numbered.includes(one.id));
  const others = all.length - (sponsor ? 1 : 0);
  return [
    sponsor ? `the sponsor (${named([called(sponsor)])})` : '',
    others ? counted(others, `${sponsor ? 'other ' : ''}organization`) : ''
  ];
}

/** How a note begins that lists what was not read, as against one that says how something was. */
const NOT_READ = 'Not read, of ';

/** A protocol's notes in short, for a line of text: all but the lists of what was not read. */
export function notesInShort(protocol) {
  const notes = list(protocol.notes);
  const short = notes.filter((note) => !note.startsWith(NOT_READ));
  return short.length === notes.length
    ? short
    : [...short, 'What else the file holds is listed with the study, under Design.'];
}

/**
 * What the file holds that a study could use and that was not read, in a
 * sentence a group. What nothing here says is not listed: a reader learns of a
 * part by its name and how many there are.
 */
function notRead(version, design, extensions) {
  const population = isRecord(design.population) ? design.population : {};
  const some = (entries, noun, nouns, names = null) => {
    if (!entries.length) return '';
    const said = names ? named([...new Set(names)], 4) : '';
    return `${counted(entries.length, noun, nouns)}${said ? ` (${said})` : ''}`;
  };
  // One that is only the first again, in another code list, is not another.
  const others = (entries, name) =>
    entries.slice(1).filter((one) => name(one).toLowerCase() !== name(entries[0]).toLowerCase());
  const indications = others(records(design.indications), called);
  const areas = others(records(design.therapeuticAreas), decode);
  const characteristics = records(design.characteristics);
  const cohorts = records(population.cohorts);
  const type = decode(design.studyType);
  const healthy = [population, ...cohorts].map((one) => one.includesHealthySubjects);
  const rules = [...records(design.elements), ...records(design.encounters)].flatMap((one) =>
    [one.transitionStartRule, one.transitionEndRule].filter(isRecord)
  );
  const interventions = records(version.studyInterventions).filter(
    (one) => records(one.administrations).length
  );
  const devices = records(version.medicalDevices);
  const procedures = records(design.activities).flatMap((one) => records(one.definedProcedures));
  const samples = records(design.biospecimenRetentions);
  const settings = records(design.encounters).filter(
    (one) => list(one.environmentalSettings).length || list(one.contactModes).length
  );
  const sites = records(version.organizations).flatMap((one) => records(one.managedSites));
  const groups = [
    [
      'the design',
      [
        type && !isOf(design.studyType, INTERVENTIONAL) ? `the study type (${named([type])})` : '',
        some(indications, 'more indication', 'more indications', indications.map(called)),
        some(areas, 'more therapeutic area', 'more therapeutic areas', areas.map(decode)),
        some(cohorts, 'cohort', 'cohorts', cohorts.map(called)),
        some(characteristics, 'characteristic', 'characteristics', characteristics.map(decode)),
        some(rules, 'start or end rule', 'start and end rules'),
        healthy.some((one) => typeof one === 'boolean')
          ? `whether healthy volunteers take part (${healthy.includes(true) ? 'yes' : 'no'})`
          : ''
      ]
    ],
    [
      'the treatment',
      [
        interventions.length
          ? `the dose, route and timing of ${some(interventions, 'intervention', 'interventions', interventions.map(called))}`
          : '',
        some(devices, 'device', 'devices', devices.map(called))
      ]
    ],
    [
      'the schedule',
      [
        some(procedures, 'procedure', 'procedures'),
        some(records(version.conditions), 'condition', 'conditions'),
        some(samples, 'kind of sample kept', 'kinds of sample kept'),
        settings.length ? `where and how ${counted(settings.length, 'visit')} take place` : ''
      ]
    ],
    [
      'the trial and its document',
      [
        ...organizationsSaid(version),
        some(sites, 'site', 'sites'),
        some(records(version.amendments), 'amendment', 'amendments'),
        some(records(version.dateValues), 'date', 'dates'),
        some(records(version.studyIdentifiers), 'identifier', 'identifiers'),
        some(records(version.abbreviations), 'abbreviation', 'abbreviations'),
        some(records(version.narrativeContentItems), 'text section', 'text sections'),
        extensions
          ? counted(extensions, 'extension of the sponsor’s own', 'extensions of the sponsor’s own')
          : ''
      ]
    ]
  ];
  return groups
    .map(([of, parts]) => [of, parts.filter(Boolean)])
    .filter(([, parts]) => parts.length)
    .map(([of, parts]) => `${NOT_READ}${of}: ${parts.join('; ')}.`);
}

/** The longest chain of timings followed to find a visit's day. */
const CHAIN_LIMIT = 2000;

/**
 * Read a CDISC USDM study definition: its first version's first design, and
 * that design's main timeline.
 * @param {Object|string} given The USDM JSON, as text or parsed.
 * @returns {Object} The protocol.
 */
export function readUsdm(given) {
  let document = given;
  if (typeof given === 'string') {
    try {
      document = JSON.parse(given);
    } catch {
      throw new ProtocolError('This file is not JSON, so it is not a USDM study definition.');
    }
  }
  const study = isRecord(document) && isRecord(document.study) ? document.study : null;
  const version = study && records(study.versions)[0];
  // study.builder reads version 4 of the model. An earlier one keeps its
  // timings and its designs elsewhere, so it is refused and not half read.
  const said = text(isRecord(document) ? document.usdmVersion : '');
  const major = Number.parseInt(said, 10);
  const minor = Number.parseInt(said.split('.')[1], 10);
  if (said && Number.isFinite(major) && major < 4) {
    throw new ProtocolError(
      `This study definition is USDM version ${said}. study.builder reads version 4: export it again as USDM 4.`
    );
  }
  const left = [];
  if (said && Number.isFinite(major) && major > 4) {
    left.push(
      `The file is USDM version ${said}; it was read as version 4, so anything new in it is left out.`
    );
  }
  if (major === 4 && minor > 0) {
    left.push(
      `The file is USDM version ${said}; it was read as version 4.0, so anything new in it is left out.`
    );
  }
  const designs = version ? records(version.studyDesigns) : [];
  if (designs.length > 1) {
    left.push(`The file holds ${designs.length} study designs; the first was read.`);
  }
  const design = designs[0];
  if (!design) {
    throw new ProtocolError(
      'This is not a USDM study definition study.builder can read: it has no study design.'
    );
  }
  const timelines = records(design.scheduleTimelines);
  // The main timeline is flagged; where none is, it is the one with the most visits.
  const main =
    timelines.find((timeline) => timeline.mainTimeline) ||
    [...timelines].sort((a, b) => list(b.instances).length - list(a.instances).length)[0];
  if (!main) throw new ProtocolError('The study design has no schedule timeline.');
  const others = timelines.filter((timeline) => timeline !== main);
  if (others.length) {
    left.push(
      `${others.length} other timeline${others.length === 1 ? '' : 's'} in the file ${others.length === 1 ? 'is' : 'are'} not simulated (${named(others.map(called))}): the times within a visit, and what happens off the schedule.`
    );
  }
  const decisions = records(main.instances).filter(
    (instance) => instance.instanceType === 'ScheduledDecisionInstance'
  ).length;
  if (decisions) {
    left.push(
      `The schedule has ${decisions} decision point${decisions === 1 ? '' : 's'}; every visit is read as if each participant has it, whichever way a decision goes.`
    );
  }

  const instances = records(main.instances).filter(
    (instance) => instance.instanceType === 'ScheduledActivityInstance'
  );
  const timingOf = new Map(
    records(main.timings).map((timing) => [timing.relativeFromScheduledInstanceId, timing])
  );
  // Each visit's study day: the fixed reference is day 1, and every other is
  // so long before or after the visit its timing is counted from.
  const days = new Map();
  const dayOf = (id, seen = new Set()) => {
    if (days.has(id)) return days.get(id);
    const timing = timingOf.get(id);
    if (!timing || seen.has(id) || seen.size > CHAIN_LIMIT) return null;
    seen.add(id);
    const kind = text(timing.type && timing.type.decode).toLowerCase();
    let day = null;
    if (kind.startsWith('fixed')) day = 1;
    else {
      const from = dayOf(timing.relativeToScheduledInstanceId, seen);
      const span = daysOf(timing.value);
      if (from !== null && span !== null) {
        day = kind === 'before' ? from - span : from + span;
        // There is no day 0: the day before day 1 is -1.
        if (from >= 1 && day < 1) day -= 1;
        if (from < 1 && day >= 0) day += 1;
      }
    }
    days.set(id, day);
    return day;
  };

  const epochs = new Map(records(design.epochs).map((epoch) => [epoch.id, epoch]));
  const encounters = new Map(
    records(design.encounters).map((encounter) => [encounter.id, encounter])
  );
  const perEncounter = new Map();
  for (const instance of instances) {
    perEncounter.set(instance.encounterId, (perEncounter.get(instance.encounterId) || 0) + 1);
  }
  const visits = [];
  const schedule = {};
  const used = new Set();
  const unplaced = [];
  for (const instance of instances) {
    const day = dayOf(instance.id);
    if (day === null) {
      unplaced.push(text(instance.label) || text(instance.name) || instance.id);
      continue; // a visit with no planned day cannot be scheduled
    }
    const encounter = encounters.get(instance.encounterId) || {};
    const timing = timingOf.get(instance.id) || {};
    // Two instances of one encounter are told apart by their timing's name.
    let name =
      perEncounter.get(instance.encounterId) > 1 && text(timing.label)
        ? text(timing.label)
        : text(encounter.label) || text(encounter.name) || text(timing.label) || instance.name;
    while (used.has(name)) name = `${name} (${instance.name})`;
    used.add(name);
    const epoch = epochs.get(instance.epochId) || {};
    visits.push({
      id: instance.id,
      name,
      epoch: text(epoch.label) || text(epoch.name),
      day,
      before: daysOf(timing.windowLower) || 0,
      after: daysOf(timing.windowUpper) || 0
    });
    schedule[instance.id] = list(instance.activityIds);
  }
  if (!visits.length) {
    throw new ProtocolError('The main timeline has no visit with a planned time.');
  }
  if (unplaced.length) {
    left.push(
      `${unplaced.length} visit${unplaced.length === 1 ? ' has' : 's have'} no planned time in the file and ${unplaced.length === 1 ? 'is' : 'are'} left out: ${named(unplaced)}.`
    );
  }
  // Visits the file times in hours or minutes land on the same study day.
  const perDay = new Map();
  for (const visit of visits) perDay.set(visit.day, (perDay.get(visit.day) || 0) + 1);
  const shared = [...perDay.values()].filter((count) => count > 1).length;
  if (shared) {
    left.push(
      `${shared} study day${shared === 1 ? ' has' : 's have'} more than one visit; they are kept apart by name, and simulated on the same day.`
    );
  }

  // What an activity collects: its biomedical concepts, and the surrogates a
  // file names where it has no concept for something (a lab test by its name).
  const concepts = new Map(
    [
      ...records(version.biomedicalConcepts),
      ...records(design.biomedicalConcepts),
      ...records(version.bcSurrogates),
      ...records(design.bcSurrogates)
    ].map((concept) => [concept.id, text(concept.label) || text(concept.name)])
  );
  const activities = records(design.activities).map((activity) => ({
    id: activity.id,
    name: text(activity.label) || text(activity.name),
    collects: [
      ...new Set(
        [...list(activity.biomedicalConceptIds), ...list(activity.bcSurrogateIds)]
          .map((id) => concepts.get(id))
          .filter(Boolean)
      )
    ]
  }));
  const timed = records(design.activities).filter((activity) => activity.timelineId).length;
  if (timed) {
    left.push(
      `${timed} activit${timed === 1 ? 'y has' : 'ies have'} a timeline of ${timed === 1 ? 'its' : 'their'} own within a visit (sampling at set hours, say); ${timed === 1 ? 'it is' : 'they are'} simulated once a visit.`
    );
  }

  const population = isRecord(design.population) ? design.population : {};
  // A planned number is a quantity, or a range whose upper end is taken.
  const numberOf = (given) => {
    if (!isRecord(given)) return given;
    if (given.value !== undefined && given.value !== null) return given.value;
    const top = isRecord(given.maxValue) ? given.maxValue.value : given.maxValue;
    return top === undefined ? null : top;
  };
  const planned = numberOf(population.plannedEnrollmentNumber);
  const phase = isRecord(design.studyPhase) ? design.studyPhase.standardCode : null;
  const armNames = new Map(records(design.arms).map((arm) => [arm.id, called(arm)]));
  const elements = new Map(records(design.elements).map((element) => [element.id, element]));
  const interventions = new Map(
    records(version.studyInterventions).map((one) => [one.id, called(one)])
  );
  const indication = records(design.indications)[0] || {};
  const { byId, extensions } = elementsOf(study);
  // A title is known by its kind and not by its place. Where none is marked
  // official or public, the first is taken, whatever it is.
  const texts = readerOf();
  const titles = records(version.titles)
    .map((title) => ({ type: title.type, read: texts.read(title.text) }))
    .filter(({ read }) => read && read.text)
    .map(({ type, read }) => ({ type, text: oneLine(read.text), cut: read.cut, out: read.out }));
  const titled = (kind) => (titles.find((title) => isOf(title.type, TITLES[kind])) || {}).text;
  const { product, notes: ofProduct } = productOf(version, design);
  const { age, notes: ofAge } = plannedAge(population);
  const referIn = referencesOf(version, byId, texts);
  const { eligibility, notes: ofCriteria, out } = criteriaOf(version, design, referIn, texts);
  // The design: what each arm gets in each epoch, the objectives with their
  // endpoints, the estimands and the population, as the file says them. Its
  // texts are read as the eligibility criteria are, after them, by the same reader.
  const ofDesign = { out: {}, unresolved: new Set(), references: 0, shortened: 0 };
  const plain = (entry, field) => {
    const read = texts.read(entry[field], referIn(entry.dictionaryId));
    if (!read) return '';
    for (const [what, count] of Object.entries(read.out)) {
      ofDesign.out[what] = (ofDesign.out[what] || 0) + count;
    }
    ofDesign.references += read.unresolved.length;
    for (const name of read.unresolved) ofDesign.unresolved.add(name);
    if (read.cut) ofDesign.shortened += 1;
    return oneLine(read.text);
  };
  const analysisSets = new Map(
    records(design.analysisPopulations).map((one) => [one.id, plain(one, 'text') || called(one)])
  );
  const described = {
    model: decode(design.model),
    blinding: decode(isRecord(design.blindingSchema) ? design.blindingSchema.standardCode : null),
    arms: records(design.arms).map((arm) => ({
      name: called(arm),
      type: decode(arm.type),
      about: plain(arm, 'description')
    })),
    epochs: records(design.epochs).map((epoch) => ({
      name: called(epoch),
      type: decode(epoch.type),
      about: plain(epoch, 'description')
    })),
    cells: records(design.studyCells).map((cell) => ({
      arm: armNames.get(cell.armId),
      epoch: called(epochs.get(cell.epochId)),
      elements: list(cell.elementIds)
        .map((id) => elements.get(id))
        .filter(Boolean)
        .map((element) => ({ name: called(element), about: plain(element, 'description') }))
    })),
    objectives: records(design.objectives).map((objective) => ({
      level: decode(objective.level),
      text: plain(objective, 'text'),
      endpoints: records(objective.endpoints).map((endpoint) => ({
        id: endpoint.id,
        level: decode(endpoint.level),
        text: plain(endpoint, 'text')
      }))
    })),
    estimands: records(design.estimands).map((estimand) => ({
      name: called(estimand),
      summary: plain(estimand, 'populationSummary'),
      population: analysisSets.get(estimand.analysisPopulationId),
      endpoint: estimand.variableOfInterestId,
      interventions: list(estimand.interventionIds).map((id) => interventions.get(id)),
      events: records(estimand.intercurrentEvents).map((event) => ({
        text: plain(event, 'text'),
        strategy: plain(event, 'strategy')
      }))
    })),
    population: {
      about: plain(population, 'description'),
      completes: numberOf(population.plannedCompletionNumber),
      sex: list(population.plannedSex).map(decode).filter(Boolean).join(', '),
      analysis: [...analysisSets.values()]
    }
  };
  for (const [what, count] of Object.entries(ofDesign.out)) out[what] = (out[what] || 0) + count;
  if (ofDesign.references) {
    const its = ofDesign.references === 1 ? 'its name stands' : 'their names stand';
    ofCriteria.push(
      `${counted(ofDesign.references, 'reference')} in the design could not be resolved; ${its} in square brackets in the text (${named([...ofDesign.unresolved], 6)}).`
    );
  }
  if (ofDesign.shortened) {
    ofCriteria.push(
      `${counted(ofDesign.shortened, 'text of the design was', 'texts of the design were')} shortened, with an ellipsis where the text ends.`
    );
  }
  for (const title of titles) {
    for (const [what, count] of Object.entries(title.out)) out[what] = (out[what] || 0) + count;
  }
  ofCriteria.push(...outSaid(out));
  if (titles.some((title) => title.cut)) {
    left.push('A title in the file is too long, or has markup that never ends, and was shortened.');
  }
  if (texts.over) {
    ofCriteria.push(
      `The titles, the eligibility criteria, the design and what they refer to come to more than the ${READ_LIMIT.toLocaleString('en-US')} characters that are read of a file, markup included; the rest was left out.`
    );
  }
  left.push(...ofProduct, ...ofAge, ...ofCriteria, ...notRead(version, design, extensions));
  const short = (value) => cut(oneLine(value), TEXT_LIMIT);
  return readProtocol({
    name: text(study.name) || 'Protocol',
    title: titled('official') || titled('public') || (titles[0] || {}).text,
    acronym: titled('acronym'),
    short_title: titled('brief'),
    source: {
      kind: 'usdm',
      version: text(document.usdmVersion),
      timeline: text(main.label) || text(main.name)
    },
    phase: phaseOf(phase && phase.decode),
    indication: text(indication.label) || text(indication.name),
    // The design's own field. The version's `businessTherapeuticAreas` beside
    // it holds the sponsor's business units, and is not the trial's area.
    therapeutic_area: short(decode(records(design.therapeuticAreas)[0])),
    product: short(product),
    participants: whole(planned),
    age,
    arms: records(design.arms).map((arm) => text(arm.label) || text(arm.name)),
    epochs: records(design.epochs).map((epoch) => text(epoch.label) || text(epoch.name)),
    visits,
    activities,
    schedule,
    design: described,
    eligibility,
    notes: left
  });
}

/**
 * Whether a document is a USDM study definition, by its shape.
 * @param {*} document What a file parsed to.
 * @returns {boolean} True when it has a study with versions.
 */
export function isUsdm(document) {
  return isRecord(document) && isRecord(document.study) && Array.isArray(document.study.versions);
}

/**
 * The settings a protocol fills in: its name, its phase, its planned
 * participants and how long its schedule runs, each within what the simulator
 * takes. A setting the protocol does not say is left out.
 * @param {Object} protocol The protocol.
 * @param {{participants: {min: number, max: number}, months: {min: number, max: number}}} limits The simulator's limits.
 * @returns {{settings: Object, notes: string[]}} The settings, and a sentence for each the limits changed.
 */
export function protocolSettings(protocol, limits) {
  const settings = {};
  const notes = [];
  const name = protocol.name.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (name) settings.name = name.toUpperCase().slice(0, 24);
  if (protocol.phase) settings.phase = protocol.phase;
  if (protocol.participants) {
    const { min, max } = limits.participants;
    settings.participants = Math.min(max, Math.max(min, protocol.participants));
    if (settings.participants !== protocol.participants) {
      notes.push(
        `The protocol plans ${protocol.participants} participants; the simulator takes ${min} to ${max}, so this study has ${settings.participants}.`
      );
    }
  }
  const last = Math.max(...protocol.visits.map((visit) => visit.day));
  const months = Math.ceil(last / 30);
  const { min, max } = limits.months;
  settings.months = Math.min(max, Math.max(min, months));
  if (months > max) {
    notes.push(
      `The schedule runs to day ${last}; the simulator follows a study for ${max} months at most, so later visits are not reached.`
    );
  }
  // The schedule needs visits, and the domains its activities stand for.
  const domains = new Set(['VISIT']);
  for (const activity of scheduled(protocol)) if (activity.domain) domains.add(activity.domain);
  settings.domains = [...domains];
  return { settings, notes };
}

/** The activities that are at one visit or more. */
function scheduled(protocol) {
  const at = new Set(Object.values(protocol.schedule).flat());
  return protocol.activities.filter((activity) => at.has(activity.id));
}

/**
 * What R is told of a protocol: each visit with its day and window, whether
 * vital signs are taken at it, and the lab panels drawn at it, each with the
 * tests the protocol lists or none when it lists none.
 * @param {Object} protocol The protocol.
 * @returns {Array<{name: string, day: number, before: number, after: number, vs: boolean, lb: Array<{panel: string, tests: string[]}>}>} The plan, in day order.
 */
export function planOf(protocol) {
  const byId = new Map(protocol.activities.map((activity) => [activity.id, activity]));
  return protocol.visits.map((visit) => {
    const here = (protocol.schedule[visit.id] || []).map((id) => byId.get(id)).filter(Boolean);
    return {
      name: visit.name,
      day: visit.day,
      before: visit.before,
      after: visit.after,
      vs: here.some((activity) => activity.domain === 'VS'),
      lb: here
        .filter((activity) => activity.domain === 'LB')
        .map((activity) => ({ panel: activity.name, tests: activity.collects }))
    };
  });
}

/** A protocol's schedule in a line: `16 visits from day -13 to day 183, 36 activities, 9 simulated`. */
export function protocolSaid(protocol) {
  const days = protocol.visits.map((visit) => visit.day);
  const at = scheduled(protocol);
  const simulated = at.filter((activity) => activity.domain).length;
  const plural = (count, noun) => `${count} ${noun}${count === 1 ? '' : 's'}`;
  return `${plural(protocol.visits.length, 'visit')} from day ${Math.min(...days)} to day ${Math.max(...days)}, ${plural(at.length, 'activity').replace('activitys', 'activities')}, ${simulated} simulated`;
}
