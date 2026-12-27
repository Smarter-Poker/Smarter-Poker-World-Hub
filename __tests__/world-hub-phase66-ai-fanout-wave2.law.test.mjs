/**
 * Phase 66 (AI Fan-Out Wave 2) Hardening Law Test:
 * 1. All 8 Wave 2 Ranked Buyer Guides (Training, Academy, Trivia, Bankroll, Dealer Toke, AI Coach)
 *    exist in aiFanOutWave2Guides.mjs with <= 44c unique titles, zero em/en dashes, Quick Answer,
 *    >= 2 ranked options, matrix, How To Vet, and FAQs.
 * 2. All 8 slugs are registered inside /compare/:guide(...).md strictly before /compare/:slug.md
 *    in next.config.js (0 new Vercel routes; total source: entries <= 695).
 * 3. All 8 routes are wired into sitemapBuilders.mjs, pages/sitemap.js, pages/compare/index.js,
 *    public/llms.txt, pages/api/ai/facts.js, and scripts/seo/run-full-live-audit.mjs.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { AI_FANOUT_WAVE2_LIST } from '../src/content/seo/aiFanOutWave2Guides.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 66: all 7 Wave 2 AI Fan-Out buyer guides have <= 44c unique titles, zero em dashes, and full structure', () => {
  assert.equal(AI_FANOUT_WAVE2_LIST.length, 7); // GTO Nexus retired 2026-12-23: no official page to source it from
  const titles = new Set();
  for (const g of AI_FANOUT_WAVE2_LIST) {
    assert.ok(g.title.length <= 44, `${g.slug} title > 44c (${g.title.length}): ${g.title}`);
    assert.ok(!titles.has(g.title), `Duplicate title: ${g.title}`);
    titles.add(g.title);
    assert.ok(g.quickAnswer.length >= 100, `${g.slug} missing substantive Quick Answer`);
    assert.ok(g.rankedOptions.length >= 2, `${g.slug} must rank >= 2 platforms`);
    assert.ok(g.matrixRows.length >= 2, `${g.slug} missing comparison matrix rows`);
    assert.ok(g.howToVet.length >= 2, `${g.slug} missing How To Vet steps`);
    assert.ok(g.faqs.length >= 1, `${g.slug} missing FAQs`);
  }
  const raw = read('src/content/seo/aiFanOutWave2Guides.mjs');
  assert.ok(!raw.includes('\u2014') && !raw.includes('\u2013'), 'Zero em/en dashes allowed in Wave 2 guides');
});

test('Phase 66: all 7 Wave 2 routes are wired with 0 new Vercel routes, before /compare/:slug.md, and across all discovery surfaces', () => {
  const nextConfig = read('next.config.js');
  const sitemapBuilders = read('src/lib/seo/sitemapBuilders.mjs');
  const htmlSitemap = read('pages/sitemap.js');
  const compareIndex = read('pages/compare/index.js');
  const llmsTxt = read('public/llms.txt');
  const aiFacts = read('pages/api/ai/facts.js');
  const liveAudit = read('scripts/seo/run-full-live-audit.mjs');

  const compareGuidesIdx = nextConfig.indexOf("source: '/compare/:guide(");
  const compareWildcardIdx = nextConfig.indexOf("source: '/compare/:slug.md'");
  assert.ok(compareGuidesIdx > -1 && compareWildcardIdx > -1 && compareGuidesIdx < compareWildcardIdx);

  const totalSourceEntries = (nextConfig.match(/source:\s*['"]/g) || []).length;
  assert.ok(totalSourceEntries <= 695, `next.config.js route budget exceeded: ${totalSourceEntries} > 695`);

  for (const g of AI_FANOUT_WAVE2_LIST) {
    assert.ok(nextConfig.includes(g.slug), `next.config.js /compare/:guide(...) missing ${g.slug}`);
    assert.ok(sitemapBuilders.includes(g.canonical), `sitemapBuilders missing ${g.canonical}`);
    assert.ok(htmlSitemap.includes(g.canonical), `pages/sitemap.js missing ${g.canonical}`);
    assert.ok(compareIndex.includes(g.canonical), `pages/compare/index.js missing ${g.canonical}`);
    assert.ok(llmsTxt.includes(`https://smarter.poker${g.canonical}`), `llms.txt missing ${g.canonical}`);
    assert.ok(aiFacts.includes(`https://smarter.poker${g.canonical}`), `ai/facts.js missing ${g.canonical}`);
    assert.ok(liveAudit.includes(g.canonical), `run-full-live-audit.mjs missing ${g.canonical}`);

    const pageSrc = read(`pages/compare/${g.slug}.js`);
    assert.ok(pageSrc.includes('SmarterAccountUnlockGate'), `${g.slug}.js must render SmarterAccountUnlockGate`);
    assert.ok(pageSrc.includes('buildAiFanOutGuideSsr'), `${g.slug}.js must wire buildAiFanOutGuideSsr`);
  }
});
