// sim.data's own checks of a study's tables, run without a database.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checked, settingsIn } from '../src/settings/simdata.js';
import { dayOf, macrosOf, queryOf } from '../src/settings/sql.js';
import { engineCut } from '../scripts/simdata.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const json = (file) => JSON.parse(readFileSync(path.join(root, file), 'utf8'));
const engine = json('vendor/sim.data/engine.json');
const duckdb = json('tests/fixtures/sim-data-checks.json');
const file = (parts) => ({
  format: 'study.portfolio/study/1',
  id: 'made-up',
  origin: 'simulated',
  seed: 1,
  ...parts
});

describe('sim.data’s checks', () => {
  it('say what DuckDB says, each of them, on the same tables', () => {
    const heard = new Set();
    for (const { params, tables, said } of duckdb.cases) {
      const columns = Object.fromEntries(engine.reference.map((table) => [table.id, table]));
      const settings = [
        ...Object.entries(params).map(([name, value]) => {
          return { kind: 'setting', name, value, type: engine.params[name].type };
        }),
        ...Object.entries(tables).map(([name, rows]) => ({
          kind: 'table',
          name,
          rows: rows.map((row) =>
            Object.fromEntries(
              columns[name].columns.map((one) => [one.name, row[one.name] ?? null])
            )
          )
        }))
      ];
      const found = checked(settings);
      expect(found).toHaveLength(duckdb.checks);
      found.forEach((check, at) => {
        expect([...check.said].sort(), `${check.table}, check ${at}`).toEqual(
          [...(said[at] ?? [])].sort()
        );
        if (check.said.length) heard.add(at);
      });
    }
    expect(heard.size).toBe(duckdb.checks);
  });

  it('can be run by the part of the engine that is in the bundle', () => {
    const cut = engineCut(engine);
    const macros = macrosOf(cut.macro_statements);
    for (const { checks = [] } of cut.reference) for (const sql of checks) queryOf(sql, macros);
    // A word it does not know is no silence.
    expect(() => queryOf('SELECT median(a.x) AS problem FROM arms a', macros)).toThrow(/median/);
    expect(() => queryOf('SELECT a.x AS problem FROM arms a QUALIFY 1', macros)).toThrow(/read/);
  });

  it('find nothing wrong in a study with nothing set', () => {
    expect(checked(settingsIn(file())).flatMap(({ said }) => said)).toEqual([]);
    expect(dayOf('1970-01-02')).toBe(1);
  });

  it('tell a number that is never right from one that is wrong beside another', () => {
    const { settings, limits } = (() => {
      const read = settingsIn(
        file({
          protocol: {
            arms: [{ arm_name: 'A', arm_weight: 0 }],
            visit_plan: [
              { visit_name: 'One', visit_day: 1, visit_after: -1 },
              { visit_name: 'Two', visit_day: 0 }
            ]
          }
        })
      );
      const found = checked(read);
      return {
        settings: Object.fromEntries(read.map((row) => [row.name, row])),
        limits: (table, row, name) =>
          found.some((check) => check.table === table && check.limits(row, name))
      };
    })();
    const [arm] = settings.arms.rows;
    const [one, two] = settings.visit_plan.rows;
    expect(limits('arms', arm, 'arm_weight')).toBe(true);
    expect(limits('visit_plan', one, 'visit_after')).toBe(true);
    expect(limits('visit_plan', two, 'visit_day')).toBe(true);
    // Before the day of the visit above it, but a day like any other.
    expect(limits('visit_plan', { ...two, visit_day: 1 }, 'visit_day')).toBe(false);
  });
});
