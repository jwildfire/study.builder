// Makers for the drawing. A text of a file only ever becomes the text of an
// element or the value of an attribute.

const SVG = 'http://www.w3.org/2000/svg';
/** The width of a character of the drawing's mono face, as a share of its size. */
const WIDE = 0.605;

const n = (value) => String(Math.round(value * 10) / 10);

const MARKS = {
  lock: ['M1.8 5.2h8.4v6H1.8z', 'M3.6 5.4V3.6a2.4 2.4 0 0 1 4.8 0v1.8'],
  delta: ['', 'M6 1.7 11 10.6H1z'],
  back: ['', 'M4.6 1.6 1.6 4.6l3 3M1.8 4.6h5.4a2.9 2.9 0 0 1 0 5.8H4.4'],
  flag: ['M1.8 1h1.5v10.4H1.8zM3.3 1.4h7L8.4 4l1.9 2.7h-7z', '']
};

/** Letters outside Latin are wide. */
const share = (letter) => (letter > '⹿' ? 1.1 : WIDE);
/** How wide a text is in the drawing, in pixels. */
export const widthOf = (text, size = 11) =>
  [...text].reduce((sum, letter) => sum + share(letter), 0) * size;

/** A text cut to a width, with an ellipsis. The whole of it stands in the side sheet. */
export function fit(text, room, size = 11) {
  // One way through, and no further than there is room: a name may be 10,000 letters long.
  const most = room / size;
  let kept = '';
  let wide = 0;
  let cut = '';
  for (const letter of text) {
    if (!cut && wide + share(letter) + WIDE > most) cut = kept || letter;
    kept += letter;
    wide += share(letter);
    if (wide > most) return `${cut.trimEnd()}…`;
  }
  return text;
}

/**
 * @param {Document} doc The document to make elements in.
 * @returns {Object} The makers. A color is a class of styles.js, never an attribute.
 */
export function svgOf(doc) {
  const make = (tag, attributes = {}, kids = []) => {
    const node = doc.createElementNS(SVG, tag);
    for (const [name, value] of Object.entries(attributes)) {
      if (value === undefined || value === null || value === '') continue;
      node.setAttribute(name, typeof value === 'number' ? n(value) : value);
    }
    node.append(...kids);
    return node;
  };
  const rect = (x, y, width, height, cls) =>
    make('rect', { x, y, width: Math.max(0, width), height: Math.max(0, height), class: cls });
  const path = (d, cls) => make('path', { d, class: cls });
  const line = (x1, y1, x2, y2, cls) =>
    path(`M${n(x1)} ${n(y1)}L${n(x2)} ${n(y2)}`, `st-line ${cls}`);
  const text = (x, y, words, cls = '', anchor = '') => {
    const node = make('text', { x, y, class: cls, 'text-anchor': anchor });
    node.textContent = words;
    return node;
  };
  const dot = (cx, cy, r, cls) => make('circle', { cx, cy, r, class: cls });
  /** The lock, the triangle or the flag, 12 px wide unless told. */
  const mark = (name, x, y, size = 12) => {
    const [solid, open] = MARKS[name];
    const kids = [];
    if (solid) kids.push(path(solid, 'st-solid'));
    if (open) kids.push(path(open, 'st-open'));
    return make(
      'g',
      {
        class: `st-mark st-${name}`,
        transform: `translate(${n(x)} ${n(y)}) scale(${n(size / 12)})`
      },
      kids
    );
  };
  /** A box with a raised edge; a planned deviation has a thick edge of its own color. */
  const box = (x, y, width, height, deviates) => [
    rect(x, y, width, height, deviates ? 'st-box st-ours' : 'st-box'),
    path(`M${n(x)} ${n(y + height)}h${n(width)}v${n(-height)}`, 'st-line st-edge')
  ];
  return { make, rect, path, line, text, dot, mark, box };
}
