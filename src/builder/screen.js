// The study builder: the form. Six basics (name, phase, area and the size)
// and one Build button are all a reader must see. Everything else is an
// option row, closed until opened, whose head says what it is set to now:
// the protocol, its schedule and efficacy score when there is one, the
// layers, the raw domains, the assumptions and the run settings. Beside the
// form (below it, in a narrow box) is what building will give.

import {
  AREAS,
  DOMAINS,
  LAYERS,
  LIMITS,
  OUTLIERS,
  PHASES,
  profileSaid,
  ASSUMED,
  SNAPSHOTS,
  readAssumptions,
  readEfficacy,
  readSettings,
  referenceArm,
  withLayerNeeds,
  withNeeds,
  withPhase
} from '../engine/core.js';
import { DOWNLOADS } from '../engine/build.js';
import { configOf } from '../engine/saved.js';
import { studyPartsOf, studyYamlOf } from '../engine/studyyaml.js';
import { zipOf } from '../engine/zip.js';
import {
  armNames,
  armsSaid,
  efficacyOf,
  notesInShort,
  planOf,
  protocolSaid,
  protocolSettings,
  readProtocol
} from '../engine/protocol.js';
import { scheduleGrid } from '../study/schedule.js';
import { count, messageOf } from '../shared/dom.js';

/** The steps of a build, in order, each with its words. */
export const STAGES = Object.freeze([
  Object.freeze({ id: 'runtime', label: 'Start R in this browser' }),
  Object.freeze({ id: 'packages', label: 'Install R’s packages' }),
  Object.freeze({ id: 'files', label: 'Fetch the simulator (a modified copy of gsm.datasim)' }),
  Object.freeze({ id: 'simulate', label: 'Simulate the study and build its layers' })
]);

/** Said under the number of sites when it is one. */
const ONE_SITE_SAID =
  'With one site there are no site comparisons: the site metrics measure that site against itself.';

/** What pressing Build downloads the first time, in a sentence. */
export function downloadsSaid(downloads = DOWNLOADS) {
  const total = Math.round(downloads.reduce((sum, entry) => sum + entry.megabytes, 0));
  return `First build in this browser: about a minute and ${total} MB, to start R. Later builds take seconds. No study data is sent anywhere: R and its packages are downloaded from webr.r-wasm.org and repo.r-wasm.org.`;
}

/**
 * Which row of the form a problem is in, by its words: null for the six
 * basics, which are always in view. A problem with the protocol itself is in
 * its schedule.
 */
const ROWS = [
  ['efficacy', /efficacy|^The difference for |^The lowest score/],
  ['assumptions', /leave early|is not an arm of this study|drug events|assumptions cannot/],
  ['run', /outliers|seed|snapshots/],
  ['domains', /domain/],
  ['layers', /^Not a layer /]
];
const BASICS =
  /^(Participants|Sites|Months) must|^Sites must be no more|^The study needs a name|^Choose a phase|^Choose a therapeutic area/;
function rowOf(problem, withProtocol) {
  const found = ROWS.find(([, pattern]) => pattern.test(problem));
  if (found) return found[0] === 'efficacy' && !withProtocol ? null : found[0];
  if (BASICS.test(problem)) return null;
  return withProtocol ? 'schedule' : null;
}

/** The refusals whose rows were opened: each is opened once, so a row closed after stays closed. */
const refusals = new WeakSet();

/** Take a protocol: the form is filled from it, and its schedule is the form's. */
export function takeProtocol(app, protocol, from) {
  const { s, say, go } = app;
  const filled = protocolSettings(protocol, LIMITS);
  const { domains, ...settings } = filled.settings;
  // The score the protocol points at, when it points at one: simulated with no
  // difference between the arms until the reader says one.
  s.form = { ...s.form, ...settings, protocol, efficacy: efficacyOf(protocol) };
  for (const id of domains) {
    if (DOMAINS.some((domain) => domain.id === id && !domain.core)) s.chosen.add(id);
  }
  say(
    [
      `The protocol ${protocol.name} is in the form, ${from}: ${protocolSaid(protocol)}.`,
      ...filled.notes,
      // What the reader left out of the file, as it says it.
      ...notesInShort(protocol),
      'Build makes a study on its schedule.'
    ].join(' ')
  );
  go('describe');
}

/**
 * Draw the builder's form.
 * @param {Object} app The page's state and what it can do; see `src/app/widget.js`.
 * @returns {Element} The screen.
 */
export function builderScreen(app) {
  const {
    s,
    el,
    button,
    shelf,
    builder,
    readyProtocols,
    save,
    go,
    draw,
    drawSoon,
    say,
    build,
    current,
    listed,
    keep,
    attempt,
    saidLine,
    fileButton,
    openDocument,
    more,
    id
  } = app;

  /** Change the form's protocol, and draw. A change that leaves it no protocol is said, not made. */
  function editProtocol(change) {
    const next = JSON.parse(JSON.stringify(s.form.protocol));
    change(next);
    try {
      s.form = {
        ...s.form,
        protocol: readProtocol({ ...next, source: { ...next.source, edited: true } })
      };
      s.problems = [];
    } catch (error) {
      s.problems = [messageOf(error)];
    }
    draw();
  }

  /** The protocol in the form: what it is, its file, and a way to remove it. */
  function protocolSection() {
    const protocol = s.form.protocol;
    const section = el('div', 'sb-protocol');
    section.dataset.protocol = protocol.name;
    const from =
      protocol.source.kind === 'usdm'
        ? `CDISC USDM ${protocol.source.version || ''}`.trim()
        : 'study.builder protocol';
    section.append(
      el(
        'p',
        'sb-soft',
        [
          `${protocol.title || protocol.name}. Read from ${from}${protocol.source.edited ? ', and changed here' : ''}.`,
          protocol.arms.length ? `Arms: ${armsSaid(protocol.arms)}.` : '',
          'Visits, vital signs and labs are made on this schedule.'
        ]
          .filter(Boolean)
          .join(' ')
      )
    );
    const acts = el('div', 'sb-row');
    acts.append(
      button(
        '',
        'Protocol file',
        () =>
          save(
            `${s.form.name}.protocol.json`,
            `${JSON.stringify(s.form.protocol, null, 2)}\n`,
            'application/json'
          ),
        'download-protocol'
      ),
      button(
        'sb-link',
        'Remove the protocol',
        () => {
          s.form = { ...s.form, protocol: null, efficacy: null };
          say('The protocol is removed. The study will have the simulator’s own eight visits.');
          draw();
        },
        'remove-protocol'
      )
    );
    section.append(acts);
    return section;
  }

  /** The protocol's schedule of activities, as a grid that takes changes. */
  function scheduleSection() {
    const section = el('div', 'sb-protocol');
    section.append(
      el(
        'p',
        'sb-soft',
        'Each column is a visit and each row an activity. Change a visit’s day, tick what is done at it, or remove it.'
      ),
      scheduleGrid({ el }, s.form.protocol, {
        change: editProtocol,
        disabled: s.phase === 'building'
      })
    );
    const acts = el('div', 'sb-row');
    acts.append(
      button(
        '',
        'Add a visit',
        () =>
          editProtocol((next) => {
            const last = Math.max(...next.visits.map((visit) => visit.day));
            let number = next.visits.length + 1;
            while (next.visits.some((visit) => visit.name === `Visit ${number}`)) number += 1;
            const added = `added-${Date.now().toString(36)}-${number}`;
            next.visits.push({
              id: added,
              name: `Visit ${number}`,
              day: last + 7,
              before: 0,
              after: 0
            });
            next.schedule[added] = [];
          }),
        'add-visit'
      )
    );
    section.append(acts);
    return section;
  }

  /** About how likely a difference is to be seen, two-sided at 0.05, with `n` in each arm. */
  const power = (difference, sd, n) => {
    if (!difference || !(sd > 0) || !(n > 1)) return null;
    const z = Math.abs(difference) / (sd * Math.sqrt(2 / n)) - 1.96;
    // The normal distribution's share below z (Abramowitz and Stegun 26.2.17).
    const t = 1 / (1 + 0.2316419 * Math.abs(z));
    const tail =
      Math.exp((-z * z) / 2) *
      0.3989423 *
      t *
      (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
    return z >= 0 ? 1 - tail : tail;
  };

  /**
   * The efficacy score: which one, where it is measured, and what the
   * simulator assumes of it for each arm. Null when the protocol points at no
   * score that could be simulated.
   */
  function efficacySection() {
    const protocol = s.form.protocol;
    const pointed = efficacyOf(protocol);
    const on = s.form.efficacy;
    if (!pointed && !on) return null;
    const section = el('div', 'sb-efficacy-form');
    const busy = s.phase === 'building';
    const set = (change) => {
      s.form = { ...s.form, efficacy: { ...s.form.efficacy, ...change } };
    };
    const toggle = el('div', 'sb-seg');
    toggle.setAttribute('role', 'group');
    for (const [value, label] of [
      ['on', 'Simulate it'],
      ['off', 'Leave it out']
    ]) {
      const one = el('button', null, label);
      one.type = 'button';
      one.dataset.efficacy = value;
      one.setAttribute('aria-pressed', String((value === 'on') === Boolean(on)));
      one.disabled = busy;
      one.onclick = () => {
        s.form = { ...s.form, efficacy: value === 'on' ? on || pointed : null };
        draw();
      };
      toggle.append(one);
    }
    const shown = on || pointed;
    section.append(
      el(
        'p',
        'sb-soft',
        `${shown.endpoint || shown.name}. Measured at ${shown.visits.join(', ')}. The protocol says which score and where; the numbers below are yours, and are sent to the simulator beside it.`
      ),
      toggle
    );
    if (!on) return section;

    const number = (name, value, onInput, label) => {
      const control = el('input', 'sb-input');
      control.type = 'number';
      control.step = 'any';
      control.name = name;
      control.value = value === null || value === undefined ? '' : String(value);
      control.disabled = busy;
      if (label) control.setAttribute('aria-label', label);
      control.oninput = () => onInput(control.value);
      control.onchange = () => drawSoon();
      return control;
    };
    const title = el('input', 'sb-input');
    title.name = 'efficacy-name';
    title.value = on.name || '';
    title.disabled = busy;
    title.oninput = () => set({ name: title.value });
    const better = el('div', 'sb-seg');
    better.setAttribute('role', 'group');
    for (const [value, label] of [
      ['lower', 'Lower'],
      ['higher', 'Higher']
    ]) {
      const one = el('button', null, label);
      one.type = 'button';
      one.dataset.better = value;
      one.setAttribute('aria-pressed', String((on.better || 'lower') === value));
      one.disabled = busy;
      one.onclick = () => {
        set({ better: value });
        draw();
      };
      better.append(one);
    }
    const first = el('div', 'sb-fields');
    first.append(field('Score', title, 2), field('Better is', better, 1.4));
    section.append(first);

    const reference = referenceArm(protocol.arms);
    const last = on.visits.at(-1);
    const each = Math.floor((Number(s.form.participants) || 0) / (protocol.arms.length || 1));
    const arms = el('table', 'sb-table sb-efficacy-arms');
    const head = el('tr');
    for (const said of ['Arm', `Difference from ${reference} at ${last}`, 'Chance of seeing it']) {
      head.append(el('th', null, said));
    }
    const thead = el('thead');
    thead.append(head);
    const body = el('tbody');
    for (const arm of armNames(protocol.arms)) {
      const row = el('tr');
      row.dataset.arm = arm;
      const name = el('td', null, arm);
      const cell = el('td');
      const chance = el('td', 'sb-soft');
      if (arm === reference) {
        const pill = el('span', 'sb-pill', 'Reference');
        pill.dataset.kind = 'none';
        name.append(' ', pill);
        cell.textContent = '0';
      } else {
        const effect = (on.effects || {})[arm];
        cell.append(
          number(
            `efficacy-effect-${arm}`,
            effect === undefined ? 0 : effect,
            (value) => set({ effects: { ...(s.form.efficacy.effects || {}), [arm]: value } }),
            `Difference from ${reference} for ${arm}`
          )
        );
        const likely = power(Number(effect), Number(on.sd), each);
        chance.textContent =
          likely === null ? 'No difference to see' : `About ${Math.round(likely * 100)}%`;
      }
      row.append(name, cell, chance);
      body.append(row);
    }
    arms.append(thead, body);
    section.append(arms);

    const second = el('div', 'sb-fields');
    second.append(
      field(
        'Baseline mean',
        number('efficacy-baseline', on.baseline, (value) => set({ baseline: value }))
      ),
      field(
        'Standard deviation of change',
        number('efficacy-sd', on.sd, (value) => set({ sd: value }))
      ),
      field(
        `Change on ${reference} by ${last}`,
        number('efficacy-change', on.change, (value) => set({ change: value })),
        1.4
      ),
      field(
        'Lowest score',
        number('efficacy-min', on.min, (value) => set({ min: value }))
      ),
      field(
        'Highest score',
        number('efficacy-max', on.max, (value) => set({ max: value }))
      )
    );
    section.append(second);
    const read = readEfficacy(on, protocol);
    section.append(
      el(
        'p',
        'sb-soft',
        read.problems.length
          ? read.problems.join(' ')
          : `The chance is arithmetic on these numbers for ${each} participants in each arm, two-sided at 0.05, were all of them to reach ${last}. It writes no data. Participants who have not reached ${last} when the study is looked at, or who left, make the real chance lower.`
      )
    );
    return section;
  }

  /**
   * What the simulator assumes of any study, with or without a protocol: the
   * share who leave early, and how adverse events follow the arm.
   */
  function assumptionsSection() {
    const section = el('div', 'sb-efficacy-form');
    const held = s.form.assumptions || {};
    const set = (change) => {
      s.form = { ...s.form, assumptions: { ...(s.form.assumptions || {}), ...change } };
    };
    const number = (name, value, onInput, { min, max } = {}) => {
      const control = el('input', 'sb-input');
      control.type = 'number';
      control.step = 'any';
      control.name = name;
      if (min !== undefined) control.min = String(min);
      if (max !== undefined) control.max = String(max);
      control.value = value === null || value === undefined ? '' : String(value);
      control.disabled = s.phase === 'building';
      control.oninput = () => onInput(control.value);
      control.onchange = () => drawSoon();
      return control;
    };
    const fields = el('div', 'sb-fields');
    fields.append(
      field(
        'Share who leave early',
        number(
          'assumptions-dropout',
          held.dropout === undefined ? ASSUMED.dropout : held.dropout,
          (value) => set({ dropout: value }),
          { min: 0, max: 0.9 }
        ),
        1.6,
        { hint: '0 to 0.9' }
      ),
      field(
        'Drug-type adverse events on an active arm',
        number(
          'assumptions-events',
          held.eventRatio === undefined ? ASSUMED.eventRatio : held.eventRatio,
          (value) => set({ eventRatio: value }),
          { min: 0.1, max: 5 }
        ),
        2.4,
        { hint: 'Times placebo, above 0 to 5' }
      )
    );
    section.append(fields);
    const arms = s.form.protocol ? s.form.protocol.arms : undefined;
    const read = readAssumptions(s.form.assumptions || {}, arms ? { arms } : {});
    const share = read.assumptions ? read.assumptions.dropout : 0;
    section.append(
      el(
        'p',
        'sb-soft',
        read.problems.length
          ? read.problems.join(' ')
          : `${
              share
                ? `About ${Math.round(share * 100)} in 100 enrolled participants leave by the ${s.form.protocol ? 'last planned visit' : 'end of the study'}, spread evenly over it: nothing of theirs is dated after they go, and the completion tables say why.`
                : 'Nobody leaves early.'
            } Adverse event terms are a short hand-written list in the modified copy of gsm.datasim, not coded with MedDRA.`
      )
    );
    return section;
  }

  function segmented(name, options, onPick) {
    const group = el('div', 'sb-seg');
    group.setAttribute('role', 'group');
    group.dataset.group = name;
    for (const [value, label] of options) {
      const one = el('button', null, label);
      one.type = 'button';
      one.dataset[name] = value;
      one.setAttribute('aria-pressed', String(String(s.form[name]) === String(value)));
      one.disabled = s.phase === 'building';
      one.onclick = () => {
        onPick(value);
        draw();
      };
      group.append(one);
    }
    return group;
  }

  /**
   * A control with its label above it and, when given, a soft hint under it.
   * `grow` sizes it in a row of fields that wraps; 0 leaves it to the grid.
   */
  function field(labelText, control, grow = 1, { hint = '' } = {}) {
    const key = control.name || control.dataset.group || labelText;
    const wrap = el('div', 'sb-field');
    wrap.dataset.field = key;
    if (grow) {
      wrap.style.flexGrow = String(grow);
      // A wider control asks for more room before the row wraps.
      wrap.style.flexBasis = `${Math.round(grow * 6)}rem`;
    }
    let label;
    if (control.tagName === 'INPUT') {
      label = el('label', 'sb-label', labelText);
      control.id = id(`field-${key}`);
      label.htmlFor = control.id;
    } else {
      label = el('span', 'sb-label', labelText);
      label.id = id(`label-${key}`);
      control.setAttribute('aria-labelledby', label.id);
    }
    wrap.append(label, control);
    if (hint) {
      const said = el('span', 'sb-hint', hint);
      said.id = id(`hint-${key}`);
      control.setAttribute('aria-describedby', said.id);
      wrap.append(said);
    }
    return wrap;
  }

  function input(name, { type = 'text', min, max } = {}) {
    const control = el('input', 'sb-input');
    control.name = name;
    control.type = type;
    if (type === 'number') {
      control.inputMode = 'numeric';
      control.step = '1';
      if (min !== undefined) control.min = String(min);
      if (max !== undefined) control.max = String(max);
    }
    control.value = s.form[name] === null || s.form[name] === undefined ? '' : String(s.form[name]);
    control.disabled = s.phase === 'building';
    control.oninput = () => {
      s.form = { ...s.form, [name]: control.value };
    };
    control.onchange = () => drawSoon();
    return control;
  }

  /** The six things every study is: name, phase, area and size. */
  function basics() {
    const { participants, sites, months } = LIMITS;
    const trial = el('form', 'sb-trial');
    trial.noValidate = true;
    trial.onsubmit = (event) => {
      event.preventDefault();
      build();
    };
    trial.append(
      field('Name', input('name'), 0),
      field(
        'Phase',
        segmented(
          'phase',
          PHASES.map((entry) => [entry.id, entry.label.replace('Phase ', '')]),
          (value) => {
            s.form = withPhase(s.form, value);
          }
        ),
        0,
        { hint: 'Choosing a phase fills in a typical size.' }
      ),
      field(
        'Therapeutic area',
        segmented(
          'area',
          AREAS.map((area) => [area, area]),
          (value) => {
            s.form = { ...s.form, area: value };
          }
        ),
        0
      ),
      field('Participants', input('participants', { type: 'number', ...participants }), 0, {
        hint: `${participants.min} to ${participants.max}`
      }),
      sitesField(sites),
      field('Months', input('months', { type: 'number', ...months }), 0, {
        hint: `${months.min} to ${months.max}`
      })
    );
    return trial;
  }

  /**
   * The number of sites, and at one site a line that says what that leaves out:
   * gsm's site metrics measure each site against all of them, so one site is
   * measured against itself.
   */
  function sitesField(sites) {
    const wrap = field('Sites', input('sites', { type: 'number', ...sites }), 0, {
      hint: `${sites.min} to ${sites.max}`
    });
    if (Number(String(s.form.sites).trim()) === 1) {
      const control = wrap.querySelector('input');
      const said = el('span', 'sb-hint', ONE_SITE_SAID);
      said.id = id('note-one-site');
      said.dataset.note = 'one-site';
      control.setAttribute(
        'aria-describedby',
        [control.getAttribute('aria-describedby'), said.id].filter(Boolean).join(' ')
      );
      wrap.append(said);
    }
    return wrap;
  }

  /** The ready-made protocols and a file: how a protocol comes into the form. */
  function protocolAsk() {
    const ask = el(
      'p',
      'sb-soft sb-protocol-ask',
      'Have a protocol? Open a CDISC USDM study definition (the data form of an ICH M11 protocol) and the study is built on its schedule of activities.'
    );
    const parts = [ask];
    const opens = el('div', 'sb-row');
    opens.append(fileButton());
    parts.push(opens);
    if (readyProtocols.length) {
      // A ready-made protocol, to try with no file at hand.
      const ready = el('div', 'sb-ready');
      ready.append(el('span', 'sb-label', 'Or try a ready-made one'));
      const list = el('div', 'sb-row');
      for (const one of readyProtocols) {
        list.append(
          button(
            '',
            one.label.charAt(0).toUpperCase() + one.label.slice(1),
            () =>
              attempt(async () => {
                const response = await globalThis.fetch(one.url);
                if (!response || !response.ok) {
                  throw new Error(`The ${one.label} could not be fetched from this page.`);
                }
                await openDocument(await response.json(), 'a ready-made protocol');
              }),
            'try-protocol'
          )
        );
      }
      ready.append(list);
      parts.push(ready);
    }
    // Whose the ready-made protocols are, said where they are listed.
    const credits = [...new Set(readyProtocols.map((one) => one.attribution))].filter(Boolean);
    if (credits.length) {
      const credit = el(
        'p',
        'sb-soft sb-attribution',
        `The ready-made protocols are examples, cut down to what is simulated. ${credits.join(' ')}`
      );
      credit.dataset.attribution = 'ready-protocols';
      parts.push(credit);
    }
    return parts;
  }

  /** The layers, as the pipeline they are: each is built from the one before. */
  function layersSection(included) {
    const layer = (key) => {
      const one = LAYERS.find((each) => each.id === key);
      const neededBy = LAYERS.filter(
        (other) => s.layersChosen.has(other.id) && (other.needs || []).includes(key)
      ).map((other) => other.label);
      const on = !one.optional || included.has(key);
      const press = el('button', 'sb-layer');
      press.type = 'button';
      press.dataset.layer = key;
      press.setAttribute('aria-pressed', String(on));
      press.disabled = !one.optional || neededBy.length > 0 || s.phase === 'building';
      press.title = one.about;
      const under = !one.optional
        ? 'Always'
        : neededBy.length
          ? `Needed by ${neededBy.join(', ')}`
          : on
            ? 'In the study'
            : 'Left out';
      press.append(el('strong', null, one.label), el('span', 'sb-soft', under));
      press.onclick = () => {
        if (s.layersChosen.has(key)) s.layersChosen.delete(key);
        else s.layersChosen.add(key);
        draw();
      };
      return press;
    };
    const arrow = () => {
      const made = el('span', 'sb-arrow', '→');
      made.setAttribute('aria-hidden', 'true');
      return made;
    };
    const pipe = el('div', 'sb-pipe');
    const pair = el('div', 'sb-pipe-pair');
    pair.append(layer('raw.rbqm'), layer('adam'));
    pipe.append(
      layer('raw'),
      arrow(),
      pair,
      arrow(),
      layer('analysis'),
      arrow(),
      layer('reporting')
    );
    // The pharmaverse layers, a second line off raw: left out unless pressed.
    const pharmaverse = el('div', 'sb-pipe');
    pharmaverse.append(layer('sdtm'), arrow(), layer('adam.admiral'));
    return [
      el(
        'p',
        'sb-soft',
        'Each layer is built from the one before it. Press a layer to leave it out. A layer another is built from stays in.'
      ),
      pipe,
      el('h4', null, 'Pharmaverse: SDTM and ADaM by sdtm.oak and admiral'),
      pharmaverse,
      el(
        'p',
        'sb-soft',
        'Left out unless you press one. Three domains, built off raw beside the layers above: DM, AE and LB, then ADSL, ADAE, ADLB and a Hy’s Law table. The first build with them fetches about 10 MB more.'
      )
    ];
  }

  /** The raw domains, as chips. */
  function domainsSection(inStudy, pressed) {
    const chips = el('div', 'sb-chips');
    for (const domain of pressed) {
      const neededBy = DOMAINS.filter(
        (other) => other.needs === domain.id && s.chosen.has(other.id)
      ).map((other) => other.label);
      const chip = el('button', 'sb-chip', domain.label);
      chip.type = 'button';
      chip.dataset.domain = domain.id;
      chip.setAttribute('aria-pressed', String(inStudy.has(domain.id)));
      chip.disabled = domain.core || neededBy.length > 0 || s.phase === 'building';
      chip.title = [
        `${domain.grain}.`,
        domain.core ? 'In every study.' : '',
        neededBy.length ? `Needed by ${neededBy.join(', ')}.` : '',
        domain.large ? 'Grows fast with the size of the study.' : ''
      ]
        .filter(Boolean)
        .join(' ');
      chip.onclick = () => {
        if (s.chosen.has(domain.id)) s.chosen.delete(domain.id);
        else s.chosen.add(domain.id);
        draw();
      };
      chips.append(chip);
    }
    return [
      el(
        'p',
        'sb-soft',
        'Press a domain to add it or leave it out. The four every study has, and any another needs, stay in.'
      ),
      chips
    ];
  }

  /** How many outliers, the seed, and which snapshots are kept. */
  function runSection() {
    const fields = el('div', 'sb-fields sb-run');
    fields.append(
      field(
        'Outliers',
        segmented(
          'outliers',
          OUTLIERS.map((entry) => [entry.id, entry.label.replace(' outliers', '')]),
          (value) => {
            s.form = { ...s.form, outliers: value };
          }
        ),
        2.2
      ),
      field('Seed', input('seed', { type: 'number', min: 0 }), 1, {
        hint: 'Optional. Left empty, each build differs.'
      }),
      field(
        'Snapshots kept',
        segmented(
          'snapshots',
          SNAPSHOTS.map((entry) => [entry.id, entry.label]),
          (value) => {
            s.form = { ...s.form, snapshots: value };
          }
        ),
        2,
        { hint: 'One is made each month of the study.' }
      )
    );
    return fields;
  }

  function describe() {
    // A refused build opens the rows its problems are in, once for each refusal.
    if (s.problems.length && !refusals.has(s.problems)) {
      refusals.add(s.problems);
      for (const problem of s.problems) {
        const key = rowOf(problem, Boolean(s.form.protocol));
        if (key) s.opened.add(key);
      }
    }

    const page = el('div', 'sb-screen sb-describe');
    page.dataset.screen = 'describe';
    const main = el('div', 'sb-describe-main');
    const top = el('div', 'sb-describe-top');
    if (listed()) top.append(button('sb-link', '← Studies', () => go('library'), 'back'));
    top.append(
      el('h2', null, 'New study'),
      el('p', 'sb-lede', 'Choose a phase and a size, then build. Everything else is optional.')
    );
    main.append(top);
    const line = saidLine();
    if (line) main.append(line);
    main.append(basics());

    // The options: each row says its setting and opens to change it.
    const protocol = s.form.protocol;
    const included = new Set(withLayerNeeds([...s.layersChosen]));
    const inStudy = new Set(withNeeds([...s.chosen]));
    // A domain that is asked for another way (scores, by an efficacy score) has no chip.
    const pressed = DOMAINS.filter((domain) => !domain.asked);
    const options = el('div', 'sb-options');
    options.append(
      more(
        'protocol',
        'Protocol',
        protocol ? protocolNow(protocol) : 'None: a typical schedule for the phase',
        protocol ? protocolSection() : protocolAsk()
      )
    );
    if (protocol) {
      options.append(
        more('schedule', 'Schedule of activities', scheduleNow(protocol), scheduleSection())
      );
      const efficacy = efficacySection();
      if (efficacy) {
        const on = s.form.efficacy;
        options.append(
          more(
            'efficacy',
            'Efficacy endpoint',
            on
              ? `${on.name || 'A score with no name'} · ${on.better === 'higher' ? 'higher' : 'lower'} is better`
              : 'Off',
            [el('p', 'sb-soft', 'What the simulator assumes about the score.'), efficacy]
          )
        );
      }
    }
    options.append(
      more('layers', 'Layers', layersNow(included), layersSection(included)),
      more(
        'domains',
        'Raw domains',
        `${inStudy.size} of ${pressed.length}`,
        domainsSection(inStudy, pressed)
      ),
      more('assumptions', 'Assumptions', assumptionsNow(), [
        el('p', 'sb-soft', 'Who leaves early, and how adverse events follow the arm.'),
        assumptionsSection()
      ]),
      more('run', 'Run settings', runNow(), runSection())
    );
    const optional = el('div', 'sb-optional');
    optional.append(
      el('h3', null, 'Options'),
      el('p', 'sb-soft', 'Each is set to a sensible default. Open one to change it.'),
      options
    );
    main.append(optional);

    page.append(main, summary(included, inStudy));
    return page;
  }

  /** What building it will give, the button, and ways to keep the settings. */
  function summary(included, inStudy) {
    const side = el('aside', 'sb-summary');
    const read = readSettings(current());
    const building = s.phase === 'building';
    side.append(el('h3', null, building ? `Building ${s.form.name}` : 'What you will get'));
    const at = STAGES.findIndex((one) => one.id === s.stage);
    if (building) {
      const steps = el('ol', 'sb-steps');
      steps.setAttribute('role', 'status');
      STAGES.forEach((one, index) => {
        const step = el('li', null, one.label);
        step.dataset.step = index < at ? 'done' : index === at ? 'now' : 'next';
        steps.append(step);
      });
      side.append(steps);
    } else {
      const facts = el('dl', 'sb-facts');
      const fact = (label, value) => {
        const one = el('div');
        one.append(el('dt', null, label), el('dd', null, String(value)));
        facts.append(one);
      };
      if (read.args) {
        fact('Participants', read.args.participants);
        fact('Sites', read.args.sites);
        fact('Months', read.args.months);
        fact('Snapshots', read.args.history ? read.args.months : 1);
      }
      if (s.form.protocol) fact('Planned visits', s.form.protocol.visits.length);
      fact('Raw domains', inStudy.size);
      fact('Layers', 1 + included.size);
      side.append(facts);
    }

    // The problems sit with the button, and both stay in view on a narrow page.
    const dock = el('div', 'sb-dock');
    if (s.problems.length) {
      const box = el('ul', 'sb-problems');
      box.setAttribute('role', 'alert');
      for (const problem of s.problems) box.append(el('li', null, problem));
      dock.append(box);
    }
    if (s.phase === 'failed') {
      const box = el('p', 'sb-problems', s.failure);
      box.setAttribute('role', 'alert');
      dock.append(box);
    }
    const bar = el('div', 'sb-dock-go');
    // A short line beside the button, shown only when the summary is a bar.
    const said = el('p', 'sb-dock-line');
    said.setAttribute('aria-hidden', 'true');
    if (building) {
      const spin = el('span', 'sb-spin');
      spin.setAttribute('aria-hidden', 'true');
      said.append(spin, at === -1 ? 'Building' : STAGES[at].label);
    } else {
      said.textContent = read.args
        ? `${count(read.args.participants, 'participant')} · ${count(read.args.sites, 'site')} · ${count(read.args.months, 'month')}`
        : 'Something in the form needs a change.';
    }
    const run = button(
      'sb-primary',
      building ? 'Building…' : 'Build the study',
      () => build(),
      'build'
    );
    run.disabled = building;
    bar.append(said, run);
    dock.append(bar);
    side.append(dock);

    if (!builder.started()) side.append(el('p', 'sb-note', downloadsSaid()));

    const keeping = el('div', 'sb-keep');
    const tried = (then) => () => {
      try {
        then();
      } catch (error) {
        s.problems = error.problems || [messageOf(error)];
        draw();
      }
    };
    const withConfig = (then) => tried(() => then(configOf(current())));
    const keepers = el('div', 'sb-row');
    if (shelf && shelf.available) {
      keepers.append(
        button(
          'sb-quiet',
          'Save in this browser',
          withConfig((config) => keep(config, 'These settings')),
          'save-settings'
        )
      );
    }
    keepers.append(
      button(
        'sb-quiet',
        'Download',
        withConfig((config) =>
          save(
            `${config.name}.settings.json`,
            `${JSON.stringify(config, null, 2)}\n`,
            'application/json'
          )
        ),
        'download-settings'
      ),
      button('sb-quiet', 'Save study.yaml', tried(saveStudyYaml), 'save-study-yaml')
    );
    keeping.append(
      el('span', 'sb-label', 'Keep these settings'),
      keepers,
      el(
        'p',
        'sb-hint',
        `study.yaml says what this study is, for sim.data and study.portfolio to read. The studies built here are not made from it yet.${read.args ? ` ${leftOut()}` : ''}`
      )
    );
    // What the last study.yaml saved has in it, until the form is changed.
    if (s.yaml && s.yaml.form === s.form) {
      const made = el('p', 'sb-note', s.yaml.said);
      made.dataset.saved = 'study-yaml';
      made.setAttribute('role', 'status');
      keeping.append(made);
    }
    side.append(keeping);
    if (s.study) {
      side.append(button('sb-link', `Back to ${s.study.id}`, () => go('study'), 'to-study'));
    }
    side.append(
      el(
        'p',
        'sb-soft sb-foot',
        `Every row is synthetic. Phase and area shape the results a little. ${profileSaid(s.form.phase, s.form.area)}`
      )
    );
    return side;
  }

  /** Save the form as a study.yaml: alone, or zipped with the protocol it points to. */
  function saveStudyYaml() {
    const { id: name, files, notes } = studyYamlOf(current());
    const [yaml, protocol] = files;
    if (protocol) save(`${name}.zip`, zipOf(files), 'application/zip');
    else save(yaml.name, yaml.text, 'application/yaml');
    const what = protocol
      ? `Saved as ${name}.zip: ${yaml.name} and the protocol file it points to, ${protocol.name}. Keep them in one folder.`
      : `Saved as ${yaml.name}.`;
    s.yaml = { form: s.form, said: [what, ...notes].join(' ') };
    s.problems = [];
    draw();
  }

  /** The settings a study.yaml does not hold, in a sentence or two. */
  function leftOut() {
    const { left } = studyPartsOf(current());
    const named = left.filter((one) => one.setting !== 'efficacy').map((one) => one.label);
    const score = left.find((one) => one.setting === 'efficacy');
    return [
      `Left out, as sim.data has no setting that means the same: ${named.slice(0, -1).join(', ')} and ${named.at(-1)}.`,
      score ? `The efficacy score is left out too: ${score.why}.` : ''
    ]
      .filter(Boolean)
      .join(' ');
  }

  /** The Protocol row's setting: the protocol's name, arms and visits. */
  function protocolNow(protocol) {
    return [
      protocol.name,
      protocol.arms.length ? count(protocol.arms.length, 'arm') : '',
      count(protocol.visits.length, 'visit')
    ]
      .filter(Boolean)
      .join(' · ');
  }

  /** The Schedule row's setting: how many visits, and how many activities are at them. */
  function scheduleNow(protocol) {
    const at = new Set(Object.values(protocol.schedule).flat());
    const activities = protocol.activities.filter((activity) => at.has(activity.id)).length;
    return `${count(protocol.visits.length, 'visit')} · ${activities} ${activities === 1 ? 'activity' : 'activities'}`;
  }

  /** The Layers row's setting: the layers built, in the order they are drawn. */
  function layersNow(included) {
    const label = (key) => LAYERS.find((one) => one.id === key).label;
    const main = ['raw', 'raw.rbqm', 'adam', 'analysis', 'reporting'].filter(
      (key) => key === 'raw' || included.has(key)
    );
    const said = main.map(label).join(', ');
    if (included.has('adam.admiral')) return `${said} · with SDTM and ADaM by admiral`;
    if (included.has('sdtm')) return `${said} · with SDTM`;
    return said;
  }

  /** The Assumptions row's setting: who leaves early, and drug-type adverse events. */
  function assumptionsNow() {
    const arms = s.form.protocol ? s.form.protocol.arms : undefined;
    const read = readAssumptions(s.form.assumptions || {}, arms ? { arms } : {});
    if (!read.assumptions) return 'Needs a change before a build';
    const { dropout, dropoutByArm, eventRatio } = read.assumptions;
    const leave = Object.keys(dropoutByArm).length
      ? 'Who leaves early is set by arm'
      : !dropout
        ? 'Nobody leaves early'
        : dropout < 0.01
          ? 'Fewer than 1 in 100 leave early'
          : `About ${Math.round(dropout * 100)} in 100 leave early`;
    return `${leave} · drug-type adverse events ${eventRatio} times placebo`;
  }

  /** The Run settings row's setting: outliers, snapshots and seed. */
  function runNow() {
    const outliers = { few: 'Few outliers', typical: 'Typical outliers', many: 'Many outliers' }[
      s.form.outliers
    ];
    const snapshots = { last: 'last snapshot only', all: 'every monthly snapshot' }[
      s.form.snapshots
    ];
    const given =
      s.form.seed === null || s.form.seed === undefined ? '' : String(s.form.seed).trim();
    const seed =
      given === ''
        ? 'seed chosen for you'
        : /^\d+$/.test(given) && Number(given) <= 2147483647
          ? `seed ${Number(given)}`
          : 'the seed needs a change';
    return [outliers || 'Outliers not chosen', snapshots || 'snapshots not chosen', seed].join(
      ' · '
    );
  }

  return describe();
}
