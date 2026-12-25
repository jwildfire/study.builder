// The list: the planned deviations, or every setting there is, by section.
// And the study file as text.

import { fieldOf } from './controls.js';
import { coveredParts, fileParts, unwritten } from './file.js';
import { deviationRow, rowOf, saysOf, sectionHead, stopsSaid } from './parts.js';
import { sourceSaid } from './reading.js';
import { SECTIONS, numberSaid, said, some, textOf, valueSaid } from './words.js';

/** The most lines a list shows before it is asked for the rest. */
const LINES = 200;

/** The most lines of one part of the file that are shown. */
const FILE_LINES = 400;

const COVERED = 'Covered until Show, so nothing here tells where or how much.';
/** Covering is the panel's and not the file's: both places that hand the file over say so. */
export const NAMES_THEM =
  'Covering is in this panel only. The file you copy or save names every planted problem in plain text.';

const marked = (one) => ({ ...one, mark: 'delta' });

/**
 * The settings of one section, each with its value and where that comes from,
 * as what `rowOf` takes.
 * A table with planned deviations is those, and each stands in its own
 * section: an arm's effect on the liver signal is no conduct.
 */
function settingRows({ view, edit }, section) {
  const seen = new Set();
  return view.settings.flatMap((row) => {
    // What a table has a part in and a setting is counted for stands with the setting.
    const own = (view.bySetting.get(row.name) ?? []).filter(
      (one) => row.kind === 'setting' || !view.named[one.id]
    );
    const title = row.label ?? row.name;
    // The scores have the effects on them alone.
    const place = edit && row.name === 'arm_effects' ? 'effects' : row.place;
    if (row.kind === 'table' && own.length) {
      const here = own.filter((one) => one.section === section && !seen.has(one));
      here.forEach((one) => seen.add(one));
      const all = { title, now: 'All of its rows, to change or add to', place };
      return [...here.map(marked), ...(edit && row.section === section ? [all] : [])];
    }
    if (row.section !== section) return [];
    if (own.length) {
      const now = `${title}: ${said(row, row.value)}`;
      return [marked({ ...own[0], title: now, place })];
    }
    const mark = row.from === 'protocol' ? 'lock' : '';
    return [{ mark, title, now: `${valueSaid(row)}. ${sourceSaid(row)}`, place }];
  });
}

/** The list tab. `at` is what it shows now: `filter`, `set` or `all`, and whether it is `whole`. */
export function listTab(tools, at, change) {
  const { el, button, view } = tools;
  const { counts, shown, deviations } = view;
  const total = counts.protocol + counts.conduct + counts.findings;
  const choice = el('div', 'sb-seg');
  choice.setAttribute('role', 'group');
  choice.setAttribute('aria-label', 'What the list shows');
  for (const [filter, words] of [
    ['set', `Planned deviations ${numberSaid(total)}`],
    ['all', 'All settings']
  ]) {
    const made = el('button', '', words);
    made.type = 'button';
    made.dataset.action = `filter-${filter}`;
    made.setAttribute('aria-pressed', String(at.filter === filter));
    made.onclick = () => change({ filter, whole: false });
    choice.append(made);
  }
  const parts = [
    choice,
    el(
      'p',
      'sb-soft',
      'A planned deviation is anything set on purpose that is not what the protocol says or, where the protocol says nothing, not what the study would have without it.'
    )
  ];
  for (const { id } of SECTIONS) {
    parts.push(sectionHead(tools, view, id, 'h3'), el('p', 'sb-soft', `${saysOf(view, id)}.`));
    if (id === 'findings' && !shown) {
      parts.push(el('p', '', COVERED));
      continue;
    }
    const rows =
      at.filter === 'set'
        ? deviations.filter((one) => one.section === id).map(marked)
        : settingRows(tools, id);
    const drawn = (row) => (row.backs ? deviationRow : rowOf)(tools, row);
    parts.push(...(at.whole ? rows : rows.slice(0, LINES)).map(drawn));
    if (!at.whole && rows.length > LINES) {
      const all = `Show all ${numberSaid(rows.length)}`;
      parts.push(button('', all, () => change({ whole: true }), 'whole'));
    }
  }
  return parts;
}

/** The id the file is saved with. A changed study is another one, so it is asked for its own. */
function idField(tools, id) {
  const { el, edit } = tools;
  const field = fieldOf(tools, {
    key: 'study_id',
    label: 'Study id',
    level: 'h4',
    about: { type: 'string' },
    value: id,
    set: (value, how) =>
      edit.change(() => ({ study_id: value }), {
        ...how,
        still: textOf(id),
        words: `The study id is ${value}.`
      })
  });
  // Under the field and never away, so that the field stays where the reader types.
  const [kind, words] = edit.needsId
    ? [
        'st-warning',
        'This study is changed and still has the id of the one that was opened. Give it one of its own.'
      ]
    : ['sb-soft', edit.isOpened ? 'As in the file that was opened.' : 'This study has its own id.'];
  return [field, el('p', kind, words)];
}

/** A row that was begun and not put in is not in the file. */
const unfinished = ({ el, button, view, edit, press }) =>
  [...edit.drafts.keys()].map((name) => {
    const row = view.named[name];
    const line = el('div', 'st-warning');
    const words = `A new row in “${row.label ?? name}” is not added yet, so it is not in the file.`;
    const place = name === 'arm_effects' ? 'effects' : row.place;
    line.append(
      el('p', '', words),
      button('', 'Go to it', () => press(place, true), `to-row:${name}`)
    );
    return line;
  });

const PART_SAID = { top: 'Id, origin, seed and the study part', build: 'The build part' };

/**
 * The study.yaml tab: the file as text with each deviation marked. `copy` and
 * `keep` hand over the study as it is when they are pressed, which a text that
 * was just typed may have changed since this was drawn, and return what is to
 * be said of it.
 */
export function fileTab(tools, study, { copy, keep }) {
  const { el, button, icon, view, edit } = tools;
  let parts;
  try {
    parts = view.shown ? fileParts(study) : coveredParts(study);
  } catch (error) {
    // Its own words may name what is covered.
    const where = unwritten(study);
    const line = el(
      'p',
      'sb-said',
      view.shown
        ? error.message
        : `This study holds something that a study.yaml cannot hold${where ? `, in its part ${where}` : ''}.`
    );
    line.dataset.kind = 'problem';
    return [line];
  }
  const line = ({ text, marked }) => {
    const row = el(
      'div',
      marked ? 'st-line-set' : text.trim().startsWith('#') ? 'st-line-note' : ''
    );
    const gutter = el('span', 'st-gutter');
    if (marked) gutter.append(icon('delta'), el('span', 'st-hidden', 'Planned deviation: '));
    row.append(gutter, el('span', '', text));
    return row;
  };
  const block = (lines) => {
    const box = el('div', 'st-code');
    box.append(...lines.slice(0, FILE_LINES).map(line));
    if (lines.length > FILE_LINES) {
      const more = `${some(lines.length - FILE_LINES, 'more line')} in the saved file.`;
      box.append(el('p', 'st-line-note', more));
    }
    return box;
  };
  const isSection = ({ part }) => SECTIONS.some((section) => section.id === part);
  const other = (list, words) => {
    const lines = list.flatMap((part) => part.lines);
    if (!lines.length) return [];
    const box = el('details', 'st-other');
    box.append(
      el(
        'summary',
        '',
        `${words} (${some(lines.filter(({ text }) => text).length, 'line')}). Other tools own it.`
      ),
      block(lines)
    );
    return [box];
  };
  const before = parts.filter((part) => !isSection(part) && part.part !== 'build');
  const after = parts.filter((part) => part.part === 'build');
  const sections = SECTIONS.flatMap(({ id }) => {
    const found = parts.find((part) => part.part === id);
    const covered = !view.shown && id !== 'protocol';
    if (id === 'findings' && covered)
      return [sectionHead(tools, view, id, 'h3'), el('p', '', COVERED)];
    return [
      sectionHead(tools, view, id, 'h3'),
      found?.lines.some((one) => one.setting)
        ? block(found.lines)
        : el('p', 'sb-soft', 'Nothing in the file.'),
      ...(covered ? [el('p', 'sb-soft', 'Any line that plants a problem is left out here.')] : [])
    ];
  });
  const actions = el('div', 'sb-row');
  const answer = el('p', 'sb-soft');
  answer.setAttribute('role', 'status');
  actions.append(
    button(
      '',
      'Copy',
      async () => {
        answer.textContent = await copy();
      },
      'copy'
    ),
    button(
      edit ? 'sb-primary' : '',
      'Save study.yaml',
      () => {
        answer.textContent = keep();
      },
      'save'
    ),
    answer
  );
  return [
    el('p', 'sb-soft', 'The study as one file. A line with a triangle is a planned deviation.'),
    ...(edit ? idField(tools, study.document.id) : []),
    ...(edit ? [...unfinished(tools), ...stopsSaid(tools)] : []),
    actions,
    el('p', 'st-warning', NAMES_THEM),
    ...other(before, PART_SAID.top),
    ...sections,
    ...other(after, PART_SAID.build)
  ];
}
