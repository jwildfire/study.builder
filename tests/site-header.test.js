// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The site's pages are plain HTML. Each page with a header carries one link
// to the repository there, drawn as the GitHub icon, with an accessible name.
const site = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'site');
const REPO = 'https://github.com/jwildfire/study.builder';

const all = readdirSync(site)
  .filter((name) => name.endsWith('.html'))
  .map((name) => ({ name, html: readFileSync(path.join(site, name), 'utf8') }));

// The site's own scripts a page loads: a page runs no inline script.
const scriptsOf = (html) =>
  [...html.matchAll(/<script[^>]*\ssrc="\.\/([^"]+)"/g)].map((match) =>
    readFileSync(path.join(site, match[1]), 'utf8')
  );

// A redirect stub has no header: it sends the visitor on, by a meta refresh
// or by a script of its own that replaces the location.
const isRedirect = (html) =>
  /<meta[^>]+http-equiv=["']?refresh/i.test(html) ||
  scriptsOf(html).some((script) => /location\.(replace|assign|href)\b/.test(script));

const pages = all.filter(({ html }) => html.includes('site-head'));

describe('the site header', () => {
  it('is on the seven pages that have one', () => {
    expect(pages.map((page) => page.name).sort()).toEqual([
      'about.html',
      'builder.html',
      'index.html',
      'pharmaverse.html',
      'settings.html',
      'studies.html',
      'study.html'
    ]);
  });

  it('has no page that lacks both the icon link and a redirect', () => {
    const bad = all
      .filter(({ html }) => !html.includes('site-head') && !isRedirect(html))
      .map(({ name }) => name);
    expect(bad).toEqual([]);
  });

  it('knows the two redirect pages by their content', () => {
    expect(
      all
        .filter(({ html }) => !html.includes('site-head') && isRedirect(html))
        .map(({ name }) => name)
        .sort()
    ).toEqual(['portfolio.html', 'protocols.html']);
  });

  for (const { name, html } of pages) {
    it(`${name} has one GitHub icon link in its header`, () => {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const header = doc.querySelector('.site-head');
      expect(header).not.toBeNull();
      const links = [...header.querySelectorAll('a')].filter((link) =>
        (link.getAttribute('href') || '').startsWith(REPO)
      );
      expect(links).toHaveLength(1);
      const [link] = links;
      expect(link.getAttribute('href')).toBe(REPO);
      expect(link.querySelector('svg')).not.toBeNull();
      expect(link.querySelector('use').getAttribute('href')).toBe('./icons.svg#github');
      expect(link.getAttribute('aria-label')).toBe('study.builder on GitHub');
      expect(link.textContent.trim()).toBe('');
    });
  }

  it('has a github symbol in icons.svg', () => {
    expect(readFileSync(path.join(site, 'icons.svg'), 'utf8')).toContain('<symbol id="github"');
  });
});
