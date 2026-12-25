// The pieces that the side sheet and the drawing on a phone are both made of.

import { SECTIONS, numberSaid } from './words.js';
import { refusalOf } from './controls.js';
import { backKey, goBack } from './editing.js';
import { deviationsSaid, plantedSaid, protocolSaid } from './reading.js';
import { svgOf } from './svg.js';

/** The marks as a picture in a line of text; what they mean is said beside them. */
export function iconOf(doc) {
  const { make, mark } = svgOf(doc);
  return (name) =>
    make('svg', { viewBox: '0 0 12 12', class: 'st-icon', 'aria-hidden': 'true' }, [
      mark(name, 0, 0)
    ]);
}

/**
 * A line of a list that opens a place: its mark, what it is, and under it
 * what it was or where it comes from.
 */
export function rowOf({ el, icon, press }, { mark, title, now = '', was, place }) {
  const row = el('button', 'st-item');
  row.type = 'button';
  row.dataset.place = place;
  if (mark) row.append(icon(mark));
  if (mark === 'delta') row.append(el('span', 'st-hidden', 'Planned deviation: '));
  row.append(el('span', 'st-item-title', title));
  if (now) row.append(el('span', 'st-item-was', now));
  if (was) row.append(el('span', 'st-item-was', was));
  row.onclick = (event) => press(place, event.detail === 0);
  return row;
}

/** The most reasons why a study will not run that are told at once. */
const STOPS = 3;
/** What sim.data would say instead of running the study as it is: of all of it, or of what is asked for. */
export function stopsSaid({ el, edit }, wanted = () => true) {
  const found = edit.stops.filter(wanted);
  if (!found.length) return [];
  const box = el('div', 'st-warning');
  box.append(
    el('p', 'st-has', 'The simulator will not run this study as it is.'),
    ...found.slice(0, STOPS).map(({ said }) => el('p', '', said))
  );
  if (found.length > STOPS)
    box.append(el('p', '', `And ${numberSaid(found.length - STOPS)} more.`));
  return [box];
}

/** A deviation as a line of a list, and where it can be changed the way back beside it. */
export function deviationRow(tools, one) {
  const row = rowOf(tools, { ...one, mark: 'delta' });
  if (!tools.edit) return row;
  const line = tools.el('div', 'st-line-back');
  line.append(row, goBack(tools, one), ...refusalOf(tools, backKey(one)));
  return line;
}

/** What stands at the right of a section's name. */
export function statusOf({ el, icon }, view, section) {
  const count = view.counts[section];
  const status = el('span', 'st-status');
  if (section === 'findings' && !view.shown) return status;
  if (count) status.classList.add('st-has');
  const plain = section === 'protocol' && !count;
  if (plain && view.protocol) status.append(icon('lock'));
  if (count) status.append(icon('delta'));
  status.append(plain ? protocolSaid(view).status : deviationsSaid(count));
  return status;
}

/** What a section is, under its name. */
export const saysOf = (view, id) =>
  id === 'protocol' ? protocolSaid(view).says : SECTIONS.find((section) => section.id === id).says;

/** A section's name with its number, as a heading. */
export function sectionHead({ el, icon }, view, id, level) {
  const { number, title } = SECTIONS.find((section) => section.id === id);
  const head = el('div', `st-section st-${id}-ground`);
  const name = el(level, 'st-section-name');
  name.append(el('span', 'st-number-box', String(number)), title);
  head.append(name, statusOf({ el, icon }, view, id));
  return head;
}

/** The count and the one button, while the planted problems are covered. */
export function coverOf({ el, button, cover }, view) {
  const box = el('div', 'st-cover');
  const show = button('sb-primary', 'Show', () => cover(true), 'show');
  show.setAttribute('aria-label', 'Show the planted problems');
  const words = el('div');
  words.append(
    el('p', 'st-cover-count', plantedSaid(view.counts.findings)),
    // The same in every study, so it tells nothing of this one.
    el('p', 'sb-soft', 'The simulator’s own defaults are not counted.')
  );
  box.append(words, show);
  return box;
}

/** The way back, once they are open. */
export const uncoverOf = ({ button, cover }) =>
  button('st-again', 'Cover again', () => cover(false), 'cover');
