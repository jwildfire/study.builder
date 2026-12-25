// @vitest-environment jsdom
// The settings panel with `edit`: changing a study, undoing it and saving it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { mountSettings } from '../src/settings/index.js';
import {
  backTo,
  cellSet,
  choicesOf,
  completed,
  fits,
  problemsOf,
  rowAdded,
  rowTaken,
  siteSet,
  stopsOf
} from '../src/settings/change.js';
import { shownIn, steppedFrom, typedIn } from '../src/settings/controls.js';
import { fileText } from '../src/settings/file.js';
import { columnsOf, readStudy, viewOf } from '../src/settings/reading.js';
import { ECG_MEASURES, FORMS, TERMS, settingsIn } from '../src/settings/simdata.js';
import { stepsOf } from '../src/settings/steps.js';
import { settingsOf } from '../vendor/sim.data/sim.data-engine.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(path.join(root, file), 'utf8');
const json = (file) => JSON.parse(read(file));
const example = (name) => json(`site/settings/${name}.json`);
const pilot = json('protocols/cdisc-pilot.protocol.json');
const engine = json('vendor/sim.data/engine.json');
const HIGH = 'Xanomeline High Dose';

const file = (parts = {}) => ({
  format: 'study.portfolio/study/1',
  id: 'made-up',
  origin: 'simulated',
  seed: 1,
  ...parts
});
const conduct = (settings) => file({ conduct: settings });
/** Whether sim.data itself, with all of its engine, takes a file. */
const taken = (document, protocol) => {
  const own = document.protocol?.file;
  const whole = own
    ? { ...document, protocol: { ...document.protocol, file: protocol } }
    : document;
  return settingsOf(whole, engine).length > 0;
};

let box;
beforeEach(() => {
  box = document.createElement('div');
  document.body.append(box);
});
afterEach(() => {
  for (const handle of mounted.splice(0)) handle.destroy();
  box.remove();
  delete window.hurt;
  vi.restoreAllMocks();
});
const mounted = [];
const mount = (options) => {
  const handle = mountSettings(box, { edit: true, ...options });
  mounted.push(handle);
  return handle;
};
const all = (name, value) =>
  [...box.querySelectorAll(`[data-${name}]`)].filter((one) => one.dataset[name] === value);
const control = (action) => all('action', action)[0];
const click = (node) => node.dispatchEvent(new MouseEvent('click', { bubbles: true }));
const press = (name, value) => click(all(name, value)[0]);
const key = (node, name, more) =>
  node.dispatchEvent(
    new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...more })
  );
/** Type into a field and press Enter. */
const type = (name, text) => {
  const input = control(`set:${name}`);
  input.focus();
  input.value = text;
  key(input, 'Enter');
};
const pick = (name, words) => {
  const select = control(`set:${name}`);
  const at = [...select.options].findIndex((one) => one.textContent === words);
  expect(at, `${words} in ${name}`).toBeGreaterThan(-1);
  select.selectedIndex = at;
  select.dispatchEvent(new Event('change', { bubbles: true }));
};
const refusal = () => [...box.querySelectorAll('.st-refused')].map((one) => one.textContent);
const status = () => box.querySelector('.st > [role=status]').textContent;
const saved = () => box.querySelector('.st-saved')?.textContent;
/** The panel on a study, with the last file it gave. */
function on(document, options) {
  const files = [];
  const handle = mount({ document, onChange: (next) => files.push(next), ...options });
  return { handle, files, last: () => files.at(-1) };
}
const onPilot = (options) => on(example('cdisc-pilot'), { protocol: pilot, ...options });
/** The next turn, when a field that was left is drawn. */
const settled = () => new Promise((done) => setTimeout(done, 5));
const onPhone = () => vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(360);

describe('one setting', () => {
  it('is changed by typing, a step, a choice, a date and a switch, by its type', () => {
    const { last } = on(file());
    press('place', 'leave');
    type('dropout_rate', '22.5');
    expect(last().conduct).toEqual({ dropout_rate: 0.225 });
    expect(status()).toBe('Share who leave early: 22.5%.');
    press('action', 'more:dropout_rate');
    expect(last().conduct).toEqual({ dropout_rate: 0.235 });
    press('place', 'calendar');
    pick('study_end', 'after the last visit');
    expect(last().conduct.study_end).toBe('last_visit');
    const date = control('set:start_dt');
    expect(date.type).toBe('date');
    date.value = '2025-03-04';
    date.dispatchEvent(new Event('change'));
    expect(last().conduct.start_dt).toBe('2025-03-04');
    press('place', 'visits');
    press('action', 'open:visit_plan:6');
    const ends = control('set:visit_plan:6:ends_treatment');
    expect(ends.getAttribute('role')).toBe('switch');
    ends.checked = !ends.checked;
    ends.dispatchEvent(new Event('change'));
    expect(last().protocol.visit_plan[6].ends_treatment).toBe(ends.checked);
    expect(taken(last())).toBe(true);
  });

  it('is found in every place, whatever it is, and each can be changed', () => {
    const settings = settingsIn(file()).filter((row) => row.kind === 'setting');
    const { last } = on(file(), { shown: true });
    for (const row of settings.filter(({ name }) => name !== 'study_id')) {
      press('tab', 'list');
      press('action', 'filter-all');
      const line = [...box.querySelectorAll('.st-sheet [data-place]')].find((one) =>
        one.textContent.startsWith(row.label)
      );
      expect(line, row.name).toBeTruthy();
      click(line);
      const field = control(`set:${row.name}`);
      expect(field, row.name).toBeTruthy();
      // This one and the length say the same thing twice.
      if (row.name === 'study_end') press('action', 'back:months:');
      if (row.choices) {
        const other = [...field.options].findIndex((one) => !one.selected);
        field.selectedIndex = other;
        field.dispatchEvent(new Event('change'));
      } else if (row.type === 'date') {
        field.value = '2026-02-01';
        field.dispatchEvent(new Event('change'));
      } else if (/integer|number/.test(row.type)) press('action', `more:${row.name}`);
      else type(row.name, 'Another');
      expect(refusal(), row.name).toEqual([]);
      expect(last()[row.group]?.[row.name], row.name).toBeDefined();
      expect(taken(last())).toBe(true);
    }
  }, 60_000);

  it('is shown at once on the drawing, in the counts, the list and the file', () => {
    onPilot({ shown: true });
    expect(all('place', 'screened')[0].textContent).toContain('400');
    press('place', 'screened');
    type('n_participants', '300');
    expect(all('place', 'screened')[0].textContent).toContain('300');
    expect(box.querySelector('.st-picture').textContent).toContain('75 short');
    expect(box.querySelector('.st-sheet').textContent).toContain('75 short of the 300 planned');
    expect(control('back:n_participants:').textContent).toBe('Go back to 400 participants');
    press('tab', 'list');
    expect(box.querySelector('.st-sheet').textContent).toContain('300 participants');
    expect(box.querySelector('.st-sheet').textContent).toContain('5 planned deviations');
    press('tab', 'file');
    expect(box.querySelector('.st-sheet').textContent).toContain('n_participants: 300');
  });

  it('keeps a value that sim.data refuses in its field with sim.data’s sentence, and the file as it was', () => {
    const { files } = onPilot();
    press('place', 'leave');
    type('dropout_rate', '120');
    expect(refusal()).toEqual(['“Share who leave early” must be from 0% to 100%. Still 25%.']);
    const field = control('set:dropout_rate');
    expect(field.value).toBe('120');
    expect(field.getAttribute('aria-invalid')).toBe('true');
    const said = field.getAttribute('aria-describedby').split(' ')[0];
    expect(document.getElementById(said).textContent).toBe(refusal()[0]);
    expect(status()).toBe(`Not used. ${refusal()[0]}`);
    expect(document.activeElement).toBe(field);
    for (const text of ['many', '', '1e999', 'NaN', '٣', '0x']) {
      type('dropout_rate', text);
      expect(refusal(), text).toHaveLength(1);
      expect(control('set:dropout_rate').value).toBe(text);
    }
    expect(files).toEqual([]);
    type('dropout_rate', '30');
    expect(refusal()).toEqual([]);
    expect(files).toHaveLength(1);
    press('place', 'sites');
    type('n_sites', '2.5');
    expect(refusal()[0]).toMatch(/Number of sites/);
  });

  it('steps no further than sim.data’s limit, and by less where 1 is much', () => {
    const { params } = engine;
    const rate = { ...params.dropout_rate, unit: 'share' };
    expect(steppedFrom(rate, 0.995, 1)).toBe(1);
    expect(steppedFrom(rate, 0.005, 1)).toBe(0.006);
    expect(steppedFrom(rate, 0.01, -1)).toBe(0.009);
    expect(steppedFrom({ type: 'integer', min: 1, max: 20 }, 1, -1)).toBe(0);
    expect(steppedFrom({ type: 'integer' }, 400, -1)).toBe(390);
    expect(steppedFrom({ type: 'integer' }, 100, -1)).toBe(99);
    expect(steppedFrom({ type: 'DOUBLE' }, 0.3, -1)).toBe(0.2);
    // What is typed is what is shown, to the last digit.
    for (let at = 0; at <= 1000; at += 1) {
      const text = String(at / 10);
      expect(shownIn(rate, typedIn(rate, text))).toBe(text);
    }
  });

  it('goes back to the protocol or the simulator, and leaves no line in the file', () => {
    const { last } = onPilot();
    press('place', 'leave');
    expect(control('back:dropout_rate:').textContent).toBe('Go back to 15%');
    press('action', 'back:dropout_rate:');
    expect(last().conduct).not.toHaveProperty('dropout_rate');
    expect(control('back:dropout_rate:')).toBeUndefined();
    // Set again to what it is without a line: there is still none.
    type('dropout_rate', '16');
    expect(last().conduct.dropout_rate).toBe(0.16);
    type('dropout_rate', '15');
    expect(last().conduct).not.toHaveProperty('dropout_rate');
    press('tab', 'list');
    press('action', 'show');
    press('action', 'back:n_sites:');
    expect(last().conduct).not.toHaveProperty('n_sites');
    // One choice in two settings goes back together.
    press('place', 'calendar');
    pick('study_end', 'after a set length');
    type('months', '18');
    expect(last().conduct).toMatchObject({ study_end: 'months', months: 18 });
    press('tab', 'list');
    press('action', 'back:months:,study_end:');
    expect(last().conduct).not.toHaveProperty('months');
    expect(last().conduct).not.toHaveProperty('study_end', 'months');
  });
});

describe('the protocol', () => {
  it('is locked: its places say so and have no control', () => {
    const { files } = onPilot({ shown: true });
    const places = ['record', 'size', 'arms', 'visits', 'done', 'amendments', 'criteria'];
    const there = places.filter((place) => all('place', place).length);
    expect(there.length).toBeGreaterThan(4);
    for (const place of there) {
      press('place', place);
      const sheet = box.querySelector('.st-sheet');
      expect(sheet.textContent, place).toMatch(/protocol is locked/i);
      expect(sheet.querySelectorAll('input, select, [data-action^="back:"]')).toHaveLength(0);
      expect(sheet.querySelectorAll('[data-action^="add:"]')).toHaveLength(0);
    }
    expect(files).toEqual([]);
  });

  it('is there to change in a study without one', () => {
    const { last } = on(example('no-protocol'));
    press('place', 'arms');
    press('action', 'add:arms');
    type('new:arms:arm_name', 'Arm C');
    type('new:arms:arm_weight', '2');
    press('action', 'put:arms');
    expect(last().protocol.arms.at(-1)).toEqual({ arm_name: 'Arm C', arm_weight: 2 });
    expect(box.querySelector('.st-picture').textContent).toContain('Arm C');
  });

  it('that a file departs from already can be gone back to', () => {
    const given = file({ protocol: { file: 'p.json', n_planned: 120 } });
    const { last } = on(given, { protocol: pilot });
    press('tab', 'list');
    const sheet = box.querySelector('.st-sheet').textContent;
    expect(sheet).toContain('Was 300 participants, as the protocol says');
    press('action', 'back:n_planned:');
    expect(last().protocol).toEqual({ file: 'p.json' });
  });
});

describe('a table', () => {
  it('has rows to change, to add and to take out, with the study’s own arms and measures to choose from', () => {
    const { last } = onPilot();
    press('tab', 'list');
    press('action', 'filter-all');
    const line = [...box.querySelectorAll('.st-sheet [data-place=effects]')].at(-1);
    expect(line.textContent).toContain('Effects of each arm');
    click(line);
    press('action', 'add:arm_effects');
    const words = (name) => [...control(`set:${name}`).options].map((one) => one.textContent);
    expect(words('new:arm_effects:effect_arm')).toEqual(['Placebo', 'Xanomeline Low Dose', HIGH]);
    expect(words('new:arm_effects:effect_on')).toContain('adverse events');
    // What is planted is not even offered while it is covered.
    expect(words('new:arm_effects:effect_on').join()).not.toMatch(/liver/);
    pick('new:arm_effects:effect_arm', HIGH);
    pick('new:arm_effects:effect_on', 'adverse events');
    expect(control('set:new:arm_effects:effect_add')).toBeUndefined();
    type('new:arm_effects:effect_times', '1.5');
    press('action', 'put:arm_effects');
    const added = { effect_arm: HIGH, effect_on: 'ae', effect_times: 1.5 };
    expect(last().conduct.arm_effects.at(-1)).toEqual(added);
    type('arm_effects:1:effect_times', '2');
    expect(last().conduct.arm_effects.at(-1).effect_times).toBe(2);
    // Another kind of effect has other amounts.
    pick('arm_effects:1:effect_on', 'an ECG measure');
    expect(last().conduct.arm_effects.at(-1)).toEqual({
      effect_arm: HIGH,
      effect_on: 'ecg',
      effect_of: ECG_MEASURES[0],
      effect_add: 0
    });
    press('action', 'take:arm_effects:1');
    expect(last().conduct.arm_effects).toHaveLength(1);
    expect(taken(last(), pilot)).toBe(true);
  });

  it('refuses a second row for the same thing, and a row without what it needs', () => {
    const { files } = on(example('no-protocol'));
    press('place', 'arms');
    press('action', 'add:arms');
    press('action', 'put:arms');
    // Both at once, at the first of them.
    expect(refusal()).toEqual(['“Arm name” and “Randomization weight” are needed.']);
    expect(document.activeElement).toBe(control('set:new:arms:arm_name'));
    expect(document.activeElement.getAttribute('aria-invalid')).toBe('true');
    type('new:arms:arm_name', 'Arm A');
    expect(refusal()).toEqual([]);
    type('new:arms:arm_weight', '1');
    press('action', 'put:arms');
    expect(refusal()).toEqual(['There is a row for this already: Arm A.']);
    press('action', 'drop:arms');
    expect(refusal()).toEqual([]);
    expect(files).toEqual([]);
  });

  it('says in a sentence what another setting still needs, and takes nothing out by itself', () => {
    const { files, last } = onPilot({ shown: true });
    press('place', 'sites');
    type('n_sites', '4');
    expect(refusal()).toEqual([
      'Site 7 has a planted problem, and there would be 4 sites. Open Site 7 in Findings and press “Go back” there first. Still 12 sites.'
    ]);
    press('place', 'score');
    press('action', 'take:scores:0');
    expect(refusal()[0]).toMatch(/^“ADAS-Cog” is still named in “Effects of each arm”/);
    expect(files).toEqual([]);
    press('action', 'take:arm_effects:0');
    press('action', 'take:scores:0');
    expect(refusal()).toEqual([]);
    expect(last().conduct).not.toHaveProperty('scores');
    expect(last().conduct).not.toHaveProperty('arm_effects');
  });

  it('that is long is folded, and shows a part of its rows', () => {
    on(conduct({ n_sites: 5 }));
    press('place', 'done');
    expect(box.querySelectorAll('.st-sheet input').length).toBeLessThan(12);
    expect(box.querySelectorAll('.st-sheet .st-row').length).toBeLessThan(400);
    press('action', 'open:lab_tests:1');
    expect(control('open:lab_tests:1').getAttribute('aria-expanded')).toBe('true');
    expect(control('set:lab_tests:1:lab_name')).toBeTruthy();
  });

  it('keeps the numbers of lab tests, that point at one another, when one is taken out', () => {
    const start = readStudy(file());
    const rows = rowTaken(start, 'lab_tests', 0).lab_tests;
    const own = start.settings.find((row) => row.name === 'lab_tests');
    const number = own.columns.find((column) => column.number_rows).name;
    expect(rows.map((row) => row[number])).toEqual(own.rows.slice(1).map((row) => row[number]));
  });
});

describe('a lab test that goes back', () => {
  const lab = (study) => study.settings.find((row) => row.name === 'lab_tests');
  const start = lab(readStudy(file())).rows;
  const nameOf = (rows, number) => rows.find((row) => row.lb_test_n === number)?.lab_name;
  /** The tests with numbers of their own, each worked out from the same test as before. */
  const numbered = (rows, numberFor) => {
    const numbers = new Map(rows.map((row, at) => [row.lb_test_n, numberFor(at)]));
    return rows.map(({ lb_test_n, lb_from, ...row }) => ({
      ...Object.fromEntries(Object.entries(row).filter(([, value]) => value !== null)),
      lb_test_n: numbers.get(lb_test_n),
      ...(lb_from && { lb_from: numbers.get(lb_from) })
    }));
  };
  const from = start.filter((row) => row.lb_from);

  it('is worked out from the test of that name, whatever its number is in the file', () => {
    expect(from.length).toBeGreaterThan(3);
    for (const [rows, numberFor] of [
      [start.slice(3), (at) => at + 1],
      [start, (at) => (at + 1) * 2]
    ]) {
      const lab_tests = numbered(rows, numberFor);
      for (const { lab_name, lb_from, lb_dec } of from) {
        const steps = stepsOf(file({ protocol: { lab_tests } }), null);
        const at = lab_tests.findIndex((row) => row.lab_name === lab_name);
        steps.change((now) => cellSet(now, 'lab_tests', at, 'lb_dec', lb_dec + 1), true);
        const one = steps.study.deviations.find((found) => found.title === lab_name);
        steps.change((now) => backTo(now, one), true);
        expect(lab(steps.study).rows[at].lb_from).toBe(
          lab_tests.find((row) => row.lab_name === nameOf(start, lb_from)).lb_test_n
        );
        expect(stopsOf(steps.study, true)).toEqual([]);
        expect(steps.isOpened).toBe(true);
        expect(steps.study.deviations.map(({ title }) => title)).not.toContain(lab_name);
      }
    }
  });

  it('has a number that no other has, and waits for the test it is worked out from', () => {
    const [{ lab_name, lb_from }] = from;
    const source = nameOf(start, lb_from);
    const without = start.filter((row) => ![lab_name, source].includes(row.lab_name));
    // Others may be worked out from the same one.
    const free = without.filter((row) => row.lb_from !== lb_from);
    const steps = stepsOf(file({ protocol: { lab_tests: numbered(free, (at) => at + 1) } }), null);
    const goBack = (name) => (now) =>
      backTo(
        now,
        now.deviations.find((one) => one.title === name)
      );
    expect(() => steps.change(goBack(lab_name), true)).toThrow(
      `“${lab_name}” is worked out from “${source}”, which this study does not have. Put that back first.`
    );
    steps.change(goBack(source), true);
    steps.change(goBack(lab_name), true);
    const { rows } = lab(steps.study);
    expect(new Set(rows.map((row) => row.lb_test_n)).size).toBe(rows.length);
    expect(nameOf(rows, rows.find((row) => row.lab_name === lab_name).lb_from)).toBe(source);
    expect(stopsOf(steps.study, true)).toEqual([]);
  });
});

describe('a file that writes every table out', () => {
  // As sim.data's own ds_write_config does, so that a later version gives the same study.
  const writtenOut = (more = {}) => {
    const document_ = file();
    for (const { kind, name, group, rows } of settingsIn(document_)) {
      if (kind !== 'table') continue;
      const lines = rows.map((row) =>
        Object.fromEntries(Object.entries(row).filter(([, value]) => value !== null))
      );
      document_[group] = { ...document_[group], [name]: lines };
    }
    return { ...document_, ...more };
  };

  it('has its lines again when a table goes back, whole or row by row', () => {
    const document_ = writtenOut();
    const tables = settingsIn(document_).filter((row) => row.kind === 'table');
    expect(readStudy(document_).deviations).toEqual([]);
    for (const table of tables.filter((row) => row.rows.length)) {
      const { name } = table;
      const steps = stepsOf(document_, null);
      const last = table.rows.length - 1;
      // Other tables name the visits.
      const step = (now) =>
        name === 'visit_plan'
          ? cellSet(now, name, last, 'visit_after', 99)
          : rowTaken(now, name, last);
      steps.change(step, true);
      expect(steps.isOpened, name).toBe(false);
      steps.change((now) => backTo(now, { backs: [{ name }] }), true);
      expect(steps.study.document, name).toEqual(document_);
      expect(steps.isOpened && steps.isSaved && !steps.needsId, name).toBe(true);
    }
    // An empty one, and one alone in its section.
    for (const given of [document_, conduct({ site_traits: [] })]) {
      const steps = stepsOf(given, null);
      steps.change((now, opened) => siteSet(now, 3, { size: 2 }, opened), true);
      steps.change((now) => backTo(now, { backs: [{ name: 'site_traits' }] }), true);
      expect(steps.study.document).toEqual(given);
    }
  });

  it('says so on the panel', () => {
    const { last } = on(writtenOut(), { shown: true });
    press('place', 'arms');
    type('arms:0:arm_weight', '2');
    expect(last().protocol.arms[0].arm_weight).toBe(2);
    expect(saved()).toBe('Not saved yet');
    press('action', 'back:arms:');
    expect(last()).toEqual(writtenOut());
    expect(saved()).toBe('As opened');
  });
});

describe('the limits and choices of a table’s columns', () => {
  it('are sim.data’s, read out of its checks', () => {
    const column = (table, name) =>
      settingsIn(file())
        .find((row) => row.name === table)
        .columns.find((one) => one.name === name);
    expect(column('arm_effects', 'effect_on').choices).toEqual([
      'ae',
      'dropout',
      'liver',
      'score',
      'lab',
      'ecg'
    ]);
    const found = {};
    for (const table of settingsIn(file()).filter((row) => row.kind === 'table')) {
      for (const one of table.columns) {
        const { min, max, maxOn, choices } = one;
        if (min !== undefined || choices) {
          found[`${table.name}.${one.name}`] = choices ?? [
            min,
            max,
            ...(maxOn ? [Object.fromEntries(maxOn)] : [])
          ];
        }
      }
    }
    expect(found).toMatchSnapshot();
    expect(TERMS.length).toBeGreaterThan(5);
    expect(ECG_MEASURES).toHaveLength(2);
    expect(FORMS).toContain('LB');
  });
});

describe('a problem at one site', () => {
  it('is planted by one press, by an exact amount, and taken back', () => {
    const { last } = onPilot({ shown: true });
    press('place', 'site:5');
    press('action', 'problem:lag_factor');
    expect(last().findings.site_traits ?? last().conduct.site_traits).toContainEqual({
      trait_site: 5,
      lag_factor: 5
    });
    expect(control('problem:lag_factor').getAttribute('aria-pressed')).toBe('true');
    expect(box.querySelector('.st-picture').textContent).toContain('late data');
    type('site_traits:5:ae_factor', '0.5');
    expect(status()).toBe('Site 5 records too few adverse events: ×0.5, and enters data late: ×5.');
    press('action', 'problem:lag_factor');
    press('action', 'back:site_traits:5:planted');
    expect(JSON.stringify(last())).not.toContain('"trait_site":5');
    expect(status()).toMatch(/gone back/i);
  });

  it('leaves a site that is kept from the simulator’s pick kept, once it is taken back', () => {
    const opened = conduct({ outliers: 'few', site_traits: [{ trait_site: 3, pd_factor: 1 }] });
    const { last } = on(opened, { shown: true });
    press('place', 'site:3');
    press('action', 'problem:pd_factor');
    expect(last().conduct.site_traits).toEqual([{ trait_site: 3, pd_factor: 3 }]);
    press('action', 'problem:pd_factor');
    expect(status()).toBe('Site 3 is like the others.');
    expect(last()).toEqual(opened);
    expect(saved()).toBe('As opened');
    type('site_traits:3:size', '2');
    type('site_traits:3:size', '1');
    expect(last()).toEqual(opened);
    // Its row goes by its own way back, and that is said.
    press('action', 'back:site_traits:3:planted');
    expect(last().conduct.site_traits).toBeUndefined();
    expect(box.querySelector('.st-sheet').textContent).toContain('the simulator may pick it');
    press('place', 'site:4');
    press('action', 'problem:size');
    press('action', 'problem:size');
    expect(status()).toBe('Site 4 is not set to differ; the simulator may pick it.');
    // The pick and who is kept from it go back as the one choice they are.
    press('action', 'restore');
    press('tab', 'list');
    press('action', 'back:outliers:,site_traits::planted');
    expect(status()).toBe(
      'Unusual sites picked at random: few, 1 site in 10, rounded up: gone back.'
    );
    expect(last().conduct).toBeUndefined();
  });

  it('is reached by its number, where the drawing has no room for all', () => {
    on(conduct({ n_sites: 400 }), { shown: true });
    press('place', 'sites');
    const input = control('set:which-site');
    input.value = '401';
    press('action', 'go-site');
    expect(refusal()).toEqual([
      'There is no site 401. This study has 400 sites: type a number from 1.'
    ]);
    const again = control('set:which-site');
    again.value = '333';
    key(again, 'Enter');
    expect(box.querySelector('.st-place-title').textContent).toContain('333');
  });
});

describe('the steps', () => {
  it('are undone and done again by button and by keyboard, and all at once', () => {
    const given = example('cdisc-pilot');
    const { last } = on(given, { protocol: pilot });
    // It has its room from the start, so that nothing moves with the first change.
    expect(control('undo').getAttribute('aria-disabled')).toBe('true');
    expect(saved()).toBe('As opened');
    press('place', 'leave');
    type('dropout_rate', '30');
    type('dropout_rate', '40');
    expect(saved()).toBe('Not saved yet');
    key(control('set:dropout_rate'), 'z', { metaKey: true });
    expect(last().conduct.dropout_rate).toBe(0.3);
    expect(status()).toBe('Undone.');
    press('action', 'undo');
    expect(last()).toEqual(given);
    expect(control('undo').getAttribute('aria-disabled')).toBe('true');
    press('action', 'undo');
    expect(status()).toBe('There is nothing to undo.');
    key(control('set:dropout_rate'), 'Z', { ctrlKey: true, shiftKey: true });
    expect(last().conduct.dropout_rate).toBe(0.3);
    key(control('set:dropout_rate'), 'y', { ctrlKey: true });
    expect(last().conduct.dropout_rate).toBe(0.4);
    press('action', 'restore');
    expect(last()).toEqual(given);
    expect(saved()).toBe('As opened');
    press('action', 'undo');
    expect(last().conduct.dropout_rate).toBe(0.4);
  });

  it('leave the browser its own undo of a text that is being typed', () => {
    onPilot();
    press('place', 'leave');
    type('dropout_rate', '30');
    const field = control('set:dropout_rate');
    field.value = '3';
    const event = new KeyboardEvent('keydown', {
      key: 'z',
      metaKey: true,
      bubbles: true,
      cancelable: true
    });
    field.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(control('set:dropout_rate').value).toBe('3');
  });

  it('never touch the file that was given, nor let a page touch the panel’s', () => {
    const given = example('cdisc-pilot');
    const before = JSON.stringify(given);
    const { last } = on(given, { protocol: pilot });
    press('place', 'leave');
    type('dropout_rate', '30');
    last().conduct.dropout_rate = 7;
    given.conduct.n_sites = 1;
    type('death_rate', '6');
    expect(last().conduct).toMatchObject({ dropout_rate: 0.3, n_sites: 12, death_rate: 0.06 });
    given.conduct.n_sites = 12;
    expect(JSON.stringify(given)).toBe(before);
  });

  it('bring back what the panel does not know as it was', () => {
    const given = {
      ...file(),
      study: { acronym: 'A', more: [1, { a: null }] },
      conduct: { n_sites: 5 },
      build: { formats: ['x'] },
      source: { from: 'there' }
    };
    const { last } = on(given);
    press('place', 'leave');
    type('dropout_rate', '30');
    const { conduct: settings, ...rest } = last();
    const { conduct: before, ...others } = given;
    expect(rest).toEqual(others);
    expect(settings).toEqual({ ...before, dropout_rate: 0.3 });
    expect(Object.keys(last())).toEqual(Object.keys(given));
  });
});

describe('a thousand random series of changes', () => {
  // The same series in every run.
  function dice(seed) {
    let state = seed;
    const next = () => {
      state = (state * 1103515245 + 12345) % 2147483648;
      return state / 2147483648;
    };
    const below = (count) => Math.floor(next() * count);
    return { next, below, of: (list) => list[below(list.length)] };
  }

  const WORDS = ['Another', '<b>x</b>', ' ', '', 'Ærø: "x" #1', "'", 'null', '1', '- a'];
  function valueFor(roll, about) {
    const { type: kind, min, max, choices } = about;
    if (choices && roll.next() < 0.9) return roll.of(choices);
    if (/^(integer|number|double)$/i.test(kind)) {
      const [low, high] = [min ?? 0, max ?? 50];
      const value = low + roll.next() * (Math.min(high, 500) - low) * 1.05;
      if (roll.next() < 0.05) return roll.of([-1, 1e9, 'x', null, NaN]);
      return /^integer$/i.test(kind) ? Math.round(value) : Number(value.toFixed(3));
    }
    if (/^date$/i.test(kind)) return roll.of(['2024-01-01', '2025-02-28', '2025-02-30', 'soon']);
    if (/^boolean$/i.test(kind)) return roll.next() < 0.5;
    return roll.of(WORDS);
  }

  /** What to set, as the panel would ask for it. */
  function anything(roll, study) {
    const named = Object.fromEntries(study.settings.map((row) => [row.name, row]));
    const open = study.settings.filter((row) => !(study.protocol && row.group === 'protocol'));
    const chance = roll.next();
    if (chance < 0.15 && study.deviations.length) {
      const one = roll.of(study.deviations);
      return (now) => backTo(now, one);
    }
    if (chance < 0.25) {
      const site = 1 + roll.below(named.n_sites.value + 1);
      const name = roll.of(['size', 'ae_factor', 'pd_factor', 'lag_factor', 'lab_factor']);
      const value = roll.of([1, 0.3, 2, 5]);
      return (now, opened) => siteSet(now, site, { [name]: value }, opened);
    }
    const row = roll.of(open);
    if (row.kind === 'setting') {
      const value = roll.next() < 0.2 ? undefined : valueFor(roll, row);
      return () => ({ [row.name]: row.name === 'study_id' ? 'another' : value });
    }
    const at = roll.below(row.rows.length + 1);
    if (row.rows[at] && chance > 0.75) return (now) => rowTaken(now, row.name, at);
    const cellOf = (column, of) =>
      valueFor(roll, { ...column, choices: choicesOf(named, row, column, of) });
    if (row.rows[at] && chance > 0.5) {
      const column = roll.of(columnsOf(row));
      const value = cellOf(column, row.rows[at]);
      return (now) => cellSet(now, row.name, at, column.name, value);
    }
    let made = {};
    for (const column of columnsOf(row)) {
      if (column.optional && roll.next() < 0.5) continue;
      if (row.name === 'arm_effects' && !fits(made, column)) continue;
      made[column.name] = cellOf(column, made);
    }
    if (row.name === 'arm_effects') made = completed(named, made);
    return (now) => rowAdded(now, row.name, made);
  }

  const given = [
    [example('cdisc-pilot'), pilot],
    [example('no-protocol'), null],
    [example('cdisc-pilot-plain'), pilot],
    [
      conduct({
        dropout_rate: 0.15,
        liver_rate: 0.02,
        site_traits: [{ trait_site: 2, size: 2 }],
        arm_effects: [{ effect_arm: 'Arm A', effect_on: 'liver', effect_times: 2 }]
      }),
      null
    ],
    // Lines that change nothing by themselves, and planted effects around another.
    [
      file({
        protocol: { arms: ['Arm A', 'Arm B'].map((arm_name) => ({ arm_name, arm_weight: 1 })) },
        conduct: {
          liver_rate: 0.02,
          outliers: 'few',
          site_traits: [{ trait_site: 3, pd_factor: 1 }, { trait_site: 5 }],
          arm_effects: [
            { effect_arm: 'Arm B', effect_on: 'liver', effect_times: 2 },
            { effect_arm: 'Arm A', effect_on: 'dropout', effect_times: 2 },
            { effect_arm: 'Arm A', effect_on: 'liver', effect_times: 3 }
          ]
        }
      }),
      null
    ]
  ];

  it('each gives a file sim.data takes, goes back to the start byte for byte, and is the same covered and shown', () => {
    const told = { made: 0, refused: 0, inTheWay: 0 };
    const texts = given.map(([document, protocol]) => fileText(readStudy(document, protocol)));
    for (let series = 0; series < 1000; series += 1) {
      const roll = dice(series + 1);
      const [document_, protocol] = given[series % given.length];
      const text = texts[series % given.length];
      const covered = stepsOf(document_, protocol);
      const shown = stepsOf(document_, protocol);
      const both = (step, words) => {
        const before = JSON.stringify(covered.study.document);
        let refused = null;
        try {
          step(covered, false);
        } catch (error) {
          refused = error;
          expect(JSON.stringify(covered.study.document)).toBe(before);
          expect(error.message, words).toMatch(/^[^]*\.$/);
          expect(error.message, words).not.toMatch(/undefined|\[object|is not a function/);
        }
        if (refused?.planted) {
          told.inTheWay += 1;
          return;
        }
        try {
          step(shown, true);
          expect(refused).toBeNull();
          told.made += 1;
        } catch (error) {
          expect(error.message).toBe(refused?.message);
          told.refused += 1;
        }
        const now = covered.study.document;
        expect(now).toEqual(shown.study.document);
        if (JSON.stringify(now) !== before) {
          expect(taken(now, protocol)).toBe(true);
          expect(parse(fileText(covered.study))).toEqual(JSON.parse(JSON.stringify(now)));
          expect([...problemsOf(covered.study.settings).values()]).toEqual([]);
        }
      };
      for (let step = 0; step < 4; step += 1) {
        const chance = roll.next();
        if (chance < 0.15 && covered.canUndo) both((one, isShown) => one.undo(isShown), 'undo');
        else if (chance < 0.25 && covered.canRedo)
          both((one, isShown) => one.redo(isShown), 'redo');
        else {
          const make = anything(roll, covered.study);
          both((one, isShown) => one.change(make, isShown), make.toString());
        }
      }
      // To the start, one by one and at once: the file as it was opened.
      const last = JSON.stringify(shown.study.document);
      let back = 0;
      for (; shown.canUndo; back += 1) shown.undo(true);
      expect(fileText(shown.study)).toBe(text);
      expect(shown.isOpened && shown.isSaved).toBe(true);
      for (; back; back -= 1) shown.redo(true);
      expect(JSON.stringify(shown.study.document)).toBe(last);
      shown.restore(true);
      expect(fileText(shown.study)).toBe(text);
    }
    // Enough of each to mean something.
    expect(told.made).toBeGreaterThan(1000);
    expect(told.refused).toBeGreaterThan(200);
    expect(told.inTheWay).toBeGreaterThan(50);
  }, 300_000);

  it('press by press, on the panel itself, covered and shown', () => {
    for (let series = 0; series < 12; series += 1) {
      const files = [false, true].map((shown) => {
        const roll = dice(series + 500);
        const last = { file: example('cdisc-pilot') };
        const handle = mount({
          document: example('cdisc-pilot'),
          protocol: pilot,
          shown,
          onChange: (next) => (last.file = next)
        });
        for (let at = 0; at < 8; at += 1) {
          press('place', roll.of(['leave', 'calendar', 'events', 'data', 'screened', 'fail']));
          const presses = [
            ...box.querySelectorAll(
              '.st-sheet [data-action^="more:"], .st-sheet [data-action^="less:"]'
            )
          ]
            // This one is a planted problem.
            .filter((one) => !one.dataset.action.includes('lab_high_grade'));
          click(roll.of(presses));
          if (roll.next() < 0.2) press('action', 'undo');
          expect(taken(last.file, pilot)).toBe(true);
          expect(box.innerHTML).not.toMatch(/NaN|Infinity|undefined|\[object/);
        }
        handle.destroy();
        return last.file;
      });
      expect(files[0]).toEqual(files[1]);
    }
  }, 60_000);
});

describe('a study that sim.data would not run', () => {
  const sentences = () => [...box.querySelectorAll('.st-warning')].map((one) => one.textContent);
  const wontRun = 'The simulator will not run this study as it is.';

  it('takes no number that sim.data never takes, whatever stands beside it', () => {
    const { files } = on(example('no-protocol'));
    press('place', 'arms');
    type('arms:0:arm_weight', '0');
    expect(refusal()).toEqual([
      'The arm Arm A needs a weight above 0 and no more than 1,000,000. Still 1.'
    ]);
    expect(files).toEqual([]);
  });

  it('takes what is wrong only beside something else, and says so there, beside Save and aloud', () => {
    const { last } = on(example('no-protocol'));
    press('place', 'visits');
    press('action', 'open:visit_plan:2');
    type('visit_plan:2:visit_day', '400');
    expect(refusal()).toEqual([]);
    expect(taken(last())).toBe(true);
    const [said] = sentences();
    expect(said).toContain(wontRun);
    expect(status()).toContain('The simulator will not run the study like this: ');
    press('place', 'leave');
    expect(sentences().filter((one) => one.includes(wontRun))).toEqual([]);
    press('tab', 'file');
    expect(sentences()).toContain(said);
    press('action', 'undo');
    expect(sentences().filter((one) => one.includes(wontRun))).toEqual([]);
  });

  it('has none among the examples', () => {
    for (const name of ['cdisc-pilot', 'cdisc-pilot-plain', 'no-protocol']) {
      const document_ = example(name);
      const study = readStudy(document_, document_.protocol?.file ? pilot : null);
      expect(stopsOf(study, true), name).toEqual([]);
    }
  });

  it('says of what is covered nothing', () => {
    const wrong = conduct({ n_sites: 3, site_traits: [{ trait_site: 2 }] });
    const study = readStudy(wrong);
    expect(stopsOf(study, false)).toEqual([]);
  });
});

describe('what each reader of step 2 found', () => {
  const change = (field, text) => {
    field.focus();
    field.value = text;
    field.dispatchEvent(new Event('change', { bubbles: true }));
  };
  /** A press of the mouse on something else, in the order of a browser: the field is left in between. */
  const pressFrom = (field, text, node) => {
    field.focus();
    field.value = text;
    node.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
    node.dispatchEvent(new Event('pointerup', { bubbles: true }));
    click(node);
  };

  it('a file that is saved has the text that was typed last, and none is saved over a refused one', () => {
    const save = vi.fn();
    onPilot({ save });
    press('tab', 'file');
    pressFrom(control('set:study_id'), 'my-own', control('save'));
    expect(save).toHaveBeenCalledTimes(1);
    expect(parse(save.mock.calls[0][1])).toMatchObject({
      id: 'my-own',
      protocol: { study_id: 'my-own' }
    });
    pressFrom(control('set:study_id'), 'My Own', control('save'));
    expect(save).toHaveBeenCalledTimes(1);
    expect(refusal()[0]).toMatch(/Still my-own\.$/);
    expect(document.activeElement).toBe(control('set:study_id'));
  });

  it('a press that leaves a refused text shows why first, and does what it says when it is pressed again', async () => {
    onPilot();
    press('place', 'leave');
    const place = all('place', 'calendar')[0];
    pressFrom(control('set:dropout_rate'), '120', place);
    expect(refusal()).toHaveLength(1);
    expect(control('set:dropout_rate').value).toBe('120');
    await settled();
    press('place', 'calendar');
    // It is not lost without a word either.
    expect(refusal()).toEqual([
      'Not used: “120”. “Share who leave early” must be from 0% to 100%. Still 25%.'
    ]);
    press('place', 'leave');
    expect(control('set:dropout_rate').value).toBe('120');
    type('dropout_rate', '20');
    expect(refusal()).toEqual([]);
  });

  it('every way back takes its line away, whatever the table is', () => {
    const files = [
      [example('cdisc-pilot'), pilot],
      [example('no-protocol'), null],
      [
        file({
          protocol: {
            arms: [
              { arm_name: 'One', arm_weight: 1 },
              { arm_name: 'Two', arm_weight: 2 }
            ],
            visit_plan: [
              { visit_name: 'In', visit_day: 1 },
              { visit_name: 'Out', visit_day: 29, ends_treatment: true }
            ],
            visit_forms: [{ form_visit: 'In', form: 'LB' }],
            visit_labs: [],
            visit_ecgs: []
          }
        }),
        null
      ]
    ];
    for (const [given, protocol] of files) {
      const { handle } = on(given, { protocol, shown: true });
      press('tab', 'list');
      let lines = 99;
      for (;;) {
        const [next] = box.querySelectorAll('.st-sheet [data-action^="back:"]');
        if (!next) break;
        const { action } = next.dataset;
        click(next);
        expect(refusal(), action).toEqual([]);
        const now = box.querySelectorAll('.st-sheet [data-action^="back:"]').length;
        expect(now, action).toBeLessThan(lines);
        lines = now;
      }
      expect(lines).toBe(0);
      const { protocol: p, conduct: c, findings } = handle.state().counts;
      expect([p, c, findings]).toEqual([0, 0, 0]);
      handle.destroy();
    }
  });

  it('a new name of an arm, a visit or a score is changed wherever it stands', () => {
    const { last } = on(
      file({
        conduct: {
          liver_rate: 0.02,
          scores: [{ score_name: 'Pain', score_base: 5, score_sd: 1 }],
          arm_effects: [
            { effect_arm: 'Arm B', effect_on: 'score', effect_of: 'Pain', effect_add: -1 },
            { effect_arm: 'Arm B', effect_on: 'liver', effect_times: 2 }
          ]
        }
      }),
      { shown: true }
    );
    press('place', 'arms');
    type('arms:1:arm_name', 'Active');
    expect(refusal()).toEqual([]);
    expect(last().protocol.arms.map((row) => row.arm_name)).toEqual(['Arm A', 'Active']);
    expect(last().conduct.arm_effects.map((row) => row.effect_arm)).toEqual(['Active', 'Active']);
    expect(status()).toBe('Arm name: Active. Changed in “Effects of each arm” too.');
    press('place', 'visits');
    press('action', 'open:visit_plan:3');
    const old = control('set:visit_plan:3:visit_name').value;
    type('visit_plan:3:visit_name', 'Week four');
    expect(refusal()).toEqual([]);
    expect(JSON.stringify(last())).toContain('Week four');
    expect(JSON.stringify(last())).not.toContain(`"${old}"`);
    expect(taken(last())).toBe(true);
  });

  it('a name that JavaScript has too is a name like any other', () => {
    for (const name of ['constructor', 'valueOf', '__proto__', 'toString', 'H']) {
      const given = file({
        protocol: {
          arms: [
            { arm_name: name, arm_weight: 1 },
            { arm_name: 'Other', arm_weight: 1 }
          ]
        },
        conduct: { arm_effects: [{ effect_arm: name, effect_on: 'ae', effect_times: 2 }] }
      });
      const { last, handle } = on(given);
      press('place', 'effects');
      const [chosen] = control('set:arm_effects:0:effect_arm').selectedOptions;
      expect(chosen.textContent).toBe(name);
      type('arm_effects:0:effect_times', '3');
      expect(refusal()).toEqual([]);
      expect(last().conduct.arm_effects[0].effect_times).toBe(3);
      handle.destroy();
      const odd = {
        conduct: { arm_effects: [{ ...given.conduct.arm_effects[0], effect_on: name }] }
      };
      let said = '';
      try {
        said = [...problemsOf(readStudy({ ...given, ...odd }).settings).values()]
          .map((one) => one.said)
          .join(' ');
      } catch (error) {
        said = error.message;
      }
      expect(said, name).toContain(`“${name}” is still named in “Effects of each arm”`);
    }
  });

  it('a number is a plain one, and only a share has a percent sign', () => {
    const share = { type: 'number', unit: 'share' };
    expect(typedIn(share, '12.5%')).toBe(0.125);
    for (const [about, text] of [
      [{ type: 'number' }, '5%'],
      [{ type: 'number' }, '0x10'],
      [{ type: 'integer' }, 'Infinity'],
      [share, '1 2']
    ]) {
      expect(typedIn(about, text), text).toBe(text);
    }
    expect(typedIn({ type: 'number' }, '-1.5')).toBe(-1.5);
  });

  it('a name of ten thousand letters is cut where it is said, and whole in its field', () => {
    const long = 'x'.repeat(10_000);
    const { last } = on(
      file({
        protocol: {
          arms: [{ arm_name: long }, { arm_name: 'B' }].map((a) => ({ ...a, arm_weight: 1 }))
        },
        conduct: { arm_effects: [{ effect_arm: long, effect_on: 'ae', effect_times: 2 }] }
      })
    );
    press('place', 'arms');
    expect(control('set:arms:0:arm_name').value).toBe(long);
    press('action', 'take:arms:0');
    expect(refusal()[0].length).toBeLessThan(400);
    expect(status().length).toBeLessThan(400);
    for (const node of box.querySelectorAll('.st-sheet [aria-label]')) {
      expect(node.getAttribute('aria-label').length).toBeLessThan(600);
    }
    type('arms:0:arm_name', 'A');
    expect(last().protocol.arms[0].arm_name).toBe('A');
  });

  it('a change that leaves the file as it was tells no one, and none is told after destroy', () => {
    const { files, handle } = onPilot();
    press('place', 'leave');
    type('dropout_rate', '25');
    expect(files).toEqual([]);
    type('dropout_rate', '30');
    // Enter, and then the field is left: one change.
    const field = control('set:dropout_rate');
    field.dispatchEvent(new Event('change', { bubbles: true }));
    expect(files).toHaveLength(1);
    const last = control('set:dropout_rate');
    last.value = '31';
    handle.destroy();
    last.dispatchEvent(new Event('change', { bubbles: true }));
    expect(files).toHaveLength(1);
    expect(box.textContent).toBe('');
  });

  it('a change undone while covered can be made again', () => {
    const steps = stepsOf(example('cdisc-pilot'), pilot);
    steps.change(() => ({ n_sites: 13 }), false);
    steps.undo(false);
    steps.redo(false);
    // 13 is the reader’s own, so to go back to 12 needs no Show.
    steps.change(() => ({ n_sites: 12 }), false);
    expect(steps.isOpened).toBe(true);
    expect(() => steps.change(() => ({ n_sites: 11 }), false)).toThrow(/covered/);
  });

  it('a row that is begun is named beside Save until it is added', () => {
    on(example('no-protocol'));
    press('place', 'arms');
    press('action', 'add:arms');
    type('new:arms:arm_name', 'Arm C');
    press('tab', 'file');
    const sheet = () => box.querySelector('.st-sheet').textContent;
    expect(sheet()).toContain('A new row in “Treatment arms” is not added yet');
    press('action', 'to-row:arms');
    expect(control('set:new:arms:arm_name').value).toBe('Arm C');
    type('new:arms:arm_weight', '1');
    press('action', 'put:arms');
    press('tab', 'file');
    expect(sheet()).not.toContain('is not added yet');
  });

  it('a new row asks first for what it needs', () => {
    on(example('no-protocol'));
    press('place', 'visits');
    press('action', 'add:visit_plan');
    const more = box.querySelector('.st-row-new details');
    expect(more.open).toBe(false);
    expect(more.contains(control('set:new:visit_plan:visit_name'))).toBe(false);
    expect(more.contains(control('set:new:visit_plan:visit_day'))).toBe(true);
  });

  it('a score says which way is better and where an effect brings the arm', () => {
    onPilot();
    press('place', 'score');
    expect(box.querySelector('.st-picture').textContent).toContain('higher is worse');
    expect(box.querySelector('.st-sheet').textContent).toContain('On ADAS-Cog, higher is worse.');
    type('arm_effects:0:effect_add', '3');
    expect(status()).toMatch(
      /^Added to the mean: 3\. A minus makes the score lower\. .* ends at [\d.]+, 3 higher than with no effect\.$/
    );
  });

  it('a site says what is wrong there, and its problem’s field comes first', () => {
    onPilot({ shown: true });
    press('place', 'site:7');
    const sheet = box.querySelector('.st-sheet');
    expect(sheet.textContent).toContain('Site 7 enters data late: ×5.');
    const first = () => sheet.querySelector('.st-field [data-action^="set:"]').dataset.action;
    expect(first()).toBe('set:site_traits:7:lag_factor');
    // It stays there while it is changed.
    type('site_traits:7:lag_factor', '1');
    press('action', 'more:site_traits:7:lag_factor');
    expect(first()).toBe('set:site_traits:7:lag_factor');
  });

  it('a phone, that has no houses, can plant a problem at a site', () => {
    onPhone();
    const { last, handle } = onPilot({ shown: true });
    press('place', 'onesite');
    control('set:which-site').value = '99';
    press('action', 'go-site');
    expect(refusal()[0]).toBe(
      'There is no site 99. This study has 12 sites: type a number from 1.'
    );
    control('set:which-site').value = '5';
    press('action', 'go-site');
    press('action', 'problem:ae_factor');
    expect(last().conduct.site_traits).toContainEqual({ trait_site: 5, ae_factor: 0.3 });
    press('action', 'cover');
    expect(handle.state().place).toBe(null);
    handle.destroy();
    mount({ document: example('cdisc-pilot'), protocol: pilot, shown: true, edit: false });
    expect(all('place', 'onesite')).toEqual([]);
  });

  it('of two presses that were refused only the last has a sentence', () => {
    onPilot();
    press('place', 'score');
    press('action', 'take:scores:0');
    expect(refusal()).toHaveLength(1);
    press('tab', 'list');
    press('action', 'back:scores:ADAS-Cog');
    expect(refusal()).toHaveLength(1);
  });

  it('the steppers are no stops for the Tab key: the arrows step in the field', () => {
    const { last } = onPilot();
    press('place', 'leave');
    expect(control('more:dropout_rate').tabIndex).toBe(-1);
    control('set:dropout_rate').focus();
    key(control('set:dropout_rate'), 'ArrowUp');
    expect(last().conduct.dropout_rate).toBe(0.26);
    expect(document.activeElement).toBe(control('set:dropout_rate'));
    key(control('set:dropout_rate'), 'ArrowDown');
    expect(last().conduct.dropout_rate).toBe(0.25);
  });
});

describe('covered while changing', () => {
  // Every planted thing has a number that stands nowhere else.
  const planted = file({
    protocol: { file: 'cdisc-pilot.protocol.json' },
    conduct: {
      n_sites: 9,
      liver_rate: 0.0717,
      lab_high_grade_rate: 0.0618,
      outliers: 'many',
      site_traits: [{ trait_site: 8, size: 7.31, ae_factor: 0.137, lag_factor: 9.23 }],
      arm_effects: [
        { effect_arm: HIGH, effect_on: 'ae', effect_times: 1.5 },
        { effect_arm: HIGH, effect_on: 'liver', effect_times: 3.91 },
        { effect_arm: 'Xanomeline Low Dose', effect_on: 'liver', effect_times: 2.87 }
      ]
    },
    findings: { ie_violation_rate: 0.0919, conmed_dup_rate: 0.0823 }
  });
  const amounts =
    /7\.31|0?\.137|9\.23|3\.91|2\.87|7\.17|0?\.0717|6\.18|0?\.0618|9\.19|0?\.0919|8\.23|0?\.0823/;
  const names =
    /site_traits|outliers|liver|lab_high_grade|ie_violation|conmed_dup|missing_rate|severe|stand out|against a criterion|few events|late data|site:|entered twice|unusual sites/i;
  // What sim.data says of a setting: the same in every study.
  const ALWAYS = /<details>.*?<\/details>|<ol class="st-criteria">.*?<\/ol>/gs;

  /** Change what can be changed, everywhere, and keep all that the page and the panel said. */
  function changedAbout(document_) {
    const seen = [];
    const said = [];
    const handle = mount({
      document: document_,
      protocol: pilot,
      save: () => {},
      onView: (at) => seen.push(at)
    });
    const keep = () =>
      said.push(box.outerHTML.replace(ALWAYS, ''), JSON.stringify([handle.state(), seen]));
    for (const place of ['leave', 'events', 'calendar', 'screened', 'effects', 'sites', 'data']) {
      press('tab', 'list');
      press('action', 'filter-all');
      press('place', place);
      keep();
      for (const { action } of [...box.querySelectorAll('.st-sheet [data-action]')].map(
        (one) => one.dataset
      )) {
        if (!/^(less|more|take|add|open|back):/.test(action) || !control(action)) continue;
        press('action', action);
        keep();
      }
    }
    for (const text of ['8', '4', '1', '0']) {
      press('place', 'sites');
      type('n_sites', text);
      keep();
    }
    press('tab', 'file');
    keep();
    for (const action of ['undo', 'undo', 'redo', 'restore']) {
      press('action', action);
      keep();
    }
    // The same effect taken out and put in again, on the file as opened and on one saved since.
    const openPlace = (place) => {
      press('tab', 'list');
      press('place', place);
    };
    for (const words of ['As opened', 'Saved']) {
      openPlace('effects');
      press('action', 'take:arm_effects:0');
      expect(saved()).toBe('Not saved yet');
      if (!control('add:arm_effects')) press('action', 'drop:arm_effects');
      press('action', 'add:arm_effects');
      pick('new:arm_effects:effect_arm', HIGH);
      type('new:arm_effects:effect_times', '1.5');
      press('action', 'put:arm_effects');
      expect([refusal(), saved(), handle.state().unsaved]).toEqual([[], words, false]);
      keep();
      openPlace('leave');
      type('dropout_rate', '33');
      press('tab', 'file');
      press('action', 'save');
      keep();
    }
    handle.destroy();
    return said.join('\n').replace(/sb\d+-/g, '');
  }

  for (const phone of [false, true]) {
    it(`tells nothing but the number, after every change and refusal${phone ? ', on a phone' : ''}`, () => {
      if (phone) onPhone();
      const all_ = changedAbout(planted);
      expect(all_).toContain('Something in Findings may stand in the way');
      expect(all_.match(amounts)).toBeNull();
      expect(all_.match(names)).toBeNull();
    }, 60_000);
  }

  it('says the same whatever is planted and wherever, after the same changes', () => {
    const withPlanted = (more) => {
      const settings = { ...planted.conduct, ...more };
      for (const name of Object.keys(settings)) if (settings[name] === null) delete settings[name];
      return { ...planted, conduct: settings, findings: {} };
    };
    const effects = [planted.conduct.arm_effects[0]];
    const none = { liver_rate: null, lab_high_grade_rate: null, outliers: null, site_traits: null };
    const one = changedAbout(
      withPlanted({ ...none, arm_effects: effects, site_traits: [{ trait_site: 9, size: 2 }] })
    );
    const others = [
      { site_traits: [{ trait_site: 1, lag_factor: 3 }] },
      { outliers: 'few' },
      { liver_rate: 0.5 },
      {
        arm_effects: [...effects, { effect_arm: 'Placebo', effect_on: 'liver', effect_times: 2 }]
      },
      // On the arm that has another effect, and that is counted with it.
      { arm_effects: [...effects, { effect_arm: HIGH, effect_on: 'liver', effect_times: 2 }] },
      // Before the one that may be seen: its place in the file would tell.
      {
        arm_effects: [{ effect_arm: 'Placebo', effect_on: 'liver', effect_times: 2 }, ...effects]
      }
    ];
    for (const more of others) {
      const other = changedAbout(withPlanted({ ...none, arm_effects: effects, ...more }));
      expect(other === one, JSON.stringify(more)).toBe(true);
    }
  }, 60_000);

  it('offers to show what stands in the way, and then does what was asked or says what to do', () => {
    const { files, last, handle } = onPilot();
    press('place', 'sites');
    type('n_sites', '8');
    expect(refusal()).toEqual([
      'Something in Findings may stand in the way of this, and it is covered. Show it to see what. Still 12 sites.'
    ]);
    expect(files).toEqual([]);
    press('action', 'show-again');
    expect(handle.state().shown).toBe(true);
    expect(last().conduct.n_sites).toBe(8);
    expect(document.activeElement).toBe(control('set:n_sites'));
    press('action', 'undo');
    press('action', 'cover');
    press('place', 'sites');
    type('n_sites', '4');
    press('action', 'show-again');
    expect(refusal()).toEqual([
      'Site 7 has a planted problem, and there would be 4 sites. Open Site 7 in Findings and press “Go back” there first. Still 12 sites.'
    ]);
    expect(control('set:n_sites').value).toBe('4');
  });

  it('says nothing untrue of a row in Findings that sets nothing apart', () => {
    const { handle } = on(conduct({ site_traits: [{ trait_site: 8, size: 1 }] }));
    expect(box.textContent).toContain('No problems are planted beyond the simulator’s defaults');
    press('place', 'sites');
    type('n_sites', '3');
    expect(refusal()[0]).not.toContain('planted');
    press('action', 'show-again');
    expect(refusal()).toEqual([
      'Site 8 is set to be like the others, and there would be 3 sites. Open Site 8 in Findings and press “Go back” there first. Still 10 sites.'
    ]);
    press('place', 'site:8');
    press('action', 'back:site_traits:8:planted');
    press('place', 'sites');
    type('n_sites', '3');
    expect(refusal()).toEqual([]);
    expect(handle.state().counts).toEqual({ protocol: 0, conduct: 1, findings: 0 });
  });

  it('has planted problems to change only after Show, and undoes none of them while covered', () => {
    const { last, handle } = onPilot({ shown: true });
    press('place', 'site:3');
    press('action', 'back:site_traits:3:planted');
    const without = JSON.stringify(last());
    press('action', 'cover');
    const before = box.querySelector('.st-picture').textContent;
    expect(before).toContain('3 problems are planted');
    press('action', 'undo');
    expect(refusal()[0]).toMatch(/covered/);
    expect(JSON.stringify(last())).toBe(without);
    press('action', 'restore');
    expect(JSON.stringify(last())).toBe(without);
    press('action', 'show-again');
    expect(handle.state().shown).toBe(true);
    expect(last()).toEqual(example('cdisc-pilot'));
  });

  it('leaves an effect on the liver signal in the file when the arm goes back', () => {
    const { last } = on(planted, { protocol: pilot });
    press('tab', 'list');
    press('action', `back:arm_effects:${HIGH}`);
    expect(refusal()).toEqual([]);
    expect(last().conduct.arm_effects).toEqual(planted.conduct.arm_effects.slice(1));
    expect(box.querySelector('.st-picture').textContent).toContain('problems are planted');
    expect(box.innerHTML.replace(ALWAYS, '')).not.toMatch(names);
  });
});

describe('saving', () => {
  const kept = () => {
    const blobs = [];
    URL.createObjectURL = vi.fn((blob) => (blobs.push(blob), 'blob:x'));
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    return blobs;
  };
  const textIn = (blob) =>
    new Promise((done) => {
      const reader = new FileReader();
      reader.onload = () => done(reader.result);
      reader.readAsText(blob);
    });
  /** Whether the browser would ask before the page is left. */
  const asks = () => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };

  it('gives the changed file, and says until then that it is not saved', async () => {
    const blobs = kept();
    const { handle, last } = onPilot();
    expect(handle.state().unsaved).toBe(false);
    expect(asks()).toBe(false);
    press('place', 'leave');
    type('dropout_rate', '30');
    expect([saved(), handle.state().unsaved, asks()]).toEqual(['Not saved yet', true, true]);
    press('action', 'to-save');
    expect(document.activeElement).toBe(control('set:study_id'));
    press('action', 'save');
    expect(await textIn(blobs[0])).toBe(fileText(readStudy(last(), pilot)));
    expect(parse(await textIn(blobs[0]))).toEqual(last());
    expect([saved(), handle.state().unsaved, asks()]).toEqual(['Saved', false, false]);
    expect(status()).toBe('Saved as study.yaml, with the id cdisc-pilot.');
    press('action', 'undo');
    expect([saved(), asks()]).toEqual(['Not saved yet', true]);
    handle.destroy();
    expect(asks()).toBe(false);
  });

  it('does not take a copy for a saved file', async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const { last } = onPilot();
    press('place', 'leave');
    type('dropout_rate', '30');
    press('tab', 'file');
    press('action', 'copy');
    await settled();
    expect(parse(writeText.mock.calls[0][0])).toEqual(last());
    expect(saved()).toBe('Not saved yet');
    vi.unstubAllGlobals();
  });

  it('asks for an id of its own while a changed study has the opened one', () => {
    const { last } = onPilot();
    press('tab', 'file');
    const sheet = () => box.querySelector('.st-sheet').textContent;
    expect(sheet()).not.toContain('Give it one of its own');
    press('place', 'leave');
    type('dropout_rate', '30');
    press('tab', 'file');
    expect(sheet()).toContain('Give it one of its own');
    type('study_id', 'cdisc-pilot-30');
    expect(last().id).toBe('cdisc-pilot-30');
    expect(last().protocol.study_id).toBe('cdisc-pilot-30');
    expect(sheet()).not.toContain('Give it one of its own');
    type('study_id', '  ');
    expect(refusal()).toHaveLength(1);
    expect(last().id).toBe('cdisc-pilot-30');
  });
});

describe('a whole number that starts with a zero', () => {
  // sim.data's R package refuses one without quotes, since readers of YAML do
  // not read it alike.
  const BARE = /(^|[\s:-])[-+]?0\d+\s*$/m;

  it('stands in quotes in the file that is saved, or is the number it was typed for', () => {
    const save = vi.fn();
    const { last } = on(
      { ...file({ build: { note: '08', '010': ['-08', '00'] } }), seed: '012' },
      { save }
    );
    press('place', 'record');
    type('indication', '0123');
    press('place', 'sites');
    type('n_sites', '012');
    expect(last().conduct.n_sites).toBe(12);
    press('tab', 'file');
    type('study_id', '007');
    expect(refusal()).toEqual([]);
    press('action', 'save');
    const [[, text]] = save.mock.calls;
    for (const line of ['id: "007"', 'seed: "012"', 'indication: "0123"', 'n_sites: 12']) {
      expect(text.split('\n').map((one) => one.trim())).toContain(line);
    }
    expect(text).not.toMatch(BARE);
    for (const version of ['1.1', '1.2']) expect(parse(text, { version })).toEqual(last());
    expect('seed: 012\n').toMatch(BARE);
  });
});

describe('the focus', () => {
  it('stays in the field that was changed, on the step that was pressed and on Undo', () => {
    onPilot();
    press('place', 'leave');
    type('dropout_rate', '30');
    expect(document.activeElement).toBe(control('set:dropout_rate'));
    control('more:dropout_rate').focus();
    press('action', 'more:dropout_rate');
    expect(document.activeElement).toBe(control('more:dropout_rate'));
    control('undo').focus();
    press('action', 'undo');
    press('action', 'undo');
    expect(document.activeElement).toBe(control('undo'));
  });

  it('goes to what a way back was about, once that is gone', () => {
    onPilot();
    press('place', 'leave');
    control('back:dropout_rate:').focus();
    press('action', 'back:dropout_rate:');
    expect(document.activeElement).toBe(control('set:dropout_rate'));
    press('tab', 'list');
    control('back:n_sites:').focus();
    press('action', 'back:n_sites:');
    expect(box.contains(document.activeElement)).toBe(true);
  });

  it('is where the reader went after leaving a field, and what was typed there stays', async () => {
    const { last } = onPilot();
    press('place', 'leave');
    const field = control('set:dropout_rate');
    field.focus();
    field.value = '30';
    field.dispatchEvent(new Event('change', { bubbles: true }));
    const next = control('set:death_rate');
    next.focus();
    next.value = '7';
    expect(last().conduct.dropout_rate).toBe(0.3);
    expect(control('set:dropout_rate')).toBe(field);
    await settled();
    expect(control('set:dropout_rate')).not.toBe(field);
    expect(document.activeElement).toBe(control('set:death_rate'));
    expect(document.activeElement.value).toBe('7');
  });

  it('does not take the button away from under a press that leaves a field', async () => {
    const { last } = onPilot();
    press('place', 'leave');
    const field = control('set:dropout_rate');
    const more = control('more:death_rate');
    field.focus();
    field.value = '30';
    more.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
    await settled();
    expect(control('more:death_rate')).toBe(more);
    more.dispatchEvent(new Event('pointerup', { bubbles: true }));
    click(more);
    expect(last().conduct).toMatchObject({ dropout_rate: 0.3, death_rate: 0.06 });
  });
});

describe('a stranger’s texts', () => {
  const nasty = '"><img src=x onerror="window.hurt=1"><script>window.hurt=1</script>';

  it('stand as text in every field that takes one, on the page and in the file', () => {
    const { last } = on(example('no-protocol'));
    const check = () => {
      expect(box.querySelectorAll('img, script')).toHaveLength(0);
      expect(window.hurt).toBeUndefined();
    };
    const sheetFields = () =>
      [...box.querySelectorAll('.st-sheet input[type=text]:not([inputmode])')].map((one) =>
        one.dataset.action.slice(4)
      );
    const done = new Set();
    const tryAll = () => {
      for (const name of sheetFields()) {
        if (done.has(name)) continue;
        done.add(name);
        type(name, `${nasty}${done.size}`);
        check();
        expect(parse(fileText(readStudy(last() ?? example('no-protocol'))))).toBeTruthy();
      }
    };
    for (const place of ['record', 'arms', 'visits', 'done', 'score', 'effects']) {
      if (!all('place', place).length) {
        press('tab', 'list');
        press('action', 'filter-all');
      }
      press('place', place);
      tryAll();
      for (const action of [...box.querySelectorAll('.st-sheet [data-action^="add:"]')].map(
        (one) => one.dataset.action
      )) {
        press('action', action);
        tryAll();
        press('action', action.replace('add:', 'put:'));
        check();
      }
    }
    press('tab', 'file');
    tryAll();
    press('tab', 'list');
    check();
    expect(done.size).toBeGreaterThan(8);
    expect(JSON.stringify(last())).toContain('onerror');
    // A number's field, too.
    press('place', 'leave');
    type('dropout_rate', nasty);
    check();
    expect(control('set:dropout_rate').value).toBe(nasty);
  });

  it('that stand in the way of a change are named as text', () => {
    const given = file({
      protocol: { arms: [nasty, 'B'].map((arm_name) => ({ arm_name, arm_weight: 1 })) },
      conduct: { arm_effects: [{ effect_arm: nasty, effect_on: 'ae', effect_times: 2 }] }
    });
    const { files } = on(given);
    press('place', 'arms');
    press('action', 'take:arms:0');
    expect(refusal()[0]).toContain(nasty);
    expect(box.querySelectorAll('img, script')).toHaveLength(0);
    expect(files).toEqual([]);
  });
});

describe('very large and nearly empty studies', () => {
  const range = (count, make) => Array.from({ length: count }, (_, at) => make(at));
  const cases = {
    '5,000 sites, each with a problem': conduct({
      n_sites: 5000,
      site_traits: range(5000, (at) => ({ trait_site: at + 1, ae_factor: 0.5 }))
    }),
    '400 visits': file({
      protocol: {
        visit_plan: range(400, (at) => ({ visit_name: `V${at}`, visit_day: at * 7 + 1 }))
      }
    }),
    'no visits, forms, tests or arms': file({
      protocol: { visit_plan: [], visit_forms: [], lab_tests: [], arms: [] }
    }),
    'nobody screened': conduct({ n_participants: 0 })
  };
  for (const [name, document_] of Object.entries(cases)) {
    for (const phone of [false, true]) {
      it(`${name}: every place can be opened to change${phone ? ', on a phone' : ''}`, () => {
        if (phone) onPhone();
        const { last } = on(document_, { shown: true });
        const places = new Set(
          [...box.querySelectorAll('.st-picture [data-place]')].map((one) => one.dataset.place)
        );
        for (const place of [...places].slice(0, 60)) {
          press('place', place);
          expect(box.innerHTML).not.toMatch(/NaN|Infinity|undefined|\[object/);
          expect(box.querySelectorAll('*').length).toBeLessThan(12000);
        }
        press('place', 'leave');
        type('dropout_rate', '30');
        expect(last().conduct.dropout_rate).toBe(0.3);
      }, 60_000);
    }
  }
});

describe('who hears the page', () => {
  it('has a name for every control, and a refusal tied to its field', () => {
    on(example('no-protocol'), { shown: true });
    for (const place of ['leave', 'calendar', 'arms', 'visits', 'done', 'sites', 'site:3']) {
      press('place', place);
      const add = box.querySelector('.st-sheet [data-action^="add:"]');
      if (add) click(add);
      const controls = [...box.querySelectorAll('.st-side :is(input, select, button)')];
      for (const one of controls) {
        const words =
          one.getAttribute('aria-label') ?? one.labels?.[0]?.textContent ?? one.textContent;
        expect(words.trim().length, one.outerHTML).toBeGreaterThan(0);
      }
      const ids = [...box.querySelectorAll('[id]')].map((one) => one.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });
});

describe('without `edit`', () => {
  it('the panel has no control, no word of saving, and does not ask when the page is left', () => {
    const handle = mountSettings(box, {
      document: example('cdisc-pilot'),
      protocol: pilot,
      shown: true
    });
    expect(box.querySelector('.st-foot')).toBeNull();
    expect(handle.state()).not.toHaveProperty('unsaved');
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });

  it('a file that is refused is said in the same sentence with it', () => {
    const { handle } = on(conduct({ n_sites: 'many' }));
    expect(handle.state().problem).toMatch(/n_sites|Number of sites/);
  });
});

describe('the settings page', () => {
  const script = read('site/settings-page.js');
  const asked = [];
  /** The page's own script over its own markup, with made-up answers for its files. */
  async function open() {
    document.body.innerHTML =
      '<select id="which"><option value="cdisc-pilot">A</option><option value="no-protocol">B</option></select><p id="said"></p><div id="settings"></div>';
    window.history.replaceState(null, '', '#');
    vi.stubGlobal('StudySettings', { mountSettings });
    asked.length = 0;
    vi.stubGlobal('fetch', async (address, options) => {
      asked.push([address, options]);
      return {
        ok: true,
        json: async () =>
          /protocol/.test(address) && !/settings\//.test(address)
            ? pilot
            : json(`site/${address.slice(2)}`)
      };
    });
    new Function(script)();
    await vi.waitFor(() => expect(document.querySelector('.st')).not.toBeNull());
    box = document.getElementById('settings');
  }
  const choose = (value) => {
    const which = document.getElementById('which');
    which.value = value;
    which.dispatchEvent(new Event('change'));
  };

  it('opens the panel to change, and asks before another example takes unsaved changes', async () => {
    await open();
    const said = document.getElementById('said');
    const answer = (words) =>
      [...said.querySelectorAll('button')].find((one) => one.textContent === words).click();
    press('place', 'leave');
    type('dropout_rate', '30');
    choose('no-protocol');
    // On the page, since a locked frame answers window.confirm by itself.
    await vi.waitFor(() => expect(said.textContent).toContain('changes that are not saved'));
    expect(document.getElementById('which').value).toBe('cdisc-pilot');
    expect(window.location.hash).toBe('#cdisc-pilot');
    expect(control('set:dropout_rate').value).toBe('30');
    answer('Stay with this one');
    expect(said.textContent).toBe('');
    expect(control('set:dropout_rate').value).toBe('30');
    choose('no-protocol');
    await vi.waitFor(() => expect(said.textContent).toContain('changes that are not saved'));
    answer('Open it and lose them');
    await vi.waitFor(() =>
      expect(box.querySelector('.st-name').textContent).toContain('no protocol')
    );
    choose('cdisc-pilot');
    await vi.waitFor(() => expect(box.querySelector('.st-name').textContent).toContain('LZZT'));
    expect(said.textContent).toBe('');
    vi.unstubAllGlobals();
  });

  it('follows no redirect for an example or its protocol, and says when one does not come', async () => {
    await open();
    expect(asked.map(([address]) => address)).toEqual([
      './settings/cdisc-pilot.json',
      expect.stringMatching(/^\.\/protocols\/.+\.json$/)
    ]);
    for (const [address, options] of asked) expect(options, address).toEqual({ redirect: 'error' });
    // What a browser does then: it throws, and gives no answer.
    vi.stubGlobal('fetch', async (address, { redirect }) => {
      if (redirect === 'error') throw new TypeError('Failed to fetch');
      return { ok: true, json: async () => json('site/settings/no-protocol.json') };
    });
    choose('no-protocol');
    const said = document.getElementById('said');
    await vi.waitFor(() => expect(said.textContent).toBe('Failed to fetch'));
    expect(box.querySelector('.st-name').textContent).toContain('LZZT');
    vi.unstubAllGlobals();
  });
});

describe('what the reader of a changed study sees', () => {
  it('is told in the same words as any other study', () => {
    const view = viewOf(readStudy(example('cdisc-pilot'), pilot), true);
    expect(view.counts).toEqual({ protocol: 0, conduct: 4, findings: 4 });
  });
});
