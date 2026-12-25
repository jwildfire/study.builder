// @vitest-environment jsdom
// The settings panel with `simulate`: making the study's tables from the page.
// DuckDB and sim.data's run are stand-ins, and the rest is the real code: the
// real ones run in a browser, by hand (`npm run test:duckdb`).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mountSettings } from '../src/settings/index.js';
import { FETCH_LIMIT } from '../src/engine/served.js';
import { MOST_ROWS_KEPT_BY } from '../src/settings/simulate.js';
import { studyOf } from '../src/settings/tables.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(path.join(root, file));
const pilot = JSON.parse(read('protocols/cdisc-pilot.protocol.json'));
const simData = JSON.parse(read('vendor/sim.data/engine.json')).version;
const HIGH = 'Xanomeline High Dose';

/** What the stand-ins saw and what they are to do, new for every test. */
const seen = vi.hoisted(() => ({}));
/** Their second participant: a name that would hurt if it were markup. */
const LATE = vi.hoisted(() => '<img src=x onerror="window.hurt=1">');

vi.mock('../src/engine/duckdb.js', () => ({
  isDatabase: () => true,
  openDatabase: async ({ base }) => {
    let end;
    const db = {
      base,
      closed: false,
      ended: new Promise((_, no) => (end = no)),
      close() {
        db.closed = true;
        end(new Error('The database is closed.'));
      },
      query: async (sql) => {
        if (sql.includes('version()')) return { rows: [{ duckdb: 'v0' }] };
        if (sql.includes('AS day')) return { rows: [{ day: '2024-12-31' }] };
        const isEarly = seen.day === '2024-06-30';
        // Of one that comes from a planted problem, event_id says so.
        const [event_id, entered_dt] = ['study/site:1/participant:1/ae:1', '2024-01-02'];
        // The arms of Raw_Randomization stand in no other table.
        const arm = sql.includes('raw_randomization') ? 'Code' : 'Arm';
        const planted = 'study/site:1/participant:2/liver_ae:1';
        const rows = [
          { subjid: 'S1', arm: `${arm} A`, n: isEarly ? 1 : 2, event_id, entered_dt },
          { subjid: LATE, arm: `${arm} B`, n: seen.databases.length, event_id: planted, entered_dt }
        ];
        if (seen.isLate && isEarly) rows.pop();
        // Of one row, made many.
        const all = rows.concat(new Array(seen.many / 2).fill(rows[0]));
        return {
          columns: ['subjid', 'arm', 'n', 'event_id', 'entered_dt'],
          types: ['VARCHAR', 'VARCHAR', 'INTEGER', 'VARCHAR', 'DATE'],
          rows: all
        };
      }
    };
    db.ended.catch(() => {});
    seen.databases.push(db);
    return db;
  }
}));

vi.mock('http://localhost:3000/lib/vendor/sim.data/sim.data-engine.mjs', async () => {
  const real = await vi.importActual('../vendor/sim.data/sim.data-engine.mjs');
  return {
    ...real,
    runStudy: async (db, engine, { config, onProgress }) => {
      seen.configs.push(config);
      seen.tell = onProgress;
      onProgress({ workflow: 'liver_course', depth: 1, events: 1, rows: 1234, seconds: 0 });
      await Promise.race([seen.gate, db.ended]);
      if (seen.breaks) throw new Error(seen.breaks);
      onProgress({ workflow: null, depth: 0, events: 0, rows: 5678, seconds: 1 });
      return { db, engine, config, notes: seen.notes };
    },
    snapshot: async (_, day) => {
      seen.day = day;
      seen.writing = told();
      return ['raw_ae', 'raw_randomization'];
    }
  };
});

let box;
let handles;
beforeEach(() => {
  Object.assign(seen, {
    databases: [],
    configs: [],
    fetched: [],
    gate: null,
    breaks: null,
    many: 0,
    isLate: false
  });
  seen.notes = ['`liver_rate` is 0.0717, <b>which</b> plants a rise.'];
  vi.stubGlobal('fetch', async (address) => {
    seen.fetched.push(address);
    return new Response(read(address.replace('http://localhost:3000/lib/', '')));
  });
  box = document.createElement('div');
  document.body.append(box);
  handles = [];
});
afterEach(() => {
  for (const handle of handles) handle.destroy();
  box.remove();
  delete window.hurt;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const file = (parts = {}) => ({
  format: 'study.portfolio/study/1',
  id: 'made-up',
  origin: 'simulated',
  seed: 1,
  ...parts
});
const days = { snapshots: ['2024-06-30', '2024-12-31'] };
const mount = (document_, options) => {
  const all = { document: document_, edit: true, simulate: true, base: './lib/', ...options };
  const handle = mountSettings(box, all);
  handles.push(handle);
  return handle;
};
const control = (name, within = '') => box.querySelector(`${within} [data-action="${name}"]`);
const press = (name) => control(name).click();
const place = (name) =>
  box
    .querySelector(`[data-place="${name}"]`)
    .dispatchEvent(new MouseEvent('click', { bubbles: true }));
const type = (name, text) => {
  const input = control(`set:${name}`);
  input.value = text;
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
};
const told = () => box.querySelector('.st-foot .st-run-said').textContent;
const aloud = () => box.querySelector('.st > [role=status]').textContent;
const made = () => box.querySelector('.st-made');
const cells = () => [...made().querySelectorAll('tbody td')].map((cell) => cell.textContent);
/** Waits for less than a test may take (5 seconds), so that a run that ends otherwise is told as that. */
const until = (handle, status, wait = 4000) =>
  vi.waitFor(() => expect(handle.state().simulation).toBe(status), wait);
/** For the two tests that make a million rows, which take a busy machine longer. Each has a limit of its own. */
const LONG = 20_000;
/** A gate for the run, so that the page can be looked at while it goes. */
const hold = () => {
  let go;
  seen.gate = new Promise((done) => (go = done));
  return go;
};
const onPhone = () => vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(360);

describe('Simulate', () => {
  it('is there only when the page asks for it, with `edit` and without', () => {
    mount(file(), { simulate: false });
    expect(control('simulate')).toBeNull();
    expect(handles[0].state()).not.toHaveProperty('simulation');
    mount(file(), { simulate: undefined, edit: false });
    expect(box.querySelector('.st-foot, .st-made')).toBeNull();
    for (const edit of [true, false]) {
      const handle = mount(file(), { edit });
      expect(control('simulate', '.st-foot').textContent).toBe('Simulate');
      expect(Boolean(control('save-as', '.st-foot') ?? control('undo'))).toBe(edit);
      expect(handle.state().simulation).toBe('none');
      expect(made().hidden).toBe(true);
    }
  });

  it('fetches nothing before it is pressed, and says what it will fetch', async () => {
    const handle = mount(file());
    expect(told()).toContain('DuckDB and sim.data, from this site: 8 MB, or 36 MB');
    expect(told()).toContain('With a large study the page may stand still for some seconds.');
    place('calendar');
    press('undo');
    await new Promise((done) => setTimeout(done, 20));
    expect([seen.fetched, seen.databases]).toEqual([[], []]);
    press('simulate');
    await until(handle, 'done');
    expect(seen.fetched.length).toBeGreaterThan(0);
    for (const one of seen.fetched) expect(one).toMatch(/^http:\/\/localhost:3000\/lib\/vendor\//);
    expect(seen.databases[0].base).toBe('./lib/');
  });

  it('says how far it is, and the panel can be used meanwhile', async () => {
    const go = hold();
    const handle = mount(file());
    press('simulate');
    expect(control('simulate').textContent).toBe('Stop');
    expect(told()).toBe(
      'Getting DuckDB and sim.data ready. On a slow line this takes some minutes.'
    );
    expect(aloud()).toBe('Simulating.');
    await vi.waitFor(() => expect(told()).toBe('Simulating: 1,234 rows so far.'));
    place('leave');
    type('dropout_rate', '30');
    expect(handle.state().unsaved).toBe(true);
    expect(told()).toBe('Simulating: 1,234 rows so far.');
    expect(control('simulate').textContent).toBe('Stop');
    go();
    await until(handle, 'stale');
    // sim.data's own count is of every row made, more than the tables have.
    expect(seen.writing).toBe('Writing the tables out.');
    expect(seen.configs).toHaveLength(1);
    expect(aloud()).toMatch(
      /^The tables are made: 2 tables with 4 rows, .* These tables were made before your last change\.$/
    );
  });

  it('shows the tables, each to save as CSV, as they stood on each day', async () => {
    const save = vi.fn();
    const handle = mount(file({ build: { ...days, treatment_codes: 'held' } }), { save });
    press('simulate');
    await until(handle, 'done');
    expect(told()).toMatch(/^2 tables with 4 rows, made in \d+ seconds?\.$/);
    const head = made().querySelector('.st-made-head').textContent;
    for (const fact of ['made-up', 'seed 1', `sim.data ${simData}`, 'DuckDB v0', 'reads Blinded']) {
      expect(head).toContain(fact);
    }
    // A cell is text, whatever is in it.
    expect(cells()).toEqual(expect.arrayContaining(['S1', 'Arm A', '2', LATE]));
    expect(made().querySelector('img')).toBeNull();
    expect(window.hurt).toBeUndefined();
    const download = () =>
      [...made().querySelectorAll('button')].find((one) => one.textContent === 'Download CSV');
    download().click();
    expect(save).toHaveBeenLastCalledWith(
      'Raw_AE_2024-12-31.csv',
      'subjid,arm,n,entered_dt\nS1,Arm A,2,2024-01-02\n"<img src=x onerror=""window.hurt=1"">",Arm B,1,2024-01-02\n',
      expect.any(String)
    );
    const day = control('day');
    expect([...day.options].map((one) => one.textContent)).toEqual(['30 Jun 2024', '31 Dec 2024']);
    expect(day.value).toBe('2024-12-31');
    day.value = '2024-06-30';
    day.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(cells()).not.toContain('2'));
    download().click();
    expect(save.mock.lastCall[0]).toBe('Raw_AE_2024-06-30.csv');
  });

  const pickDay = async (day) => {
    const pick = control('day');
    pick.value = day;
    pick.dispatchEvent(new Event('change'));
    await new Promise((done) => setTimeout(done, 20));
  };
  const view = (id) => made().querySelector(`[data-view=${id}]`).click();
  const person = () => made().querySelector('[name=participant]').value;
  const aside = () => made().querySelector('.st-aside').textContent;

  it('says that a participant is not in the study on a day, and goes back to them', async () => {
    seen.isLate = true;
    const handle = mount(file({ build: days }));
    press('simulate');
    await until(handle, 'done');
    view('participant');
    made().querySelector('[data-step=next]').click();
    expect([person(), aside()]).toEqual([LATE, '']);
    const gone = `${LATE} is not in the study on 30 Jun 2024.`;
    await pickDay('2024-06-30');
    expect([person(), aside()]).toEqual(['S1', gone]);
    expect(made().querySelector('img')).toBeNull();
    await pickDay('2024-12-31');
    expect([person(), aside()]).toEqual([LATE, '']);
    // Not before the reader is where a participant is shown.
    view('tables');
    await pickDay('2024-06-30');
    expect(aside()).toBe('');
    view('participant');
    expect([person(), aside()]).toEqual(['S1', gone]);
    view('tables');
    await pickDay('2024-12-31');
    view('participant');
    expect([person(), aside()]).toEqual([LATE, '']);
    // Another whom the reader goes to is no one instead.
    view('tables');
    await pickDay('2024-12-31');
    made().querySelector('[data-participant=S1]').click();
    expect([person(), aside()]).toEqual(['S1', '']);
    await pickDay('2024-06-30');
    expect([person(), aside()]).toEqual(['S1', '']);
  });

  it('leaves the reader at the same table, day, filter and participant after another run', async () => {
    const handle = mount(file({ build: days }));
    press('simulate');
    await until(handle, 'done', LONG);
    view('participant');
    made().querySelector('[data-step=next]').click();
    made().querySelector('[data-step=next]').click();
    made().querySelector('[data-view=tables]').click();
    made().querySelector('[data-table=Raw_Randomization]').click();
    await pickDay('2024-06-30');
    view('columns');
    made().querySelector('.sv-bar[title*="Code A"]').click();
    const at = () => [
      made().querySelector('.sv-title').textContent,
      control('day').value,
      cells().filter((cell) => cell.startsWith('Code'))
    ];
    const place_ = ['Raw_Randomization', '2024-06-30', ['Code A']];
    expect(at()).toEqual(place_);
    place('leave');
    type('dropout_rate', '30');
    press('simulate-again');
    await until(handle, 'done', LONG);
    expect(at()).toEqual(place_);
    expect(told()).toContain('2 tables with 4 rows');
    view('participant');
    expect(person()).toBe('S1');
    // Tables that were let go for the memory are gone with their filters.
    view('tables');
    seen.many = MOST_ROWS_KEPT_BY;
    press('simulate');
    await until(handle, 'done', LONG);
    seen.many = 0;
    const go = hold();
    press('simulate');
    await vi.waitFor(() => expect(made().hidden).toBe(true));
    go();
    await until(handle, 'done', LONG);
    expect(at()).toEqual([...place_.slice(0, 2), ['Code A', 'Code B']]);
    view('participant');
    expect(person()).toBe('S1');
  }, 30_000);

  it('saves nothing where a locked frame lets no file be saved, and says so', async () => {
    vi.stubGlobal('origin', 'null');
    const clicks = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    URL.createObjectURL = vi.fn(() => 'blob:x');
    const handle = mount(file());
    // DuckDB's engine may come twice there: once for the page to check, once for the worker.
    expect(told()).toContain(
      'from this site: up to 16 MB, or 70 MB if not compressed, since DuckDB may be fetched twice'
    );
    press('simulate');
    await until(handle, 'done');
    const LOCKED = 'This page is in a locked frame, and no file can be saved from it.';
    press('download');
    expect(aside()).toBe(LOCKED);
    place('leave');
    type('dropout_rate', '30');
    press('to-save');
    press('save');
    const answer = box.querySelector('.st-sheet .sb-row [role=status]');
    expect(answer.textContent).toBe(`${LOCKED} Copy gives its text. It still counts as not saved.`);
    expect(handle.state().unsaved).toBe(true);
    expect(box.querySelector('.st-saved').textContent).toBe('Not saved yet');
    expect([clicks.mock.calls, URL.createObjectURL.mock.calls]).toEqual([[], []]);
    // A page that saves in a way of its own does so there too.
    const save = vi.fn();
    const other = mount(file(), { save });
    press('to-save');
    press('save');
    expect(save).toHaveBeenCalledTimes(1);
    expect(other.state().unsaved).toBe(false);
    delete URL.createObjectURL;
  });

  it('has no choice of a day where there is one', async () => {
    const handle = mount(file());
    press('simulate');
    await until(handle, 'done');
    expect(control('day')).toBeNull();
    expect(made().textContent).not.toContain('Blinded');
  });

  it('keeps the tables after a change, says that they are older, and takes that back with Undo', async () => {
    const handle = mount(file());
    press('simulate');
    await until(handle, 'done');
    expect(control('simulate-again').closest('.st-run').hidden).toBe(true);
    place('leave');
    type('dropout_rate', '30');
    expect(handle.state().simulation).toBe('stale');
    expect(told()).toBe('These tables were made before your last change.');
    expect(control('simulate-again').closest('.st-run').textContent).toBe(
      'Simulate againThese tables were made before your last change.'
    );
    expect(control('simulate-again').closest('.st-run').hidden).toBe(false);
    expect(cells()).toContain('S1');
    press('undo');
    expect(handle.state().simulation).toBe('done');
    press('redo');
    press('simulate-again');
    await until(handle, 'done');
    expect(seen.configs[1].params.dropout_rate).toBe(0.3);
  });

  it('opens a new database for every run, and leaves none open', async () => {
    const handle = mount(file());
    for (const times of [1, 2]) {
      press('simulate');
      await until(handle, 'done');
      expect(seen.databases).toHaveLength(times);
      expect(seen.databases.every((one) => one.closed)).toBe(true);
      // The stand-in counts its databases in a cell.
      expect(cells()).toContain(String(times));
      expect(made().querySelectorAll('.st-made-head')).toHaveLength(1);
    }
  });

  it('stops when it is told, keeps the tables there were, and runs again', async () => {
    const handle = mount(file());
    press('simulate');
    await until(handle, 'done');
    const go = hold();
    press('simulate');
    await vi.waitFor(() => expect(told()).toContain('1,234 rows'));
    // The tables of the last run are there until there are others.
    expect(cells()).toContain('S1');
    press('simulate');
    expect(seen.databases[1].closed).toBe(true);
    go();
    await until(handle, 'stopped');
    expect(told()).toBe('Stopped. No new tables were made.');
    expect(aloud()).toBe(told());
    expect(cells()).toContain('S1');
    seen.gate = null;
    press('simulate');
    await until(handle, 'done');
  });

  it('lets very large tables go before others are made, and says so', async () => {
    const handle = mount(file());
    seen.many = MOST_ROWS_KEPT_BY;
    press('simulate');
    await until(handle, 'done', LONG);
    seen.many = 0;
    seen.breaks = 'no';
    press('see-tables');
    expect(document.activeElement).toBe(made());
    press('simulate');
    await until(handle, 'refused', LONG);
    expect(made().hidden).toBe(true);
    expect(made().textContent).toBe('');
    expect(document.activeElement).toBe(control('simulate'));
    expect(told()).toMatch(/The tables there were are gone, to leave room in memory\.$/);
    seen.breaks = null;
    press('simulate');
    await until(handle, 'done', LONG);
    expect(cells()).toContain('S1');
  }, 30_000);

  it('does not take the second press of a double click for Stop', async () => {
    const handle = mount(file());
    const click = (detail) =>
      control('simulate').dispatchEvent(new MouseEvent('click', { bubbles: true, detail }));
    click(1);
    click(2);
    await until(handle, 'done');
  });

  it('takes a key that is held for one press', async () => {
    const handle = mount(file());
    // What a browser does with Enter on a button: a click for every keydown that is let be.
    const enter = (repeat) => {
      const init = { key: 'Enter', bubbles: true, cancelable: true, repeat };
      if (control('simulate').dispatchEvent(new KeyboardEvent('keydown', init))) press('simulate');
    };
    enter(false);
    for (let times = 0; times < 12; times += 1) enter(true);
    expect(control('simulate').textContent).toBe('Stop');
    await until(handle, 'done');
    expect(seen.databases).toHaveLength(1);
  });

  it('ends with the panel and with the page, and draws nothing after', async () => {
    const go = hold();
    const handle = mount(file());
    press('simulate');
    await vi.waitFor(() => expect(seen.configs).toHaveLength(1));
    window.dispatchEvent(new Event('pagehide'));
    expect(seen.databases[0].closed).toBe(true);
    await until(handle, 'stopped');
    press('simulate');
    await vi.waitFor(() => expect(seen.configs).toHaveLength(2));
    handle.destroy();
    expect(seen.databases[1].closed).toBe(true);
    go();
    await new Promise((done) => setTimeout(done, 20));
    expect(box.textContent).toBe('');
  });

  it('says in one sentence why there are no tables, and the panel goes on', async () => {
    const store = vi.spyOn(Storage.prototype, 'setItem');
    const handle = mount(file(), { shown: true });
    const refused = async (words) => {
      press('simulate');
      await until(handle, 'refused');
      expect(told()).toMatch(words);
      expect(told()).not.toMatch(/\n|SELECT/);
      expect(aloud()).toBe(told());
      expect(control('simulate').textContent).toBe('Simulate again');
    };
    // sim.data's sentence, by the names that the panel has for settings.
    seen.breaks =
      "SQL failed in workflow 'ae', step 'n' (chain study > ae):\n`dropout_rate` <i>is</i> off\n\nStatement:\nSELECT 1";
    await refused(/^SQL failed in workflow 'ae'.*“.+”` <i>is<\/i> off$/);
    expect(box.querySelector('.st-foot i')).toBeNull();
    seen.breaks = "SQL failed in workflow 'ae', step 'n' (chain ae):\nOut of Memory Error: \"x\"";
    await refused(/^This study is too large for a browser tab: DuckDB ran out of memory/);
    seen.breaks = null;
    vi.stubGlobal('fetch', async () => new Response('', { status: 404 }));
    await refused(
      /^A file that Simulate needs did not load\. Check the connection and press Simulate again\. http.* did not load\.$/
    );
    vi.stubGlobal('fetch', async (address) => {
      return new Response(read(address.replace('http://localhost:3000/lib/', '')));
    });
    place('screened');
    type('n_participants', '6000');
    // What was said was of the study before.
    expect(handle.state().simulation).toBe('none');
    await refused(/too large for a browser tab: it screens 6,000 participants/);
    type('n_participants', '50');
    press('simulate');
    await until(handle, 'done');
    expect(store).not.toHaveBeenCalled();
  });

  it('says what helps when a file is late, or is a module that this page cannot ask for again', async () => {
    const refused = async (options) => {
      const handle = mount(file(), options);
      press('simulate');
      await until(handle, 'refused');
      const words = told();
      handle.destroy();
      return words;
    };
    // Its files are served, and the import of the first one fails: no stand-in is at this address.
    vi.stubGlobal('fetch', async () => new Response('{}'));
    const gone = { base: './gone/' };
    const why =
      'http://localhost:3000/gone/vendor/sim.data/sim.data-engine.mjs or a module it imports did not load.';
    expect(await refused(gone)).toBe(
      `A file that Simulate needs did not load. Save your changes, then open this page again. ${why}`
    );
    vi.stubGlobal('origin', 'null');
    expect(await refused(gone)).toBe(
      `A file that Simulate needs did not load. Copy your changes, then open this page again. ${why}`
    );
    const asked = vi.fn(() => new Promise(() => {}));
    vi.stubGlobal('fetch', asked);
    vi.useFakeTimers();
    try {
      const handle = mount(file());
      press('simulate');
      // A checksum comes first, in real time: the wait for a file starts after it.
      await vi.waitFor(() => expect(asked).toHaveBeenCalled());
      await vi.advanceTimersByTimeAsync(FETCH_LIMIT);
      expect(handle.state().simulation).toBe('refused');
      expect(told()).toMatch(
        /^A file that Simulate needs did not load\. The connection may be too slow for it\. http.* did not come within 2 minutes\.$/
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('hands a study over that the panel says will not run, and gives sim.data’s sentence', async () => {
    const handle = mount(JSON.parse(read('site/settings/no-protocol.json')));
    place('visits');
    press('open:visit_plan:2');
    type('visit_plan:2:visit_day', '400');
    const [, warning] = box.querySelectorAll('.st-warning p');
    seen.breaks = warning.textContent;
    press('simulate');
    await until(handle, 'refused');
    expect(seen.configs).toHaveLength(1);
    expect(told()).toBe(warning.textContent);
    expect(told()).toMatch(/^The visit .*\.$/);
    expect(control('show-why').hidden).toBe(true);
  });

  it('gives the focus back and moves it nowhere by itself', async () => {
    const handle = mount(file());
    control('simulate').focus();
    press('simulate');
    await until(handle, 'done');
    expect(document.activeElement).toBe(control('simulate'));
    place('leave');
    type('dropout_rate', '30');
    control('simulate-again').focus();
    press('simulate-again');
    await until(handle, 'done');
    // The button is gone with its reason.
    expect(document.activeElement).toBe(made());
  });
});

describe('covered while simulating', () => {
  // Every planted thing has a number that stands nowhere else.
  const planted = (more = {}) =>
    file({
      protocol: { file: 'cdisc-pilot.protocol.json' },
      conduct: {
        n_sites: 9,
        liver_rate: 0.0717,
        lab_high_grade_rate: 0.0618,
        outliers: 'many',
        site_traits: [{ trait_site: 8, size: 7.31, ae_factor: 0.137 }],
        arm_effects: [{ effect_arm: HIGH, effect_on: 'liver', effect_times: 3.91 }],
        ...more
      },
      findings: { ie_violation_rate: 0.0919 },
      build: days
    });
  const amounts = /7\.31|0?\.137|3\.91|7\.17|0?\.0717|6\.18|0?\.0618|9\.19|0?\.0919|4321/;
  const names =
    /site_traits|trait_site|outliers|liver|lab_high_grade|ie_violation|severe|stand out|against a criterion|site:|unusual sites/i;
  // What sim.data says of a setting: the same in every study.
  const ALWAYS = /<details>.*?<\/details>|<ol class="st-criteria">.*?<\/ol>/gs;

  /** A run with all that the page and the panel said meanwhile, and in every tab after it. */
  async function ran(document_, status) {
    const kept = [];
    const views = [];
    const handle = mount(document_, { protocol: pilot, onView: (at) => views.push(at) });
    const keep = () =>
      // The part under the panel whole: only the notes are folded there.
      kept.push(
        box.outerHTML.replace(ALWAYS, ''),
        made().outerHTML,
        JSON.stringify([handle.state(), views])
      );
    const watch = new MutationObserver(keep);
    watch.observe(box, { subtree: true, childList: true, characterData: true, attributes: true });
    press('simulate');
    keep();
    if (status === 'stopped') {
      await vi.waitFor(() => expect(told()).toContain('1,234'));
      press('simulate');
    }
    await until(handle, status);
    for (const tab of ['list', 'file', 'place']) {
      box.querySelector(`[data-tab=${tab}]`).click();
      keep();
    }
    const said = [told(), aloud(), made().textContent];
    watch.disconnect();
    return { handle, said, all: kept.join('\n').replace(/sb\d+-/g, '') };
  }
  const silent = ({ all }) => [all.match(amounts), all.match(names)];

  for (const phone of [false, true]) {
    it(`tells nothing of a run that is done, stopped or refused${phone ? ', on a phone' : ''}`, async () => {
      if (phone) onPhone();
      const done = await ran(planted(), 'done');
      expect(silent(done)).toEqual([null, null]);
      expect(made().textContent).toContain('can be read after Show');
      expect(cells()).toContain('S1');
      const refused = [
        'Setting `site_traits` has 4321, which is wrong.',
        "SQL failed in workflow 'liver_course', step 'liver' (chain study > liver_course):\nno",
        'Something with `ie_violation_rate`.'
      ];
      for (const words of refused) {
        seen.breaks = words;
        const one = await ran(planted(), 'refused');
        expect(silent(one)).toEqual([null, null]);
        // The same for each, so that it is no hint either.
        expect(one.said[0]).toMatch(/^The simulator did not run this study\. .* Show them/);
        expect(one.said[1]).toBe(one.said[0]);
      }
      seen.breaks =
        "SQL failed in workflow 'liver_course', step 'liver' (chain a):\nOut of Memory Error";
      const full = await ran(planted(), 'refused');
      expect(silent(full)).toEqual([null, null]);
      expect(full.said[0]).toBe(
        'This study is too large for a browser tab: DuckDB ran out of memory. Run it in R with sim.data.'
      );
      seen.breaks = null;
      hold();
      expect(silent(await ran(planted(), 'stopped'))).toEqual([null, null]);
    }, 60_000);
  }

  it('holds tables for those of the study again, wherever a planted effect stands in the file', async () => {
    const open = { effect_arm: 'Placebo', effect_on: 'ae', effect_times: 2 };
    const liver = { effect_arm: HIGH, effect_on: 'liver', effect_times: 3.91 };
    for (const arm_effects of [[open], [open, liver], [liver, open]]) {
      const { handle } = await ran(planted({ arm_effects }), 'done');
      place('effects');
      press('take:arm_effects:0');
      expect(handle.state().simulation).toBe('stale');
      press('add:arm_effects');
      type('new:arm_effects:effect_times', '2');
      press('put:arm_effects');
      expect(handle.state()).toMatchObject({ simulation: 'done', unsaved: false });
      handle.destroy();
      Object.assign(seen, { databases: [] });
    }
  });

  it('says the same whether a study has notes or none', async () => {
    const [, , first] = (await ran(planted(), 'done')).said;
    Object.assign(seen, { notes: [], databases: [] });
    expect((await ran(planted(), 'done')).said[2]).toBe(first);
  });

  it('refuses a study for what is covered without naming it, and says it after Show', async () => {
    seen.breaks = 'Site 4321 of `site_traits` is no site of this study.';
    const one = await ran(planted(), 'refused');
    expect(silent(one)).toEqual([null, null]);
    expect(control('show-why').hidden).toBe(false);
    control('show-why').click();
    expect(one.handle.state().shown).toBe(true);
    expect(told()).toMatch(/4,?321/);
    expect(aloud()).toBe(told());
    expect(document.activeElement).toBe(control('simulate'));
    press('cover');
    expect(told()).toMatch(/Show them to read it/);
    expect(aloud()).not.toMatch(names);
    expect(box.textContent).not.toMatch(/4,?321/);
  });

  it('shows the tables without event_id, in an order that is no hint, until Show', async () => {
    const save = vi.fn();
    const handle = mount(planted(), { protocol: pilot, save });
    press('simulate');
    await until(handle, 'done');
    made().querySelector('[data-table=Raw_Randomization]').click();
    const heads = () => [...made().querySelectorAll('th')].map((one) => one.textContent);
    const csv = () => {
      control('download').click();
      return save.mock.lastCall[1];
    };
    const open = ['subjid', 'arm', 'n', 'entered_dt'];
    const settled = () => new Promise((done) => setTimeout(done, 20));
    expect(heads()).toEqual(open);
    expect(csv()).not.toMatch(/liver|event_id/);
    expect(made().textContent).toContain('event_id, its own mark of what made each row');
    press('show');
    await settled();
    expect(heads()).toEqual([...open.slice(0, 3), 'event_id', 'entered_dt']);
    // Whole, as runStudyFile makes it.
    expect(csv()).toMatch(/^subjid,arm,n,event_id,entered_dt\nS1,.*liver_ae:1,2024-01-02\n$/s);
    expect(made().querySelector('.sv-title').textContent).toBe('Raw_Randomization');
    // A filter on it goes with it.
    made().querySelector('[data-view=columns]').click();
    made().querySelector('.sv-bar[title*="liver_ae"]').click();
    expect(made().querySelector('.sv-main').textContent).toContain('event_id is study/');
    press('cover');
    // Two presses at once leave what the last one says.
    press('show');
    press('cover');
    await settled();
    expect(heads()).toEqual(open);
    expect(made().outerHTML.replace(/<p[^>]*>What the simulator notes.*?<\/p>/, '')).not.toMatch(
      /liver|event_id/
    );
    expect(made().querySelector('.sv-title').textContent).toBe('Raw_Randomization');
    expect(cells()).toHaveLength(8);
  });

  it('takes event_id out of a table whatever its cells hold, or shows no table', async () => {
    const columns = ['a', 'event_id', 'entered_dt'];
    const of1 = 'study/site:1/participant:1';
    // As sim.data has them, a planted one last.
    const rows = [
      `z,${of1}/ae:2,2024-01-03`,
      `b,${of1}/ae:3,2024-01-03`,
      `planted,${of1}/liver_ae:1,2024-01-02`,
      `"x,\n""y"",2024-01-01","${of1}/visit:""1"",2/ae:1",2024-01-01`,
      ',study/site:1/participant:2/ae:1,2024-01-01',
      'no day,study/site:2,'
    ];
    const csv = `${columns.join()}\n${rows.join('\n')}\n`;
    const of = (listed) => ({
      run: { id: 'x', tables: [{ table: 'T', day: 'd', rows: 6, columns: listed }] },
      tables: { read: async () => ({ csv }) }
    });
    const [covered] = (await studyOf(of(columns), 'd', false)).tables;
    expect(covered.columns).toEqual(['a', 'entered_dt']);
    expect(covered.text).toBe(
      'a,entered_dt\n"x,\n""y"",2024-01-01",2024-01-01\nplanted,2024-01-02\nb,2024-01-03\nz,2024-01-03\n,2024-01-01\nno day,\n'
    );
    expect((await studyOf(of(columns), 'd', true)).tables[0].text).toBe(csv);
    await expect(studyOf(of(['event_id', 'a', 'b']), 'd', false)).rejects.toThrow('no event_id');
  });

  it('names the workflow and gives the notes once the problems are shown, and takes them back', async () => {
    const go = hold();
    const handle = mount(planted(), { protocol: pilot, shown: true });
    press('simulate');
    await vi.waitFor(() => expect(told()).toBe('Simulating liver course: 1,234 rows so far.'));
    press('cover');
    expect(told()).toBe('Simulating: 1,234 rows so far.');
    press('show');
    go();
    await until(handle, 'done');
    expect(made().querySelector('li').textContent).toMatch(/7\.17%, <b>which<\/b> plants a rise/);
    expect(made().querySelector('li b')).toBeNull();
    press('cover');
    expect(made().querySelector('li')).toBeNull();
    expect(box.textContent).not.toMatch(amounts);
  });
});
