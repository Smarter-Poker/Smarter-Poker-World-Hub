/**
 * LAW: the Smarter.Poker field guides live on smarter.poker, whole and linked.
 *
 * Why this exists (2026-12-17): 651 guides were written and published only on
 * GitHub, so smarter.poker/guides returned 404 and every ranking signal went to
 * github.com. pages/guides/[[...slug]].js now serves every guide statically.
 * This law keeps that true:
 *
 *  1. the copy in src/content/field-guides matches its SOURCE.json (no hand edits;
 *     edit in Smarter-Poker/Smarter-Poker, then run the sync);
 *  2. every guide file has exactly one route, and no two files share one;
 *  3. every link inside every guide resolves: a guide link to an existing
 *     guide, a site link to a site path. A broken link fails here, before
 *     merge, instead of becoming a dead link on the live site;
 *  4. every guide has a title and a description for search results;
 *  5. the sitemap is built from the same route list as the pages, and is in
 *     the sitemap index and robots.txt;
 *  6. every tool guide is linked from its calculator page through the one
 *     wiring point every /tools page renders (CitationBacklinkBox);
 *  7. the renderer never turns guide text into HTML.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// content.mjs reads from process.cwd(), as Next.js does at build; CI and the
// aggregator run from the repository root. No chdir: this file is imported by
// __tests__/_test-guards-exist.test.mjs and must not change shared state.
assert.equal(fs.realpathSync(process.cwd()), fs.realpathSync(ROOT), 'run from the repository root');
const { listGuideFiles, listGuideRoutes, loadGuide } = await import('../src/lib/guides/content.mjs');
const { parseGuideMarkdown, guideFileToRoute, guideRouteToFile } = await import('../src/lib/guides/markdown.mjs');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('the guides copy matches SOURCE.json', () => {
  const out = execFileSync('node', ['scripts/sync-guides-content.mjs', '--check'], { cwd: ROOT, encoding: 'utf8' });
  assert.match(out, /guides ok: \d+ files/);
});

test('the guides cost Vercel five files, not one per guide', () => {
  // Vercel Build Parity failed at 14,843 tracked files against a 14,000
  // budget when the guides shipped as 862 Markdown files (2026-12-17).
  const names = fs.readdirSync(path.join(ROOT, 'src', 'content', 'field-guides')).sort();
  assert.deepEqual(names, ['SOURCE.json', 'bundle.json', 'routes.json', 'screen-guides.json', 'tool-guides.json']);
});

test('no guide ships page data past the Next.js threshold', () => {
  // /guides/topics shipped 306 kB when the A-Z index was one page; it is now
  // one page per letter. Keep every guide's props under the 128 kB Next.js threshold.
  const big = listGuideFiles()
    .map((file) => { const g = loadGuide(file); delete g.broken; return [file, JSON.stringify(g).length]; })
    .filter(([, size]) => size > 128000);
  assert.deepEqual(big, []);
});

test('every guide file has exactly one route and every route returns its file', () => {
  const files = listGuideFiles();
  assert.ok(files.length >= 800, `expected the full guide set, found ${files.length}`);
  const known = new Set(files);
  const seen = new Map();
  for (const { file, route } of listGuideRoutes()) {
    assert.ok(route.startsWith('/guides'), route);
    assert.ok(!seen.has(route), `${file} and ${seen.get(route)} both map to ${route}`);
    seen.set(route, file);
    assert.equal(guideRouteToFile(route, known), file, `${route} does not load ${file}`);
  }
  assert.equal(guideFileToRoute('README.md'), '/guides');
  assert.equal(guideFileToRoute('tools/README.md'), '/guides/tools');
  assert.equal(guideFileToRoute('features/x/y.md'), '/guides/features/x/y');
});

test('every link inside every guide resolves, and every guide has a title and description', () => {
  const problems = [];
  for (const file of listGuideFiles()) {
    const guide = loadGuide(file);
    for (const target of guide.broken) problems.push(`${file}: broken link ${target}`);
    if (!guide.title || guide.title === file) problems.push(`${file}: no title`);
    if (!guide.description || guide.description.length < 40) problems.push(`${file}: no usable description`);
    if (guide.description.length > 165) problems.push(`${file}: description too long`);
    const walk = (nodes) => (nodes || []).forEach((n) => {
      if (n.t === 'link' && n.kind === 'site' && !n.href.startsWith('/')) problems.push(`${file}: site link ${n.href}`);
      if (n.t === 'link' && /\.md(#|$)/.test(n.href)) problems.push(`${file}: raw .md link ${n.href}`);
      walk(n.c);
    });
    for (const b of guide.blocks) {
      walk(b.c);
      (b.items || []).forEach(walk);
      (b.head || []).forEach(walk);
      (b.rows || []).forEach((row) => row.forEach(walk));
    }
  }
  assert.deepEqual(problems.slice(0, 20), [], `${problems.length} problems`);
});

test('the sitemap lists every guide and is announced', () => {
  const sitemap = read('pages/sitemap-guides.xml.js');
  // The sitemap renders per request: it must import its routes, never read
  // guide files by path (500 in production, 2026-12-17).
  assert.match(sitemap, /from '\.\.\/src\/content\/field-guides\/routes\.json'/);
  assert.doesNotMatch(sitemap, /lib\/guides\/content\.mjs|readFileSync|bundle\.json'/);
  const routes = JSON.parse(read('src/content/field-guides/routes.json')).map((r) => r.route);
  assert.deepEqual(routes, listGuideRoutes().map((r) => r.route), 'routes.json must list exactly the generated pages');
  assert.match(sitemap, /res\.setHeader\('Content-Type', 'text\/xml'\)/);
  assert.match(read('pages/sitemap_index.xml.js'), /'\/sitemap-guides\.xml'/);
  assert.match(read('public/robots.txt'), /^Sitemap: https:\/\/smarter\.poker\/sitemap-guides\.xml$/m);
  assert.match(read('public/llms.txt'), /https:\/\/smarter\.poker\/guides\b/);
  assert.match(read('pages/api/cron/seo-indexnow.js'), /sitemap-guides\.xml/, 'the scheduled IndexNow run must read the guides sitemap');
});

test('request-time code never reads guide files by path', () => {
  // Only getStaticPaths/getStaticProps (build time) may use content.mjs. Any
  // page or API route that runs per request and imports it would 500 in
  // production, as /sitemap-guides.xml did on 2026-12-17.
  const offenders = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      const rel = `${dir}/${entry.name}`;
      if (entry.isDirectory()) walk(rel);
      else if (/\.(js|jsx|mjs|ts|tsx)$/.test(entry.name)) {
        const src = read(rel);
        if (/lib\/guides\/content\.mjs/.test(src) && /getServerSideProps|export default (async )?function handler|export default async function/.test(src) && !/getStaticProps/.test(src)) offenders.push(rel);
      }
    }
  };
  walk('pages');
  assert.deepEqual(offenders, []);
});

test('the guides page is static, complete in the HTML and never renders HTML strings', () => {
  const page = read('pages/guides/[[...slug]].js');
  assert.match(page, /fallback: false/);
  assert.match(page, /getStaticProps/);
  assert.doesNotMatch(page, /dangerouslySetInnerHTML/);
  assert.doesNotMatch(read('src/lib/guides/markdown.mjs'), /innerHTML/);
  const blocks = parseGuideMarkdown('# T\n\nA <script>alert(1)</script> line with [x](https://example.com).', null);
  assert.equal(blocks[1].c[0].v.includes('<script>'), true, 'angle brackets stay text');
});

test('every tool guide is linked from its calculator page', async () => {
  const box = read('src/components/seo/CitationBacklinkBox.js');
  assert.match(box, /tool-guides\.json/);
  assert.match(box, /toolGuide && \(/);
  const tools = JSON.parse(read('src/content/field-guides/tool-guides.json'));
  const pages = fs.readdirSync(path.join(ROOT, 'pages', 'tools')).filter((f) => f.endsWith('.js')).map((f) => f.slice(0, -3));
  const missing = Object.keys(tools).filter((slug) => pages.includes(slug)).filter((slug) => {
    const src = read(`pages/tools/${slug}.js`);
    return !/<CitationBacklinkBox/.test(src) || !(new RegExp(`canonical(Url|Path)=("|\\{)`).test(src));
  });
  assert.deepEqual(missing, [], 'these tool pages cannot show their guide link');
});
