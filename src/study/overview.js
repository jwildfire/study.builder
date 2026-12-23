// The study at a glance: counts, where to go next, where its sites and
// participants are, and what each layer holds.

import { CAVEATS } from '../engine/core.js';
import { growthOf, overviewOf } from '../engine/overview.js';
import { scrolling } from './scroll.js';

/**
 * The study at a glance, for the viewer's first view.
 * @param {{el: Function, button?: Function}} dom The makers of elements.
 * @param {Object} study The study, or one of its snapshots, to count.
 * @param {Element} box Where to draw.
 * @param {Object} [whole] The study the snapshot is of, for how it grew.
 * @param {{next?: Array<{view: string, title: string, line: string}>, show?: (view: string) => void, open?: (table: string) => void, top?: (box: Element, study: Object) => (void|Function)}} [go] Where the reader can go from here: `next`, a card for each place, which `show` opens; `open`, which shows a table, for the layers' names; and `top`, the page's own part drawn above the counts.
 * @returns {?Function} What `top` returned to stop its part, when it returned a function.
 */
export function overview({ el, button }, study, box, whole = study, go = {}) {
  const { next = [], show = null, open = null, top = null } = go;
  const about = overviewOf(study);
  // The page's own part, when it gave one: drawn first. A failure in it says
  // so in its place, and leaves the rest of the overview standing.
  let stop = null;
  if (typeof top === 'function') {
    const slot = el('div', 'sb-host-top');
    box.append(slot);
    try {
      const given = top(slot, study);
      if (typeof given === 'function') stop = given;
    } catch (error) {
      slot.replaceChildren(
        el(
          'p',
          'sb-note',
          `The page’s own part of the Overview did not draw.${error && error.message ? ` ${error.message}` : ''}`
        )
      );
      slot.dataset.failed = 'true';
      const log = box.ownerDocument.defaultView?.console;
      if (log) log.error('study.builder: overviewTop failed.', error);
    }
  }
  const tiles = el('ul', 'sb-tiles');
  for (const one of about.counts) {
    const tile = el('li', 'sb-tile');
    tile.append(
      el('span', 'sb-tile-value', Number(one.value).toLocaleString('en-US')),
      el('span', 'sb-tile-label', one.label)
    );
    if (one.note) tile.append(el('span', 'sb-soft', one.note));
    tiles.append(tile);
  }
  box.append(tiles);

  // Where to go from here: a card for each part of the study it has.
  if (next.length && typeof show === 'function') {
    const places = el('div', 'sb-next');
    const cards = el('div', 'sb-next-cards');
    for (const place of next) {
      const card = el('button', 'sb-next-card');
      card.type = 'button';
      card.dataset.action = 'next';
      card.dataset.view = place.view;
      card.append(el('span', 'sb-next-title', place.title), el('span', 'sb-next-line', place.line));
      card.onclick = () => show(place.view);
      cards.append(card);
    }
    places.append(el('h4', null, 'Where next'), cards);
    box.append(places);
  }

  // A table with a title; the columns named in `numbers` hold numbers, and
  // are set to the right. A cell is text, or an element.
  const table = (title, header, rows, numbers = []) => {
    const wrap = scrolling(el('div', 'sb-over'), title);
    const grid = el('table', 'sb-table');
    const head = el('tr');
    header.forEach((name, index) => {
      head.append(el('th', numbers.includes(index) ? 'sb-num' : null, name));
    });
    const top = el('thead');
    top.append(head);
    const body = el('tbody');
    for (const row of rows) {
      const made = el('tr');
      row.forEach((value, index) => {
        const cell = el('td', numbers.includes(index) ? 'sb-num' : null);
        cell.append(value);
        made.append(cell);
      });
      body.append(made);
    }
    grid.append(top, body);
    wrap.append(el('h4', null, title), grid);
    return wrap;
  };
  // A layer's name opens its first table, when the page can open one.
  const layerName = (row) => {
    const layer = (study.layers || []).find((one) => one.id === row.id);
    const first = layer && layer.tables[0];
    if (typeof open !== 'function' || typeof button !== 'function' || !first) return row.label;
    const link = button('sb-link', row.label, () => open(`${layer.id}:${first.id}`), 'layer');
    link.dataset.layer = row.id;
    link.title = `Open the ${row.label} layer’s tables`;
    return link;
  };
  const lower = el('div', 'sb-over-lower');
  lower.append(
    table(
      'Sites and participants by country',
      ['Country', 'Sites', 'Participants'],
      about.countries.map((row) => [row.country, String(row.sites), String(row.participants)]),
      [1, 2]
    ),
    table(
      'What each layer holds',
      ['Layer', 'Tables', 'Rows'],
      about.layers.map((row) => [
        layerName(row),
        String(row.tables),
        row.rows.toLocaleString('en-US')
      ]),
      [1, 2]
    )
  );
  const number = (value) => (value === null ? '' : Number(value).toLocaleString('en-US'));
  const growth = growthOf(whole);
  if (growth.length) {
    const grew = table(
      'How the study grew, snapshot by snapshot',
      ['Snapshot', 'Date', 'Participants', 'Sites', 'Visits', 'Adverse events'],
      growth.map((row) => [
        `${row.number} of ${growth.length}`,
        row.date,
        ...(row.problem
          ? ['Not built', '', '', '']
          : [row.participants, row.sites, row.visits, row.events].map(number))
      ]),
      [2, 3, 4, 5]
    );
    grew.classList.add('sb-growth');
    [...grew.querySelectorAll('tbody tr')].forEach((line, index) => {
      line.dataset.snapshot = growth[index].date;
      if (growth[index].date === study.snapshotDate) line.setAttribute('aria-current', 'true');
    });
    lower.append(grew);
  }
  const notes = el('details', 'sb-caveats');
  notes.append(el('summary', null, 'What a study built here is, and is not'));
  const lines = el('ul');
  for (const line of [...CAVEATS, ...study.notes]) lines.append(el('li', null, line));
  notes.append(lines);
  box.append(lower, notes);
  return stop;
}
