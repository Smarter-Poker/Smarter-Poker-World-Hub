/**
 * THE LIVE SEO CONTRACT IS CHECKED AGAINST PRODUCTION AFTER EVERY DEPLOYMENT.
 *
 * Discoverability phase 3 (2026-09-17). The other SEO tests here read source
 * files; scripts/ci/check-live-seo-contract.mjs reads the deployed site from
 * .github/workflows/live-seo-contract.yml on every successful Production
 * deployment_status. These pin the parsers it relies on and the wiring.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  hasNumericKeys,
  indexability,
  inspectHead,
  ldTypes,
  parseRobots,
  parseSitemapLocs,
} from '../scripts/ci/check-live-seo-contract.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

const HEAD = `<head><title data-next-head="">Club Commander | Smarter.Poker</title>
<meta name="description" content="Find Live Poker Rooms Near You, Join Waitlists Remotely." data-next-head=""/>
<meta name="robots" content="index, follow, max-image-preview:large" data-next-head=""/>
<link rel="canonical" href="https://smarter.poker/hub/commander" data-next-head=""/>
<meta property="og:image" content="https://smarter.poker/images/og-card.jpg" data-next-head=""/>
<script type="application/ld+json" data-next-head="">{"@context":"https://schema.org","@graph":[{"@type":"SoftwareApplication"},{"@type":"BreadcrumbList"}]}</script></head>`;

test('inspectHead reads a Next.js head with data-next-head attributes', () => {
  const h = inspectHead(HEAD);
  assert.equal(h.title, 'Club Commander | Smarter.Poker');
  assert.match(h.robots, /^index, follow/);
  assert.equal(h.canonical, 'https://smarter.poker/hub/commander');
  assert.equal(h.ogImage, 'https://smarter.poker/images/og-card.jpg');
  assert.deepEqual(ldTypes(h.ld), ['SoftwareApplication', 'BreadcrumbList']);
  assert.equal(hasNumericKeys(h.ld), false);
});

test('the numeric-keys JSON-LD of the #1822 bug is detected', () => {
  assert.equal(hasNumericKeys({ '@context': 'https://schema.org', 0: { '@type': 'Organization' } }), true);
});

test('parseRobots collects sitemaps and disallows; parseSitemapLocs lists every loc', () => {
  const r = parseRobots('User-agent: *\nDisallow: /api/\n# c\nSitemap: https://a/sitemap.xml\nSitemap: https://a/b/sitemap.xml\n');
  assert.deepEqual(r.sitemaps, ['https://a/sitemap.xml', 'https://a/b/sitemap.xml']);
  assert.ok(r.disallow.has('/api/'));
  assert.deepEqual(parseSitemapLocs('<urlset><url><loc> https://a/ </loc></url></urlset>'), ['https://a/']);
});

test('the workflow runs on a successful Production deployment and checks out the deployed commit', () => {
  const wf = read('.github/workflows/live-seo-contract.yml');
  assert.match(wf, /deployment_status:/);
  assert.match(wf, /github\.event\.deployment_status\.state == 'success'/);
  assert.match(wf, /contains\(github\.event\.deployment_status\.environment, 'Production'\)/);
  assert.match(wf, /ref: \$\{\{ github\.event\.deployment\.sha \|\| github\.sha \}\}/);
  assert.match(wf, /node scripts\/ci\/check-live-seo-contract\.mjs --sha/);
  assert.ok(!/schedule:/.test(wf), 'no cron: cron governance');
});

// A SITEMAP URL MUST BE INDEXABLE, NOT MERELY REACHABLE (2026-09-18).
// The sample loop used to assert HTTP 200 only, so a page that loaded and
// then told crawlers not to index it passed this gate — the defect #1885
// fixed in production, caught there by a source test and not by this live
// one. These pin the live rule and the failure text that names the cause.

test('indexability refuses a sitemap page that loads and then says noindex', () => {
  assert.deepEqual(
    indexability({ status: 200, headerRobots: null, html: '<meta name="robots" content="index, follow, max-image-preview:large"/>' }),
    { indexable: true, reason: null }
  );
  // The header wins even when the body never parses: Googlebot reads it first.
  assert.deepEqual(indexability({ status: 200, headerRobots: 'noindex, nofollow', html: '' }), {
    indexable: false,
    reason: 'X-Robots-Tag: noindex, nofollow',
  });
  assert.deepEqual(
    indexability({ status: 200, headerRobots: null, html: '<meta name="robots" content="noindex, nofollow"/>' }),
    { indexable: false, reason: 'robots meta: noindex, nofollow' }
  );
  // A page with no robots directive at all is indexable by default.
  assert.deepEqual(indexability({ status: 200, headerRobots: null, html: '<html><body>words</body></html>' }), {
    indexable: true,
    reason: null,
  });
  // A non-200 keeps its own reason rather than being reported as a robots problem.
  assert.deepEqual(indexability({ status: 404, headerRobots: null, html: '' }), {
    indexable: false,
    reason: 'HTTP 404',
  });
  assert.deepEqual(indexability({ status: 308, headerRobots: null, html: '' }), {
    indexable: false,
    reason: 'HTTP 308',
  });
});

test('the sitemap sample applies indexability, not just HTTP 200', () => {
  const src = fs.readFileSync(path.join(ROOT, 'scripts/ci/check-live-seo-contract.mjs'), 'utf8');
  const sample = src.slice(src.indexOf('const sample ='));
  assert.match(sample, /indexability\(\{/, 'the sample loop must run the indexability check');
  assert.match(sample, /headerRobots: r\.headers\.get\('x-robots-tag'\)/);
  assert.match(sample, /listed in the sitemap but not indexable/, 'the failure must name the cause');
  // Intent, not punctuation: the summary counts the unindexable URLs.
  assert.match(sample, /\$\{unindexable\} not indexable/, 'the summary line must report how many were not indexable');
});

// ── INTERNAL LINKS (2026-09-22) ──────────────────────────────────────────
// Search Console mailed "Page with redirect" and "Not found (404)" as new
// reasons. The sitemap was clean; 225 series pages linked /hub/poker-near-me,
// which answers 307 to the lobby. The contract now reads the links too.
import {
  internalLinks as __internalLinks,
  linkVerdict as __linkVerdict,
  disallowedFor as __disallowedFor,
  DELIBERATE_REDIRECTS as __DELIBERATE,
} from '../scripts/ci/check-live-seo-contract.mjs';

test('a link to a redirect fails the contract and names the destination', () => {
  const v = __linkVerdict({ path: '/hub/poker-near-me', status: 307, location: '/hub/poker-near-me/lobby' });
  assert.match(v, /redirects \(307\) to \/hub\/poker-near-me\/lobby/);
  assert.equal(__linkVerdict({ path: '/x', status: 404 }).includes('404'), true);
  assert.equal(__linkVerdict({ path: '/x', status: 503 }), 'answers HTTP 503');
  assert.equal(__linkVerdict({ path: '/x', status: 200 }), 'ok');
});

test('every deliberate redirect carries its reason, and there are few', () => {
  assert.ok(__DELIBERATE.size <= 3, 'an exemption list that grows is a gate that stopped gating');
  for (const [path, reason] of __DELIBERATE) {
    assert.match(path, /^\//);
    assert.ok(reason.length > 20, `${path} needs a real reason`);
  }
  assert.equal(__linkVerdict({ path: '/hub/trivia/pvp', status: 307 }), 'deliberate');
});

test('links are read from markup, not from scripts, and stay on this site', () => {
  const html =
    '<a href="/a#frag">a</a><a href="https://smarter.poker/b?x=1&amp;y=2">b</a>' +
    '<a href="https://elsewhere.example/">e</a><a href="mailto:x@y.z">m</a>' +
    '<script>var t = "<a href=\\"/inside-a-script\\">";</script>';
  assert.deepEqual(__internalLinks(html, 'https://smarter.poker/'), [
    'https://smarter.poker/a',
    'https://smarter.poker/b?x=1&y=2',
  ]);
});

test('robots matching follows Google: prefix, * and a trailing $', () => {
  const rules = new Set(['/hub/messenger', '/*?compose=', '/exact$']);
  assert.equal(__disallowedFor('/hub/messenger/abc', rules), true);
  assert.equal(__disallowedFor('/hub/social-media?compose=1', rules), true);
  assert.equal(__disallowedFor('/exact', rules), true);
  assert.equal(__disallowedFor('/exactly', rules), false);
  assert.equal(__disallowedFor('/hub/news', rules), false);
});

test('the series page links Poker Near Me where it lives, not where it redirects from', () => {
  const src = read('pages/hub/series/[id].js');
  assert.doesNotMatch(src, /href="\/hub\/poker-near-me"/);
  assert.doesNotMatch(src, /'\/hub\/poker-near-me\?q='/);
  assert.match(src, /href="\/hub\/poker-near-me\/lobby"/);
});

test('after every Production deploy, Preflop Charts is rendered and held to its fonts', async () => {
  const wf = read('.github/workflows/live-seo-contract.yml');
  const job = wf.slice(wf.indexOf('  preflop-fonts:'));
  assert.ok(job.length > 100, 'the preflop-fonts job exists');
  assert.match(job, /deployment_status\.state == 'success'/);
  assert.match(job, /contains\(github\.event\.deployment_status\.environment, 'Production'\)/);
  assert.match(job, /node scripts\/ci\/check-live-preflop-fonts\.mjs --sha/);
  assert.match(job, /packages\['node_modules\/playwright'\]\.version/, 'Playwright at the locked version');
  // One copy: installed outside the checkout and loaded from there.
  assert.match(job, /cd "\$RUNNER_TEMP\/pw"/);
  assert.match(job, /\.\/node_modules\/\.bin\/playwright install/);
  assert.match(job, /PLAYWRIGHT_DIR: \$\{\{ runner\.temp \}\}\/pw/);
  const { fontViolation, PREFLOP_PAGES } = await import('../scripts/ci/check-live-preflop-fonts.mjs');
  assert.deepEqual(PREFLOP_PAGES, [
    '/hub/preflop-charts',
    '/hub/preflop-charts/stats',
    '/hub/preflop-charts/achievements',
    '/hub/preflop-charts/leaderboard',
    '/hub/preflop-charts/tutorial',
  ]);
  assert.equal(fontViolation('Orbitron, sans-serif'), 'Orbitron');
  assert.equal(fontViolation('"Times New Roman"'), 'serif (Times New Roman)');
  assert.equal(fontViolation('serif'), 'serif (serif)');
  assert.equal(fontViolation('Rajdhani, "Rajdhani Fallback", "Arial Narrow", sans-serif'), null);
  assert.equal(fontViolation('Inter, -apple-system, system-ui, sans-serif'), null);
});

// 2026-12-28. A dispatcher deployment (#4974) is also called Production. It started this check
// eleven minutes before Vercel had finished, both jobs timed out, and it cancelled a real run.
test('a live check starts for a finished Vercel release and for no other deployment', () => {
  const dir = new URL('../.github/workflows/', import.meta.url);
  const listening = readdirSync(dir).filter((name) => /^ {2}deployment_status:/m.test(readFileSync(new URL(name, dir), 'utf8')));
  assert.ok(listening.length >= 5, 'the workflows were read');
  for (const name of listening) {
    const wf = readFileSync(new URL(name, dir), 'utf8');
    const production = wf.match(/contains\(github\.event\.deployment_status\.environment, 'Production'\)/g) || [];
    // Either wording: the address is Vercel's, or there is an address at all (a dispatcher run has none).
    const vercel = wf.match(/contains\(github\.event\.deployment_status\.environment, 'Production'\)(?: &&)?\s+(?:&& )?(?:contains\()?github\.event\.deployment_status\.environment_url(?:, '\.vercel\.app'\)| != '')/g) || [];
    assert.equal(vercel.length, production.length, name);
    if (production.length && /cancel-in-progress: true/.test(wf)) assert.match(wf, /&& 'live' \|\| github\.run_id/, `${name}: a skipped run cancels nothing`);
  }
});
