// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import {
  ProtocolError,
  READY_PROTOCOLS,
  ageSaid,
  armNames,
  armsSaid,
  notesInShort,
  protocolSent,
  protocolSettings,
  readProtocol,
  readUsdm
} from '../src/engine/protocol.js';
import { TEXT_LIMIT, plainText, tidy } from '../src/engine/plain.js';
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

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const textOf = (file) => readFileSync(path.join(root, file), 'utf8');
const json = (file) => JSON.parse(textOf(file));
const example = (file) => json(`vendor/cdisc-ddf-ra/${file}`);
const full = () => json('protocols/examples/full.protocol.json');
const minimal = () => json('protocols/examples/minimal.protocol.json');
const again = (value) => JSON.parse(JSON.stringify(value));

const LONG_TITLE =
  "Safety and Efficacy of the Xanomeline Transdermal Therapeutic System (TTS) in Patients with Mild to Moderate Alzheimer's Disease";
const GB = 'United Kingdom of Great Britain and Northern Ireland';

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
      "Not read, of the design: 1 more therapeutic area (Alzheimer's disease); 2 characteristics (EXTENSION, ADAPTIVE); 15 rules for starting or ending an element or a visit.",
      'Not read, of the treatment: the dose, route and timing of 1 intervention (Xinomiline).',
      'Not read, of the schedule: 3 procedures; 2 conditions; where and how people are seen at 12 visits.',
      `Not read, of the trial and its document: 1 site (${GB}); 1 amendment; 1 date; 2 study identifiers; 85 sections of text.`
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
      "Not read, of the design: 1 more indication (Indication 2); 1 more therapeutic area (Alzheimer's disease); 2 cohorts (POP2, POP3); 15 rules for starting or ending an element or a visit.",
      'Not read, of the treatment: the dose, route and timing of 2 interventions (Int Label 1, Int Label 2); 2 devices (New infusion pump, Injection).',
      'Not read, of the schedule: 3 procedures; where and how people are seen at 12 visits.',
      `Not read, of the trial and its document: 3 sites (${GB}, France); 1 amendment; 1 date; 2 study identifiers; 133 sections of text.`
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
      'Not read, of the design: 1 more indication (T2DM); 2 cohorts (Type-1 Diabetes Mellitus Cohort, Type-2 Diabetes Mellitus Cohort); 10 rules for starting or ending an element or a visit.',
      'Not read, of the treatment: the dose, route and timing of 2 interventions (LY900018, GlucaGen).',
      'Not read, of the schedule: 8 procedures; 25 conditions; where and how people are seen at 7 visits.',
      'Not read, of the trial and its document: 1 amendment; 1 date; 2 study identifiers; 112 sections of text.'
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
      '4 references in the eligibility criteria could not be resolved: they point to nothing the file gives, and their names stand in square brackets in the text (min_age, max_age, max_agexxx).',
      'Not read, of the design: 1 more indication (Indication 2); 1 more therapeutic area (Diabetes mellitus (disorder)); 2 cohorts (COHORT1, COHORT2); 2 characteristics (EXTENSION, ADAPTIVE); 13 rules for starting or ending an element or a visit.',
      'Not read, of the treatment: the dose, route and timing of 2 interventions (Int Label 1, Int Label 2).',
      'Not read, of the schedule: 2 procedures; 3 conditions; where and how people are seen at 6 visits.',
      'Not read, of the trial and its document: 3 sites (Denmark); 4 amendments; 1 date; 5 study identifiers; 6 sections of text.'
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
      ['30 kg/m<sup>2</sup>&nbsp;or&#160;more', '30 kg/m2 or more'],
      ['one\ntwo', 'one\ntwo'],
      ['<p>one\n   two</p><p>three</p>', 'one two\nthree'],
      ['<table><tr><td>a</td><td></td><td>b</td></tr></table>', 'a | b'],
      ['a<!-- unseen -->b', 'ab'],
      ['<script>alert(1)</script>safe', 'safe'],
      ['<img src=x onerror=alert(1)>safe', 'safe'],
      ['<unknown>stays</unknown>', '<unknown>stays</unknown>'],
      ['a\u202eb\u0000c\ud800d', 'abcd'],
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
    expect(read.notes).toContain('1 eligibility criterion was cut to 10,000 characters.');
    const many = Array.from({ length: 1003 }, (_, at) => criterion(at));
    const crowd = withCriteria(
      many,
      many.map((one) => item(one.criterionItemId, 'x'))
    );
    expect(crowd.eligibility.inclusion).toHaveLength(1000);
    expect(crowd.notes).toContain('Eligibility criteria left out: 3 past the first 1,000.');
    expect(withCriteria('none', {})).not.toHaveProperty('eligibility');
  });
});

describe('a hostile or damaged file', () => {
  it('is read as far as it goes, or refused in a sentence, and never breaks the page', () => {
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
  });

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
    expect(() => schemaProblems({ pattern: 'x' }, 'x')).toThrow(/does not know/);
  });
});
