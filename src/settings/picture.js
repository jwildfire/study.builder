// The study as one drawing on one line of time: a blueprint for the protocol,
// a stream of people for conduct, and the ground under it for the findings.
// A part of it is a button, which opens that place in the side sheet.

import { deviationsSaid, plantedSaid, protocolSaid } from './reading.js';
import { even, stream } from './stream.js';
import {
  aimOf,
  isThere,
  labelOf,
  markOf,
  missingSaid,
  pickedOf,
  plainSite,
  summaryOf
} from './summary.js';
import { fit, svgOf, widthOf } from './svg.js';
import {
  SECTIONS,
  dateSaid,
  directionSaid,
  effectSaid,
  flagSaid,
  numberSaid,
  shareSaid,
  some,
  textOf
} from './words.js';

/** The left margin, the room before the gate, the right margin, and how wide screening is. */
const MARGIN = 156;
const BEFORE = 92;
const AFTER = 108;
const SCREENING = 39;
/** The most of each the drawing has room for; the side sheet has the rest. */
const MOST = { arms: 10, checks: 5, scores: 3, effects: 6, sites: 24 };

const sectionOf = (id) => SECTIONS.find((section) => section.id === id);

/** The makers of the drawing, with those that know the study and what is pressed. */
function toolsOf({ doc, view, edit, selected, press, hatch }) {
  const svg = svgOf(doc);
  const { make, rect, text, mark, box } = svg;
  /** What reads as a button: it opens a place in the side sheet. */
  const place = (id, [x, y, width, height], kids, label = labelOf(view, id)) => {
    const at = { x: x + 1, y: y + 1, width: width - 2, height: height - 2, class: 'st-hit' };
    const node = make(
      'g',
      {
        class: 'st-place',
        role: 'button',
        tabindex: '-1',
        'data-place': id,
        'aria-label': label,
        'aria-current': selected === id ? 'true' : null
      },
      [...kids, make('rect', at)]
    );
    node.addEventListener('click', () => press(id));
    node.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      press(id, true);
    });
    return node;
  };
  /** A second way to a place for the pointer, where the place shows in the drawing again. */
  const shortcut = (id, kids) => {
    const node = make('g', { class: 'st-shortcut', 'aria-hidden': 'true' }, kids);
    node.addEventListener('click', () => press(id));
    return node;
  };
  const sourceOf = (id) => markOf(view, id);
  /** A small box with one line: the longest of `words` that fits. */
  const chip = (id, [x, y, width, height], words) => {
    const set = sourceOf(id) === 'delta';
    const room = width - (set ? 30 : 12);
    const said = words.find((one) => widthOf(one, 11) <= room) ?? fit(words.at(-1), room, 11);
    return place(
      id,
      [x, y, width, height],
      [
        ...box(x, y, width, height, set),
        ...(set ? [mark('delta', x + 7, y + height / 2 - 6)] : []),
        text(x + (set ? 24 : 6), y + height / 2 + 4, said, `st-xs${set ? ' st-b' : ''}`)
      ]
    );
  };
  /** The lock or the triangle of a place, or nothing. */
  const source = (id, x, y, size = 10) => {
    const name = sourceOf(id);
    return name ? [mark(name, x, y, size)] : [];
  };
  return { ...svg, rect, place, shortcut, sourceOf, chip, source, view, edit, hatch };
}

/** The scale of days: screening has a room of its own, the rest is to scale. */
const daysTo = ({ first, last }, from, to) => {
  const gate = from + SCREENING;
  return (day) =>
    day < 1
      ? from + ((day - first) / (1 - first)) * SCREENING
      : gate + ((day - 1) / (last - 1)) * (to - gate);
};

/** How much room each visit has beside the next one. */
const gapsOf = (visits, x) =>
  visits.map(({ day }, at) =>
    Math.min(
      at ? x(day) - x(visits[at - 1].day) : 99,
      at < visits.length - 1 ? x(visits[at + 1].day) - x(day) : 99
    )
  );
/** A visit at home or by telephone, by its name. */
const isAway = ({ name }) => /\b(home|phone|telephone|call)\b/i.test(name);

/** The visits on a line, each with its window: one path for all, so 60 cost no more than 6. */
export function visitMarks({ path, dot }, visits, x, y) {
  const gaps = gapsOf(visits, x);
  const windows = visits
    .filter(({ early, late }) => early || late)
    .map(({ day, early, late }) => {
      const from = x(Math.max(visits[0].day, day - early));
      return `M${from.toFixed(1)} ${y - 4}H${x(Math.min(visits.at(-1).day + late, day + late)).toFixed(1)}v8H${from.toFixed(1)}z`;
    });
  const stones = visits.flatMap((visit, at) => {
    if (isAway(visit)) return [];
    const half = Math.max(1.8, Math.min(5, gaps[at] / 2 - 0.4));
    const [w, h] = [half.toFixed(1), (half + 1).toFixed(1)];
    return `M${x(visit.day).toFixed(1)} ${(y - half - 1).toFixed(1)}l${w} ${h}-${w} ${h}-${w}-${h}z`;
  });
  return [
    path(windows.join(''), 'st-window'),
    path(stones.join(''), 'st-visit'),
    ...visits.filter(isAway).map(({ day }) => dot(x(day), y, 3, 'st-away'))
  ];
}

/** The weeks under the visits, as many as there is room for. */
export function weeks({ text }, visits, x, y, room, cls) {
  const parts = [];
  let last = -99;
  visits.forEach((visit, at) => {
    const from = x(visit.day);
    if (isAway(visit) || (at && visit.day < 1) || (at && from - last < room)) return;
    const first = visit.dated ? `day ${numberSaid(visit.day).replace('-', '−')}` : '';
    const words = at ? numberSaid(Math.round((visit.day - 1) / 7)) : first;
    parts.push(text(from, y, words, cls, 'middle'));
    last = from + (at ? 0 : 12);
  });
  return parts;
}

/** What is done at each visit: a row each, filled where it is done, hollow for a score that is not simulated. */
export function checkRows({ path, line, text }, rows, visits, x, at) {
  const gaps = gapsOf(visits, x);
  return rows.flatMap((row, index) => {
    const y = at.top + index * at.step;
    const cells = visits
      .map(({ key, day }, k) => [
        row.at.has(key),
        x(day),
        Math.max(2.4, Math.min(8, gaps[k] - 1.4))
      ])
      .filter(([done]) => done)
      .map(
        ([, cx, w]) => `M${(cx - w / 2).toFixed(1)} ${y - 4}h${w.toFixed(1)}v8h${(-w).toFixed(1)}z`
      );
    const asked = 'made' in row && !row.made;
    return [
      ...(at.names ? [text(at.names, y + 3.5, fit(row.label, at.room), at.cls, 'end')] : []),
      line(at.left, y, at.right, y, 'st-row'),
      path(cells.join(''), asked ? 'st-asked' : 'st-done')
    ];
  });
}

/** The rows there is room for, and how many more there are. */
function checksOf({ checks, scores }, most = MOST.checks) {
  const all = [...checks, ...scores];
  const kept = all.length > most ? all.slice(0, most - 1) : all;
  return { rows: kept, more: all.length - kept.length };
}

function heading(tools, id, y) {
  const { view, rect, text, mark } = tools;
  const { number, title } = sectionOf(id);
  const count = view.counts[id];
  const says = {
    protocol: protocolSaid(view).says,
    conduct: 'How the trial goes',
    findings: 'Planted on purpose'
  }[id];
  const covered = id === 'findings' && !view.shown;
  const icon = count ? 'delta' : id === 'protocol' && view.protocol ? 'lock' : '';
  const status = id === 'protocol' && !count ? protocolSaid(view).status : deviationsSaid(count);
  const name = text(35, y + 25, title, 'st-title');
  name.setAttribute('role', 'heading');
  name.setAttribute('aria-level', '3');
  return [
    rect(8, y + 9, 20, 20, 'st-number'),
    text(18, y + 24, String(number), 'st-b st-number-in', 'middle'),
    name,
    text(8, y + 45, says, 'st-xs st-soft'),
    ...(covered
      ? []
      : [
          ...(icon ? [mark(icon, 7, y + 53)] : []),
          text(icon ? 22 : 8, y + 63, status, `st-tight st-b${count ? ' st-ours' : ''}`)
        ])
  ];
}

/** Section 1: the blueprint. */
function blueprint(tools, at) {
  const { make, rect, path, line, text, dot, place, source, view } = tools;
  const { width, left, gate, right, end, x } = at;
  const { visits } = view.plan;
  const arms = view.arms.slice(0, MOST.arms);
  const moreArms = view.arms.length - arms.length;
  const names = [...arms.map((arm) => arm.short), ...(moreArms ? [`+${moreArms} more`] : [])];
  const step = names.length > 3 ? 14 : 17;
  const armsTall = Math.max(55, (names.length - 1) * step + 21);
  const middle = 19 + armsTall / 2;
  const track = 19 + armsTall + 18;
  const { rows, more } = checksOf(view.plan);
  const gridTop = track + 41;
  const height = Math.max(190, gridTop + (rows.length + (more ? 1 : 0)) * 14 + 6);

  let grid = '';
  for (let i = 14; i < width; i += 14) grid += `M${i} 0v${height}`;
  for (let i = 14; i < height; i += 14) grid += `M0 ${i}h${width}`;

  const parts = [
    rect(0, 0, width, height, 'st-plan-ground'),
    path(grid, 'st-line st-grid'),
    ...heading(tools, 'protocol', 0)
  ];
  parts.push(
    place(
      'record',
      [6, 78, 140, 50],
      [
        rect(7, 79, 138, 48, 'st-plate'),
        ...source('record', 131, 83),
        ...view.record.map((words, k) =>
          text(13, 93 + k * 14, fit(words, k ? 131 : 114), k ? 'st-xs st-soft' : 'st-s')
        )
      ]
    ),
    place(
      'amendments',
      [6, 134, 140, 44],
      [
        rect(7, 135, 138, 42, 'st-plate st-off'),
        text(13, 152, 'Amendments', 'st-s'),
        text(13, 168, 'Switched off', 'st-xs st-soft')
      ]
    )
  );
  const last = visits.at(-1);
  parts.push(text((left + gate) / 2, 14, 'Screening', 'st-xs st-soft', 'middle'));
  const lengthSaid = `Treatment, ${some(Math.max(1, Math.round((view.plan.end - 1) / 7)), 'week')}`;
  parts.push(text((gate + end) / 2, 14, lengthSaid, 'st-xs st-soft', 'middle'));
  if (view.plan.last > view.plan.end) {
    parts.push(text(Math.min(end + 14, right + 12), 14, 'Follow-up', 'st-xs st-soft'));
  }
  const ways = names.flatMap((name, k) => {
    const y = middle + (k - (names.length - 1) / 2) * step;
    return [
      line(gate, middle, gate + 16, y, 'st-way'),
      line(gate + 16, y, end, y, 'st-way st-treated'),
      line(end, y, right, y, 'st-way st-after'),
      text(right + 12, y + 4, fit(name, width - right - 28, 11.5), 'st-s')
    ];
  });
  parts.push(
    place(
      'arms',
      [gate + 7, 19, width - gate - 9, armsTall],
      [...ways, dot(gate, middle, 4.5, 'st-visit'), ...source('arms', width - 15, 5)]
    ),
    place(
      'planned',
      [MARGIN + 4, 18, gate - MARGIN - 13, 40],
      [
        text(
          MARGIN + 9,
          38,
          view.people.planned ? numberSaid(view.people.planned) : '–',
          'st-large'
        ),
        text(MARGIN + 9, 52, view.people.planned ? 'planned' : 'no size given', 'st-s st-soft'),
        ...source('planned', MARGIN + 14 + widthOf(numberSaid(view.people.planned), 22), 24)
      ]
    )
  );
  if (isThere(view, 'criteria')) {
    const [count, age] = summaryOf(view, 'criteria').split(', age ');
    parts.push(
      place(
        'criteria',
        [MARGIN + 4, 59, BEFORE - 1, 32],
        [
          text(MARGIN + 9, 72, fit(count, 84), 'st-xs'),
          text(
            MARGIN + 9,
            85,
            fit(age ? `Age ${age.replace(' years', '')}` : '', 90),
            'st-xs st-soft'
          )
        ]
      )
    );
  }
  const y = track + 4;
  parts.push(
    place(
      'visits',
      [left - 30, track - 7, right - left + 40, 34],
      [
        line(left - 6, y, right + 6, y, 'st-way st-track'),
        ...(last ? visitMarks(tools, visits, x, y) : []),
        ...weeks(tools, visits, x, track + 23, 26, 'st-xs st-soft')
      ]
    ),
    text(right + 14, track + 8, some(visits.length, 'visit'), 'st-s'),
    text(right + 14, track + 23, 'by week', 'st-xs st-soft'),
    ...source('visits', width - 15, track - 1),
    place(
      'done',
      [MARGIN + 4, track + 32, right - MARGIN + 4, height - track - 36],
      [
        ...checkRows(tools, rows, visits, x, {
          top: gridTop,
          step: 14,
          left,
          right,
          names: left - 12,
          room: BEFORE - 12,
          cls: 'st-xs st-soft'
        }),
        ...(more
          ? [
              text(
                left - 12,
                gridTop + rows.length * 14 + 3.5,
                `+${more} more`,
                'st-xs st-soft',
                'end'
              )
            ]
          : [])
      ]
    ),
    text(right + 14, track + 46, 'What is done', 'st-xs st-soft'),
    text(right + 14, track + 59, 'at each visit', 'st-xs st-soft'),
    ...source('done', right + 14, track + 66)
  );
  const { says, status } = protocolSaid(view);
  const group = make('g', {
    class: 'st-blueprint',
    role: 'group',
    'aria-label': `Section 1, Protocol. ${says}. ${view.counts.protocol ? deviationsSaid(view.counts.protocol) : status}.`
  });
  group.append(...parts);
  return { group, height };
}

/** The scores drawn as lines over treatment, one band each. */
function scoreBand(tools, score, at, y) {
  const { line, text, dot, mark, place, box, view, edit } = tools;
  const { gate, end, width, x } = at;
  const tall = 62;
  const { base, days, reached, added, meanOn, atEnd } = aimOf(view, score);
  const done = view.plan.end;
  const ends = new Map();
  for (const arm of view.arms) {
    const more = added(arm.key);
    if (ends.has(more)) ends.get(more).push(arm);
    else ends.set(more, [arm]);
  }
  let [low, high] = [base, base];
  for (const more of ends.keys()) {
    low = Math.min(low, atEnd(more));
    high = Math.max(high, atEnd(more));
  }
  const said = view.arms.map((arm) => `${arm.short} ${numberSaid(atEnd(added(arm.key)))}`);
  const label = `${score.label} by arm, average aimed for at the end of treatment: ${said.join(', ')}.${reached > done ? ` The full change is reached on day ${numberSaid(reached)}.` : ''} Planned deviation.`;
  const name = [
    ...box(MARGIN + 6, y + 2, 88, 38, true),
    mark('delta', MARGIN + 78, y + 6),
    text(MARGIN + 12, y + 17, fit(score.label, 64), 'st-xs st-b'),
    text(MARGIN + 12, y + 32, fit(`from ${numberSaid(base)}`, 78), 'st-xs st-soft'),
    // Where the lines can be moved, which way is which.
    ...(edit ? [text(MARGIN + 12, y + 54, directionSaid(score.name), 'st-xs st-soft')] : [])
  ];
  const area = [MARGIN + 3, y - 4, width - MARGIN - 6, tall + 8];
  if (!Number.isFinite(high - low)) {
    const words = text(gate + 10, y + 27, 'Numbers too large to draw', 'st-xs st-soft');
    return place('score', area, [...name, words], label);
  }
  const span = Math.max(6, high - low) + 0.8;
  const center = low + (high - low) / 2;
  const level = (value) => y + tall / 2 - ((value - center) / span) * (tall - 12);
  const parts = [];
  const labels = [];
  for (const [more, arms] of ends) {
    const value = atEnd(more);
    const cls = more ? 'st-ours' : 'st-usual';
    const turn = Math.min(reached, done);
    parts.push(line(gate, level(base), x(turn), level(meanOn(turn, more)), `st-score ${cls}`));
    if (turn < done) {
      parts.push(line(x(turn), level(value), end, level(value), `st-score ${cls}`));
    }
    for (const day of days) {
      if (day > 1 && day <= done) {
        parts.push(dot(x(day), level(meanOn(day, more)), 4, `st-measured ${cls}`));
      }
    }
    const whose =
      arms.length === view.arms.length && ends.size === 1
        ? 'All arms'
        : arms
            .map((arm) => arm.short.replace(arms.length > 1 ? / (dose|group|arm)$/i : '', ''))
            .join(', ');
    const number = ` ${numberSaid(value)}`;
    const room = width - end - 16 - widthOf(number, 11.5);
    labels.push({ y: level(value) + 4, words: `${fit(whose, room, 11.5)}${number}`, more });
  }
  labels.sort((a, b) => a.y - b.y);
  labels.forEach((label, k) => {
    if (k) label.y = Math.max(label.y, labels[k - 1].y + 14);
  });
  const over = Math.max(0, labels.at(-1)?.y - (y + tall + 4) || 0);
  for (const label of labels.slice(0, 5)) {
    parts.push(
      text(end + 10, label.y - over, label.words, `st-s${label.more ? ' st-b st-ours' : ''}`)
    );
  }
  parts.push(dot(gate, level(base), 4, 'st-measured st-usual'), ...name);
  return place('score', area, parts, label);
}

/** A score the protocol asks for and nothing makes. */
function scoreMissing({ rect, text, place, view }, { gate, end, width }, y) {
  const { scores, visits } = view.plan;
  const [first] = scores;
  const one = scores.length === 1;
  const asked = `The protocol asks for ${one ? 'it' : 'them'} at ${some(visits.filter((visit) => scores.some((score) => score.at.has(visit.key))).length, 'visit')}`;
  const what = one
    ? `${first.label} is not simulated`
    : `${scores.length} scores are not simulated`;
  const middle = (gate + end) / 2;
  const room = end - gate - 12;
  return place(
    'score',
    [MARGIN + 3, y - 4, width - MARGIN - 6, 70],
    [
      rect(gate, y + 4, end - gate, 54, 'st-none'),
      text(middle, y + 27, fit(what, room, 11.5), 'st-s', 'middle'),
      text(middle, y + 42, fit(asked, room), 'st-xs st-soft', 'middle')
    ]
  );
}

/** An arm's effects in as many lines as they need, its name on the first. */
function effectLines({ arm, effects }, room) {
  const lines = [`${fit(arm, room / 2)}:`];
  effects.map(effectSaid).forEach((said, k) => {
    const words = k < effects.length - 1 ? `${said},` : said;
    const longer = `${lines.at(-1)} ${words}`;
    if (widthOf(longer) <= room) lines[lines.length - 1] = longer;
    else lines.push(words);
  });
  return lines.map((line) => fit(line, room));
}

/** What else an arm changes: bars over the treatment. */
function effectBand(tools, rows, at, y) {
  const { rect, text, mark, place } = tools;
  const { gate, end, width } = at;
  const all = rows.flatMap((row) => effectLines(row, end - gate - 12));
  const lines = all.length > MOST.effects ? all.slice(0, MOST.effects - 1) : all;
  if (all.length > lines.length) lines.push('More in the side sheet');
  const parts = lines.flatMap((said, k) => [
    rect(gate, y + k * 18, end - gate, 15, 'st-band st-ours'),
    text(gate + 6, y + k * 18 + 11.5, said, 'st-xs st-b st-ours')
  ]);
  const tall = lines.length * 18;
  const band = place(
    'effects',
    [MARGIN + 3, y - 3, width - MARGIN - 6, tall + 3],
    [
      mark('delta', MARGIN + 8, y + 1),
      text(MARGIN + 24, y + 11.5, 'By arm', 'st-xs st-b'),
      ...parts
    ]
  );
  return { band, tall };
}

/** The arms that change something beside a score, and what. */
function effectRows(view) {
  const other = view.effects.filter((row) => !['score', 'liver'].includes(row.effect_on));
  return [...new Set(other.map((row) => row.effect_arm))].map((key) => ({
    arm: view.arms.find((arm) => arm.key === key)?.short ?? textOf(key),
    effects: other.filter((row) => row.effect_arm === key)
  }));
}

/** The sites that are drawn, those with a problem first when not all are, and how many are not. */
export function sitesDrawn(view, most) {
  const total = view.named.n_sites.value;
  const all = Math.min(total, most);
  const inOrder = Array.from({ length: all }, (_, k) => k + 1);
  if (total <= most) return { sites: inOrder, more: 0 };
  const marked = [...view.sites.keys()].filter((site) => site >= 1 && site <= total);
  marked.sort((a, b) => a - b);
  const plain = inOrder.filter((site) => !view.sites.has(site));
  const sites = [...marked, ...plain].slice(0, most - 1);
  return { sites, more: total - sites.length };
}

/** Section 2: the margin, the scores, the stream and the houses. */
function conduct(tools, at) {
  const { make, rect, line, text, mark, place, box, view } = tools;
  const { width, gate, right, end, x } = at;
  const made = view.plan.scores.filter((score) => score.made);
  const drawn = made.slice(0, MOST.scores);
  const effects = effectRows(view);
  const parts = [];

  let y = 8;
  for (const score of drawn) {
    parts.push(scoreBand(tools, score, at, y));
    y += 70;
  }
  if (made.length > drawn.length) {
    parts.push(
      text(
        gate,
        y + 8,
        `+${made.length - drawn.length} more simulated: see the list`,
        'st-xs st-soft'
      )
    );
    y += 16;
  }
  if (!made.length && view.plan.scores.length) {
    parts.push(scoreMissing(tools, at, y));
    y += 70;
  }
  if (effects.length) {
    const { band, tall } = effectBand(tools, effects, at, y + 2);
    parts.push(band);
    y += tall + 6;
  }
  const top = y + 20;
  const tall = Math.max(86, 184 - top);
  const height = Math.max(276, top + tall + 92);
  const people = stream(tools, {
    left: MARGIN + 6,
    gate,
    right,
    end,
    top,
    height: tall,
    width
  });
  const guides = view.plan.visits
    .filter((visit) => view.plan.visits.length < 21 && !isAway(visit))
    .map(({ day }) => line(x(day), 0, x(day), height - 90, 'st-guide'));

  const tile = (id, k, title, says, extra) => {
    const [mx, my] = [6, 74 + k * 64];
    const set = view.deviations.filter((one) => one.place === id).length;
    return place(
      id,
      [mx, my, 140, 58],
      [
        ...box(mx, my, 140, 58, set),
        text(mx + 7, my + 16, title, 'st-xs st-b'),
        ...(set ? [mark('delta', mx + 123, my + 6)] : []),
        ...(set > 1 ? [text(mx + 121, my + 16, String(set), 'st-s st-b st-ours', 'end')] : []),
        text(mx + 7, my + 31, fit(says, 128), 'st-xs st-soft'),
        ...extra(mx + 7, my + 46)
      ]
    );
  };
  const { start_dt, enroll_months, months, ae_rate, entry_lag_mean } = view.named;
  const whole = months.value ?? enroll_months.value + Math.ceil(view.plan.last / 30);
  const enrolling = Math.min(1, enroll_months.value / Math.max(1, whole));
  const lag = Math.min(116, 8 + entry_lag_mean.value * 5);
  parts.push(
    tile('calendar', 0, 'Calendar', dateSaid(start_dt.value), (tx, ty) => [
      rect(tx, ty, 124, 5, 'st-year'),
      rect(tx, ty, 124 * enrolling, 5, 'st-enrolling')
    ]),
    tile('events', 1, 'Everyday events', `${some(ae_rate.value, 'event')} a month`, (tx, ty) =>
      Array.from({ length: Math.min(20, Math.round(ae_rate.value * 14)) }, (_, k) =>
        tools.dot(tx + 3 + k * 6, ty + 3, 1.9, 'st-event')
      )
    ),
    tile('data', 2, 'Data entry', summaryOf(view, 'data').replace(' data', ''), (tx, ty) => [
      line(tx + 1, ty + 3, tx + lag, ty + 3, 'st-lag'),
      tools.path(`M${tx + lag} ${ty - 1}l6 4-6 4z`, 'st-enrolling')
    ])
  );

  const sites = houses(tools, at, height);
  const group = make('g', {
    class: 'st-conduct',
    role: 'group',
    'aria-label': `Section 2, Conduct. How we assume the trial goes. ${deviationsSaid(view.counts.conduct)}.`
  });
  group.append(
    rect(0, 0, width, height, 'st-paper'),
    ...guides,
    ...heading(tools, 'conduct', 0),
    ...parts,
    ...people,
    ...sites.parts
  );
  return { group, height, row: sites.row };
}

/** One house for each site, with a flag over one that has a problem. */
function houses(tools, { width }, ground) {
  const { path, rect, line, text, place, shortcut, box, mark, sourceOf, view } = tools;
  const from = MARGIN + 94;
  const room = width - from - 6;
  const longest = [...view.sites.keys()].reduce(
    (most, site) => Math.max(most, site),
    view.named.n_sites.value
  );
  const least = Math.max(26, widthOf(String(longest)) + 10);
  const { sites, more } = sitesDrawn(view, Math.min(MOST.sites, Math.floor(room / least)));
  const slot = Math.min(110, room / (sites.length + (more ? 1 : 0)));
  const row = { sites, more, slot, from };
  const parts = [];
  const flags = [];
  const flagged = sites.map((site) => view.sites.has(site));
  sites.forEach((site, k) => {
    const cx = from + slot * (k + 0.5);
    const half = Math.min(26, slot - 5) / 2;
    const y = ground - 6;
    parts.push(
      path(`M${cx - half} ${y}v-13l${half} -9 ${half} 9v13z`, 'st-house'),
      rect(cx - 2.5, y - 8, 5, 8, 'st-door')
    );
    if (!flagged[k]) return;
    // A flag flies to the side where there is room before the next one.
    const next = flagged.indexOf(true, k + 1);
    const ahead = Math.min(width - 4, next < 0 ? width : from + slot * (next + 0.5) - 4) - cx;
    const last = flagged.lastIndexOf(true, k - 1);
    const behind = k && last >= 0 ? slot * (k - last) - 70 : cx - from;
    const said = flagSaid(view.sites.get(site).factors);
    const wide = widthOf(said) + 13;
    const side = wide > ahead && wide < behind ? -1 : 1;
    const words = wide <= (side > 0 ? ahead : behind) ? said : '';
    const long = words ? wide : 13;
    flags.push(
      shortcut(`site:${site}`, [
        line(cx, ground - 27, cx, ground - 52, 'st-pole st-ours'),
        path(
          `M${cx} ${ground - 53}h${side * long}l${side * -4} 7 ${side * 4} 7h${side * -long}z`,
          'st-flag-on st-ours'
        ),
        ...(words
          ? [text(cx + (side < 0 ? 8 - long : 5), ground - 42.5, words, 'st-xs st-b st-on')]
          : [])
      ])
    );
  });
  if (more)
    parts.push(text(from + slot * (sites.length + 0.5), ground - 12, '…', 'st-b', 'middle'));
  const set = sourceOf('sites') === 'delta';
  const count = summaryOf(view, 'sites');
  parts.push(
    ...flags,
    place(
      'sites',
      [MARGIN + 4, ground - 36, 86, 30],
      [
        ...box(MARGIN + 4, ground - 36, 86, 30, set),
        ...(set ? [mark('delta', MARGIN + 9, ground - 27)] : []),
        text(
          MARGIN + (set ? 24 : 12),
          ground - 17,
          widthOf(count) < 64 ? count : count.split(' ')[0],
          'st-xs st-b'
        )
      ]
    )
  );
  return { parts, row };
}

/** Words on the soil, with no mark of it behind them. */
const note = ({ rect, text }, x, y, words, cls) => [
  rect(x - 3, y - 11, widthOf(words) + 6, 15, 'st-soil'),
  text(x, y, words, cls)
];

const soil = ({ rect, path }, width, height) => {
  const next = even(5);
  const crumbs = Array.from(
    { length: Math.round((width * height) / 900) },
    () => `M${Math.round(next() * width)} ${Math.round(6 + next() * (height - 12))}h3`
  );
  return [
    rect(0, 0, width, height, 'st-soil'),
    path(crumbs.join(''), 'st-line st-crumbs'),
    // The section's name and what stands under it.
    rect(4, 34, 148, 34, 'st-soil'),
    rect(0, 0, width, 5, 'st-grass')
  ];
};

/** Section 3, open: under each site what it hides, and under the stream what is planted there. */
function findings(tools, { width, gate, end }, row) {
  const { make, rect, text, dot, mark, place, box, chip, sourceOf, view } = tools;
  const parts = [];
  const top = 13;
  row.sites.forEach((site, k) => {
    const from = row.from + row.slot * k;
    const cx = from + row.slot / 2;
    const problem = view.sites.get(site);
    const kids = problem
      ? [rect(from + 2, top + 2, row.slot - 4, 36, 'st-box st-ours')]
      : [dot(cx, top + 26, 4.5, 'st-stone')];
    kids.push(text(cx, top + 15, String(site), problem ? 'st-s st-b' : 'st-s', 'middle'));
    if (problem) {
      const [{ value }] = problem.factors;
      const factor = `×${numberSaid(value)}`;
      const fits = problem.factors.length === 1 && widthOf(factor) < row.slot - 6;
      kids.push(
        fits ? text(cx, top + 31, factor, 'st-xs', 'middle') : mark('flag', cx - 5, top + 21, 11)
      );
    }
    const says = problem ? `${problem.now} Planned deviation.` : plainSite(view, site);
    parts.push(
      place(`site:${site}`, [from + 0.5, top, row.slot - 1, 40], kids, `Site ${site}. ${says}`)
    );
  });
  if (row.more) {
    const from = row.from + row.slot * row.sites.length;
    parts.push(
      place(
        'site:more',
        [from, top, row.slot, 40],
        [
          rect(from + 2, top + 2, row.slot - 4, 34, 'st-box'),
          text(from + row.slot / 2, top + 16, '+', 'st-b', 'middle'),
          text(from + row.slot / 2, top + 30, numberSaid(row.more), 'st-tight', 'middle')
        ],
        `${some(row.more, 'more site')} not drawn`
      )
    );
  }
  parts.push(...note(tools, MARGIN + 8, top + 15, 'At one site:', 'st-xs'));

  let y = top + 47;
  const chance = view.named.outliers.value !== 'none';
  if (chance) {
    parts.push(
      tools.shortcut('chance', [
        rect(row.from, y, width - row.from - 6, 18, 'st-band st-ours'),
        text(
          row.from + 6,
          y + 13,
          fit(
            `${numberSaid(pickedOf(view))} of ${some(view.named.n_sites.value, 'site')}: the simulator picks them, the file does not name them`,
            width - row.from - 18
          ),
          'st-xs st-b st-ours'
        )
      ])
    );
    y += 25;
  }
  const card = (id, x, wide, lines) => {
    const set = sourceOf(id) === 'delta';
    return place(
      id,
      [x, y, wide, 54],
      [
        ...box(x, y, wide, 54, set),
        ...(set ? [mark('delta', x + 6, y + 7)] : []),
        ...lines.map((words, k) =>
          text(
            x + (set && !k ? 22 : 7),
            y + 18 + k * 14,
            fit(words, wide - (set && !k ? 28 : 12), k ? 11 : 12),
            k ? 'st-xs st-soft' : 'st-b'
          )
        )
      ]
    );
  };
  const against = view.named.ie_violation_rate.value;
  parts.push(
    card(
      'gate',
      MARGIN + 4,
      gate - MARGIN - 8,
      against
        ? [`${shareSaid(against)} let in`, 'against a', 'criterion']
        : ['All meet', 'every criterion']
    )
  );
  const severe = isThere(view, 'labs');
  const wide = (end - gate - 6 - (severe ? 6 : 0)) / (severe ? 2 : 1);
  const arms = view.effects.filter((one) => one.effect_on === 'liver');
  const byArm = arms.map(
    (one) => `${textOf(one.effect_arm)} ×${numberSaid(one.effect_times ?? 1)}`
  );
  parts.push(
    card('liver', gate + 6, wide, [
      summaryOf(view, 'liver').split(',')[0],
      ...(view.named.liver_rate.value ? ['At any point in treatment.'] : []),
      ...(byArm.length ? [byArm.join(', ')] : [])
    ])
  );
  if (severe) {
    parts.push(
      card('labs', gate + 12 + wide, wide, [
        `${shareSaid(view.named.lab_high_grade_rate.value)} severe labs`,
        'At any visit with labs.'
      ])
    );
  }
  parts.push(
    ...note(
      tools,
      gate + 8,
      y + 68,
      'Each one stands under the time it can happen.',
      'st-xs st-soft'
    )
  );
  const height = Math.max(156, y + 78);
  parts.push(
    chip(
      'chance',
      [6, 70, 140, 25],
      [`By chance: ${summaryOf(view, 'chance').split(',')[0].toLowerCase()}`]
    ),
    chip(
      'missing',
      [6, 98, 140, 25],
      [`Missing files: ${missingSaid(view)}`, `Missing: ${missingSaid(view)}`]
    ),
    chip(
      'twice',
      [6, 126, 140, 25],
      [
        `Entered twice: ${shareSaid(view.named.conmed_dup_rate.value)}`,
        `Twice: ${shareSaid(view.named.conmed_dup_rate.value)}`
      ]
    )
  );
  return { parts, height };
}

/**
 * Draw the study in three parts, one under the other.
 * @param {Object} options
 * @param {Document} options.doc The document to make elements in.
 * @param {Object} options.view What `viewOf` returned.
 * @param {number} options.width How wide the drawing is, in pixels.
 * @param {?string} options.selected The place that is open.
 * @param {(place: string, keyboard?: boolean) => void} options.press Opens a place.
 * @param {string} options.hatch An id no other element of the page has.
 * @returns {{upper: Element, ground: Element}} The plan and the people; and the ground under them.
 */
export function wideDrawing(options) {
  const { view, width } = options;
  const tools = toolsOf(options);
  const { make } = tools;
  const left = MARGIN + BEFORE;
  const right = width - AFTER;
  const x = daysTo(view.plan, left, right);
  const at = { width, left, right, x, gate: left + SCREENING, end: x(view.plan.end) };
  const plan = blueprint(tools, at);
  const middle = conduct(tools, at);
  middle.group.setAttribute('transform', `translate(0 ${plan.height})`);
  const upper = make(
    'svg',
    {
      viewBox: `0 0 ${width} ${plan.height + middle.height}`,
      height: plan.height + middle.height,
      role: 'group',
      'aria-label': 'The study as a drawing'
    },
    [plan.group, middle.group]
  );
  const under = view.shown ? findings(tools, at, middle.row) : { parts: [], height: 120 };
  const ground = make(
    'svg',
    {
      viewBox: `0 0 ${width} ${under.height}`,
      height: under.height,
      class: 'st-findings',
      role: 'group',
      'aria-label': `Section 3, Findings. Problems planted on purpose. ${plantedSaid(view.counts.findings)}.`
    },
    [...soil(tools, width, under.height), ...heading(tools, 'findings', 0), ...under.parts]
  );
  return { upper, ground };
}

/** The stream alone, for a phone. */
export function phoneStream(options) {
  const { view, width } = options;
  const tools = toolsOf(options);
  const gate = 112;
  const right = width - 64;
  const { end, last } = view.plan;
  return tools.make(
    'svg',
    {
      viewBox: `0 0 ${width} 190`,
      height: 190,
      class: 'st-conduct st-phone-stream',
      role: 'group',
      'aria-label': 'People: screened, enrolled, finished'
    },
    stream(tools, {
      left: 6,
      gate,
      right,
      end: gate + ((end - 1) / (last - 1)) * (right - gate),
      top: 24,
      height: 112,
      width,
      phone: true
    })
  );
}

/** The visits and what is done at each, for the side sheet: every row, at the sheet's width. */
export function visitDrawing({ doc, view, width }) {
  const tools = toolsOf({ doc, view });
  const { visits } = view.plan;
  const rows = [...view.plan.checks, ...view.plan.scores];
  // A name stands over its row, where there is room for all of it.
  const step = 30;
  const x = daysTo(view.plan, 28, width - 14);
  const height = 44 + rows.length * step;
  return tools.make(
    'svg',
    {
      viewBox: `0 0 ${width} ${height}`,
      height,
      class: 'st-blueprint st-visits',
      role: 'img',
      'aria-label': `${summaryOf(view, 'visits')}, and what is done at each`
    },
    [
      tools.rect(0, 0, width, height, 'st-plan-ground'),
      tools.line(10, 14, width - 8, 14, 'st-way st-track'),
      ...(visits.length ? visitMarks(tools, visits, x, 14) : []),
      ...weeks(tools, visits, x, 35, 30, 'st-xs st-soft'),
      ...rows.map((row, k) => tools.text(10, 54 + k * step, fit(row.label, width - 20), 'st-xs')),
      ...checkRows(tools, rows, visits, x, { top: 65, step, left: 10, right: width - 8 })
    ]
  );
}
