// The tags a shared link to each page reads, and the picture they name.

import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { IMAGE, SITE, withShareTags } from '../scripts/share.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pages = readdirSync(path.join(root, 'site')).filter((name) => name.endsWith('.html'));
const tag = (page, kind, key) => {
  const found = new RegExp(`<meta ${kind}="${key}" content="([^"]*)" />`).exec(page);
  return found ? found[1] : null;
};

describe('the link-share tags', () => {
  it('are in the head of every page, with full addresses', () => {
    expect(pages.length).toBeGreaterThan(5);
    for (const name of pages) {
      const page = withShareTags(name, readFileSync(path.join(root, 'site', name), 'utf8'));
      const head = page.slice(0, page.indexOf('</head>'));
      expect(head, name).toMatch(/<meta\s+name="description"\s+content="[^"]+"/);
      expect(tag(head, 'property', 'og:type')).toBe('website');
      expect(tag(head, 'property', 'og:site_name')).toBe('study.builder');
      expect(tag(head, 'property', 'og:title')).toBe(/<title>([^<]*)<\/title>/.exec(page)[1]);
      expect(tag(head, 'property', 'og:description')).toBeTruthy();
      expect(tag(head, 'property', 'og:url')).toBe(name === 'index.html' ? SITE : `${SITE}${name}`);
      expect(tag(head, 'property', 'og:image')).toBe(
        'https://jwildfire.github.io/study.builder/share.png'
      );
      expect(tag(head, 'property', 'og:image:width')).toBe('1200');
      expect(tag(head, 'property', 'og:image:height')).toBe('630');
      expect(tag(head, 'property', 'og:image:alt')).toBe(IMAGE.alt);
      expect(tag(head, 'name', 'twitter:card')).toBe('summary_large_image');
    }
  });

  it('name a 1200 by 630 PNG under 1 MB at the site root', () => {
    const file = path.join(root, 'site/share.png');
    const bytes = readFileSync(file);
    expect(bytes.subarray(1, 4).toString('latin1')).toBe('PNG');
    expect(bytes.readUInt32BE(16)).toBe(1200);
    expect(bytes.readUInt32BE(20)).toBe(630);
    expect(statSync(file).size).toBeLessThan(1024 * 1024);
  });
});
