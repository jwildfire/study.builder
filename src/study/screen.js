// The study view's screen: what the study is, what to do with it, and
// study.viewer to look through it, with the overview and the schedule as its
// first views.

import { PHASES } from '../engine/core.js';
import { zipOf } from '../engine/zip.js';
import { savedOf } from '../engine/saved.js';
import { protocolSaid } from '../engine/protocol.js';
import { mountViewer } from '../viewer/widget.js';
import { fromBuilt } from '../viewer/built.js';
import { count } from '../shared/dom.js';
import { adverse, eventsByArm } from './adverse.js';
import { efficacy, efficacyResults } from './efficacy.js';
import { pooledEvents, rbqm, safety, siteResults } from './operations.js';
import { overview } from './overview.js';
import { pipeline } from './pipeline.js';
import { protocolView } from './protocol.js';
import { scheduleGrid } from './schedule.js';
import { scrolling, stopScrolling } from './scroll.js';

/**
 * Draw the study view.
 * @param {Object} context `el`, `button` and `id` (from `domOf`), the `study`, and what the page around it allows: `studyOnly`, `operations` (false to leave the RBQM and Safety views to the page around it), `theme`, `save`, `viewing`, `onChange`, `shelf`, `keep`, `onStudy`, `useLabel`, `listed`, `go`, `saidLine`; and `isOpen(key)` and `setOpen(key, open)`, which keep whether the head's Save or download panel (`files`) is open across draws without drawing again.
 * @returns {{page: Element, viewer: Object}} The screen, and the viewer mounted in it.
 */
export function studyScreen(context) {
  const {
    el,
    button,
    study,
    studyOnly = false,
    operations = true,
    theme = null,
    save,
    overviewTop = null,
    viewing = {},
    onChange = null,
    shelf = null,
    keep = null,
    onStudy = null,
    useLabel = 'Use this study',
    listed = () => false,
    go = () => {},
    saidLine = () => null,
    isOpen = () => false,
    setOpen = () => {},
    id = (key) => `sb-study-${key}`
  } = context;
  const page = el('div', 'sb-screen');
  page.dataset.screen = 'study';
  page.dataset.built = study.id;
  // A page with its own list of studies shows the study alone: no head.
  if (!studyOnly) {
    const top = el('div', 'sb-study-top');
    const head = el('div', 'sb-head');
    const words = el('div');
    if (listed()) words.append(button('sb-link', '← Studies', () => go('library'), 'back'));
    const title = el('div', 'sb-title');
    const state = el(
      'span',
      'sb-pill',
      study.opened ? 'Opened, not built' : `Built in ${Number(study.seconds).toFixed(1)} s`
    );
    state.dataset.kind = study.opened ? 'saved' : 'ready';
    title.append(el('h2', null, study.id), state);
    words.append(title);

    // At most three buttons: the settings, the files, and what the page does
    // with the study, the one main action.
    const actions = el('div', 'sb-row sb-study-actions');
    actions.append(button('', 'Customize and rebuild', () => go('describe'), 'change'));
    const panel = el('div', 'sb-files');
    panel.id = id('files');
    let filesOpen = false;
    // Opened and closed where it is: the viewer below is not drawn again.
    const showFiles = (open) => {
      filesOpen = open;
      panel.hidden = !open;
      panel.dataset.open = String(open);
      opener.setAttribute('aria-expanded', String(open));
      setOpen('files', open);
    };
    const opener = button('', 'Save or download', () => showFiles(!filesOpen), 'files');
    opener.setAttribute('aria-controls', panel.id);
    const mark = el('span', 'sb-more-mark');
    mark.setAttribute('aria-hidden', 'true');
    opener.append(mark);
    actions.append(opener);
    if (typeof onStudy === 'function') {
      actions.append(button('sb-primary', useLabel, () => onStudy(study), 'use'));
    }
    head.append(words, actions);

    // The ways to keep the study, a line each on what it gives.
    const choices = el('ul', 'sb-files-choices');
    const choice = (control, line) => {
      const item = el('li', 'sb-files-choice');
      const said = el('p', 'sb-soft', line);
      said.id = id(`files-${control.dataset.action}`);
      control.setAttribute('aria-describedby', said.id);
      item.append(control, said);
      choices.append(item);
    };
    if (shelf && shelf.available) {
      choice(
        button('', 'Save in this browser', () => keep(savedOf(study), 'This study'), 'save-study'),
        'Added to your study list, in this browser only.'
      );
    }
    choice(
      button(
        '',
        'Study file',
        () => save(`${study.id}.study.json`, JSON.stringify(savedOf(study)), 'application/json'),
        'download-study'
      ),
      'One .json file that opens here again, on any computer.'
    );
    const earlier = (study.history || []).length > 1;
    choice(
      button(
        '',
        'Download all (.zip)',
        () => {
          const { layers } = study.files();
          save(
            `${study.id}.zip`,
            zipOf([
              { name: 'manifest.json', text: `${JSON.stringify(study.manifest, null, 2)}\n` },
              { name: 'metadata.json', text: `${JSON.stringify(study.metadata, null, 2)}\n` },
              ...Object.entries(layers).flatMap(([layer, files]) =>
                files.map((file) => ({ ...file, name: `${layer}/${file.name}` }))
              ),
              // The earlier snapshots, when they were kept, each in a folder of its date.
              ...(study.history || []).slice(0, -1).flatMap((entry) => {
                const then = entry.study();
                return then
                  ? Object.entries(then.files().layers).flatMap(([layer, files]) =>
                      files.map((file) => ({
                        ...file,
                        name: `snapshots/${entry.date}/${layer}/${file.name}`
                      }))
                    )
                  : [];
              })
            ]),
            'application/zip'
          );
        },
        'zip'
      ),
      `Every table as a file, layer by layer, with the settings that made them${earlier ? ', and the earlier snapshots too' : ''}.`
    );
    panel.append(choices);
    if (study.manifest) {
      const key = el('span', 'sb-key', `${study.manifest.key.slice(7, 15)}…`);
      key.title = study.manifest.key;
      key.dataset.key = study.manifest.key;
      const line = el('p', 'sb-soft sb-files-key');
      line.append('Key ', key, ' The same tables always give the same key.');
      panel.append(line);
    }
    showFiles(isOpen('files'));
    top.append(head, panel);
    page.append(top);
  }

  // The snapshot that is shown: the last, unless the reader was at another.
  const kept = study.history || [];
  let shown = (viewing.snapshot && study.at && study.at(viewing.snapshot)) || study;
  let viewer = null;
  let where = { view: viewing.view, table: viewing.table };
  const tell = () => {
    if (typeof onChange !== 'function') return;
    onChange(kept.length > 1 ? { ...where, snapshot: shown.snapshotDate } : where);
  };

  const args = study.args;
  const facts = el('div', 'sb-facts-row');
  const phaseOf = PHASES.find((entry) => entry.id === args.phase);
  for (const fact of [
    phaseOf ? phaseOf.label : args.phase,
    args.therapeutic_area,
    count(args.participants, 'participant'),
    count(args.sites, 'site'),
    count(args.months, 'month'),
    args.seed === undefined ? 'No seed' : `Seed ${args.seed}`
  ]) {
    facts.append(el('span', 'sb-fact', String(fact)));
  }
  // A study that kept its monthly snapshots can be looked at as it stood at any.
  if (kept.length > 1) {
    const pick = el('label', 'sb-fact sb-snapshot');
    const select = el('select');
    select.name = 'snapshot';
    for (const entry of kept) {
      const option = el(
        'option',
        null,
        `${entry.date} · ${entry.number} of ${kept.length}${entry.problem ? ' · not built' : ''}`
      );
      option.value = entry.date;
      option.disabled = Boolean(entry.problem);
      option.selected = entry.date === shown.snapshotDate;
      if (entry.problem) option.title = entry.problem;
      select.append(option);
    }
    select.onchange = () => {
      const next = study.at(select.value);
      if (!next) return;
      shown = next;
      page.dataset.snapshot = shown.snapshotDate;
      viewer.setStudy(fromBuilt(shown), { keep: true });
      tell();
    };
    pick.append(el('span', null, 'Snapshot'), select);
    facts.append(pick);
  }
  page.dataset.snapshot = shown.snapshotDate;
  page.append(facts);
  const line = studyOnly ? null : saidLine();
  if (line) page.append(line);

  const holder = el('div', 'sb-viewer');
  page.append(holder);
  const results = efficacyResults(study);
  const sites = operations && siteResults(study);
  const pooled = operations && pooledEvents(study);
  const byArm = eventsByArm(study);
  // The sections the views sit under, each with a line on what it holds.
  // Reporting here is the study's results by arm, not the data layer of that
  // name, which is under Data.
  const sections = [
    { id: 'overview', label: 'Overview', views: ['overview'] },
    {
      id: 'design',
      label: 'Design',
      about: 'The protocol this study was simulated from.',
      views: ['protocol', 'schedule']
    },
    {
      id: 'data',
      label: 'Data',
      about: 'Every table, layer by layer, and how each was made.',
      views: ['tables', 'columns', 'pipeline']
    },
    {
      id: 'operations',
      // With neither of its own views, the section is One participant alone.
      label: sites || pooled ? 'Operations' : 'One participant',
      about:
        sites && pooled
          ? 'Site metrics and flags, safety, and one participant at a time.'
          : sites
            ? 'Site metrics and flags, and one participant at a time.'
            : pooled
              ? 'Safety across every arm, and one participant at a time.'
              : 'One participant at a time.',
      views: ['rbqm', 'safety', 'participant']
    },
    {
      id: 'reporting',
      label: 'Reporting',
      about:
        results && byArm
          ? 'Efficacy and adverse events by arm.'
          : results
            ? 'Efficacy by arm.'
            : 'Adverse events by arm.',
      views: ['efficacy', 'adverse']
    }
  ];

  // After the viewer draws a view the reader went to, the viewer's top is in
  // sight and the keyboard is on the view's tab (or the control asked for),
  // not lost on the page.
  const doc = holder.ownerDocument;
  const quote = (text) => String(text).replace(/["\\]/g, '\\$&');
  const arrive = (...selectors) => {
    if (holder.getBoundingClientRect().top < 0 && typeof holder.scrollIntoView === 'function') {
      holder.scrollIntoView({ block: 'start' });
    }
    const active = doc.activeElement;
    if (active && active !== doc.body && holder.contains(active)) return;
    for (const selector of selectors) {
      const node = holder.querySelector(selector);
      if (!node) continue;
      node.focus({ preventScroll: true });
      if (doc.activeElement === node) return;
    }
  };
  const sectionOf = (view) => sections.find((one) => one.views.includes(view));
  // Go to a view from the overview's cards.
  const showView = (view) => {
    viewer.show(view);
    const section = sectionOf(view);
    arrive(
      `.sv-subviews [data-view="${quote(view)}"]`,
      section ? `[data-section="${quote(section.id)}"]` : '.sv-views [aria-selected="true"]'
    );
  };
  // A table opened from a view of the page's own is shown in the Tables view.
  const open = (table) => {
    viewer.show('tables');
    viewer.open(table);
  };
  // A layer's name on the overview opens its first table.
  const openLayer = (table) => {
    open(table);
    arrive(
      `.sv-rail [data-table="${quote(table)}"]`,
      '.sv-jump select',
      '.sv-subviews [data-view="tables"]'
    );
  };
  // The places the overview offers, for the parts of the study it has.
  const places = () => {
    const out = [];
    const layers = shown.layers.filter((layer) => layer.tables.length);
    const tables = layers.reduce((sum, layer) => sum + layer.tables.length, 0);
    if (tables) {
      // "Raw" reads as raw in a sentence; a name like ADaM keeps its letters.
      const word = (label) => (/^[A-Z][a-z]+$/.test(label) ? label.toLowerCase() : label);
      const first = word(layers[0].label);
      const last = word(layers.at(-1).label);
      out.push({
        view: 'tables',
        title: 'Browse the tables',
        line:
          layers.length > 1
            ? `${count(tables, 'table')} in ${count(layers.length, 'layer')}, ${first} to ${last}.`
            : `${count(tables, 'table')} in the ${first} layer.`
      });
    }
    if (sites) {
      const now = siteResults(shown);
      out.push({
        view: 'rbqm',
        title: 'Check the sites',
        line: `Risk metrics for ${now ? count(now.sites.length, 'site') : 'each site'}, with the ones that stand out flagged.`
      });
    } else if (pooled) {
      out.push({
        view: 'safety',
        title: 'Check safety',
        line: 'Adverse events across every arm together, by term and body system.'
      });
    } else {
      out.push({
        view: 'participant',
        title: 'Follow one participant',
        line: 'Every record of one participant, table by table.'
      });
    }
    if (results || byArm) {
      out.push({
        view: results ? 'efficacy' : 'adverse',
        title: 'See the results',
        line:
          results && byArm
            ? 'Efficacy and adverse events by arm.'
            : results
              ? 'Efficacy by arm.'
              : 'Adverse events by arm.'
      });
    }
    if (study.protocol) {
      const arms = (study.protocol.arms || []).length;
      const visits = count(study.protocol.visits.length, 'visit');
      out.push({
        view: 'protocol',
        title: 'Read the protocol',
        line: `${arms ? `${count(arms, 'arm')}, ` : ''}${visits} on its schedule.`
      });
    }
    return out;
  };
  // An address kept from before the Design view became Protocol still opens.
  const openingView = viewing.view === 'design' ? 'protocol' : viewing.view;
  // The viewer draws a view again from nothing on every press. Before it does,
  // each view stops what it started: the size watchers of its scrolling boxes,
  // and whatever the page's own part of the Overview gave to stop.
  const stoppable = (list) =>
    list.map((one) => ({
      ...one,
      render: (box) => {
        const given = one.render(box);
        return () => {
          stopScrolling(box);
          if (typeof given === 'function') given();
        };
      }
    }));
  viewer = mountViewer(holder, {
    study: fromBuilt(shown),
    theme,
    save,
    view: openingView,
    table: viewing.table,
    views: stoppable([
      {
        id: 'overview',
        label: 'Overview',
        render: (box) =>
          overview({ el, button }, shown, box, study, {
            next: places(),
            show: showView,
            open: openLayer,
            top: overviewTop
          })
      },
      // The protocol the build followed, when it followed one: all of it, then
      // its visits by activities.
      ...(study.protocol
        ? [
            {
              id: 'protocol',
              label: 'Protocol',
              render: (box) => protocolView({ el }, study.protocol, box)
            },
            {
              id: 'schedule',
              label: 'Schedule',
              render: (box) => {
                box.append(
                  el(
                    'p',
                    'sb-soft',
                    `${study.protocol.title || study.protocol.name}: ${protocolSaid(study.protocol)}.`
                  ),
                  scrolling(scheduleGrid({ el }, study.protocol), 'Schedule of activities')
                );
              }
            }
          ]
        : []),
      // What the study was asked to be, and the workflows that built it.
      {
        id: 'pipeline',
        label: 'Pipeline',
        render: (box) => pipeline({ el, button }, shown, box, { save, open })
      },
      // The study as the people running it watch it: no arm is named.
      ...(sites
        ? [
            {
              id: 'rbqm',
              label: 'RBQM',
              render: (box) => rbqm({ el, button }, shown, box, { open })
            }
          ]
        : []),
      ...(pooled
        ? [
            {
              id: 'safety',
              label: 'Safety',
              render: (box) => safety({ el, button }, shown, box, { open })
            }
          ]
        : []),
      // What the study found, by arm.
      ...(results
        ? [
            {
              id: 'efficacy',
              label: 'Efficacy',
              render: (box) => efficacy({ el }, shown, box)
            }
          ]
        : []),
      ...(byArm
        ? [
            {
              id: 'adverse',
              label: 'Adverse events',
              render: (box) => adverse({ el }, shown, box, results ? results.reference : null)
            }
          ]
        : [])
    ]),
    sections,
    onChange: (at) => {
      where = at;
      tell();
    }
  });
  return { page, viewer };
}
