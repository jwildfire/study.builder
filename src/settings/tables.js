// A run's tables as study.viewer takes them. Each ends in two columns of the
// simulator's own: event_id, which says what made the row, and entered_dt.
// event_id names a planted problem on the rows that come from it, so while the
// problems are covered the tables are shown without it.

const TAG = 'event_id';

/** A row of a CSV text with its line end, whatever is quoted in it. */
const ROW = /[^"\n]*(?:"[^"]*"[^"\n]*)*\n/g;
/** The last two fields of a row. The day has no quotes. */
const TAGGED = /,((?:"[^"]*")+|[^",]*),([^",\n]*)\n$/;

/**
 * A table's CSV text without its event_id. sim.data has the rows in the order
 * of that column: by participant (`study/site:3/participant:277/liver_ae:1`),
 * and then by what made them, where a planted one stands apart. So a
 * participant's rows are put in the order in which they were entered.
 */
function untagged(csv) {
  const [head, ...rows] = csv.match(ROW);
  const parts = [head.replace(`,${TAG},`, ',')];
  let who = null;
  let own = [];
  const rowOf = (dated) => dated.slice(dated.indexOf('\0') + 1);
  const putOwn = () => parts.push(own.sort().map(rowOf).join(''));
  for (const row of rows) {
    const [tagged, id, day] = TAGGED.exec(row);
    const whose = id.replace('"', '').split('/', 3).join('/');
    if (whose !== who) {
      putOwn();
      who = whose;
      own = [];
    }
    own.push(`${day}\0${row.slice(0, -tagged.length)},${day}\n`);
  }
  putOwn();
  return parts.join('');
}

/**
 * A study for study.viewer: the tables of one day.
 * @param {Object} result What `runStudyFile` gave.
 * @param {string} day The day.
 * @param {boolean} shown Whether the planted problems are open. While they are covered the tables have no event_id.
 * @returns {Promise<Object>} The study.
 */
export async function studyOf({ run, tables }, day, shown) {
  const listed = run.tables.filter((table) => table.day === day);
  return {
    name: run.id,
    tables: await Promise.all(
      listed.map(async ({ table: id, rows, columns }) => {
        // A table made another way would be shown with what is to be covered.
        if (columns.at(-2) !== TAG) throw new Error(`${id} has no ${TAG} where it should be.`);
        const { csv } = await tables.read(id, day);
        const table = { id, file: `${id}_${day}.csv`, rows, made: 'by sim.data' };
        if (shown) return { ...table, text: csv, columns };
        return { ...table, text: untagged(csv), columns: columns.filter((name) => name !== TAG) };
      })
    )
  };
}
