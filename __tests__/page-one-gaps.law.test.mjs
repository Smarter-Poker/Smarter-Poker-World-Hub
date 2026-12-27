/**
 * LAW: the researched questions stay true, sourced, visible and linked.
 *
 * Why this exists (2026-12-22): the toke tracker page sold a "Form 4070"
 * export two years after the IRS retired that form, and the tracker never had
 * a monthly statement. Nothing checked the claim. This law recomputes every
 * computed figure from its own arithmetic (not the module's), keeps the
 * retired form out of product claims, and fails when an entry is not rendered
 * or a cluster link has no page.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAGE_ONE_GAPS, pageOneGapsMarkdown } from '../src/content/seo/pageOneGaps/index.mjs';
import { PLO } from '../src/content/seo/pageOneGaps/poker-equity-calculators.mjs';
import { STAT } from '../src/content/seo/pageOneGaps/player-stats.mjs';
import { calculateEquity, makeCard } from '../src/lib/poker/pokerOddsEngine.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const answers = (id) => PAGE_ONE_GAPS[id].items.map((i) => i.answer).join('\n');

test('every entry has questions, answers, sources over https and a cluster', () => {
  const seen = new Set();
  for (const [id, entry] of Object.entries(PAGE_ONE_GAPS)) {
    assert.ok(entry.items.length >= 2, `${id} answers at least two questions`);
    assert.ok(entry.cluster.length >= 3, `${id} links at least three cluster pages`);
    for (const item of entry.items) {
      assert.match(item.question, /\?$/, `${id}: ${item.question}`);
      assert.ok(!seen.has(item.question), `duplicate question: ${item.question}`);
      seen.add(item.question);
      assert.doesNotMatch(item.question + item.answer, /[\u2013\u2014~]|undefined|NaN|\$\{/, `${id}: ${item.question}`);
      for (const s of item.sources || []) assert.match(s.href, /^https:\/\//);
    }
  }
});

test('no superlative the research disproved', () => {
  const all = JSON.stringify(PAGE_ONE_GAPS);
  assert.doesNotMatch(all, /(?<!One Of )The Only PLO|In The World|World's (First|Best)/i);
});

test('every entry is rendered on its own page', () => {
  const layout = read('src/components/features/FeatureLanderLayout.js');
  assert.match(layout, /<PageOneGaps entry=\{gaps\}/);
  assert.match(layout, /mainEntity: allFaqs\.map/);
  const direct = {
    freerolls: 'pages/freerolls.js',
    'poker-academy': 'pages/hub/training/academy/index.js',
    'poker-news': 'pages/hub/news.js',
    marketplace: 'pages/hub/diamond-store.js',
    'player-stats': 'pages/learn/hud-stats/index.js',
  };
  for (const [id, entry] of Object.entries(PAGE_ONE_GAPS)) {
    if (entry.route === `/features/${id}`) {
      const src = read(`pages/features/${id}.js`);
      assert.ok(src.includes(`/pageOneGaps/${id}.mjs`) && src.includes('gaps={gaps}'), `${id} passes its own entry`);
      assert.ok(src.includes(`canonical="/features/${id}"`), `${id} passes its canonical`);
    } else {
      assert.ok(direct[id], `${id} needs a page in this test`);
      const src = read(direct[id]);
      assert.ok(src.includes(`/pageOneGaps/${id}.mjs`) && src.includes('<PageOneGaps entry={pageOneGaps} />'), `${direct[id]} renders ${id}`);
    }
  }
});

// The first version imported every entry into every page and put the Poker
// Academy over its first-load budget (2026-12-23).
test('no page or component imports the index that carries every entry', () => {
  for (const dir of ['pages', 'src/components']) {
    for (const f of fs.readdirSync(path.join(ROOT, dir), { recursive: true }).filter((n) => /\.(js|jsx|tsx)$/.test(n))) {
      assert.doesNotMatch(read(path.join(dir, f)), /from '[^']*pageOneGaps(\/index\.mjs|\.mjs)?'/, `${dir}/${f}`);
    }
  }
});

test('every cluster link resolves to a page', async () => {
  const guides = new Set(JSON.parse(read('src/content/field-guides/routes.json')).map((r) => r.route));
  const { STATIC_PAGES } = await import('../src/lib/seo/sitemapBuilders.mjs');
  const listed = new Set(STATIC_PAGES.map((p) => p.path));
  const isFile = (r) => ['.js', '/index.js'].some((ext) => fs.existsSync(path.join(ROOT, 'pages', r.slice(1) + ext)));
  const contentHas = (dir, slug) => fs.readdirSync(path.join(ROOT, dir), { recursive: true })
    .filter((f) => /\.m?js$/.test(f)).some((f) => new RegExp(`['"]${slug}['"]`).test(read(path.join(dir, f))));
  for (const [id, entry] of Object.entries(PAGE_ONE_GAPS)) {
    for (const { href } of entry.cluster) {
      const [, area, slug] = href.split('/');
      const ok = guides.has(href) || isFile(href) || listed.has(href)
        || (['learn', 'compare', 'research', 'games'].includes(area) && contentHas(`src/content/${area}`, slug));
      assert.ok(ok, `${id} links ${href}, which has no page`);
    }
  }
});

test('the statistics margins are the binomial 95% interval', () => {
  const m = (p, n) => (1.96 * Math.sqrt((p * (1 - p)) / n) * 100).toFixed(1);
  assert.deepEqual({ ...STAT }, { v50: m(0.25, 50), v100: m(0.25, 100), v500: m(0.25, 500), v1000: m(0.25, 1000), t100: m(0.08, 100) });
});

test('the preflop, river, rake and clock examples are right', () => {
  const need = (call, pot) => ((100 * call) / (pot + call)).toFixed(1);
  assert.ok(answers('preflop-charts-matrix').includes(`${need(2.5 - 1, 2.5 + 0.5 + 1)}%`));
  assert.ok(answers('preflop-charts-matrix').includes(`${need(5 - 1, 5 + 0.5 + 1)}%`));
  assert.ok(answers('poker-training-games').includes(`${need(1, 2)}%`));
  assert.equal((0.85 * 1 - 0.15 * 2).toFixed(2), '0.55');
  assert.ok(answers('poker-training-games').includes('0.55 Pots'));
  assert.equal(3 / 0.05, 60);
  assert.ok(answers('private-poker-clubs').includes('60 Big Blinds'));
  assert.equal((40 * 10000) / 20, 20000);
  assert.ok(answers('club-commander').includes('20,000 Big Blind'));
});

test('the Omaha equities match the site\'s own engine', () => {
  const R = { T: '10' };
  const S = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' };
  const hand = (t) => t.match(/../g).map((c) => makeCard(R[c[0]] || c[0], S[c[1]]));
  const eq = (game, a, b) => {
    const out = calculateEquity({ game, hands: [hand(a), hand(b)], iterations: 12000 });
    const first = (Array.isArray(out) ? out : out.results || out.equities || out.players)[0];
    return typeof first === 'number' ? first : Number(first.equity);
  };
  // 12,000 deals: four standard errors is about 1.9 points.
  assert.ok(Math.abs(eq('plo4', 'AsAh7c2d', 'JdTd9c8c') - PLO.bare4) < 1.9);
  assert.ok(Math.abs(eq('plo5', 'AsAh7c2d3h', 'QhJdTd9c8c') - PLO.bare5) < 1.9);
  assert.ok(Math.abs(eq('plo6', 'AsAh7c2d3h4c', 'QhJdTd9c8s6c') - PLO.bare6) < 1.9);
});

test('no page sells the retired Form 4070 as a product feature', () => {
  for (const rel of ['pages/features/poker-dealer-toke-tracker.js', 'src/lib/seo/markdownIngestion.mjs', 'pages/compare/decision-matrix.js']) {
    for (const line of read(rel).split('\n').filter((l) => l.includes('4070'))) {
      assert.match(line, /Retired Form 4070/, `${rel}: ${line.trim().slice(0, 120)}`);
    }
  }
});

test('the plain-text twins carry the same questions', async () => {
  const { renderTokeTrackerMarkdown } = await import('../src/lib/seo/markdownIngestion.mjs');
  const md = renderTokeTrackerMarkdown();
  for (const item of PAGE_ONE_GAPS['poker-dealer-toke-tracker'].items) assert.ok(md.includes(item.question));
  assert.deepEqual(pageOneGapsMarkdown('/nope'), []);
});

test('the store shows its questions on every tab, outside the shell the Diamonds tab hides', () => {
  // 2026-12-23: the section shipped inside .contentShell, which is display: none
  // on the default Diamonds tab, so it was in the HTML and no visitor saw it.
  const page = fs.readFileSync(path.join(ROOT, 'pages/hub/diamond-store.js'), 'utf8');
  const at = page.indexOf('<PageOneGaps');
  const footer = page.indexOf("{activeTab !== 'diamonds' && activeTab !== 'vip' && marketplaceCommerceFooter}");
  assert.ok(footer > 0 && at > footer, 'rendered after the content shell closes');
  assert.ok(at < page.indexOf('</main>', footer), 'and still inside the page');
  assert.equal(page.split('<PageOneGaps').length, 2, 'once');
});
