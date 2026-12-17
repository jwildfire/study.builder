// The portfolio: the studies a reader can have at once (ready-made, and saved
// in this browser) and the settings that build one. The way in.

import { PHASES } from '../engine/core.js';
import { openPreset } from '../engine/saved.js';
import { count } from '../shared/dom.js';

/** A study's size, in a line: `150 participants · 20 sites · 9 months`. */
export function sizeSaid(settings) {
  return `${count(settings.participants, 'participant')} · ${count(settings.sites, 'site')} · ${count(settings.months, 'month')}`;
}

/**
 * Draw the portfolio.
 * @param {Object} app The page's state and what it can do; see `src/app/widget.js`.
 * @returns {Element} The screen.
 */
export function portfolioScreen(app) {
  const {
    s,
    el,
    button,
    shelf,
    go,
    draw,
    say,
    take,
    show,
    attempt,
    saidLine,
    fileButton,
    refreshShelf,
    openDocument,
    links = {}
  } = app;

  const pill = (kind) => {
    const made = el(
      'span',
      'sb-pill',
      kind === 'saved' ? 'Saved by you' : kind === 'protocol' ? 'Protocol' : 'Ready-made'
    );
    made.dataset.kind = kind;
    return made;
  };

  function library() {
    const page = el('div', 'sb-screen');
    page.dataset.screen = 'library';
    const head = el('div', 'sb-head');
    const words = el('div');
    words.append(
      el('h2', null, 'Studies'),
      el('p', 'sb-lede', 'Open one that is ready, or build your own.')
    );
    const actions = el('div', 'sb-actions');
    actions.append(
      fileButton('sb-quiet'),
      button(
        'sb-primary',
        'New study',
        () => (links.builder ? links.builder(null, {}) : go('describe')),
        'new'
      )
    );
    head.append(words, actions);
    page.append(head);
    const line = saidLine();
    if (line) page.append(line);

    const forget = (entry) => async () => {
      await shelf.remove(entry.id);
      say(`${entry.name} is no longer saved in this browser.`);
      await refreshShelf();
    };
    const ready = [
      ...s.shelved
        .filter((entry) => entry.kind === 'study')
        .map((entry) => ({
          id: `shelf:${entry.id}`,
          kind: 'saved',
          name: entry.name,
          size: entry.size.replace(/, /g, ' · '),
          note: `Saved ${String(entry.saved).slice(0, 10)}, in this browser only`,
          open: async () =>
            openDocument(await shelf.open(entry.id), `${entry.name}, saved in this browser`),
          settings: async () => (await shelf.open(entry.id)).settings,
          remove: forget(entry)
        })),
      ...s.presets
        .filter((preset) => preset.study)
        .map((preset) => ({
          id: `preset:${preset.id}`,
          kind: 'ready',
          name: preset.name,
          size: sizeSaid(preset.settings),
          note: preset.about,
          megabytes: preset.megabytes,
          sizeSettings: preset.settings,
          settings: async () => preset.settings,
          open: async () => {
            take(preset.settings);
            say(`Fetching ${preset.name}…`);
            draw();
            const opened = await openPreset(preset);
            s.builds += 1;
            show(opened.study, `Opened ${preset.name}, a ready-made study. Nothing was built.`);
          }
        }))
    ];
    const plain = [
      ...s.shelved
        .filter((entry) => entry.kind === 'config')
        .map((entry) => ({
          id: `shelf:${entry.id}`,
          kind: 'saved',
          name: entry.name,
          size: entry.size.replace(/, /g, ' · '),
          note: `Saved ${String(entry.saved).slice(0, 10)}, in this browser only`,
          settings: async () => (await shelf.open(entry.id)).settings,
          remove: forget(entry)
        })),
      ...s.presets
        .filter((preset) => !preset.study)
        .map((preset) => ({
          id: `preset:${preset.id}`,
          kind: 'ready',
          name: preset.name,
          size: sizeSaid(preset.settings),
          note: preset.about,
          sizeSettings: preset.settings,
          settings: async () => preset.settings
        }))
    ];
    // A protocol a study can follow: no settings of its own yet, only its
    // schedule and design. Use puts it in the form.
    const protocols = (s.protocols || []).map((one) => {
      const phase = PHASES.find((entry) => entry.id === one.phase);
      return {
        id: `protocol:${one.id}`,
        kind: 'protocol',
        name: one.title && one.title !== one.name ? `${one.title} (${one.name})` : one.name,
        size: [
          one.participants ? `${count(Number(one.participants), 'participant')} planned` : '',
          count((one.arms || []).length, 'arm'),
          count(one.visits, 'visit')
        ]
          .filter(Boolean)
          .join(' · '),
        note: [
          [phase ? phase.label : one.phase, one.indication].filter(Boolean).join(', '),
          `${one.activities} activities scheduled, ${one.simulated} simulated`
        ]
          .filter(Boolean)
          .join('. '),
        fetched: async () => {
          const response = await fetch(one.url);
          if (!response.ok) throw new Error(`The protocol ${one.name} could not be fetched.`);
          return response.json();
        },
        // The study kept for the protocol, when the page has one.
        ...(one.study
          ? {
              megabytes: one.megabytes,
              saved: [
                one.built && one.built.name,
                one.built && one.built.participants
                  ? `${count(Number(one.built.participants), 'participant')} simulated`
                  : ''
              ]
                .filter(Boolean)
                .join(', '),
              open: async () => {
                say(`Fetching the study saved for ${one.name}…`);
                draw();
                const opened = await openPreset({
                  name: one.name,
                  study: one.study,
                  key: one.key,
                  settings: null
                });
                s.builds += 1;
                show(
                  opened.study,
                  `Opened the study saved for the protocol ${one.name}. Every row is simulated. Nothing was built.`
                );
              }
            }
          : {})
      };
    });
    // Three groups, each a list of rows: what this reader saved, the
    // ready-made studies, and the protocols a study can follow. A row says
    // what it is and how big; its Details say the rest.
    const groups = [
      {
        list: 'saved',
        title: 'Saved in this browser',
        rows: [
          ...ready.filter((one) => one.kind === 'saved').map((one) => ({ ...one, data: true })),
          ...plain.filter((one) => one.kind === 'saved').map((one) => ({ ...one, data: false }))
        ]
      },
      {
        list: 'ready',
        title: 'Ready-made studies',
        rows: [
          ...ready.filter((one) => one.kind !== 'saved').map((one) => ({ ...one, data: true })),
          ...plain.filter((one) => one.kind !== 'saved').map((one) => ({ ...one, data: false }))
        ]
      },
      {
        list: 'protocols',
        title: 'From real protocols',
        rows: protocols.map((one) => ({ ...one, data: Boolean(one.open) }))
      }
    ];
    for (const group of groups) {
      if (!group.rows.length) continue;
      page.append(section(group));
    }
    page.append(
      el(
        'p',
        'sb-soft sb-foot',
        'Every row is synthetic. A saved study stays in this browser and is sent nowhere; a study file can be shared like any other file.'
      )
    );
    return page;
  }

  /** What a group's rows have in common, in a line under its heading. */
  function groupSaid({ list, rows }) {
    const some = rows.filter((one) => one.data).length;
    if (list === 'saved') return 'Kept in this browser only.';
    if (list === 'ready') {
      if (some === rows.length) return 'Simulated ahead of time. Each opens at once.';
      if (!some) return 'Settings to build a study from, in the study builder.';
      return 'Simulated ahead of time. One marked Settings only is built in the study builder first.';
    }
    if (some === rows.length) return 'Each comes with a study simulated on its schedule.';
    if (!some) return 'The study builder simulates a study that follows one.';
    return 'Some come with a study simulated on their schedule; the study builder simulates one for the rest.';
  }

  function section(group) {
    const box = el('section', 'sb-list');
    box.dataset.list = group.list;
    const heading = el('h3', null, group.title);
    heading.id = app.id(`list-${group.list}`);
    heading.append(' ', el('span', 'sb-list-count', String(group.rows.length)));
    box.setAttribute('aria-labelledby', heading.id);
    box.append(heading, el('p', 'sb-soft', groupSaid(group)));
    const list = el('ul', 'sb-studies');
    for (const one of group.rows) list.append(studyRow(one));
    box.append(list);
    return box;
  }

  // A ready-made study's name can end in its size ("…: 150 participants at
  // 20 sites"), which the row says under it already. The row shows the part
  // before; the full name stays in the details and the buttons' labels.
  function shortName(one) {
    if (!one.sizeSettings) return one.name;
    const at = one.name.lastIndexOf(': ');
    if (at < 1) return one.name;
    const { participants, sites } = one.sizeSettings;
    const tail = `${count(participants, 'participant')} at ${count(sites, 'site')}`;
    return one.name.slice(at + 2) === tail ? one.name.slice(0, at) : one.name;
  }

  function studyRow(one) {
    const isProtocol = one.kind === 'protocol';
    const key = `row:${one.id}`;
    const open = app.isOpen(key);
    const row = el('li', 'sb-study');
    if (one.data) row.dataset.study = one.id;
    if (isProtocol) row.dataset.protocol = one.id;
    else if (!one.data) row.dataset.settings = one.id;
    const kind = one.data ? 'ready' : isProtocol ? 'protocol' : 'settings';
    row.dataset.data = kind;
    const badge = () => {
      const made = el(
        'span',
        'sb-data',
        one.data ? 'Data ready' : isProtocol ? 'Protocol only' : 'Settings only'
      );
      made.dataset.data = kind;
      return made;
    };

    const main = el('div', 'sb-study-main');
    const shown = shortName(one);
    main.append(el('strong', 'sb-study-name', shown));
    if (!one.data) main.append(badge());
    main.append(el('span', 'sb-study-size', one.size || ''));

    const act = el('div', 'sb-study-act');
    // Every row is a study's configuration, and opens in the builder. One
    // whose build is kept (it has data) opens as a study too.
    if (one.data) {
      // A page that shows a study elsewhere is told which; else it is opened here.
      const opening = button(
        'sb-primary',
        'Open',
        () => (links.study ? links.study(one.id) : attempt(one.open)),
        'open'
      );
      opening.setAttribute('aria-label', `Open the study ${one.name}`);
      act.append(opening);
    }
    const configure = button(
      one.data ? 'sb-quiet' : 'sb-primary',
      one.data ? 'Customize' : 'Set up and build',
      () => {
        if (links.builder) return links.builder(one.id, {});
        return attempt(async () => {
          if (isProtocol) return openDocument(await one.fetched(), 'from the study list');
          take(await one.settings());
          s.problems = [];
          say('');
          return go('describe');
        });
      },
      'configure'
    );
    configure.setAttribute(
      'aria-label',
      one.data
        ? `Customize ${one.name} in the study builder`
        : `Set up and build ${one.name} in the study builder`
    );
    act.append(configure);

    const more = el('div', 'sb-study-more');
    more.id = app.id(key);
    const details = button(
      'sb-quiet sb-study-details',
      'Details',
      () => app.toggle(key),
      'details'
    );
    details.dataset.more = key;
    details.setAttribute('aria-expanded', String(open));
    details.setAttribute('aria-controls', more.id);
    details.setAttribute('aria-label', `Details of ${one.name}`);
    const mark = el('span', 'sb-more-mark');
    mark.setAttribute('aria-hidden', 'true');
    details.append(mark);
    act.append(details);

    if (one.note) more.append(el('p', 'sb-study-about', one.note));
    const facts = el('dl', 'sb-study-facts');
    const fact = (term, ...said) => {
      const value = el('dd');
      value.append(...said);
      facts.append(el('dt', null, term), value);
    };
    if (shown !== one.name) fact('Name', one.name);
    const sentence = one.data
      ? `Opens at once${one.megabytes ? `, ${one.megabytes} MB` : ''}${one.saved ? `: ${one.saved}` : ''}.`
      : isProtocol
        ? 'A study can follow it; the builder makes the data.'
        : 'The builder makes the data: about a minute the first time.';
    if (one.data) fact('Data', badge(), el('span', null, sentence));
    else fact('Data', sentence);
    fact('From', pill(one.kind));
    more.append(facts);
    if (one.remove) {
      const remove = button('sb-quiet', 'Remove', () => attempt(one.remove), 'remove');
      remove.setAttribute('aria-label', `Remove ${one.name} from this browser`);
      const line = el('div', 'sb-row');
      line.append(remove);
      more.append(line);
    }
    more.hidden = !open;

    row.append(main, act, more);
    return row;
  }

  return library();
}
