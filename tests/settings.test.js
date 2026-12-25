// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { engineCut } from '../scripts/simdata.mjs';
import { mountSettings } from '../src/settings/index.js';
import { fileParts, fileText } from '../src/settings/file.js';
import { injectSettingsStyles } from '../src/settings/styles.js';
import { fit } from '../src/settings/svg.js';
import {
  deviationsSaid,
  plantedSaid,
  readStudy,
  sourceSaid,
  viewOf
} from '../src/settings/reading.js';
import { settingsIn } from '../src/settings/simdata.js';
import { CDISC_ATTRIBUTION } from '../src/study/schedule.js';
import { settingsOf } from '../vendor/sim.data/sim.data-engine.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(path.join(root, file), 'utf8');
const json = (file) => JSON.parse(read(file));
const example = (name) => json(`site/settings/${name}.json`);
const pilot = json('protocols/cdisc-pilot.protocol.json');
const engine = json('vendor/sim.data/engine.json');

const file = (parts = {}) => ({
  format: 'study.portfolio/study/1',
  id: 'made-up',
  origin: 'simulated',
  seed: 1,
  ...parts
});
const conduct = (settings) => file({ conduct: settings });
const onPilot = (settings, more = {}) =>
  file({ protocol: { file: 'cdisc-pilot.protocol.json' }, conduct: settings, ...more });
/** A table of sim.data's own as a study file would write it: no row numbers, no empty cells. */
const defaultRows = (name) => {
  const { columns, rows } = settingsIn(file()).find((row) => row.name === name);
  const numbers = columns.filter((column) => column.number_rows).map((column) => column.name);
  return rows.map((row) =>
    Object.fromEntries(
      Object.entries(row).filter(([key, value]) => value !== null && !numbers.includes(key))
    )
  );
};
const onPilotRead = file({ protocol: { file: pilot } });
const countOf = (document, protocol = null) => viewOf(readStudy(document, protocol), false).counts;

let box;
beforeEach(() => {
  box = document.createElement('div');
  document.body.append(box);
});
afterEach(() => {
  box.remove();
  vi.restoreAllMocks();
});
const mount = (options) => mountSettings(box, options);
const press = (name, value) => {
  const node = [...box.querySelectorAll(`[data-${name}]`)].find(
    (one) => one.dataset[name] === value
  );
  node.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  return node;
};
const TABS = ['place', 'list', 'file'];
/** The box as wide as a phone, where nothing is laid out. */
const onPhone = () => vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(360);

describe('what counts as a planned deviation', () => {
  it('counts nothing in a file with nothing set, with a protocol and without', () => {
    const none = { protocol: 0, conduct: 0, findings: 0 };
    expect(countOf(file())).toEqual(none);
    expect(countOf(onPilot({}), pilot)).toEqual(none);
    expect(countOf(example('cdisc-pilot-plain'), pilot)).toEqual(none);
  });

  it('counts the pilot’s four in conduct and four in findings', () => {
    expect(countOf(example('cdisc-pilot'), pilot)).toEqual({
      protocol: 0,
      conduct: 4,
      findings: 4
    });
    expect(countOf(example('no-protocol'))).toEqual({ protocol: 0, conduct: 2, findings: 1 });
  });

  it('does not count the number that reaches the size planned, a run to the last visit, id, seed or start', () => {
    const plain = { n_participants: 400, study_end: 'last_visit', start_dt: '2025-06-01' };
    expect(countOf({ ...onPilot(plain), id: 'other', seed: 99 }, pilot).conduct).toBe(0);
    expect(countOf(onPilot({ n_participants: 399 }), pilot).conduct).toBe(1);
    // At another share of screen failures another number reaches it.
    expect(countOf(onPilot({ screen_fail_rate: 0.5, n_participants: 600 }), pilot).conduct).toBe(1);
  });

  it('does not count a default that is written out', () => {
    expect(countOf(conduct({ n_sites: 10, dropout_rate: 0.15, outliers: 'none' })).conduct).toBe(0);
  });

  it('counts a study of a set length once', () => {
    expect(countOf(onPilot({ study_end: 'months', months: 18 }), pilot).conduct).toBe(1);
    expect(countOf(onPilot({ study_end: 'months', months: 12 }), pilot).conduct).toBe(1);
  });

  it('counts a simulator’s default that is written out where the study would have another value', () => {
    const counted = (document_, protocol = pilot) =>
      readStudy(document_, protocol).deviations.map(
        ({ title, was, now }) => `${title}. ${was || now}`
      );
    expect(counted(onPilot({ n_participants: 100 }))).toEqual([
      'Participants screened: 100 participants. Was 400 participants, enough to reach the size planned.'
    ]);
    expect(counted(onPilot({ months: 12 }))).toEqual([
      'Length of the study: 12 months. Ran to the last visit, the simulator’s default with a protocol.'
    ]);
    // Drug level samples, as every study without a protocol has them.
    const pk_samples = defaultRows('pk_samples');
    const more = { protocol: { file: 'cdisc-pilot.protocol.json', pk_samples } };
    expect(counted(onPilot({}, more))).toEqual([
      'VISIT 1. Drug level samples: 7 rows set in this study. Was not in the table, the simulator’s default with a protocol.'
    ]);
    expect(counted(file({ protocol: { pk_samples } }), null)).toEqual([]);
    // Its default is an area of its own, and this protocol names none.
    const { therapeutic_area: _, ...unnamed } = pilot;
    const named = { protocol: { file: 'p.json', therapeutic_area: 'Oncology' } };
    expect(counted(file(named), unnamed)).toEqual([
      'Therapeutic area: Oncology. Was not given, the simulator’s default with a protocol.'
    ]);
    // No number reaches a size that no one is enrolled for.
    expect(counted(onPilot({ n_participants: 100, screen_fail_rate: 1 }))[0]).toBe(
      'Participants screened: 100 participants. Was not given, and no number reaches the size planned.'
    );
  });

  it('counts the same rows in another order where the simulator draws by it', () => {
    const { rows } = settingsIn(onPilotRead).find((row) => row.name === 'arms');
    const arms = rows.map(({ arm_name, arm_weight }) => ({ arm_name, arm_weight }));
    const ordered = (list) => file({ protocol: { file: 'p.json', arms: list } });
    expect(readStudy(ordered(arms), pilot).deviations).toEqual([]);
    const [one, ...others] = readStudy(ordered([...arms].reverse()), pilot).deviations;
    expect(others).toEqual([]);
    expect([one.title, one.was, one.section]).toEqual([
      'Treatment arms: rows in another order or with other numbers',
      'Was as the protocol says.',
      'protocol'
    ]);
    // Rows with numbers of their own may stand anywhere.
    const lab_tests = settingsIn(file())
      .find((row) => row.name === 'lab_tests')
      .rows.map((row) =>
        Object.fromEntries(Object.entries(row).filter(([, one_]) => one_ !== null))
      );
    const listed = (list) => readStudy(file({ protocol: { lab_tests: list } }));
    const turned = listed([...lab_tests].reverse());
    expect(turned.deviations).toEqual([]);
    expect(sourceSaid(turned.settings.find((row) => row.name === 'lab_tests'))).toContain(
      'It changes nothing.'
    );
    const numbered = ({ lb_test_n, lb_from, ...row }) => ({
      ...row,
      lb_test_n: lb_test_n * 2,
      ...(lb_from && { lb_from: lb_from * 2 })
    });
    // One thing, though some tests are worked out from another by its number.
    expect(listed(lab_tests.map(numbered)).deviations.map(({ title }) => title)).toEqual([
      'Lab tests: rows in another order or with other numbers'
    ]);
  });

  it('counts another order beside a row that was changed, put in or taken out', () => {
    const arm = (arm_name, arm_weight = 1) => ({ arm_name, arm_weight });
    const titles = (protocol, given = null) =>
      readStudy(file({ protocol }), given).deviations.map((one) => one.title);
    const order = 'Treatment arms: rows in another order or with other numbers';
    expect(titles({ arms: [arm('Arm B'), arm('Arm A', 2)] })).toEqual(['Arm A', order]);
    const [placebo, high, low] = pilot.arms.map((one) => arm(one.name ?? one));
    const own = (arms) => titles({ file: 'p.json', arms }, pilot);
    expect(own([low, { ...high, arm_weight: 3 }, placebo])).toEqual([high.arm_name, order]);
    // The rows after it have other numbers, and the same order.
    expect(own([high, low])).toEqual([placebo.arm_name]);
    expect(own([low, high])).toEqual([placebo.arm_name, order]);
    expect(own([placebo, arm('Another'), high, low])).toEqual(['Another']);
    // Lab tests that are numbered anew are other draws, whichever were taken out.
    const { rows } = settingsIn(file()).find((row) => row.name === 'lab_tests');
    const left = rows.slice(3);
    const anew = new Map(left.map((row, at) => [row.lb_test_n, at + 1]));
    const lab_tests = left.map((row) => ({
      ...row,
      lb_test_n: anew.get(row.lb_test_n),
      lb_from: anew.get(row.lb_from) ?? null
    }));
    expect(titles({ lab_tests })).toEqual([
      ...rows.slice(0, 3).map((row) => row.lab_name),
      'Lab tests: rows in another order or with other numbers'
    ]);
    expect(titles({ lab_tests: left })).toEqual(rows.slice(0, 3).map((row) => row.lab_name));
  });

  it('counts no order of rows that the simulator does not go by', () => {
    const turned = (name) => [...defaultRows(name)].reverse();
    const protocols = [
      [{ visit_forms: turned('visit_forms') }, null],
      [{ visit_labs: turned('visit_labs') }, null]
    ];
    const planned = settingsIn(onPilotRead);
    for (const name of ['visit_forms', 'visit_labs', 'visit_scores', 'visit_ecgs']) {
      const { rows } = planned.find((row) => row.name === name);
      expect(rows.length).toBeGreaterThan(1);
      protocols.push([{ file: 'p.json', [name]: [...rows].reverse() }, pilot]);
    }
    for (const [protocol, given] of protocols) {
      const study = readStudy(file({ protocol }), given);
      expect(study.deviations).toEqual([]);
      const name = Object.keys(protocol).at(-1);
      expect(sourceSaid(study.settings.find((row) => row.name === name))).toMatch(
        /It changes nothing|same as/
      );
    }
    // Drug level samples are drawn by their number.
    const samples = readStudy(file({ protocol: { pk_samples: turned('pk_samples') } }));
    expect(samples.deviations.length).toBeGreaterThan(0);
  });

  it('counts a site that is kept from the simulator’s pick, and draws no problem there', () => {
    const site_traits = [{ trait_site: 3, pd_factor: 1 }];
    expect(countOf(conduct({ site_traits })).findings).toBe(0);
    // The pick and who is kept from it are one choice, however many they are.
    expect(countOf(conduct({ site_traits, outliers: 'few' })).findings).toBe(1);
    const every = Array.from({ length: 10 }, (_, at) => ({ trait_site: at + 1, size: 1 }));
    expect(countOf(conduct({ site_traits: every, outliers: 'few' })).findings).toBe(1);
    const both = [{ trait_site: 2 }, { trait_site: 3, size: 2 }];
    expect(countOf(conduct({ site_traits: both, outliers: 'few' })).findings).toBe(2);
    const study = readStudy(conduct({ site_traits, outliers: 'few' }));
    const lines = fileParts(study).flatMap((part) => part.lines);
    expect(lines.filter((one) => one.marked).map((one) => one.text.trim())).toEqual([
      '- trait_site: 3',
      'pd_factor: 1',
      'outliers: few'
    ]);
    const handle = mount({ document: conduct({ site_traits, outliers: 'few' }) });
    expect(box.textContent).toContain('1 problem is planted');
    expect(box.outerHTML + JSON.stringify(handle.state())).not.toMatch(/kept|picked|site:3/);
    press('action', 'show');
    press('place', 'site:3');
    expect(box.querySelector('.st-sheet').textContent).toContain(
      'Like the others, and the simulator does not pick it. Planned deviation, counted with “Unusual sites picked at random”.'
    );
    expect(box.querySelector('.st-picture').textContent).not.toContain('0 problems');
    press('tab', 'list');
    const said =
      'Unusual sites picked at random: few, 1 site in 10, rounded upNot to be picked: Site 3.';
    expect(box.querySelector('.st-sheet').textContent).toContain(said);
    press('action', 'filter-all');
    const { textContent } = box.querySelector('.st-sheet');
    expect(textContent.split(said)).toHaveLength(2);
    expect(textContent).toContain(
      'Unusual sites you describe1 row. Set in this study: the simulator does not pick'
    );
    expect(textContent).not.toContain('It changes nothing');
    press('place', 'chance');
    expect(box.querySelector('.st-sheet').textContent).toContain('Not to be picked: Site 3.');
  });

  it('says that nothing is counted only beside what changes nothing', () => {
    const one = (name, value, protocol, more) => {
      const { group } = settingsIn(file()).find((row) => row.name === name);
      const given = { ...(protocol && { protocol: { file: 'p.json' } }), ...more };
      return readStudy(file({ ...given, [group]: { ...given[group], [name]: value } }), protocol);
    };
    let not = 0;
    for (const row of settingsIn(file()).filter(({ kind }) => kind === 'setting')) {
      const { name, type, min, max, usual, choices } = row;
      const numbers = [usual, min, max, Math.min(max, min + (type === 'integer' ? 1 : 0.01))];
      const values = choices ?? (type === 'date' ? [usual, '2025-06-01'] : numbers);
      for (const protocol of [pilot, null]) {
        for (const value of type === 'string' && !choices ? ['Oncology', 'P2'] : values) {
          let study;
          try {
            study = one(name, value, protocol);
          } catch {
            // Not a study that sim.data takes.
            continue;
          }
          const read_ = study.settings.find((one_) => one_.name === name);
          const isCounted = viewOf(study, true).bySetting.has(name);
          if (isCounted) expect(read_.departs || /^(months|study_end)$/.test(name)).toBeTruthy();
          else if (read_.departs) {
            not += 1;
            expect(name).toMatch(/^(start_dt|ie_violation_rate)$/);
          }
          expect(sourceSaid(read_), name).not.toContain('Not counted');
        }
      }
    }
    // The start with a protocol and without, and every criterion met as it says.
    expect(not).toBe(3);
  });

  it('counts a site, an arm and a score once each, whatever is set for them', () => {
    const effect = (on, more) => ({ effect_arm: 'Arm A', effect_on: on, ...more });
    const settings = {
      site_traits: [
        { trait_site: 1, size: 2, ae_factor: 0.2, lag_factor: 4 },
        { trait_site: 2, pd_factor: 1 }
      ],
      scores: [{ score_name: 'S', score_base: 10, score_sd: 1 }],
      arm_effects: [
        effect('ae', { effect_times: 2 }),
        effect('dropout', { effect_times: 2 }),
        effect('score', { effect_of: 'S', effect_add: 1 })
      ]
    };
    // Site 2 is as every other site.
    expect(countOf(conduct(settings))).toEqual({ protocol: 0, conduct: 2, findings: 1 });
  });

  it('counts what differs from the protocol, one thing once', () => {
    const { visits } = pilot;
    const plan = visits.map((visit, at) => ({
      visit_name: visit.name,
      visit_day: visit.day,
      visit_before: visit.before + (at === 5 ? 3 : 0),
      visit_after: visit.after,
      ends_treatment: visit.name === 'Week 24'
    }));
    const asked = file({
      protocol: {
        file: 'p.json',
        n_planned: 200,
        arms: [
          { arm_name: 'Placebo', arm_weight: 1 },
          { arm_name: 'Xanomeline High Dose', arm_weight: 2 }
        ],
        visit_plan: plan
      }
    });
    const { deviations } = readStudy(asked, pilot);
    const titles = deviations.map((one) => one.title);
    // The size, the arm left out, the arm with another weight, and the visits that differ.
    expect(titles).toContain('Xanomeline Low Dose');
    expect(titles).toContain('Xanomeline High Dose');
    expect(titles).not.toContain('Placebo');
    expect(titles).toContain(visits[5].name);
    expect(new Set(deviations.map((one) => one.id)).size).toBe(deviations.length);
  });

  it('takes a share let in against the criteria alike, written out or left to the simulator', () => {
    const at = (ie_violation_rate, protocol = pilot) =>
      countOf(onPilot({}, { findings: { ie_violation_rate } }), protocol).findings;
    // 5% is sim.data's default, and what the file with nothing set gives too.
    expect(at(0.05)).toBe(countOf(onPilot({}), pilot).findings);
    expect(at(0.1)).toBe(1);
    // Every criterion met is what the protocol says.
    expect(at(0)).toBe(0);
    expect(countOf(file({ findings: { ie_violation_rate: 0 } })).findings).toBe(1);
    const [one] = readStudy(
      onPilot({}, { findings: { ie_violation_rate: 0.1 } }),
      pilot
    ).deviations;
    expect(one.was).toBe(
      'Was 5%, the simulator’s default. The protocol says every criterion must be met.'
    );
  });

  it('counts each row taken out of a default table, but not where the study brings its own', () => {
    const arm = (arm_name) => ({ arm_name, arm_weight: 1 });
    const titles = (protocol) => readStudy(file({ protocol })).deviations.map((one) => one.title);
    expect(titles({ arms: [arm('Arm A')] })).toEqual(['Arm B']);
    expect(titles({ arms: [arm('Arm A'), arm('Mine')] })).toEqual(['Mine']);
    expect(titles({ lab_tests: defaultRows('lab_tests').slice(0, 25) })).toHaveLength(5);
    const plan = defaultRows('visit_plan');
    expect(titles({ visit_plan: plan.slice(0, -1) })).toEqual([plan.at(-1).visit_name]);
    // The table's own line is marked: the row has none.
    const study = readStudy(file({ protocol: { arms: [arm('Arm A')] } }));
    const lines = fileParts(study).flatMap((part) => part.lines);
    expect(lines.filter((one) => one.marked).map((one) => one.text.trim())).toEqual(['arms:']);
  });

  it('takes a visit without its optional columns as the same visit', () => {
    const visit_plan = defaultRows('visit_plan').map((row) =>
      Object.fromEntries(Object.entries(row).filter(([, value]) => value !== false))
    );
    expect(countOf(file({ protocol: { visit_plan } })).protocol).toBe(0);
  });

  it('puts every planted setting in findings', () => {
    const settings = {
      liver_rate: 0.1,
      outliers: 'many',
      lab_high_grade_rate: 0.1,
      arm_effects: [{ effect_arm: 'Arm A', effect_on: 'liver', effect_times: 2 }]
    };
    const findings = {
      conmed_dup_rate: 0.1,
      ie_violation_rate: 0.2,
      burden_missing_rate: 0,
      sdr_missing_rate: 0,
      site_status_missing_rate: 0
    };
    expect(countOf({ ...conduct(settings), findings })).toEqual({
      protocol: 0,
      conduct: 0,
      findings: 9
    });
  });

  it('says the count in words', () => {
    expect([0, 1, 5].map(plantedSaid)).toEqual([
      'No problems are planted beyond the simulator’s defaults',
      '1 problem is planted',
      '5 problems are planted'
    ]);
    expect([0, 1].map(deviationsSaid)).toEqual(['No planned deviations', '1 planned deviation']);
  });
});

describe('covering', () => {
  // Every planted thing has a number or a name that stands nowhere else.
  const planted = onPilot(
    {
      n_sites: 9,
      liver_rate: 0.0717,
      lab_high_grade_rate: 0.0618,
      outliers: 'many',
      site_traits: [
        { trait_site: 4321, size: 7.31, ae_factor: 0.137, pd_factor: 6.17, pd_last_day: 5432 },
        { trait_site: 8, lab_factor: 8.19, lag_factor: 9.23 }
      ],
      arm_effects: [
        { effect_arm: 'Xanomeline High Dose', effect_on: 'ae', effect_times: 1.5 },
        { effect_arm: 'Xanomeline High Dose', effect_on: 'liver', effect_times: 3.91 },
        { effect_arm: 'Xanomeline Low Dose', effect_on: 'liver', effect_times: 2.87 }
      ]
    },
    {
      findings: {
        ie_violation_rate: 0.0919,
        conmed_dup_rate: 0.0823,
        burden_missing_rate: 0.0727,
        sdr_missing_rate: 0.0631,
        site_status_missing_rate: 0.0539
      }
    }
  );
  // Two are effects of arms: one arm has an open effect too, and the other has none.
  const count = 12;
  const amounts =
    /4321|7\.31|0?\.137|6\.17|5432|8\.19|9\.23|3\.91|2\.87|7\.17|0?\.0717|6\.18|0?\.0618|9\.19|0?\.0919|8\.23|0?\.0823|7\.27|0?\.0727|6\.31|0?\.0631|5\.39|0?\.0539/;
  const names =
    /site_traits|outliers|liver|lab_high_grade|ie_violation|conmed_dup|missing_rate|severe|stand out|against a criterion|few events|late data|few or many|many, 3|site:|entered twice|unusual sites/i;

  // What sim.data says of a setting, and the protocol's criteria: the same in every study.
  const ALWAYS = /<details>.*?<\/details>|<ol class="st-criteria">.*?<\/ol>/gs;

  /** All that is on the page and all that the panel says of itself, in every place and tab. */
  function everything(handle, seen) {
    const all = [];
    const keep = () => all.push(box.outerHTML.replace(ALWAYS, ''), JSON.stringify(handle.state()));
    keep();
    for (const tab of TABS) {
      press('tab', tab);
      keep();
    }
    press('tab', 'list');
    press('action', 'filter-all');
    keep();
    const places = [...box.querySelectorAll('[data-place]')].map((one) => one.dataset.place);
    for (const place of new Set(places)) {
      if (![...box.querySelectorAll('[data-place]')].some((one) => one.dataset.place === place)) {
        press('tab', 'list');
      }
      press('place', place);
      keep();
    }
    return [...all, ...seen.map((one) => JSON.stringify(one))].join('\n');
  }

  for (const phone of [false, true]) {
    it(`tells nothing but the number before Show${phone ? ', on a phone' : ''}`, () => {
      if (phone) onPhone();
      const seen = [];
      const handle = mount({ document: planted, protocol: pilot, onView: (at) => seen.push(at) });
      const all = everything(handle, seen);
      expect(box.textContent).toContain(`${count} problems are planted`);
      expect(all.match(amounts)).toBeNull();
      expect(all.match(names)).toBeNull();
      expect(handle.state().shown).toBe(false);
    });

    it(`looks the same whatever is planted${phone ? ', on a phone' : ''}`, () => {
      if (phone) onPhone();
      const drawn = (settings) => {
        box.textContent = '';
        mount({ document: conduct({ n_sites: 40, ...settings }) });
        press('tab', 'file');
        // Ids are counted up with every mount.
        return box.innerHTML.replace(/sb\d+-/g, '');
      };
      const one = drawn({ site_traits: [{ trait_site: 33, ae_factor: 0.2 }] });
      expect(drawn({ outliers: 'few' })).toBe(one);
      expect(drawn({ liver_rate: 0.5 })).toBe(one);
      expect(drawn({ lab_high_grade_rate: 0.5 })).toBe(one);
      const effect = { effect_arm: 'Arm A', effect_on: 'liver', effect_times: 4 };
      expect(drawn({ arm_effects: [effect] })).toBe(one);
    });
  }

  it('marks no line of an arm for a planted effect on it', () => {
    const effect = (on, effect_times) => ({
      effect_arm: 'Xanomeline High Dose',
      effect_on: on,
      effect_times
    });
    const drawn = (arm_effects, findings = {}) => {
      box.textContent = '';
      mount({ document: onPilot({ arm_effects }, { findings }), protocol: pilot });
      const all = TABS.map((tab) => press('tab', tab) && box.innerHTML);
      press('tab', 'list');
      press('action', 'filter-all');
      return [...all, box.innerHTML].join('').replace(/sb\d+-/g, '');
    };
    // A row that changes nothing is no deviation, and stands in the file.
    const alone = drawn([effect('ae', 1)], { conmed_dup_rate: 0.1 });
    expect(alone).toContain('effect_times: 1');
    expect(alone).not.toContain('st-line-set');
    expect(drawn([effect('ae', 1), effect('liver', 3)])).toBe(alone);
    // As with another planted problem, for the number is told.
    expect(drawn([effect('ae', 2), effect('liver', 3)])).toBe(
      drawn([effect('ae', 2)], { conmed_dup_rate: 0.1 })
    );
  });

  it('counts what is planted on an arm in Findings, also when the arm has another effect', () => {
    const arm_effects = ['ae', 'liver'].map((effect_on) => ({
      effect_arm: 'Arm A',
      effect_on,
      effect_times: 3
    }));
    for (const phone of [false, true]) {
      box.textContent = '';
      if (phone) onPhone();
      const handle = mount({ document: conduct({ liver_rate: 0.1, arm_effects }) });
      expect(handle.state().counts).toEqual({ protocol: 0, conduct: 1, findings: 2 });
      expect(box.textContent).toContain('2 problems are planted');
      press('action', 'show');
      expect(handle.state().counts).toEqual({ protocol: 0, conduct: 1, findings: 2 });
      press('tab', 'list');
      const { textContent } = box.querySelector('.st-sheet');
      expect(textContent).toContain('Arm A: adverse events ×3');
      expect(textContent).toContain('Arm A: liver signal ×3');
      if (phone) {
        const findings = box.querySelector('.st-part-findings').textContent;
        expect(findings).toContain('Arm A: liver signal ×3');
        expect(findings).not.toContain('adverse events ×3');
      }
    }
  });

  it('looks the same in the list of all settings, too', () => {
    const listed = (settings) => {
      box.textContent = '';
      mount({ document: conduct(settings) });
      press('tab', 'list');
      press('action', 'filter-all');
      return box.innerHTML.replace(/sb\d+-/g, '');
    };
    const effect = { effect_arm: 'Arm A', effect_on: 'liver', effect_times: 4 };
    expect(listed({ lab_high_grade_rate: 0.5 })).toBe(listed({ arm_effects: [effect] }));
  });

  it('says a file that cannot be written without naming why', () => {
    const settings = { site_traits: [{ trait_site: 3, ae_factor: 1e-310 }] };
    mount({ document: conduct(settings) });
    press('tab', 'file');
    const said = box.querySelector('[data-kind=problem]').textContent;
    expect(said).not.toMatch(names);
    press('action', 'show');
    expect(box.querySelector('[data-kind=problem]').textContent).toContain('site_traits');
  });

  it('shows all of it after Show, and covers it again, from the keyboard and in words', () => {
    const seen = [];
    const handle = mount({ document: planted, protocol: pilot, onView: (at) => seen.push(at) });
    const before = box.innerHTML;
    const show = box.querySelector('[data-action=show]');
    // Buttons of the page itself: Enter and Space press them.
    expect(show.tagName).toBe('BUTTON');
    expect(show.textContent).toBe('Show');
    show.click();
    const status = box.querySelector('[role=status]');
    expect(status.textContent).toBe(`${count} problems are planted. The findings are shown now.`);
    expect(handle.state()).toMatchObject({ shown: true, counts: { findings: count } });
    const cover = box.querySelector('[data-action=cover]');
    expect(document.activeElement).toBe(cover);
    expect(cover.tagName).toBe('BUTTON');
    expect(box.textContent).toContain('7.17% get a liver signal');
    press('place', 'site:8');
    expect(box.querySelector('.st-sheet').textContent).toContain('×8.19');
    expect(box.querySelector('.st-sheet').textContent).toContain('×9.23');
    press('tab', 'file');
    expect(box.querySelector('.st-sheet').textContent).toContain('0.0919');

    box.querySelector('[data-action=cover]').click();
    expect(status.textContent).toBe('The planted problems are covered again.');
    expect(document.activeElement).toBe(box.querySelector('[data-action=show]'));
    expect(handle.state()).toMatchObject({ shown: false, place: null });
    expect(box.innerHTML).not.toMatch(amounts);
    expect(seen.map((at) => at.shown)).toEqual([true, true, true, false]);
    press('tab', 'place');
    press('tab', 'place');
    expect(box.querySelector('.st-picture').outerHTML).toBe(
      new DOMParser().parseFromString(before, 'text/html').querySelector('.st-picture').outerHTML
    );
  });

  it('opens shown when the page says so', () => {
    expect(mount({ document: planted, protocol: pilot, shown: true }).state().shown).toBe(true);
    expect(box.querySelector('[data-action=show]')).toBeNull();
  });

  it('saves and copies the whole file, and says beside the buttons that it names them', async () => {
    const saved = [];
    const copied = [];
    vi.stubGlobal('navigator', {
      clipboard: { writeText: async (text) => copied.push(text) }
    });
    mount({ document: planted, protocol: pilot, save: (...all) => saved.push(all) });
    press('tab', 'file');
    expect(box.querySelector('.st-sheet').textContent).toContain(
      'Covering is in this panel only. The file you copy or save names every planted problem in plain text.'
    );
    press('action', 'save');
    press('action', 'copy');
    // The answer is seen, beside the button.
    const answer = box.querySelector('.st-sheet .sb-row [role=status]');
    expect(answer.className).not.toContain('st-hidden');
    await vi.waitFor(() => expect(answer.textContent).toMatch(/copied/));
    vi.stubGlobal('navigator', { clipboard: { writeText: () => Promise.reject(new Error()) } });
    press('action', 'copy');
    await vi.waitFor(() => expect(answer.textContent).toMatch(/did not allow copying/));
    vi.unstubAllGlobals();
    const [[name, text, type]] = saved;
    expect([name, type]).toEqual(['study.yaml', 'application/yaml']);
    expect(copied).toEqual([text]);
    expect(parse(text).conduct.site_traits[0].trait_site).toBe(4321);
  });
});

describe('the study file as text', () => {
  const lines = (text) => text.split('\n').filter(Boolean);

  it('is, line by line, the file that is saved, and reads back as the study', () => {
    for (const [name, protocol] of [
      ['cdisc-pilot', pilot],
      ['cdisc-pilot-plain', pilot],
      ['no-protocol', null]
    ]) {
      const study = readStudy(example(name), protocol);
      const shown = fileParts(study).flatMap((part) => part.lines.map((line) => line.text));
      expect(lines(shown.join('\n'))).toEqual(lines(fileText(study)));
      expect(parse(fileText(study))).toEqual(example(name));
    }
  });

  it('marks the lines of each planned deviation and no others', () => {
    const study = readStudy(example('cdisc-pilot'), pilot);
    const marked = fileParts(study)
      .flatMap((part) => part.lines)
      .filter((line) => line.marked)
      .map((line) => line.text.trim());
    expect(marked).toEqual([
      'n_sites: 12',
      'dropout_rate: 0.25',
      '- score_name: ADAS-Cog',
      'score_base: 24',
      'score_sd: 6.5',
      'score_change: 2.5',
      'score_min: 0',
      'score_max: 70',
      '- effect_arm: Xanomeline High Dose',
      'effect_on: score',
      'effect_of: ADAS-Cog',
      'effect_add: -3',
      'liver_rate: 0.02',
      '- trait_site: 3',
      'ae_factor: 0.3',
      '- trait_site: 7',
      'lag_factor: 5',
      'ie_violation_rate: 0.1'
    ]);
  });

  it('writes the names in other tools’ parts whatever they are, and says which part it cannot write', () => {
    const build = { 'data-cut': '2024-06-30', yes: 1, 'a: b': [{ '#': 'x' }] };
    expect(parse(fileText(readStudy(file({ build })))).build).toEqual(build);
    mount({ document: file({ build: { when: 1e-310 } }) });
    press('tab', 'file');
    expect(box.querySelector('[data-kind=problem]').textContent).toBe(
      'This study holds something that a study.yaml cannot hold, in its part build.'
    );
  });

  it('names a protocol that was handed over read, and takes dates and empty values', () => {
    const study = readStudy(
      file({ protocol: { file: pilot }, study: { title: 'T', area: null, when: new Date(0) } })
    );
    const back = parse(fileText(study));
    expect(back.protocol.file).toBe('made-up.protocol.json');
    expect(back.study).toEqual({ title: 'T', when: '1970-01-01' });
  });
});

describe('a stranger’s texts', () => {
  const nasty =
    '"><img src=x onerror="window.hurt=1"><script>window.hurt=1</script></style></svg>{{version}} ‮txt';

  it('stand as text wherever they are, in the file and in the protocol', () => {
    const protocol = structuredClone(pilot);
    Object.assign(protocol, { acronym: nasty, title: nasty, indication: nasty, product: nasty });
    protocol.source.attribution = nasty;
    protocol.arms = [nasty, `${nasty} two`];
    protocol.visits.forEach((visit, at) => {
      visit.name = `${nasty} ${at}`;
      visit.epoch = nasty;
    });
    protocol.design.blinding = nasty;
    protocol.eligibility = { inclusion: [nasty], exclusion: [nasty] };
    const document_ = onPilot(
      {
        scores: [{ score_name: nasty, score_base: 1, score_sd: 1 }],
        arm_effects: [
          { effect_arm: nasty, effect_on: 'score', effect_of: nasty, effect_add: 1 },
          { effect_arm: `${nasty} two`, effect_on: 'ae', effect_of: nasty, effect_times: 3 },
          { effect_arm: nasty, effect_on: 'liver', effect_times: 3 }
        ],
        site_traits: [{ trait_site: 1, ae_factor: 3 }]
      },
      { study: { title: nasty, acronym: nasty }, id: 'made-up', seed: nasty }
    );
    for (const phone of [false, true]) {
      box.textContent = '';
      if (phone) onPhone();
      mount({ document: document_, protocol, shown: true });
      const check = () => {
        expect(box.querySelectorAll('img, script, style, iframe, foreignObject')).toHaveLength(0);
        for (const node of box.querySelectorAll('*')) {
          for (const { name, value } of node.attributes) {
            expect(name).not.toMatch(/^on|^style$|^href$/);
            if (['class', 'id', 'd', 'fill', 'transform'].includes(name)) {
              expect(value).not.toContain('onerror');
            }
          }
        }
        // Nothing turns the text around it.
        expect(box.querySelector('.st-picture').textContent).not.toContain('‮');
      };
      check();
      for (const tab of TABS) {
        press('tab', tab);
        check();
      }
      press('tab', 'list');
      press('action', 'filter-all');
      const places = new Set(
        [...box.querySelectorAll('[data-place]')].map((one) => one.dataset.place)
      );
      expect(places.size).toBeGreaterThan(20);
      for (const place of places) {
        if (![...box.querySelectorAll('[data-place]')].some((one) => one.dataset.place === place)) {
          press('tab', 'list');
        }
        press('place', place);
        check();
      }
    }
    expect(window.hurt).toBeUndefined();
  }, 30_000);

  it('turn no text around them, and an acronym that is no text counts as none', () => {
    const arm_name = '\u061c10 / 25 mg';
    mount({ document: file({ protocol: { arms: [{ arm_name, arm_weight: 1 }] } }) });
    press('place', 'arms');
    expect(box.innerHTML).not.toContain('\u061c');
    for (const acronym of [{ toString: 1 }, { a: 1 }, ['x'], true]) {
      mount({ document: file({ study: { acronym, title: 'A title' } }) });
      expect(box.querySelector('.st-name p').textContent).toBe(
        'A title · simulated · seed 1 · read only'
      );
    }
    for (const study of [null, 'x', 5]) {
      mount({ document: file({ study }) });
      expect(box.querySelector('.st-name p').textContent).toContain('made-up');
    }
  });

  it('that sim.data refuses are said in a sentence, and the panel does not fall over', () => {
    for (const wrong of [
      { format: nasty },
      file({ conduct: { [nasty]: 1 } }),
      conduct({ n_sites: 'many' }),
      onPilot({})
    ]) {
      const handle = mount({ document: wrong });
      const said = box.querySelector('[data-kind=problem]');
      expect(said.textContent.length).toBeGreaterThan(20);
      expect(box.querySelectorAll('img')).toHaveLength(0);
      expect(handle.state().problem).toBe(said.textContent);
      handle.destroy();
      expect(box.childNodes).toHaveLength(0);
    }
  });
});

describe('many things, few things and none', () => {
  const range = (count, make) => Array.from({ length: count }, (_, at) => make(at));
  const cases = {
    'one site': conduct({ n_sites: 1 }),
    '5,000 sites, each with a problem': conduct({
      n_sites: 5000,
      site_traits: range(5000, (at) => ({ trait_site: at + 1, ae_factor: 0.5 }))
    }),
    'nobody screened': conduct({ n_participants: 0 }),
    'everybody fails screening': conduct({ screen_fail_rate: 1 }),
    '100,000 screened for 10': file({
      protocol: { n_planned: 10 },
      conduct: { n_participants: 100000 }
    }),
    'one arm': file({ protocol: { arms: [{ arm_name: 'Only', arm_weight: 1 }] } }),
    '30 arms': file({
      protocol: { arms: range(30, (at) => ({ arm_name: `Arm ${at}`, arm_weight: at + 1 })) }
    }),
    '60 visits': file({
      protocol: {
        visit_plan: range(60, (at) => ({
          visit_name: `Visit ${at}`,
          visit_day: at ? at * 7 : -7,
          visit_before: 2,
          visit_after: 2,
          ends_treatment: at === 50
        }))
      }
    }),
    'one visit': file({
      protocol: { visit_plan: [{ visit_name: 'V', visit_day: 1, ends_treatment: true }] }
    }),
    'days out of order and far apart': file({
      protocol: {
        visit_plan: [
          { visit_name: 'B', visit_day: 90000 },
          { visit_name: 'A', visit_day: -900 },
          { visit_name: 'C', visit_day: 0, ends_treatment: true }
        ]
      }
    }),
    'no visits, forms or tests': file({
      protocol: { visit_plan: [], visit_forms: [], lab_tests: [], arms: [] }
    }),
    'long names': file({
      id: 'long',
      protocol: {
        study_title: 'word '.repeat(400),
        indication: 'x'.repeat(500),
        arms: range(2, (at) => ({ arm_name: `${'長い名前'.repeat(40)}${at}`, arm_weight: 1 }))
      },
      conduct: { scores: [{ score_name: 's'.repeat(300), score_base: 1e9, score_sd: 1 }] }
    }),
    'scores past what can be drawn': conduct({
      scores: [{ score_name: 's', score_base: 1e308, score_sd: 1, score_change: 1e308 }],
      arm_effects: [{ effect_arm: 'Arm A', effect_on: 'score', effect_of: 's', effect_add: 1e308 }]
    }),
    'a site that is not there, and one twice': conduct({
      n_sites: 3,
      site_traits: [
        { trait_site: 50, ae_factor: 2 },
        { trait_site: 2, ae_factor: 2 },
        { trait_site: 2, ae_factor: 3 }
      ]
    })
  };
  for (const [name, document_] of Object.entries(cases)) {
    it(
      name,
      () => {
        for (const phone of [false, true]) {
          box.textContent = '';
          if (phone) onPhone();
          const handle = mount({ document: document_, shown: true });
          expect(box.innerHTML).not.toMatch(/NaN|Infinity|undefined|\[object/);
          for (const place of new Set(
            [...box.querySelectorAll('.st-picture [data-place]')].map((one) => one.dataset.place)
          )) {
            press('place', place);
          }
          press('tab', 'list');
          press('action', 'filter-all');
          press('tab', 'file');
          expect(box.innerHTML).not.toMatch(/NaN|Infinity|undefined|\[object/);
          expect(box.querySelectorAll('*').length).toBeLessThan(8000);
          handle.destroy();
        }
      },
      60_000
    );
  }

  it('cuts very long names in one pass, and takes thousands of rows', () => {
    const long = (at) => `${at}${'x'.repeat(9999)}`;
    const arms = range(10, (at) => ({ arm_name: long(at), arm_weight: 1 }));
    const arm_effects = arms.map(({ arm_name }) => ({
      effect_arm: arm_name,
      effect_on: 'ae',
      effect_times: 2
    }));
    // Counted, not timed: a cut that measured the whole again took 13 seconds.
    const letters = vi.spyOn(String.prototype, Symbol.iterator);
    mount({ document: file({ protocol: { arms }, conduct: { arm_effects } }) });
    expect(letters.mock.calls.length).toBeLessThan(5000);
    letters.mockRestore();
    expect(fit('abcdef', 4 * 6.655)).toBe('abc…');
    expect(fit('abcd', 4 * 6.655)).toBe('abcd');
    expect(fit('長い名前', 20)).toBe('長…');

    const traits = range(150000, (at) => ({ trait_site: at + 1, size: 2 }));
    mount({ document: conduct({ site_traits: traits }), shown: true });
    expect(box.querySelector('.st-findings')).not.toBeNull();
    onPhone();
    const visit_plan = range(5000, (at) => ({ visit_name: `V${at}`, visit_day: at + 1 }));
    mount({ document: file({ protocol: { visit_plan } }) });
    expect(box.querySelectorAll('.st-part-protocol *').length).toBeLessThan(400);
  }, 60_000);

  it('draws the sites with a problem first when it cannot draw all', () => {
    mount({
      document: conduct({
        n_sites: 5000,
        site_traits: [
          { trait_site: 4444, ae_factor: 2 },
          { trait_site: 77, ae_factor: 2 }
        ]
      }),
      shown: true
    });
    const sites = [...box.querySelectorAll('.st-findings [role=button][data-place^="site:"]')].map(
      (one) => one.dataset.place
    );
    expect(sites.slice(0, 3)).toEqual(['site:77', 'site:4444', 'site:1']);
    expect(sites.at(-1)).toBe('site:more');
  });

  it('shows a long list in part, and all of it when asked', () => {
    mount({ document: cases['5,000 sites, each with a problem'], shown: true });
    press('tab', 'list');
    expect(box.querySelectorAll('.st-sheet .st-item').length).toBe(201);
    press('action', 'whole');
    expect(box.querySelectorAll('.st-sheet .st-item').length).toBe(5001);
  });
});

describe('the panel', () => {
  it('has a place for what sim.data 0.6.0 and 0.7.0 brought', () => {
    const effects = [
      ['ae', { effect_times: 2 }],
      ['dropout', { effect_times: 1.5 }],
      ['liver', { effect_times: 3 }],
      ['lab', { effect_of: 'Alanine Aminotransferase', effect_add: 12 }],
      ['ecg', { effect_of: 'QTcF Interval, Aggregate', effect_add: 8 }],
      ['ecg', { effect_of: 'ECG Mean Heart Rate', effect_add: 4 }],
      ['score', { effect_of: 'ADAS-Cog', effect_add: -3 }]
    ];
    mount({
      protocol: pilot,
      document: onPilot({
        ae_screen_rate: 1,
        lab_high_grade_rate: 0.02,
        liver_rate: 0.03,
        outliers: 'few',
        scores: [{ score_name: 'ADAS-Cog', score_base: 24, score_sd: 6 }],
        arm_effects: effects.map(([on, more]) => ({
          effect_arm: 'Xanomeline High Dose',
          effect_on: on,
          ...more
        }))
      }),
      shown: true
    });
    const drawn = box.querySelector('.st-picture').textContent;
    for (const words of [
      'adverse events ×2',
      'leaving early ×1.5',
      'QTcF +8',
      'heart rate +4',
      'Alanine Aminotransferase +12',
      'Xanomeline High Dose ×3',
      'High Dose 21',
      'ECG',
      '2% severe labs',
      '3% get a liver signal',
      'the simulator picks them, the file does not name them'
    ]) {
      expect(drawn, words).toContain(words);
    }
  });

  it('says what a place is, its value, where it comes from and what it was', () => {
    mount({ document: example('cdisc-pilot'), protocol: pilot });
    const sheet = () => box.querySelector('.st-sheet').textContent;
    press('place', 'leave');
    expect(sheet()).toContain('Share who leave early25%');
    expect(sheet()).toContain('Planned deviation. Was 15%, the simulator’s default.');
    expect(sheet()).toContain('Share who die on study5%The simulator’s default.');
    press('place', 'planned');
    expect(sheet()).toContain('300 participantsFrom the protocol.');
    press('place', 'arms');
    expect(sheet()).toContain('Xanomeline High Dose');
    press('place', 'criteria');
    expect(sheet()).toContain('Planned age: 50 to 100 years.');
  });

  it('says what a changed row was, on the drawing’s place and in the list', () => {
    const arm = (arm_name, arm_weight) => ({ arm_name, arm_weight });
    const arms = [arm('Placebo', 1), arm('Xanomeline Low Dose', 1), arm('Xanomeline High Dose', 2)];
    const visit_forms = settingsIn(onPilotRead).find((row) => row.name === 'visit_forms').rows;
    mount({
      document: file({
        protocol: {
          file: 'p.json',
          arms,
          visit_forms: [
            ...visit_forms.filter((row) => !(row.form_visit === 'Week 2' && row.form === 'VS')),
            { form_visit: 'Week 2', form: 'PK' }
          ]
        }
      }),
      protocol: pilot
    });
    const sheet = () => box.querySelector('.st-sheet').textContent;
    const said =
      'Xanomeline High Dose. Treatment arms: randomization weight 2. Was 1, as the protocol says.';
    press('place', 'arms');
    expect(sheet()).toContain(`Planned deviation. ${said}`);
    press('tab', 'list');
    expect(sheet()).toContain(said.replace('. ', ''));
    expect(sheet()).toContain(
      'Week 2Forms at each visit: added Drug levels (PK); taken out Vital signs (VS). The rest is as the protocol says.'
    );
    press('place', 'score');
  });

  it('says where a value in the file comes from without calling it what it was', () => {
    const source = (document_, name, protocol = pilot) =>
      sourceSaid(readStudy(document_, protocol).settings.find((row) => row.name === name));
    expect(source(onPilot({ start_dt: '2025-06-01' }), 'start_dt')).toBe(
      'Set in this study. Was 1 Jan 2024, the simulator’s default. Every study has its own.'
    );
    expect(source(onPilot({ start_dt: '2024-01-01' }), 'start_dt')).toBe(
      'Set in this study, same as the simulator’s default.'
    );
    expect(source(onPilot({ n_participants: 400 }), 'n_participants')).toBe(
      'Set in this study, same as the size planned asks for.'
    );
    expect(source(onPilot({ study_end: 'last_visit' }), 'study_end')).toBe(
      'Set in this study, same as the simulator’s default with a protocol.'
    );
    // The protocol does not say it, so it is not said to come from there.
    expect(source(onPilot({}), 'study_end')).toBe('The simulator’s default with a protocol.');
    expect(source(conduct({ months: 4, enroll_months: 4 }), 'enroll_months', null)).toBe(
      'Set in this study, same as what the other settings give.'
    );
    expect(source(file(), 'study_id', null)).toBe('Every study has its own.');
    const findings = { ie_violation_rate: 0 };
    expect(source(onPilot({}, { findings }), 'ie_violation_rate')).toBe(
      'Set in this study. Was 5%, the simulator’s default. The protocol says every criterion must be met. So this is no planned deviation.'
    );
    const neutral = [{ effect_arm: 'Arm A', effect_on: 'ae', effect_times: 1 }];
    expect(source(conduct({ arm_effects: neutral }), 'arm_effects', null)).toContain(
      'It changes nothing.'
    );
  });

  it('says of a study of a set length that it ran to the last visit, and marks what set it', () => {
    for (const settings of [
      { months: 12 },
      { months: 18 },
      { study_end: 'months', months: 18 },
      { study_end: 'months' }
    ]) {
      const study = readStudy(onPilot(settings), pilot);
      expect(study.deviations).toHaveLength(1);
      expect(study.deviations[0].title).toBe(
        `Length of the study: ${settings.months ?? 12} months`
      );
      expect(study.deviations[0].was).toBe(
        'Ran to the last visit, the simulator’s default with a protocol.'
      );
      const marked = fileParts(study)
        .flatMap((part) => part.lines)
        .filter((line) => line.marked);
      expect(marked).toHaveLength(Object.keys(settings).length);
    }
  });

  it('says that a number reaches the size planned only where a protocol plans it', () => {
    const was = (document_, protocol) => readStudy(document_, protocol).deviations.at(-1).was;
    const asked = file({ protocol: { n_planned: 300 }, conduct: { n_participants: 500 } });
    const [screened] = readStudy(asked).deviations.filter((one) => one.id === 'n_participants');
    expect(screened.was).toBe('Was 100 participants, the simulator’s default.');
    expect(was(onPilot({ n_participants: 399 }), pilot)).toBe(
      'Was 400 participants, enough to reach the size planned.'
    );
  });

  it('draws a score to where sim.data has it at the end of treatment', () => {
    const drawn = (score, arm_effects = []) => {
      box.textContent = '';
      const scores = [{ score_name: 'Pain', score_base: 50, score_sd: 10, ...score }];
      mount({ document: conduct({ scores, arm_effects }) });
      const place = box.querySelector('.st-picture [data-place=score]');
      const [line] = place.querySelectorAll('.st-score');
      const [x1, y1, x2, y2] = line
        .getAttribute('d')
        .match(/-?[\d.]+/g)
        .map(Number);
      for (const dot of place.querySelectorAll('.st-measured.st-usual')) {
        const [x, y] = ['cx', 'cy'].map((name) => Number(dot.getAttribute(name)));
        if (arm_effects.length === 0 && x <= x2) {
          expect(Math.abs(y1 + ((x - x1) / (x2 - x1)) * (y2 - y1) - y)).toBeLessThan(0.2);
        }
      }
      return place.getAttribute('aria-label');
    };
    // The last visit is day 197 and treatment ends on day 141: 50 − 21 × 140/196.
    const effect = { effect_arm: 'Arm B', effect_on: 'score', effect_of: 'Pain', effect_add: -7 };
    expect(drawn({ score_change: -21 }, [effect])).toBe(
      'Pain by arm, average aimed for at the end of treatment: Arm A 35, Arm B 30. The full change is reached on day 197. Planned deviation.'
    );
    expect(drawn({ score_change: -20, score_day: 300 })).toContain('Arm A 40.64, Arm B 40.64');
    expect(drawn({ score_change: -20, score_day: 57 })).toContain('Arm A 30, Arm B 30. Planned');
  });

  it('names in a place’s label only a source that is true of all it says', () => {
    const label = (document_, place, options = {}) => {
      box.textContent = '';
      mount({ document: document_, protocol: pilot, ...options });
      return box.querySelector(`.st-picture [data-place=${place}]`).getAttribute('aria-label');
    };
    expect(label(onPilot({}), 'calendar')).toMatch(/6 months\. The simulator’s default\.$/);
    expect(label(onPilot({ start_dt: '2025-06-01' }), 'calendar')).toMatch(/for 6 months\.$/);
    expect(label(onPilot({}), 'screened')).toMatch(/Worked out\.$/);
    expect(label(onPilot({}), 'arms')).toMatch(/From the protocol\.$/);
    const findings = { ie_violation_rate: 0 };
    expect(label(onPilot({}, { findings }), 'gate', { shown: true })).toMatch(
      /criterion\. Set in this study\.$/
    );
  });

  it('draws no flag of its own accord in a study with nothing planted', () => {
    const flags = () => box.querySelectorAll('.st-picture .st-flag-on').length;
    mount({ document: example('cdisc-pilot-plain'), protocol: pilot, shown: true });
    expect(flags()).toBe(0);
    box.textContent = '';
    const findings = { ie_violation_rate: 0.1 };
    mount({ document: onPilot({}, { findings }), protocol: pilot, shown: true });
    expect(flags()).toBe(1);
  });

  it('says of a site that the simulator may pick it, and how many it picks', () => {
    mount({ document: conduct({ n_sites: 12, outliers: 'few' }), shown: true });
    const site = box.querySelector('[data-place="site:4"]');
    const said = 'Not set to differ; the simulator may pick it.';
    expect(site.getAttribute('aria-label')).toBe(`Site 4. ${said}`);
    press('place', 'site:4');
    expect(box.querySelector('.st-sheet').textContent).toContain(said);
    expect(box.querySelector('.st-picture').textContent).toContain(
      '2 of 12 sites: the simulator picks them'
    );
  });

  it('says 1 per 30 days, 1 event, and nothing given for a size of 0', () => {
    mount({ document: conduct({ ae_rate: 1 }) });
    expect(box.querySelector('.st-picture').textContent).toContain('1 event a month');
    press('place', 'events');
    expect(box.querySelector('.st-sheet').textContent).toContain('1 per 30 days');
    press('place', 'planned');
    expect(box.querySelector('.st-sheet').textContent).toContain('Not given');
  });

  it('says of a study without a protocol the same in every part', () => {
    mount({ document: file() });
    press('tab', 'list');
    for (const part of ['.st-picture', '.st-sheet']) {
      const words = box.querySelector(part).textContent;
      expect(words).toContain('No protocol is given');
      expect(words).not.toMatch(/What the protocol says|Read only/);
    }
  });

  it('heads what is no deviation on a phone with something true of all of it', () => {
    onPhone();
    const settings = { n_participants: 400, start_dt: '2025-06-01', dropout_rate: 0.2 };
    mount({ document: onPilot(settings), protocol: pilot });
    expect(box.querySelector('.st-part-conduct .st-between').textContent).toBe('The rest');
    expect(box.textContent).not.toContain('Not set in this study');
  });

  it('puts a deviation in its own section of all settings', () => {
    const arm_effects = [{ effect_arm: 'Arm A', effect_on: 'liver', effect_times: 3 }];
    mount({ document: conduct({ liver_rate: 0.05, arm_effects }), shown: true });
    press('tab', 'list');
    press('action', 'filter-all');
    const [, middle] = box.querySelector('.st-sheet').innerHTML.split('st-conduct-ground');
    const [before, after] = middle.split('st-findings-ground');
    expect(before).not.toContain('liver signal');
    expect(after).toContain('Arm A: liver signal ×3');
  });

  it('names a score that is followed before one that only says who may take part', () => {
    mount({ document: example('cdisc-pilot-plain'), protocol: pilot });
    const drawn = box.querySelector('.st-picture').textContent;
    expect(drawn).toContain('ADAS-Cog');
    expect(drawn).not.toContain('Hachinski');
    press('place', 'done');
    expect(box.querySelector('.st-visits').textContent).toContain('Hachinski Ischemic Scale');
  });

  it('has a heading for each section, and says the triangle, for one who hears it', () => {
    mount({ document: example('cdisc-pilot'), protocol: pilot });
    const titles = [...box.querySelectorAll('.st-picture [role=heading]')];
    expect(titles.map((one) => one.textContent)).toEqual(['Protocol', 'Conduct', 'Findings']);
    expect(box.querySelector('[data-action=show]').getAttribute('aria-label')).toBe(
      'Show the planted problems'
    );
    press('tab', 'list');
    press('action', 'filter-all');
    expect(box.querySelector('.st-sheet .st-item .st-hidden').textContent).toBe(
      'Planned deviation: '
    );
  });

  it('goes through the tabs with the arrows, Home and End, and opens the one it is on', () => {
    const handle = mount({ document: file() });
    const key = (name) =>
      box
        .querySelector('[role=tab][aria-selected=true]')
        .dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));
    for (const [name, tab] of [
      ['ArrowRight', 'list'],
      ['End', 'file'],
      ['ArrowRight', 'place'],
      ['ArrowLeft', 'file'],
      ['Home', 'place']
    ]) {
      key(name);
      expect(handle.state().tab).toBe(tab);
      expect(box.querySelector('.st').dataset.open).toBe('true');
    }
  });

  it('closes the sheet where it lies over the drawing, by its button and by Escape', () => {
    onPhone();
    const seen = vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockReturnValue(box);
    mount({ document: file() });
    const isOpen = () => box.querySelector('.st').dataset.open;
    press('place', 'arms');
    expect(isOpen()).toBe('true');
    box.querySelector('.st-close').click();
    expect(isOpen()).toBe('false');
    expect(document.activeElement.dataset.place).toBe('arms');
    press('place', 'sites');
    document.activeElement.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );
    expect(isOpen()).toBe('false');
    expect(document.activeElement.dataset.place).toBe('sites');
    seen.mockRestore();
  });

  it('lists every setting there is once the problems are shown, by sim.data’s own labels', () => {
    mount({ document: file(), shown: true });
    press('tab', 'list');
    press('action', 'filter-all');
    const titles = [...box.querySelectorAll('.st-sheet .st-item-title')].map((n) => n.textContent);
    const labels = settingsOf(file(), engine).map((row) => row.label);
    expect(titles.sort()).toEqual(labels.sort());
  });

  it('has no control that looks as if it could change a value', () => {
    mount({ document: example('cdisc-pilot'), protocol: pilot, shown: true });
    for (const tab of TABS) {
      press('tab', tab);
      expect(box.querySelectorAll('input, select, textarea, [contenteditable]')).toHaveLength(0);
      expect(box.textContent).not.toMatch(/go back|simulate again|add an amendment/i);
    }
  });

  it('goes from place to place with the arrow keys, opens one with Enter, and back with Escape', () => {
    const handle = mount({ document: example('cdisc-pilot'), protocol: pilot });
    const stops = [...box.querySelectorAll('.st-place[tabindex="0"]')];
    expect(stops.map((one) => one.closest('[role=group]').getAttribute('class'))).toEqual([
      'st-blueprint',
      'st-conduct'
    ]);
    const key = (node, name) =>
      node.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));
    stops[1].focus();
    key(stops[1], 'ArrowRight');
    const next = document.activeElement;
    expect(next).not.toBe(stops[1]);
    expect(next.getAttribute('aria-label')).toMatch(/\.$/);
    key(next, 'Enter');
    expect(handle.state().place).toBe(next.dataset.place);
    expect(document.activeElement).toBe(box.querySelector('.st-place-title'));
    key(document.activeElement, 'Escape');
    expect(document.activeElement.dataset.place).toBe(next.dataset.place);
  });

  it('keeps CDISC’s credit under a protocol of theirs, on a phone too, and has none without', () => {
    mount({ document: example('cdisc-pilot'), protocol: pilot });
    expect(box.querySelector('.st-credit').textContent).toBe(CDISC_ATTRIBUTION);
    box.textContent = '';
    const width = onPhone();
    mount({ document: example('cdisc-pilot'), protocol: pilot });
    expect(box.querySelector('.st-credit').textContent).toBe(CDISC_ATTRIBUTION);
    width.mockRestore();
    box.textContent = '';
    mount({ document: file() });
    expect(box.querySelector('.st-credit')).toBeNull();
  });

  it('is light or dark as the page says, and empties its element', () => {
    const handle = mount({ document: file(), theme: 'dark' });
    expect(box.querySelector('.sb').dataset.theme).toBe('dark');
    handle.destroy();
    expect(box.childNodes).toHaveLength(0);
    expect(() => mountSettings(box, {})).toThrow('mountSettings needs a document');
    expect(() => mountSettings('#nowhere', { document: file() })).toThrow('no element');
  });
});

describe('the panel’s style sheet', () => {
  const STYLE_ID = 'study-builder-settings-styles';

  it('goes into a document once, after the shared one, as an element where a document adopts none', () => {
    mount({ document: file() });
    mount({ document: file() });
    const sheets = [...document.head.querySelectorAll('style')].map(({ id }) => id);
    expect(sheets).toEqual(['study-builder-styles', STYLE_ID]);
  });

  it('is adopted, once, where a document can, with no element for a page’s policy to refuse', () => {
    const page = document.implementation.createHTMLDocument('');
    const CSSStyleSheet = class {
      replaceSync(css) {
        this.css = css;
      }
    };
    const another = new CSSStyleSheet();
    Object.defineProperty(page, 'defaultView', { value: { CSSStyleSheet } });
    page.adoptedStyleSheets = [another];
    injectSettingsStyles(page);
    injectSettingsStyles(page);
    expect(page.adoptedStyleSheets).toHaveLength(2);
    expect(page.adoptedStyleSheets[0]).toBe(another);
    expect(page.adoptedStyleSheets[1].css).toBe(document.getElementById(STYLE_ID).textContent);
    expect(page.querySelector('style')).toBeNull();
    // The mark that another copy of this code finds too.
    expect(page[Symbol.for(STYLE_ID)]).toBe(true);
  });
});

describe('the copy of sim.data', () => {
  const record = json('vendor/sim.data/SOURCE.json');

  it('is every file of its record and no other, by checksum', () => {
    expect(record.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(record.tree).toMatch(/^[0-9a-f]{40}$/);
    for (const { file: name, sha256, bytes } of record.files) {
      const held = readFileSync(path.join(root, 'vendor/sim.data', name));
      expect(held.length, name).toBe(bytes);
      expect(createHash('sha256').update(held).digest('hex'), name).toBe(sha256);
    }
    const names = ['SOURCE.json', ...record.files.map((one) => one.file)];
    expect(readdirSync(path.join(root, 'vendor/sim.data')).sort()).toEqual(names.sort());
  });

  it('reads the same from the part the bundle takes as from the whole', () => {
    const cut = engineCut(engine);
    expect(JSON.stringify(cut).length).toBeLessThan(JSON.stringify(engine).length / 4);
    const pilotRead = { ...example('cdisc-pilot'), protocol: { file: pilot } };
    for (const study of [file(), pilotRead, example('no-protocol')]) {
      expect(settingsOf(study, cut)).toEqual(settingsOf(study, engine));
    }
    // A table that no study may replace is refused in the same words.
    const said = (given) => {
      try {
        settingsOf(conduct({ lab_catalog: [], visits: [] }), given);
      } catch (error) {
        return error.message;
      }
      return '';
    };
    expect(said(cut)).toBe(said(engine));
    expect(said(cut)).not.toBe('');
  });
});

describe('how the panel’s code is kept', () => {
  const folder = path.join(root, 'src/settings');
  const sources = readdirSync(folder).map((name) => [
    name,
    readFileSync(path.join(folder, name), 'utf8')
  ]);

  it('starts no R, fetches nothing, keeps nothing and makes no markup from text', () => {
    for (const [name, text] of sources) {
      expect(text, name).not.toMatch(/engine\/(build|r)\.js/);
      expect(text, name).not.toMatch(
        /innerHTML|outerHTML|insertAdjacent|document\.write|\bfetch\(|localStorage|sessionStorage|\.style\b/
      );
    }
  });

  it('is read by nothing else, study.builder’s own entry included', () => {
    const src = path.join(root, 'src');
    for (const name of readdirSync(src, { recursive: true })) {
      if (!name.endsWith('.js') || name.startsWith(`settings${path.sep}`)) continue;
      expect(readFileSync(path.join(src, name), 'utf8'), name).not.toContain('/settings/');
    }
  });
});

describe('the settings page', () => {
  const html = read('site/settings.html');
  const page = new DOMParser().parseFromString(html, 'text/html');
  const options = [...page.querySelectorAll('#which option')].map((one) => one.value);

  it('has an example file for each choice, and sim.data reads each', () => {
    expect(options).toEqual(['cdisc-pilot', 'cdisc-pilot-plain', 'no-protocol']);
    expect(readdirSync(path.join(root, 'site/settings')).sort()).toEqual(
      options.map((name) => `${name}.json`).sort()
    );
    for (const name of options) {
      const study = example(name);
      const asked = study.protocol?.file;
      if (asked) expect(existsSync(path.join(root, 'protocols', asked))).toBe(true);
      const read_ = asked
        ? { ...study, protocol: { ...study.protocol, file: json(`protocols/${asked}`) } }
        : study;
      expect(settingsOf(read_, engine).length).toBeGreaterThan(40);
    }
  });

  it('says what Simulate does and when it fetches, and tells nothing of what is planted', () => {
    const said = page.querySelector('main').textContent.replace(/\s+/g, ' ');
    expect(said).toContain('Press Simulate to make the study’s tables, here in your browser.');
    expect(said).toContain('Nothing is fetched for it before you press it');
    expect(said).toContain('anything set on purpose');
    expect(said).toContain('a saved study.yaml holds the planted problems in plain text');
    expect(html).not.toMatch(/outlier|liver|site 3|site 7/i);
  });

  it('has no script or handler of its own in the page', () => {
    for (const script of page.querySelectorAll('script')) {
      expect(script.getAttribute('src')).toMatch(/^\.\//);
      expect(script.textContent).toBe('');
    }
    for (const node of page.querySelectorAll('*')) {
      for (const { name } of node.attributes) expect(name).not.toMatch(/^on|^style$/);
    }
  });

  it('is in the menu of every page', () => {
    for (const name of readdirSync(path.join(root, 'site')).filter((one) =>
      one.endsWith('.html')
    )) {
      const text = read(`site/${name}`);
      if (text.includes('site-head')) expect(text, name).toContain('href="./settings.html"');
    }
  });
});
