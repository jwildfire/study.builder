// Runs a study file in a real browser, on the real DuckDB, and compares every
// raw table with the R package's: `npm run test:duckdb`, by hand. CI does not
// run it.
//
//   PLAYWRIGHT_CORE=<its index.mjs> CHROME=<a browser's program> npm run test:duckdb
//
// It needs an installed playwright-core, as scripts/share-image.mjs does, and
// uses the Chromium that came with it unless CHROME names another. Then it goes
// through the settings page itself, by its buttons. It does all of it twice: on
// a page with an origin, and on one served as a locked frame is, without one.
// The browser is let reach this machine and nothing else.
//
// What runs is the site's own study.settings.js. It gives no page a database,
// and the locks are proved on one, so a second script is built here of the same
// source, with `openDatabase` in it, and served to one page of this server. It
// is held in memory and written nowhere: not to dist/, nor to _site/.
//
// The settings page runs as it is, under the policy in its own head. Only to
// show what is taken from another host without that policy does the server here
// take the tag out, in the copy it sends and in no file.

import * as esbuild from 'esbuild';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { metaOf, policyOf } from './csp.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const site = path.join(root, '_site');
const fixture = (name) => readFileSync(path.join(root, 'tests/fixtures', name), 'utf8');
const study = parse(fixture('simdata-study.yaml'));
const kept = JSON.parse(fixture('simdata-study.sha256.json'));
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.wasm': 'application/wasm'
};
const WAYS = {
  'a page with an origin': {},
  'a page without one, as in a locked frame': {
    'content-security-policy': 'sandbox allow-scripts',
    'access-control-allow-origin': 'null'
  }
};
/** Whether these headers take a page's origin away. */
const isFrame = (headers) => 'content-security-policy' in headers;
const often = (number) => (number === 1 ? 'once' : `${number} times`);

/** The policy that settings.html has, word for word: written out here, not taken from scripts/csp.mjs. */
const POLICY =
  "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; media-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'";
/** The settings page without its policy. Nothing is shown by a page that never had it, so that is an error. */
function withoutPolicy(html) {
  const [before, after, ...more] = html.split(`${metaOf(policyOf('settings.html'))}\n`);
  if (after === undefined || more.length || /Content-Security-Policy/i.test(before + after)) {
    throw new Error('settings.html has not the one policy tag that scripts/csp.mjs writes.');
  }
  return before + after;
}
const ENGINE = '/vendor/duckdb-wasm/duckdb-eh.wasm';
const WORKER = '/vendor/duckdb-wasm/duckdb-browser-eh.worker.js';
const BUNDLE = '/vendor/duckdb-wasm/duckdb-browser.bundle.mjs';

/** A page's own `Proof`: DuckDB with its locks, and a run on it, from src/engine as it is. */
const PROOF = (
  await esbuild.build({
    stdin: {
      contents: `
        import { openDatabase as open } from './src/engine/duckdb.js';
        import { runStudyFile as run } from './src/engine/simdata.js';
        import { withBase } from './src/shared/base.js';
        export const openDatabase = (options) => open(withBase(options));
        export const runStudyFile = (options) => run(withBase(options));`,
      resolveDir: root
    },
    bundle: true,
    minify: true,
    target: 'es2020',
    format: 'iife',
    globalName: 'Proof',
    write: false
  })
).outputFiles[0].text;

let playwright;
try {
  playwright = await import(process.env.PLAYWRIGHT_CORE || 'playwright-core');
} catch {
  console.error('✗ No playwright-core. Set PLAYWRIGHT_CORE to the index.mjs of an installed copy.');
  process.exit(1);
}

let failed = 0;
const check = (good, said) => {
  if (!good) failed += 1;
  console.log(`${good ? '✓' : '✗'} ${said}`);
};

/**
 * Serves the site, its settings page without the policy when `odd.isBare` is
 * set. What is odd about one path, from the `odd.from`th time that one page
 * asks for it: it is sent `to` another server, `isBent` in one byte or as
 * `bend` has it, `isHeld` or `isCut` half way, or served as another `type`.
 * `server.times` has how often each path was asked for.
 */
function serve(headers, odd = {}) {
  const times = new Map();
  const server = http.createServer((request, response) => {
    const asked = decodeURIComponent(new URL(request.url, 'http://x').pathname);
    const file = path.join(site, asked);
    if (asked === '/' || asked.endsWith('.html')) times.clear();
    times.set(asked, (times.get(asked) ?? 0) + 1);
    const isOdd = asked === odd.path && times.get(asked) >= (odd.from ?? 1);
    // Else a browser may take the second time from its cache.
    if (odd.from) response.setHeader('cache-control', 'no-store');
    if (isOdd && odd.to) {
      response.writeHead(302, { ...headers, location: odd.to + asked }).end();
    } else if (isOdd) {
      const bytes = readFileSync(file);
      const half = bytes.length >> 1;
      if (odd.isBent) bytes[half] ^= 1;
      odd.bend?.(bytes);
      const type = odd.type ?? TYPES[path.extname(file)];
      response.writeHead(200, { ...headers, 'content-type': type });
      if (odd.isCut) response.write(bytes.subarray(0, half), () => response.destroy());
      else if (odd.isHeld) response.write(bytes.subarray(0, half));
      else response.end(bytes);
    } else if (asked === '/settings.html' && odd.isBare) {
      response.writeHead(200, { ...headers, 'content-type': 'text/html; charset=utf-8' });
      response.end(withoutPolicy(readFileSync(file, 'utf8')));
    } else if (asked === '/') {
      response.writeHead(200, { ...headers, 'content-type': 'text/html; charset=utf-8' });
      response.end(
        '<!doctype html><title>proof</title><script src="/study.settings.js"></script><script src="/proof.js"></script>'
      );
    } else if (asked === '/proof.js') {
      response.writeHead(200, { ...headers, 'content-type': TYPES['.js'] });
      response.end(PROOF);
    } else if (file.startsWith(site) && existsSync(file) && statSync(file).isFile()) {
      const type = TYPES[path.extname(file)] || 'application/octet-stream';
      response.writeHead(200, { ...headers, 'content-type': type });
      createReadStream(file).pipe(response);
    } else response.writeHead(404, headers).end();
  });
  server.times = times;
  return new Promise((ready) => server.listen(0, '127.0.0.1', () => ready(server)));
}

// Each runs in the page.
const INSTALLED =
  "SELECT extension_name FROM duckdb_extensions() WHERE installed AND install_mode <> 'STATICALLY_LINKED'";
const tryLocks = async ({ statements, INSTALLED }) => {
  window.database ??= await Proof.openDatabase();
  const said = [];
  for (const sql of statements) {
    said.push(
      await window.database.query(sql).then(
        () => [sql, null],
        (error) => [sql, error.message]
      )
    );
  }
  return { said, installed: (await window.database.query(INSTALLED)).rows.length };
};
const runTwice = async (studyFile) => {
  const { database } = window;
  const { run, notes, tables } = await Proof.runStudyFile({ studyFile, database });
  const read = await tables.read('Raw_STUDY');
  const again = await Proof.runStudyFile({ studyFile, database }).catch((error) => error.message);
  const open = (await database.query('SELECT 1 AS one')).rows[0].one === 1;
  database.close();
  const closed = await database.query('SELECT 1').catch((error) => error.message);
  return { run, notes, read, again, open, closed };
};
const runSaid = async (studyFile) =>
  StudySettings.runStudyFile({ studyFile }).then(
    () => 'it ran',
    (error) => error.message
  );
const runAlone = async (studyFile) => (await StudySettings.runStudyFile({ studyFile })).run;
const stopOne = async (studyFile) => {
  const controller = new AbortController();
  let at = 0;
  const onProgress = ({ rows }) => {
    if (rows && !at) {
      at = performance.now();
      controller.abort();
    }
  };
  const { signal } = controller;
  const said = await StudySettings.runStudyFile({ studyFile, onProgress, signal }).catch(
    (error) => `${error.name}: ${error.message}`
  );
  return { said, waited: performance.now() - at };
};

const sums = (tables) =>
  new Map(tables.map(({ day, table, sha256 }) => [`${day} ${table}`, sha256]));
function compare(tables, expected, what) {
  const [ours, theirs] = [sums(tables), sums(expected)];
  const off = [...theirs].filter(([name, sum]) => ours.get(name) !== sum).map(([name]) => name);
  const good = !off.length && ours.size === theirs.size;
  check(good, `${what}: ${theirs.size - off.length} of ${theirs.size} tables have R’s sha256`);
  if (!good) console.log(`  not the same: ${off.join(', ')}`);
}

/** Every file from vendor/, sent to another host one at a time: nothing may follow. */
async function proveNoRedirect(browser, headers, paths) {
  let heard = 0;
  const other = await serve({ 'access-control-allow-origin': '*' });
  other.on('request', () => (heard += 1));
  const away = { to: `http://127.0.0.1:${other.address().port}` };
  const server = await serve(headers, away);
  const page = await browser.newPage();
  const followed = [];
  for (away.path of paths) {
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    const said = await page.evaluate(runSaid, study);
    if (!said.endsWith(`${away.path} did not load.`)) followed.push(`${away.path}: ${said}`);
  }
  check(
    paths.size === 8 && !followed.length && !heard,
    `each of ${paths.size} files redirected to another host: the run is refused, and that host is asked ${heard} times${followed.map((one) => `\n    ${one}`).join('')}`
  );
  await page.close();
  server.close();
  other.close();
}

/**
 * The same files, sent to another host the second time each is asked for: what
 * a page asks for first is answered in place, and what loads after it is not.
 * With the page as it is, under its policy, nothing may follow. With the tag
 * taken out (`isBare`) this prints what does.
 */
async function proveSecondRequest(browser, headers, paths, isBare) {
  const heard = [];
  const other = await serve({ 'access-control-allow-origin': '*' });
  other.on('request', (request) => heard.push(path.basename(request.url)));
  const odd = { to: `http://127.0.0.1:${other.address().port}`, from: 2, isBare };
  const server = await serve(headers, odd);
  const page = await browser.newPage();
  const told = [];
  const isLocked = isFrame(headers);
  for (odd.path of paths) {
    await page.goto(`http://127.0.0.1:${server.address().port}/settings.html`);
    const before = heard.length;
    const said = await page.evaluate(runSaid, study);
    const asked = `asked for ${often(server.times.get(odd.path))}`;
    const there = heard.length - before;
    told.push(
      `${path.basename(odd.path)}: ${asked}, ${there} of them there; ${said.split('\n')[0]}`
    );
    // The page asks for the engine once; a worker in a locked frame does again.
    if (odd.path === ENGINE && !isLocked) {
      check(
        server.times.get(ENGINE) === 1 && !there && said === 'it ran',
        `${isBare ? 'without' : 'with'} the policy DuckDB’s engine is asked for once and by the page, and never at another host`
      );
    }
  }
  console.log(told.map((one) => `    ${one}`).join('\n'));
  if (!isBare) {
    check(
      paths.size === 8 && !heard.length,
      `with the page’s policy, each of ${paths.size} files redirected the second time: the other host is asked for ${heard.length ? heard.join(', ') : 'nothing'}`
    );
  } else {
    console.log(
      `  without the policy, taken from the other host: ${heard.join(', ') || 'nothing'}`
    );
  }
  await page.close();
  server.close();
  other.close();
}

/** An engine that is not the vendored one, in one byte. */
async function proveWrongByte(browser, headers) {
  const server = await serve(headers, { path: ENGINE, isBent: true });
  const page = await browser.newPage();
  let workers = 0;
  page.on('worker', () => (workers += 1));
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  const said = await page.evaluate(runSaid, study);
  check(
    said === 'DuckDB’s engine is not the file it should be, so it was not started.' &&
      !workers &&
      !server.times.has(WORKER),
    `one wrong byte in ${path.basename(ENGINE)}, and ${workers} workers start: ${said}`
  );
  await page.close();
  server.close();
}

/** What the site calls the engine is nothing to a page that hands it over. In a locked frame the worker goes by it. */
async function proveType(browser, headers) {
  const server = await serve(headers, { path: ENGINE, type: 'application/octet-stream' });
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  const said = await page.evaluate(runSaid, study);
  check(
    isFrame(headers) ? said.endsWith('so DuckDB cannot start.') : said === 'it ran',
    `the engine served as application/octet-stream: ${said}`
  );
  await page.close();
  server.close();
}

/** What nothing checks: the engine that a locked frame's worker fetches itself. This prints what runs when it is another. */
async function showSecondCopy(browser, headers) {
  const bend = (bytes) => {
    for (let at = -1; (at = bytes.indexOf('v1.4.3', at + 1)) !== -1;) bytes[at + 5] = 0x39;
  };
  const server = await serve(headers, { path: ENGINE, from: 2, bend });
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  const { duckdb } = await page.evaluate(runAlone, study);
  console.log(
    `  another engine, v1.4.9, at the second request, which is not checked: DuckDB ${duckdb} ran`
  );
  await page.close();
  server.close();
}

/** A module whose import is cut off, though it came when it was asked for first. */
async function proveModule(browser, headers) {
  const server = await serve(headers, { path: BUNDLE, from: 2, isCut: true });
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/settings.html`);
  await page.click('.st-foot [data-action=simulate]');
  await page.waitForSelector('.st-foot .st-refused');
  const said = await page.textContent('.st-foot .st-run-said');
  check(
    said.includes('your changes, then open this page again.') && !said.includes('dynamically'),
    `an import that is cut off: ${said}`
  );
  await page.close();
  server.close();
}

/** Counts the addresses in memory that the page has made and not taken back. */
const countAddresses = () => {
  const { createObjectURL, revokeObjectURL } = URL;
  window.addresses = new Set();
  window.made = 0;
  URL.createObjectURL = (blob) => {
    const address = createObjectURL.call(URL, blob);
    window.addresses.add(address);
    window.made += 1;
    return address;
  };
  URL.revokeObjectURL = (address) => {
    window.addresses.delete(address);
    revokeObjectURL.call(URL, address);
  };
};
const left = async (page) => {
  for (let tries = 0; tries < 20 && page.workers().length; tries += 1) {
    await page.waitForTimeout(100);
  }
  return { workers: page.workers().length, addresses: await page.evaluate(() => addresses.size) };
};

/** Stop, by the button, while each file is on its way: the first time it is asked for or the second. */
async function proveStop(browser, headers) {
  const isLocked = isFrame(headers);
  const odd = { isHeld: true };
  const server = await serve(headers, odd);
  const page = await browser.newPage();
  await page.addInitScript(countAddresses);
  for (const [file, from] of [
    [ENGINE, 1],
    [WORKER, 1],
    [BUNDLE, 2],
    isLocked ? [ENGINE, 2] : [WORKER, 2]
  ]) {
    Object.assign(odd, { path: file, from });
    await page.goto(`http://127.0.0.1:${server.address().port}/settings.html`);
    await page.click('.st-foot [data-action=simulate]');
    for (let tries = 0; tries < 200 && (server.times.get(file) ?? 0) < from; tries += 1) {
      await page.waitForTimeout(50);
    }
    await page.waitForTimeout(200);
    const said = () => page.textContent('.st-foot .st-run-said');
    const waiting = await said();
    const start = Date.now();
    await page.click('.st-foot [data-action=simulate]');
    await page.waitForFunction(() =>
      document.querySelector('.st-foot .st-run-said').textContent.startsWith('Stopped.')
    );
    const waited = Date.now() - start;
    const { workers, addresses } = await left(page);
    check(
      waiting.startsWith('Getting DuckDB') && waited < 1000 && !workers && !addresses,
      `Stop while ${path.basename(file)} comes, time ${from}: ${waited} ms, ${workers} workers and ${addresses} addresses are left`
    );
  }
  await page.close();
  server.closeAllConnections();
  server.close();
}

/** Keeps what the page's policy refuses in `window.refused`. */
const noteRefusals = () => {
  window.refused = [];
  document.addEventListener('securitypolicyviolation', (event) =>
    window.refused.push(`${event.effectiveDirective} ${event.blockedURI}`)
  );
};

/**
 * Hears what the policy refuses in the page's workers, which no event on the
 * page tells and no list of requests has. It is read from the browser's own
 * record of each worker, which gives what it holds already when it is opened:
 * so a worker's first line is heard too. `workers` counts the records opened.
 */
async function hearWorkers(page) {
  const heard = { workers: 0, refused: [] };
  const browser = await page.context().newCDPSession(page);
  browser.on('Target.attachedToTarget', ({ sessionId, targetInfo }) => {
    if (targetInfo.type !== 'worker') return;
    const message = JSON.stringify({ id: 1, method: 'Audits.enable' });
    // A worker that has ended since does not answer, and is not counted.
    browser.send('Target.sendMessageToTarget', { sessionId, message }).catch(() => {});
  });
  browser.on('Target.receivedMessageFromTarget', ({ message }) => {
    const { id, result, params } = JSON.parse(message);
    if (id && result) heard.workers += 1;
    const about = params?.issue?.details.contentSecurityPolicyIssueDetails;
    if (!about) return;
    const what = about.blockedURL ?? about.contentSecurityPolicyViolationType;
    heard.refused.push(`${about.violatedDirective} ${what}`);
  });
  const how = { autoAttach: true, waitForDebuggerOnStart: false, flatten: false };
  await browser.send('Target.setAutoAttach', how);
  return heard;
}

/** The settings page and its policy: the tag it has, a whole run by the button, and what the policy refuses. */
async function provePolicy(browser, headers) {
  const isLocked = isFrame(headers);
  const server = await serve(headers);
  const origin = `http://127.0.0.1:${server.address().port}`;
  const page = await browser.newPage();
  await page.addInitScript(countAddresses);
  await page.addInitScript(noteRefusals);
  const inWorkers = await hearWorkers(page);
  const asked = [];
  page.on('request', (request) => asked.push(request.url()));
  await page.goto(`${origin}/settings.html`);
  const policies = await page.$$eval('meta[http-equiv="Content-Security-Policy"]', (all) =>
    all.map((one) => one.content.trim().replace(/;$/, '').replace(/\s+/g, ' '))
  );
  check(
    policies.length === 1 && policies[0] === POLICY,
    `the page has one policy of its own, word for word: ${policies.join(' | ')}`
  );
  await page.click('.st-foot [data-action=simulate]');
  await page.waitForSelector('.st-made:not([hidden])', { timeout: 120000 });
  const { workers, addresses } = await left(page);
  const refused = [...(await page.evaluate(() => window.refused)), ...inWorkers.refused];
  const made = await page.evaluate(() => window.made);
  const strays = asked.filter((url) => ![origin, 'null'].includes(new URL(url).origin));
  const times = server.times.get(ENGINE);
  check(
    times === (isLocked ? 2 : 1) && made === 1 && !workers && !addresses,
    `with the page’s policy: ${await page.textContent('.st-foot .st-run-said')} The engine was asked for ${often(times)}. Addresses in memory: ${made} made, ${addresses} left`
  );
  check(
    strays.every((url) => url.startsWith('https://fonts.')),
    `  it asks no other host but for its typefaces: ${[...new Set(strays)].join(', ')}`
  );
  check(
    !refused.length && inWorkers.workers === 1,
    `  of the page’s own, the policy refuses ${refused.join(', ') || 'nothing'}: heard on the page and in ${inWorkers.workers} worker`
  );
  const looks = () =>
    ['.st', '.st-foot'].map((one) => getComputedStyle(document.querySelector(one)).display).join();
  const screen = await page.evaluate(looks);
  await page.emulateMedia({ media: 'print' });
  const print = await page.evaluate(looks);
  const elements = await page.$$eval('#study-builder-settings-styles', (all) => all.length);
  check(
    screen === 'flex,flex' && print === screen && !elements,
    '  the panel has its styles, on the screen and in print, without an element'
  );
  if (isLocked) {
    // Why the engine is not given from memory there: what a worker from a copy may read.
    const answer = await page.evaluate(async () => {
      const inMemory = (text) => URL.createObjectURL(new Blob([text]));
      const reads =
        'onmessage = ({ data }) => fetch(data).then(() => postMessage("read"), () => postMessage("refused"))';
      const worker = new Worker(inMemory(reads));
      const said = new Promise((done) => (worker.onmessage = ({ data }) => done(data)));
      worker.postMessage(inMemory('an engine'));
      return said;
    });
    check(answer === 'refused', `  a worker there that asks for an address in memory: ${answer}`);
  }
  await page.close();
  server.close();
}

async function prove(browser, way, headers) {
  console.log(`\n== ${way}`);
  const server = await serve(headers);
  const origin = `http://127.0.0.1:${server.address().port}`;
  // Another host, for INSTALL to go to if it can: it answers anyone.
  const other = await serve({ 'access-control-allow-origin': '*' });
  const page = await browser.newPage();
  const asked = [];
  page.on('request', (request) => asked.push(request.url()));
  page.on('pageerror', (error) => check(false, `an error on the page: ${error.message}`));
  try {
    await page.goto(origin);
    console.log(`  self.origin is ${await page.evaluate(() => self.origin)}`);
    check(!asked.some((url) => url.includes('/vendor/')), 'nothing of DuckDB is fetched at first');

    await proveInstall(page, server, other);

    const statements = [
      'SET enable_external_access = true',
      'SET lock_configuration = false',
      'LOAD httpfs',
      "ATTACH 'other.duckdb' AS other",
      `SELECT * FROM read_csv('${origin}/never.csv')`
    ];
    const locks = await page.evaluate(tryLocks, { statements, INSTALLED });
    for (const [sql, error] of locks.said) {
      check(error, `refused: ${sql}\n    ${String(error).split('\n')[0]}`);
    }

    const { run, notes, read, again, open, closed } = await page.evaluate(runTwice, study);
    const { tables, ...about } = run;
    console.log(`  run: ${JSON.stringify(about)}\n  notes: ${JSON.stringify(notes)}`);
    check(run.simData.commit === kept.simData.commit, `sim.data ${run.simData.commit}, as R’s`);
    compare(tables, kept.tables, 'both days');
    check(
      read.csv.includes('\ufeffA ""made-up""'),
      'a text keeps the byte order mark it starts with'
    );
    check(read.csv.includes('Ménière’s'), `Raw_STUDY reads: ${read.csv.split('\n')[1]}`);
    check(again.includes(study.id), `a second run is refused: ${again}`);
    check(open, 'the database handed in stays open after the run');
    check(closed.includes('closed'), `after close: ${closed}`);

    const { build, ...undated } = study;
    // Where treatment codes are held, every arm is hidden, and nothing else changes.
    const held = { ...study, build: { ...build, treatment_codes: 'held' } };
    const hidden = await page.evaluate(runAlone, held);
    const isHeld = sums(kept.held);
    const expected = kept.tables.map((table) => ({
      ...table,
      sha256: isHeld.get(`${table.day} ${table.table}`) ?? table.sha256
    }));
    check(isHeld.size === 2 && hidden.treatmentCodes === 'held', 'treatment codes held: 2 tables');
    compare(hidden.tables, expected, 'both days, with treatment codes held');

    const alone = await page.evaluate(runAlone, undated);
    const last = kept.tables.filter(({ day }) => day === build.snapshots.at(-1));
    compare(alone.tables, last, `no build.snapshots, so ${alone.days}`);

    const conduct = { ...study.conduct, n_participants: 5000 };
    const ending = await page.evaluate(stopOne, { ...study, conduct });
    const { waited } = ending;
    check(
      ending.said.startsWith('AbortError'),
      `stopped in ${Math.round(waited)} ms: ${ending.said}`
    );
    // Playwright hears of a worker's end a moment after it.
    for (let tries = 0; tries < 20 && page.workers().length; tries += 1) {
      await page.waitForTimeout(100);
    }
    check(!page.workers().length, 'no worker is left');

    const hosts = new Map();
    for (const url of asked) {
      const host = url.startsWith('blob:') ? url : new URL(url).origin;
      hosts.set(host, (hosts.get(host) ?? 0) + 1);
    }
    console.log('  every address asked for:');
    for (const url of new Set(asked)) console.log(`    ${url}`);
    console.log('  every host asked for:');
    for (const [host, times] of hosts) console.log(`    ${host} (${times})`);
    // The worker's own requests are in the list: for the engine, from memory or by its address.
    const [engines, copies] = [
      asked.filter((url) => url.endsWith('.wasm')).length,
      asked.filter((url) => url.startsWith(`blob:${origin}/`)).length
    ];
    const started = new Set(asked.filter((url) => url.startsWith('blob:'))).size;
    const isLocked = isFrame(headers);
    check(
      started > 0 && (isLocked ? engines === 2 * started : engines === started && copies),
      `DuckDB started ${often(started)}, and its engine was fetched ${often(engines)}`
    );
    check(!asked.some((url) => url.includes('/never')), 'DuckDB asked for no address');
    const strays = [...hosts.keys()].filter(
      (host) => host !== origin && !host.startsWith(`blob:${isLocked ? 'null' : origin}/`)
    );
    check(!strays.length, `no other host${strays.length ? `, but ${strays.join()}` : ''}`);
    const paths = asked
      .filter((url) => url.includes('/vendor/'))
      .map((url) => new URL(url).pathname);
    await proveNoRedirect(browser, headers, new Set(paths));
    await proveWrongByte(browser, headers);
    await proveType(browser, headers);
    if (isLocked) await showSecondCopy(browser, headers);
    await proveSecondRequest(browser, headers, new Set(paths), false);
    await proveSecondRequest(browser, headers, new Set(paths), true);
  } finally {
    await page.close();
    server.close();
    other.close();
  }
}

/**
 * DuckDB-Wasm answers INSTALL without an error, whatever is asked for. That it
 * does nothing is seen by what is installed after it, by LOAD, and at the two
 * servers it could go to, for each form of it by itself.
 */
async function proveInstall(page, server, other) {
  let heard = [];
  const hear = (name) => (request) => heard.push(`${name} ${request.url}`);
  const [here, there] = [hear('this page’s server'), hear('another host')];
  const away = `http://127.0.0.1:${other.address().port}`;
  // DuckDB itself is fetched for the first statement.
  await page.evaluate(tryLocks, { statements: ['SELECT 1'], INSTALLED });
  server.on('request', here);
  other.on('request', there);
  for (const [install, name] of [
    ['INSTALL httpfs', 'httpfs'],
    ['FORCE INSTALL httpfs', 'httpfs'],
    [`INSTALL httpfs FROM '${away}/never'`, 'httpfs'],
    ['INSTALL httpfs FROM community', 'httpfs'],
    ['INSTALL spatial', 'spatial']
  ]) {
    heard = [];
    const statements = [install, `LOAD ${name}`];
    const { said, installed } = await page.evaluate(tryLocks, { statements, INSTALLED });
    // A request that is late is heard too.
    await page.waitForTimeout(300);
    const [[, refused], [, unloaded]] = said;
    console.log(`  ${refused ? '' : 'NOT '}refused: ${install}`);
    check(
      !installed && unloaded && !heard.length,
      `  no effect: ${installed} extensions after it but for what is built in, LOAD ${name} refused, ${heard.length} requests at this page’s server and at another host${heard.join(', ')}\n      ${String(unloaded).split('\n')[0]}`
    );
  }
  // The count is no use if the servers are not heard at all.
  await fetch(`http://127.0.0.1:${server.address().port}/never`);
  await fetch(`${away}/never`);
  check(
    heard.length === 2 && heard[0].startsWith('this page') && heard[1].startsWith('another'),
    'a request that is made is counted, at this page’s server and at another host'
  );
  server.off('request', here);
  other.off('request', there);
}

/** The settings page by its own buttons: change a setting, Simulate, Stop, and a second run. */
async function provePage(browser, headers) {
  const server = await serve(headers);
  const origin = `http://127.0.0.1:${server.address().port}`;
  const page = await browser.newPage();
  const asked = [];
  page.on('request', (request) => asked.push(request.url()));
  page.on('pageerror', (error) => check(false, `an error on the page: ${error.message}`));
  let started = 0;
  page.on('worker', () => (started += 1));
  await page.addInitScript(noteRefusals);
  const inWorkers = await hearWorkers(page);
  // What the page saves comes here: a locked frame is not let save a file.
  await page.addInitScript(() => {
    let bundle;
    window.saved = [];
    window.told = [];
    Object.defineProperty(window, 'StudySettings', {
      get: () => bundle,
      set(real) {
        const save = (name, text) => window.saved.push([name, text]);
        const mountSettings = (target, options) => {
          window.panel = real.mountSettings(target, { ...options, save });
          return window.panel;
        };
        bundle = { ...real, mountSettings };
      }
    });
  });
  const press = (name) => page.click(`[data-action="${name}"]`);
  const type = async (name, text) => {
    await page.fill(`[data-action="set:${name}"]`, text);
    await page.press(`[data-action="set:${name}"]`, 'Enter');
  };
  const said = () => page.textContent('.st-foot .st-run-said');
  const until = (status) =>
    page.waitForFunction((one) => window.panel.state().simulation === one, status, {
      timeout: 120000
    });
  const vendored = () => asked.filter((url) => url.includes('/vendor/')).length;
  const workersEnd = async () => {
    for (let tries = 0; tries < 20 && page.workers().length; tries += 1) {
      await page.waitForTimeout(100);
    }
    return !page.workers().length;
  };
  /** Every table of every day as its Download CSV gives it. */
  const downloaded = async () => {
    await page.evaluate(() => (window.saved = []));
    const days = await page.$$eval('[data-action=day] option', (all) =>
      all.map((one) => one.value)
    );
    for (const day of days) {
      await page.selectOption('[data-action=day]', day);
      await page.waitForTimeout(200);
      const names = await page.$$eval('.st-made [data-table]', (all) =>
        all.map((one) => one.dataset.table)
      );
      for (const name of names) {
        await page.click(`.st-made [data-table="${name}"]`);
        await page.click('.st-made button:text-is("Download CSV")');
      }
    }
    const files = await page.evaluate(() => window.saved);
    return new Map(
      files.map(([name, text]) => [name, [text, createHash('sha256').update(text).digest('hex')]])
    );
  };
  try {
    await page.goto(`${origin}/settings.html`);
    await page.waitForSelector('[data-action=simulate]');
    console.log(
      `  the settings page, whose self.origin is ${await page.evaluate(() => self.origin)}`
    );
    console.log(`  before a press: ${await said()}`);
    await page.click('[data-place=leave]');
    await type('dropout_rate', '30');
    await press('to-save');
    await type('study_id', 'from-the-page');
    await press('save');
    const file = parse(await page.evaluate(() => window.saved.at(-1)[1]));
    check(
      file.id === 'from-the-page' && file.conduct.dropout_rate === 0.3 && !vendored(),
      'a setting is changed and the file is saved, with nothing of DuckDB fetched'
    );

    // Everything it says while the planted problems are covered.
    await page.evaluate(() => {
      const keep = () => window.told.push(document.querySelector('.st-foot').textContent);
      new MutationObserver(keep).observe(document.querySelector('.st-foot'), {
        subtree: true,
        childList: true,
        characterData: true
      });
    });
    await press('simulate');
    await until('done');
    console.log(`  after it: ${await said()}`);
    const told = [...new Set(await page.evaluate(() => window.told))].join('\n');
    const engine = JSON.parse(readFileSync(path.join(site, 'vendor/sim.data/engine.json'), 'utf8'));
    const named = Object.keys(engine.workflows).filter(
      (name) => name.includes('_') && told.replaceAll(' ', '_').includes(name)
    );
    check(
      /Simulating: [\d,]+ rows? so far/.test(told) && !named.length,
      `it says how far it is and names no workflow while covered${named.join(', ')}`
    );
    check(await workersEnd(), 'no worker is left after a run');

    // Which rows are of a planted problem is told by event_id alone, which waits for Show. The
    // example has a planted liver problem, so its tables have it then.
    const tells = /event_id|liver_ae/;
    const hinted = await page.evaluate(async (words) => {
      const all = [];
      const look = () => {
        const { outerHTML } = document.querySelector('.st-made .sv');
        if (new RegExp(words).test(outerHTML)) all.push(outerHTML.match(words)[0]);
      };
      for (const view of ['tables', 'columns']) {
        document.querySelector(`.st-made [data-view=${view}]`).click();
        const names = [...document.querySelectorAll('.st-made [data-table]')];
        for (const { dataset } of names) {
          document.querySelector(`.st-made [data-table="${dataset.table}"]`).click();
          look();
        }
      }
      document.querySelector('.st-made [data-view=participant]').click();
      const [, people] = document
        .querySelector('.sv-person .sv-meta')
        .textContent.match(/of (\d+)/);
      for (let one = 0; one < Number(people); one += 1) {
        look();
        document.querySelector('.st-made [data-step=next]').click();
      }
      document.querySelector('.st-made [data-view=tables]').click();
      return { times: all.length, people };
    }, tells.source);
    const covered = await downloaded();
    const telling = [...covered].filter(([, [text]]) => tells.test(text));
    check(
      !hinted.times && !telling.length,
      `while covered, ${telling.length} of ${covered.size} saved tables and ${hinted.times} views on the page (each table, its columns, ${hinted.people} participants) tell a planted row`
    );

    await page.click('.st-picture [data-action=show]');
    const first = await downloaded();
    const now = [...first].filter(([, [text]]) => text.includes('/liver_ae:')).length;
    check(now > 0, `after Show, ${now} tables tell it`);
    // The same rows but for event_id, in another order.
    const { firstRows } = await import('../src/shared/csv.js');
    const rowsOf = (text, isWhole) => {
      const { header, rows } = firstRows(text, Infinity);
      if (isWhole) for (const row of [header, ...rows]) row.splice(-2, 1);
      return JSON.stringify([header, rows.map((row) => row.join('\u0001')).sort()]);
    };
    const kin = [...first].filter(
      ([name, [text]]) => rowsOf(text, true) === rowsOf(covered.get(name)[0])
    ).length;
    check(
      kin === first.size,
      `${kin} of ${first.size} tables have the same rows covered and shown`
    );
    const alone = await page.evaluate(async (studyFile) => {
      const answer = await fetch(`./protocols/${studyFile.protocol.file}`);
      return (await StudySettings.runStudyFile({ studyFile, protocol: await answer.json() })).run;
    }, file);
    const wanted = new Map(
      alone.tables.map(({ table, day, sha256 }) => [`${table}_${day}.csv`, sha256])
    );
    const same = [...wanted].filter(([name, sum]) => first.get(name)?.[1] === sum).length;
    check(
      same === wanted.size && first.size === wanted.size && same > 20,
      `${same} of ${wanted.size} tables that the page saves after Show have the sha256 of the saved file run by itself`
    );
    const arms = ['Placebo', 'Xanomeline Low Dose', 'Xanomeline High Dose'];
    const shown = [...first].filter(([, [text]]) => arms.some((arm) => text.includes(arm)));
    check(
      alone.treatmentCodes === 'held' && !shown.length,
      `treatment codes are held, and ${shown.length} of ${first.size} tables have an arm’s name`
    );

    await press('simulate');
    await page.waitForFunction(() =>
      /so far/.test(document.querySelector('.st-run-said').textContent)
    );
    await press('simulate');
    await until('stopped');
    check(await workersEnd(), `stopped by the button, and no worker is left: ${await said()}`);

    await press('simulate');
    await until('done');
    const second = await downloaded();
    const again = [...second].filter(([name, [, sum]]) => first.get(name)[1] === sum).length;
    check(again === first.size, `a second run: ${again} of ${first.size} tables are the same`);

    await page.click('[data-place=screened]');
    await type('n_participants', '6000');
    check(
      (await said()) === 'These tables were made before your last change.',
      `after a change: ${await said()}`
    );
    await press('simulate');
    await until('refused');
    check((await said()).includes('too large'), `refused: ${await said()}`);
    check(await workersEnd(), 'no worker is left after a refusal');

    // What sim.data itself refuses in its run: a schedule with no treatment in it, and a problem
    // planted at a site that is not there. Only the first may be said while they are covered.
    const refusedFor = async (parts) => {
      const document = { ...study, protocol: {}, conduct: {}, ...parts };
      await page.evaluate((one) => {
        window.panel.destroy();
        StudySettings.mountSettings('#settings', { document: one, edit: true, simulate: true });
      }, document);
      await press('simulate');
      await until('refused');
      return said();
    };
    const open = await refusedFor({ protocol: { visit_plan: [{ visit_name: 'Week 1' }] } });
    check(open.includes('“Visit schedule” needs a visit'), `refused: ${open}`);
    const planted = { n_sites: 3, site_traits: [{ trait_site: 9, ae_factor: 0.5 }] };
    const refused = await refusedFor({ conduct: planted });
    const all = await page.textContent('.st');
    check(!/site 9/i.test(all), `refused for what is covered: ${refused}`);
    await press('show-why');
    check(/site 9/i.test(await said()), `and after Show: ${await said()}`);

    const hosts = new Set(asked.map((url) => new URL(url).origin));
    console.log(`  every host asked for: ${[...hosts].join(', ')}`);
    // Its typefaces, as every page of this site asks for them, before a run and without one.
    const fonts = ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'];
    const strays = [...hosts].filter((host) => ![origin, 'null', ...fonts].includes(host));
    check(!strays.length, `no other host than this one and its typefaces’${strays.join(', ')}`);
    // A request that the policy stops is not in that list, so these are heard as well.
    const stopped = [...(await page.evaluate(() => window.refused)), ...inWorkers.refused];
    check(
      !stopped.length && started > 0 && inWorkers.workers === started,
      `in all of it the page’s policy refuses ${stopped.join(', ') || 'nothing'}: heard on the page and in ${inWorkers.workers} of its ${started} workers`
    );
    // The silence of the workers is no use if they are not heard at all.
    await page.evaluate(() => {
      const asks = 'fetch("http://127.0.0.1:1/never").catch(() => {})';
      new Worker(URL.createObjectURL(new Blob([asks])));
    });
    for (let tries = 0; tries < 50 && !inWorkers.refused.length; tries += 1) {
      await page.waitForTimeout(100);
    }
    const heard = inWorkers.refused.join(', ');
    check(
      heard === 'connect-src http://127.0.0.1:1/never',
      `a worker whose first line asks another host is heard: ${heard || 'not at all'}`
    );
  } finally {
    await page.close();
    server.close();
  }
}

/** Saving by the page's own means, and the question before unsaved changes go. */
async function proveSaving(browser, headers) {
  const server = await serve(headers);
  const page = await browser.newPage();
  const files = [];
  page.on('download', (download) => files.push(download.suggestedFilename()));
  try {
    await page.goto(`http://127.0.0.1:${server.address().port}/settings.html`);
    await page.click('[data-place=leave]');
    await page.fill('[data-action="set:dropout_rate"]', '30');
    await page.press('[data-action="set:dropout_rate"]', 'Enter');
    await page.selectOption('#which', 'no-protocol');
    await page.waitForSelector('#said button');
    check(
      (await page.inputValue('#which')) === 'cdisc-pilot',
      `another example is asked about on the page: ${await page.textContent('#said')}`
    );
    await page.click('#said button >> nth=1');
    await page.click('[data-action=to-save]');
    await page.click('[data-action=save]');
    await page.waitForTimeout(1000);
    const isLocked = await page.evaluate(() => self.origin === 'null');
    const saved = await page.textContent('.st-saved');
    const why = await page.textContent('.st-sheet .sb-row [role=status]');
    check(
      isLocked
        ? !files.length && saved === 'Not saved yet' && why.includes('locked frame')
        : files.join() === 'study.yaml' && saved === 'Saved',
      `Save gives ${files.length} files, and the page says “${saved}” ${why}`
    );
  } finally {
    await page.close();
    server.close();
  }
}

const browser = await playwright.chromium.launch({
  executablePath: process.env.CHROME || undefined,
  args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']
});
try {
  console.log(`Chromium ${browser.version()}; R’s tables by DuckDB ${kept.duckdb}`);
  for (const [way, headers] of Object.entries(WAYS)) {
    await prove(browser, way, headers);
    await provePage(browser, headers);
    await proveSaving(browser, headers);
    await proveStop(browser, headers);
    await proveModule(browser, headers);
    await provePolicy(browser, headers);
  }
} finally {
  await browser.close();
}
console.log(failed ? `\n✗ ${failed} checks failed.` : '\n✓ Every check passed, both ways.');
process.exit(failed ? 1 : 0);
