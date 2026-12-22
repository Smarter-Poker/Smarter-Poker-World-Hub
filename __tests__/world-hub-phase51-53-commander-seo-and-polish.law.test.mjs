import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { COMMANDER_HUB } from '../src/content/commander/hubMeta.mjs';
import { COMMANDER_PAGES } from '../src/content/commander/seoCatalog.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 51 Law: Word-boundary city guide title trim, preflop-ranges ?embed=true chromeless mode, and Daily Spot X/Reddit share buttons', () => {
  const cityGuide = read('pages/poker-rooms/guides/[city].js');
  assert.match(cityGuide, /short\.slice\(0,\s*52\)\.replace\(\/\\s\+\\S\*\$\/,\s*''\)\.trim\(\)/);

  const preflop = read('pages/tools/preflop-ranges.js');
  // 2026-12-18: every page reads the flag through the one shared reader, which
  // accepts both ?embed=1 and ?embed=true (embed-mode-has-one-reader.law).
  assert.match(preflop, /const isEmbed = isEmbedQuery\(query\?\.embed\)/);
  assert.match(preflop, /isEmbed \? null :/);

  const spot = read('pages/daily-spot.js');
  assert.match(spot, /data-testid="daily-spot-share-x-link"/);
  assert.match(spot, /data-testid="daily-spot-share-reddit-link"/);
});

test('Phase 52 Law: Long-tail daily tournament hubs (tonight, plo, guaranteed, seniors) ship SSR + Vary: Accept + .md rewrites + sitemap + llms.txt', () => {
  const hubComp = read('src/components/seo/DailyTournamentFilterHubPage.jsx');
  const varyMatches = hubComp.match(/res\.setHeader\('Vary',\s*'Accept'\)/g) || [];
  assert.equal(varyMatches.length, 2, 'DailyTournamentFilterHubPage must set Vary: Accept on both Markdown and HTML branches');
  assert.match(hubComp, /<main id="main-content"/);

  const sitemap = read('src/lib/seo/sitemapBuilders.mjs');
  const nextCfg = read('next.config.js');
  const llms = read('public/llms.txt');
  const llmsFull = read('public/llms-full.txt');

  for (const slug of ['tonight', 'plo', 'guaranteed', 'seniors']) {
    const routeSrc = read(`pages/daily-tournaments/${slug}.js`);
    assert.match(routeSrc, new RegExp(`buildDailyTournamentFilterProps\\('${slug}'`));
    assert.ok(sitemap.includes(`'/daily-tournaments/${slug}'`), `sitemap must include /daily-tournaments/${slug}`);
    assert.ok(
      nextCfg.includes(`'/daily-tournaments/${slug}.md'`) ||
        (nextCfg.includes("'/daily-tournaments/:filter(") && nextCfg.includes(slug)),
      `next.config.js must rewrite /daily-tournaments/${slug}.md`
    );
    assert.ok(llms.includes(`/daily-tournaments/${slug}`), `llms.txt must include /daily-tournaments/${slug}`);
    assert.ok(llmsFull.includes(`/daily-tournaments/${slug}`), `llms-full.txt must include /daily-tournaments/${slug}`);
  }
});

test('Phase 53 Law: Club Commander SEO/AEO/GEO/Backlink suite ships flagship hub + 7 sub-pages, <=54c titles, zero em dashes, .md rewrites, sitemap, llms.txt & /api/ai/facts', () => {
  assert.ok(COMMANDER_HUB.title.length <= 54, `Hub title must be <= 54c, got ${COMMANDER_HUB.title.length}`);
  assert.ok(COMMANDER_HUB.description.length <= 165, `Hub description must be <= 165c`);
  assert.ok(!/[\u2014\u2013]/.test(JSON.stringify(COMMANDER_HUB)), 'Zero em/en dashes in COMMANDER_HUB');
  assert.ok(COMMANDER_PAGES.length >= 9, 'Club Commander must have at least 9 sub-pages (5 features, 3 comparisons, 1 embeds)');

  for (const p of COMMANDER_PAGES) {
    assert.ok(p.title.length <= 54, `${p.slug} title must be <= 54c, got ${p.title.length}`);
    assert.ok(!/[\u2014\u2013]/.test(JSON.stringify(p)), `Zero em/en dashes in ${p.slug}`);
  }

  const indexSrc = read('pages/club-commander/index.js');
  const slugSrc = read('pages/club-commander/[slug].js');
  assert.match(indexSrc, /'@type': 'SoftwareApplication'/);
  assert.match(indexSrc, /res\.setHeader\('Vary',\s*'Accept'\)/);
  assert.match(slugSrc, /'@type': 'SoftwareApplication'/);
  assert.match(slugSrc, /res\.setHeader\('Vary',\s*'Accept'\)/);

  const sitemap = read('src/lib/seo/sitemapBuilders.mjs');
  const nextCfg = read('next.config.js');
  const llms = read('public/llms.txt');
  const facts = read('pages/api/ai/facts.js');

  assert.ok(sitemap.includes("'/club-commander'"));
  assert.ok(sitemap.includes("'/club-commander/vs-bravo-poker-live'"));
  assert.ok(sitemap.includes("'/club-commander/vs-pokeratlas-tablecaptain'"));
  assert.ok(nextCfg.includes("'/club-commander.md'"));
  assert.ok(nextCfg.includes("'/club-commander/:slug.md'"));
  assert.ok(llms.includes('https://smarter.poker/club-commander'));
  assert.match(facts, /clubCommander:\s*\{/);
});
