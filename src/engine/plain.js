// Text a protocol file holds, as plain text. USDM lets a text hold markup
// (paragraphs, lists, tables) and references to other parts of the file
// (`<usdm:tag name="min_age"/>`). A page shows text and never markup, so both
// are turned into words here.
//
// The files come from strangers. Nothing is fetched or run, only elements
// known by name are taken for markup (a `<50` stays what it is), and the work
// and the length of what comes out are both limited.

/** The longest text a protocol keeps, in characters: Unicode code points, as JSON Schema counts them. */
export const TEXT_LIMIT = 10000;

/** The most of one text that is looked at. Markup is longer than its words. */
export const SOURCE_LIMIT = 200000;

const isText = (value) => typeof value === 'string';

/** Elements that start and end a line of their own. */
const BLOCKS = new Set(
  'address article aside blockquote body br caption center dd div dl dt figcaption figure footer h1 h2 h3 h4 h5 h6 header hr html li main nav ol p pre section table tbody tfoot thead tr ul'.split(
    ' '
  )
);
/** Elements within a line: they go, and their words stay where they are. */
const INLINE = new Set(
  'a abbr b big bdi bdo cite code col colgroup del dfn em font i img ins kbd label mark q s samp small span strike strong sub sup tt u var wbr'.split(
    ' '
  )
);
/** A table's cells, which stand on their row's line; and the parts of a table that end a line. */
const CELLS = new Set(['td', 'th']);
const TABLE = new Set(['table', 'thead', 'tbody', 'tfoot', 'tr', 'caption']);
/** Elements whose words are not for a reader. */
const HIDDEN = new Set(['script', 'style', 'template', 'title', 'head', 'svg', 'iframe', 'object']);

// Latin-1's named letters and signs, in the order of their codes from 161. The
// no-break space before them is a space, and the soft hyphen among them nothing.
const LATIN =
  'iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml';
const NAMED = {
  ...Object.fromEntries(
    LATIN.split(' ').map((name, index) => [name, String.fromCodePoint(161 + index)])
  ),
  shy: '',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  le: '≤',
  ge: '≥',
  ne: '≠',
  bull: '•',
  trade: '™',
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

/** Whether a text has more characters than a limit, counted as code points. */
export const isLonger = (text, limit) =>
  text.length > limit && (text.length > 2 * limit || [...text].length > limit);

/**
 * A text cut to a length, with an ellipsis where it was cut.
 * @param {string} text The text.
 * @param {number} limit The most characters.
 * @returns {string} The text, no longer than the limit.
 */
export function cut(text, limit) {
  if (!isLonger(text, limit)) return text;
  return `${[...text.slice(0, 2 * limit)].slice(0, limit - 1).join('')}…`;
}

const paired = (from, to) => new Map([...from].map((one, index) => [one, [...to][index]]));
const RAISED = paired('0123456789+-−–=()ni', '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁻⁻⁼⁽⁾ⁿⁱ');
const LOWERED = paired('0123456789+-−–=()', '₀₁₂₃₄₅₆₇₈₉₊₋₋₋₌₍₎');
/** What is raised for its looks and is read the same on the line: `5th`, a trademark, a footnote's sign. */
const ORNAMENT = /^(?:st|nd|rd|th|TM|SM|[®™℠©*†‡§¶]+)$/i;

/**
 * Raised or lowered words on a plain line. On it a power would run into its
 * number, and `10<sup>9</sup>` be read as 109, so: Unicode's own raised or
 * lowered characters where it has them all, and else a `^` or a `_` before
 * the words. Lowered words with no digit in them stay as they are (`Cmax`).
 */
function shifted(kind, words) {
  const said = words.trim();
  if (!said) return words;
  const after = /\s$/.test(words) ? ' ' : '';
  const own = kind === 'sup' ? RAISED : LOWERED;
  const each = [...said];
  if (each.every((one) => own.has(one))) return each.map((one) => own.get(one)).join('') + after;
  if (kind === 'sup' ? ORNAMENT.test(said) : !/\d/.test(said)) return said + after;
  const mark = kind === 'sup' ? '^' : '_';
  return `${mark}${/^[\p{L}\p{N}.]+$/u.test(said) ? said : `(${said})`}${after}`;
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
  if (!BLOCKS.has(name) && !INLINE.has(name) && !CELLS.has(name) && !HIDDEN.has(name)) {
    return false;
  }
  return name.length > 1 || rest.includes('=') || /^\s*\/?$/.test(rest);
};

/**
 * A text with markup and references, as plain text: a paragraph a line, a
 * list's items each on a line after a dash, a table's row on a line with a bar
 * before every cell but the first, and powers kept apart from their numbers.
 * @param {*} given The text.
 * @param {(name: string, attributes: Map<string, string>) => ?{text: string, unresolved: string[], cut: boolean}} [refer] What a reference stands for, in the form this function returns, or null when that is not known. A reference is an element whose name starts `usdm:`.
 * @param {{limit?: number}} [options] The most characters of what comes out.
 * @returns {{text: string, unresolved: string[], cut: boolean}} The text; the names of the references that could not be resolved, which stand in the text in square brackets, those within a referenced text included; and whether some of it is missing, which an ellipsis at its end says too: it was longer than the limit, or a comment or an element whose words are not shown never ended.
 */
export function plainText(given, refer = () => null, { limit = TEXT_LIMIT } = {}) {
  if (!isText(given)) return { text: '', unresolved: [], cut: false };
  const source = given.slice(0, SOURCE_LIMIT);
  let missing = given.length > SOURCE_LIMIT; // from the end
  let within = false; // whether a referenced text was cut
  const unresolved = [];
  const lines = [];
  let size = 0;
  let line = '';
  let lists = 0;
  let before = ''; // what the next line starts with
  const indent = () => '  '.repeat(Math.min(6, Math.max(0, lists - 1)));
  let table = false; // whether a table is open,
  let cells = 0; // how many cells its row has so far,
  let cell = false; // whether one is open,
  let nested = 0; // and how many tables are open inside that one
  let shift = null; // the raised or lowered words being read, and where they start
  const settle = () => {
    if (shift) line = line.slice(0, shift.from) + shifted(shift.kind, line.slice(shift.from));
    shift = null;
  };
  const end = () => {
    settle();
    const words = line.trim();
    line = '';
    const row = cells > 0;
    cells = 0;
    if (!words || (row && /^[|\s]*$/.test(words))) return;
    lines.push(before + words);
    size += before.length + words.length + 1;
    // A second paragraph of a list's item stands under its first.
    before = lists ? `${indent()}  ` : '';
  };
  const nextCell = () => {
    settle();
    if (cells) line = `${line.trimEnd()} | `;
    cells += 1;
    cell = true;
  };
  // In a text with blocks, a line break is only a space, as on a page.
  const blocked = /<(?:p|div|ul|ol|li|table|tr|br|h[1-6])\b/i.test(source);
  const say = (words) => {
    if (blocked) {
      line += decoded(words).replace(/\s+/g, ' ');
      return;
    }
    const parts = decoded(words).split(/\r\n|\n|\r/);
    parts.forEach((part, index) => {
      if (index) end();
      line += part;
    });
  };

  // A character is one or two of a string's units; the cut at the end is exact.
  const room = 2 * limit;
  let at = 0;
  while (at < source.length && size + line.length <= room) {
    const open = source.indexOf('<', at);
    if (open < 0) {
      say(source.slice(at));
      at = source.length;
      break;
    }
    if (open > at) say(source.slice(at, open));
    if (source.startsWith('<!--', open)) {
      const close = source.indexOf('-->', open + 4);
      if (close < 0) {
        missing ||= Boolean(source.slice(open + 4).trim());
        break;
      }
      at = close + 3;
      continue;
    }
    TAG.lastIndex = open;
    const tag = TAG.exec(source);
    const name = tag ? tag[2].toLowerCase() : '';
    if (!tag || !isElement(name, tag[3])) {
      line += '<';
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
      if (!found) {
        missing ||= Boolean(source.slice(at).trim());
        break;
      }
      at = found.index;
    } else if (name.startsWith('usdm:')) {
      if (closing) continue;
      const attributes = attributesOf(tag[3]);
      const found = refer(name, attributes);
      if (found) {
        line += found.text;
        unresolved.push(...found.unresolved);
        within ||= found.cut;
      } else {
        const called = oneLine(attributes.get('name') || attributes.get('attribute') || '').slice(
          0,
          80
        );
        unresolved.push(called || 'reference');
        line += `[${called || 'reference'}]`;
      }
    } else if (name === 'sup' || name === 'sub') {
      settle();
      if (!closing) shift = { kind: name, from: line.length };
    } else if (cell && (nested || !TABLE.has(name) || (name === 'table' && !closing))) {
      // Whatever a cell holds stays on its row's line, a table inside it too.
      if (name === 'table') nested += closing ? -1 : 1;
      if (BLOCKS.has(name) || (nested && CELLS.has(name))) line += ' ';
      else if (CELLS.has(name)) {
        if (closing) cell = false;
        else nextCell();
      }
    } else if (CELLS.has(name)) {
      if (!closing && table) nextCell();
      else line += ' ';
    } else if (BLOCKS.has(name)) {
      end();
      if (TABLE.has(name)) {
        cell = false;
        table = !(name === 'table' && closing);
      }
      if (name === 'ul' || name === 'ol') {
        lists = Math.max(0, lists + (closing ? -1 : 1));
        before = lists ? `${indent()}  ` : '';
      } else if (name === 'li' && !closing) before = `${indent()}- `;
    }
  }
  if (at < source.length && size + line.length > room) missing = true;
  end();
  const text = tidy(lines.join('\n'));
  return {
    text: cut(missing && text ? `${text}…` : text, limit),
    unresolved,
    cut: missing || within || isLonger(text, limit)
  };
}
