// The stream of people: screened, enrolled, leaving, finishing. Its scale
// belongs to the size planned, so that line stays put and a setting makes the
// stream thicker or thinner. A stream that does not fit is cut, and says so.

import { numberSaid, shareSaid } from './words.js';
import { fit, widthOf } from './svg.js';
import { enrolledSaid, summaryOf } from './summary.js';

const BLUNT = 4 / 3;

/** Numbers from 0 to 1, the same every time: the dots must not move when the drawing is drawn again. */
export function even(seed) {
  let at = seed;
  return () => (at = (at * 16807) % 2147483647) / 2147483647;
}

/** Where a number of people is, from the top of the stream down. */
function scaleOf({ screened, planned }, top, height) {
  const full = planned ? planned * BLUNT : Math.max(1, screened);
  const each = height / full;
  const cut = screened > full + 0.5 ? planned + 9 / each : 0;
  const cutAt = top + cut * each;
  const at = (count) =>
    !cut || count <= cut
      ? top + count * each
      : cutAt + ((count - cut) / (screened - cut)) * (top + height - cutAt);
  return { at, cut, cutAt };
}

/**
 * @param {Object} tools The makers of svg.js, with `place`, `hatch` (the id of the pattern) and `view`.
 * @param {Object} at Where it goes: `left`, `gate` and `right`, `end` of treatment, `top`, `height`, the `width` of the drawing, and `phone`.
 * @returns {Element[]} The stream with its places: people who come in, fail screening and leave.
 */
export function stream(tools, at) {
  const { rect, path, line, text, mark, place, chip, box, view } = tools;
  const { left, gate, right, top, height, width, phone } = at;
  const { screened, enrolled, finish, planned, short } = view.people;
  const scale = scaleOf(view.people, top, height);
  const { at: y } = scale;
  const bottom = top + height;
  const parts = [];

  parts.push(
    path(`M${left} ${top}H${right}V${y(finish)}L${gate + 6} ${y(enrolled)}H${left}z`, 'st-stream')
  );
  const failing = y(screened) - y(enrolled);
  if (failing > 0.4) {
    const turn = gate - Math.min(gate - left - 8, Math.max(4, failing));
    parts.push(
      path(
        `M${left} ${y(enrolled)}H${gate - 12}Q${gate} ${y(enrolled)} ${gate} ${y(enrolled) + 10}V${bottom + 12}H${turn}V${y(screened)}H${left}z`,
        'st-failed'
      )
    );
  }
  const gone = path(`M${gate + 6} ${y(enrolled)}L${right} ${y(finish)}V${y(enrolled)}z`, 'st-gone');
  gone.setAttribute('fill', `url(#${tools.hatch})`);
  parts.push(hatchOf(tools), gone, ...events(tools, at, y));

  if (planned) {
    const line0 = y(planned);
    const gap = line0 - y(enrolled);
    if (short) {
      parts.push(rect(gate + 2, y(enrolled) + 1, right - gate - 3, gap - 2, 'st-short'));
      if (gap >= 14) {
        const words = `about ${numberSaid(short)} short${phone ? '' : ' of the plan'}`;
        parts.push(text(gate + 10, y(enrolled) + gap / 2 + 4, words, 'st-xs st-b st-plan'));
      }
    }
    if (scale.cut) parts.push(...wave(tools, left, enrolled > scale.cut ? right : gate - 4, scale));
    const locked = view.named.n_planned.from === 'protocol';
    parts.push(line(left, line0, right + 4, line0, 'st-planned'));
    if (locked) parts.push(mark('lock', right + 8, line0 - 6, 10));
    const room = width - right - 24;
    const words = phone ? numberSaid(planned) : fit(`${numberSaid(planned)} planned`, room, 11.5);
    parts.push(text(right + (locked ? 21 : 8), line0 + 4, words, 'st-s st-b st-plan'));
    if (phone) parts.push(text(right + 8, line0 + 18, 'planned', 'st-s st-plan'));
    else if (scale.cut) {
      parts.push(text(right + 8, line0 + 17, 'below the cut,', 'st-xs st-soft'));
      parts.push(text(right + 8, line0 + 29, 'not to scale', 'st-xs st-soft'));
    }
  }
  if (view.shown) parts.push(...plantedOn(tools, at, y(enrolled)));

  parts.push(text(phone ? left : gate + 8, top - 7, enrolledSaid(view), 'st-b'));
  const finishing = numberSaid(Math.round(finish));
  const said = phone ? ['About', finishing, 'finish'] : [`About ${finishing}`, 'finish'];
  said.forEach((words, k) => {
    const cls = words.includes(finishing) ? 'st-s st-b' : 'st-xs st-soft';
    parts.push(text(right + 8, top + 8 + k * 14, words, cls));
  });

  const wide = gate - left - 12;
  const tall = phone ? 44 : 36;
  const set = tools.sourceOf('screened') === 'delta';
  parts.push(
    place(
      'screened',
      [left - 1, top - 1, wide, height + 2],
      [
        ...box(left + 3, top + 8, wide - 8, tall, set),
        ...(set ? [mark('delta', left + wide - 22, top + 13)] : []),
        text(left + 10, top + (phone ? 26 : 23), fit(numberSaid(screened), wide - 34, 12), 'st-b'),
        text(left + 10, top + (phone ? 42 : 37), 'screened', 'st-xs st-soft')
      ]
    )
  );
  const under = bottom + 10;
  const chipTall = phone ? 38 : 24;
  const failRoom = gate - left + (phone ? -2 : 8);
  const failWords = `${shareSaid(view.named.screen_fail_rate.value)} fail`;
  const failLong = `${failWords} screening`;
  parts.push(chip('fail', [left - 2, under, failRoom, chipTall], [failLong, failWords]));
  const from = phone ? gate + 8 : gate + (right - gate) * 0.45;
  const leaveRoom = phone ? width - from - 5 : Math.min(246, width - from - 6);
  const drop = Math.min(from + leaveRoom * 0.6, right - 16);
  const share = (drop - gate) / (right - gate);
  const middle = (y(enrolled - (enrolled - finish) * share) + y(enrolled)) / 2;
  parts.push(
    line(drop, middle, drop, under, 'st-lead'),
    chip(
      'leave',
      [from, under, leaveRoom, chipTall],
      [summaryOf(view, 'leave'), `${shareSaid(view.named.dropout_rate.value)} leave early`]
    )
  );
  return parts.flat();
}

/** Dots for adverse events, as many as their rate says; before the gate for those before the first dose. */
function events({ dot, view }, { left, gate, right, top, phone }, y) {
  const next = even(11);
  const { enrolled, finish } = view.people;
  const dots = (rate, from, to, bottomAt) =>
    Array.from({ length: Math.min(330, Math.round(rate * (phone ? 0.6 : 1))) }, () => {
      const across = next();
      const down = next();
      const room = bottomAt(across) - top - 8;
      return room > 0 && dot(from + across * (to - from), top + 4 + down * room, 1.4, 'st-event');
    }).filter(Boolean);
  const level = (across) => y(enrolled - (enrolled - finish) * across);
  return [
    ...dots(view.named.ae_rate.value * 110, gate + 12, right - 4, level),
    ...dots(view.named.ae_screen_rate.value * 30, left + 4, gate - 4, () => y(enrolled))
  ];
}

function hatchOf({ make, rect, path, hatch }) {
  const pattern = make(
    'pattern',
    {
      id: hatch,
      width: 6,
      height: 6,
      patternUnits: 'userSpaceOnUse',
      patternTransform: 'rotate(45)'
    },
    [rect(0, 0, 6, 6, 'st-hatch-back'), path('M0 0V6', 'st-line st-hatch')]
  );
  return make('defs', {}, [pattern]);
}

/** The cut: a wavy line where the stream is longer than there is room. */
function wave({ path }, from, to, { cutAt }) {
  let d = '';
  for (let x = from, up = false; x < to; x += 7, up = !up) d += `l7 ${up ? -4 : 4}`;
  return [
    path(`M${from} ${cutAt + 1}${d}`, 'st-line st-gap'),
    path(`M${from} ${cutAt - 1.5}${d}M${from} ${cutAt + 3.5}${d}`, 'st-line st-wave')
  ];
}

/** What is planted on the people: at the gate, and over the whole treatment. */
function plantedOn({ rect, path, line, text, shortcut, sourceOf, view }, at, enrolledAt) {
  const { gate, right, end, top } = at;
  const parts = [];
  const tone = (place) => (sourceOf(place) === 'delta' ? 'st-ours' : 'st-usual');
  // The simulator's own share stands in Findings: a flag would say that it was planted.
  if (sourceOf('gate') === 'delta' && view.named.ie_violation_rate.value) {
    const share = shareSaid(view.named.ie_violation_rate.value);
    const long = `${share} against a criterion`;
    const words = widthOf(long) < right - gate - 16 ? long : `${share} break a criterion`;
    const wide = widthOf(words) + 16;
    parts.push(
      shortcut('gate', [
        line(gate, top - 3, gate, Math.max(enrolledAt, top + 20), 'st-pole st-ours'),
        path(`M${gate} ${top + 2}h${wide}l-5 8.5 5 8.5h${-wide}z`, 'st-flag-on st-ours'),
        text(gate + 6, top + 14.5, words, 'st-xs st-b st-on')
      ])
    );
  }
  if (view.named.liver_rate.value) {
    const words = summaryOf(view, 'liver');
    const long = `${words}, at any point in treatment`;
    const wide = end - gate - 6;
    const y = top + (parts.length ? 23 : 3);
    const brief = words.replace('get a liver', 'liver').split(',')[0];
    const said = [long, words, brief].find((one) => widthOf(one) < wide - 12);
    parts.push(
      shortcut('liver', [
        rect(gate + 6, y, wide, 17, `st-band ${tone('liver')}`),
        text(gate + 12, y + 12.5, said ?? fit(brief, wide - 12), `st-xs st-b ${tone('liver')}`)
      ])
    );
  }
  return parts;
}
