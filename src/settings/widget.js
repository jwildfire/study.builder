// The settings panel, on a page by itself: what a study.yaml sets, to read or,
// with `edit`, to change and save.
//
//   StudySettings.mountSettings('#settings', { document, protocol, edit: true });
//
// It starts no R, and fetches nothing but, with `simulate`, what makes the
// study's tables once that is asked for (simulate.js). A change makes a new
// study file (change.js) and never touches the one that was given.

import { domOf, messageOf, saveFile, themed } from '../shared/dom.js';
import { injectStyles } from '../shared/styles.js';
import { watchHostTheme } from '../shared/theme.js';
import { attributionOf } from '../study/schedule.js';
import { stopsOf } from './change.js';
import { refusalOf } from './controls.js';
import { fileText } from './file.js';
import { fileTab, listTab } from './list.js';
import { coverOf, iconOf, uncoverOf } from './parts.js';
import { phoneDrawing } from './phone.js';
import { wideDrawing } from './picture.js';
import { placeTab } from './place.js';
import { plantedSaid, readStudy, viewOf } from './reading.js';
import { simulator } from './simulate.js';
import { stepsOf } from './steps.js';
import { injectSettingsStyles } from './styles.js';
import { LOCKED, PLACES, SECTIONS, nameSaid, numberSaid, textOf } from './words.js';

/** Below this the drawing is a phone's; where nothing is laid out, a desktop's width is taken. */
const PHONE = 600;
const DESKTOP = 860;
const TABS = [
  ['place', 'This place'],
  ['list', 'List'],
  ['file', 'study.yaml']
];
const ARROWS = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/**
 * Draw the settings of a study: what the protocol says, how the trial is
 * assumed to go, and the problems planted in it, with every planned deviation
 * marked. The planted problems are covered, but for their number, until the
 * reader presses Show. Covering is the panel's own: the file it copies and
 * saves names them.
 * @param {string|Element} target The element, or a selector for it, to draw into.
 * @param {Object} options
 * @param {Object} options.document A study.yaml, already read into an object. Whoever reads it refuses a whole number that starts with a zero, such as `012`, as sim.data's R package does: readers of YAML do not read it alike, and it cannot be told here.
 * @param {?Object} [options.protocol] The protocol it follows, in study.builder's own shape.
 * @param {?string} [options.theme] `light` or `dark`. Unless told, the panel matches the page behind it.
 * @param {boolean} [options.shown] `true` to open the planted problems from the start.
 * @param {boolean} [options.edit] `true` to let the reader change the study: all but its protocol, and the planted problems once they are shown. A change is in the panel alone until the reader saves the file, and leaving the page before that asks first.
 * @param {(document: Object) => void} [options.onChange] With `edit`, called with a copy of the study file after every change. It names the planted problems.
 * @param {boolean} [options.simulate] `true` for a button that makes the study's tables in this browser, with DuckDB and sim.data, and shows them under the panel.
 * @param {string} [options.base] Where study.builder's `vendor/` folder is served, on the page's own site.
 * @param {(at: Object) => void} [options.onView] Called with `state()` as the reader opens a place or a tab, or shows or covers the planted problems.
 * @param {(name: string, bytes: string, type: string) => void} [options.save] Something else to save a file with. Without it nothing is saved in a frame that has no origin.
 * @returns {{state: Function, destroy: Function}} The handle.
 */
export function mountSettings(target, options = {}) {
  const {
    document: given,
    protocol = null,
    theme = null,
    shown: opening = false,
    edit: canEdit = false,
    simulate: canRun = false,
    base = './',
    onChange = null,
    onView = null,
    save: saveWith = null
  } = options;
  if (!given) throw new Error('study.builder: mountSettings needs a document.');
  const root = typeof target === 'string' ? document.querySelector(target) : target;
  if (!root) throw new Error('study.builder: there is no element to mount into.');
  const doc = root.ownerDocument;
  injectStyles(doc);
  injectSettingsStyles(doc);
  const { el, button, id } = domOf(doc);
  // A page opened from a disk has no origin either, and can save.
  const { origin, location } = doc.defaultView;
  const isLocked = origin === 'null' && location.protocol !== 'file:';
  const save = saveWith ?? (isLocked ? null : saveFile);
  const icon = iconOf(doc);

  const shell = el('div', 'sb');
  themed(shell, theme, root);
  root.textContent = '';
  root.append(shell);
  let destroyed = false;
  const stopTheme = theme
    ? () => {}
    : watchHostTheme(root, () => {
        if (!destroyed) themed(shell, theme, root);
      });
  const closing = [stopTheme];
  const destroy = () => {
    // Taking a field away sends the text in it.
    destroyed = true;
    runs?.destroy();
    for (const stop of closing) stop();
    root.textContent = '';
  };

  let study;
  let view;
  let steps = null;
  let runs = null;
  try {
    if (canEdit) steps = stepsOf(given, protocol);
    study = steps ? steps.study : readStudy(given, protocol);
    view = viewOf(study, Boolean(opening));
  } catch (error) {
    // sim.data's own sentence, whole: it names the setting to mend, a planted
    // one too, since there is no study to cover here.
    const problem = messageOf(error);
    const line = el('p', 'sb-said', problem);
    line.dataset.kind = 'problem';
    shell.append(line);
    return { state: () => ({ screen: 'settings', problem }), destroy };
  }

  // What the reader has open. `open` is the side sheet, where there is no room beside the drawing.
  const at = { shown: Boolean(opening), place: null, tab: 'place', open: false, filter: 'set' };
  let width = 0;

  const panel = el('div', 'st');
  const picture = el('div', 'st-picture');
  const side = el('div', 'st-side');
  const tabs = el('div', 'st-tabs');
  const sheet = el('div', 'st-sheet');
  const live = el('p', 'st-hidden');
  live.setAttribute('role', 'status');
  const say = (words) => {
    live.textContent = words;
  };
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', 'The settings in words');
  sheet.setAttribute('role', 'tabpanel');
  sheet.id = id('sheet');
  sheet.tabIndex = 0;
  // Where the sheet lies over the drawing, it can be closed.
  const close = button('sb-quiet st-close', '×', () => fold(), 'close');
  close.setAttribute('aria-label', 'Close');
  const bar = el('div', 'st-bar');
  bar.append(tabs, close);
  const foot = el('div', 'st-foot');
  side.append(bar, sheet);
  if (canRun) {
    const now = () => ({ study, shown: at.shown });
    const show = () => cover(true, false);
    runs = simulator({ el, button, base, theme, protocol, isLocked, save, now, show, say });
    const stop = () => runs.stop();
    doc.defaultView.addEventListener('pagehide', stop);
    closing.push(() => doc.defaultView.removeEventListener('pagehide', stop));
  }
  if (steps || runs) side.append(foot);
  const body = el('div', 'st-body');
  body.append(picture, side);
  let head = headOf();
  panel.append(head, body, ...(runs ? [runs.made] : []), live);
  if (steps) panel.dataset.edit = 'true';
  if (runs) panel.dataset.run = 'true';
  shell.append(panel);

  const state = () => ({
    screen: 'settings',
    place: at.place,
    tab: at.tab,
    shown: at.shown,
    counts: { ...view.counts },
    ...(steps && { unsaved: !steps.isSaved }),
    ...(runs && { simulation: runs.status() })
  });
  const told = () => {
    if (typeof onView === 'function') onView(state());
  };

  const press = (place, keyboard = false) => {
    if (edit && place !== at.place) {
      // A text that was not used stays in its field; any other refusal was of a press there.
      for (const [key, { text }] of edit.refused) {
        if (text === undefined || key === 'which-site') edit.refused.delete(key);
      }
      for (const key of edit.opened.keys()) if (key.startsWith('order:')) edit.opened.delete(key);
    }
    Object.assign(at, { place, tab: 'place', open: true });
    draw();
    drawSheet();
    if (isFolding()) placeOf(place)?.scrollIntoView?.({ block: 'nearest' });
    // Beside the drawing, what it opens may start above the window.
    else if (bar.getBoundingClientRect().top < 0) bar.scrollIntoView?.({ block: 'nearest' });
    if (keyboard) sheet.querySelector('.st-place-title').focus({ preventScroll: true });
    told();
  };
  const placeOf = (id_) =>
    [...picture.querySelectorAll('[data-place]')].find((one) => one.dataset.place === id_);
  /** Whether the sheet lies over the drawing: then alone the button that closes it is there. */
  const isFolding = () => Boolean(close.offsetParent);
  /** Close the sheet, and go back to what opened it. */
  const fold = () => {
    at.open = false;
    drawSheet();
    (placeOf(at.place) ?? tabs.querySelector('[aria-selected=true]')).focus();
    told();
  };
  const open = (tab) => {
    // Pressing the open tab folds the sheet away, where it folds at all.
    at.open = !(at.open && at.tab === tab);
    at.tab = tab;
    drawSheet();
    told();
  };
  const cover = (shown, isPressed = true) => {
    at.shown = shown;
    view = viewOf(study, shown);
    if (steps) {
      edit.refused.clear();
      // A row may have another number among all rows than among those that were seen.
      edit.opened.clear();
      if (!shown) {
        steps.cover();
        edit.drafts.clear();
      }
    }
    // A place that is covered again is no place to stay in.
    const isPlanted =
      /^(site:|setting:)/.test(at.place) || PLACES[at.place]?.section === 'findings';
    if (!shown && isPlanted) at.place = null;
    drawAll();
    if (isPressed) {
      // The one button in place of the other. What is shown comes after it.
      const other = picture.querySelector(`[data-action=${shown ? 'cover' : 'show'}]`);
      other.focus({ preventScroll: true });
      other.scrollIntoView?.({ block: 'nearest' });
    }
    say(
      shown
        ? `${plantedSaid(view.counts.findings)}. The findings are shown now.`
        : 'The planted problems are covered again.'
    );
    told();
  };
  const tools = () => ({ doc, el, button, icon, view, press, cover, edit, selected: at.place });

  /**
   * Which part of the page has the focus, to give it back after a new drawing.
   * Where that part is gone, what it was about has it.
   */
  function held(box) {
    const active = doc.activeElement;
    if (!active || !box.contains(active)) return () => {};
    const { place, action = '', of } = active.dataset;
    const { value, defaultValue, selectionStart: from, selectionEnd: to } = active;
    const isTyping = active.type === 'text' && value !== defaultValue;
    return ({ keep = false } = {}) => {
      const find = (name, wanted) =>
        [...box.querySelectorAll(`[data-${name}]`)].find((one) => one.dataset[name] === wanted);
      const about = action.split(':')[1];
      const same =
        (place ? find('place', place) : find('action', action)) ??
        find('action', `set:${about}`) ??
        find('action', `add:${about}`) ??
        find('place', of) ??
        box.querySelector('.st-place-title') ??
        (steps && box === sheet ? sheet : null);
      if (!same) return;
      if (keep && isTyping) same.value = value;
      same.focus({ preventScroll: true });
      if (same.type === 'text' && typeof from === 'number') same.setSelectionRange(from, to);
    };
  }

  // ---- changing ----

  const { defaultView: win } = doc;
  const edit = steps && {
    id,
    /** What was asked for and is not done, by what it was asked of: the text and why. */
    refused: new Map(),
    /** The rows that are being made, by table. */
    drafts: new Map(),
    /** The row of a table that is open, and how many of its rows are listed. */
    opened: new Map(),
    change,
    refuse,
    get needsId() {
      return steps.needsId;
    },
    get isOpened() {
      return steps.isOpened;
    },
    /** Why sim.data would not run the study as it is. */
    get stops() {
      return stopsOf(study, at.shown);
    },
    draft(table, row, { waits = false } = {}) {
      if (destroyed) return;
      const isNew = !edit.drafts.has(table);
      if (row) edit.drafts.set(table, row);
      else edit.drafts.delete(table);
      // What was missing of it may be there now.
      for (const key of edit.refused.keys()) {
        if (`${key}:`.startsWith(`new:${table}:`)) edit.refused.delete(key);
      }
      drawAll(waits);
      if (isNew) sheet.querySelector('.st-row-new :is(input, select)')?.focus();
    },
    open(table, what) {
      edit.opened.set(table, what);
      drawSheet();
    }
  };

  const fieldAt = (key) =>
    [...sheet.querySelectorAll('[data-action]')].find(
      ({ dataset }) => dataset.action === `set:${key}`
    );

  /**
   * Say why something is not done, where it was asked for. `again` does it once
   * the problems are shown; `still` is what holds; `focus` takes the reader there.
   */
  function refuse({ key, waits, still, focus, ...how }, why, again = null) {
    if (destroyed) return;
    const said = still ? `${why} Still ${still}.` : why;
    // Of what was pressed, only the last is worth a sentence.
    for (const [other, { text }] of edit.refused) {
      if (text === undefined) edit.refused.delete(other);
    }
    edit.refused.set(key, { said, again, ...('text' in how && { text: how.text }) });
    if (waits) heldBy = key;
    drawAll(waits);
    if (!waits) {
      if (focus) fieldAt(key)?.focus({ preventScroll: true });
      inView();
    }
    say(`Not used. ${said}`);
  }

  /** Scroll the sheet, and nothing around it, until what was refused is in it with its field. */
  function inView() {
    const why = sheet.querySelector('.st-refused');
    if (!why) return;
    const box = sheet.getBoundingClientRect();
    // The foot may lie over the end of the sheet.
    const end = Math.min(box.bottom, foot.getBoundingClientRect().top);
    const below = why.getBoundingClientRect().bottom - end;
    if (below > 0) sheet.scrollTop += below + 8;
    const field = why.closest('.st-field') ?? why;
    const above = box.top - field.getBoundingClientRect().top;
    if (above > 0) sheet.scrollTop -= above + 8;
  }

  /** Try a step. One that is refused leaves the study as it is. */
  function attempt(step, how) {
    if (destroyed) return;
    const stopped = edit.stops.length;
    try {
      step();
    } catch (error) {
      const again = () => {
        const key = how.shownKey ?? how.key;
        cover(true, false);
        attempt(step, { ...how, key, waits: false });
        const actions = [...panel.querySelectorAll('[data-action]')];
        const about = actions.find(({ dataset }) => dataset.action.endsWith(key));
        (fieldAt(key) ?? about)?.focus({ preventScroll: true });
      };
      const cell = error.column && how.cell?.(error.column);
      const at_ = cell ? { ...how, key: cell, focus: true } : how;
      refuse(at_, messageOf(error), error.planted ? again : null);
      return;
    }
    how.done?.();
    // A press of a button may have moved rows, so nothing refused before stands where it was.
    if (!('text' in how)) edit.refused.clear();
    for (const key of edit.refused.keys()) {
      if (key === how.key || !fieldAt(key)) edit.refused.delete(key);
    }
    const isNew = steps.study !== study;
    study = steps.study;
    view = viewOf(study, at.shown);
    drawAll(how.waits);
    const words = typeof how.words === 'function' ? how.words(view) : how.words;
    const [stop] = edit.stops.length > stopped ? edit.stops : [];
    say(stop ? `${words} The simulator will not run the study like this: ${stop.said}` : words);
    if (isNew && typeof onChange === 'function') onChange(structuredClone(study.document));
  }
  function change(make, how) {
    attempt(() => steps.change(make, at.shown), how);
  }
  const undo = () =>
    steps.canUndo
      ? attempt(() => steps.undo(at.shown), { key: 'steps', words: 'Undone.' })
      : say('There is nothing to undo.');
  const redo = () =>
    steps.canRedo
      ? attempt(() => steps.redo(at.shown), { key: 'steps', words: 'Done again.' })
      : say('There is nothing to do again.');
  const restore = () =>
    attempt(() => steps.restore(at.shown), { key: 'steps', words: 'This is the file as opened.' });

  // A field gives its text when the reader leaves it, by Tab or by a press on
  // something else. What comes next, the focus or the click, must find the page
  // as it was, so the new drawing waits until that is done.
  let isPressed = false;
  let isWaiting = false;
  // The field whose text was refused as it was left, until what left it is over.
  let heldBy = null;
  const released = () => {
    win.setTimeout(() => {
      isPressed = false;
      heldBy = null;
      if (isWaiting && !destroyed) drawAll();
    });
  };
  function drawAll(waits = false) {
    if (waits) {
      isWaiting = true;
      if (!isPressed) released();
      return;
    }
    // What was typed meanwhile, in the next field, is kept.
    const how = { keep: isWaiting };
    isWaiting = false;
    const next = headOf();
    head.replaceWith(next);
    head = next;
    draw(how);
    drawSheet(how);
  }
  /** The browser's own question, while there is something to lose. */
  const ask = (event) => {
    if (steps.isSaved) return;
    event.preventDefault();
    // What browsers before 2023 go by.
    event.returnValue = true;
  };
  if (steps) {
    panel.addEventListener('pointerdown', () => {
      isPressed = true;
    });
    // A press that goes away from a text that was just refused, or saves without
    // it, does nothing but show why. The next one does what it says.
    const goesAway = (target) =>
      !sheet.contains(target) ||
      Boolean(target.closest('[data-place],[data-action=save],[data-action=copy]'));
    panel.addEventListener(
      'click',
      (event) => {
        const key = heldBy;
        heldBy = null;
        if (key === null || !goesAway(event.target)) return;
        event.preventDefault();
        event.stopPropagation();
        drawAll();
        fieldAt(key)?.focus({ preventScroll: true });
        inView();
      },
      true
    );
    const listeners = { pointerup: released, pointercancel: released, beforeunload: ask };
    for (const [name, listener] of Object.entries(listeners)) {
      win.addEventListener(name, listener);
      closing.push(() => win.removeEventListener(name, listener));
    }
    panel.addEventListener('keydown', (event) => {
      // A field that the browser fills in is a key with no name.
      const key = event.key?.toLowerCase();
      if (!(event.metaKey || event.ctrlKey) || event.altKey || !['z', 'y'].includes(key)) return;
      // Among the tables there is nothing to undo.
      if (runs?.made.contains(event.target)) return;
      // In a field with a text that is not used yet, undo is the browser's.
      const { type, value, defaultValue, dataset } = event.target;
      const refused = edit.refused.get(dataset.action?.replace(/^set:/, ''));
      if (type === 'text' && value !== (refused?.text ?? defaultValue)) return;
      event.preventDefault();
      if (key === 'y' || event.shiftKey) redo();
      else undo();
    });
  }

  /** What can be done with all of the changes, once there is one. */
  function drawFoot() {
    if (!steps && !runs) return;
    const giveBack = held(foot);
    foot.replaceChildren(...(steps ? stepParts() : []), ...(runs ? [runs.box] : []));
    runs?.draw();
    giveBack();
  }
  function stepParts() {
    // Always there, so that it moves nothing when the first change is made.
    panel.dataset.changed = String(steps.canUndo || steps.canRedo);
    // What is still in a field that is not on the page now.
    const unused = [...edit.refused].filter(([key, how]) => 'text' in how && !fieldAt(key));
    const status = el('p', 'st-saved', steps.isSaved ? 'Saved' : 'Not saved yet');
    if (steps.isOpened && steps.isSaved) status.textContent = 'As opened';
    status.dataset.saved = String(steps.isSaved);
    const step = (words, act, can, action, brief) => {
      const made = button('', brief ? undefined : words, act, action);
      if (brief) {
        made.append(el('span', 'st-long', words), el('span', 'st-brief', brief));
        made.setAttribute('aria-label', words);
      }
      // Not `disabled`, which would throw the focus out.
      made.setAttribute('aria-disabled', String(!can));
      return made;
    };
    return [
      status,
      step('Undo', undo, steps.canUndo, 'undo'),
      step('Redo', redo, steps.canRedo, 'redo'),
      step('Go back to the file as opened', restore, !steps.isOpened, 'restore', 'Start over'),
      button('sb-primary st-to-save', 'Save…', toSave, 'to-save'),
      ...refusalOf(tools(), 'steps'),
      ...unused.map(([, { text, said }]) =>
        el('p', 'st-refused', `Not used: “${nameSaid(text)}”. ${said}`)
      )
    ];
  }
  /** The tab that saves, where the study can be given its own id. */
  function toSave() {
    Object.assign(at, { tab: 'file', open: true });
    drawSheet();
    sheet.scrollTop = 0;
    const field = fieldAt('study_id');
    field?.focus({ preventScroll: true });
    // What is typed is the new id.
    field?.select();
    told();
  }

  function draw(how) {
    const giveBack = held(picture);
    width = Math.floor(picture.clientWidth) || DESKTOP;
    panel.dataset.size = width < PHONE ? 'phone' : 'wide';
    if (width < PHONE) {
      picture.replaceChildren(...phoneDrawing({ ...tools(), width, hatch: id('hatch') }));
    } else {
      const { upper, ground } = wideDrawing({ ...tools(), width, hatch: id('hatch') });
      const under = el('div', 'st-ground');
      under.append(...(at.shown ? [uncoverOf(tools()), ground] : [ground, coverOf(tools(), view)]));
      picture.replaceChildren(upper, under);
    }
    const credit = study.protocol && textOf(attributionOf(study.protocol));
    if (credit) picture.append(el('p', 'st-credit', credit));
    walkable();
    giveBack(how);
  }

  /** One stop for the Tab key in each section of the drawing; the arrow keys go from place to place. */
  function walkable() {
    for (const group of picture.querySelectorAll('.st-blueprint, .st-conduct, .st-findings')) {
      const places = [...group.querySelectorAll('.st-place')];
      const start = places.find((place) => place.dataset.place === at.place) ?? places[0];
      start?.setAttribute('tabindex', '0');
      group.onkeydown = (event) => {
        const from = places.indexOf(event.target);
        const to = places[from + ARROWS[event.key]];
        if (from < 0 || !ARROWS[event.key]) return;
        event.preventDefault();
        if (!to) return;
        event.target.setAttribute('tabindex', '-1');
        to.setAttribute('tabindex', '0');
        to.focus();
      };
    }
  }

  function drawSheet(how) {
    panel.dataset.open = String(at.open);
    const same = sheet.dataset.tab === at.tab && sheet.dataset.of === String(at.place);
    const scrolled = sheet.scrollTop;
    const giveBack = held(sheet);
    sheet.dataset.tab = at.tab;
    sheet.dataset.of = String(at.place);
    const total = view.counts.protocol + view.counts.conduct + view.counts.findings;
    const goesBack = tabs.contains(doc.activeElement);
    tabs.replaceChildren(
      ...TABS.map(([tab, words]) => {
        const made = el('button', 'st-tab', words);
        made.type = 'button';
        made.id = id(`tab-${tab}`);
        made.dataset.tab = tab;
        made.setAttribute('role', 'tab');
        made.setAttribute('aria-selected', String(at.tab === tab));
        made.setAttribute('aria-controls', sheet.id);
        made.tabIndex = at.tab === tab ? 0 : -1;
        if (tab === 'list' && total) {
          const count = el('span', 'st-count');
          count.append(icon('delta'), numberSaid(total));
          count.setAttribute('aria-label', `${numberSaid(total)} planned deviations`);
          made.append(count);
        }
        made.onclick = () => open(tab);
        return made;
      })
    );
    sheet.setAttribute('aria-labelledby', id(`tab-${at.tab}`));
    sheet.replaceChildren(...sheetParts());
    sheet.scrollTop = same ? scrolled : 0;
    giveBack(how);
    drawFoot();
    if (goesBack) tabs.querySelector('[aria-selected=true]').focus({ preventScroll: true });
  }

  function sheetParts() {
    const with_ = { ...tools(), width: Math.floor(sheet.clientWidth) - 32, open };
    if (at.tab === 'place') return placeTab(with_, at.place);
    if (at.tab === 'list') {
      return listTab(with_, at, (change) => {
        Object.assign(at, change);
        drawSheet();
      });
    }
    return fileTab(with_, study, {
      copy: async () => {
        try {
          await doc.defaultView.navigator.clipboard.writeText(fileText(study));
          return 'The file is copied. It names the planted problems.';
        } catch {
          return `The browser did not allow copying.${save ? ' Save the file instead.' : ''}`;
        }
      },
      keep: () => {
        if (!save)
          return `${LOCKED} Copy gives its text.${steps ? ' It still counts as not saved.' : ''}`;
        save('study.yaml', fileText(study), 'application/yaml');
        if (!steps) return '';
        steps.save();
        drawSheet();
        say(`Saved as study.yaml, with the id ${nameSaid(study.document.id)}.`);
        return '';
      }
    });
  }

  tabs.onkeydown = (event) => {
    const now = TABS.findIndex(([tab]) => tab === at.tab);
    const last = TABS.length - 1;
    const to = {
      ArrowRight: now === last ? 0 : now + 1,
      ArrowLeft: now ? now - 1 : last,
      Home: 0,
      End: last
    }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    Object.assign(at, { tab: TABS[to][0], open: true });
    drawSheet();
    told();
  };
  panel.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || runs?.made.contains(event.target)) return;
    if (isFolding()) fold();
    else if (side.contains(event.target)) placeOf(at.place)?.focus();
  });

  function headOf() {
    const head = el('div', 'st-head');
    const words = el('div', 'st-name');
    const seed = view.seed && `seed ${view.seed}`;
    const facts = [view.title, 'simulated', seed, !steps && 'read only'].filter(Boolean);
    words.append(el('h2', '', 'Study settings'), el('p', 'sb-soft', facts.join(' · ')));
    const legend = el('ul', 'st-legend');
    legend.setAttribute('aria-label', 'Where a value comes from');
    for (const [mark, words, brief = words] of [
      ['lock', 'From the protocol'],
      ['', 'The simulator’s default', 'Default'],
      ['delta', 'Planned deviation']
    ]) {
      const item = el('li');
      const key = el('span', `st-key st-key-${mark || 'default'}`);
      if (mark) key.append(icon(mark));
      item.append(key, el('span', 'st-long', words), el('span', 'st-brief', brief));
      legend.append(item);
    }
    const jump = el('nav', 'st-jump');
    jump.setAttribute('aria-label', 'Sections of the drawing');
    for (const { id: section, number, title } of SECTIONS) {
      const count = view.counts[section];
      const made = el('button', `st-${section}-ground`, `${number} ${title}`);
      made.type = 'button';
      if (section === 'protocol' && view.protocol && !count) made.append(icon('lock'));
      else if (count) made.append(icon('delta'), numberSaid(count));
      made.onclick = () =>
        picture.querySelector(`.st-part-${section}`)?.scrollIntoView({ block: 'start' });
      jump.append(made);
    }
    head.append(words, legend, jump);
    return head;
  }

  draw();
  drawSheet();
  const { ResizeObserver: Observer } = doc.defaultView ?? {};
  if (Observer) {
    const observer = new Observer(() => {
      if (Math.floor(picture.clientWidth) === width || !picture.clientWidth) return;
      draw({ keep: true });
      drawSheet({ keep: true });
    });
    observer.observe(picture);
    closing.push(() => observer.disconnect());
  }

  return {
    /** What is on the page, whether a change is not saved, and how a run stands. It never names what is covered. */
    state,
    /** Empty the element, and end a run. */
    destroy
  };
}
