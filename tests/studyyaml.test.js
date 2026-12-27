// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { parse } from 'yaml';
import * as StudyBuilder from '../src/index.js';
import { DEFAULTS, LIMITS } from '../src/engine/core.js';
import {
  READY_PROTOCOLS,
  efficacyOf,
  protocolSettings,
  readProtocol,
  readUsdm
} from '../src/engine/protocol.js';
import { StudyBuilderError } from '../src/engine/build.js';
import { configOf } from '../src/engine/saved.js';
import {
  COUNTERPARTS,
  NEEDS_SCORES_NOTE,
  NO_ARMS_NOTE,
  STUDY_YAML_FORMAT,
  idOf,
  snapshotDates,
  studyPartsOf,
  studyYamlOf,
  yamlOf
} from '../src/engine/studyyaml.js';
import { mount } from '../src/app/widget.js';
import { schemaProblems } from '../scripts/schema.mjs';

// A study.yaml, from the form's settings: what is in it, what is left out, and
// the text, read back by the rules of YAML 1.1 and 1.2. Its layout is
// study.portfolio's, held to by a copy of its schema (tests/fixtures).

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const textOf = (file) => readFileSync(path.join(root, file), 'utf8');
const json = (file) => JSON.parse(textOf(file));
const random = () => 0.25;
const make = (settings = {}) => studyYamlOf({ ...DEFAULTS, ...settings }, { random });
const leftOf = (made) => made.left.map((one) => one.setting);

/** The form as it stands once a protocol is taken. */
const taken = (protocol, more = {}) => ({
  ...DEFAULTS,
  ...protocolSettings(protocol, LIMITS).settings,
  protocol,
  efficacy: efficacyOf(protocol),
  ...more
});
const PILOT = json('protocols/cdisc-pilot.protocol.json');

/**
 * What is wrong with a study by study.portfolio's schema. scripts/schema.mjs
 * does not know every keyword it uses, so those are taken out, counted, and
 * checked here by hand: one more of them fails the count.
 */
const SCHEMA = json('tests/fixtures/study.schema.json');
function problemsOf(study) {
  const beyond = [];
  const known = (rule, where) => {
    if (!rule || typeof rule !== 'object' || Array.isArray(rule)) return rule;
    return Object.fromEntries(
      Object.entries(rule).flatMap(([key, value]) => {
        const at = `${where}/${key}`;
        if (
          ['pattern', 'format', 'uniqueItems', 'allOf'].includes(key) &&
          !/properties$/.test(where)
        ) {
          beyond.push(at);
          return [];
        }
        return [[key, known(value, at)]];
      })
    );
  };
  const problems = schemaProblems(known(SCHEMA, '#'), study);
  expect(beyond).toEqual([
    '#/properties/id/pattern',
    '#/properties/build/properties/snapshots/uniqueItems',
    '#/properties/build/properties/snapshots/items/format',
    '#/properties/source/properties/repository/pattern',
    '#/properties/source/properties/commit/pattern',
    '#/allOf'
  ]);
  if (!new RegExp(SCHEMA.properties.id.pattern).test(study.id)) problems.push('id');
  const dates = study.build.snapshots;
  if (new Set(dates).size !== dates.length) problems.push('snapshots repeat');
  if ([...dates].sort().join() !== dates.join()) problems.push('snapshots out of order');
  for (const date of dates) {
    const day = new Date(`${date}T00:00:00Z`);
    if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== date) problems.push(date);
  }
  // A simulated study has a seed and a build, and no source.
  if (study.origin !== 'simulated' || !('seed' in study) || 'source' in study) {
    problems.push('origin');
  }
  return problems;
}

/** The text is what was meant, by either version of YAML's rules, and by the schema. */
function holds(made) {
  for (const version of ['1.1', '1.2']) expect(parse(made.text, { version })).toEqual(made.parts);
  expect(problemsOf(made.parts)).toEqual([]);
  expect(made.text.endsWith('\n')).toBe(true);
  expect(made.text).not.toMatch(/[ \t]$/m);
  return made;
}

describe('the settings, as a study.yaml', () => {
  it('writes what the form holds and sim.data has too, by sim.data’s names, and nothing else', () => {
    const made = holds(
      make({
        name: 'Demo 301',
        seed: 301,
        snapshots: 'all',
        months: 3,
        assumptions: { dropout: '0.2' }
      })
    );
    expect(made.parts).toEqual({
      format: STUDY_YAML_FORMAT,
      id: 'demo-301',
      origin: 'simulated',
      seed: 301,
      study: { title: 'Demo 301', phase: 'Phase 2', area: 'Oncology' },
      protocol: { phase: 'P2', therapeutic_area: 'Oncology' },
      conduct: {
        n_participants: 150,
        n_sites: 20,
        start_dt: '2012-01-01',
        months: 3,
        dropout_rate: 0.2
      },
      build: {
        snapshots: ['2012-01-31', '2012-02-29', '2012-03-31'],
        treatment_codes: 'held'
      }
    });
    expect(made.files.map((file) => file.name)).toEqual(['study.yaml']);
    expect(made.files[0].text).toBe(made.text);
  });

  it('the share who leave early is always written, as the form shows it: 0 until it is changed', () => {
    for (const [assumptions, share] of [
      [null, 0],
      [{}, 0],
      [{ dropout: '' }, 0],
      [{ dropout: '0' }, 0],
      [{ eventRatio: 2 }, 0],
      [{ dropout: '0.2', eventRatio: 2 }, 0.2],
      [{ dropout: 0.9 }, 0.9]
    ]) {
      const made = holds(make({ assumptions }));
      expect(made.parts.conduct.dropout_rate).toBe(share);
      expect(made.text).toContain(`\n  dropout_rate: ${share}\n`);
    }
  });

  it('a study gives the same files, notes and settings left out before and after it is kept', () => {
    const start = { ...efficacyOf(PILOT), sd: 8 };
    const weighted = { ...PILOT, arms: PILOT.arms.map((name, at) => ({ name, weight: at + 1 })) };
    for (const settings of [
      {},
      { name: ' My  Study ', seed: '007', snapshots: 'all' },
      { assumptions: { dropout: '0' } },
      { assumptions: { dropout: '0.25' } },
      { assumptions: { eventRatio: '2' } },
      { assumptions: { dropoutByArm: { Active: '', Placebo: 0 } } },
      { assumptions: { dropoutByArm: { Active: '0.4' } } },
      taken(PILOT),
      taken(PILOT, { efficacy: start, area: 'Virology', phase: 'P3' }),
      taken(weighted),
      taken(readUsdm(json('vendor/cdisc-ddf-ra/CDISC_Pilot_Study.json')))
    ]) {
      const before = make(settings);
      const after = make(
        JSON.parse(JSON.stringify(configOf({ ...DEFAULTS, ...settings }).settings))
      );
      expect(after.files).toEqual(before.files);
      expect(after.notes).toEqual(before.notes);
      expect(after.left).toEqual(before.left);
    }
  });

  it('says that the treatment codes are held, which nobody chose', () => {
    expect(make().parts.build.treatment_codes).toBe('held');
    expect(make().notes.join(' ')).toContain('Its treatment codes are held');
  });

  it('a form with no seed has one drawn, and that is said', () => {
    const made = holds(make());
    expect(made.parts.seed).toBe(250000);
    expect(made.notes).toContain(
      'The form has no seed and the file needs one, so 250000 was drawn.'
    );
    expect(studyPartsOf(DEFAULTS, { random: () => 0 }).parts.seed).toBe(1);
    expect(studyPartsOf(DEFAULTS, { random: () => 0.9999999999 }).parts.seed).toBe(999999);
    for (const [given, seed] of [
      [0, 0],
      ['007', 7],
      [2147483647, 2147483647]
    ]) {
      const kept = holds(make({ seed: given }));
      expect(kept.parts.seed).toBe(seed);
      expect(kept.notes.join(' ')).not.toContain('drawn');
    }
  });

  it('the snapshot dates are the ones a study built here is cut at', () => {
    expect(snapshotDates(12)).toHaveLength(12);
    expect(snapshotDates(12).at(-1)).toBe('2012-12-31');
    expect(snapshotDates(3)).toEqual(['2012-01-31', '2012-02-29', '2012-03-31']);
    for (const file of ['presets/phase1-small', 'protocols/observational']) {
      const { settings, study } = JSON.parse(
        gunzipSync(readFileSync(path.join(root, `${file}.study.json.gz`))).toString('utf8')
      );
      const earlier = [].concat(study.history || []).map((one) => one.snapshot_date);
      expect(settings.snapshots).toBe('all');
      expect(studyPartsOf(settings).parts.build.snapshots).toEqual([
        ...earlier,
        study.snapshot_date
      ]);
      expect(make({ ...settings, snapshots: 'last' }).parts.build.snapshots).toEqual([
        study.snapshot_date
      ]);
    }
  });

  it('settings that would not build give no file, and each problem', () => {
    expect(() => studyYamlOf({ ...DEFAULTS, sites: 900, name: ' ' })).toThrow(StudyBuilderError);
    try {
      studyYamlOf({ ...DEFAULTS, sites: 900, name: ' ' });
    } catch (error) {
      expect(error.problems).toEqual([
        'Sites must be a whole number from 1 to 100.',
        'The study needs a name.'
      ]);
    }
    expect(studyYamlOf(undefined).parts.study.title).toBe(DEFAULTS.name);
  });

  it('holds for the smallest and the largest study, and for settings kept as a file', () => {
    holds(make({ participants: 20, sites: 2, months: 3, phase: 'P1' }));
    holds(make({ participants: 20, sites: 1, months: 3, phase: 'P1' }));
    const large = make({
      participants: 500,
      sites: 100,
      months: 12,
      snapshots: 'all',
      phase: 'P4'
    });
    holds(large);
    expect(large.parts.build.snapshots).toHaveLength(12);
    const { settings } = configOf({ ...DEFAULTS, seed: 5, assumptions: { dropout: 0.3 } });
    expect(studyYamlOf(settings).text).toBe(make({ seed: 5, assumptions: { dropout: 0.3 } }).text);
  });
});

describe('what has no counterpart', () => {
  it('goes through every setting of the form', () => {
    const settings = new Set(COUNTERPARTS.map((one) => one.setting.split('.')[0]));
    expect([...settings].sort()).toEqual(Object.keys(DEFAULTS).sort());
    for (const one of COUNTERPARTS) {
      expect(['same', 'close', 'none']).toContain(one.match);
      expect(Boolean(one.to), one.setting).toBe(one.match !== 'none');
      if (one.match !== 'same') expect(one.why, one.setting).not.toBe('');
    }
  });

  it('is left out, named, and told by nothing in the file', () => {
    const made = make({
      outliers: 'many',
      assumptions: { dropout: 0.1, eventRatio: 3, dropoutByArm: { Active: 0.4 } }
    });
    expect(leftOf(made)).toEqual([
      'outliers',
      'assumptions.eventRatio',
      'assumptions.dropoutByArm',
      'domains',
      'layers'
    ]);
    expect(made.parts).not.toHaveProperty('findings');
    expect(made.parts.conduct).not.toHaveProperty('arm_effects');
    expect(made.text).toBe(
      make({ outliers: 'few', domains: ['AE'], layers: [], assumptions: { dropout: 0.1 } }).text
    );
  });

  it('the README’s table is this list', () => {
    const plain = (line) => line.replace(/\s*\|\s*/g, '|').replace(/`/g, '');
    const readme = textOf('README.md').split('\n').map(plain);
    const words = {
      same: 'The same',
      close: 'Close, not the same: left out',
      none: 'None: left out'
    };
    for (const { label, match, to, why } of COUNTERPARTS) {
      const name = label.replace(/^the /, '').replace(/^./, (first) => first.toUpperCase());
      expect(readme).toContain(`|${name}|${words[match]}|${to}|${why}|`);
    }
  });
});

describe('a study with a protocol', () => {
  it('each ready-made protocol: the file is beside study.yaml, and nothing is copied out of it', () => {
    for (const { id } of READY_PROTOCOLS) {
      const protocol = json(`protocols/${id}.protocol.json`);
      const made = holds(make(taken(protocol)));
      expect(made.parts.protocol).toEqual({ file: `${made.id}.protocol.json` });
      expect(made.files.map((file) => file.name)).toEqual(['study.yaml', made.parts.protocol.file]);
      // The same file the Protocol file button gives.
      expect(JSON.parse(made.files[1].text)).toEqual(readProtocol(protocol));
      expect(made.parts.study.title).toBe(protocol.title);
      expect(made.parts.study.indication).toBe(protocol.indication);
      // The area is the protocol's own, or none: never the form's.
      expect(made.parts.study.area).toBe(protocol.therapeutic_area || undefined);
    }
  });

  it('a protocol that names no area has none written, and the form’s is said to be left out', () => {
    const made = holds(make(taken({ ...PILOT, therapeutic_area: '' })));
    expect(made.parts.study).not.toHaveProperty('area');
    expect(made.notes).toContain(
      'The protocol names no therapeutic area, so none is written, and the form’s, Oncology, is left out.'
    );
  });

  it('the protocol’s area is written, and that the form’s is not is said unless they are the same', () => {
    const said = 'The therapeutic area is the protocol’s, and not the form’s, Virology.';
    const protocol = { ...PILOT, therapeutic_area: 'Neurology' };
    const other = holds(make(taken(protocol, { area: 'Virology' })));
    expect(other.parts.study.area).toBe('Neurology');
    expect(other.notes).toContain(said);
    const same = make(taken({ ...PILOT, therapeutic_area: 'Virology' }, { area: 'Virology' }));
    expect(same.parts.study.area).toBe('Virology');
    expect(same.notes.join(' ')).not.toContain('therapeutic area');
    expect(make({ area: 'Virology' }).notes.join(' ')).not.toContain('therapeutic area');
  });

  it('weights of arms stay in the protocol file, where sim.data reads them', () => {
    const arms = PILOT.arms.map((name, at) => ({ name, weight: at + 1 }));
    const made = holds(make(taken({ ...PILOT, arms })));
    expect(JSON.parse(made.files[1].text).arms).toEqual(arms);
    expect(made.notes).toEqual(make(taken(PILOT)).notes);
  });

  it('each of CDISC’s files read again: the facts it gives, and no others', () => {
    const pilot = holds(make(taken(readUsdm(json('vendor/cdisc-ddf-ra/CDISC_Pilot_Study.json')))));
    expect(pilot.parts.study).toEqual({
      title:
        "Safety and Efficacy of the Xanomeline Transdermal Therapeutic System (TTS) in Patients with Mild to Moderate Alzheimer's Disease",
      acronym: 'LZZT',
      phase: 'Phase 2',
      area: "Mild to Moderate Alzheimer's Disease",
      product: 'Xinomiline',
      indication: "Alzheimer's disease"
    });
    for (const file of json('vendor/cdisc-ddf-ra/SOURCE.json').files) {
      const protocol = readUsdm(json(`vendor/cdisc-ddf-ra/${file.file}`));
      const { study } = holds(make(taken(protocol))).parts;
      expect(study.title).toBe(protocol.title);
      expect([study.acronym, study.area, study.product, study.indication]).toEqual(
        [protocol.acronym, protocol.therapeutic_area, protocol.product, protocol.indication].map(
          (fact) => fact || undefined
        )
      );
    }
  });

  it('a phase the protocol file does not say is written, and one it says differently is said', () => {
    const other = make(taken(PILOT, { phase: 'P3' }));
    expect(other.parts.protocol.phase).toBe('P3');
    expect(other.parts.study.phase).toBe('Phase 3');
    expect(other.notes).toContain('The phase is the form’s, Phase 3, and not the protocol’s.');
    const none = make(taken({ ...PILOT, phase: '' }));
    expect(none.parts.protocol.phase).toBe('P2');
    expect(none.notes.join(' ')).not.toContain('The phase is');
  });

  it('a protocol with no title gives its short title, or else the form’s name', () => {
    expect(make(taken({ ...PILOT, title: '', short_title: 'Short' })).parts.study.title).toBe(
      'Short'
    );
    expect(make(taken({ ...PILOT, title: '', short_title: '' })).parts.study.title).toBe(
      'CDISC-PILOT-LZZT'
    );
  });

  it('an efficacy score whose numbers somebody chose is written as sim.data takes one', () => {
    const start = efficacyOf(PILOT);
    const score = (change, more) =>
      make(taken(PILOT, { efficacy: { ...start, ...change }, ...more }));
    // As the form starts, whatever is said to be better: nobody chose a number.
    for (const untouched of [
      {},
      { better: 'higher' },
      { baseline: '50', effects: { Placebo: 1 } }
    ]) {
      const made = score(untouched);
      expect(made.parts.conduct).not.toHaveProperty('scores');
      expect(made.left.find((one) => one.setting === 'efficacy').why).toContain('nobody chose');
    }
    const made = holds(
      score({
        baseline: '24.5',
        sd: '6.5',
        change: 2.5,
        max: 70,
        effects: { 'Xanomeline High Dose': '-3', 'Xanomeline Low Dose': 0 }
      })
    );
    expect(made.parts.conduct.scores).toEqual([
      {
        score_name: 'ADAS-Cog',
        score_base: 24.5,
        score_sd: 6.5,
        score_change: 2.5,
        score_min: 0,
        score_max: 70
      }
    ]);
    expect(made.parts.conduct.arm_effects).toEqual([
      {
        effect_arm: 'Xanomeline High Dose',
        effect_on: 'score',
        effect_of: 'ADAS-Cog',
        effect_add: -3
      }
    ]);
    expect(leftOf(made)).not.toContain('efficacy');
    expect(leftOf(made)).toContain('efficacy.better');
    expect(score({ sd: 8 }).parts.conduct).not.toHaveProperty('arm_effects');
    expect(make(taken(PILOT, { efficacy: null })).parts.conduct).not.toHaveProperty('scores');
  });

  it('says which sim.data a score needs, and that a protocol with no arms does not run, and neither in the ordinary case', () => {
    expect(NEEDS_SCORES_NOTE).toContain('sim.data 0.7.0 or later');
    expect(NO_ARMS_NOTE).toContain('at least one arm');
    const start = efficacyOf(PILOT);
    const scored = make(taken(PILOT, { efficacy: { ...start, sd: 8 } }));
    expect(scored.parts.conduct).toHaveProperty('scores');
    expect(scored.notes).toContain(NEEDS_SCORES_NOTE);
    expect(scored.notes).not.toContain(NO_ARMS_NOTE);
    const armless = make(taken({ ...PILOT, arms: [] }, { efficacy: null }));
    expect(armless.parts.protocol).toHaveProperty('file');
    expect(armless.notes).toContain(NO_ARMS_NOTE);
    expect(armless.notes).not.toContain(NEEDS_SCORES_NOTE);
    for (const plain of [make(), make(taken(PILOT)), make(taken(PILOT, { efficacy: null }))]) {
      expect(plain.notes).not.toContain(NEEDS_SCORES_NOTE);
      expect(plain.notes).not.toContain(NO_ARMS_NOTE);
    }
  });

  it('a score sim.data would refuse, or measure elsewhere, is left out with the reason', () => {
    const start = { ...efficacyOf(PILOT), sd: 8 };
    const why = (change, protocol = PILOT) => {
      const made = holds(make(taken(protocol, { efficacy: { ...start, ...change } })));
      expect(made.parts.conduct).not.toHaveProperty('scores');
      expect(made.parts.conduct).not.toHaveProperty('arm_effects');
      return made.left.find((one) => one.setting === 'efficacy').why;
    };
    expect(why({ name: 'My own score' })).toMatch(/of that name at those visits/);
    expect(why({ visits: start.visits.slice(1) })).toMatch(/of that name at those visits/);
    expect(why({ baseline: 150 })).toMatch(/baseline mean between them/);
    expect(why({ max: 70.5 })).toMatch(/whole numbers/);
    expect(why({ change: 1000001 })).toMatch(/1,000,000/);
    // An activity of the same name, whose words do not say it is a score.
    const renamed = JSON.parse(JSON.stringify(PILOT));
    renamed.activities.find((one) => one.name === 'ADAS-Cog').name = 'Walking test';
    expect(why({ name: 'Walking test' }, renamed)).toMatch(/of that name/);
  });
});

describe('names and texts from strangers', () => {
  const NAMES = [
    ...['yes', 'No', 'ON', 'off', 'y', 'n', 'true', 'null', '~', 'NA', '.nan', '.inf', 'Inf'],
    ...[
      'E1',
      'e12',
      'E-7',
      'e-12',
      '1e5',
      '0x1F',
      '0o17',
      '017',
      '1_000',
      '+1',
      '.5',
      '12:30:45',
      '2024-01-01'
    ],
    ...['a: b', 'a #b', '# x', '- a', '? a', '"q"', "it's", 'a\\b', '{a: 1}', '[a]', '|', '>'],
    ...['&a *a', '!!int 3', '!!js/function x', '%TAG', '@x', '`x`', '---', '...', '<<', '='],
    ...['tab\there', 'line\nbreak: yes', 'cr\rlf\r\nx', 'bell\u0007', 'nel\u0085', 'a\u2028b'],
    ...['\u202Etxt.exe', '\uFEFFbom', 'a\u200Bb', '\uFFFE', 'é', '日本語', '😀 x', '\u{1FFFF}'],
    ...['../../etc/passwd', '<script>alert(1)</script>', 'CON', 'x'.repeat(20000)]
  ];

  it('any name is written so that both versions of YAML have it back, and makes a safe id', () => {
    for (const name of NAMES) {
      const made = holds(make({ name }));
      expect(made.parts.study.title, name).toBe(name.trim());
      expect(made.parts.id).toMatch(/^[a-z0-9][a-z0-9-]{0,59}$/);
      expect(made.parts.id.endsWith('-')).toBe(false);
    }
  });

  it('writes plain YAML only: no anchor, alias, tag, merge key, directive, second document or byte order mark', () => {
    for (const name of NAMES.filter((one) => one.length < 100)) {
      const { text } = make({ name, seed: 7 });
      expect(text.charCodeAt(0)).not.toBe(0xfeff);
      for (const line of text.split('\n')) {
        if (!line || line.startsWith('#')) continue;
        expect(line).not.toMatch(/^(%|---|\.\.\.)/);
        const key = /^(\s*(?:- )*)([A-Za-z][A-Za-z0-9_.]*):(?: (.*))?$/.exec(line);
        const value = key ? (key[3] ?? '') : line.replace(/^\s*- /, '');
        // A value is a quoted text, a bare word or number, or an empty list or map.
        expect(value).toMatch(/^("(?:[^"\\]|\\.)*"|[A-Za-z0-9][^&*!#%@`|>{}[\]?<:,]*|\[\]|\{\}|)$/);
      }
    }
  });

  it('the id follows the schema’s rule, and says what was changed', () => {
    for (const [name, id] of [
      ['BUILT-001', 'built-001'],
      [' My  Study_1 ', 'my-study-1'],
      ['Étude Ångström', 'etude-angstrom'],
      ['--x--', 'x'],
      ['../../etc/passwd', 'etc-passwd'],
      [`${'a'.repeat(59)} b`, 'a'.repeat(59)]
    ]) {
      expect(idOf(name).id).toBe(id);
      expect(idOf(name).said).toContain(`Its id is ${id}`);
    }
    expect(idOf('demo-301')).toEqual({ id: 'demo-301', said: '' });
    expect(idOf('a'.repeat(61)).said).toContain('cut at 60');
    expect(idOf('日本語')).toMatchObject({ id: 'study' });
    expect(idOf('日本語').said).toContain('no letter from a to z');
  });

  it('a protocol’s texts are quoted, and start no line of their own', () => {
    const text = 'Title: "x"\nseed: 9\n# not a comment\n\torigin: public';
    const protocol = {
      ...PILOT,
      title: text,
      indication: 'no',
      product: '2024-01-01',
      acronym: 'E10',
      therapeutic_area: 'a # b'
    };
    const made = holds(make(taken(protocol, { seed: 1 })));
    expect(made.parts.study).toMatchObject({ title: text, indication: 'no', area: 'a # b' });
    expect(made.text.match(/^seed:/gm)).toHaveLength(1);
    expect(made.text.match(/^\s*#.*not a comment/gm)).toBeNull();
    expect(make(taken({ ...protocol, title: 'x\n  y' })).text).toContain('title: "x\\n  y"');
  });

  it('an arm’s name is text too', () => {
    const [placebo] = PILOT.arms;
    const arm = 'yes: "no" # 1';
    const made = holds(
      make(
        taken(
          { ...PILOT, arms: [placebo, { name: arm, weight: 2 }] },
          { efficacy: { ...efficacyOf(PILOT), effects: { [arm]: -2 } } }
        )
      )
    );
    expect(made.parts.conduct.arm_effects[0].effect_arm).toBe(arm);
  });

  it('a character no reader could give back is refused, with where it stands', () => {
    for (const name of ['a\0b', 'a\uD800b', '\uDC00']) {
      expect(() => make({ name })).toThrow(
        /^study\.title holds a character that study\.yaml cannot hold/
      );
    }
  });
});

describe('the writer', () => {
  const both = (value) => {
    const text = yamlOf(value);
    for (const version of ['1.1', '1.2']) expect(parse(text, { version })).toEqual(value);
    return text;
  };

  it('numbers come back as they were, at their edges too, and never with an exponent', () => {
    const numbers = [
      ...[0, 1, -1, 2147483647, -2147483647, 2147483648, -2147483648, 9007199254740991, 1e20],
      ...[0.1, 1 / 3, 0.235, -0.25, 1e-7, -1.5e-9, 1.25e-12, 123456.789, 999999.999999]
    ];
    const text = both({ numbers });
    expect(text).not.toMatch(/\de/);
    // R reads a whole number past its own as nothing, unless it has decimals.
    expect(text).toContain('- 2147483647\n');
    expect(text).toContain('- 2147483648.0\n');
    expect(yamlOf({ a: -0 })).toBe('a: 0\n');
    for (const number of [NaN, Infinity, -Infinity, 1e21, 5e-324]) {
      expect(() => yamlOf({ a: number })).toThrow(/^a is not a number/);
    }
  });

  it('every character is back, a plain word stands bare, and what does not show is written by its number', () => {
    for (let from = 1; from < 0x3000; from += 0x100) {
      both({ a: String.fromCodePoint(...Array.from({ length: 0x100 }, (_, at) => from + at)) });
    }
    expect(yamlOf({ a: 'Arm A' })).toBe('a: Arm A\n');
    expect(yamlOf({ a: '2024-01-01' })).toBe('a: "2024-01-01"\n');
    expect(yamlOf({ a: 'x\u202Ey\u0085\u{E0001}' })).toBe('a: "x\\u202Ey\\x85\\U000E0001"\n');
    for (const text of ['', ' ', ' a', 'a ', 'a  b', 'a:', 'a -b', '-', '1', 'e1', 'T', 'F']) {
      both({ a: text });
    }
  });

  it('lists and names stand in each other, empty ones too', () => {
    const value = {
      none: [],
      nothing: {},
      flag: true,
      rows: [{ a: 1, b: ['x', { c: 'd' }] }, {}, ['y', ['z']]],
      'sim.data': 'v0.6.0'
    };
    expect(both(value)).toContain('rows:\n  - a: 1\n    b:\n      - x\n      - c: d\n');
  });

  it('refuses a name or a value it could not write for every reader, and a comment that is not one', () => {
    for (const key of ['', 'yes', 'a b', '1a', '<<', 'a:', '__proto__x', 'a'.repeat(200)]) {
      expect(() => yamlOf({ [key]: 1 }), key).toThrow(/A name in study.yaml/);
    }
    for (const value of [null, undefined, () => 1, new Date(), 10n]) {
      expect(() => yamlOf({ a: value })).toThrow(StudyBuilderError);
    }
    expect(() => yamlOf('text')).toThrow(StudyBuilderError);
    expect(() => yamlOf({ a: 1 }, { a: ['x\nseed: 2'] })).toThrow(/A comment is one line/);
    expect(yamlOf({ a: 1, b: 2 }, { '': ['Top'], b: ['Of b', ''] })).toBe(
      '# Top\n\na: 1\n\n# Of b\n#\nb: 2\n'
    );
  });
});

describe('the copy of the schema', () => {
  it('is the file its record names', () => {
    const [file] = json('tests/fixtures/SOURCE.json').files;
    const bytes = readFileSync(path.join(root, 'tests/fixtures', file.file));
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(file.sha256);
    expect(bytes.length).toBe(file.bytes);
    expect(SCHEMA.properties.format.const).toBe(STUDY_YAML_FORMAT);
  });
});

describe('on the builder’s screen', () => {
  let handle = null;
  afterEach(() => {
    if (handle) handle.destroy();
    handle = null;
    vi.unstubAllGlobals();
  });
  const q = (selector) => document.querySelector(selector);
  const press = () => q('[data-action="save-study-yaml"]').click();
  function mounted(settings = {}) {
    document.body.innerHTML = '<div id="here"></div>';
    const saved = [];
    handle = mount('#here', {
      settings,
      screen: 'describe',
      presets: false,
      shelf: false,
      protocols: false,
      createBuilder: () => ({ started: () => false, build: vi.fn(), close() {} }),
      save: (name, bytes, type) => saved.push({ name, bytes, type })
    });
    return saved;
  }

  it('says what the file is for and what is left out, saves it, and says what was changed until the form is', () => {
    const saved = mounted({ name: 'Demo 301' });
    const said = q('.sb-keep').textContent;
    expect(said).toContain('for sim.data and study.portfolio to read');
    expect(said).toContain('The studies built here are not made from it yet.');
    expect(said).toContain('outliers, drug-type adverse events, raw domains and layers.');
    expect(q('[data-saved]')).toBeNull();
    q('[data-action="save-study-yaml"]').focus();
    press();
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ name: 'study.yaml', type: 'application/yaml' });
    const { id, seed } = parse(saved[0].bytes);
    expect(id).toBe('demo-301');
    expect(q('[data-saved="study-yaml"]').textContent).toContain('Its id is demo-301');
    expect(q('[data-saved="study-yaml"]').textContent).toContain(`so ${seed} was drawn`);
    expect(document.activeElement.dataset.action).toBe('save-study-yaml');
    // The form is as it was: the seed is the file's alone.
    expect(handle.settings().seed).toBeNull();
    q('[data-phase="P1"]').click();
    expect(q('[data-saved]')).toBeNull();
  });

  it('with a protocol, saves a zip that holds both files, so that file: resolves', async () => {
    const saved = mounted();
    await handle.open(PILOT);
    expect(q('.sb-keep').textContent).toContain('The efficacy score is left out too');
    press();
    expect(saved[0]).toMatchObject({ name: 'cdisc-pilot-lzzt.zip', type: 'application/zip' });
    // Stored and not compressed, so the text is there to read.
    const text = new TextDecoder().decode(saved[0].bytes);
    for (const file of ['study.yaml', 'cdisc-pilot-lzzt.protocol.json']) {
      expect(text.split(file).length).toBeGreaterThan(2);
      expect(q('[data-saved]').textContent).toContain(file);
    }
    expect(text).toContain('  file: cdisc-pilot-lzzt.protocol.json\n');
    expect(text).toContain('"format": "study.builder/protocol/1"');
  });

  it('shows the sim.data notes as plain text, and only when they apply', () => {
    const noted = () => q('[data-saved="study-yaml"]').textContent;
    mounted({ name: 'Plain' });
    press();
    expect(noted()).not.toContain(NEEDS_SCORES_NOTE);
    expect(noted()).not.toContain(NO_ARMS_NOTE);
    mounted(taken(PILOT, { efficacy: { ...efficacyOf(PILOT), sd: 8 } }));
    press();
    expect(noted()).toContain(NEEDS_SCORES_NOTE);
    expect(noted()).not.toContain(NO_ARMS_NOTE);
    mounted(taken({ ...PILOT, arms: [] }, { efficacy: null }));
    press();
    expect(noted()).toContain(NO_ARMS_NOTE);
    expect(noted()).not.toContain(NEEDS_SCORES_NOTE);
    expect(q('.sb-keep [data-saved] *')).toBeNull();
  });

  it('a form that would not build saves nothing, and says why by the Build button', () => {
    const saved = mounted({ sites: 900 });
    expect(q('.sb-keep').textContent).not.toContain('Left out');
    press();
    expect(saved).toEqual([]);
    expect(q('.sb-dock .sb-problems').textContent).toBe(
      'Sites must be a whole number from 1 to 100.'
    );
  });

  it('a hostile name is shown as text', () => {
    mounted({ name: '<img src=x onerror=alert(1)>' });
    press();
    expect(q('.sb-keep img')).toBeNull();
    expect(q('[data-saved]').textContent).toContain('Its id is img-src-x-onerror-alert-1');
  });

  it('a part that is another tool’s may have any names, in quotes where they need them', () => {
    const build = { 'data-cut': 1, yes: 2, 1.5: 3, 'a: b #c': [{ '- x': 'y' }], Größe: 4 };
    const text = yamlOf({ build, conduct: { a: 1 } }, {}, { anyName: ['build'] });
    for (const version of ['1.1', '1.2']) expect(parse(text, { version }).build).toEqual(build);
    const refused = /A name in study\.yaml may hold/;
    expect(() => yamlOf({ build })).toThrow(refused);
    expect(() => yamlOf({ conduct: build }, {}, { anyName: ['build'] })).toThrow(refused);
    const long = { build: { ['x'.repeat(1001)]: 1 } };
    expect(() => yamlOf(long, {}, { anyName: ['build'] })).toThrow();
  });

  it('a page has the maker and the writer', () => {
    expect(StudyBuilder.studyYamlOf(DEFAULTS).parts.format).toBe(StudyBuilder.STUDY_YAML_FORMAT);
    expect(StudyBuilder.studyPartsOf(DEFAULTS).id).toBe('built-001');
    expect(StudyBuilder.yamlOf({ a: 1 })).toBe('a: 1\n');
    expect(StudyBuilder.COUNTERPARTS).toBe(COUNTERPARTS);
  });
});
