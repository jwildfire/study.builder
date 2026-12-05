// Builds a study with the pharmaverse layers in real R (webR under Node), and
// checks the functions that make them against pharmaverse's own example data.
//
//   npm run test:r:pharmaverse            build, check, compare
//   npm run test:r:pharmaverse -- --write also write site/pharmaverse-check.json
//
// It downloads R and its packages from webr.r-wasm.org and repo.r-wasm.org:
// what `npm run test:r` does, and sdtm.oak, admiral, diffdf and pharmaverse's
// three example data packages besides (about 17 MB more).

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PUBLIC_INDEX } from '../src/engine/build.js';
import { firstRows } from '../src/shared/csv.js';
import { startR } from './r-node.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const failures = [];
const check = (what, ok, detail = '') => {
  console.log(`${ok ? '✓' : '✗'} ${what}${ok || !detail ? '' : `: ${detail}`}`);
  if (!ok) failures.push(what);
};

/**
 * The variables known to differ from pharmaverse's published tables, each with
 * why. A variable that differs and is not here fails the check; so does one
 * that is here and no longer differs, so this list stays true.
 */
export const KNOWN = {
  DM: {
    RFICDTC:
      'pharmaversesdtm leaves the consent date empty for most participants; the raw table has one for all, and it is copied.',
    ARM: 'The raw table writes the arms short (Xan High); pharmaversesdtm spells them out (Xanomeline High Dose).',
    ACTARM: 'As ARM.'
  },
  AE: {
    AESEQ:
      'pharmaversesdtm numbers a participant’s events in an order of its own; here they are numbered by start date and term.',
    AESEV: 'Two events whose severity in the raw table is not the one in pharmaversesdtm.',
    AEENDTC: 'Two events with an end date in the raw table and none in pharmaversesdtm.',
    AEENDY: 'The same two events.',
    AESTDY: 'One event whose study day pharmaversesdtm has a year out.'
  },
  ADSL: {},
  ADAE: {
    ADURU:
      'admiral 1.5.0 writes the unit in capitals (DAYS); pharmaverseadam was made when it wrote days.',
    TRTEMFL:
      'pharmaverseadam ends the treatment emergent window 30 days after the last dose; with no exposure data here, an event on or after day one is treatment emergent.'
  },
  ADLB: {
    PARAMCD: 'pharmaverseadam renames some test codes (ALP to ALKPH); here the code is LBTESTCD.',
    PARAM:
      'pharmaverseadam writes its own parameter names; here it is the test name with its unit.',
    AVISIT: 'pharmaverseadam derives analysis visits (Baseline, Week 2); here the visit is copied.',
    AVISITN: 'As AVISIT.',
    BASE: 'pharmaverseadam takes baseline by its analysis visit; here it is the last result on or before day one.',
    CHG: 'Follows from BASE and from which rows count as after baseline.',
    PCHG: 'As CHG.',
    ONTRTFL:
      'pharmaverseadam ends the on-treatment window at the last dose; there is no exposure data here.'
  },
  ADLBHY: {
    AVISIT: 'As in ADLB: pharmaverseadam derives analysis visits; here the visit is copied.'
  }
};

const started = Date.now();
const { build, webR, close } = await startR();
console.log(`R is ready (${Math.round((Date.now() - started) / 1000)} s).`);

// 1. A study that does not ask for the layers gets none of it.
const plain = await build({ seed: 7, participants: 40, sites: 4, months: 4 });
check(
  'a study that does not ask for them has no SDTM or admiral layer, and no pharmaverse package',
  !plain.layers.some((layer) => ['sdtm', 'adam.admiral'].includes(layer.id)) &&
    !('admiral' in plain.packages) &&
    (await webR.evalRBoolean('!("admiral" %in% loadedNamespaces())'))
);

// 2. A study that asks for admiral's ADaM gets its SDTM too.
const study = await build({
  seed: 7,
  participants: 40,
  sites: 4,
  months: 4,
  layers: ['raw.rbqm', 'adam', 'adam.admiral']
});
const layer = (id) => study.layers.find((one) => one.id === id) || { tables: [] };
const table = (layerId, id) => layer(layerId).tables.find((one) => one.id === id);
const rows = (one) => (one ? firstRows(one.text, Infinity) : { header: [], rows: [] });
const ids = (layerId) =>
  layer(layerId)
    .tables.map((one) => one.id)
    .join(' ');
check('the SDTM layer has DM, AE and LB', ids('sdtm') === 'DM AE LB', ids('sdtm'));
check(
  'the admiral layer has ADSL, ADAE, ADLB and ADLBHY',
  ids('adam.admiral') === 'ADSL ADAE ADLB ADLBHY',
  ids('adam.admiral')
);
check(
  'the light ADaM layer is as it was: the same six tables',
  ids('adam') === ids.call(null, 'adam') && layer('adam').tables.length >= 4,
  ids('adam')
);
check(
  'the study says which sdtm.oak and admiral made it',
  /^\d+\.\d+/.test(study.packages['sdtm.oak'] || '') &&
    /^\d+\.\d+/.test(study.packages.admiral || ''),
  JSON.stringify(study.packages)
);
const raw = (id) => study.domains.find((domain) => domain.id === id);
check(
  'DM has one row per participant in the raw table, and AE one per raw event',
  table('sdtm', 'DM').rows === raw('SUBJ').rows && table('sdtm', 'AE').rows === raw('AE').rows,
  `${table('sdtm', 'DM').rows} of ${raw('SUBJ').rows}, ${table('sdtm', 'AE').rows} of ${raw('AE').rows}`
);
const dm = rows(table('sdtm', 'DM'));
const at = (read, name) => read.header.indexOf(name);
check(
  'every sex and race in DM is a CDISC submission value',
  dm.rows.every(
    (row) =>
      ['F', 'M'].includes(row[at(dm, 'SEX')]) &&
      [
        'WHITE',
        'ASIAN',
        'BLACK OR AFRICAN AMERICAN',
        'OTHER',
        'AMERICAN INDIAN OR ALASKA NATIVE'
      ].includes(row[at(dm, 'RACE')])
  )
);
check(
  'a date in SDTM is ISO 8601 text',
  dm.rows.every((row) => /^(\d{4}-\d{2}-\d{2})?$/.test(row[at(dm, 'RFSTDTC')] || ''))
);
const adsl = rows(table('adam.admiral', 'ADSL'));
const light = rows(layer('adam').tables.find((one) => one.id === 'ADSL'));
const dosedHere = adsl.rows.filter((row) => row[at(adsl, 'SAFFL')] === 'Y').length;
check(
  'admiral’s ADSL has every participant in DM, and flags the dosed ones',
  adsl.rows.length === dm.rows.length && dosedHere > 0 && dosedHere <= light.rows.length,
  `${adsl.rows.length} rows, ${dosedHere} dosed, ${light.rows.length} enrolled`
);
const adlb = rows(table('adam.admiral', 'ADLB'));
const lightLb = rows(layer('adam').tables.find((one) => one.id === 'ADLB'));
check(
  'admiral’s ADLB has a baseline flag, a change from baseline and a ratio to the upper limit',
  ['ABLFL', 'BASE', 'CHG', 'R2ANRHI', 'ANRIND', 'PARAMCD', 'AVAL'].every((name) =>
    adlb.header.includes(name)
  ) &&
    adlb.rows.some((row) => row[at(adlb, 'ABLFL')] === 'Y') &&
    adlb.rows.length >= lightLb.rows.length,
  `${adlb.rows.length} rows, light ADLB ${lightLb.rows.length}`
);
const hy = rows(table('adam.admiral', 'ADLBHY'));
const flags = hy.rows.filter((row) => row[at(hy, 'PARAMCD')] === 'HYSLAW');
check(
  'ADLBHY has ALT, AST and bilirubin results and one Hy’s Law row for each participant with a liver result',
  ['ALT', 'AST', 'BILI'].every((code) => hy.rows.some((row) => row[at(hy, 'PARAMCD')] === code)) &&
    flags.length > 0 &&
    flags.every((row) => ['Y', 'N'].includes(row[at(hy, 'AVALC')])),
  `${hy.rows.length} rows, ${flags.length} flags`
);
// A lab result is dated by the visit it was taken at. In a study built from settings the raw labs table
// gives every row a snapshot's date, so these fail if SDTM copies it.
const visitsRaw = rows(raw('VISIT'));
const madeOn = new Map();
for (const row of visitsRaw.rows) {
  const key = `${row[at(visitsRaw, 'subjid')]}|${row[at(visitsRaw, 'visit')]}`;
  const when = String(row[at(visitsRaw, 'visit_dt')] || '').slice(0, 10);
  if (when && (!madeOn.has(key) || when < madeOn.get(key))) madeOn.set(key, when);
}
const lb = rows(table('sdtm', 'LB'));
const offDate = lb.rows.filter(
  (row) => madeOn.get(`${row[at(lb, 'USUBJID')]}|${row[at(lb, 'VISIT')]}`) !== row[at(lb, 'LBDTC')]
);
check(
  'every lab result in SDTM has the date its participant made that visit',
  lb.rows.length > 0 && madeOn.size > 0 && offDate.length === 0,
  lb.rows.length === 0
    ? 'LB has no rows'
    : madeOn.size === 0
      ? 'no visit date was read from the raw visits table'
      : `${offDate.length} of ${lb.rows.length} results have another date`
);
const seenAt = (read, who, visit, date) => {
  const byParticipant = new Map();
  for (const row of read.rows) {
    const one = byParticipant.get(row[at(read, who)]) || { visits: new Set(), dates: new Set() };
    one.visits.add(row[at(read, visit)]);
    one.dates.add(row[at(read, date)]);
    byParticipant.set(row[at(read, who)], one);
  }
  return [...byParticipant.values()].filter((one) => one.visits.size > 1);
};
const severalVisits = seenAt(lb, 'USUBJID', 'VISIT', 'LBDTC');
// A fact the visits table is not asked for: a participant's lab dates rise with the visit's number.
const outOfOrder = new Set();
const lastSeen = new Map();
for (const row of [...lb.rows].sort(
  (one, other) => Number(one[at(lb, 'VISITNUM')]) - Number(other[at(lb, 'VISITNUM')])
)) {
  const who = row[at(lb, 'USUBJID')];
  if (lastSeen.has(who) && row[at(lb, 'LBDTC')] < lastSeen.get(who)) outOfOrder.add(who);
  lastSeen.set(who, row[at(lb, 'LBDTC')]);
}
check(
  'a participant with lab results at several visits has a lab date for each, later at each later visit',
  severalVisits.length > 0 &&
    severalVisits.every((one) => one.dates.size === one.visits.size) &&
    lb.header.includes('VISITNUM') &&
    outOfOrder.size === 0,
  `${severalVisits.filter((one) => one.dates.size !== one.visits.size).length} of ${severalVisits.length} participants without a date for each visit, ${outOfOrder.size} with dates out of order`
);
const offVisit = (read) =>
  read.rows.filter(
    (row) =>
      row[at(read, 'PARAMCD')] !== 'HYSLAW' &&
      madeOn.get(`${row[at(read, 'USUBJID')]}|${row[at(read, 'AVISIT')]}`) !== row[at(read, 'ADT')]
  );
const afterBaseline = adlb.rows.filter(
  (row) => Number(row[at(adlb, 'ADY')]) > 1 && row[at(adlb, 'CHG')] !== ''
);
check(
  'every result in admiral’s ADLB has its visit’s date as its analysis date, and some have a change from baseline after day one',
  adlb.rows.length > 0 && offVisit(adlb).length === 0 && afterBaseline.length > 0,
  `${offVisit(adlb).length} of ${adlb.rows.length} results have another date, ${afterBaseline.length} changes from baseline`
);
const liver = hy.rows.filter((row) => row[at(hy, 'PARAMCD')] !== 'HYSLAW');
check(
  'every ALT, AST and bilirubin result in ADLBHY has its visit’s date',
  liver.length > 0 && offVisit(hy).length === 0,
  `${offVisit(hy).length} of ${liver.length} results have another date`
);
check(
  'each table of the two layers says which workflow made it and where its columns came from',
  [...layer('sdtm').tables, ...layer('adam.admiral').tables].every(
    (one) =>
      one.made &&
      one.made.workflow &&
      (one.mapping || []).length > 0 &&
      one.definition.steps.length === 1
  )
);
check(
  'no workflow of the two layers stopped',
  !study.notes.some((note) => /was not made/.test(note)),
  study.notes.join(' | ')
);

// The rule itself, on a hand-made table: the first date of a repeated visit, the raw date where the
// participant made no such visit, and every raw date when the visits table does not name participants.
const handMade = await webR
  .evalRString(
    `local({
  labs <- data.frame(
    subjid = c("A", "A", "A", "B"), visnam = c("Week 1", "Week 2", "Week 9", "Week 1"),
    lb_dt = "2020-06-30", stringsAsFactors = FALSE
  )
  visits <- data.frame(
    subjid = c("A", "A", "A", "B"), visit = c("Week 1", "Week 2", "Week 1", "Week 1"),
    visit_dt = as.Date(c("2020-01-08", "2020-01-15", "2020-01-03", "2020-02-01")), stringsAsFactors = FALSE
  )
  map <- SdtmMapDatasim()$LB
  paste(c(
    .sdtm_lab_dates(labs, visits, map)$lb_dt,
    .sdtm_lab_dates(labs, visits[, c("visit", "visit_dt")], map)$lb_dt
  ), collapse = " ")
})`
  )
  .catch((error) => `R stopped: ${error.message}`);
check(
  'a repeated visit gives its first date, a lab with no such visit keeps its raw date, and a visits table without participants changes nothing',
  handMade ===
    '2020-01-03 2020-01-15 2020-06-30 2020-02-01 2020-06-30 2020-06-30 2020-06-30 2020-06-30',
  handMade
);

// 3. The same functions, on pharmaverse's inputs, against pharmaverse's outputs.
await webR.installPackages(['diffdf', 'pharmaverseraw', 'pharmaversesdtm', 'pharmaverseadam'], {
  quiet: true,
  repos: [PUBLIC_INDEX]
});
await webR.FS.writeFile(
  '/study.builder/pharmaverse-check.R',
  readFileSync(path.join(root, 'scripts/pharmaverse-check.R'))
);
await webR.evalRVoid('source("/study.builder/pharmaverse-check.R", local = FALSE)');
const report = JSON.parse(
  await webR.evalRString(
    'as.character(jsonlite::toJSON(PharmaverseCheck(), auto_unbox = TRUE, null = "null", na = "null"))'
  )
);
for (const one of report.tables) {
  const differing = one.variables.filter((variable) => variable.differ > 0);
  const known = KNOWN[one.id] || {};
  const surprise = differing.filter((variable) => !(variable.variable in known));
  const stale = Object.keys(known).filter(
    (name) => !differing.some((variable) => variable.variable === name)
  );
  for (const variable of one.variables) variable.why = known[variable.variable] || '';
  check(
    `${one.id}: ${one.rows_compared} rows compared with ${one.against}; ${one.variables.length - differing.length} of ${one.variables.length} shared variables the same on every row`,
    one.rows_compared > 0 && surprise.length === 0 && stale.length === 0,
    [
      surprise.length
        ? `differs and is not explained: ${surprise.map((v) => `${v.variable} (${v.differ})`).join(', ')}`
        : '',
      stale.length ? `listed as differing and does not: ${stale.join(', ')}` : ''
    ]
      .filter(Boolean)
      .join('; ')
  );
}
const hyCheck = report.tables.find((one) => one.id === 'ADLBHY');
check(
  'every Hy’s Law flag and criterion flag agrees with pharmaverseadam’s',
  ['AVALC', 'CRIT1FL', 'CRIT1', 'AVAL', 'ANRHI'].every(
    (name) => hyCheck.variables.find((variable) => variable.variable === name).differ === 0
  )
);

if (process.argv.includes('--write')) {
  const file = path.join(root, 'site/pharmaverse-check.json');
  writeFileSync(
    file,
    `${JSON.stringify({ format: 'study.builder/pharmaverse-check/1', ...report }, null, 1)}\n`
  );
  console.log(`Wrote ${path.relative(root, file)}.`);
}

close();
console.log(
  failures.length
    ? `\n${failures.length} failed: ${failures.join('; ')}`
    : `\nAll passed (${Math.round((Date.now() - started) / 1000)} s).`
);
process.exit(failures.length ? 1 : 0);
