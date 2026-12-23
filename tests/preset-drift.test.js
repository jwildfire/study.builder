// The check `npm run test:r` makes of a hosted preset kept from before the
// metrics added since (scripts/preset-drift.mjs), tried here with no R: on the
// hosted study itself, against copies of it changed as a rebuild changes it.

import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  METRICS_COLUMNS_ADDED,
  TABLES_ADDED,
  metricsDrift,
  presetDrift
} from '../scripts/preset-drift.mjs';

const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const hosted = JSON.parse(readFileSync(path.join(here, 'presets/index.json'), 'utf8')).presets.find(
  (preset) => preset.study
);
const source = () =>
  JSON.parse(gunzipSync(readFileSync(path.join(here, 'presets', hosted.study))).toString('utf8'))
    .study;

/** A study as presetDrift reads one: its key and its snapshots, oldest first, each with its layers. */
const studyOf = (value, key) => ({
  manifest: { key },
  history: [
    ...value.history.map((entry) => ({ date: entry.snapshot_date, study: () => entry })),
    { date: value.snapshot_date, study: () => value }
  ]
});
const snapshotsOf = (value) => [...value.history, value];
const tableOf = (snapshot, layer, id) =>
  snapshot.layers.find((entry) => entry.id === layer).tables.find((table) => table.id === id);

/** The hosted study as a rebuild makes it: new tables, rows after the old ones, two columns in Metrics. */
const rebuiltOf = (value) => {
  for (const snapshot of snapshotsOf(value)) {
    const analysis = snapshot.layers.find((layer) => layer.id === 'analysis');
    analysis.tables.push(
      { id: 'cou0001', table: 'Analysis_cou0001_Summary', text: '"GroupID"\n"US"\n' },
      { id: 'cou0001_input', table: 'Analysis_cou0001_Input', text: '"SubjectID"\n"S1"\n' },
      { id: 'qtl0002', table: 'Analysis_qtl0002_Summary', text: '"GroupID"\n"S"\n' },
      { id: 'srs0001', table: 'Analysis_srs0001_Summary', text: '"GroupID"\n"SITE1"\n' }
    );
    const results = tableOf(snapshot, 'reporting', 'Results');
    results.text += '"US","Country",1,2,0.5,0.1,0,"Analysis_cou0001",2012-06-30,"READY-P1"\n';
    const bounds = tableOf(snapshot, 'reporting', 'Bounds');
    bounds.text += '-2,1,0,0,0,"Analysis_cou0001","READY-P1",2012-06-30\n';
    const metrics = tableOf(snapshot, 'reporting', 'Metrics');
    const [header, ...lines] = metrics.text.replace(/\n$/, '').split('\n');
    metrics.text =
      [
        header.replace(/,"MetricID"$/, ',"nPropRate","nNumDeviations","MetricID"'),
        ...lines.map((line) => line.replace(/,("Analysis_[^"]*")$/, ',,,$1')),
        '"TRUE","Analysis","qtl0002","Study",,,,,,,,,,,,,TRUE,0,0.07,3,"Analysis_qtl0002"'
      ].join('\n') + '\n';
  }
  return value;
};

describe('a hosted preset against the study its settings build today', () => {
  it('passes outright when the keys agree, whatever the tables', () => {
    const changed = source();
    tableOf(changed, 'raw', 'AE').text = 'changed';
    expect(presetDrift(studyOf(source(), 'k'), studyOf(changed, 'k'), 'k')).toEqual([]);
  });

  it('passes when every old table and row is kept and only the metrics added since add to them', () => {
    expect(presetDrift(studyOf(source(), 'k'), studyOf(rebuiltOf(source()), 'other'), 'k')).toEqual(
      []
    );
  });

  it('fails when an old value in Metrics changed, naming the snapshot and the table', () => {
    const rebuilt = rebuiltOf(source());
    const metrics = tableOf(rebuilt, 'reporting', 'Metrics');
    metrics.text = metrics.text.replace('"32,16,0,1,2"', '"32,16,0,1,3"');
    const drift = presetDrift(studyOf(source(), 'k'), studyOf(rebuilt, 'other'), 'k');
    expect(drift).toHaveLength(1);
    expect(drift[0]).toMatch(
      /^snapshot 6 \(2012-06-30\), reporting\/Metrics: row 1 differs in RiskScoreWeight$/
    );
  });

  it('fails on a column in Metrics no metric added since brings', () => {
    const rebuilt = rebuiltOf(source());
    const metrics = tableOf(rebuilt, 'reporting', 'Metrics');
    metrics.text = metrics.text.replace('"nPropRate"', '"Other"');
    const drift = presetDrift(studyOf(source(), 'k'), studyOf(rebuilt, 'other'), 'k');
    expect(drift.length).toBeGreaterThan(0);
    expect(
      drift.every((line) => /reporting\/Metrics: has the unexpected column Other$/.test(line))
    ).toBe(true);
  });

  it('fails on a table no metric added since makes, and on a hosted table not built', () => {
    const rebuilt = rebuiltOf(source());
    const last = snapshotsOf(rebuilt).at(-1);
    const analysis = last.layers.find((layer) => layer.id === 'analysis');
    analysis.tables.push({ id: 'kri0008', table: 'Analysis_kri0008_Summary', text: '' });
    analysis.tables = analysis.tables.filter((table) => table.id !== 'AESummary');
    const drift = presetDrift(studyOf(source(), 'k'), studyOf(rebuilt, 'other'), 'k');
    expect(drift).toEqual([
      'snapshot 6 (2012-06-30), analysis/AESummary: not built',
      'snapshot 6 (2012-06-30), analysis/kri0008: not hosted, and not a table a metric added since makes'
    ]);
  });

  it('fails when an earlier snapshot differs, though the last is as it was', () => {
    const rebuilt = rebuiltOf(source());
    const first = rebuilt.history[0];
    tableOf(first, 'raw', 'AE').text += 'one more row\n';
    const results = tableOf(rebuilt.history[1], 'reporting', 'Results');
    results.text = results.text.replace('"Site"', '"Country"');
    expect(presetDrift(studyOf(source(), 'k'), studyOf(rebuilt, 'other'), 'k')).toEqual([
      'snapshot 1 (2012-01-31), raw/AE: differs',
      `snapshot 2 (${rebuilt.history[1].snapshot_date}), reporting/Results: its old rows are not first and as they were`
    ]);
  });

  it('fails when the snapshots are not the same ones', () => {
    const rebuilt = rebuiltOf(source());
    rebuilt.history.shift();
    expect(presetDrift(studyOf(source(), 'k'), studyOf(rebuilt, 'other'), 'k')).toEqual([
      '6 snapshots hosted, 5 built'
    ]);
  });
});

describe('Metrics with rows and columns added', () => {
  const then = '"ID","Flag","MetricID"\n"kri0001","-2,-1,0",TRUE\n';
  it('keeps the old columns in their order, with new ones among them', () => {
    expect(
      metricsDrift(
        then,
        '"ID","Flag","ScoreCol","MetricID"\n"kri0001","-2,-1,0",,TRUE\n"x",,1,FALSE\n'
      )
    ).toBe('');
    expect(metricsDrift(then, '"Flag","ID","MetricID"\n"-2,-1,0","kri0001",TRUE\n')).toMatch(
      /another order/
    );
    expect(metricsDrift(then, '"ID","MetricID"\n"kri0001",TRUE\n')).toBe('lost the column Flag');
  });
  it('keeps the old rows first', () => {
    expect(
      metricsDrift(then, '"ID","Flag","MetricID"\n"x",,TRUE\n"kri0001","-2,-1,0",TRUE\n')
    ).toBe('row 1 differs in ID, Flag');
    expect(metricsDrift(then, '"ID","Flag","MetricID"\n')).toMatch(/has 0 rows/);
  });
});

describe('what the metrics added since may add', () => {
  it('names five columns', () => {
    expect(METRICS_COLUMNS_ADDED).toEqual([
      'ScoreCol',
      'WindowDays',
      'Priority',
      'nPropRate',
      'nNumDeviations'
    ]);
  });
  it('names only tables of a metric workflow copied here, and the mapping they need', () => {
    for (const name of TABLES_ADDED) {
      const [layer, id] = name.split('/');
      if (layer === 'raw.rbqm') {
        expect(id).toBe('EXCLUSION');
        continue;
      }
      expect(layer).toBe('analysis');
      const metric = id.replace(/_input$/, '');
      const folder = /^qtl/.test(metric) ? 'gsm.qtl' : 'gsm.kri';
      expect(
        existsSync(path.join(here, 'vendor', folder, 'workflow/2_metrics', `${metric}.yaml`))
      ).toBe(true);
      expect(/^kri00(0\d|1[0-2])$/.test(metric)).toBe(false);
    }
    expect(TABLES_ADDED).toHaveLength(44);
  });
});
