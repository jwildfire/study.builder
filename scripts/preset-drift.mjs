// How a hosted preset's study differs from the study its settings build today,
// beyond what the metrics added since may add. `npm run test:r` (real-r.mjs)
// asks it of a hosted preset; the unit tests ask it of studies made up for them.
//
// Temporary: this allowance is for the hosted presets kept from before gsm's
// country, participant, risk score and study-level metrics were added. Once
// `npm run presets` keeps them again, the rebuilt key is the hosted key and
// nothing here is looked at.

import { firstRows } from '../src/shared/csv.js';

/** The columns a metric added since may bring to Metrics, after the old ones. */
export const METRICS_COLUMNS_ADDED = Object.freeze([
  'ScoreCol',
  'WindowDays',
  'Priority',
  'nPropRate',
  'nNumDeviations'
]);

// Each metric added since leaves its summary (its id) and its input (`_input`),
// but the site risk score, which leaves its summary alone. gsm.mapping's
// EXCLUSION workflow, run for those metrics, maps eligibility and deviations.
const metricsAdded = [
  ...['0013', '0014', '0015'].map((n) => `kri${n}`),
  ...Array.from({ length: 15 }, (_, at) => `cou${String(at + 1).padStart(4, '0')}`),
  'pat0015',
  'qtl0001',
  'qtl0002'
];

/** The tables, as `layer/id`, a study built today may have that a hosted one lacks. */
export const TABLES_ADDED = Object.freeze([
  'raw.rbqm/EXCLUSION',
  ...metricsAdded.flatMap((id) => [`analysis/${id}`, `analysis/${id}_input`]),
  'analysis/srs0001'
]);

const tablesOf = (study) =>
  new Map(
    study.layers.flatMap((layer) => layer.tables.map((table) => [`${layer.id}/${table.id}`, table]))
  );

/** Why Metrics now is not Metrics then with rows and columns added, or '' when it is. */
export function metricsDrift(then, now) {
  const was = firstRows(then, Infinity);
  const is = firstRows(now, Infinity);
  const lost = was.header.filter((name) => !is.header.includes(name));
  if (lost.length) return `lost the column${lost.length === 1 ? '' : 's'} ${lost.join(', ')}`;
  // The old columns stay in their order; a new one may stand anywhere among them
  // (gsm.reporting's MakeMetric adds MetricID last, after every column a metric brings).
  const kept = is.header.filter((name) => was.header.includes(name));
  if (kept.join() !== was.header.join()) return `has its columns in another order: ${kept.join()}`;
  const added = is.header.filter(
    (name) => !was.header.includes(name) && !METRICS_COLUMNS_ADDED.includes(name)
  );
  if (added.length)
    return `has the unexpected column${added.length === 1 ? '' : 's'} ${added.join(', ')}`;
  if (is.rows.length < was.rows.length)
    return `has ${is.rows.length} rows, not ${was.rows.length} or more`;
  const at = was.header.map((name) => is.header.indexOf(name));
  for (const [index, row] of was.rows.entries()) {
    const differs = was.header.filter((name, column) => is.rows[index][at[column]] !== row[column]);
    if (differs.length) return `row ${index + 1} differs in ${differs.join(', ')}`;
  }
  return '';
}

/**
 * The ways a study built today differs from a hosted one beyond the metrics added since.
 * @param {Object} kept The hosted study, opened.
 * @param {Object} rebuilt The study its settings build today.
 * @param {string} hostedKey The key the preset list gives it.
 * @returns {string[]} One line each, naming the snapshot and the table; none when the keys agree.
 */
export function presetDrift(kept, rebuilt, hostedKey) {
  if (rebuilt.manifest.key === hostedKey) return [];
  if (kept.history.length !== rebuilt.history.length) {
    return [`${kept.history.length} snapshots hosted, ${rebuilt.history.length} built`];
  }
  const problems = [];
  kept.history.forEach((entry, index) => {
    const where = `snapshot ${index + 1} (${entry.date})`;
    const other = rebuilt.history[index];
    if (other.date !== entry.date) {
      problems.push(`${where}: built for ${other.date}`);
      return;
    }
    const then = entry.study();
    const now = other.study();
    if (!then || !now) {
      if (then || now) problems.push(`${where}: ${then ? 'not built' : 'not hosted'}`);
      return;
    }
    const was = tablesOf(then);
    const is = tablesOf(now);
    for (const [name, table] of was) {
      const found = is.get(name);
      if (!found) {
        problems.push(`${where}, ${name}: not built`);
        continue;
      }
      const text = String(found.text ?? '');
      if (table.table === 'Reporting_Metrics') {
        const why = metricsDrift(table.text, text);
        if (why) problems.push(`${where}, ${name}: ${why}`);
      } else if (['Reporting_Results', 'Reporting_Bounds'].includes(table.table)) {
        if (!text.startsWith(table.text)) {
          problems.push(`${where}, ${name}: its old rows are not first and as they were`);
        }
      } else if (text !== table.text) {
        problems.push(`${where}, ${name}: differs`);
      }
    }
    for (const name of is.keys()) {
      if (!was.has(name) && !TABLES_ADDED.includes(name)) {
        problems.push(`${where}, ${name}: not hosted, and not a table a metric added since makes`);
      }
    }
  });
  return problems;
}
