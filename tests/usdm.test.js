// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { Worker } from 'node:worker_threads';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import {
  ProtocolError,
  READY_PROTOCOLS,
  READ_LIMIT,
  ageSaid,
  armNames,
  armsSaid,
  notesInShort,
  protocolSent,
  protocolSettings,
  readProtocol,
  readUsdm
} from '../src/engine/protocol.js';
import { TEXT_LIMIT, cut, isLonger, plainText, tidy } from '../src/engine/plain.js';
import {
  LIMITS,
  readAssumptions,
  readEfficacy,
  readSettings,
  referenceArm
} from '../src/engine/core.js';
import { createBuilder, studyOf } from '../src/engine/build.js';
import { configOf, openStudy, readDocument, savedOf } from '../src/engine/saved.js';
import { mount } from '../src/app/widget.js';
import { protocolView } from '../src/study/protocol.js';
import { domOf } from '../src/shared/dom.js';
import { schemaProblems } from '../scripts/schema.mjs';

// What a protocol says of itself beyond its schedule: its titles, product,
// therapeutic area, planned age, eligibility criteria and arms' weights, and
// the list of what was not read. The expected values were read by hand from
// CDISC's files.

// For the tests with the most work: a slow machine may take this many ms in all.
const SLOW = 30000;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const textOf = (file) => readFileSync(path.join(root, file), 'utf8');
const json = (file) => JSON.parse(textOf(file));
const example = (file) => json(`vendor/cdisc-ddf-ra/${file}`);
const full = () => json('protocols/examples/full.protocol.json');
const minimal = () => json('protocols/examples/minimal.protocol.json');
const again = (value) => JSON.parse(JSON.stringify(value));

const LONG_TITLE =
  "Safety and Efficacy of the Xanomeline Transdermal Therapeutic System (TTS) in Patients with Mild to Moderate Alzheimer's Disease";

/** Each example: its facts, how many criteria of each kind, a few of them by place, and what the new notes say. */
const EXAMPLES = {
  'CDISC_Pilot_Study.json': {
    facts: {
      title: LONG_TITLE,
      acronym: 'LZZT',
      short_title: 'Xanomeline (LY246708)',
      therapeutic_area: "Mild to Moderate Alzheimer's Disease",
      // As the file spells it.
      product: 'Xinomiline',
      age: { min: 50, max: 100, unit: 'Year' }
    },
    criteria: [8, 23],
    inclusion: {
      0: 'Males and postmenopausal females at least 50 years of age.',
      2: 'MMSE score of 10 to 23.',
      3: 'Hachinski Ischemic Scale score of ≤4 (Attachment LZZT.8).'
    },
    exclusion: {
      4: 'Episode of depression meeting DSM-IV criteria within 3 months of screening.',
      5: 'A history within the last 5 years of the following:\n- Schizophrenia\n- Bipolar Disease\n- Ethanol or psychoactive drug abuse or dependence.'
    },
    notes: [
      "Not read, of the design: 1 more therapeutic area (Alzheimer's disease); 2 characteristics (EXTENSION, ADAPTIVE); 15 start and end rules; whether healthy volunteers take part (no).",
      'Not read, of the treatment: the dose, route and timing of 1 intervention (Xinomiline).',
      'Not read, of the schedule: 3 procedures; 2 conditions; where and how 12 visits take place.',
      'Not read, of the trial and its document: the sponsor (Eli Lilly); 2 other organizations; 1 site; 1 amendment; 1 date; 2 identifiers; 85 text sections.'
    ]
  },
  'devices.json': {
    facts: {
      title: LONG_TITLE,
      acronym: 'H2Q-MC-LZZT',
      short_title: 'Xanomeline (LY246708)',
      therapeutic_area: "Mild to Moderate Alzheimer's Disease",
      product: 'Brillo Product 1',
      age: { min: 50, max: 100, unit: 'Year' }
    },
    criteria: [3, 1],
    inclusion: {
      0: 'Subjects shall be between 50 years and 100 years',
      1: "Patients with Probable Mild to Moderate Alzheimer's Disease as defined by the NINCDS and the ADRDA guidelines (Attachment LZZT.7)",
      2: 'MMSE score of 10 to 23'
    },
    exclusion: {
      0: 'Persons who have previously completed or withdrawn from this study or any other study investigating xanomeline TTS or the oral formulation of xanomeline.'
    },
    notes: [
      "Not read, of the design: 1 more indication (Indication 2); 1 more therapeutic area (Alzheimer's disease); 2 cohorts (POP2, POP3); 15 start and end rules; whether healthy volunteers take part (no).",
      'Not read, of the treatment: the dose, route and timing of 2 interventions (Int Label 1, Int Label 2); 2 devices (New infusion pump, Injection).',
      'Not read, of the schedule: 3 procedures; where and how 12 visits take place.',
      'Not read, of the trial and its document: the sponsor (Eli Lilly); 3 other organizations; 3 sites; 1 amendment; 1 date; 2 identifiers; 133 text sections.'
    ]
  },
  'Alexion_NCT04573309_Wilsons.json': {
    facts: {
      title:
        'A Phase 2, Open-label Study to Assess Copper and Molybdenum Balance in Participants with Wilson Disease Treated with ALXN1840',
      short_title:
        'Copper and Molybdenum Balance in Participants with Wilson Disease Treated with ALXN1840',
      therapeutic_area: "Wilson's disease",
      product: 'ALXN1840',
      age: { min: 18, max: 100, unit: 'Year' }
    },
    criteria: [12, 19],
    inclusion: {
      0: 'Participants aged ≥ 18 at the time of signing the ICF.',
      7: 'Participants must be able to swallow intact ALXN1840 tablets.'
    },
    exclusion: {
      0: 'Decompensated cirrhosis or model for end-stage liver disease (MELD) score > 13.',
      3: 'Alanine aminotransferase (ALT) > 2 × upper limit of normal (ULN).'
    },
    notes: null // held in protocol.test.js, with the notes from before
  },
  'EliLilly_NCT03421379_Diabetes.json': {
    facts: {
      title:
        'A Phase 3 Study of Nasal Glucagon (LY900018) Compared to Intramuscular Glucagon for Treatment of Insulin-induced Hypoglycemia in Japanese Patients with Diabetes Mellitus',
      short_title:
        'A Study of Nasal Glucagon (LY900018) in Japanese Participants With Diabetes Mellitus',
      product: 'LY900018',
      // 18 to 64 in one cohort, 20 to 70 in the other.
      age: { min: 18, max: 70, unit: 'Year' }
    },
    criteria: [10, 26],
    inclusion: {
      3: 'are between 18 and 64 years old for T1DM, or between 20 and 70 years old for T2DM at the time of informed consent',
      9: 'are able and willing to give signed informed consent'
    },
    exclusion: {
      1: 'are Lilly employees',
      8: 'have received a total daily dose of insulin >1.2 U/kg at the time of screening'
    },
    notes: [
      'The file marks 2 interventions as experimental (LY900018, GlucaGen); the first was read as the product.',
      'The planned age is given by cohort (Type-1 Diabetes Mellitus Cohort 18 to 64 years, Type-2 Diabetes Mellitus Cohort 20 to 70 years); the lowest and the highest of them were read.',
      'Not read, of the design: 1 more indication (T2DM); 2 cohorts (Type-1 Diabetes Mellitus Cohort, Type-2 Diabetes Mellitus Cohort); 10 start and end rules; whether healthy volunteers take part (no).',
      'Not read, of the treatment: the dose, route and timing of 2 interventions (LY900018, GlucaGen).',
      'Not read, of the schedule: 8 procedures; 25 conditions; where and how 7 visits take place.',
      'Not read, of the trial and its document: the sponsor (Eli Lilly Japan K.K); 1 other organization; 1 amendment; 1 date; 2 identifiers; 112 text sections.'
    ]
  },
  'observational.json': {
    facts: {
      title: 'Something Very Official',
      acronym: 'SIMPLE',
      short_title: 'Something Brief',
      therapeutic_area: 'Type 2 diabetes',
      product: 'Int Label 1',
      age: { min: 18, max: 70, unit: 'Year' }
    },
    criteria: [2, 3],
    // The population has no planned age of its own for these to refer to, and one tag is misspelled.
    inclusion: {
      0: 'Subjects shall be between [min_age] and [max_age]',
      1: 'Subjects shall be between [min_age] and [max_agexxx]'
    },
    exclusion: {
      1: 'Pick up activity Demographics',
      2: 'If the value is equal to 1234.0'
    },
    notes: [
      'The planned age is given by cohort (COHORT1 18 to 30 years, COHORT2 31 to 70 years); the lowest and the highest of them were read.',
      '4 references in the eligibility criteria could not be resolved; their names stand in square brackets in the text (min_age, max_age, max_agexxx).',
      '1 reference in the design could not be resolved; its name stands in square brackets in the text (min_age).',
      'Not read, of the design: the study type (Observational Study); 1 more indication (Indication 2); 1 more therapeutic area (Diabetes mellitus (disorder)); 2 cohorts (COHORT1, COHORT2); 2 characteristics (EXTENSION, ADAPTIVE); 13 start and end rules; whether healthy volunteers take part (yes).',
      'Not read, of the treatment: the dose, route and timing of 2 interventions (Int Label 1, Int Label 2).',
      'Not read, of the schedule: 2 procedures; 3 conditions; where and how 6 visits take place.',
      'Not read, of the trial and its document: the sponsor (ACME Pharma); 6 other organizations; 3 sites; 4 amendments; 1 date; 5 identifiers; 6 text sections.'
    ]
  }
};
/** A protocol as a file from before has it: without the facts it could not hold. */
const asBefore = ({
  acronym,
  short_title,
  therapeutic_area,
  product,
  age,
  eligibility,
  ...rest
}) => ({
  ...rest,
  notes: (rest.notes || []).filter((note) => !note.startsWith('Not read'))
});
const FACTS = ['title', 'acronym', 'short_title', 'therapeutic_area', 'product', 'age'];
const factsOf = (protocol) =>
  Object.fromEntries(FACTS.filter((key) => key in protocol).map((key) => [key, protocol[key]]));

describe('what each of CDISC’s examples says of itself', () => {
  for (const [file, expected] of Object.entries(EXAMPLES)) {
    it(`${file}: titles, area, product, age, criteria, and what was not read`, () => {
      const protocol = readUsdm(example(file));
      expect(factsOf(protocol)).toEqual(expected.facts);
      const { inclusion, exclusion } = protocol.eligibility;
      expect([inclusion.length, exclusion.length]).toEqual(expected.criteria);
      for (const [at, said] of Object.entries(expected.inclusion)) expect(inclusion[at]).toBe(said);
      for (const [at, said] of Object.entries(expected.exclusion)) expect(exclusion[at]).toBe(said);
      for (const one of [...inclusion, ...exclusion]) {
        expect(one).not.toMatch(/<\/?(p|ul|ol|li|table|tr|td|b|usdm)\b|&#?\w+;/);
      }
      if (expected.notes)
        expect(protocol.notes.slice(-expected.notes.length)).toEqual(expected.notes);
      // Read back, it is the same: a saved file and a study's settings keep it whole.
      expect(readProtocol(again(protocol))).toEqual(protocol);
    });
  }

  it('keeps the shape of a long criterion: lists within lists, and a table as rows', () => {
    const { eligibility } = readUsdm(example('CDISC_Pilot_Study.json'));
    expect(eligibility.inclusion[4].split('\n').slice(0, 4)).toEqual([
      'CNS imaging (CT scan or MRI of brain) compatible with AD within past 1 year.',
      'The following findings are incompatible with AD:',
      '- Large vessel strokes',
      '  - Any definite area of encephalomalacia consistent with ischemic necrosis in any cerebral artery territory.'
    ]);
    expect(eligibility.exclusion[8]).toContain('- Resting heart rate <50 or >100 beats per minute');
    const medicines = eligibility.exclusion[22];
    expect(medicines).toContain('  Depakote® (valproic acid) | 2 weeks\n');
    expect(medicines.endsWith('for at least 3 months prior to enrollment.')).toBe(true);
    expect(medicines.length).toBeLessThan(TEXT_LIMIT);
  });

  it('reads the design’s therapeutic area, and never the sponsor’s business areas', () => {
    const alexion = example('Alexion_NCT04573309_Wilsons.json');
    expect(alexion.study.versions[0].businessTherapeuticAreas[0].decode).toBe('Alexion');
    alexion.study.versions[0].studyDesigns[0].therapeuticAreas = [];
    expect(readUsdm(alexion)).not.toHaveProperty('therapeutic_area');
  });
});

describe('choosing a title', () => {
  const titled = (titles) => {
    const usdm = example('observational.json');
    usdm.study.versions[0].titles = titles;
    return factsOf(readUsdm(usdm));
  };
  const title = (text, code, decode) => ({
    text,
    ...(code || decode ? { type: { code, decode } } : {})
  });

  it('goes by the code, or the words where the code is another, and not by place', () => {
    expect(
      titled([
        title('Short', 'C94108', 'Study Acronym'),
        title('For the public', 'C99905x3', 'Public Study Title'),
        title('The official one', 'C99905x2', 'Official Study Title')
      ])
    ).toMatchObject({ title: 'The official one', acronym: 'Short' });
    expect(
      titled([title('A', 'X1', 'Study Acronym'), title('B', 'X2', 'official study title')]).title
    ).toBe('B');
  });

  it('takes the public title with no official one, and the first where neither is marked, as before', () => {
    expect(titled([title('Short', 'C94108'), title('For the public', 'C99905x3')]).title).toBe(
      'For the public'
    );
    expect(titled([title('First'), title('Second')])).toMatchObject({ title: 'First' });
    expect(titled([title('First'), title('Second')])).not.toHaveProperty('acronym');
    // An official title with no text is none.
    expect(
      titled([title('First', 'C94108'), title(' ', 'C99905x2'), title('P', 'C99905x3')]).title
    ).toBe('P');
    expect(titled([]).title).toBe('');
    expect(titled(null).title).toBe('');
  });
});

describe('the product, the age and the version', () => {
  const changed = (change, file = 'devices.json') => {
    const usdm = example(file);
    const version = usdm.study.versions[0];
    change(version, version.studyDesigns[0], usdm);
    return readUsdm(usdm);
  };

  it('names the product an experimental intervention gives, else that intervention, else one marked investigational', () => {
    expect(changed((version) => (version.administrableProducts = [])).product).toBe('Int Label 1');
    // The placebo first in the file is not the product.
    expect(
      changed(
        (version) => (version.administrableProducts = []) && version.studyInterventions.reverse()
      ).product
    ).toBe('Int Label 1');
    expect(changed((version) => (version.studyInterventions = [])).product).toBe(
      'Brillo Product 1'
    );
    const none = changed((version) => {
      version.studyInterventions = [];
      version.administrableProducts = [];
    });
    expect(none).not.toHaveProperty('product');
    // An intervention of another design of the file is not this one's.
    expect(
      changed((version, design) => (design.studyInterventionIds = ['StudyIntervention_2'])).product
    ).toBe('Brillo Product 1');
  });

  it('reads an age with one end, and says when it cannot read one', () => {
    const aged = (range) =>
      changed((version, design) => {
        design.population.plannedAge = range;
      });
    const unit = (decode) => ({ standardCode: { decode } });
    expect(aged({ minValue: { value: 18, unit: unit('Year') } }).age).toEqual({
      min: 18,
      max: null,
      unit: 'Year'
    });
    const mixed = aged({
      minValue: { value: 6, unit: unit('Month') },
      maxValue: { value: 2, unit: unit('Year') }
    });
    expect(mixed).not.toHaveProperty('age');
    expect(mixed.notes).toContain('The planned age in the file could not be read as a range.');
    for (const bad of [
      { minValue: { value: 70 }, maxValue: { value: 18 } },
      { minValue: { value: '18' } },
      { minValue: { value: -1 } },
      'adults',
      [18, 70]
    ]) {
      expect(aged(bad), JSON.stringify(bad)).not.toHaveProperty('age');
    }
    expect([
      ageSaid({ min: 50, max: 100, unit: 'Year' }),
      ageSaid({ min: 18, max: null, unit: 'Year' }),
      ageSaid({ min: null, max: 17, unit: 'years' }),
      ageSaid({ min: 1, max: null, unit: 'Month' }),
      ageSaid({ min: 1, max: 2, unit: '' }),
      ageSaid(undefined)
    ]).toEqual([
      '50 to 100 years',
      '18 years and over',
      'Up to 17 years',
      '1 month and over',
      '1 to 2',
      ''
    ]);
  });

  it('reads a newer 4.x with a note that names its version, and 4.0 with none', () => {
    const versioned = (said) =>
      changed((version, design, usdm) => {
        usdm.usdmVersion = said;
      });
    expect(versioned('4.1.0').notes[0]).toBe(
      'The file is USDM version 4.1.0; it was read as version 4.0, so anything new in it is left out.'
    );
    for (const said of ['4.0.0', '4.0', '4', '']) {
      expect(versioned(said).notes[0], said).toMatch(/^3 other timelines/);
    }
  });

  it('counts what a sponsor added of its own', () => {
    const { notes } = changed((version, design) => {
      design.arms[0].extensionAttributes = [
        { id: 'E1', url: 'https://example.org/ratio', valueInteger: 2 }
      ];
    });
    expect(notes.at(-1)).toContain('1 extension of the sponsor’s own');
  });
});

describe('text with markup and references', () => {
  it('becomes plain text: words, not markup, and comparisons left whole', () => {
    for (const [given, expected] of [
      ['Resting rate <50 or >100', 'Resting rate <50 or >100'],
      ['a <b and c> d', 'a <b and c> d'],
      ['rate &lt;50 or &gt;100', 'rate <50 or >100'],
      ['&amp;lt;b&amp;gt;', '&lt;b&gt;'],
      ['30 kg/m<sup>2</sup>&nbsp;or&#160;more', '30 kg/m² or more'],
      ['one\ntwo', 'one\ntwo'],
      ['<p>one\n   two</p><p>three</p>', 'one two\nthree'],
      ['<table><tr><td>a</td><td></td><td>b</td></tr></table>', 'a | | b'],
      ['a<!-- unseen -->b', 'a b'],
      ['<script>alert(1)</script>safe', 'safe'],
      ['<img src=x onerror=alert(1)>safe', '[image] safe'],
      ['<unknown>stays</unknown>', '<unknown>stays</unknown>'],
      ['a\u202eb\u0000c\ud800d', 'ab c\ufffdd'],
      [42, ''],
      [null, '']
    ]) {
      expect(plainText(given).text, String(given)).toBe(expected);
    }
    // What comes out is read back unchanged: a `<` is not taken for markup later.
    const protocol = {
      ...minimal(),
      eligibility: { exclusion: ['rate <50 or >100 <b>not bold</b>'] }
    };
    expect(readProtocol(protocol).eligibility.exclusion).toEqual([
      'rate <50 or >100 <b>not bold</b>'
    ]);
  });

  const said = (given) => plainText(given).text;

  it('a power never runs into its number', () => {
    for (const [given, expected] of [
      ['platelets <100 × 10<sup>9</sup>/L', 'platelets <100 × 10⁹/L'],
      ['10<SUP class="x"><b>12</b></SUP> cells', '10¹² cells'],
      ['10<sup>-3</sup> and 10<sup>−3</sup>', '10⁻³ and 10⁻³'],
      ['10<sup>0.5</sup>', '10^0.5'],
      ['10<sup>9 cells</sup>/L', '10^(9 cells)/L'],
      ['2<sup>x</sup>', '2^x'],
      ['2<sup>n<sup>2</sup></sup>', '2^(n²)'],
      ['e<sup>−x<sup>2</sup></sup>', 'e^(−x²)'],
      ['x<sup>2<sup>3</sup></sup>', 'x^(2³)'],
      ['x<sup>a<sub>1</sub></sup>', 'x^(a₁)'],
      // Clear of what comes next, whether it is typed, raised or marked up.
      ['10<sup>3.5</sup>2', '10^(3.5)2'],
      ['10<sup>3.5</sup><b>2</b>', '10^(3.5)2'],
      ['x<sup>a</sup>.5', 'x^(a).5'],
      ['x<sup>a</sup>y', 'x^(a)y'],
      ['x<sup>a</sup> y', 'x^a y'],
      ['x<sup>a</sup><sub>1</sub>', 'x^(a)₁'],
      ['10<sup>2</sup>³', '10^(2)³'],
      // One power in two pieces is one.
      ['10<sup>−</sup><sup>3</sup>', '10⁻³'],
      ['10<sup>9</sup><sup>a</sup>', '10⁹^a'],
      ['x<sup>a</sup><sup>b</sup>', 'x^(a)^b'],
      ['x<sup>a</sup><sup>2</sup>', 'x^(a)²'],
      // One that nothing closes ends with its line.
      ['<ul><li>10<sup>9<li>next</ul>', '- 10⁹\n- next'],
      ['<p>10<sup>9<p>next 5<sup>2</sup></p>', '10⁹\nnext 5²'],
      ['10<sub>x\nnext', '10_x\nnext'],
      ['<table><tr><td>10<sup>9<p>a</p></td><td>b</td></tr></table>', '10⁹ a | b'],
      // A degree, and what only looks like one.
      ['37<sup>o</sup>C', '37°C'],
      ['≥98.6 <sup>0</sup><b>F</b>', '≥98.6 °F'],
      ['37<sup>°</sup>C', '37°C'],
      ['10<sup>0</sup>Cells', '10⁰Cells'],
      ['x<sup>o</sup>C', 'x^(o)C'],
      ['10<sup>0</sup> C', '10⁰ C'],
      // A line's break inside is a space.
      ['10<sup>9\n8</sup>/L', '10^(9 8)/L'],
      ['10<sup>9<br>8</sup>/L', '10^(9 8)/L'],
      ['<p>10<sup><p>9</p><p>8</p></sup>/L</p>', '10^(9 8) /L'],
      ['10<sup>3.5</sup>-2', '10^(3.5)-2'],
      ['Hemoglobin A<sup>1C</sup>', 'Hemoglobin A^1C'],
      ['10<sup>9 </sup>per liter', '10⁹ per liter'],
      ['10<sup>9', '10⁹'],
      ['<p>10<sup>9</p><p>next</p>', '10⁹\nnext'],
      ['a<sup></sup>b', 'ab'],
      // Raised for its looks only, and read the same on the line.
      ['the 5<sup>th</sup> dose of Depakote<sup>®</sup>', 'the 5th dose of Depakote®'],
      // Lowered: the same danger after a digit.
      ['CO<sub>2</sub>, log<sub>10</sub>2', 'CO₂, log₁₀2'],
      ['5<sub>1</sub>', '5₁'],
      ['5<sub>1c</sub>', '5_1c'],
      ['5<sub>1c</sub>7', '5_(1c)7'],
      ['x<sub>1.5a5</sub>2', 'x_(1.5a5)2'],
      // With a sign or a comparison it is a number of its own.
      ['n<sub>≥65</sub> = 5', 'n_(≥65) = 5'],
      ['T<sub>-1.5</sub>', 'T_(-1.5)'],
      ['T<sub>-1</sub>', 'T₋₁'],
      // After a letter it is part of a name.
      ['HbA<sub>1c</sub> ≥7', 'HbA1c ≥7'],
      ['AUC<sub>0-24h</sub>', 'AUC0-24h'],
      ['T<sub>1/2</sub>.', 'T1/2.'],
      ['C<sub>max</sub>', 'Cmax']
    ]) {
      expect(said(given), given).toBe(expected);
    }
  });

  it('a table’s row has a bar before every cell but the first, and stays on one line', () => {
    const rows = (inside) => said(`<table>${inside}</table>`);
    for (const [given, expected] of [
      ['<tr><td>a</td><td></td><td>c</td></tr>', 'a | | c'],
      ['<tr><td></td><td>b</td></tr>', '| b'],
      ['<tr><td>a</td><td> </td></tr>', 'a |'],
      ['<tr><th>ALT</th><td><p>2 ×</p><p>ULN</p></td><td>x<br>y</td></tr>', 'ALT | 2 × ULN | x y'],
      [
        '<tr><td><ul><li>a</li><li>b</li></ul></td><td>c</td></tr><tr><td>d</td></tr>',
        'a b | c\nd'
      ],
      // Cells and rows that nothing closes, which HTML allows.
      ['<tr><td>a<td>b<tr><td>c<td>d', 'a | b\nc | d'],
      ['<tr><td></td><td></td></tr><tr><td>a</td></tr>', 'a'],
      ['<tr><td>a<table><tr><td>b</td><td>c</td></tr></table></td><td>d</td></tr>', 'a b c | d'],
      ['<tr><td>10<sup>9</td><td>5</td></tr>', '10⁹ | 5']
    ]) {
      expect(rows(given), given).toBe(expected);
    }
    // After a table, and with a cell in none, text is as anywhere.
    expect(said('<table><tr><td>a</td></tr></table><p>b</p><p>c</p>')).toBe('a\nb\nc');
    expect(said('<td>a</td><p>b</p><p>c</p>')).toBe('a\nb\nc');
  });

  it('a text whose end is lost to a comment or an element that never ends says so', () => {
    for (const opened of ['<!-- ', '<title>', '<style>', '<script>', '<del>', '<svg>']) {
      const read = plainText(`<p>Kept.</p>${opened}lost`);
      expect(read, opened).toMatchObject({ text: 'Kept.…', cut: true });
      // With nothing after it, nothing is lost.
      expect(plainText(`<p>Kept.</p>${opened} `), opened).toMatchObject({
        text: 'Kept.',
        cut: false
      });
    }
    expect(plainText('a<!-- b -->c<title>d</title>e')).toEqual({
      text: 'a c e',
      unresolved: [],
      cut: false,
      out: { comment: 1, title: 1 }
    });
  });

  it('what is left out leaves a space and is counted, and an image is its words or says it is one', () => {
    for (const [given, text, out] of [
      ['age 18<del>65</del>75', 'age 18 75', { struck: 1 }],
      ['<s>a <s>b</s> c</s>d<strike>e</strike>', 'd', { struck: 2 }],
      ['<p>a</p><del><p>b</p><p>c</p></del><p>d</p>', 'a\nd', { struck: 1 }],
      ['5<del></del>6', '5 6', {}],
      ['18<svg><text>&lt; 5</text></svg>65', '18 65', { svg: 1 }],
      ['18<object data="x">or 5</object>65', '18 65', { object: 1 }],
      ['18<svg/>65', '18 65', {}],
      ['a <img src="x" alt="≥"> 5', 'a ≥ 5', { img: 1 }],
      ['1<img alt=5>2<img src="x" alt=""/>3', '1 5 2 [image] 3', { img: 2 }],
      ['<q>as told</q>', '"as told"', {}]
    ]) {
      expect(plainText(given), given).toMatchObject({ text, cut: false });
      expect(plainText(given).out, given).toEqual(out);
    }
  });

  it('styling strikes out, raises and lowers as the elements do', () => {
    for (const [given, text, struck = 0] of [
      ['≥ <span style="text-decoration:line-through">18</span>20', '≥ 20', 1],
      [
        '5<b style="color:red; TEXT-DECORATION: underline line-through !important">1</b>6',
        '5 6',
        1
      ],
      ["5<font style='text-decoration-line:line-through'>1<font>2</font>3</font>6", '5 6', 1],
      ['<p>a</p><p style="text-decoration:line-through">5</p><p>b</p>', 'a\nb', 1],
      [
        '<table><tr><td>a</td><td style="text-decoration:line-through">5</td><td>c</td></tr></table>',
        'a | | c',
        1
      ],
      ['<span style="text-decoration:underline">5</span>6', '56'],
      ['<span style="text-decoration:line-through;text-decoration:none">5</span>', '5'],
      ['10<span style="vertical-align:super">9</span>/L', '10⁹/L'],
      ['10<span style=vertical-align:super>9</span>/L', '10⁹/L'],
      ['10<span style="vertical-align: super"><span>3</span>.5</span>2', '10^(3.5)2'],
      ['CO<span style="font-size:8pt; vertical-align:sub">2</span>', 'CO₂'],
      ['10<sup style="vertical-align:super">9</sup>', '10⁹'],
      ['1<span style="vertical-align:top">0</span><b style="vertical-align:middle">5</b>', '105'],
      ['<table><tr><td style="vertical-align:super">a</td></tr></table>', 'a']
    ]) {
      expect(plainText(given), given).toMatchObject({ text, cut: false });
      expect(plainText(given).out, given).toEqual(struck ? { struck } : {});
    }
  });

  it('a gap stays where a cell, a stray end or an emptied power was', () => {
    for (const [given, expected] of [
      ['<table><tr><td>5</td>6</tr></table>', '5 6'],
      ['<table><tr>5<td>6</td></tr></table>', '5 6'],
      ['5</sup>6</sub>7', '5 6 7'],
      ['5<sup><s>2</s></sup>6', '5 6'],
      ['5<sub><!-- 2 --></sub>6', '5 6'],
      ['5<span style="vertical-align:super"><s>2</s></span>6', '5 6']
    ]) {
      expect(said(given), given).toBe(expected);
    }
  });

  it('a control character is the sign it was in Windows-1252, a line’s end or a space', () => {
    for (const [given, expected] of [
      ['18&#150;65 years', '18–65 years'],
      ['18&#x96;65 years', '18–65 years'],
      ['&#150;5', '–5'],
      ['&#147;a&#148;&#133;', '“a”…'],
      ['&#129;5&#30;6', '5-6'],
      ['1&#0;2&#7;3&#127;4', '1 2 3 4'],
      ['5&#1114112;6&#55296;7', '5\ufffd6\ufffd7'],
      ['18\u009665 years', '18–65 years'],
      ['18\u001e65 years', '18-65 years'],
      ['18\u000b65\u000c70\u008575', '18\n65\n70\n75'],
      ['18\u000765\u001f70\u007f75', '18 65 70 75'],
      ['18\u00ad65, hypo\u00adgly\u00adcemia', '18-65, hypoglycemia'],
      ['18\ufffe65', '18\ufffd65']
    ]) {
      expect(said(given), given).toBe(expected);
      // A saved protocol, or one by hand, holds no references: the raw ones alone.
      if (given.includes('&')) continue;
      const by = { ...full(), product: given, eligibility: { inclusion: [given] } };
      const read = readProtocol(by);
      expect(read.eligibility.inclusion, given).toEqual([expected]);
      expect(read.product, given).toBe(expected.replaceAll('\n', ' '));
      expect(readProtocol(again(read))).toEqual(read);
    }
    expect(said('<p>18\u000b65</p>')).toBe('18 65');
  });

  it('takes for markup only what is markup beyond doubt', () => {
    for (const typed of [
      'E/A <E:A 0.8 and > 2',
      'E/A <E:A> 2',
      'BSA <body surface 10% and > 5',
      'a <b = 5 and c> d',
      'a <b x=5> c',
      'p <i.v. 5 mg> q',
      'a <s and b> c',
      '5 </b 6> 7',
      '<foo:bar>5</foo:bar>',
      '<m:t x="1">5</m:t>'
    ]) {
      expect(plainText(typed), typed).toMatchObject({ text: typed, out: {} });
    }
    for (const [given, expected] of [
      ['<xhtml:p class="a">one</xhtml:p><xhtml:p>two</xhtml:p>', 'one\ntwo'],
      ['<p class=MsoNormal>10<html:sup>9</html:sup><o:p></o:p></p>', '10⁹'],
      ['<td nowrap width=5 v:x="1" data-a=2>a</td>', 'a'],
      ['<html:del>5</html:del>6', '6']
    ]) {
      expect(said(given), given).toBe(expected);
    }
  });

  // What no example can hold in full: whatever is left out, or is not
  // understood, never joins what stood on its two sides, and leaves a trace.
  describe('for texts made at random', () => {
    /** The same numbers every run: a small generator with a seed. */
    const random = (seed) => {
      let state = seed;
      return (below) => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return Math.floor((state / 2 ** 32) * below);
      };
    };
    const SIGNS = ['', '', '-', '+', '<', '>', '≤', '≥', '±', '&lt;', '&gt;', '&#150;', '&minus;'];
    const seen = (typed) =>
      typed
        .replace('&lt;', '<')
        .replace('&gt;', '>')
        .replace('&#150;', '–')
        .replace('&minus;', '−');
    /** What may stand between two numbers: as typed, whether `out` counts it, and what of it must show. */
    const BETWEEN = [
      ...[
        0, 1, 7, 8, 0xb, 0xc, 0xe, 0x1b, 0x1e, 0x1f, 0x7f, 0x80, 0x81, 0x85, 0x8d, 0x96, 0x9f, 0xad
      ]
        .map((code) => [String.fromCharCode(code), `&#${code};`, `&#x${code.toString(16)};`])
        .flat()
        .map((typed) => [typed]),
      ...['\ud800', '\udc00', '\ufffe', '&#55296;', '&#9999999;', '&thinsp;', '&nosuch;'].map(
        (typed) => [typed]
      ),
      ...['<foo>', '</foo>', '<foo a="7">', '<E:A>', '<x:y 7>', '<b 7>', '<p and 7>'].map(
        (typed) => [typed, 0, typed]
      ),
      ['<!-- 7 -->', 1],
      ['<!---->', 0],
      ...'script style template title head svg iframe object del s strike'
        .split(' ')
        .flatMap((name) => [
          [`<${name}>7</${name}>`, 1],
          [`<${name} class="a"> &lt; 7 </${name}>`, 1],
          [`<x:${name}>7</x:${name}>`, 1],
          [`<${name}></${name}>`, 0]
        ]),
      ['<del>7<del>7</del>7</del>', 1],
      ['</sup>'],
      ['</sub>'],
      ['<sup><s>7</s></sup>', 1],
      ['<sub><!--7--></sub>', 1],
      ...['span', 'b', 'font'].flatMap((name) => [
        [`<${name} style="text-decoration:line-through">7</${name}>`, 1],
        [`<${name} style="vertical-align:super">7</${name}>`, 0, '⁷'],
        [`<${name} style="vertical-align:sub">7.5</${name}>`, 0, '7.5']
      ]),
      ['<sup>7</sup><sup>7</sup>', 0, '⁷⁷'],
      ['<sup>7</sup><sup>a</sup>', 0, '⁷^'],
      ['<sup>a</sup><sup>7</sup>', 0, '⁷'],
      ['<sup>o</sup>C ', 0, '°C'],
      ['<sup>0</sup>F ', 0, '°F'],
      ['n<sub>≥7</sub>', 0, 'n_(≥7)'],
      ['T<sub>-7.5</sub>', 0, 'T_(-7.5)'],
      ['<p>7<sup>7<p>', 0, '7'],
      ['<table><tr>', 0],
      ['<table><tr><td>7</td>', 0, '7'],
      ['<table><tr>7<td>', 0, '7'],
      ['<table><tr><td style="text-decoration:line-through">7</td>', 1],
      ['<img src="x">', 1, '[image]'],
      ['<img alt="7"/>', 1, '7'],
      ...[
        ['7', '⁷', '₇'],
        ['-7', '⁻⁷', '₋₇'],
        ['7.5', '7.5', '7.5'],
        ['7c', '7c', '7c'],
        ['7<br>7', '7 7', '7 7'],
        ['7\n7', '7 7', '7 7'],
        ['<p>7</p>', '⁷', '₇'],
        ['7 ', '⁷', '₇'],
        ['7<sup>7</sup>', '7⁷', '7⁷'],
        ['c<sub>7</sub>', 'c₇', 'c₇'],
        ['<!--7-->7', '⁷', '₇', 1],
        ['<img>', '[image]', '[image]', 1]
      ].flatMap(([inside, raised, lowered, count = 0]) => [
        [`<sup>${inside}</sup>`, count, raised],
        [`<sub>${inside}</sub>`, count, lowered]
      ])
    ];
    const INSIDE = [
      (text) => text,
      (text) => `<p>${text}</p>`,
      (text) => `<ul><li>${text}</li></ul>`,
      (text) => `<table><tr><td>${text}</td><td>x</td></tr></table>`,
      (text) => `<div><b>${text}</b></div>`,
      (text) => `<sup>x ${text}</sup>`
    ];
    /** Where a number stands whole from a place on: no digit or point runs into it. */
    const place = (text, number, from) => {
      for (let at = text.indexOf(number, from); at >= 0; at = text.indexOf(number, at + 1)) {
        const after = text.slice(at + number.length);
        if (!/[\d.]$/.test(text.slice(0, at)) && !/^\.?\d/.test(after)) return at;
      }
      return -1;
    };

    it('no two numbers join, no sign is lost, and what is left out is counted', () => {
      const pick = random(20261223);
      const any = (from) => from[pick(from.length)];
      for (let round = 0; round < 20000; round += 1) {
        const number = () =>
          `${any(SIGNS)}${100 + pick(800)}${pick(3) ? '' : `.${1 + pick(9)}`}`.replaceAll('7', '6');
        const numbers = [number()];
        const between = [];
        let text = numbers[0];
        for (let more = 1 + pick(4); more; more -= 1) {
          between.push(any(BETWEEN));
          numbers.push(number());
          text += between.at(-1)[0] + numbers.at(-1);
        }
        const given = any(INSIDE)(text);
        const read = plainText(given);
        const why = `${JSON.stringify(given)} gives ${JSON.stringify(read.text)}`;
        let at = 0;
        numbers.forEach((one, index) => {
          const found = place(read.text, seen(one), at);
          if (found < 0) throw new Error(`${seen(one)} is not whole: ${why}`);
          const shows = index && between[index - 1][2];
          if (shows && !read.text.slice(at, found).includes(shows))
            throw new Error(`${shows} is gone: ${why}`);
          at = found + seen(one).length;
        });
        const counted = Object.values(read.out).reduce((sum, one) => sum + one, 0);
        const expected = between.reduce((sum, [, count = 0]) => sum + count, 0);
        if (counted !== expected) throw new Error(`${counted} counted, not ${expected}: ${why}`);
        if (read.cut || tidy(read.text) !== read.text) throw new Error(why);
      }
    });

    it('a comparison typed with an element’s name stays whole', () => {
      const pick = random(7);
      const any = (from) => from[pick(from.length)];
      const names = 'a b i s p q u body title head table th del object E:A i:e o:p usd label'.split(
        ' '
      );
      const words = [
        '5',
        '0.8',
        '10%',
        'and',
        'or',
        'surface',
        '= 5',
        'x=5',
        '-3',
        'mg/dL',
        'open'
      ];
      for (let round = 0; round < 5000; round += 1) {
        const inside = Array.from({ length: 1 + pick(4) }, () => any(words)).join(' ');
        const typed = `BSA <${any(names)} ${inside} and > ${pick(100)} kg`;
        expect(plainText(typed)).toEqual({ text: typed, unresolved: [], cut: false, out: {} });
      }
    });

    it('a saved text keeps its numbers apart too', () => {
      const pick = random(3);
      for (let round = 0; round < 3000; round += 1) {
        const code = pick(0xa0);
        const typed = `18${String.fromCharCode(code)}65`;
        if (code >= 0x30 && code <= 0x39) continue;
        const [read] = readProtocol({ ...minimal(), eligibility: { inclusion: [typed] } })
          .eligibility.inclusion;
        expect(read, `${code}`).toMatch(/^18[^\d]65$/);
      }
    });
  });

  it('knows Latin-1’s named letters and signs', () => {
    expect(
      said('Sj&ouml;gren, M&eacute;ni&egrave;re, Beh&ccedil;et, &Aring; 5&nbsp;&micro;g')
    ).toBe('Sjögren, Ménière, Behçet, Å 5 µg');
    // The browser's own list, but for the no-break space and the soft hyphen.
    const box = document.createElement('div');
    const names =
      'cent pound yen sect uml copy ordf laquo not reg macr deg plusmn acute para middot cedil sup1 raquo frac14 frac34 iquest Agrave AElig ETH Ntilde times Oslash THORN szlig agrave aelig eth ntilde divide oslash thorn yuml';
    for (const name of names.split(' ')) {
      box.innerHTML = `&${name};`;
      expect(said(`a&${name};b`), name).toBe(`a${box.textContent}b`);
    }
    expect(said('hypo&shy;glycemia, 18&shy;65')).toBe('hypoglycemia, 18-65');
    expect(
      said('&minus;5, 1&thinsp;000, 1&frasl;2, &Omega;, 5&percnt;, &leq;3, &apos;, &Dagger;')
    ).toBe("−5, 1 000, 1⁄2, Ω, 5%, ≤3, ', ‡");
    expect(said('&nosuch; &toString; &constructor;')).toBe('&nosuch; &toString; &constructor;');
  });

  it('a length is counted in characters, as the schema counts it', () => {
    const wide = '😀'.repeat(TEXT_LIMIT);
    expect([isLonger(wide, TEXT_LIMIT), isLonger(`${wide}x`, TEXT_LIMIT)]).toEqual([false, true]);
    expect(plainText(wide)).toMatchObject({ text: wide, cut: false });
    expect([...plainText(`${wide}x`).text]).toHaveLength(TEXT_LIMIT);
    expect(cut('a😀b', 2)).toBe('a…');
    const schema = json('protocols/protocol.schema.json');
    const fits = { ...minimal(), product: wide };
    expect(schemaProblems(schema, fits)).toEqual([]);
    expect(readProtocol(fits).product).toBe(wide);
    const over = { ...minimal(), product: `${wide}x` };
    expect(schemaProblems(schema, over)).toHaveLength(1);
    expect(() => readProtocol(over)).toThrow(/longer than 10,000 characters/);
  });

  it('a hostile text takes little time and keeps to the limit', () => {
    const started = Date.now();
    for (const piece of [
      '<',
      '<a ',
      '<!--',
      '<p title="',
      '<style>',
      '&amp;',
      '<ul><li>a',
      '<td>a</td>',
      '<table><tr><td>',
      '<table><tr><td>a',
      '<sup>1',
      '<sup>1<p>',
      '<span style="vertical-align:super">1',
      '<span style="text-decoration:line-through">1</span>',
      '<sup>a</sup>',
      '<sup>1</sup><p>',
      '<sup>1</sup>',
      '<usdm:tag name="x"/>',
      '<usdm:tag name="',
      '\n',
      ' ',
      'a'
    ]) {
      const read = plainText(piece.repeat(200000));
      expect(read.text.length, piece).toBeLessThanOrEqual(TEXT_LIMIT);
      expect(tidy(read.text), piece).toBe(read.text);
    }
    plainText(`<${'a'.repeat(1e6)}`);
    plainText(`<usdm:tag ${'a'.repeat(1e6)}/>`);
    expect(Date.now() - started).toBeLessThan(3000);
  });

  it('a reference reads only what the file itself holds, once, and never an inherited property', () => {
    const usdm = example('observational.json');
    const version = usdm.study.versions[0];
    const tag = '<usdm:tag name="xxxx"/>';
    version.eligibilityCriterionItems.forEach((item) => {
      item.dictionaryId = 'SyntaxTemplateDictionary_3';
      item.text = tag;
    });
    const map = version.dictionaries.find((one) => one.id === 'SyntaxTemplateDictionary_3')
      .parameterMaps[0];
    const readAs = (reference) => {
      map.reference = reference;
      return readUsdm(usdm).eligibility.inclusion[0];
    };
    const ref = (id, attribute) =>
      `<usdm:ref klass="Activity" id="${id}" attribute="${attribute}"></usdm:ref>`;
    expect(readAs(ref('Activity_1', 'label'))).toBe('Demographics');
    expect(readAs('18 years')).toBe('18 years');
    for (const [id, attribute] of [
      ['Activity_1', 'constructor'],
      ['Activity_1', '__proto__'],
      ['nowhere', 'label'],
      ['https://example.org/x.json', 'label'],
      ['../../etc/passwd', 'label'],
      ['Activity_1', 'biomedicalConceptIds']
    ]) {
      expect(readAs(ref(id, attribute)), `${id} ${attribute}`).toBe('[xxxx]');
    }
    // A text that refers to itself stops at the first turn.
    version.eligibilityCriterionItems[0].id = 'Loop';
    version.studyDesigns[0].eligibilityCriteria[0].criterionItemId = 'Loop';
    expect(readAs(ref('Loop', 'text'))).toBe('[xxxx]');
  });
});

const SHORTENED =
  '1 eligibility criterion was shortened, with an ellipsis where the text ends: a criterion is cut at 10,000 characters, a text it refers to at 1,000, and either at a comment, or a part that is left out, that never ends.';

describe('criteria that are damaged, linked or too many', () => {
  const INCLUSION = { code: 'C25532' };
  const withCriteria = (criteria, items) => {
    const usdm = example('observational.json');
    usdm.study.versions[0].eligibilityCriterionItems = items;
    usdm.study.versions[0].studyDesigns[0].eligibilityCriteria = criteria;
    return readUsdm(usdm);
  };
  const item = (id, text) => ({ id, text });
  const criterion = (id, more = {}) => ({
    id,
    category: INCLUSION,
    criterionItemId: `i${id}`,
    ...more
  });

  it('follows the file’s own links for the order, and a loop of links ends', () => {
    const items = ['a', 'b', 'c'].map((id) => item(`i${id}`, id));
    expect(
      withCriteria(
        [
          criterion('c', { previousId: 'b' }),
          criterion('a', { nextId: 'b' }),
          criterion('b', { previousId: 'a', nextId: 'c' })
        ],
        items
      ).eligibility.inclusion
    ).toEqual(['a', 'b', 'c']);
    expect(
      withCriteria(
        [
          criterion('a', { previousId: 'b', nextId: 'b' }),
          criterion('b', { previousId: 'a', nextId: 'a' })
        ],
        items
      ).eligibility.inclusion
    ).toEqual(['a', 'b']);
  });

  it('says how many it left out, and why', () => {
    const read = withCriteria(
      [
        criterion('a'),
        criterion('b'),
        criterion('c', { category: { decode: 'Something else' } }),
        null,
        7,
        criterion('d', { category: { decode: 'Exclusion Criteria' } })
      ],
      [item('ia', 'kept'), item('ib', '<p> </p>'), item('id', 'x'.repeat(TEXT_LIMIT + 5)), null]
    );
    expect(read.eligibility.inclusion).toEqual(['kept']);
    expect(read.eligibility.exclusion[0]).toHaveLength(TEXT_LIMIT);
    expect(read.notes).toContain(
      'Eligibility criteria left out: 1 with no text, 1 marked neither inclusion nor exclusion.'
    );
    expect(read.notes).toContain(SHORTENED);
    const many = Array.from({ length: 1003 }, (_, at) => criterion(at));
    // One that comes to nothing is looked at too, and counts.
    const hollow = withCriteria(many, []);
    expect(hollow).not.toHaveProperty('eligibility');
    expect(hollow.notes).toContain(
      'Eligibility criteria left out: 1000 with no text, 3 past the first 1,000.'
    );
    const crowd = withCriteria(
      many,
      many.map((one) => item(one.criterionItemId, 'x'))
    );
    expect(crowd.eligibility.inclusion).toHaveLength(1000);
    expect(crowd.notes).toContain('Eligibility criteria left out: 3 past the first 1,000.');
    expect(withCriteria('none', {})).not.toHaveProperty('eligibility');
  });
});

describe('references and the work a file may ask for', () => {
  const INCLUSION = { code: 'C25532' };
  /** The observational example with criteria of its own, and elements they may refer to. */
  const reading = (texts, elements = [], criteria = texts.map((_, at) => at)) => {
    const usdm = example('observational.json');
    const version = usdm.study.versions[0];
    version.notes = elements;
    version.eligibilityCriterionItems = texts.map((text, at) => ({ id: `i${at}`, text }));
    version.studyDesigns[0].eligibilityCriteria = criteria.map((of, at) => ({
      id: `c${at}`,
      category: INCLUSION,
      criterionItemId: `i${of}`
    }));
    const started = performance.now();
    const protocol = readUsdm(usdm);
    return { protocol, took: performance.now() - started };
  };
  const ref = (id) => `<usdm:ref klass="Note" id="${id}" attribute="text"></usdm:ref>`;

  it('a reference left open within a text that is referred to is counted and named', () => {
    const { protocol } = reading(
      [`Age ${ref('N')}`, `Again ${ref('N')} and ${ref('nowhere')}`],
      [{ id: 'N', text: 'from <usdm:tag name="min_age"/> on' }]
    );
    expect(protocol.eligibility.inclusion).toEqual([
      'Age from [min_age] on',
      'Again from [min_age] on and [text]'
    ]);
    expect(protocol.notes).toContain(
      '3 references in the eligibility criteria could not be resolved; their names stand in square brackets in the text (min_age, text).'
    );
  });

  it('a referred text with paragraphs stays on its row’s line in a table', () => {
    const { protocol } = reading(
      [`<table><tr><td>a</td><td>${ref('N')}</td><td>c</td></tr></table>`],
      [{ id: 'N', text: '<p>one</p><p>two</p>' }]
    );
    expect(protocol.eligibility.inclusion).toEqual(['a | one two | c']);
  });

  it('what was left out of the texts, those referred to and the titles is said', () => {
    const { protocol } = reading(
      [`<del>5</del>6 ${ref('N')}`, '<!-- a --><img alt="b">', '<del>all of it</del>'],
      [{ id: 'N', text: '<s>7</s>8<svg><text>9</text></svg><img>' }]
    );
    expect(protocol.eligibility.inclusion).toEqual(['6 8 [image]', 'b']);
    expect(protocol.notes).toContain(
      'Left out of the titles, the eligibility criteria and the design: 3 struck-out parts, 1 comment, 1 svg element.'
    );
    expect(protocol.notes).toContain(
      'The titles, the eligibility criteria and the design hold 2 images; each stands as the words the file gives for it, or as [image].'
    );
  });

  it('a referred text that is cut makes the criterion one that was shortened', () => {
    const { protocol } = reading([ref('N')], [{ id: 'N', text: 'x'.repeat(5000) }]);
    expect(protocol.eligibility.inclusion[0]).toBe(`${'x'.repeat(999)}…`);
    expect(protocol.notes).toContain(SHORTENED);
  });

  it('a small file that points at one long text many times is read at once', () => {
    const long = '<p>'.repeat(66000);
    const elements = [{ id: 'N', text: `${long}z` }];
    const pointed = reading([ref('N').repeat(3000)], elements);
    expect(pointed.protocol.eligibility.inclusion[0]).toBe('z'.repeat(3000));
    expect(pointed.took).toBeLessThan(2000);
    // The same from many criteria, and one long text that comes to nothing.
    const shared = reading([ref('N'), long], elements, Array(5000).fill(0));
    expect(shared.protocol.eligibility.inclusion).toHaveLength(1000);
    expect(shared.took).toBeLessThan(2000);
    const empty = reading([long], [], Array(5000).fill(0));
    expect(empty.protocol).not.toHaveProperty('eligibility');
    expect(empty.protocol.notes).toContain(
      'Eligibility criteria left out: 1000 with no text, 4000 past the first 1,000.'
    );
    expect(empty.took).toBeLessThan(2000);
  });

  it(
    'all the texts of a file together are read up to one limit, and a note says when it is met',
    () => {
      const long = `${'<b></b>'.repeat(28000)}z`;
      const { protocol, took } = reading(Array(1000).fill(long));
      const read = Math.floor(READ_LIMIT / (long.length + 100));
      expect(protocol.eligibility.inclusion.length).toBeGreaterThan(read - 3);
      expect(protocol.eligibility.inclusion.length).toBeLessThanOrEqual(read);
      expect(protocol.notes).toContain(
        `Eligibility criteria left out: ${1000 - protocol.eligibility.inclusion.length} not reached.`
      );
      expect(protocol.notes).toContain(
        'The titles, the eligibility criteria, the design and what they refer to come to more than the 10,000,000 characters that are read of a file, markup included; the rest was left out.'
      );
      expect(took).toBeLessThan(5000);
      // Many small powers side by side are one, and cost no more for it.
      const powers = reading(Array(10).fill('<sup>1</sup>'.repeat(16000)));
      expect(powers.took).toBeLessThan(5000);
      // CDISC's own files are far from it.
      for (const file of Object.keys(EXAMPLES)) {
        expect(readUsdm(example(file)).notes.join(' '), file).not.toContain('characters');
      }
    },
    SLOW
  );

  it(
    'many texts past the read limit cost about what a few do',
    () => {
      const long = `${'<b></b>'.repeat(28000)}z`;
      const best = (count) =>
        Math.min(...[1, 2, 3].map(() => reading(Array(count).fill(long)).took));
      const just = best(Math.floor(READ_LIMIT / (long.length + 100)) + 10);
      const four = best(4 * (Math.floor(READ_LIMIT / (long.length + 100)) + 10));
      // Four times the texts, the extra ones past the limit: not far from the same time.
      expect(four).toBeLessThan(3 * just + 100);
    },
    SLOW
  );

  it('an objective of nothing but opening brackets takes no time, and is read as a criterion is', () => {
    const usdm = example('observational.json');
    const [objective] = usdm.study.versions[0].studyDesigns[0].objectives;
    const readAs = (text) => {
      objective.text = text;
      return readUsdm(usdm).design.objectives[0].text;
    };
    const started = performance.now();
    const long = readAs('<'.repeat(200000));
    expect(performance.now() - started).toBeLessThan(1000);
    expect(long).toHaveLength(TEXT_LIMIT);
    expect(long.endsWith('…')).toBe(true);
    objective.text = '<'.repeat(200000);
    expect(readUsdm(usdm).notes).toContain(
      '1 text of the design was shortened, with an ellipsis where the text ends.'
    );
    for (const text of ['a<b>c', 'a<<b>c>d', '<p>a</p> b <', 'x < y', 'a><b', '<>z', 'plain']) {
      expect(readAs(text), text).toBe(plainText(text).text.replace(/\s+/g, ' '));
    }
    // What is not markup beyond doubt stays as typed, a comparison above all.
    expect(readAs('HbA1c <7% or >10%')).toBe('HbA1c <7% or >10%');
    expect(readAs('a <b and c> d')).toBe('a <b and c> d');
  });

  it('the two texts the older reading lost are whole', () => {
    // It dropped whatever stood between a < and the next >.
    const alexion = readUsdm(example('Alexion_NCT04573309_Wilsons.json'));
    const safety = alexion.design.objectives
      .flatMap((objective) => objective.endpoints)
      .find((endpoint) => endpoint.id === 'Endpoint_8');
    // Five list items, each with its mark, on one line as every text of the design is.
    expect(safety.text).toBe(
      [
        '- Treatment emergent adverse events (TEAEs)/serious adverse events (SAEs)',
        '- Clinical laboratory assessments (serum chemistry, hematology, coagulation, and urinalysis)',
        '- Physical examinations',
        '- Heart rate, intervals (PR, QRS, QT and QTc), and clinically significant electrocardiogram (ECG) findings as determined by triplicate 12-lead ECG',
        '- Vital sign assessments (blood pressure and heart rate)'
      ].join(' ')
    );
    const observational = readUsdm(example('observational.json'));
    expect(observational.design.objectives[1].text).toBe(
      'The secondary efficacy objective for this study is to evaluate the efficacy of TCZ compared with placebo in combination with SOC for the treatment of severe COVID-19 pneumonia over the age of [min_age]'
    );
    // A comparison in an endpoint stays as typed.
    expect(
      observational.design.objectives
        .flatMap((objective) => objective.endpoints)
        .map((one) => one.text)
    ).toContain(
      'Time to clinical improvement (TTCI) defined as a National Early Warning Score 2 (NEWS2) of <=2 maintained for 24 hours'
    );
    // Read back, they are the same.
    expect(readProtocol(JSON.parse(JSON.stringify(alexion))).design).toEqual(alexion.design);
  });

  it('a design kept in a file keeps a < as typed', () => {
    const kept = readProtocol({
      ...minimal(),
      design: {
        objectives: [
          {
            text: 'Keep HbA1c <7% or >10% <b>here</b>',
            endpoints: [{ id: 'E1', text: 'Line one\nLine two <3' }]
          }
        ],
        arms: [{ name: 'A <1', about: 'x < y' }]
      }
    });
    expect(kept.design.objectives[0].text).toBe('Keep HbA1c <7% or >10% <b>here</b>');
    expect(kept.design.objectives[0].endpoints[0].text).toBe('Line one Line two <3');
    expect(kept.design.arms[0]).toEqual({ name: 'A <1', about: 'x < y' });
  });
});

describe('what else a note says of a file', () => {
  const notesOf = (change, file = 'devices.json') => {
    const usdm = example(file);
    const version = usdm.study.versions[0];
    change(version, version.studyDesigns[0]);
    return readUsdm(usdm);
  };
  const about = (protocol, of) =>
    protocol.notes.find((note) => note.startsWith(`Not read, of ${of}`)) || '';

  it('the study type only when it is not interventional, and whether healthy volunteers take part', () => {
    const typed = (studyType) =>
      about(
        notesOf((version, design) => (design.studyType = studyType)),
        'the design'
      );
    expect(typed({ code: 'C16084', decode: 'Observational Study' })).toContain(
      'design: the study type (Observational Study); '
    );
    expect(typed({ code: 'X', decode: 'Interventional Study' })).not.toContain('study type');
    expect(typed(null)).not.toContain('study type');
    const healthy = (population, cohort) =>
      about(
        notesOf((version, design) => {
          design.population.includesHealthySubjects = population;
          for (const one of design.population.cohorts) one.includesHealthySubjects = cohort;
        }),
        'the design'
      );
    expect(healthy(false, false)).toContain('whether healthy volunteers take part (no)');
    expect(healthy(false, true)).toContain('whether healthy volunteers take part (yes)');
    expect(healthy(undefined, undefined)).not.toContain('healthy');
  });

  it('the sponsor by its role, or by the study’s number where the file has no roles', () => {
    const trial = (change) => about(notesOf(change), 'the trial');
    expect(trial(() => {})).toContain('the sponsor (Eli Lilly); 3 other organizations; ');
    // Every site of the file is typed a sponsor too, and stands before it here.
    expect(
      trial((version) => {
        version.roles = [];
        version.organizations.reverse();
      })
    ).toContain('the sponsor (Eli Lilly); 3 other organizations; ');
    expect(
      trial((version) => {
        version.roles = [];
        version.studyIdentifiers = [];
      })
    ).toContain('document: 4 organizations; ');
    expect(trial((version) => (version.organizations = []))).not.toContain('sponsor');
    expect(trial((version) => (version.abbreviations = [{ abbreviatedText: 'AE' }]))).toContain(
      '1 abbreviation; '
    );
  });

  it('is about as short as it was', () => {
    for (const file of Object.keys(EXAMPLES)) {
      const said = readUsdm(example(file)).notes.filter((note) => note.startsWith('Not read'));
      expect(said, file).toHaveLength(4);
      expect(said.join(' ').length, file).toBeLessThan(650);
    }
  });

  it('a planned number below 0 is left out and named', () => {
    const protocol = notesOf((version, design) => {
      design.population.plannedEnrollmentNumber = { value: -5 };
      design.population.plannedCompletionNumber = { maxValue: { value: -1 } };
    });
    // As for a file that gives neither.
    const none = notesOf((version, design) => {
      delete design.population.plannedEnrollmentNumber;
      delete design.population.plannedCompletionNumber;
    });
    expect(protocol.participants).toBe(none.participants);
    expect(protocol.participants).toBe(0);
    expect(protocol.design.population.completes).toBeNull();
    expect(protocol.notes).toContain(
      'The planned number of participants is below 0 in the file and was left out.'
    );
    expect(protocol.notes).toContain(
      'The planned number of participants to complete is below 0 in the file and was left out.'
    );
    expect(schemaProblems(json('protocols/protocol.schema.json'), protocol)).toEqual([]);
  });

  it('a title that was shortened', () => {
    const protocol = notesOf((version) => (version.titles = [{ text: 'A trial<!-- of' }]));
    expect(protocol.title).toBe('A trial…');
    expect(protocol.notes).toContain(
      'A title in the file is too long, or has markup that never ends, and was shortened.'
    );
  });
});

describe('a hostile or damaged file', () => {
  it(
    'is read as far as it goes, or refused in a sentence, and never breaks the page',
    () => {
      // Every part of the file in turn replaced by what should not be there.
      const parts = (usdm) => {
        const version = usdm.study.versions[0];
        return [version, version.studyDesigns[0], version.studyDesigns[0].population];
      };
      for (const junk of [
        null,
        7,
        'x',
        [],
        {},
        [null, 7, 'x', [], {}],
        [{ id: 7, name: {}, text: [] }]
      ]) {
        for (const at of [0, 1, 2]) {
          for (const key of Object.keys(parts(example('devices.json'))[at])) {
            const usdm = example('devices.json');
            parts(usdm)[at][key] = junk;
            let protocol = null;
            try {
              protocol = readUsdm(usdm);
            } catch (error) {
              expect(error, `${key}: ${error.stack}`).toBeInstanceOf(ProtocolError);
            }
            if (protocol)
              expect(schemaProblems(json('protocols/protocol.schema.json'), protocol), key).toEqual(
                []
              );
          }
        }
      }
    },
    SLOW
  );

  it('a long list of names is cut short in a note, and a long chain of timings ends', () => {
    const usdm = example('devices.json');
    const design = usdm.study.versions[0].studyDesigns[0];
    for (let at = 0; at < 5000; at += 1) {
      design.scheduleTimelines.push({ id: `x${at}`, name: `Extra ${at} ${'y'.repeat(500)}` });
    }
    const [note] = readUsdm(usdm).notes;
    expect(note).toMatch(/^5003 other timelines/);
    expect(note).toContain('and 4983 more');
    expect(note.length).toBeLessThan(2000);
    const main = design.scheduleTimelines.find((timeline) => timeline.mainTimeline);
    const length = 30000;
    main.instances = Array.from({ length }, (_, at) => ({
      id: `s${at}`,
      name: `s${at}`,
      instanceType: 'ScheduledActivityInstance'
    }));
    main.timings = main.instances.map(({ id }, at) => ({
      type: { decode: at === length - 1 ? 'Fixed Reference' : 'Before' },
      value: 'P1D',
      relativeFromScheduledInstanceId: id,
      relativeToScheduledInstanceId: `s${at + 1}`
    }));
    main.instances = [...main.instances.slice(0, 1), ...main.instances.slice(-3)];
    expect(readUsdm(usdm).visits.length).toBeGreaterThan(0);
  });

  it('a protocol file with a fact too long to keep, or an impossible age or weight, is refused in a sentence', () => {
    const long = 'x'.repeat(TEXT_LIMIT + 1);
    for (const [change, said] of [
      [{ product: long }, /product is longer than 10,000/],
      [{ eligibility: { inclusion: [long] } }, /inclusion criteria is longer/],
      [
        { eligibility: { exclusion: Array(1001).fill('x') } },
        /1,001 exclusion criteria; study.builder keeps up to 1,000/
      ],
      [{ age: { min: 70, max: 18 } }, /from 70 to 18/],
      [{ arms: [{ name: 'A', weight: 0 }] }, /arm A needs a weight above 0/],
      [{ arms: [{ name: 'A', weight: 'two' }] }, /arm A needs a weight above 0/]
    ]) {
      expect(() => readProtocol({ ...minimal(), ...change })).toThrow(said);
      expect(() => readDocument({ ...minimal(), ...change })).toThrow(said);
    }
    // What is only the wrong kind of thing is passed over, as in the older fields.
    expect(
      readProtocol({
        ...minimal(),
        product: 7,
        age: 'old',
        eligibility: ['x'],
        acronym: null,
        arms: [null, 7, {}, 'A']
      })
    ).toEqual({ ...readProtocol(minimal()), arms: ['A'] });
  });
});

describe('a file whose parts are shared or loop', () => {
  it('is read in time when the same parts are reached many ways', () => {
    const usdm = example('observational.json');
    let level = { id: 'bottom' };
    for (let at = 0; at < 25; at += 1) level = { a: level, b: level };
    usdm.study.shared = level;
    const started = performance.now();
    const protocol = readUsdm(usdm);
    expect(performance.now() - started).toBeLessThan(1000);
    expect(protocol.visits.length).toBeGreaterThan(0);
  });

  it('is read or refused at once when it loops', async () => {
    const usdm = example('observational.json');
    const loop = { id: 'loop' };
    loop.self = loop;
    loop.list = [loop, { back: loop }];
    usdm.study.loop = loop;
    // In a thread of its own, so that a loop that never ends is stopped and not waited for.
    const module = pathToFileURL(path.join(root, 'src/engine/protocol.js')).href;
    const worker = new Worker(
      `import { parentPort, workerData } from 'node:worker_threads';
       import { readUsdm } from ${JSON.stringify(module)};
       let said;
       try { said = { visits: readUsdm(workerData).visits.length }; }
       catch (error) { said = { refused: error.message }; }
       parentPort.postMessage(said);`,
      { eval: true, workerData: usdm }
    );
    const result = await Promise.race([
      new Promise((resolve, reject) => {
        worker.on('message', resolve);
        worker.on('error', reject);
      }),
      new Promise((resolve) => setTimeout(() => resolve({ never: true }), 3000))
    ]);
    await worker.terminate();
    expect(result.never).toBeUndefined();
    expect(result.visits ?? result.refused).toBeTruthy();
  });
});

describe('a protocol file with a planned number below 0', () => {
  it('has it left out with a note, as a USDM file has, and says so once', () => {
    const read = readProtocol({
      ...full(),
      participants: -5,
      design: { ...full().design, population: { ...full().design.population, completes: -1 } }
    });
    expect([read.participants, read.design.population.completes]).toEqual([0, null]);
    expect(read.notes.filter((note) => note.includes('below 0'))).toEqual([
      'The planned number of participants is below 0 in the file and was left out.',
      'The planned number of participants to complete is below 0 in the file and was left out.'
    ]);
    expect(schemaProblems(json('protocols/protocol.schema.json'), read)).toEqual([]);
    expect(readProtocol(again(read)).notes).toEqual(read.notes);
  });
});

describe('where a protocol was read from', () => {
  it('keeps texts and whether it was edited, and drops anything else', () => {
    const given = {
      ...minimal(),
      source: { kind: 'usdm', file: 7, license: { a: 1 }, commit: null, edited: true, mine: 'x' }
    };
    const { source } = readProtocol(given);
    expect(source).toEqual({ kind: 'usdm', edited: true, mine: 'x' });
    expect(readProtocol({ ...given, source: { edited: 'yes' } }).source).toEqual({});
    expect(schemaProblems(json('protocols/protocol.schema.json'), readProtocol(given))).toEqual([]);
  });
});

describe('an arm, a name or a name with a weight', () => {
  const weighted = () => {
    const { arms: _arms, ...rest } = readUsdm(example('CDISC_Pilot_Study.json'));
    return {
      ...rest,
      arms: [
        { name: 'Placebo', weight: 1 },
        { name: 'Xanomeline Low Dose', weight: 2 },
        'Xanomeline High Dose'
      ]
    };
  };
  const names = ['Placebo', 'Xanomeline Low Dose', 'Xanomeline High Dose'];
  let handle = null;
  afterEach(() => {
    if (handle) handle.destroy();
    handle = null;
    document.body.innerHTML = '';
  });

  it('is kept as given, and an arm with a name alone is its name', () => {
    expect(readProtocol(weighted()).arms).toEqual(weighted().arms);
    expect(
      readProtocol({ ...minimal(), arms: [{ name: ' A ' }, { name: 'B', weight: '1.5' }] }).arms
    ).toEqual(['A', { name: 'B', weight: 1.5 }]);
    expect(armNames(weighted().arms)).toEqual(names);
    expect(armsSaid(names)).toBe(names.join(', '));
    expect(armsSaid(weighted().arms)).toMatch(
      /^Placebo \(weight 1\), Xanomeline Low Dose \(weight 2\), Xanomeline High Dose\. Weights are kept, not simulated/
    );
  });

  it('takes a weight only as a finite number or a plain decimal number', () => {
    const weightOf = (weight) =>
      readProtocol({ ...minimal(), arms: [{ name: 'A', weight }] }).arms[0];
    expect(weightOf(2)).toEqual({ name: 'A', weight: 2 });
    expect(weightOf(' 0.5 ')).toEqual({ name: 'A', weight: 0.5 });
    expect(weightOf('.5')).toEqual({ name: 'A', weight: 0.5 });
    for (const bad of [true, [3], '0x10', '1e2', '1,5', '', 'Infinity', Infinity, {}, '0b1']) {
      expect(() => weightOf(bad), JSON.stringify(bad)).toThrow(/arm A needs a weight above 0/);
    }
    expect(weightOf(null)).toBe('A');
  });

  it('shows an arm object without a weight by its name alone', () => {
    expect(armsSaid([{ name: 'A' }, 'B'])).toBe('A, B');
    expect(armsSaid([{ name: 'A' }, { name: 'B', weight: 2 }])).toMatch(
      /^A, B \(weight 2\)\. Weights are kept/
    );
  });

  it('is read by its name in the settings: the reference arm, a score’s differences, who leaves early', () => {
    const protocol = readProtocol(weighted());
    expect(referenceArm(protocol.arms)).toBe('Placebo');
    const score = { name: 'S', visits: ['Week 24'], effects: { 'Xanomeline Low Dose': -2 } };
    expect(readEfficacy(score, protocol).efficacy.effects).toEqual({
      'Xanomeline Low Dose': -2,
      'Xanomeline High Dose': 0
    });
    const leaves = { dropout: 0.1, dropoutByArm: { 'Xanomeline Low Dose': 0.3 } };
    expect(readAssumptions(leaves, { arms: protocol.arms }).problems).toEqual([]);
    expect(readSettings({ protocol, efficacy: score, assumptions: leaves }).problems).toEqual([]);
  });

  it('goes to R as its name, through the form; R is sent what it was sent before, and the weights stay in what is saved', async () => {
    document.body.innerHTML = '<div id="b"></div>';
    const runs = [];
    const saved = [];
    handle = mount('#b', {
      presets: false,
      shelf: false,
      save: (name, bytes) => saved.push(bytes),
      createBuilder: (given) =>
        createBuilder({
          ...given,
          createConnection: () => ({
            run: async (name, request) => {
              runs.push(request.args);
              return { status: 'error', message: 'not built in this test' };
            }
          })
        })
    });
    await handle.open(JSON.stringify(weighted()));
    expect(document.querySelector('[data-protocol]').textContent).toContain(
      'Arms: Placebo (weight 1)'
    );
    expect(
      [...document.querySelectorAll('.sb-efficacy-arms tbody tr')].map((row) => row.dataset.arm)
    ).toEqual(names);
    await handle.build();
    const sent = JSON.parse(runs[0].protocol);
    expect(sent.arms).toEqual(names);
    expect(Object.keys(sent)).toEqual([
      'format',
      'name',
      'title',
      'source',
      'phase',
      'indication',
      'participants',
      'arms',
      'epochs',
      'visits',
      'activities',
      'schedule',
      'design',
      'notes',
      'plan'
    ]);
    // The form's file, and the settings kept, hold everything.
    document.querySelector('[data-action="download-protocol"]').click();
    expect(JSON.parse(saved[0]).arms).toEqual(weighted().arms);
    const config = again(configOf(handle.settings()));
    const back = readDocument(config).document.settings.protocol;
    expect(back).toEqual(readProtocol(weighted()));
    expect(back.eligibility.exclusion).toHaveLength(23);
  });

  it('is in a built study and in the study opened from its file', async () => {
    const { args } = readSettings({ domains: ['AE'], protocol: weighted() });
    const study = studyOf(
      {
        study_id: 'X',
        layers: [
          {
            id: 'raw',
            tables: [
              {
                id: 'SUBJ',
                table: 'Raw_SUBJ',
                name: 'Raw_SUBJ.csv',
                rows: 0,
                columns: [],
                text: 'subjid\n',
                made: {}
              }
            ]
          }
        ]
      },
      args
    );
    expect(study.protocol.arms).toEqual(weighted().arms);
    const opened = await openStudy(again(savedOf(study)));
    expect(opened.protocol).toEqual(readProtocol(weighted()));
  });
});

describe('what the form says of a protocol it takes', () => {
  it('is how it was read, in short, with a word on where the rest is listed', () => {
    const lilly = readUsdm(example('EliLilly_NCT03421379_Diabetes.json'));
    const short = notesInShort(lilly);
    expect(short).toHaveLength(6);
    expect(short.join(' ')).not.toContain('Not read');
    expect(short.at(-1)).toBe('What else the file holds is listed with the study, under Design.');
    // A protocol from before says what it said.
    const kept = asBefore(json('protocols/lilly-nasal-glucagon.protocol.json'));
    expect(notesInShort(kept)).toEqual(kept.notes);
    expect(notesInShort(readProtocol(minimal()))).toEqual([]);
  });
});

describe('what is on screen of them', () => {
  const drawn = (protocol) => {
    const box = document.createElement('div');
    protocolView(domOf(document), readProtocol(protocol), box);
    const facts = Object.fromEntries(
      [...box.querySelectorAll('.sb-protocol-facts dt')].map((dt) => [
        dt.textContent,
        dt.nextElementSibling.textContent
      ])
    );
    return { box, facts };
  };

  it('each fact is shown when the protocol has it, as text', () => {
    const { box, facts } = drawn({ ...full(), product: '<b>Samplumab</b>' });
    expect(facts).toMatchObject({
      Acronym: 'MADEUP',
      'Short title': 'Samplumab in an Invented Condition',
      'Therapeutic area': 'Invented medicine',
      Product: '<b>Samplumab</b>',
      'Planned age': '18 to 75 years'
    });
    expect(facts.Arms).toMatch(/^Placebo, Samplumab \(weight 2\)/);
    expect(box.querySelector('b')).toBeNull();
    expect([...box.querySelectorAll('h4')].at(-1).textContent).toBe(
      'Notes on reading the protocol file'
    );
    expect(box.querySelectorAll('[data-criteria="inclusion"] li')).toHaveLength(2);
    expect(box.querySelector('[data-criteria="exclusion"] li').textContent).toBe(
      'Resting heart rate <50 or >100 beats per minute.'
    );
  });

  it('nothing is shown of them for a protocol that lacks them', () => {
    const { box, facts } = drawn(asBefore(json('protocols/cdisc-pilot.protocol.json')));
    expect(Object.keys(facts)).toEqual([
      'Phase',
      'Indication',
      'Planned participants',
      'Arms',
      'Epochs',
      'Schedule',
      'Read from',
      'Timeline',
      'License',
      'Attribution',
      'Changes'
    ]);
    expect(box.querySelector('[data-criteria]')).toBeNull();
  });
});

describe('files from before', () => {
  it('the five protocols as they were read back to the letter, and R is sent the same text', () => {
    for (const { id } of READY_PROTOCOLS) {
      const kept = asBefore(json(`protocols/${id}.protocol.json`));
      expect(JSON.stringify(readProtocol(kept)), id).toBe(JSON.stringify(kept));
      const { args } = readSettings({ ...protocolSettings(kept, LIMITS).settings, protocol: kept });
      expect(protocolSent(args.protocol), id).toBe(args.protocol);
    }
  });

  it('a study saved before opens to its key, with the protocol it was built on', async () => {
    const document = JSON.parse(
      gunzipSync(readFileSync(path.join(root, 'protocols/observational.study.json.gz'))).toString(
        'utf8'
      )
    );
    const study = await openStudy(document);
    expect(study.manifest.key).toBe(document.key);
    expect(study.protocol).toEqual(document.settings.protocol);
    expect(savedOf(study).settings).toEqual(document.settings);
  });
});

describe('the format as it is written down', () => {
  const schema = json('protocols/protocol.schema.json');
  const problems = (protocol) => schemaProblems(schema, protocol, { named: true });

  it('says every field the reader writes: of CDISC’s files, of the five kept protocols and of the examples', () => {
    for (const file of Object.keys(EXAMPLES))
      expect(problems(readUsdm(example(file))), file).toEqual([]);
    for (const { id } of READY_PROTOCOLS) {
      const kept = json(`protocols/${id}.protocol.json`);
      expect(problems(kept), id).toEqual([]);
      expect(problems(readProtocol(kept)), id).toEqual([]);
    }
    for (const made of [minimal(), full()]) {
      expect(problems(made)).toEqual([]);
      expect(problems(readProtocol(made))).toEqual([]);
      expect(readDocument(made).kind).toBe('protocol');
    }
    expect(
      json('studies/studies.schema.json').$defs.entry.properties.protocol.description
    ).toContain(schema.properties.format.const);
  });

  it('the full example has every field the schema names, and the reader keeps all of it', () => {
    expect(readProtocol(full())).toEqual(full());
    // Walk the schema beside the example: every property named is in the example.
    const missing = [];
    const walk = (given, values, where) => {
      const rule = given.$ref ? schema.$defs[given.$ref.slice('#/$defs/'.length)] : given;
      for (const one of rule.anyOf || [])
        if (one.properties)
          walk(
            one,
            values.filter((value) => typeof value === 'object'),
            where
          );
      if (rule.items) walk(rule.items, values.flat(), `${where}[]`);
      for (const [key, value] of Object.entries(rule.properties || {})) {
        const held = values.filter((one) => one && key in one).map((one) => one[key]);
        if (!held.length) missing.push(`${where}.${key}`);
        else walk(value, held, `${where}.${key}`);
      }
    };
    walk(schema, [full()], 'protocol');
    expect(missing).toEqual([]);
    // It is made up: no real trial or product is named in it.
    expect(JSON.stringify(full())).not.toMatch(/NCT\d|Xanomeline|ALXN|LY9/);
  });

  it('is refused by the check where the reader refuses it', () => {
    for (const change of [
      { format: 'study.builder/protocol/2' },
      { visits: [] },
      { visits: [{ id: 'v', day: 0 }] },
      { arms: [{ name: 'A', weight: 0 }] },
      { product: 'x'.repeat(TEXT_LIMIT + 1) },
      { eligibility: { inclusion: Array(1001).fill('x') } }
    ]) {
      expect(
        problems({ ...minimal(), ...change }).length,
        JSON.stringify(change).slice(0, 80)
      ).toBeGreaterThan(0);
    }
    expect(problems({ ...minimal(), surprise: 1 })).toEqual([
      'protocol.surprise is not a property the schema names'
    ]);
    expect(schemaProblems(schema, { ...minimal(), surprise: 1 })).toEqual([]);
  });

  it('says of an age, a length and the design’s texts what it cannot check', () => {
    const { age, design } = schema.properties;
    expect(age.description).toMatch(/lowest may not be above the highest/);
    expect(age.description).toMatch(/less than 1,000,000/);
    for (const max of [999999, 1000000]) {
      const given = { ...minimal(), age: { max, unit: 'Day' } };
      expect(problems(given)).toHaveLength(max === 1000000 ? 1 : 0);
      expect('age' in readProtocol(given)).toBe(max !== 1000000);
    }
    expect(schema.description).toMatch(/Unicode code points/);
    expect(schema.description).toMatch(/a < is kept as typed/);
    expect(schema.$defs[design.$ref.split('/').at(-1)].description).not.toMatch(/between a </);
    expect(textOf('protocols/protocol.schema.json')).not.toMatch(/licence/i);
  });

  it('a $ref that points at itself is refused in a sentence that names it', () => {
    const loops = { $defs: { a: { $ref: '#/$defs/a' } }, $ref: '#/$defs/a' };
    expect(() => schemaProblems(loops, 'x')).toThrow(/#\/\$defs\/a refers to itself/);
    const round = {
      $defs: { a: { $ref: '#/$defs/b' }, b: { $ref: '#/$defs/a' } },
      $ref: '#/$defs/a'
    };
    expect(() => schemaProblems(round, 'x')).toThrow(/refers to itself/);
    // A schema that refers to itself through what it holds is fine.
    const tree = {
      $defs: { node: { type: 'object', properties: { next: { $ref: '#/$defs/node' } } } },
      $ref: '#/$defs/node'
    };
    expect(schemaProblems(tree, { next: { next: {} } })).toEqual([]);
  });

  it('a schema that holds what the check does not know is refused, wherever that stands', () => {
    const refused = (given, said) =>
      // The document never comes near the rule.
      expect(() => schemaProblems(given, 'x'), JSON.stringify(given)).toThrow(said);
    refused({ pattern: 'x' }, /uses pattern, which .* does not know, at #\/pattern/);
    refused({ properties: { a: { items: { pattern: 'x' } } } }, /#\/properties\/items\/pattern/);
    refused({ $defs: { unused: { format: 'date' } } }, /does not know/);
    refused({ anyOf: [{ type: 'string' }, { oneOf: [] }] }, /does not know/);
    for (const rule of [
      { items: false },
      { not: false },
      { properties: { a: false } },
      { properties: { a: true } },
      { properties: false },
      { $defs: { a: false } },
      { anyOf: [false] },
      { anyOf: [] },
      { additionalProperties: null }
    ]) {
      refused(rule, /for a schema/);
    }
    refused({ type: 'text' }, /"text" for type/);
    refused({ required: 'name' }, /for required/);
    refused({ maxLength: '9' }, /for maxLength/);
    refused({ $ref: '#/$defs/none' }, /No #\/\$defs\/none/);
    expect(schemaProblems({ additionalProperties: false }, { a: 1 })).toHaveLength(1);
  });
});
