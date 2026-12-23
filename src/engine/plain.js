// Text a protocol file holds, as plain text. USDM lets a text hold markup
// (paragraphs, lists, tables) and references to other parts of the file
// (`<usdm:tag name="min_age"/>`). A page shows text and never markup, so both
// are turned into words here.
//
// The files come from strangers. Nothing is fetched or run, only elements
// known by name are taken for markup (a `<50` stays what it is), and the work
// and the length of what comes out are both limited.

/** The longest text a protocol keeps, in characters. */
export const TEXT_LIMIT = 10000;

/** The most of one text that is looked at. Markup is longer than its words. */
const SOURCE_LIMIT = 200000;

const isText = (value) => typeof value === 'string';

/** Elements that start and end a line of their own. */
const BLOCKS = new Set(
  'address article aside blockquote body br caption center dd div dl dt figcaption figure footer h1 h2 h3 h4 h5 h6 header hr html li main nav ol p pre section table tbody tfoot thead tr ul'.split(
    ' '
  )
);
/** Elements within a line: they go, and their words stay where they are. */
const INLINE = new Set(
  'a abbr b big bdi bdo cite code col colgroup del dfn em font i img ins kbd label mark q s samp small span strike strong sub sup td th tt u var wbr'.split(
    ' '
  )
);
/** Elements whose words are not for a reader. */
const HIDDEN = new Set(['script', 'style', 'template', 'title', 'head', 'svg', 'iframe', 'object']);

const NAMED = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  le: '≤',
  ge: '≥',
  ne: '≠',
  plusmn: '±',
  times: '×',
  divide: '÷',
  deg: '°',
  micro: 'µ',
  middot: '·',
  bull: '•',
  reg: '®',
  trade: '™',
  copy: '©',
  sect: '§',
  dagger: '†',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  alpha: 'α',
  beta: 'β',
  gamma: 'γ',
  delta: 'δ',
  mu: 'μ',
  frac12: '½',
  sup2: '²',
  sup3: '³',
  rarr: '→',
  uarr: '↑',
  darr: '↓'
};

/** Character references, once over: `&amp;lt;` is the text `&lt;`. */
const decoded = (text) =>
  text.replace(
    /&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([a-zA-Z][a-zA-Z0-9]{1,9}));/g,
    (all, ten, hex, name) => {
      if (name) return Object.prototype.hasOwnProperty.call(NAMED, name) ? NAMED[name] : all;
      const code = ten ? Number(ten) : Number.parseInt(hex, 16);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ' ';
    }
  );

// What is no character to show or to store: control characters, half a
// surrogate pair, the two that stand for no character, and the ones that turn
// the direction of the text around them.
const UNSHOWN =
  /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\ufffe\uffff]|\p{Cs}/gu;

/**
 * A plain text, tidied: one space between words, no empty lines, at most
 * twelve spaces before a line. It is not read for markup, so a text with a
 * `<` in it stays whole; tidying twice changes nothing.
 * @param {*} given The text; anything else is ''.
 * @returns {string} The text.
 */
export function tidy(given) {
  if (!isText(given)) return '';
  return given
    .replace(UNSHOWN, '')
    .split(/\r\n|[\n\r\u2028\u2029]/)
    .map((line) => {
      const words = line.trim().replace(/\s+/g, ' ');
      const before = /^ {0,12}/.exec(line.replace(/\t/g, '  '))[0];
      return words && before + words;
    })
    .filter(Boolean)
    .join('\n')
    .trim();
}

/** A text on one line, tidied. */
export const oneLine = (given) => tidy(given).replace(/\s+/g, ' ');

/**
 * A text cut to a length, with an ellipsis where it was cut.
 * @param {string} text The text.
 * @param {number} limit The most characters.
 * @returns {string} The text, no longer than the limit.
 */
export function cut(text, limit) {
  if (text.length <= limit) return text;
  // Half a surrogate pair at the cut goes with its other half.
  return `${text.slice(0, limit - 1).replace(/[\ud800-\udbff]$/, '')}…`;
}

/** The attributes of an element, by name, as far as its first thousand characters. */
export function attributesOf(said) {
  const found = new Map();
  for (const [, name, double, single] of said
    .slice(0, 1000)
    .matchAll(/([a-zA-Z][\w:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    if (!found.has(name)) found.set(name, decoded(double === undefined ? single : double));
  }
  return found;
}

// One element's tag, from its `<`. No other `<` is taken inside it, so a file
// of nothing but `<` is read in one pass.
const TAG = /<(\/?)([a-zA-Z][\w:-]*)(?![\w:-])((?:"[^"<]*"|'[^'<]*'|[^<>"'])*)>/y;

/** Whether a tag is an element's, and not words: `a <b and c> d` is a comparison. */
const isElement = (name, rest) => {
  if (name.includes(':')) return true;
  if (!BLOCKS.has(name) && !INLINE.has(name) && !HIDDEN.has(name)) return false;
  return name.length > 1 || rest.includes('=') || /^\s*\/?$/.test(rest);
};

/**
 * A text with markup and references, as plain text: a paragraph a line, a
 * list's items each on a line after a dash, a table's row on a line with bars
 * between its cells.
 * @param {*} given The text.
 * @param {(name: string, attributes: Map<string, string>) => ?string} [refer] What a reference stands for, or null when that is not known. A reference is an element whose name starts `usdm:`.
 * @returns {{text: string, unresolved: string[], cut: boolean}} The text; the names of the references that could not be resolved, which stand in the text in square brackets; and whether it was cut to the limit.
 */
export function plainText(given, refer = () => null) {
  if (!isText(given)) return { text: '', unresolved: [], cut: false };
  const source = given.slice(0, SOURCE_LIMIT);
  let shortened = given.length > SOURCE_LIMIT;
  const unresolved = [];
  const lines = [];
  let size = 0;
  let line = '';
  let lists = 0;
  let before = ''; // what the next line starts with
  const indent = () => '  '.repeat(Math.min(6, Math.max(0, lists - 1)));
  let bar = false; // whether a cell is before the next words on the line
  const add = (words) => {
    if (bar && words.trim()) {
      line = `${line.trimEnd()} | `;
      bar = false;
    }
    line += words;
  };
  const end = () => {
    const words = line.trim();
    line = '';
    bar = false;
    if (!words) return;
    lines.push(before + words);
    size += before.length + words.length + 1;
    // A second paragraph of a list's item stands under its first.
    before = lists ? `${indent()}  ` : '';
  };
  // In a text with blocks, a line break is only a space, as on a page.
  const blocked = /<(?:p|div|ul|ol|li|table|br|h[1-6])\b/i.test(source);
  const say = (words) => {
    if (blocked) {
      add(decoded(words).replace(/\s+/g, ' '));
      return;
    }
    const parts = decoded(words).split(/\r\n|\n|\r/);
    parts.forEach((part, index) => {
      if (index) end();
      add(part);
    });
  };

  let at = 0;
  while (at < source.length && size + line.length <= TEXT_LIMIT) {
    const open = source.indexOf('<', at);
    if (open < 0) {
      say(source.slice(at));
      break;
    }
    if (open > at) say(source.slice(at, open));
    if (source.startsWith('<!--', open)) {
      const close = source.indexOf('-->', open + 4);
      if (close < 0) break;
      at = close + 3;
      continue;
    }
    TAG.lastIndex = open;
    const tag = TAG.exec(source);
    const name = tag ? tag[2].toLowerCase() : '';
    if (!tag || !isElement(name, tag[3])) {
      add('<');
      at = open + 1;
      continue;
    }
    at = TAG.lastIndex;
    const closing = tag[1] === '/';
    if (HIDDEN.has(name)) {
      if (closing || tag[3].endsWith('/')) continue;
      const close = new RegExp(`</${name}`, 'gi');
      close.lastIndex = at;
      const found = close.exec(source);
      if (!found) break;
      at = found.index;
    } else if (name.startsWith('usdm:')) {
      if (closing) continue;
      const attributes = attributesOf(tag[3]);
      const found = refer(name, attributes);
      if (found) add(found);
      else {
        const called = oneLine(attributes.get('name') || attributes.get('attribute') || '').slice(
          0,
          80
        );
        unresolved.push(called || 'reference');
        add(`[${called || 'reference'}]`);
      }
    } else if (name === 'td' || name === 'th') {
      if (!closing && line.trim()) bar = true;
    } else if (BLOCKS.has(name)) {
      end();
      if (name === 'ul' || name === 'ol') {
        lists = Math.max(0, lists + (closing ? -1 : 1));
        before = lists ? `${indent()}  ` : '';
      } else if (name === 'li' && !closing) before = `${indent()}- `;
    }
  }
  if (at < source.length && size + line.length > TEXT_LIMIT) shortened = true;
  end();
  const text = tidy(lines.join('\n'));
  return {
    text: cut(text, TEXT_LIMIT),
    unresolved,
    cut: shortened || text.length > TEXT_LIMIT
  };
}
