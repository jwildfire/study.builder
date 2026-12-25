// Simulate: the button that makes the study's tables in this browser
// (engine/simdata.js), and the tables under the panel, in study.viewer.
//
// Looking for what is planted in the tables is the exercise, so they are shown
// while the planted problems are covered. What else a run says may name one:
// sim.data's notes, the workflow it is in, its reason for stopping, and the
// column in which it marks what made a row (tables.js). While covered each of
// them is a sentence that is the same in every study.

import { runStudyFile } from '../engine/simdata.js';
import { mountViewer } from '../viewer/widget.js';
import { isSameFile, runRefusal, spoken } from './change.js';
import { studyOf } from './tables.js';
import { LOCKED, dateSaid, nameSaid, numberSaid, some } from './words.js';

const before = (isLocked) =>
  `Makes the study’s tables here, with DuckDB and sim.data, from this site: ${
    isLocked
      ? 'up to 16 MB, or 70 MB if not compressed, since DuckDB may be fetched twice in a locked frame'
      : '8 MB, or 36 MB if not compressed'
  }. With a large study the page may stand still for some seconds.`;
const COVERED =
  'The simulator did not run this study. What it says may name a planted problem, and they are covered. Show them to read it.';
const NOTES_COVERED =
  'What the simulator notes about a study, and event_id, its own mark of what made each row, can be read after Show.';
const STALE = 'These tables were made before your last change.';
const NOT_LOADED = 'A file that Simulate needs did not load.';
const MADE_WAY = 'The tables there were are gone, to leave room in memory.';

/**
 * The most rows, on all days, whose tables stay on the page while others are
 * made. Two studies at the limit take 6 GB: a tab that ends for that loses the
 * changes that are not saved.
 */
export const MOST_ROWS_KEPT_BY = 1000000;

/**
 * @param {Object} tools The makers, with what the panel does.
 * @param {string} tools.base Where study.builder's `vendor/` folder is served.
 * @param {?Object} tools.protocol The protocol the study follows.
 * @param {boolean} tools.isLocked Whether the page is in a locked frame, one without an origin.
 * @param {?Function} tools.save Saves a table; none where no file can be saved.
 * @param {() => {study: Object, shown: boolean}} tools.now The study on the page, and whether its planted problems are open.
 * @param {() => void} tools.show Opens them.
 * @param {(words: string) => void} tools.say Tells one who hears the page.
 * @returns {Object} `box`, the button and what it says, for the panel's foot; `made`, the place of the tables; `draw()`, for after a change; `status()`; `stop()`; and `destroy()`.
 */
export function simulator(tools) {
  const { el, button, base, theme, protocol, isLocked, save, now, show, say } = tools;
  let running = null;
  let failed = null;
  let result = null;
  let isDestroyed = false;
  /** One viewer for every run, so that the reader stays at the same table. */
  let viewer = null;
  /** Where the reader was, of a viewer that is gone. */
  let place = null;
  /** The participant the reader is at, who `waits` until they are looked for, and who is shown `instead`. */
  let followed = null;

  /** The button with its words. It is one button in every drawing, so a press finds it. */
  const consoleOf = (action) => {
    const place = el('div', 'st-run');
    const act = button('sb-primary', '', () => (running ? running.stop() : start()), action);
    // The second press of a double click would stop what the first started.
    const { onclick } = act;
    act.onclick = (event) => event.detail < 2 && onclick();
    // A key that is held presses it again and again.
    act.onkeydown = (event) => {
      if (event.repeat) event.preventDefault();
    };
    const words = el('p', 'st-run-said');
    place.append(act, words);
    return { place, act, words };
  };
  const foot = consoleOf('simulate');
  const again = consoleOf('simulate-again');
  const goToTables = () => {
    made.focus({ preventScroll: true });
    made.scrollIntoView?.();
  };
  const see = button('', 'Go to the tables', goToTables, 'see-tables');
  const uncover = button(
    '',
    'Show',
    () => {
      show();
      foot.act.focus({ preventScroll: true });
      say(foot.words.textContent);
    },
    'show-why'
  );
  uncover.setAttribute('aria-label', 'Show the planted problems');
  foot.place.append(uncover, see);
  const made = el('section', 'st-made');
  made.hidden = true;
  made.tabIndex = -1;
  made.setAttribute('aria-label', 'Simulated tables');
  const head = el('div', 'st-made-head');
  const aside = el('p', 'st-aside');
  aside.setAttribute('role', 'status');
  const notes = el('div', 'st-notes');
  const holder = el('div');
  const saveTable = (...file) => {
    if (save) save(...file);
    else aside.textContent = LOCKED;
  };
  /** The run whose notes are drawn, and whether they are open. */
  let noted = [];

  /** Whether something was made of another study than the one on the page. */
  const isStale = ({ document }) => {
    const { study } = now();
    return !isSameFile(document, study.document);
  };
  const status = () => {
    if (running) return 'running';
    if (failed && !isStale(failed))
      return failed.error.name === 'AbortError' ? 'stopped' : 'refused';
    if (!result) return 'none';
    return isStale(result) ? 'stale' : 'done';
  };

  /** How far a run is. */
  function progressSaid({ at }) {
    if (!at) return 'Getting DuckDB and sim.data ready. On a slow line this takes some minutes.';
    // Without the number: it counts rows that no table shows, entered after the day or never.
    if (!at.workflow) return 'Writing the tables out.';
    const rows = `${some(at.rows, 'row')} so far`;
    return now().shown
      ? `Simulating ${at.workflow.replaceAll('_', ' ')}: ${rows}.`
      : `Simulating: ${rows}.`;
  }
  /** Why there are no new tables, as far as it may be told; nothing where that is covered. */
  function failureSaid({ error }) {
    const { study, shown } = now();
    if (error.ofStudy) return runRefusal(study, shown, error.message);
    if (error.isNotLoaded) {
      let advice = 'Check the connection and press Simulate again.';
      if (error.isLate) advice = 'The connection may be too slow for it.';
      // This page cannot ask for a module again.
      if (error.isModule)
        advice = `${save ? 'Save' : 'Copy'} your changes, then open this page again.`;
      // The address is for whoever keeps the site.
      return `${NOT_LOADED} ${advice} ${error.message}`;
    }
    return shown || !error.where ? error.message : error.message.replace(error.where, '');
  }
  const madeSaid = ({ run, day }) => {
    const tables = run.tables.filter((table) => table.day === day);
    const rows = tables.reduce((sum, table) => sum + table.rows, 0);
    return `${some(tables.length, 'table')} with ${some(rows, 'row')}, made in ${some(Math.ceil(run.seconds), 'second')}.`;
  };

  function draw() {
    if (isDestroyed) return;
    const is = status();
    const why = is === 'refused' ? failureSaid(failed) : '';
    const words = {
      none: () => before(isLocked),
      running: () => progressSaid(running),
      stopped: () => `Stopped. No ${result ? 'new ' : ''}tables were made. ${failed.room}`.trim(),
      refused: () => `${why || COVERED} ${failed.room}`.trim(),
      stale: () => STALE,
      done: () => madeSaid(result)
    }[is]();
    const label = is === 'running' ? 'Stop' : result || failed ? 'Simulate again' : 'Simulate';
    for (const one of [foot, again]) one.act.textContent = label;
    foot.words.textContent = words;
    foot.words.classList.toggle('st-refused', is === 'refused');
    uncover.hidden = is !== 'refused' || Boolean(why);
    see.hidden = !result || is === 'refused';
    if (!result) return;
    const old = isStale(result) ? STALE : '';
    const news = ['done', 'stale'].includes(is) ? '' : words;
    again.words.textContent = `${old} ${news}`.trim();
    again.place.hidden = !old && !news;
    // Not at every step of a run: a press on them is to find them.
    const { shown } = now();
    if (noted[0] !== result || noted[1] !== shown) notes.replaceChildren(...notesOf(result));
    noted = [result, shown];
    if (result.shown !== shown) look();
  }

  function notesOf(one) {
    if (!now().shown) return [el('p', 'sb-soft', NOTES_COVERED)];
    if (!one.notes.length) return [el('p', 'sb-soft', 'The simulator has no notes on this study.')];
    const list = el('ul');
    // As the study was: a change may have taken away what a note names.
    list.append(...one.notes.map((note) => el('li', '', spoken(note, one.settings))));
    const box = el('details');
    box.append(el('summary', '', `The simulator’s notes (${numberSaid(one.notes.length)})`), list);
    return [box];
  }

  async function start() {
    const { study } = now();
    const { document, settings } = study;
    const controller = new AbortController();
    running = { at: null, stop: () => controller.abort() };
    failed = null;
    let room = '';
    let hadFocus = false;
    draw();
    say('Simulating.');
    try {
      const { signal } = controller;
      const onProgress = (at) => {
        // Not before now, when sim.data has taken the study.
        if (result?.run.tables.reduce((sum, { rows }) => sum + rows, 0) > MOST_ROWS_KEPT_BY) {
          room = MADE_WAY;
          letGo();
        }
        running.at = at;
        draw();
      };
      const ran = await runStudyFile({ studyFile: document, protocol, base, onProgress, signal });
      const { days } = ran.run;
      const last = result?.day ?? place?.day;
      const day = days.includes(last) ? last : days.at(-1);
      const { shown } = now();
      const next = { ...ran, document, settings, day, shown };
      const study = await studyOf(next, day, shown);
      if (isDestroyed) return;
      running = null;
      result = next;
      hadFocus = open(study);
      say(`The tables are made: ${madeSaid(result)}${isStale(result) ? ` ${STALE}` : ''}`);
    } catch (error) {
      if (isDestroyed) return;
      running = null;
      failed = { error, document, room };
    }
    draw();
    if (failed) say(foot.words.textContent);
    // The button is gone with its reason, and the choice of a day is a new one.
    const { activeElement } = made.ownerDocument;
    const isGone = again.place.hidden && again.place.contains(activeElement);
    if (hadFocus && (isGone || !made.contains(activeElement))) made.focus({ preventScroll: true });
  }

  function letGo() {
    const hadFocus = made.contains(made.ownerDocument.activeElement);
    leave();
    result = null;
    noted = [];
    made.replaceChildren();
    made.hidden = true;
    if (hadFocus) foot.act.focus({ preventScroll: true });
  }

  function leave() {
    if (!viewer) return;
    place = { ...viewer.state(), day: result.day };
    viewer.destroy();
    viewer = null;
  }

  /** Put the tables of a new run in the place of the last ones. Returns whether the focus was there. */
  function open(study) {
    const { run, day: opened } = result;
    const hadFocus = made.contains(made.ownerDocument.activeElement);
    const facts = [
      nameSaid(run.id),
      `seed ${nameSaid(run.seed)}`,
      `sim.data ${run.simData.version}`,
      `DuckDB ${run.duckdb}`,
      run.treatmentCodes === 'held' && 'treatment codes are held, so every arm reads Blinded'
    ].filter(Boolean);
    head.replaceChildren(el('h3', '', 'Simulated tables'), el('p', 'sb-soft', facts.join(' · ')));
    if (run.days.length > 1) {
      const pick = el('select');
      pick.dataset.action = 'day';
      for (const day of run.days) {
        const option = el('option', '', dateSaid(day));
        option.value = day;
        pick.append(option);
      }
      pick.value = opened;
      pick.onchange = () => {
        result.day = pick.value;
        look();
        draw();
      };
      const label = el('label', 'st-control', 'As it stood on ');
      label.append(pick);
      head.append(label);
    }
    if (!holder.parentNode) made.append(head, again.place, aside, notes, holder);
    made.hidden = false;
    put(study);
    return hadFocus;
  }

  /** Draw the tables again: those of another day, or with what was covered, or without it. */
  async function look() {
    const one = result;
    const { day } = one;
    const { shown } = now();
    // A filter of the reader's may name what is covered again.
    if (!shown && one.shown) leave();
    one.shown = shown;
    const study = await studyOf(one, day, shown);
    if (!isDestroyed && one === result && day === one.day && shown === one.shown) put(study);
  }

  /**
   * Show a study to a reader who stays where they were: at the same table, and
   * at the same participant, whom a day or another run may not have.
   */
  function put(study) {
    const { view, table, participant } = viewer?.state() ?? place ?? {};
    const id = followed?.instead === participant ? followed?.id : participant;
    followed = null;
    const isNew = !viewer;
    if (isNew) {
      const options = { study, theme, save: saveTable, view, table, onChange: found };
      viewer = mountViewer(holder, options);
    } else viewer.setStudy(study, { keep: true });
    aside.textContent = '';
    if (!id) return;
    if (isNew || id !== participant) viewer.show(view, id);
    followed = { id, instead: id, waits: true };
    found(viewer.state());
  }
  /** The viewer shows its first participant where it lacks the one it is to show: say so. */
  function found({ view, participant }) {
    if (!followed?.waits || view !== 'participant') return;
    const { id } = followed;
    followed = null;
    if (participant === id) return;
    viewer.show(view, id);
    if (viewer.state().participant === participant) {
      followed = { id, instead: participant };
      aside.textContent = `${nameSaid(id)} is not in the study on ${dateSaid(result.day)}.`;
    }
    // The reader pressed the name of another in a table.
    else viewer.show(view, participant);
  }

  return {
    box: foot.place,
    made,
    draw,
    status,
    stop: () => running?.stop(),
    destroy() {
      isDestroyed = true;
      running?.stop();
      viewer?.destroy();
    }
  };
}
