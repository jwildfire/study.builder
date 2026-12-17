// The tags a shared link to a page reads: its title, its description and the
// site's picture (site/share.png, drawn by `npm run share`). The build puts
// them in every page's head, from the page's own <title> and description,
// so a page is written once.

export const SITE = 'https://jwildfire.github.io/study.builder/';
export const IMAGE = {
  url: `${SITE}share.png`,
  width: 1200,
  height: 630,
  alt: 'study.builder: simulate a clinical trial in the browser. The Studies, Builder and Viewer icons.'
};

const quote = (text) => String(text).replace(/"/g, '&quot;');

/**
 * Put the link-share tags in a page's head.
 * @param {string} name The page's file name in site/, such as `index.html`.
 * @param {string} page The page's HTML.
 * @returns {string} The page with the tags at the end of its head.
 */
export function withShareTags(name, page) {
  const title = /<title>([^<]*)<\/title>/.exec(page);
  const description = /<meta\s+name="description"\s+content="([^"]*)"\s*\/?>/.exec(page);
  if (!title) throw new Error(`site/${name} has no <title>.`);
  if (!description) throw new Error(`site/${name} has no description.`);
  if (page.includes('property="og:')) throw new Error(`site/${name} already has og: tags.`);
  const url = name === 'index.html' ? SITE : `${SITE}${name}`;
  const tags = [
    ['property', 'og:type', 'website'],
    ['property', 'og:site_name', 'study.builder'],
    ['property', 'og:title', title[1].trim()],
    ['property', 'og:description', description[1]],
    ['property', 'og:url', url],
    ['property', 'og:image', IMAGE.url],
    ['property', 'og:image:width', String(IMAGE.width)],
    ['property', 'og:image:height', String(IMAGE.height)],
    ['property', 'og:image:alt', IMAGE.alt],
    ['name', 'twitter:card', 'summary_large_image']
  ]
    .map(([kind, key, value]) => `    <meta ${kind}="${key}" content="${quote(value)}" />\n`)
    .join('');
  return page.replace(/([ \t]*)<\/head>/, (_, indent) => `${tags}${indent}</head>`);
}
