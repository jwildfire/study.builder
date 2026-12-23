// Text a protocol file holds, as plain text. USDM lets a text hold markup
// (paragraphs, lists, tables) and references to other parts of the file
// (`<usdm:tag name="min_age"/>`). A page shows text and never markup, so both
// are turned into words here.
//
// The files come from strangers. Nothing is fetched or run, and the work and
// the length of what comes out are both limited. A criterion's numbers matter,
// so two rules hold throughout: only what is markup beyond doubt is taken for
// it, and the rest stays as typed (`<50`, `a <b and c> d`); and what is left
// out leaves a space where it stood, so that nothing joins across it, and is
// counted.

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
  'a abbr b big bdi bdo cite code col colgroup dfn em font i img ins kbd label mark q samp small span strong sub sup tt u var wbr'.split(
    ' '
  )
);
/** A table's cells, which stand on their row's line; and the parts of a table that end a line. */
const CELLS = new Set(['td', 'th']);
const TABLE = new Set(['table', 'thead', 'tbody', 'tfoot', 'tr', 'caption']);
/** Elements whose words were struck out. */
const STRUCK = new Set(['del', 's', 'strike']);
/** Elements whose words are not for a reader. */
const HIDDEN = new Set(['script', 'style', 'template', 'title', 'head', 'svg', 'iframe', 'object']);

// Latin-1's named letters and signs, in the order of their codes from 161.
const LATIN =
  'iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml';
// The others a protocol may name, each with its character: signs, dashes and
// quotation marks, arrows, and Greek.
const OTHERS =
  'amp & lt < gt > AMP & LT < GT > quot " apos \' le ≤ ge ≥ leq ≤ geq ≥ les ⩽ ges ⩾ ne ≠ minus − plus + equals = percnt % permil ‰ num # ast * lowast ∗ frasl ⁄ sol / half ½ infin ∞ asymp ≈ ap ≈ approx ≈ cong ≅ sim ∼ equiv ≡ prop ∝ radic √ sum ∑ prod ∏ part ∂ int ∫ prime ′ Prime ″ sdot ⋅ there4 ∴ and ∧ or ∨ cap ∩ cup ∪ isin ∈ notin ∉ sub ⊂ sup ⊃ sube ⊆ supe ⊇ empty ∅ forall ∀ exist ∃ nabla ∇ perp ⊥ oplus ⊕ otimes ⊗ bull • trade ™ dagger † Dagger ‡ euro € fnof ƒ ell ℓ loz ◊ check ✓ ndash – mdash — hyphen ‐ dash ‐ horbar ― hellip … oline ‾ circ ˆ tilde ˜ lsquo ‘ rsquo ’ sbquo ‚ ldquo “ rdquo ” bdquo „ lsaquo ‹ rsaquo › larr ← uarr ↑ rarr → darr ↓ harr ↔ lArr ⇐ uArr ⇑ rArr ⇒ dArr ⇓ hArr ⇔ OElig Œ oelig œ Scaron Š scaron š Yuml Ÿ Alpha Α Beta Β Gamma Γ Delta Δ Epsilon Ε Zeta Ζ Eta Η Theta Θ Iota Ι Kappa Κ Lambda Λ Mu Μ Nu Ν Xi Ξ Omicron Ο Pi Π Rho Ρ Sigma Σ Tau Τ Upsilon Υ Phi Φ Chi Χ Psi Ψ Omega Ω alpha α beta β gamma γ delta δ epsilon ε zeta ζ eta η theta θ iota ι kappa κ lambda λ mu μ nu ν xi ξ omicron ο pi π rho ρ sigmaf ς sigma σ tau τ upsilon υ phi φ chi χ psi ψ omega ω';
const SPACES = 'nbsp ensp emsp thinsp hairsp numsp puncsp Tab NewLine';
const NAMED = new Map([
  ...LATIN.split(' ').map((name, index) => [name, String.fromCodePoint(161 + index)]),
  ...Array.from(OTHERS.matchAll(/(\S+) (\S+)/g), ([, name, sign]) => [name, sign]),
  ...SPACES.split(' ').map((name) => [name, ' '])
]);

// What Windows-1252 has at 0x80 to 0x9F, where Unicode has control characters:
// a dash or a quotation mark of an old document. Five places are empty.
const WINDOWS = '€ ‚ƒ„…†‡ˆ‰Š‹Œ Ž  ‘’“”•–—˜™š›œ žŸ';

/**
 * A text's characters as ones to show and to store. A control character stands
 * for a sign or for a space and never for nothing, so no two numbers join
 * where it was.
 */
const legible = (text) =>
  text
    // A line's end: vertical tab, form feed, next line.
    .replace(/[\u000b\u000c\u0085]/g, '\n')
    .replace(/[\u0080-\u009f]/g, (one) => WINDOWS[one.charCodeAt(0) - 0x80])
    // Word's own hyphen, and the soft one. A soft hyphen within a word goes, as a page has it.
    .replace(/(\p{L}?)\u00ad+(?=(\p{L}?))/gu, (all, one, other) => (one && other ? one : `${one}-`))
    .replace(/\u001e/g, '-')
    // Half a surrogate pair, and the two that stand for no character: something was there.
    .replace(/[\ufffe\uffff]|\p{Cs}/gu, '\ufffd')
    // The ones that turn the direction of the text around them have no width.
    .replace(/[\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/[\u0000-\u0008\u000e-\u001f\u007f]/g, ' ');

/** Character references, once over: `&amp;lt;` is the text `&lt;`. One that is not known stays as typed. */
const decoded = (text) =>
  text.replace(
    /&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([a-zA-Z][a-zA-Z0-9]{1,9}));/g,
    (all, ten, hex, name) => {
      if (name) return NAMED.has(name) ? NAMED.get(name) : all;
      const code = ten ? Number(ten) : Number.parseInt(hex, 16);
      // As a page reads one, 133 is Windows' ellipsis and not a line's end.
      if (code >= 0x80 && code <= 0x9f) return WINDOWS[code - 0x80];
      return code <= 0x10ffff ? String.fromCodePoint(code) : '\ufffd';
    }
  );

/**
 * A plain text, tidied: one space between words, no empty lines, at most
 * twelve spaces before a line. It is not read for markup, so a text with a
 * `<` in it stays whole; tidying twice changes nothing.
 * @param {*} given The text; anything else is ''.
 * @returns {string} The text.
 */
export function tidy(given) {
  if (!isText(given)) return '';
  return legible(given)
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

const SHIFTED = new Set([...RAISED.values(), ...LOWERED.values()]);

/**
 * Raised or lowered words on a plain line, where a power would run into its
 * number and `10<sup>9</sup>` be read as 109. They are Unicode's own raised or
 * lowered characters where it has them all, and else follow a `^` or a `_`,
 * in brackets unless they are one word and stand clear of what comes next.
 * Lowered words are part of a name (`Cmax`, `HbA1c`) and only stay apart from
 * a number.
 * @param {string} kind `sup` or `sub`.
 * @param {string} words The words.
 * @param {string} last The character before them.
 * @param {string} next What follows them, as far as it is known.
 * @returns {string} The words for the line.
 */
function shifted(kind, words, last, next) {
  const said = words.trim();
  if (!said) return words && ' ';
  const after = /\s$/.test(words) ? ' ' : '';
  const follows = after ? '' : next;
  const own = kind === 'sup' ? RAISED : LOWERED;
  const each = [...said];
  if (each.every((one) => own.has(one)) && !SHIFTED.has(last) && !SHIFTED.has(follows[0])) {
    return each.map((one) => own.get(one)).join('') + after;
  }
  const joins =
    kind === 'sup'
      ? !ORNAMENT.test(said)
      : /[\p{N}.]/u.test(last) ||
        (/[\p{N}.]$/u.test(said) && /^(?:\.?\p{N}|[-+−–±<>≤≥=])/u.test(follows));
  if (!joins) return said + after;
  const plain = /^[\p{L}\p{Nd}.]+$/u.test(said) && !/^[\p{L}\p{N}.^_+−–±<>≤≥=-]/u.test(follows);
  return `${kind === 'sup' ? '^' : '_'}${plain ? said : `(${said})`}${after}`;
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

// The attributes that are taken for one without quotation marks around their
// value, and those that need no value. `<b size=5>` is markup; `<b x=5>` may
// be a comparison, and a word alone is a word.
const ATTRIBUTES = new Set(
  'abbr align alt background bgcolor border bordercolor cellpadding cellspacing char charoff cite class clear color colspan content data datetime dir face frame headers height hidden href hspace id lang language link media name nowrap property rel role rowspan rules scope size span src start style summary tabindex target text title type usemap valign value vlink vspace width'.split(
    ' '
  )
);
const ALONE = new Set('compact controls hidden ismap loop noshade nowrap open reversed'.split(' '));
const ATTRIBUTE =
  /\s+([a-zA-Z_][\w:.-]*)(?:\s*=\s*(?:("[^"]*"|'[^']*')|([^\s"'=<>`]+)))?(?![\w=:."'`-])/y;

/** Whether what follows an element's name in its tag is attributes and nothing else. */
function isAttributes(rest) {
  const end = rest.trimEnd().replace(/\/$/, '').trimEnd().length;
  let at = 0;
  while (at < end) {
    ATTRIBUTE.lastIndex = at;
    const found = ATTRIBUTE.exec(rest);
    if (!found || ATTRIBUTE.lastIndex > rest.length) return false;
    const [, name, quoted, bare] = found;
    const known = name.toLowerCase();
    const sure =
      quoted !== undefined ||
      (bare === undefined
        ? ALONE.has(known)
        : ATTRIBUTES.has(known) || /^(?:on[a-z]+|(?:data|aria)-.+|xml(?:ns)?:.+)$/.test(known));
    if (!sure) return false;
    at = ATTRIBUTE.lastIndex;
  }
  return true;
}

/**
 * The element a tag is of, or '' where it is none and its text stays as typed:
 * `a <b and c> d` is a comparison. A prefix other than `usdm:` is passed over,
 * as in `<xhtml:p>`.
 */
function elementOf(closing, given, rest) {
  const lower = given.toLowerCase();
  if (lower.startsWith('usdm:')) return lower;
  const name = given.includes(':') ? /^[a-z][\w-]*:([a-z][a-z0-9]*)$/.exec(given)?.[1] : lower;
  if (![BLOCKS, INLINE, CELLS, STRUCK, HIDDEN].some((kind) => kind.has(name))) return '';
  return (closing ? !rest.trim() : isAttributes(rest)) ? name : '';
}

/** How deep raised and lowered words within others are told apart. */
const DEPTH = 6;

/**
 * A text with markup and references, as plain text: a paragraph a line, a
 * list's items each on a line after a dash, a table's row on a line with a bar
 * before every cell but the first, powers kept apart from their numbers, and
 * an image as its words or as `[image]`.
 * @param {*} given The text.
 * @param {(name: string, attributes: Map<string, string>) => ?{text: string, unresolved: string[], cut: boolean, out: Object<string, number>}} [refer] What a reference stands for, in the form this function returns, or null when that is not known. A reference is an element whose name starts `usdm:`.
 * @param {{limit?: number}} [options] The most characters of what comes out.
 * @returns {{text: string, unresolved: string[], cut: boolean, out: Object<string, number>}} The text; the names of the references that could not be resolved, which stand in the text in square brackets, those within a referenced text included; whether some of it is missing, which an ellipsis at its end says too: it was longer than the limit, or a comment or an element whose words are left out never ended; and how many parts are not in it as words, by what they were: `struck`, `img`, `comment`, or the element's name.
 */
export function plainText(given, refer = () => null, { limit = TEXT_LIMIT } = {}) {
  const out = {};
  const unresolved = [];
  if (!isText(given)) return { text: '', unresolved, cut: false, out };
  const source = given.slice(0, SOURCE_LIMIT);
  let missing = given.length > SOURCE_LIMIT; // from the end
  let within = false; // whether a referenced text was cut
  const lines = [];
  let size = 0;
  let line = '';
  let last = ' '; // the last character said
  let lists = 0;
  let before = ''; // what the next line starts with
  const indent = () => '  '.repeat(Math.min(6, Math.max(0, lists - 1)));
  let table = false; // whether a table is open,
  let cells = 0; // how many cells its row has so far,
  let cell = false; // whether one is open,
  let nested = 0; // and how many tables are open inside that one
  // The raised and lowered parts being read, each within the one before. One
  // that is closed waits for what comes next: more of the same, or its end.
  const shifts = [];
  let deep = 0; // how many more are open than are told apart

  const put = (words) => {
    if (!words) return;
    if (shifts.at(-1)?.closed) settle(words);
    const shift = shifts.at(-1);
    if (shift) shift.words += words;
    else line += words;
    size += words.length;
    last = words.at(-1);
  };
  const settle = (next = '') => {
    const { kind, words, last: ahead } = shifts.pop();
    last = ahead;
    size -= words.length;
    put(shifted(kind, words, ahead, next));
  };
  /** A space, where something was left out or starts anew. */
  const gap = () => {
    if (!/\s/.test(last)) put(' ');
  };
  const leave = (what, count = 1) => {
    out[what] = (out[what] || 0) + count;
  };
  /** The part that is raised or lowered here and still open, if any. */
  const inShift = () => (shifts.at(-1)?.closed ? shifts.at(-2) : shifts.at(-1));
  const end = () => {
    while (shifts.length) settle();
    deep = 0;
    const words = line.trim();
    line = '';
    last = ' ';
    const row = cells > 0;
    cells = 0;
    if (!words || (row && /^[|\s]*$/.test(words))) return;
    lines.push(before + words);
    size += before.length;
    // A second paragraph of a list's item stands under its first.
    before = lists ? `${indent()}  ` : '';
  };
  const nextCell = () => {
    while (shifts.length) settle();
    if (cells) put(' | ');
    cells += 1;
    cell = true;
  };
  // In a text with blocks, a line break is only a space, as on a page.
  const blocked = /<(?:[a-z][\w-]*:)?(?:p|div|ul|ol|li|table|tr|br|h[1-6])\b/i.test(source);
  const say = (typed) => {
    const words = legible(decoded(typed));
    if (blocked || inShift()) {
      put(words.replace(/\s+/g, ' '));
      return;
    }
    words.split(/\r\n|\n|\r/).forEach((part, index) => {
      if (index) end();
      put(part);
    });
  };
  /** Where an element that is left out ends, past those of its name within it; -1 where it never does. */
  const pastEnd = (given, from, inner) => {
    const each = new RegExp(`<(/?)${given}(?![\\w:-])[^<>]*>`, 'gi');
    each.lastIndex = from;
    let open = 1;
    for (let found = each.exec(source); found; found = each.exec(source)) {
      if (found[1]) open -= 1;
      else if (inner && !found[0].endsWith('/>')) open += 1;
      if (!open) return each.lastIndex;
    }
    return -1;
  };

  // A character is one or two of a string's units; the cut at the end is exact.
  const room = 2 * limit;
  let at = 0;
  while (at < source.length && size <= room) {
    const open = source.indexOf('<', at);
    if (open < 0) {
      say(source.slice(at));
      at = source.length;
      break;
    }
    if (open > at) say(source.slice(at, open));
    if (source.startsWith('<!--', open)) {
      const close = source.indexOf('-->', open + 4);
      if (source.slice(open + 4, close < 0 ? undefined : close).trim()) {
        leave('comment');
        missing ||= close < 0;
      }
      if (close < 0) break;
      gap();
      at = close + 3;
      continue;
    }
    TAG.lastIndex = open;
    const tag = TAG.exec(source);
    const closing = Boolean(tag && tag[1]);
    const name = tag ? elementOf(closing, tag[2], tag[3]) : '';
    if (!name) {
      put('<');
      at = open + 1;
      continue;
    }
    at = TAG.lastIndex;
    const shift = inShift();
    if (HIDDEN.has(name) || STRUCK.has(name)) {
      if (closing || tag[3].endsWith('/')) {
        gap();
        continue;
      }
      const past = pastEnd(tag[2], at, STRUCK.has(name));
      const inside = source.slice(at, past < 0 ? undefined : source.lastIndexOf('<', past - 1));
      if (inside.trim()) {
        leave(STRUCK.has(name) ? 'struck' : name);
        missing ||= past < 0;
      }
      if (past < 0) break;
      gap();
      at = past;
    } else if (name.startsWith('usdm:')) {
      if (closing) continue;
      const attributes = attributesOf(tag[3]);
      const found = refer(name, attributes);
      if (found) {
        put(cell || shift ? found.text.replace(/\s+/g, ' ') : found.text);
        for (const one of found.unresolved) unresolved.push(one);
        for (const [what, count] of Object.entries(found.out)) leave(what, count);
        within ||= found.cut;
      } else {
        const called = oneLine(attributes.get('name') || attributes.get('attribute') || '').slice(
          0,
          80
        );
        unresolved.push(called || 'reference');
        put(`[${called || 'reference'}]`);
      }
    } else if (name === 'img') {
      if (closing) continue;
      const alt = /\salt\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i.exec(tag[3].slice(0, 5000));
      gap();
      put(oneLine(decoded((alt && (alt[1] || alt[2] || alt[3])) || '')) || '[image]');
      gap();
      leave('img');
    } else if (name === 'q') {
      put('"');
    } else if (name === 'sup' || name === 'sub') {
      if (closing) {
        if (deep) deep -= 1;
        else if (shift) {
          if (shift !== shifts.at(-1)) settle();
          shift.closed = true;
        }
      } else if (shifts.at(-1)?.closed && shifts.at(-1).kind === name) {
        shifts.at(-1).closed = false; // one power in two pieces
      } else {
        if (shifts.at(-1)?.closed) settle('^');
        if (shifts.length < DEPTH) {
          shifts.push({ kind: name, words: '', last, blocks: 0, closed: false });
          last = ' ';
        } else {
          deep += 1;
          put('^');
        }
      }
    } else if (cell && (nested || !TABLE.has(name) || (name === 'table' && !closing))) {
      // Whatever a cell holds stays on its row's line, a table inside it too.
      if (name === 'table') nested += closing ? -1 : 1;
      if (BLOCKS.has(name) || (nested && CELLS.has(name))) gap();
      else if (CELLS.has(name)) {
        if (closing) cell = false;
        else nextCell();
      }
    } else if (CELLS.has(name)) {
      if (!closing && table) nextCell();
      else gap();
    } else if (
      shift &&
      BLOCKS.has(name) &&
      !TABLE.has(name) &&
      (!closing || shift.blocks || name === 'br')
    ) {
      // A line within a raised or lowered part is not one of the text's.
      if (name !== 'br' && name !== 'hr') shift.blocks += closing ? -1 : 1;
      gap();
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
  if (at < source.length && size > room) missing = true;
  end();
  const text = tidy(lines.join('\n'));
  return {
    text: cut(missing && text ? `${text}…` : text, limit),
    unresolved,
    cut: missing || within || isLonger(text, limit),
    out
  };
}
