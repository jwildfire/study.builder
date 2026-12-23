// study.viewer on a page: a row of tabs, and three ways to look at a study's
// tables. Tables shows the open table's rows, filtered and sorted. Columns
// profiles every column, and a bar of a column's spread filters to it. One
// participant follows a person across every table that names them.
//
//   StudyViewer.mount('#viewer', { study: { name, tables: [{ id, text }] } });
//
// It is the same for any study: a simulated one lists its tables by layer and
// says what built each; a reader's own files are one flat list.
//
// What it draws:
//
//   div.sv[data-rail=shown|hidden]
//     div.sv-sections   the tabs ([data-section] or [data-view]), the open
//                       section's views (.sv-subviews) and its p.sv-about
//     label.sv-jump     select[name=table]: the tables as one drop-down, for a
//                       narrow space (Tables and Columns only)
//     nav.sv-rail       the list of tables (Tables and Columns only)
//     div.sv-main       the open view
//
// The list of tables is there only where a table is picked; every other view
// has the full width. The styles show the rail or the drop-down by how wide
// the viewer is, never both.

import {
  OPERATORS,
  csvOf,
  filterRows,
  filterSaid,
  groupsOf,
  kindOf,
  participantOf,
  participantsOf,
  profileOf,
  rowsOf,
  sortRows,
  viewerStudy
} from './core.js';
import { injectViewerStyles } from './styles.js';
import { hostTheme, watchHostTheme } from '../shared/theme.js';

/** The three views, in order. */
export const VIEWS = Object.freeze([
  Object.freeze({ id: 'tables', label: 'Tables' }),
  Object.freeze({ id: 'columns', label: 'Columns' }),
  Object.freeze({ id: 'participant', label: 'One participant' })
]);

/** How many rows the grid shows, and how many more each press adds. */
export const PAGE = 50;
/** How many of a participant's rows each table's block shows. */
const BLOCK_ROWS = 6;
/** How many columns a participant's block shows. */
const BLOCK_COLUMNS = 6;

const count = (number, noun) =>
  `${Number(number).toLocaleString('en-US')} ${noun}${Number(number) === 1 ? '' : 's'}`;

/**
 * Mount the viewer.
 * @param {string|Element} target The element, or a selector for it.
 * @param {Object} [options]
 * @param {Object} [options.study] The study, as `viewerStudy` takes one.
 * @param {string} [options.view] The view to open on: `tables`, `columns` or `participant`.
 * @param {string} [options.table] The id of the table to open on; the first unless told.
 * @param {?string} [options.theme] `light` or `dark`. Unless told, the widget matches the page behind it.
 * @param {(name: string, text: string, type: string) => void} [options.save] Saves a file; with none there is no download.
 * @param {(table: Object, column: Object) => void} [options.onColumn] Called when the reader presses a column's `todo` button, for a page that maps columns.
 * @param {(table: Object, role: Object, value: string) => void} [options.onRole] Called when the reader sets one of a table's `roles`, for a page that maps columns: the role, and the column or value chosen (empty for none).
 * @param {Array<{id: string, label: string, render: (container: Element) => (void|Function)}>} [options.views] Views of the page's own, shown before the three: a study overview, say. The viewer draws itself again from nothing on every press, so `render` runs each time its view is drawn; when it returns a function, that is called before the view is drawn again and when the viewer is destroyed.
 * @param {Array<{id: string, label: string, about?: string, views: string[]}>} [options.sections] Views put under headings: a row of sections, and under it the open section's views. A view no section names is a section of its own. With none, every view is one tab in one row. A section's `about` is one short line saying what it holds, shown under the tabs while it is open (`p.sv-about`).
 * @param {{label: string, open: (id: string) => void}} [options.participantAction] A button on a participant's page, for a page that has more to show of one.
 * @param {(state: Object) => void} [options.onChange] Told the view, the table and the participant when any changes.
 * @returns {{setStudy: Function, open: Function, show: Function, state: Function, destroy: Function}} The handle.
 */
export function mountViewer(
  target,
  {
    study: given = { tables: [] },
    view: openingView = undefined,
    table: openingTable = null,
    theme = null,
    save = null,
    onColumn = null,
    onRole = null,
    views: extraGiven = [],
    sections: sectionsGiven = null,
    participantAction = null,
    onChange = null
  } = {}
) {
  const root = typeof target === 'string' ? document.querySelector(target) : target;
  if (!root) throw new Error('study.viewer: there is no element to mount into.');
  const doc = root.ownerDocument;
  injectViewerStyles(doc);

  const el = (tag, className, said) => {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (said !== undefined) node.textContent = said;
    return node;
  };
  const button = (className, said, onClick) => {
    const node = el('button', className, said);
    node.type = 'button';
    node.onclick = onClick;
    return node;
  };

  let study = viewerStudy(given);
  // The page's own views come first, and the viewer opens on the first of them.
  const extra = (Array.isArray(extraGiven) ? extraGiven : []).filter(
    (one) =>
      one && one.id && typeof one.render === 'function' && !VIEWS.some((own) => own.id === one.id)
  );
  const allViews = [...extra, ...VIEWS];
  const isExtra = (id) => extra.some((one) => one.id === id);
  // The sections, when the page asks for them: each holds the views it names
  // that there are, and a view none names is a section of its own.
  const sections = (() => {
    if (!Array.isArray(sectionsGiven) || !sectionsGiven.length) return null;
    const taken = new Set();
    const made = [];
    for (const given of sectionsGiven) {
      if (!given || !given.id || !Array.isArray(given.views)) continue;
      const held = given.views
        .map((id) => allViews.find((one) => one.id === id))
        .filter((one) => one && !taken.has(one.id));
      if (!held.length) continue;
      held.forEach((one) => taken.add(one.id));
      made.push({
        id: given.id,
        label: given.label || given.id,
        about: typeof given.about === 'string' ? given.about.trim() : '',
        views: held
      });
    }
    for (const one of allViews) {
      if (!taken.has(one.id)) made.push({ id: one.id, label: one.label, about: '', views: [one] });
    }
    return made;
  })();
  const sectionOf = (id) =>
    sections ? sections.find((one) => one.views.some((each) => each.id === id)) || null : null;
  const lastIn = new Map(); // section id → the view of it last looked at
  let view = allViews.some((one) => one.id === openingView)
    ? openingView
    : extra.length && openingView === undefined
      ? extra[0].id
      : 'tables';
  let tableId = openingTable;
  const filters = new Map(); // table id → its filters
  const sorts = new Map(); // table id → { column, down }
  let shown = PAGE;
  let find = '';
  let adding = false; // whether the form that adds a filter is open
  const groupsOpen = new Set(); // the headings of the rail that are unfolded
  const groupsSeen = new Set(); // the headings the open table has unfolded once
  const rolesOpen = new Set(); // the tables whose set mapping rows are unfolded
  let people = null; // the study's participants, found when first asked for
  let person = null;
  let destroyed = false;
  let stopOwn = null; // what the last view of the page's own gave to stop it

  const table = () => study.tables.find((one) => one.id === tableId) || study.tables[0] || null;
  const filtersOf = (one) => filters.get(one.id) || [];
  const told = () => {
    if (typeof onChange === 'function') {
      onChange({ view, table: table() ? table().id : null, participant: person });
    }
  };
  const participants = () => {
    if (!people) people = participantsOf(study);
    return people;
  };

  function addFilter(one, filter) {
    const next = filtersOf(one).filter(
      (other) => !(other.column === filter.column && other.op === filter.op)
    );
    filters.set(one.id, [...next, filter]);
    shown = PAGE;
  }

  // ---- the list of tables: a rail, or in a narrow space one drop-down ----

  /** Open a table the reader picked, from the rail or the drop-down. */
  function pickTable(one) {
    tableId = one.id;
    shown = PAGE;
    adding = false;
    if (one.group) groupsOpen.add(one.group);
    if (view === 'participant' || isExtra(view)) view = 'tables';
    draw();
    told();
  }

  function jump(open) {
    const box = el('label', 'sv-jump');
    box.append(el('span', 'sv-jump-label', 'Table'));
    const pick = el('select', 'sv-input');
    pick.name = 'table';
    const option = (one) => {
      const made = el('option', null, `${one.label} · ${count(one.rows, 'row')}`);
      made.value = one.id;
      return made;
    };
    for (const group of groupsOf(study)) {
      if (!group.name) {
        pick.append(...group.tables.map(option));
        continue;
      }
      const set = el('optgroup');
      set.label = group.name;
      set.append(...group.tables.map(option));
      pick.append(set);
    }
    pick.value = open.id;
    pick.onchange = () => {
      const one = study.tables.find((each) => each.id === pick.value);
      if (one) pickTable(one);
    };
    box.append(pick);
    return box;
  }

  function rail() {
    const nav = el('nav', 'sv-rail');
    nav.setAttribute('aria-label', 'Tables');
    if (study.tables.length > 8) {
      const box = el('input', 'sv-find');
      box.type = 'search';
      box.name = 'find';
      box.placeholder = 'Find a table';
      box.setAttribute('aria-label', 'Find a table');
      box.value = find;
      box.oninput = () => {
        find = box.value;
        draw();
      };
      nav.append(box);
    }
    const wanted = find.trim().toLowerCase();
    const open = table();
    const groups = groupsOf(study);
    // Several headings fold: the one the open table is under is unfolded, and
    // the reader unfolds the rest. One heading, or a search, shows everything.
    const folding = groups.filter((group) => group.name).length > 1 && !wanted;
    if (folding && open && !groupsSeen.has(open.group)) {
      groupsSeen.add(open.group);
      groupsOpen.add(open.group);
    }
    for (const group of groups) {
      const listed = group.tables.filter(
        (one) => !wanted || `${one.label} ${one.id}`.toLowerCase().includes(wanted)
      );
      if (!listed.length) continue;
      const unfolded = !folding || groupsOpen.has(group.name);
      if (group.name) {
        const head = folding
          ? button('sv-group sv-fold', undefined, () => {
              if (groupsOpen.has(group.name)) groupsOpen.delete(group.name);
              else groupsOpen.add(group.name);
              draw();
            })
          : el('div', 'sv-group');
        if (folding) {
          head.dataset.group = group.name;
          head.setAttribute('aria-expanded', String(unfolded));
        }
        head.append(el('span', null, group.name), el('span', null, String(group.tables.length)));
        nav.append(head);
      }
      if (!unfolded) continue;
      for (const one of listed) {
        const pick = button('sv-pick', undefined, () => pickTable(one));
        pick.dataset.table = one.id;
        pick.setAttribute('aria-current', String(one === open));
        if (one.about || one.made) pick.title = [one.about, one.made].filter(Boolean).join(' ');
        pick.append(
          el('span', 'sv-pick-name', one.label),
          el('span', 'sv-pick-rows', one.rows.toLocaleString('en-US'))
        );
        nav.append(pick);
      }
    }
    return nav;
  }

  // ---- shared pieces ----

  /** The columns whose every value is a number, set to the right in a grid. */
  const numbersOf = (names, rows) =>
    new Set(
      names.filter((name) => kindOf(rows.slice(0, 1000).map((row) => row[name])) === 'number')
    );
  const numbersKept = new WeakMap(); // table → its number columns, read once

  function grid(
    header,
    rows,
    { sort = null, onSort = null, cell = null, numbers = null, label = '' } = {}
  ) {
    const scroll = el('div', 'sv-scroll');
    if (label) {
      // The box scrolls on its own; a keyboard can reach it to scroll it.
      scroll.tabIndex = 0;
      scroll.setAttribute('role', 'region');
      scroll.setAttribute('aria-label', label);
    }
    const made = el('table', 'sv-grid');
    const head = el('tr');
    const isNumber = (name) => Boolean(numbers && numbers.has(name));
    for (const column of header) {
      const th = el('th');
      th.scope = 'col';
      const name = typeof column === 'string' ? column : column.name;
      if (isNumber(name)) th.className = 'sv-num';
      if (onSort) {
        const arrow = sort && sort.column === name ? (sort.down ? ' ▼' : ' ▲') : '';
        const press = button('sv-sort', `${name}${arrow}`, () => onSort(name));
        press.dataset.sort = name;
        if (arrow) th.setAttribute('aria-sort', sort.down ? 'descending' : 'ascending');
        th.append(press);
      } else th.append(name);
      const under = typeof column === 'string' ? '' : column.under;
      if (under) th.append(el('small', null, under));
      head.append(th);
    }
    const top = el('thead');
    top.append(head);
    const body = el('tbody');
    for (const row of rows) {
      const line = el('tr');
      header.forEach((column) => {
        const name = typeof column === 'string' ? column : column.name;
        const td = el('td', isNumber(name) ? 'sv-num' : null);
        const value = row[name] === undefined || row[name] === null ? '' : String(row[name]);
        const custom = cell ? cell(name, value, row) : null;
        if (custom) td.append(custom);
        else td.textContent = value;
        line.append(td);
      });
      body.append(line);
    }
    made.append(top, body);
    scroll.append(made);
    return scroll;
  }

  function heading(one) {
    const head = el('div', 'sv-head');
    const words = el('div');
    const title = el('h3', 'sv-title', one.label);
    if (one.about) title.append(el('span', 'sv-title-about', one.about));
    words.append(title);
    const facts = [count(one.rows, 'row'), count(one.columns.length, 'column'), one.made].filter(
      Boolean
    );
    words.append(el('p', 'sv-meta', facts.join(' · ')));
    if (one.note) {
      const note = el('p', 'sv-note', one.note);
      note.dataset.note = one.id;
      words.append(note);
    }
    head.append(words);
    if (typeof save === 'function') {
      const download = button('sv-button', 'Download CSV', () =>
        save(
          one.file,
          typeof one.text === 'string'
            ? one.text
            : csvOf(
                one.columns.map((column) => column.name),
                rowsOf(one)
              ),
          'text/csv'
        )
      );
      download.dataset.action = 'download';
      head.append(download);
    }
    return head;
  }

  function viewTabs() {
    const row = (className, list, isOpen, press, mark) => {
      const tabs = el('div', className);
      tabs.setAttribute('role', 'tablist');
      for (const one of list) {
        const tab = button('sv-view', one.label, () => {
          press(one);
          adding = false;
          draw();
          told();
        });
        mark(tab, one);
        tab.setAttribute('role', 'tab');
        tab.setAttribute('aria-selected', String(isOpen(one)));
        tabs.append(tab);
      }
      return tabs;
    };
    const views = (className, list) =>
      row(
        className,
        list,
        (one) => view === one.id,
        (one) => {
          view = one.id;
        },
        (tab, one) => {
          tab.dataset.view = one.id;
        }
      );
    const box = el('div', 'sv-sections');
    if (!sections) {
      const only = views('sv-views', allViews);
      only.setAttribute('aria-label', 'Views');
      box.append(only);
      return box;
    }
    const open = sectionOf(view);
    if (open) lastIn.set(open.id, view);
    const top = row(
      'sv-views',
      sections,
      (one) => one === open,
      (one) => {
        view = lastIn.get(one.id) || one.views[0].id;
      },
      (tab, one) => {
        tab.dataset.section = one.id;
      }
    );
    top.setAttribute('aria-label', 'Sections');
    box.append(top);
    // The open section's views, when it has more than one.
    if (open && open.views.length > 1) {
      const under = views('sv-views sv-subviews', open.views);
      under.setAttribute('aria-label', open.label);
      box.append(under);
    }
    // What the open section holds, in a line.
    if (open && open.about) box.append(el('p', 'sv-about', open.about));
    return box;
  }

  function filterRow(one, matching) {
    const row = el('div', 'sv-filters');
    row.append(el('span', 'sv-label', 'Filters'));
    for (const filter of filtersOf(one)) {
      const chip = button('sv-chip', `${filterSaid(filter)} ✕`, () => {
        filters.set(
          one.id,
          filtersOf(one).filter((other) => other !== filter)
        );
        shown = PAGE;
        draw();
      });
      chip.setAttribute('aria-label', `Remove the filter ${filterSaid(filter)}`);
      chip.dataset.filter = filter.column;
      row.append(chip);
    }
    if (adding) {
      const form = el('form', 'sv-add');
      const column = el('select', 'sv-input');
      column.name = 'filter-column';
      column.setAttribute('aria-label', 'Column');
      for (const each of one.columns) {
        const option = el('option', null, each.name);
        option.value = each.name;
        column.append(option);
      }
      const op = el('select', 'sv-input');
      op.name = 'filter-op';
      op.setAttribute('aria-label', 'How it compares');
      for (const each of OPERATORS) {
        const option = el('option', null, each.label);
        option.value = each.id;
        op.append(option);
      }
      const value = el('input', 'sv-input');
      value.name = 'filter-value';
      value.setAttribute('aria-label', 'Value');
      value.placeholder = 'value';
      const add = el('button', 'sv-button', 'Add');
      add.type = 'submit';
      form.onsubmit = (event) => {
        event.preventDefault();
        addFilter(one, { column: column.value, op: op.value, value: value.value });
        adding = false;
        draw();
      };
      form.append(
        column,
        op,
        value,
        add,
        button('sv-button', 'Cancel', () => {
          adding = false;
          draw();
        })
      );
      row.append(form);
    } else {
      const add = button('sv-button', 'Add a filter', () => {
        adding = true;
        draw();
        const first = root.querySelector('[name="filter-column"]');
        if (first) first.focus();
      });
      add.dataset.action = 'add-filter';
      row.append(add);
    }
    const said = el(
      'span',
      'sv-meta sv-count',
      filtersOf(one).length
        ? `${matching.toLocaleString('en-US')} of ${count(one.rows, 'row')}`
        : count(one.rows, 'row')
    );
    said.setAttribute('role', 'status');
    row.append(said);
    return row;
  }

  // ---- the three views ----

  function tablesView(one) {
    const wrap = el('div', 'sv-body');
    const matching = filterRows(rowsOf(one), filtersOf(one));
    const sort = sorts.get(one.id) || null;
    const ordered = sortRows(matching, sort);
    wrap.append(filterRow(one, matching.length));
    if (!numbersKept.has(one)) {
      numbersKept.set(
        one,
        numbersOf(
          one.columns.map((column) => column.name),
          rowsOf(one)
        )
      );
    }
    const header = one.columns.map((column) => ({
      name: column.name,
      under: [column.type, column.key ? 'key' : '', column.joins ? `joins ${column.joins.id}` : '']
        .filter(Boolean)
        .join(' · ')
    }));
    wrap.append(
      grid(header, ordered.slice(0, shown), {
        label: `The rows of ${one.label}`,
        numbers: numbersKept.get(one),
        sort,
        onSort: (name) => {
          const was = sorts.get(one.id);
          sorts.set(one.id, {
            column: name,
            down: Boolean(was && was.column === name && !was.down)
          });
          draw();
        },
        cell: (name, value) => {
          if (name !== one.participant || !value) return null;
          const link = button('sv-link', value, () => {
            person = value.trim();
            view = 'participant';
            draw();
            told();
          });
          link.dataset.participant = value.trim();
          return link;
        }
      })
    );
    const foot = el('div', 'sv-foot');
    const upTo = Math.min(shown, ordered.length);
    foot.append(
      el(
        'span',
        'sv-meta',
        ordered.length
          ? `Rows 1 to ${upTo.toLocaleString('en-US')} of ${ordered.length.toLocaleString('en-US')}`
          : 'No row matches the filters.'
      )
    );
    if (upTo < ordered.length) {
      const more = button('sv-button', `Show ${PAGE} more`, () => {
        shown += PAGE;
        draw();
      });
      more.dataset.action = 'more';
      foot.append(more);
    }
    wrap.append(foot);
    return wrap;
  }

  /** What a page reads from a table: each role with a choice of what it is set to. */
  function rolesPanel(one) {
    const open = one.roles.filter((role) => !role.value);
    const panel = el('section', 'sv-roles');
    panel.dataset.roles = one.id;
    const row = (role) => {
      const line = el('label', 'sv-role');
      line.dataset.role = role.id;
      const words = el('span', 'sv-role-words');
      words.append(el('span', 'sv-role-label', role.label));
      if (role.needed) words.append(el('small', null, role.needed));
      const pick = el('select', 'sv-input');
      pick.name = `role-${one.id}-${role.id}`;
      const none = el('option', null, role.kind === 'value' ? 'not in this data' : 'no column');
      none.value = '';
      pick.append(none);
      for (const option of role.options) {
        const made = el('option', null, option);
        made.value = option;
        pick.append(made);
      }
      pick.value = role.options.includes(role.value) ? role.value : '';
      pick.disabled = typeof onRole !== 'function';
      pick.onchange = () => onRole(one, role, pick.value);
      line.append(words, pick);
      if (role.source && role.value) line.append(el('span', 'sv-tag', role.source));
      return line;
    };
    const head = el('div', 'sv-roles-head');
    head.append(
      el('span', 'sv-label', 'Mapping'),
      el(
        'span',
        open.length ? 'sv-note' : 'sv-meta',
        open.length
          ? `${count(open.length, 'row')} to set, of ${one.roles.length}`
          : `All ${one.roles.length} set`
      )
    );
    panel.append(head);
    for (const role of open) panel.append(row(role));
    const rest = one.roles.filter((role) => role.value);
    if (rest.length) {
      const fold = el('details', 'sv-roles-rest');
      fold.open = rolesOpen.has(one.id);
      fold.addEventListener('toggle', () => {
        if (fold.open) rolesOpen.add(one.id);
        else rolesOpen.delete(one.id);
      });
      fold.append(el('summary', null, `${rest.length} already set`));
      for (const role of rest) fold.append(row(role));
      panel.append(fold);
    }
    return panel;
  }

  function columnsView(one) {
    const wrap = el('div', 'sv-body');
    const matching = filterRows(rowsOf(one), filtersOf(one));
    const profile = profileOf(one, matching);
    if (filtersOf(one).length) wrap.append(filterRow(one, matching.length));
    if (profile.read < profile.of) {
      wrap.append(
        el(
          'p',
          'sv-meta',
          `Profiled from the first ${profile.read.toLocaleString('en-US')} of ${profile.of.toLocaleString('en-US')} rows.`
        )
      );
    }
    // What the page reads from this table, and what each is set to.
    const usedBy = new Map(
      one.roles
        .filter((role) => role.kind === 'column' && role.value)
        .map((role) => [role.value, role.label])
    );
    if (one.roles.length) wrap.append(rolesPanel(one));
    const used = usedBy.size > 0 || profile.columns.some((column) => column.used || column.todo);
    const labelled = profile.columns.some((column) => column.label);
    const box = el('div', 'sv-columns');
    box.setAttribute('role', 'table');
    const head = el('div', 'sv-column sv-column-head');
    head.setAttribute('role', 'row');
    for (const said of [
      'Column',
      ...(labelled ? ['Label'] : []),
      ...(used ? ['Used as'] : []),
      'Kind',
      'Filled',
      'Values',
      'Range or commonest',
      'Spread'
    ]) {
      const cell = el('span', null, said);
      cell.setAttribute('role', 'columnheader');
      head.append(cell);
    }
    // One track a column: the name, then what is said of it, then its spread.
    box.style.setProperty(
      '--sv-tracks',
      [
        'minmax(8rem,1.2fr)',
        ...(labelled ? ['minmax(9rem,1.6fr)'] : []),
        ...(used ? ['minmax(8rem,1fr)'] : []),
        'minmax(4.5rem,.7fr)',
        'minmax(3.5rem,.5fr)',
        'minmax(3.5rem,.5fr)',
        'minmax(9rem,1.6fr)',
        'minmax(8rem,1.2fr)'
      ].join(' ')
    );
    box.append(head);
    for (const column of profile.columns) {
      const row = el('div', 'sv-column');
      row.setAttribute('role', 'row');
      row.dataset.column = column.name;
      // Each cell says which heading it is under: in a narrow space the
      // headings go, and a column is a card that names its facts.
      const cell = (content, head, className) => {
        const made = el('span', className);
        made.setAttribute('role', 'cell');
        made.dataset.head = head;
        if (content instanceof doc.defaultView.Node) made.append(content);
        else made.textContent = content;
        row.append(made);
        return made;
      };
      const name = el('b', null, column.name);
      const first = cell(name, 'Column', 'sv-column-name');
      if (column.key) first.append(el('span', 'sv-tag', 'key'));
      else if (column.joins) first.append(el('span', 'sv-tag', `→ ${column.joins.id}`));
      if (labelled) cell(column.label || '', 'Label', 'sv-soft');
      if (used) {
        if (column.todo) {
          const map = button('sv-button sv-todo', column.todo, () => {
            if (typeof onColumn === 'function') onColumn(one, column);
          });
          map.dataset.todo = column.name;
          cell(map, 'Used as');
        } else if (column.used || usedBy.has(column.name)) {
          cell(el('span', 'sv-used', column.used || usedBy.get(column.name)), 'Used as');
        } else cell('', 'Used as');
      }
      cell(column.type || column.kind, 'Kind');
      cell(`${Math.round(column.filled * 100)}%`, 'Filled');
      cell(column.distinct.toLocaleString('en-US'), 'Values');
      cell(column.says, 'Range or commonest', 'sv-soft');
      const bars = el('span', 'sv-bars');
      const tallest = Math.max(1, ...column.bars.map((bar) => bar.count));
      for (const bar of column.bars) {
        const press = button('sv-bar', undefined, () => {
          addFilter(one, bar.filter);
          view = 'tables';
          draw();
          told();
        });
        press.style.height = `${Math.max(6, Math.round((bar.count / tallest) * 100))}%`;
        press.title = `${bar.label}: ${count(bar.count, 'row')}`;
        press.setAttribute(
          'aria-label',
          `Show the ${count(bar.count, 'row')} where ${filterSaid(bar.filter)}`
        );
        bars.append(press);
      }
      cell(bars, 'Spread');
      box.append(row);
    }
    wrap.append(box);
    wrap.append(el('p', 'sv-meta', 'Press a bar to see the rows it stands for.'));
    return wrap;
  }

  function participantView() {
    const wrap = el('div', 'sv-body');
    const everyone = participants();
    if (!everyone.length) {
      wrap.append(
        el(
          'p',
          'sv-empty',
          'No table of this study names a participant, so there is no one to follow. A participant is found by a column named USUBJID, SUBJID or the like.'
        )
      );
      return wrap;
    }
    if (!person || !everyone.includes(person)) [person] = everyone;
    const at = everyone.indexOf(person);
    const said = participantOf(study, person);
    const bar = el('div', 'sv-person');
    const step = (by, label, glyph) => {
      const press = button('sv-button sv-step', glyph, () => {
        person = everyone[(at + by + everyone.length) % everyone.length];
        draw();
        told();
      });
      press.setAttribute('aria-label', label);
      press.dataset.step = by < 0 ? 'previous' : 'next';
      return press;
    };
    const pick = el('select', 'sv-input sv-person-pick');
    pick.name = 'participant';
    pick.setAttribute('aria-label', 'Participant');
    // A long list is offered around the one who is open.
    const from = Math.max(0, Math.min(at - 100, everyone.length - 200));
    for (const id of everyone.slice(from, from + 200)) {
      const option = el('option', null, id);
      option.value = id;
      pick.append(option);
    }
    pick.value = person;
    pick.onchange = () => {
      person = pick.value;
      draw();
      told();
    };
    bar.append(
      step(-1, 'Previous participant', '‹'),
      pick,
      step(1, 'Next participant', '›'),
      el(
        'span',
        'sv-meta',
        `${(at + 1).toLocaleString('en-US')} of ${everyone.length.toLocaleString('en-US')} · in ${count(said.tables.length, 'table')}`
      )
    );
    if (participantAction && typeof participantAction.open === 'function') {
      const act = button('sv-button sv-primary', participantAction.label || 'Open', () =>
        participantAction.open(person)
      );
      act.dataset.action = 'participant';
      bar.append(act);
    }
    wrap.append(bar);
    const blocks = el('div', 'sv-blocks');
    for (const { table: one, rows } of said.tables) {
      const block = el('section', 'sv-block');
      block.dataset.block = one.id;
      const head = el('div', 'sv-block-head');
      const open = button('sv-link', one.label, () => {
        tableId = one.id;
        addFilter(one, { column: one.participant, op: 'is', value: person });
        view = 'tables';
        draw();
        told();
      });
      open.title = 'Open these rows in Tables';
      head.append(open, el('span', 'sv-meta', count(rows.length, 'row')));
      block.append(head);
      const columns = one.columns
        .map((column) => column.name)
        .filter((name) => name !== one.participant);
      if (rows.length === 1) {
        // One row reads better down the page: a name and its value.
        const pairs = columns
          .slice(0, BLOCK_ROWS * 2)
          .map((name) => ({ Column: name, Value: rows[0][name] }));
        block.append(grid(['Column', 'Value'], pairs));
        if (columns.length > pairs.length) {
          block.append(
            el('p', 'sv-meta sv-block-more', `${columns.length - pairs.length} more columns`)
          );
        }
      } else {
        const some = columns.slice(0, BLOCK_COLUMNS);
        block.append(grid(some, rows.slice(0, BLOCK_ROWS), { numbers: numbersOf(some, rows) }));
        const more = [
          rows.length > BLOCK_ROWS ? `${rows.length - BLOCK_ROWS} more rows` : '',
          columns.length > BLOCK_COLUMNS ? `${columns.length - BLOCK_COLUMNS} more columns` : ''
        ].filter(Boolean);
        if (more.length) block.append(el('p', 'sv-meta sv-block-more', more.join(' · ')));
      }
      blocks.append(block);
    }
    wrap.append(blocks);
    if (said.without.length) {
      wrap.append(
        el(
          'p',
          'sv-meta',
          `Not shown, because they name no participant: ${said.without.map((one) => one.label).join(', ')}.`
        )
      );
    }
    return wrap;
  }

  /** Light or dark: what the page said, else what the page behind looks like. */
  function themed(shell) {
    const shown = theme || hostTheme(root);
    if (shown) shell.dataset.theme = shown;
    else delete shell.dataset.theme;
  }
  // The page can change its theme while the widget is open.
  const stopTheme = theme
    ? () => {}
    : watchHostTheme(root, () => {
        const shell = root.querySelector(':scope > .sv');
        if (shell && !destroyed) themed(shell);
      });

  // ---- keeping the reader's place across a redraw ----

  // Every press draws the viewer again from nothing. The control that had
  // focus is found again by what it is, and the boxes that scroll on their own
  // keep where they were.
  const KEYS = [
    'name',
    'data-section',
    'data-view',
    'data-table',
    'data-group',
    'data-sort',
    'data-step',
    'data-action'
  ];
  const quoted = (value) => String(value).replace(/["\\]/g, '\\$&');
  /** A selector that finds the same control in the next drawing, or null. */
  function keyOf(node) {
    for (const key of KEYS) {
      const value = node.getAttribute(key);
      if (value !== null) return `${node.tagName.toLowerCase()}[${key}="${quoted(value)}"]`;
    }
    return null;
  }
  const BOXES = {
    tabs: '.sv-sections > .sv-views:not(.sv-subviews)',
    subviews: '.sv-subviews',
    rail: '.sv-rail',
    rows: '.sv-main > .sv-body > .sv-scroll'
  };
  let drawn = null; // the view and table of the last drawing
  /** Bring a control into view inside the box that scrolls it, if it is not. */
  function reveal(box, item) {
    if (!box || !item) return;
    const outer = box.getBoundingClientRect();
    const inner = item.getBoundingClientRect();
    if (inner.left < outer.left) box.scrollLeft -= outer.left - inner.left + 16;
    else if (inner.right > outer.right) box.scrollLeft += inner.right - outer.right + 16;
    if (inner.top < outer.top) box.scrollTop -= outer.top - inner.top + 8;
    else if (inner.bottom > outer.bottom) box.scrollTop += inner.bottom - outer.bottom + 8;
  }

  /** Let the last view of the page's own stop what it started. */
  function stopLast() {
    const stop = stopOwn;
    stopOwn = null;
    if (typeof stop !== 'function') return;
    try {
      stop();
    } catch {
      // A view that cannot stop cleanly is still drawn over.
    }
  }

  function draw() {
    if (destroyed) return;
    stopLast();
    const active = doc.activeElement;
    const focused = active && root.contains(active) ? keyOf(active) : null;
    const was = {};
    for (const [name, selector] of Object.entries(BOXES)) {
      const box = root.querySelector(selector);
      if (box) was[name] = { left: box.scrollLeft, top: box.scrollTop };
    }
    root.textContent = '';
    const shell = el('div', 'sv');
    themed(shell);
    const one = table();
    if (!one) {
      shell.dataset.rail = 'hidden';
      shell.append(el('p', 'sv-empty', 'This study has no tables to look at yet.'));
      root.append(shell);
      drawn = null;
      return;
    }
    const own = extra.find((each) => each.id === view);
    // The list of tables is only where a table is picked.
    const railed = !own && (view === 'tables' || view === 'columns');
    shell.dataset.rail = railed ? 'shown' : 'hidden';
    shell.append(viewTabs());
    if (railed) shell.append(jump(one), rail());
    const main = el('div', 'sv-main');
    if (own) {
      // A view of the page's own: whatever it draws, at the full width.
      const body = el('div', 'sv-body sv-own');
      body.dataset.own = own.id;
      main.append(body);
      try {
        stopOwn = own.render(body);
      } catch (error) {
        body.append(el('p', 'sv-empty', `This view did not draw. ${error && error.message}`));
      }
    } else {
      if (view !== 'participant') main.append(heading(one));
      main.append(
        view === 'columns'
          ? columnsView(one)
          : view === 'participant'
            ? participantView()
            : tablesView(one)
      );
    }
    shell.append(main);
    root.append(shell);
    // Where the boxes were scrolled to: the tabs and the rail always, the rows
    // while it is the same table.
    const same = drawn && drawn.view === view && drawn.table === one.id;
    for (const [name, selector] of Object.entries(BOXES)) {
      const box = root.querySelector(selector);
      if (!box || !was[name] || (name === 'rows' && !same)) continue;
      box.scrollLeft = was[name].left;
      box.scrollTop = was[name].top;
    }
    // The open tab and the open table are in view in their rows.
    for (const row of root.querySelectorAll('.sv-views')) {
      reveal(row, row.querySelector('[aria-selected="true"]'));
    }
    const listed = root.querySelector('.sv-rail');
    if (listed) reveal(listed, listed.querySelector('[aria-current="true"]'));
    drawn = { view, table: one.id };
    if (focused) {
      let again = null;
      try {
        again = root.querySelector(focused);
      } catch {
        again = null;
      }
      if (again) {
        again.focus({ preventScroll: true });
        if (again.name === 'find' && again.setSelectionRange) {
          again.setSelectionRange(again.value.length, again.value.length);
        }
      }
    }
  }

  draw();

  return {
    /** Show another study; the filters and the open table of the last are let go. */
    setStudy(next, { keep = false } = {}) {
      study = viewerStudy(next);
      people = null;
      // The same study drawn again, as after a mapping change, keeps the
      // reader where they are; another study starts afresh.
      if (!keep) {
        filters.clear();
        sorts.clear();
        person = null;
        tableId = null;
        shown = PAGE;
        find = '';
        groupsOpen.clear();
        groupsSeen.clear();
        if (extra.length) view = extra[0].id;
      }
      draw();
      if (!keep) told();
    },
    /** Open a table by its id. */
    open(id) {
      const found = study.tables.find((one) => one.id === id);
      if (found) {
        tableId = id;
        groupsOpen.add(found.group);
      }
      shown = PAGE;
      draw();
      told();
    },
    /** Show a view, and, for One participant, a participant. */
    show(next, id = null) {
      if (allViews.some((one) => one.id === next)) view = next;
      if (id) person = String(id);
      draw();
      told();
    },
    /** What is on the page. */
    state: () => ({
      view,
      section: sectionOf(view) ? sectionOf(view).id : null,
      table: table() ? table().id : null,
      participant: person,
      filters: table() ? [...filtersOf(table())] : [],
      tables: study.tables.map((one) => one.id)
    }),
    /** Empty the element. */
    destroy() {
      destroyed = true;
      stopTheme();
      stopLast();
      root.textContent = '';
    }
  };
}
