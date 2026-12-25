// The fields of the panel. A field holds a text; what the reader typed goes to
// sim.data as a number where it is one and as it stands where it is not, so
// that sim.data's sentence says what is wrong with it.

import { said } from './words.js';

const TYPES = {
  integer: 'number',
  INTEGER: 'number',
  number: 'number',
  DOUBLE: 'number',
  date: 'date',
  DATE: 'date',
  BOOLEAN: 'switch'
};
const isWhole = ({ type }) => /^integer$/i.test(type);
const rounded = (value) => Number(value.toPrecision(15));
/** A share is typed in percent. */
const scaleOf = ({ unit }) => (unit === 'share' ? 100 : 1);

/** A value as its field shows it. */
export const shownIn = (about, value) =>
  value === null || value === undefined
    ? ''
    : String(typeof value === 'number' ? rounded(value * scaleOf(about)) : value);

/** A number as people type one: not `0x10`, which a program takes for 16. */
const NUMBER = /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i;

/** A text of a field as the study file takes it. An empty one is nothing. */
export function typedIn(about, text) {
  if (TYPES[about.type] !== 'number') return text;
  let plain = text.trim().replace(/^−/, '-');
  // Anywhere else 5% is not 5.
  if (about.unit === 'share') plain = plain.replace(/\s*%$/, '');
  return NUMBER.test(plain) ? rounded(Number(plain) / scaleOf(about)) : text;
}

/** What − and + go by at a value: 1, or 10 from 100 up; a tenth where that is too much. `step` is a field's own. */
function stepOf(about, value) {
  const shown = Math.abs(value * scaleOf(about));
  if (shown >= 100) return 10;
  if (about.step) return about.step;
  return isWhole(about) || shown >= (about.unit === 'share' ? 1 : 10) ? 1 : 0.1;
}

/** One step up or down, no further than sim.data's own limit. At the limit it goes past it, to be told. */
export function steppedFrom(about, value, by) {
  const scale = scaleOf(about);
  // Just past the value on the way there, so that 100 goes down by 1 and up by 10.
  const step = stepOf(about, value + by * 1e-9);
  const to = rounded((rounded(value * scale) + by * step) / scale);
  const { min = -Infinity, max = Infinity } = about;
  const within = Math.min(max, Math.max(min, to));
  return within === value ? to : within;
}

/** Under a field or a row: why what was asked of it is not done, and what may help. */
export function refusalOf({ el, button, edit }, key, id = '') {
  const refused = edit.refused.get(key);
  if (!refused) return [];
  const words = el('p', 'st-refused', refused.said);
  if (id) words.id = id;
  const again = 'Show them and try again';
  return refused.again ? [words, button('', again, refused.again, 'show-again')] : [words];
}

/**
 * A field with its label, its unit and the sentence of a value that was refused.
 * @param {Object} tools The makers, with `edit`.
 * @param {Object} given
 * @param {string} given.key What the field is for; the same in every drawing of it.
 * @param {string} given.label Its label.
 * @param {string} [given.hint] More about it, under the field.
 * @param {Object} given.about The setting or column: `type`, `unit`, `min`, `max`, `step`.
 * @param {*} given.value What the study has now.
 * @param {?Array} [given.choices] What it may be.
 * @param {(choice: *) => string} [given.worded] A choice in words.
 * @param {*} [given.usual] What an empty field counts as, to step from.
 * @param {boolean} [given.canBeEmpty] Whether nothing is a choice.
 * @param {string} [given.level] The element of the label's heading.
 * @param {boolean} [given.steps] Whether a number has − and +.
 * @param {(value: *, how: Object) => void} given.set Takes the new value. `how.waits` says the reader is on the way to something else.
 * @returns {Element} The field.
 */
export function fieldOf(tools, given) {
  const { el, button, edit } = tools;
  const { key, label, about, value, choices = null, usual = 0, set } = given;
  const { worded = (one) => said(about, one), canBeEmpty = false, level = 'div', hint } = given;
  const kind = choices ? 'choice' : (TYPES[about.type] ?? 'text');
  const hasSteps = kind === 'number' && given.steps !== false;
  const refused = edit.refused.get(key);
  // What was refused stays in its field.
  const now = refused && 'text' in refused ? refused.text : value;
  const id = edit.id(`field:${key}`);

  const box = el('div', 'st-field');
  const head = el(level, 'st-field-name');
  const name = el('label', '', label);
  name.htmlFor = id;
  head.append(name);
  const line = el('div', 'st-control');
  const input = el(kind === 'choice' ? 'select' : 'input');
  input.id = id;
  input.dataset.action = `set:${key}`;
  // A text is sent once: leaving the field, or its taking away, sends nothing more.
  let sent = null;
  const send = (text, how = {}) => {
    sent = text;
    set(typedIn(about, text), { key, text, ...how });
  };
  const step = (by) => {
    const from = typedIn(about, input.value);
    const to = steppedFrom(about, typeof from === 'number' ? from : (value ?? usual), by);
    input.value = shownIn(about, to);
    send(input.value);
  };

  if (kind === 'choice') {
    const known = value === null || choices.includes(value) ? choices : [value, ...choices];
    const listed = canBeEmpty || value === null ? [null, ...known] : known;
    const choose = (one) => set(one, { key, text: one });
    for (const one of listed) {
      const option = el('option', '', one === null ? (given.none ?? 'none') : worded(one));
      // By its place: a name of a file may be any text.
      option.value = String(listed.indexOf(one));
      option.selected = one === now;
      input.append(option);
    }
    input.onchange = () => choose(listed[Number(input.value)]);
  } else if (kind === 'switch') {
    input.type = 'checkbox';
    input.setAttribute('role', 'switch');
    input.checked = now === true;
    input.onchange = () => set(input.checked, { key, text: input.checked });
  } else {
    input.type = kind === 'date' ? 'date' : 'text';
    if (kind === 'number') input.inputMode = 'decimal';
    if (kind === 'date') [input.min, input.max] = [about.min ?? '', about.max ?? ''];
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.defaultValue = shownIn(about, value);
    if (refused) input.value = now;
    const isNew = () => input.value !== (sent ?? (refused ? now : input.defaultValue));
    let typing = false;
    input.onkeydown = (event) => {
      typing = event.key !== 'Enter';
      const by = { ArrowUp: 1, ArrowDown: -1 }[event.key];
      if (hasSteps && by) {
        event.preventDefault();
        step(by);
        return;
      }
      if (event.key === 'Enter' && (isNew() || refused)) send(input.value);
    };
    // A date is typed part by part, and each part is a change: it waits for the end.
    input.onchange = () => {
      if (isNew() && !(kind === 'date' && typing)) send(input.value, { waits: true });
    };
    input.onblur = () => {
      if (kind === 'date' && typing && isNew()) send(input.value, { waits: true });
    };
  }
  line.append(input);
  if (hasSteps) {
    // By the keyboard the arrow keys do it, so that a table is not three stops for each number.
    input.setAttribute('aria-keyshortcuts', 'ArrowUp ArrowDown');
    const stepper = (sign, words, by, action) => {
      const made = button('st-step', sign, () => step(by), `${action}:${key}`);
      made.setAttribute('aria-label', `${words}: ${label}`);
      made.tabIndex = -1;
      return made;
    };
    line.prepend(stepper('−', 'Less', -1, 'less'));
    line.append(stepper('+', 'More', 1, 'more'));
  }
  const described = [];
  const beside = (kind_, words) => {
    const made = el(kind_ === 'unit' ? 'span' : 'p', `st-${kind_}`, words);
    made.id = `${id}-${kind_}`;
    described.push(made.id);
    return made;
  };
  const unit = about.unit === 'share' ? '%' : about.unit;
  if (unit && kind === 'number') line.append(beside('unit', unit));
  box.append(head, line);
  if (hint) box.append(beside('hint', hint));
  if (refused) {
    input.setAttribute('aria-invalid', 'true');
    described.unshift(`${id}-refused`);
    box.append(...refusalOf(tools, key, described[0]));
  }
  if (described.length) input.setAttribute('aria-describedby', described.join(' '));
  return box;
}
