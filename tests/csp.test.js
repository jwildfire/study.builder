// @vitest-environment jsdom
// Every page of the site carries its content security policy in a meta tag
// (GitHub Pages sends no headers of a site's own), first in its head, and
// holds nothing the policy would refuse: no inline script, no inline event
// handler, no inline style, and no host the policy does not name.

import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BUILDER_POLICY,
  R_PAGES,
  SETTINGS_POLICY,
  SITE_POLICY,
  policyOf
} from '../scripts/csp.mjs';
import { WEBR_BASE_URL } from '../src/engine/r.js';
import { PUBLIC_INDEX } from '../src/engine/build.js';
import { STYLES, STYLE_ID, adoptStyles, injectStyles } from '../src/shared/styles.js';
import { VIEWER_STYLES, VIEWER_STYLE_ID, injectViewerStyles } from '../src/viewer/styles.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const site = path.join(root, 'site');
const pages = readdirSync(site)
  .filter((name) => name.endsWith('.html'))
  .map((name) => ({ name, html: readFileSync(path.join(site, name), 'utf8') }));

const CSP_TAG = /<meta\s[^>]*http-equiv="Content-Security-Policy"[^>]*>/gi;

/** A policy's directives, by name, each a list of its sources. */
function directivesOf(text) {
  const directives = new Map();
  for (const one of text.split(';')) {
    const [name, ...sources] = one.trim().split(/\s+/);
    if (name) directives.set(name, sources);
  }
  return directives;
}

/** The sources that govern a kind of fetch: the directive, else default-src. */
const sourcesFor = (directives, name) => directives.get(name) || directives.get('default-src');

const originOf = (url) => new URL(url).origin;
const docOf = (html) => new DOMParser().parseFromString(html, 'text/html');

describe('the content security policy of every page', () => {
  it('covers every page of the site', () => {
    expect(pages.length).toBeGreaterThan(5);
    expect(R_PAGES.every((name) => pages.some((page) => page.name === name))).toBe(true);
  });

  for (const { name, html } of pages) {
    describe(name, () => {
      const tags = html.match(CSP_TAG) || [];
      const doc = docOf(html);
      const meta = doc.querySelector('meta[http-equiv="Content-Security-Policy"]');
      const content = meta ? meta.getAttribute('content') : '';
      const directives = directivesOf(content);

      it('has one policy tag, in its head', () => {
        expect(tags).toHaveLength(1);
        expect(meta && meta.parentElement.tagName).toBe('HEAD');
      });

      it('has the tag before its first script and its first style sheet', () => {
        const at = html.search(CSP_TAG);
        expect(at).toBeGreaterThan(-1);
        const firsts = [/<script\b/i, /<link\b[^>]*rel="stylesheet"/i, /<style\b/i]
          .map((pattern) => html.search(pattern))
          .filter((index) => index !== -1);
        expect(firsts.length).toBeGreaterThan(0);
        for (const first of firsts) expect(at).toBeLessThan(first);
      });

      it('carries the policy scripts/csp.mjs gives it, word for word', () => {
        const said = content
          .split(';')
          .map((one) => one.trim().replace(/\s+/g, ' '))
          .filter(Boolean);
        expect(said).toEqual(policyOf(name));
      });

      it('allows no inline or evaluated script, and says nothing a meta tag cannot', () => {
        const scripts = sourcesFor(directives, 'script-src');
        // 'unsafe-eval' only where webR runs: see BUILDER_POLICY.
        const banned = ["'unsafe-inline'", "'unsafe-hashes'", '*', 'data:'];
        if (!R_PAGES.includes(name)) banned.push("'unsafe-eval'");
        for (const word of banned) expect(scripts).not.toContain(word);
        expect(scripts).toContain("'self'");
        expect(directives.get('default-src')).toEqual(["'none'"]);
        expect(directives.get('object-src')).toEqual(["'none'"]);
        expect(directives.get('base-uri')).toEqual(["'none'"]);
        expect(directives.get('form-action')).toEqual(["'none'"]);
        expect(sourcesFor(directives, 'style-src')).not.toContain("'unsafe-inline'");
        for (const word of ['frame-ancestors', 'report-uri', 'sandbox'])
          expect(directives.has(word)).toBe(false);
      });

      it('compiles WebAssembly, starts a worker or names R’s hosts only where allowed', () => {
        // Only the builder's page and the settings page may compile
        // WebAssembly or start a worker; only the builder's may reach R's hosts.
        const wasmOrWorker = ['builder.html', 'settings.html'].includes(name);
        if (!wasmOrWorker) {
          expect(sourcesFor(directives, 'script-src')).not.toContain("'wasm-unsafe-eval'");
          expect(directives.has('worker-src')).toBe(false);
        }
        if (name !== 'builder.html') {
          expect(content).not.toMatch(/r-wasm\.org/);
          expect(sourcesFor(directives, 'script-src')).not.toContain("'unsafe-eval'");
        }
      });

      it('holds no inline script, event handler or style', () => {
        for (const script of doc.querySelectorAll('script')) {
          expect(script.getAttribute('src'), script.outerHTML.slice(0, 80)).toBeTruthy();
          expect(script.textContent.trim()).toBe('');
        }
        expect(doc.querySelectorAll('style')).toHaveLength(0);
        expect(doc.querySelectorAll('[style]')).toHaveLength(0);
        const handlers = [...doc.querySelectorAll('*')].flatMap((element) =>
          [...element.attributes]
            .filter((attribute) => /^on/i.test(attribute.name))
            .map((attribute) => `<${element.tagName.toLowerCase()} ${attribute.name}>`)
        );
        expect(handlers).toEqual([]);
        const urls = [...doc.querySelectorAll('[href], [src], [action]')].flatMap((element) =>
          ['href', 'src', 'action'].map((name) => element.getAttribute(name) || '')
        );
        expect(urls.filter((url) => /^\s*javascript:/i.test(url))).toEqual([]);
        expect(doc.querySelectorAll('base, form, iframe, object, embed')).toHaveLength(0);
      });

      it('loads only the site’s own scripts, and each of them is there', () => {
        for (const script of doc.querySelectorAll('script[src]')) {
          const src = script.getAttribute('src');
          expect(src).toMatch(/^\.\//);
          // The bundles are put beside the pages by the build, from dist/.
          const where = /^\.\/study\.(builder|viewer|settings)\.m?js$/.test(src)
            ? path.join(site, '..', 'dist')
            : site;
          expect(existsSync(path.join(where, src)), src).toBe(true);
        }
      });

      it('names no host the policy does not allow', () => {
        const wanted = [
          ...[...doc.querySelectorAll('script[src]')].map((e) => ['script-src', e, 'src']),
          ...[...doc.querySelectorAll('link[rel~="stylesheet"]')].map((e) => [
            'style-src',
            e,
            'href'
          ]),
          ...[...doc.querySelectorAll('img[src]')].map((e) => ['img-src', e, 'src']),
          ...[...doc.querySelectorAll('video[poster]')].map((e) => ['img-src', e, 'poster']),
          ...[...doc.querySelectorAll('video[src], audio[src], source[src]')].map((e) => [
            'media-src',
            e,
            'src'
          ])
        ];
        for (const [directive, element, attribute] of wanted) {
          const url = new URL(element.getAttribute(attribute), 'https://site.invalid/');
          const sources = sourcesFor(directives, directive);
          if (url.origin === 'https://site.invalid') expect(sources).toContain("'self'");
          else expect(sources, `${directive} for ${url.href}`).toContain(url.origin);
        }
        // A host the page connects to ahead of time is one it fetches from.
        const named = new Set([...directives.values()].flat());
        for (const link of doc.querySelectorAll('link[rel~="preconnect"]'))
          expect(named.has(originOf(link.getAttribute('href')))).toBe(true);
        // Every host the policy names is one of the four known ones.
        const hosts = [...named].filter((source) => /^https?:/.test(source));
        for (const host of hosts)
          expect([
            'https://fonts.googleapis.com',
            'https://fonts.gstatic.com',
            // webR's own folder for its version, never the whole host.
            WEBR_BASE_URL,
            'https://repo.r-wasm.org'
          ]).toContain(host);
      });
    });
  }

  it('gives R’s hosts only to the builder’s page, in the narrowest directives', () => {
    const site = directivesOf(SITE_POLICY.join(';'));
    const builder = directivesOf(BUILDER_POLICY.join(';'));
    expect(site.get('script-src')).toEqual(["'self'"]);
    expect(site.get('connect-src')).toEqual(["'self'"]);
    expect(site.has('worker-src')).toBe(false);
    // webR's folder for its version, not the bare host.
    expect(WEBR_BASE_URL).toMatch(/^https:\/\/webr\.r-wasm\.org\/v\d+\.\d+\.\d+\/$/);
    // webR's module and worker script, and R as WebAssembly.
    expect(builder.get('script-src')).toEqual([
      "'self'",
      "'wasm-unsafe-eval'",
      // webR 0.6.0's R.js calls eval() in its worker when it loads a library.
      "'unsafe-eval'",
      WEBR_BASE_URL
    ]);
    // webR starts its worker from a blob of the script it fetched.
    expect(builder.get('worker-src')).toEqual(['blob:']);
    // R's files and the public packages.
    expect(builder.get('connect-src')).toEqual(["'self'", WEBR_BASE_URL, originOf(PUBLIC_INDEX)]);
    expect(originOf(PUBLIC_INDEX)).toBe('https://repo.r-wasm.org');
    // Apart from those three, the two policies are one.
    for (const name of ['script-src', 'worker-src', 'connect-src']) {
      site.delete(name);
      builder.delete(name);
    }
    expect([...builder]).toEqual([...site]);
  });

  it('holds the settings page to its own policy, word for word', () => {
    // Written out here, not rebuilt from scripts/csp.mjs.
    expect(SETTINGS_POLICY).toEqual([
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
    ]);
    expect(policyOf('settings.html')).toBe(SETTINGS_POLICY);
    expect(policyOf('builder.html')).toBe(BUILDER_POLICY);
    for (const name of ['index.html', 'study.html', 'toString', 'constructor', '__proto__'])
      expect(policyOf(name)).toBe(SITE_POLICY);
    // Apart from script-src and worker-src, it is the site's.
    const site = directivesOf(SITE_POLICY.join(';'));
    const settings = directivesOf(SETTINGS_POLICY.join(';'));
    for (const name of ['script-src', 'worker-src']) {
      site.delete(name);
      settings.delete(name);
    }
    expect([...settings]).toEqual([...site]);
  });
});

describe('the scripts the site ships', () => {
  // A script of the site (dist/*.js, dist/*.mjs, site/*.js) never evaluates
  // a string as code: no page but the builder's allows it, and the builder's
  // allows it only for webR's worker.
  const EVALS = [
    ['eval(', /(?<![\w$.])eval\s*\(/],
    ['new Function(', /\bnew\s+Function\s*\(/],
    ['setTimeout or setInterval given a string', /\bset(?:Timeout|Interval)\s*\(\s*['"`]/]
  ];
  const shipped = [
    ...readdirSync(path.join(root, 'dist'))
      .filter((name) => /\.m?js$/.test(name))
      .map((name) => path.join('dist', name)),
    ...readdirSync(site)
      .filter((name) => name.endsWith('.js'))
      .map((name) => path.join('site', name))
  ];

  it('are found', () => {
    expect(shipped).toEqual(expect.arrayContaining([path.join('dist', 'study.builder.js')]));
    expect(shipped.some((file) => file.startsWith('site'))).toBe(true);
  });

  for (const file of shipped)
    it(`${file} evaluates no string as code`, () => {
      const text = readFileSync(path.join(root, file), 'utf8');
      for (const [what, pattern] of EVALS)
        expect(text.match(pattern), `${file}: ${what}`).toBeNull();
    });
});

describe('the widgets’ styles under a policy with no inline style', () => {
  // A stand-in for a browser's document that can adopt a constructed sheet.
  function browserDoc() {
    class Sheet {
      replaceSync(text) {
        this.text = text;
      }
    }
    const made = [];
    return {
      made,
      adoptedStyleSheets: [],
      defaultView: { CSSStyleSheet: Sheet },
      getElementById: () => null,
      createElement: (tag) => {
        const element = { tag };
        made.push(element);
        return element;
      },
      head: { append: (element) => made.push(element) }
    };
  }

  it('are a constructed sheet the document adopts, once, and no <style> element', () => {
    const doc = browserDoc();
    injectStyles(doc);
    injectStyles(doc);
    injectViewerStyles(doc);
    injectViewerStyles(doc);
    expect(doc.adoptedStyleSheets.map((sheet) => sheet.text)).toEqual([STYLES, VIEWER_STYLES]);
    expect(doc.made).toEqual([]);
  });

  it('go through adoptStyles, which adopts a sheet once by its id', () => {
    const doc = browserDoc();
    adoptStyles(doc, 'some-sheet', 'p{color:red}');
    adoptStyles(doc, 'some-sheet', 'p{color:blue}');
    adoptStyles(doc, STYLE_ID, STYLES);
    // injectStyles and injectViewerStyles share adoptStyles' mark of the id.
    injectStyles(doc);
    injectViewerStyles(doc);
    adoptStyles(doc, VIEWER_STYLE_ID, 'not again');
    expect(doc.adoptedStyleSheets.map((sheet) => sheet.text)).toEqual([
      'p{color:red}',
      STYLES,
      VIEWER_STYLES
    ]);
    expect(doc.made).toEqual([]);
  });

  it('fall back in adoptStyles to one <style> element of the id', () => {
    adoptStyles(document, 'adopt-styles-test', 'p{margin:0}');
    adoptStyles(document, 'adopt-styles-test', 'p{margin:1px}');
    expect(document.querySelectorAll('#adopt-styles-test')).toHaveLength(1);
    expect(document.getElementById('adopt-styles-test').textContent).toBe('p{margin:0}');
  });

  it('are a <style> element where a document cannot adopt a sheet', () => {
    injectStyles(document);
    injectStyles(document);
    expect(document.querySelectorAll('#study-builder-styles')).toHaveLength(1);
    expect(document.getElementById('study-builder-styles').textContent).toBe(STYLES);
  });
});
