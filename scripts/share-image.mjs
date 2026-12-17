// Draws site/share.png, the 1200 by 630 picture a shared link to the site
// shows, from scripts/share/share.html: `npm run share`.
//
// It needs Playwright and a Chromium it has already installed. Neither is a
// dependency of this package, so nothing is downloaded: it uses
// `playwright-core` if this folder can import it, or the copy named by
// PLAYWRIGHT_CORE (a path to its index.mjs). Every request but the page
// itself is refused, so the picture draws the same with no network.

import { statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(root, 'scripts/share/share.html');
const out = path.join(root, 'site/share.png');

let playwright;
try {
  playwright = await import(process.env.PLAYWRIGHT_CORE || 'playwright-core');
} catch {
  console.error(
    '✗ No playwright-core to draw with. Set PLAYWRIGHT_CORE to the index.mjs of an installed copy.'
  );
  process.exit(1);
}
const { chromium } = playwright;
const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 630 },
    deviceScaleFactor: 1
  });
  const own = pathToFileURL(source).href;
  await page.route('**/*', (route) =>
    route.request().url() === own ? route.continue() : route.abort()
  );
  await page.goto(own);
  await page.screenshot({ path: out, type: 'png' });
} finally {
  await browser.close();
}
const bytes = statSync(out).size;
console.log(`✓ Drew site/share.png: 1200 by 630, ${Math.round(bytes / 1024)} KB.`);
if (bytes > 1024 * 1024) {
  console.error('✗ site/share.png is over 1 MB.');
  process.exit(1);
}
