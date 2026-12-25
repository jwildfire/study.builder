// Copies sim.data's engine into vendor/sim.data, and the DuckDB it runs on into
// vendor/duckdb-wasm, out of a checkout of sim.data, each file exactly as it is
// at one commit or tag. It reads the checkout with git and uses no network.
//
//   npm run simdata -- <a checkout of sim.data> <commit or tag>
//
// The bundle needs only a part of engine.json; `engineCut` takes it from the
// exact copy when scripts/build.mjs bundles.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ENGINE_SHA256, WORKER_SHA256 } from '../src/engine/duckdb.js';

const COPIES = {
  'sim.data': {
    source: 'sim.data’s engine, with its reader of a study.yaml and its list of settings',
    license: 'Apache-2.0',
    files: {
      'config.mjs': 'site/engine/config.mjs',
      'protocol.mjs': 'site/engine/protocol.mjs',
      'sim.data-engine.mjs': 'site/engine/sim.data-engine.mjs',
      'engine.json': 'site/data/engine.json',
      'LICENSE.md': 'LICENSE.md',
      NOTICE: 'NOTICE'
    }
  },
  'duckdb-wasm': {
    source: 'DuckDB-Wasm 1.32.0 (DuckDB 1.4.3), as sim.data keeps it',
    origin: 'npm @duckdb/duckdb-wasm 1.32.0',
    note: 'duckdb-browser.bundle.mjs is built by sim.data (tools/bundle-duckdb-wasm.sh), not copied from npm: the package’s duckdb-browser.mjs with apache-arrow 17.0.0, flatbuffers 24.12.23 and tslib 2.9.1 inside. The other code is npm’s own, unchanged.',
    license: 'MIT; inside the bundle apache-arrow and flatbuffers Apache-2.0, tslib 0BSD',
    files: Object.fromEntries(
      [
        'duckdb-browser.bundle.mjs',
        'duckdb-browser-eh.worker.js',
        'duckdb-eh.wasm',
        'LICENSE',
        'LICENSE-apache-arrow.txt',
        'LICENSE-flatbuffers.txt',
        'LICENSE-tslib.txt',
        'NOTICE-apache-arrow.txt'
      ].map((file) => [file, `site/vendor/duckdb-wasm/${file}`])
    )
  }
};

/** The DuckDB that has been reviewed. Another one is reviewed before these change. */
export const REVIEWED = {
  'duckdb-eh.wasm': ENGINE_SHA256,
  'duckdb-browser-eh.worker.js': WORKER_SHA256,
  'duckdb-browser.bundle.mjs': '69c7e67b41c57e9092ccf9eb609d94c12f917a41949863a56edeaabfeb4b6c62'
};

/** The macros that the checks of a study's tables call. */
const CALLED = ['plan_offset'];

/** Tables no study may replace that reading or changing a study file looks into. */
const LOOKED_INTO = ['lab_catalog', 'ae_terms', 'ecg_measures'];

/**
 * The part of an engine.json that reading and changing a study file needs:
 * every setting, the tables a study may replace with their rows and checks, the
 * macros these call, the lab catalog a protocol's tests are looked up in, and
 * what an arm's effect may be on. Of the other tables only the names stay,
 * since a study file that gives one is refused by name. The rest is the simulation itself: its workflows and
 * their SQL.
 * @param {Object} engine sim.data's engine.json, parsed.
 * @returns {Object} The part.
 */
export function engineCut(engine) {
  const { format, version, params, param_sums } = engine;
  const reference = engine.reference.map((table) =>
    table.replace || LOOKED_INTO.includes(table.id)
      ? table
      : { id: table.id, replace: false, group: null, columns: [], rows: [] }
  );
  const macro_statements = engine.macro_statements.filter((statement) =>
    CALLED.some((name) => statement.includes(`MACRO ${name}(`))
  );
  return { format, version, params, param_sums, macro_statements, reference };
}

function copy(checkout, asked) {
  const git = (...args) =>
    execFileSync('git', ['-C', checkout, ...args], { maxBuffer: 64 * 1024 * 1024 });
  const said = (...args) =>
    git(...args)
      .toString()
      .trim();
  const commit = said('rev-parse', '--verify', `${asked}^{commit}`);
  const tag = said('tag', '--points-at', commit).split('\n')[0];
  const tree = said('rev-parse', `${commit}^{tree}`);
  const listed = said('show', `${commit}:site/vendor/README.md`);
  const vendor = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../vendor');
  const copies = Object.entries(COPIES).map(([folder, { files, ...about }]) => {
    const contents = Object.entries(files).map(([file, source]) => {
      const bytes = git('show', `${commit}:${source}`);
      const sha256 = createHash('sha256').update(bytes).digest('hex');
      return { file, source, sha256, bytes };
    });
    if (folder === 'duckdb-wasm') {
      for (const { file, sha256, bytes } of contents) {
        const known = listed.includes(`| duckdb-wasm/${file} | ${bytes.length} | ${sha256} |`);
        if (!known || (REVIEWED[file] ?? sha256) !== sha256) {
          throw new Error(`${file} is not the reviewed file, so nothing was copied: ${sha256}`);
        }
      }
    }
    return { folder: path.join(vendor, folder), about, contents };
  });
  // Every file is checked before the first is written.
  for (const { folder, about, contents } of copies) {
    mkdirSync(folder, { recursive: true });
    for (const { file, bytes } of contents) writeFileSync(path.join(folder, file), bytes);
    const { license, ...rest } = about;
    const record = {
      ...rest,
      repository: 'https://github.com/jwildfire/sim.data',
      ref: tag || commit,
      commit,
      tree,
      license,
      tag,
      files: contents.map((one) => ({ ...one, bytes: one.bytes.length }))
    };
    writeFileSync(path.join(folder, 'SOURCE.json'), `${JSON.stringify(record, null, 2)}\n`);
  }
  return commit;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [checkout, asked] = process.argv.slice(2);
  if (!checkout || !asked) {
    console.error('✗ Say where: npm run simdata -- <a checkout of sim.data> <commit or tag>');
    process.exit(1);
  }
  console.log(`✓ Copied sim.data at ${copy(checkout, asked)} into vendor/`);
}
