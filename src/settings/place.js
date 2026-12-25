// "This place": what a pressed part of the drawing is, its settings, where
// each value comes from and what it was before.

import {
  goBack,
  goBackOf,
  isLocked,
  rowsEditor,
  settingField,
  siteChooser,
  siteEditor
} from './editing.js';
import { refusalOf } from './controls.js';
import { visitDrawing } from './picture.js';
import { deviationRow, stopsSaid } from './parts.js';
import { columnsOf, sourceSaid } from './reading.js';
import { enrolledSaid, plainSite } from './summary.js';
import {
  PLACES,
  SECTIONS,
  directionSaid,
  nameSaid,
  numberSaid,
  said,
  siteSaid,
  some,
  textOf,
  valueSaid
} from './words.js';

/** The most rows of a table that are shown. */
const ROWS = 60;
/** The most changes of a table that are told one by one. */
const CHANGES = 5;
/** Up to so many rows, a table of many columns is a list: it has the width for every name. */
const FEW = 2;

/** A setting's or a table's place in the panel, when it has one of its own. */
const settingOf = (view, place) => view.named[place.replace(/^setting:/, '')];

/** What a place is called, in which section, and what it says of itself. */
function aboutPlace(view, place) {
  if (place.startsWith('site:')) {
    const site = place.slice(5);
    if (site === 'more') {
      return {
        section: 'findings',
        title: 'More sites',
        lead: 'The drawing has room for some of the sites. Those with a problem come first.'
      };
    }
    const none = Number(site) > view.named.n_sites.value;
    const lead = `This study has ${some(view.named.n_sites.value, 'site')}, so there is no site ${site} to show this.`;
    return { section: 'findings', title: `Site ${site}`, lead: none ? lead : '' };
  }
  if (PLACES[place]) return PLACES[place];
  const row = settingOf(view, place);
  return { section: row.section, title: row.label ?? row.name, lead: '', settings: [row.name] };
}

/** A line with the way back at its end, and why it was refused. */
function withBack(tools, line, back) {
  if (!back) return [line];
  line.append(back);
  return [line, ...refusalOf(tools, back.dataset.action)];
}

function source(tools, row, place) {
  const { el, icon, view } = tools;
  const deviates = view.bySetting.get(row.name) ?? [];
  const mark = deviates.length ? 'delta' : row.from === 'protocol' ? 'lock' : '';
  const line = el('p', `st-source${mark ? ` st-from-${mark}` : ''}`);
  if (mark) line.append(icon(mark));
  const words = el('span', '', deviates.length ? 'Planned deviation. ' : sourceSaid(row));
  if (row.kind === 'setting' && deviates.length) {
    words.append([deviates[0].was, deviates[0].now].filter(Boolean).join(' '));
  } else {
    for (const { title, now, was } of deviates.slice(0, CHANGES)) {
      words.append(el('span', 'st-change', `${title}. ${was || now}`));
    }
    if (deviates.length > CHANGES) {
      const more = `${numberSaid(deviates.length - CHANGES)} more are in the list.`;
      words.append(el('span', 'st-change', more));
    }
  }
  line.append(words);
  return withBack(tools, line, goBackOf(tools, row, place));
}

/** A table of settings, with sim.data's own names for its columns. */
function rowsTable({ el }, row) {
  const columns = columnsOf(row).filter(({ name }) => row.rows.some((one) => one[name] !== null));
  if (row.rows.length <= FEW && columns.length > 3) {
    return row.rows.map((one) => {
      const list = el('dl', 'st-facts');
      for (const column of columns.filter(({ name }) => one[name] !== null)) {
        list.append(
          el('dt', '', column.label ?? column.name),
          el('dd', '', said(column, one[column.name]))
        );
      }
      return list;
    });
  }
  const box = el('div', 'st-table');
  const table = el('table');
  const head = el('tr');
  for (const column of columns) {
    const cell = el('th', '', column.label ?? column.name);
    cell.scope = 'col';
    head.append(cell);
  }
  table.append(el('thead'), el('tbody'));
  table.tHead.append(head);
  for (const one of row.rows.slice(0, ROWS)) {
    const line = el('tr');
    for (const column of columns) {
      const value = one[column.name];
      line.append(el('td', '', value === null ? '' : said(column, value)));
    }
    table.tBodies[0].append(line);
  }
  box.append(table);
  if (columns.length <= 4) return [box];
  // It scrolls sideways: by the keyboard too, and said.
  box.tabIndex = 0;
  box.setAttribute('role', 'region');
  box.setAttribute('aria-label', `${row.label ?? row.name}, as a table`);
  return [el('p', 'sb-soft', 'More columns stand to the right.'), box];
}

function settingBlock(tools, row, place) {
  const { el } = tools;
  const block = el('section', 'st-setting');
  const locked = isLocked(tools, row);
  if (locked || row.kind === 'table') block.append(el('h4', '', row.label ?? row.name));
  if (locked) block.append(el('p', 'st-value', valueSaid(row)));
  else if (row.kind === 'setting') block.append(settingField(tools, row));
  block.append(...source(tools, row, place));
  if (!locked && row.kind === 'table') block.append(...rowsEditor(tools, row, place));
  if (locked && row.rows?.length) block.append(...rowsTable(tools, row));
  if (locked && row.rows?.length > ROWS) {
    block.append(el('p', 'sb-soft', `The first ${ROWS} are shown. The file has them all.`));
  }
  const name = el('p', row.description || !tools.edit ? '' : 'sb-soft', 'Its name in the file: ');
  name.append(el('code', '', row.name));
  // sim.data says what a setting does, and not what a table does.
  if (!row.description && tools.edit) block.append(name);
  else {
    const more = el('details');
    more.append(el('summary', '', 'What the simulator does with it'));
    if (row.description) more.append(el('p', '', row.description));
    more.append(name);
    block.append(more);
  }
  return block;
}

function criteriaLists({ el, view }) {
  const { inclusion, exclusion, age } = view.criteria;
  const list = (title, texts) => {
    if (!texts.length) return [];
    const items = el('ol', 'st-criteria');
    for (const text of texts) items.append(el('li', '', textOf(text)));
    return [el('h4', '', `${title} (${texts.length})`), items];
  };
  return [
    ...(age ? [el('p', '', `Planned age: ${age}.`)] : []),
    ...list('To take part', inclusion),
    ...list('Reasons to stay out', exclusion)
  ];
}

/** One site: every way it can differ, with what an ordinary site has. */
function siteBlock(tools, site) {
  const { el, icon, view, edit } = tools;
  const table = view.named.site_traits;
  const [key, ...columns] = columnsOf(table);
  const rows = table.rows.filter((row) => String(row[key.name]) === site);
  const deviation = view.sites.get(Number(site));
  // Set to be like the others, and so not one that the simulator may pick.
  const { outliers } = view.named;
  const isKept = !deviation && rows.length > 0 && outliers.value !== 'none';
  const isSet = deviation || isKept;
  const line = el('p', `st-source${isSet ? ' st-from-delta' : ''}`);
  if (isSet) line.append(icon('delta'));
  let words = plainSite(view, Number(site));
  if (isKept) {
    words = `Like the others, and the simulator does not pick it. Planned deviation, counted with “${outliers.label}”.`;
  } else if (deviation) {
    const says = edit ? `${siteSaid(Number(site), deviation.factors)} ` : '';
    words = `${says}Planned deviation. ${deviation.was} One site counts once.`;
  }
  line.append(el('span', '', words));
  if (edit) {
    const { backs, planted } = deviation ?? {
      backs: [{ name: table.name, about: Number(site) }],
      planted: true
    };
    const back = rows.length > 0 && goBack(tools, { backs, planted });
    const isThere = Number(site) <= view.named.n_sites.value;
    return [...withBack(tools, line, back), ...(isThere ? siteEditor(tools, Number(site)) : [])];
  }
  const list = el('dl', 'st-facts');
  for (const column of columns) {
    const values = rows.map((row) => row[column.name]).filter((value) => value !== null);
    const usual = column.unit === 'times' ? '×1, as every site' : 'none';
    const value = el(
      'dd',
      '',
      values.length ? values.map((one) => said(column, one)).join(', ') : usual
    );
    if (values.some((one) => one !== 1)) value.className = 'st-has';
    list.append(el('dt', '', column.label ?? column.name), value);
  }
  const parts = [line, list];
  if (outliers.value !== 'none' && !isSet) {
    parts.push(
      el('p', '', 'The simulator picks some sites when it runs. The file does not name them.')
    );
  }
  return parts;
}

function siteRows(tools) {
  const { el, view, edit } = tools;
  const planted = view.deviations.filter((one) => one.factors);
  const chooser = edit ? [siteChooser(tools)] : [];
  if (!planted.length) {
    return [...chooser, el('p', '', 'No site is set to differ from the others.')];
  }
  return [
    ...chooser,
    el('h4', '', `Sites with a problem (${numberSaid(planted.length)})`),
    ...planted.slice(0, ROWS).map((one) => deviationRow(tools, one)),
    ...(planted.length > ROWS
      ? [el('p', 'sb-soft', `The first ${ROWS} are shown. The list has them all.`)]
      : [])
  ];
}

/**
 * The side sheet's first tab.
 * @param {Object} tools The makers, with `view`, `width` (the sheet's, in pixels), `press` and `open` (opens another tab).
 * @param {?string} place The place that was pressed.
 * @returns {Element[]} What it says.
 */
export function placeTab(tools, place) {
  const { el, button, view, width, open, edit } = tools;
  if (!place) {
    return [
      titled(el, 'Press a place in the drawing'),
      el(
        'p',
        '',
        edit
          ? `It says what a setting is, where its value comes from and what it was before, and lets you change it.${view.protocol ? ' The protocol is locked.' : ''}`
          : 'It says what a setting is, where its value comes from and what it was before. Nothing can be changed here yet.'
      ),
      el('p', '', 'Prefer words? The list holds the same settings.'),
      button('', 'Open the list', () => open('list'), 'open-list')
    ];
  }
  const { section, title, lead: words, settings = [] } = aboutPlace(view, place);
  const [score] = place === 'score' && edit ? view.plan.scores.filter((one) => one.made) : [];
  const higher = score && directionSaid(score.name);
  const lead = higher ? `${words} On ${nameSaid(score.name)}, ${higher}.` : words;
  const { number, title: name } = SECTIONS.find((one) => one.id === section);
  const crumb = el('p', 'st-crumb');
  crumb.append(el('span', `st-number-box st-${section}-ground`, String(number)), name);
  const parts = [crumb, titled(el, title)];
  if (lead) parts.push(el('p', '', lead));
  if (edit) {
    const isHere = (name) => /^(site:|sites$|onesite$)/.test(place) && name === 'site_traits';
    const open = settings.filter((name) => view.named[name] && !isLocked(tools, view.named[name]));
    parts.push(
      ...stopsSaid(tools, ({ about }) => about.some((name) => isHere(name) || open.includes(name)))
    );
  }
  if (edit && view.protocol && section === 'protocol') {
    const locked = el('p', 'st-source st-from-lock');
    locked.append(
      tools.icon('lock'),
      el('span', '', 'The protocol is locked. It cannot be changed here.')
    );
    parts.push(locked);
  }
  if (edit && place === 'screened' && view.people.short) {
    const { planned } = view.people;
    const words = `${enrolledSaid(view)} of the ${numberSaid(planned)} planned. Screen more people to reach the plan.`;
    parts.push(el('p', 'st-warning', words));
  }
  if (place === 'visits' || place === 'done') {
    parts.push(visitDrawing({ doc: tools.doc, view, width: Math.max(280, width) }));
  }
  if (place === 'criteria') parts.push(...criteriaLists(tools));
  if (['site:more', 'onesite'].includes(place)) parts.push(...siteRows(tools));
  else if (place.startsWith('site:')) parts.push(...siteBlock(tools, place.slice(5)));
  if (place === 'sites' && view.shown) parts.push(...siteRows(tools));
  for (const setting of settings) {
    // What is covered is not in the view.
    if (view.named[setting] && (edit || !elsewhere(view, place, setting))) {
      parts.push(settingBlock(tools, view.named[setting], place));
    }
  }
  return parts;
}

/** A setting two places show: the arms' effects by what they are on, and severe labs by whether they are planted. */
function elsewhere({ named }, place, setting) {
  if (setting === 'lab_high_grade_rate') return named[setting].planted !== (place === 'labs');
  if (setting !== 'arm_effects' || place !== 'liver') return false;
  return !named.arm_effects.rows.some((row) => row.effect_on === 'liver');
}

/** The heading that the keyboard is taken to. */
function titled(el, words) {
  const title = el('h3', 'st-place-title', words);
  title.tabIndex = -1;
  return title;
}
