// The gsm manifest (vendor/gsm), held together with no network: the folder
// workr cut against its index, the packages built for browser R against the
// manifest's versions, and every copy of a gsm workflow elsewhere under
// vendor/ against the manifest's file of the same name. A copy that drifts
// fails here. scripts/gsm-manifest.R writes the folder and the index.

import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const at = (...parts) => path.join(here, ...parts);
const json = (...parts) => JSON.parse(readFileSync(at(...parts), 'utf8'));
const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');

/** Every file under a folder, as paths from it with forward slashes. */
const filesUnder = (folder, inner = '') =>
  !existsSync(path.join(folder, inner))
    ? []
    : readdirSync(path.join(folder, inner), { withFileTypes: true }).flatMap((entry) =>
        entry.isDirectory()
          ? filesUnder(folder, `${inner}${entry.name}/`)
          : [`${inner}${entry.name}`]
      );

const INDEX = json('vendor/gsm/index.json');
const ROWS = new Map(INDEX.workflows.map((row) => [row.file, row]));
const BUILT = json('vendor/r-wasm/SOURCE.json').built;

// workr's manifest.csv: a header and a line per package, every value quoted.
const MANIFEST = (() => {
  const [head, ...lines] = readFileSync(at('vendor/gsm/manifest.csv'), 'utf8').trim().split('\n');
  const cells = (line) => [...line.matchAll(/"([^"]*)"/g)].map((match) => match[1]);
  const names = cells(head);
  return lines.map((line) => Object.fromEntries(cells(line).map((cell, i) => [names[i], cell])));
})();
const pinned = (name) => MANIFEST.find((line) => line.package === name);

// The folders that hold copies of the manifest's own versions: each has a
// record (SOURCE.json) naming the commit it was copied from.
const COPIES = ['gsm.kri', 'gsm.reporting', 'gsm.qtl'];
const isWorkflow = (file) => /^workflow\/.+\.ya?ml$/.test(file);

describe('the gsm manifest', () => {
  it('has an index row for every workflow file, with its checksum, and no other row', () => {
    const onDisk = filesUnder(at('vendor/gsm/workflows')).sort();
    expect(onDisk.length).toBeGreaterThan(0);
    expect([...ROWS.keys()].sort()).toEqual(onDisk);
    for (const file of onDisk) {
      const row = ROWS.get(file);
      const bytes = readFileSync(at('vendor/gsm/workflows', file));
      expect([file, row.sha256, row.bytes]).toEqual([
        file,
        sha256(at('vendor/gsm/workflows', file)),
        bytes.length
      ]);
      // workr ends each file with one more line end than its source has.
      const source = bytes.at(-1) === 10 ? bytes.subarray(0, -1) : bytes;
      expect([file, row.source_sha256]).toEqual([
        file,
        createHash('sha256').update(source).digest('hex')
      ]);
    }
  });

  it('names every package in manifest.csv, and gives each row its package’s version', () => {
    expect(INDEX.packages).toEqual(MANIFEST);
    for (const row of INDEX.workflows) {
      expect([row.file, row.version]).toEqual([row.file, pinned(row.package)?.version]);
    }
  });

  it('says of every workflow whether browser R can run it, and why when it cannot', () => {
    for (const row of INDEX.workflows) {
      expect(['yes', 'with a copied file', 'no'], row.file).toContain(row.browser_r.runs);
      if (row.browser_r.runs !== 'yes') expect(row.browser_r.why, row.file).toMatch(/\S/);
      expect(row.writes, row.file).toMatch(/\S_\S/);
      expect(Array.isArray(row.reads) && Array.isArray(row.raw), row.file).toBe(true);
    }
  });

  it('is at the commits of the gsm packages built for browser R', () => {
    for (const built of BUILT.filter((one) => one.package.startsWith('gsm.'))) {
      expect([built.package, pinned(built.package)?.version, pinned(built.package)?.sha]).toEqual([
        built.package,
        built.version,
        built.commit
      ]);
    }
  });

  it('was indexed against the browser packages and copied R files that are here now', () => {
    // If this fails, run: Rscript scripts/gsm-manifest.R --index
    const read = INDEX.read_for_browser_r;
    expect(read.built).toEqual(
      BUILT.map((one) => ({ package: one.package, version: one.version }))
    );
    const notBuilt = new Set(
      INDEX.workflows
        .flatMap((row) => row.calls.map((call) => call.package))
        .filter((name) => name && !BUILT.some((one) => one.package === name))
    );
    const here_now = [...notBuilt].sort().flatMap((name) =>
      filesUnder(at('vendor', name, 'R'))
        .filter((file) => file.endsWith('.R'))
        .sort()
        .map((file) => ({
          file: `vendor/${name}/R/${file}`,
          sha256: sha256(at('vendor', name, 'R', file))
        }))
    );
    expect(read.copied_r).toEqual(here_now);
  });
});

describe('copies of gsm workflows elsewhere under vendor/', () => {
  it.each(COPIES)('%s: every copied workflow is the manifest’s file of that name', (name) => {
    const record = json('vendor', name, 'SOURCE.json');
    expect([name, record.commit]).toEqual([name, pinned(name).sha]);

    const recorded = record.files.filter((entry) => isWorkflow(entry.file));
    expect(recorded.length).toBeGreaterThan(0);
    for (const entry of recorded) {
      const row = ROWS.get(entry.file.replace(/^workflow\//, ''));
      expect(row, `${name}/${entry.file} is not in the manifest`).toBeTruthy();
      expect(row.package).toBe(name);
      // A copy with a recorded change keeps its source's checksum beside its own.
      expect([entry.file, entry.source_sha256 ?? entry.sha256]).toEqual([
        entry.file,
        row.source_sha256
      ]);
      // And the file here is the one the record describes.
      expect([entry.file, sha256(at('vendor', name, entry.file))]).toEqual([
        entry.file,
        entry.sha256
      ]);
    }

    // No workflow file sits in the folder without a line in its record.
    expect(filesUnder(at('vendor', name)).filter(isWorkflow).sort()).toEqual(
      recorded.map((entry) => entry.file).sort()
    );
  });

  it.each(COPIES)('%s: a changed workflow is its source but for the changes recorded', (name) => {
    const R = filesUnder(at('vendor', name, 'R')).map((file) =>
      readFileSync(at('vendor', name, 'R', file), 'utf8')
    );
    for (const entry of json('vendor', name, 'SOURCE.json').files.filter((one) => one.patches)) {
      // The notice is the five lines at the top; each other change is one line.
      const lines = readFileSync(at('vendor', name, entry.file), 'utf8').split('\n');
      expect(lines[0], entry.file).toMatch(/^# NOTICE OF CHANGE\./);
      let text = lines.slice(5).join('\n');
      for (const { original, replacement } of entry.patches.filter((patch) => patch.original)) {
        expect(text.split(`${replacement}\n`), `${entry.file}: ${replacement}`).toHaveLength(2);
        text = text.replace(`${replacement}\n`, `${original}\n`);
        // What it now names bare is defined in a file copied from its package.
        const [, from, called] = original.match(/name: (gsm\.\w+)::(\w+)$/);
        const files =
          from === name
            ? R
            : filesUnder(at('vendor', from, 'R')).map((file) =>
                readFileSync(at('vendor', from, 'R', file), 'utf8')
              );
        expect(
          files.filter((file) => new RegExp(`^${called} <- function`, 'm').test(file)),
          called
        ).toHaveLength(1);
      }
      expect([entry.file, createHash('sha256').update(text).digest('hex')]).toEqual([
        entry.file,
        entry.source_sha256
      ]);
    }
  });

  it('any other copy of a gsm workflow is listed in the index, with its reason', () => {
    const others = readdirSync(at('vendor'), { withFileTypes: true })
      .filter(
        (entry) =>
          entry.isDirectory() && entry.name.startsWith('gsm.') && !COPIES.includes(entry.name)
      )
      .flatMap((entry) =>
        filesUnder(at('vendor', entry.name))
          .filter(isWorkflow)
          .map((file) => `vendor/${entry.name}/${file}`)
      )
      .sort();
    expect(INDEX.outside.map((one) => one.copy).sort()).toEqual(others);
    for (const one of INDEX.outside) expect(one.why, one.copy).toMatch(/\S/);
  });
});
