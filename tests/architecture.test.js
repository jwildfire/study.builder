import { describe, it, expect } from 'vitest';
import { build } from 'esbuild';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The source folders and what each may read (ARCHITECTURE.md). A folder that
// reaches into another it may not is caught here, before it becomes a habit.
// The three modules a reader uses are portfolio, study and builder; app is
// the page that moves between them.

const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src');
const MAY_READ = {
  shared: [],
  engine: ['shared'],
  viewer: ['shared'],
  study: ['shared', 'engine', 'viewer'],
  portfolio: ['shared', 'engine'],
  builder: ['shared', 'engine', 'study'],
  // The tables that Simulate makes are looked through in the viewer.
  settings: ['shared', 'engine', 'study', 'viewer'],
  app: ['shared', 'engine', 'portfolio', 'study', 'builder']
};

/** All that is bundled from outside src, each folder with the one file that reads it. */
const FROM_OUTSIDE = { 'settings/simdata.js': 'vendor/sim.data' };

/** The file each bundle is built from, with the folder outside src that it takes files from. */
const BUNDLES = {
  'index.js': null,
  'viewer/index.js': null,
  'settings/index.js': 'vendor/sim.data'
};

/** The copies in vendor/ that a file names: to import from, as above, or to have fetched when a page needs them. */
const NAMES_COPIES = {
  'engine/build.js': ['gsm.datasim', 'gsm.kri', 'gsm.qtl', 'gsm.reporting', 'r-wasm'],
  // The list that scripts/files.mjs writes of what R is given.
  'engine/files.js': ['gsm.datasim', 'gsm.kri', 'gsm.mapping-vitals', 'gsm.qtl', 'gsm.reporting'],
  'engine/duckdb.js': ['duckdb-wasm'],
  'engine/simdata.js': ['sim.data'],
  'settings/simdata.js': ['sim.data']
};

const codeOf = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
/** What a text imports, however it is written: `from '…'`, `import '…'` and `import('…')`. */
const importsIn = (text) =>
  [...codeOf(text).matchAll(/\b(?:from|import)\s*\(?\s*(['"`])([^\s'"`]+)\1/g)].map(
    (match) => match[2]
  );
const importsOf = (file) => importsIn(readFileSync(file, 'utf8'));

/** Every file under src, whatever it is named, as `[its path under src, its text]`. */
const sources = readdirSync(src, { recursive: true })
  .filter((name) => statSync(path.join(src, name)).isFile())
  .map((name) => [name.split(path.sep).join('/'), readFileSync(path.join(src, name), 'utf8')]);

/** The imports of these files from outside src that `FROM_OUTSIDE` does not have: packages too. */
const straysFrom = (files) =>
  files.flatMap(([name, text]) =>
    importsIn(text)
      .filter((from) => {
        if (!from.startsWith('.')) return true;
        const target = path.posix.join('src', path.posix.dirname(name), from);
        const allowed = FROM_OUTSIDE[name];
        return !target.startsWith('src/') && !(allowed && target.startsWith(`${allowed}/`));
      })
      .map((from) => `${name} → ${from}`)
  );

describe('the modules keep to themselves', () => {
  for (const [module, allowed] of Object.entries(MAY_READ)) {
    it(`${module} reads only ${allowed.length ? `itself, ${allowed.join(' and ')}` : 'itself'}`, () => {
      const folder = path.join(src, module);
      const strays = [];
      for (const name of readdirSync(folder)) {
        for (const from of importsOf(path.join(folder, name))) {
          const target = path.relative(src, path.resolve(folder, from)).split(path.sep)[0];
          // From outside src: held file by file below.
          if (target === '..') continue;
          if (target !== module && !allowed.includes(target)) strays.push(`${name} → ${from}`);
        }
      }
      expect(strays).toEqual([]);
    });
  }

  it('every folder under src is one of them', () => {
    const folders = readdirSync(src, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
    expect(folders.sort()).toEqual(Object.keys(MAY_READ).sort());
  });

  it('only settings/simdata.js reads anything outside src, and only vendor/sim.data', () => {
    expect(straysFrom(sources)).toEqual([]);
    // And it does: the rule is of something.
    for (const [name, folder] of Object.entries(FROM_OUTSIDE)) {
      const [, text] = sources.find(([one]) => one === name);
      expect(importsIn(text).some((from) => from.includes(`${folder}/`))).toBe(true);
    }
  });

  it('that rule finds another file, another folder, a package and every way to import', () => {
    const reader = "import { settingsOf } from '../../vendor/sim.data/sim.data-engine.mjs';";
    expect(straysFrom([['settings/simdata.js', reader]])).toEqual([]);
    for (const [name, text] of [
      ['settings/reading.js', reader],
      ['engine/simdata.js', reader],
      ['settings/simdata.mjs', reader],
      ['settings/more.mjs', "export { default as x } from '../../vendor/sim.data/SOURCE.json';"],
      ['settings/deeper/simdata.js', "import engine from '../../../vendor/sim.data/engine.json';"],
      ['index.js', "export * from '../vendor/sim.data/config.mjs';"],
      ['settings/simdata.js', "import '../../vendor/duckdb-wasm/duckdb-browser.bundle.mjs';"],
      ['settings/simdata.js', "import x from '../../vendor/sim.data-2/engine.json';"],
      ['settings/simdata.js', "import x from '../../vendor/sim.data/../duckdb-wasm/x.mjs';"],
      ['settings/simdata.js', "import { copyProblems } from '../../scripts/files.mjs';"],
      ['settings/sql.js', "import { readFileSync } from 'node:fs';"],
      ['engine/duckdb.js', 'const { parse } = await import("yaml");'],
      ['engine/duckdb.js', 'await import(/* a copy */ `../../vendor/duckdb-wasm/x.mjs`);']
    ]) {
      expect(straysFrom([[name, text]]), `${name}: ${text}`).toHaveLength(1);
    }
  });

  for (const [entry, folder] of Object.entries(BUNDLES)) {
    it(`the bundle of src/${entry} holds ${folder ? `${folder} and nothing else` : 'nothing'} from outside src`, async () => {
      // What esbuild takes in, however it is asked for: `require` and packages too.
      const { metafile } = await build({
        entryPoints: [path.join(src, entry)],
        absWorkingDir: path.dirname(src),
        bundle: true,
        format: 'esm',
        metafile: true,
        write: false
      });
      const taken = Object.keys(metafile.inputs);
      expect(taken).toContain(`src/${entry}`);
      const outside = taken.filter((name) => !name.startsWith('src/'));
      expect(outside.filter((name) => !(folder && name.startsWith(`${folder}/`)))).toEqual([]);
      expect(outside.length > 0).toBe(Boolean(folder));
    });
  }

  it('each copy in vendor/ is named by the files that need it, and by no other', () => {
    const named = Object.fromEntries(
      sources
        .map(([name, text]) => [
          name,
          [...new Set([...codeOf(text).matchAll(/vendor\/([\w.-]+)/g)].map((one) => one[1]))].sort()
        ])
        .filter(([, folders]) => folders.length)
    );
    expect(named).toEqual(NAMES_COPIES);
  });

  it('the study view starts no R: it never reads the engine’s build', () => {
    for (const name of readdirSync(path.join(src, 'study'))) {
      const reads = importsOf(path.join(src, 'study', name));
      expect(reads.filter((from) => /engine\/(build|r)\.js$/.test(from))).toEqual([]);
    }
  });

  it('the viewer’s bundle is built from the viewer alone, and the panel’s from the panel', () => {
    const build = readFileSync(path.resolve(src, '../scripts/build.mjs'), 'utf8');
    expect(build).toContain('src/viewer/index.js');
    expect(build).toContain('src/settings/index.js');
  });
});

describe('the builder makes no data', () => {
  // Every row is gsm.datasim's. What study.builder's R still makes or changes
  // is fenced, to be moved; outside the fence it only asks, runs workflows and
  // writes tables out as text.
  const r = readFileSync(path.resolve(src, '../r/builder.R'), 'utf8');
  const begin = '# ==== TO MOVE TO gsm.datasim: begin ====';
  const end = '# ==== TO MOVE TO gsm.datasim: end ====';

  it('what makes or changes a table is inside the fence, and nowhere else', () => {
    expect(r.split(begin)).toHaveLength(2);
    expect(r.split(end)).toHaveLength(2);
    const outside = r.slice(0, r.indexOf(begin)) + r.slice(r.indexOf(end));
    const code = outside
      .split('\n')
      .filter((line) => !line.trim().startsWith('#'))
      .join('\n');
    for (const making of [
      'data.frame(',
      'sample(',
      'sample.int(',
      'rbind(',
      'rnorm(',
      'runif(',
      '$phase <-'
    ]) {
      expect(
        code.replaceAll('is.data.frame(', '').replaceAll('as.data.frame(', ''),
        making
      ).not.toContain(making);
    }
  });

  it('the fence is empty: every piece it held is gsm.datasim’s own now', () => {
    const inside = r.slice(r.indexOf(begin), r.indexOf(end));
    const defined = [...inside.matchAll(/^(\.builder_[a-z_]+) <- function/gm)].map((m) => m[1]);
    expect(defined).toEqual([]);
    // Nothing but comments is between the two lines.
    const code = inside
      .split('\n')
      .slice(1)
      .filter((line) => line.trim() && !line.trim().startsWith('#'));
    expect(code).toEqual([]);
  });
});
