// The content security policy of the site's pages. GitHub Pages sends no
// headers of a site's own, so each page carries its policy in a
// <meta http-equiv="Content-Security-Policy"> tag, first in its head, before
// any script or stylesheet. A policy in a meta tag cannot say
// `frame-ancestors`, `report-uri` or `sandbox`; none is used.
//
// Every page but the builder's runs only the site's own scripts and fetches
// only the site's own files. The builder's page also runs R in the browser
// (webR), which comes from webR's own folder for its version, installs
// packages from its repository, compiles WebAssembly and starts its worker
// from a blob.
//
// A change of WEBR_VERSION (src/engine/r.js) goes to a security read first,
// before it is merged, with a run that tries the builder's page without
// 'unsafe-eval' in its policy: the version's folder is named here, and what
// the new webR needs may be more, or less, than the old one did.
//
// tests/csp.test.js holds every page in site/ to one of these, word for word,
// one directive to a line.

import { WEBR_BASE_URL } from '../src/engine/r.js';

/** Every page that does not run R. */
export const SITE_POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  // The page's fonts: Google's stylesheet, and the font files it names.
  "style-src 'self' https://fonts.googleapis.com",
  'font-src https://fonts.gstatic.com',
  // site.css draws the hexagon rule from a data: picture.
  "img-src 'self' data:",
  // The home page's demo recording and its poster.
  "media-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "object-src 'none'"
];

/**
 * The builder's page. Only three lines differ from SITE_POLICY, each kept on
 * a line of its own:
 * - script-src: webR's module and its worker's script are imported from
 *   its version's folder, WEBR_BASE_URL (src/engine/r.js, today
 *   https://webr.r-wasm.org/v0.6.0/), not the whole host, and R is
 *   WebAssembly ('wasm-unsafe-eval'). 'unsafe-eval' is there for webR 0.6.0
 *   alone: its R.js (Emscripten) builds the JavaScript of a shared library
 *   it loads, such as libRlapack.so, with eval(), in its worker; a worker
 *   started from a blob: URL keeps the page's policy, so without it R stops
 *   while loading.
 * - worker-src: webR fetches its worker's script from its own host and starts
 *   the worker from a blob: URL, since a page may not start a worker from
 *   another host (webr.mjs, `new Worker(URL.createObjectURL(new Blob(…)))`).
 * - connect-src: R itself and its files come from the same folder,
 *   WEBR_BASE_URL; the packages gsm needs come from repo.r-wasm.org
 *   (src/engine/build.js, PUBLIC_INDEX); gsm's own packages and
 *   study.builder's R come from the site.
 */
export const BUILDER_POLICY = [
  "default-src 'none'",
  `script-src 'self' 'wasm-unsafe-eval' 'unsafe-eval' ${WEBR_BASE_URL}`,
  'worker-src blob:',
  "style-src 'self' https://fonts.googleapis.com",
  'font-src https://fonts.gstatic.com',
  "img-src 'self' data:",
  "media-src 'self'",
  `connect-src 'self' ${WEBR_BASE_URL} https://repo.r-wasm.org`,
  "base-uri 'none'",
  "form-action 'none'",
  "object-src 'none'"
];

/**
 * The settings page (settings.html, added by its own change). Only two lines
 * differ from SITE_POLICY, each kept on a line of its own:
 * - script-src: 'wasm-unsafe-eval' is added, for WebAssembly the page's own
 *   scripts compile. No 'unsafe-eval', no host, no blob: or data:.
 * - worker-src: the page may start a worker from a file of the site or from
 *   a blob: URL.
 * connect-src stays 'self', and every other line is the site's.
 *
 * Measured on GitHub Pages: a worker started from its own file there is under
 * no policy at all. The page's meta tag does not reach it, and GitHub Pages
 * sends no header that would, so this policy does not protect what such a
 * worker does or fetches. What a worker may do is held only by its own code.
 */
export const SETTINGS_POLICY = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self' blob:",
  "style-src 'self' https://fonts.googleapis.com",
  'font-src https://fonts.gstatic.com',
  "img-src 'self' data:",
  "media-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "object-src 'none'"
];

/** The pages that run R, by file name in site/. */
export const R_PAGES = Object.freeze(['builder.html']);

/** The pages whose policy is not SITE_POLICY, by file name in site/. */
export const PAGE_POLICIES = Object.freeze({
  'builder.html': BUILDER_POLICY,
  'settings.html': SETTINGS_POLICY
});

/**
 * The policy a page of site/ must carry.
 * @param {string} name The page's file name, such as `index.html`.
 * @returns {string[]} Its directives, in order.
 */
export const policyOf = (name) =>
  Object.hasOwn(PAGE_POLICIES, name) ? PAGE_POLICIES[name] : SITE_POLICY;

/**
 * The meta tag that carries a policy, as it is written in a page's head.
 * @param {string[]} policy The directives.
 * @param {string} [indent] The indent of the tag.
 * @returns {string} The tag.
 */
export function metaOf(policy, indent = '    ') {
  const lines = policy.map((directive) => `${indent}    ${directive};`).join('\n');
  return [
    `${indent}<meta`,
    `${indent}  http-equiv="Content-Security-Policy"`,
    `${indent}  content="`,
    lines,
    `${indent}  "`,
    `${indent}/>`
  ].join('\n');
}
