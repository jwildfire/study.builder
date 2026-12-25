// The drawing on a phone: the stream of people, and around it every place as a
// tile or a line as wide as the screen.

import { coverOf, deviationRow, rowOf, saysOf, sectionHead, uncoverOf } from './parts.js';
import { phoneStream } from './picture.js';
import { isThere, markOf, summaryOf } from './summary.js';
import { PLACES, SECTIONS, numberSaid, some } from './words.js';

/** The most planned deviations shown in one section; the list has the rest. */
const MOST = 40;

const placesIn = (view, section) =>
  Object.keys(PLACES).filter((id) => PLACES[id].section === section && isThere(view, id));

/** The first words of a protocol tile, and what is under them. */
function tileSaid(view, id) {
  const [first, ...rest] = summaryOf(view, id).split(/, |: /);
  if (id === 'done') {
    const { checks, scores } = view.plan;
    return ['At each visit', `${some(checks.length + scores.length, 'kind')} of checks`];
  }
  if (id === 'amendments') return ['Protocol amendments', 'Switched off'];
  if (id === 'planned') {
    const { planned } = view.people;
    return planned ? [`${numberSaid(planned)} people`, 'planned to enroll'] : [first, 'to enroll'];
  }
  return [first, rest.join(', ')];
}

function protocolTiles({ el, icon, press, selected }, view) {
  const tiles = el('div', 'st-tiles');
  const order = ['planned', 'arms', 'visits', 'done', 'criteria', 'record', 'amendments'];
  for (const id of order.filter((one) => isThere(view, one))) {
    const [title, more] = tileSaid(view, id);
    const tile = el('button', `st-tile${id === 'amendments' ? ' st-off' : ''}`);
    tile.type = 'button';
    tile.dataset.place = id;
    if (selected === id) tile.setAttribute('aria-current', 'true');
    tile.append(el('b', '', title), el('span', '', more));
    const mark = id !== 'amendments' && markOf(view, id);
    if (mark) tile.append(icon(mark));
    tile.onclick = (event) => press(id, event.detail === 0);
    tiles.append(tile);
  }
  return tiles;
}

/** The planned deviations of a section, as many as there is room for. */
function ownRows(tools, view, section) {
  const own = view.deviations.filter((one) => one.section === section);
  const rows = own.slice(0, MOST).map((one) => deviationRow(tools, one));
  if (own.length > MOST) {
    const more = `${numberSaid(own.length - MOST)} more are in the list.`;
    rows.push(tools.el('p', 'st-between', more));
  }
  return rows;
}

/** The places of a section: what is set on purpose, then the rest. */
function rows(tools, view, section) {
  const own = ownRows(tools, view, section);
  const known = new Set(view.deviations.map((one) => one.place));
  const rest = placesIn(view, section).filter(
    (id) => !known.has(id) && (tools.edit || id !== 'onesite')
  );
  if (own.length && rest.length) own.push(tools.el('p', 'st-between', 'The rest'));
  return [
    ...own,
    ...rest.map((id) =>
      rowOf(tools, { title: PLACES[id].title, was: `${summaryOf(view, id)}.`, place: id })
    )
  ];
}

/**
 * @param {Object} tools The makers, with `view`, `width`, `selected`, `press` and `cover`.
 * @returns {Element[]} The three sections, in order.
 */
export function phoneDrawing(tools) {
  const { el, view } = tools;
  return SECTIONS.map(({ id, title }) => {
    const box = el('section', `st-part st-part-${id}`);
    box.setAttribute('aria-label', title);
    box.append(sectionHead(tools, view, id, 'h3'), el('p', 'st-says', saysOf(view, id)));
    if (id === 'protocol') box.append(protocolTiles(tools, view), ...ownRows(tools, view, id));
    else if (id === 'conduct') box.append(phoneStream(tools), ...rows(tools, view, id));
    else if (view.shown) {
      box.append(uncoverOf(tools), ...rows(tools, view, id));
    } else box.append(coverOf(tools, view));
    return box;
  });
}
