/* ═══════════════════════════════════════════════════════════════════════════
   Guides content: reads src/content/field-guides at build time.

   Server only (getStaticPaths / getStaticProps / sitemap). Every guide file
   becomes one statically generated page under /guides, so the HTML is in the
   first response for search engines and AI crawlers. The source of truth is
   the Smarter-Poker/Smarter-Poker repository; SOURCE.json records the commit
   the copy was taken from (scripts/sync-guides-content.mjs).
   ═══════════════════════════════════════════════════════════════════════════ */

import fs from 'node:fs';
import path from 'node:path';
import {
  GUIDES_BASE,
  guideFileToRoute,
  inlineText,
  parseGuideMarkdown,
} from './markdown.mjs';

export const GUIDES_CONTENT_DIR = path.join(process.cwd(), 'src', 'content', 'field-guides');

// One bundle.json ({ "<path>.md": "<markdown>" }) rather than one file per
// guide: Vercel uploads every tracked file and the project is near its file
// ceiling (see scripts/sync-guides-content.mjs).
let cachedBundle = null;
function bundle() {
  if (!cachedBundle) cachedBundle = JSON.parse(fs.readFileSync(path.join(GUIDES_CONTENT_DIR, 'bundle.json'), 'utf8'));
  return cachedBundle;
}
const readGuideText = (file) => bundle()[file];

let cachedFiles = null;
export function listGuideFiles() {
  if (!cachedFiles) cachedFiles = Object.keys(bundle()).filter((f) => f.endsWith('.md')).sort();
  return cachedFiles;
}

export function guideSource() {
  try {
    return JSON.parse(fs.readFileSync(path.join(GUIDES_CONTENT_DIR, 'SOURCE.json'), 'utf8'));
  } catch {
    return null;
  }
}

const SECTION_LABELS = {
  articles: 'Practical questions',
  tools: 'Poker tool articles',
  features: 'Feature articles',
  manual: 'Player and organizer manual',
  research: 'Research',
  es: 'Español',
};

function isNavParagraph(block) {
  if (block.t !== 'p') return false;
  const meaningful = block.c.filter((n) => !(n.t === 'text' && /^[\s·|]*$/.test(n.v)));
  return meaningful.length > 0 && meaningful.every((n) => n.t === 'link');
}

function clamp(text, max = 158) {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 3);
  const stop = cut.lastIndexOf('. ');
  if (stop >= 90) return cut.slice(0, stop + 1);
  return `${cut.replace(/\s+\S*$/, '')}...`;
}

/** Load one guide file into page props. Returns broken links alongside. */
export function loadGuide(file) {
  const files = listGuideFiles();
  const knownFiles = new Set(files);
  const raw = readGuideText(file);
  const broken = [];
  const blocks = parseGuideMarkdown(raw, { file, knownFiles, broken });

  const h1Index = blocks.findIndex((b) => b.t === 'h' && b.level === 1);
  const title = h1Index >= 0 ? inlineText(blocks[h1Index].c).trim() : file;
  const body = blocks.filter((_, idx) => idx !== h1Index);
  const firstProse = body.find((b) => b.t === 'p' && !isNavParagraph(b));
  // An index page can be all links. Then the description names what it lists,
  // so no guide goes to search results with its title as its only summary.
  const firstList = body.find((b) => b.t === 'ul' || b.t === 'ol');
  const listSummary = firstList
    ? `${title}: ${firstList.items.slice(0, 6).map((item) => inlineText(item).replace(/\s+·.*$/, '')).join(', ')}.`
    : title;
  const description = clamp(firstProse ? inlineText(firstProse.c) : listSummary);

  const route = guideFileToRoute(file);
  const segments = route.replace(/^\/guides\/?/, '').split('/').filter(Boolean);
  const crumbs = [{ name: 'Guides', href: GUIDES_BASE }];
  for (let k = 0; k < segments.length - 1; k += 1) {
    const href = `${GUIDES_BASE}/${segments.slice(0, k + 1).join('/')}`;
    // A section is either a folder with a README.md or a page with the same
    // name as the folder (topics.md for topics/a.md).
    const base = segments.slice(0, k + 1).join('/');
    const indexFile = [`${base}/README.md`, `${base}.md`].find((f) => knownFiles.has(f)) || null;
    let name = SECTION_LABELS[segments[k]] || segments[k];
    if (indexFile && !SECTION_LABELS[segments[k]]) {
      const head = readGuideText(indexFile).split('\n')[0].replace(/^#\s+/, '');
      name = head.replace(/: individual articles$/, '');
    }
    crumbs.push({ name, href: indexFile ? href : null });
  }

  const lang = file.startsWith('es/') ? 'es' : 'en';
  let alternate = null;
  if (lang === 'es' && knownFiles.has(file.slice(3))) alternate = { lang: 'en', href: guideFileToRoute(file.slice(3)) };
  if (lang === 'en' && knownFiles.has(`es/${file}`)) alternate = { lang: 'es', href: guideFileToRoute(`es/${file}`) };

  return {
    file,
    route,
    title,
    description,
    blocks: body,
    crumbs,
    lang,
    alternate,
    broken,
  };
}

/** Every route with its file, for getStaticPaths, the sitemap and the law test. */
export function listGuideRoutes() {
  return listGuideFiles().map((file) => ({ file, route: guideFileToRoute(file) }));
}

/** The tool slug a /tools/<slug> page should link to, if its guide exists. */
export function guideRouteForTool(slug) {
  const file = `tools/${slug}.md`;
  return listGuideFiles().includes(file) ? guideFileToRoute(file) : null;
}
