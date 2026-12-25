// A table as CSV text, the same bytes on every machine: the rules of
// study.portfolio's table_csv() in R, and the one place that writes them here.
//
// Columns in the table's order under a header; dates as YYYY-MM-DD; date-times
// as YYYY-MM-DDTHH:MM:SSZ in UTC; numbers to 15 significant digits, never in
// e-notation; true and false; nothing for a missing value and "" for an empty
// text. A field with a comma, a quote or a line break is quoted. A text that
// starts with =, +, - or @ is written as it is.
//
// Two values are not written as R writes them, and no table of sim.data has
// one: a day after the year 9999, and the whole number -2147483648, which in R
// is a missing value.

const quoted = (text) => (/[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text);

/**
 * A size rounded to so many digits, as `d.ddde±n`. JavaScript rounds a tie up;
 * C, and so R, rounds it to the even digit.
 */
function rounded(size, digits) {
  const [longer, power] = size.toExponential(digits).split('e');
  const tie = longer.endsWith('5') && !/[1-9]/.test(size.toExponential(100).slice(digits + 2, 102));
  return tie && Number(longer.at(-2)) % 2 === 0
    ? `${longer.slice(0, -1)}e${power}`
    : size.toExponential(digits - 1);
}

/** What R's `formatC(x, digits = 15, format = "fg")` writes. */
function numberText(x) {
  if (Number.isNaN(x)) return '';
  if (x === 0) return '0';
  const sign = x < 0 ? '-' : '';
  const size = Math.abs(x);
  if (size === Infinity) return `${sign}Inf`;
  if (size >= 2 ** 53) return `${sign}${BigInt(size)}`;
  // R takes a size a hair under a power of ten for that power. It then writes
  // one digit less below 0.0001, and one more just under 10^15.
  const power = Math.floor(Math.log10(size) + 1e-12);
  const own = Number(size.toExponential(20).split('e')[1]);
  const digits = size < 1e-4 ? 15 + own - Math.min(power, -5) : Math.max(power + 1, 15);
  const [figures, shift] = rounded(size, digits).replace('.', '').split('e');
  const point = Number(shift) + 1;
  const whole = point > 0 ? figures.slice(0, point) : '0';
  const rest = '0'.repeat(Math.max(-point, 0)) + figures.slice(Math.max(point, 0));
  return `${sign}${whole}.${rest}`.replace(/\.?0*$/, '');
}

/** How a value is written, by its column's DuckDB type. */
const WRITERS = {
  VARCHAR: (value) => (value === '' ? '""' : quoted(value)),
  INTEGER: String,
  DOUBLE: numberText,
  BOOLEAN: String,
  DATE: String,
  TIMESTAMP: (value) => `${value.replace(' ', 'T')}Z`
};

/**
 * Write a table as CSV text.
 * @param {Object} table What `query` of an open database gives.
 * @param {string[]} table.columns The columns' names.
 * @param {string[]} table.types Their DuckDB types: `VARCHAR`, `INTEGER`, `DOUBLE`, `BOOLEAN`, `DATE` or `TIMESTAMP`.
 * @param {Object[]} table.rows The rows, by column name: a date as `YYYY-MM-DD`, a date-time as `YYYY-MM-DD HH:MM:SS`, null for a missing value.
 * @returns {string} The text. Throws for a column of another type.
 */
export function tableCsv({ columns, types, rows }) {
  const writers = types.map((type, at) => {
    if (!Object.hasOwn(WRITERS, type)) {
      throw new Error(`The column ${columns[at]} is of type ${type}, which is not written as CSV.`);
    }
    return WRITERS[type];
  });
  const lines = [columns.map(quoted).join(',')];
  for (const row of rows) {
    const cells = columns.map((name, at) => (row[name] === null ? '' : writers[at](row[name])));
    lines.push(cells.join(','));
  }
  return `${lines.join('\n')}\n`;
}
