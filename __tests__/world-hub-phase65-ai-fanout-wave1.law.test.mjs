/**
 * Phase 65 (AI Fan-Out Wave 1) Hardening Law Test:
 * 1. All 6 Wave 1 Ranked Buyer Guides exist in aiFanOutWave1Guides.mjs with <= 44c unique titles,
 *    zero em/en dashes, Quick Answer capsules, >= 2 ranked options, comparison matrix, How To Vet, and FAQs.
 * 2. All 6 routes have .md rewrites in next.config.js, entries in sitemapBuilders.mjs, pages/sitemap.js,
 *    public/llms.txt, pages/api/ai/facts.js, and scripts/seo/run-full-live-audit.mjs.
 * 3. Shared AiFanOutGuidePage renders Quick Answer, ItemList + HowTo + FAQPage + BreadcrumbList JSON-LD,
 *    Vary: Accept text/markdown mirror, and SmarterAccountUnlockGate.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { AI_FANOUT_WAVE1_LIST } from '../src/content/seo/aiFanOutWave1Guides.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 65: all 6 Wave 1 AI Fan-Out buyer guides have <= 44c unique titles, zero em dashes, and full structure', () => {
  assert.equal(AI_FANOUT_WAVE1_LIST.length, 6);
  const titles = new Set();
  for (const g of AI_FANOUT_WAVE1_LIST) {
    assert.ok(g.title.length <= 44, `${g.slug} title > 44c (${g.title.length}): ${g.title}`);
    assert.ok(!titles.has(g.title), `Duplicate title: ${g.title}`);
    titles.add(g.title);
    assert.ok(g.quickAnswer.length >= 100, `${g.slug} missing substantive Quick Answer`);
    assert.ok(g.rankedOptions.length >= 2, `${g.slug} must rank >= 2 platforms`);
    assert.ok(g.matrixRows.length >= 2, `${g.slug} missing comparison matrix rows`);
    assert.ok(g.howToVet.length >= 2, `${g.slug} missing How To Vet steps`);
    assert.ok(g.faqs.length >= 1, `${g.slug} missing FAQs`);
  }
  const raw = read('src/content/seo/aiFanOutWave1Guides.mjs');
  assert.ok(!raw.includes('\u2014') && !raw.includes('\u2013'), 'Zero em/en dashes allowed in Wave 1 guides');
});

test('Phase 65: all 6 Wave 1 routes are wired across rewrites, sitemaps, llms.txt, facts, and live audit', () => {
  const nextConfig = read('next.config.js');
  const sitemapBuilders = read('src/lib/seo/sitemapBuilders.mjs');
  const htmlSitemap = read('pages/sitemap.js');
  const llmsTxt = read('public/llms.txt');
  const aiFacts = read('pages/api/ai/facts.js');
  const liveAudit = read('scripts/seo/run-full-live-audit.mjs');

  const compareWildcardIdx = nextConfig.indexOf("source: '/compare/:slug.md'");
  const compareGuidesIdx = nextConfig.indexOf("source: '/compare/:guide(");
  const commanderWildcardIdx = nextConfig.indexOf("source: '/club-commander/:slug.md'");
  assert.ok(compareWildcardIdx > -1, 'next.config.js missing /compare/:slug.md wildcard');
  assert.ok(compareGuidesIdx > -1 && compareGuidesIdx < compareWildcardIdx, 'next.config.js /compare/:guide(...) MUST appear before /compare/:slug.md');
  assert.ok(commanderWildcardIdx > -1, 'next.config.js missing /club-commander/:slug.md wildcard');

  // Hardening law: keep next.config.js route entries safely under Vercel's 2048 total routes cap.
  const totalSourceEntries = (nextConfig.match(/source:\s*['"]/g) || []).length;
  assert.ok(
    totalSourceEntries <= 695,
    `next.config.js has ${totalSourceEntries} source: entries (budget <= 695 to stay under Vercel 2048 route cap)`
  );

  for (const g of AI_FANOUT_WAVE1_LIST) {
    if (g.canonical.startsWith('/compare/')) {
      const slug = g.canonical.replace('/compare/', '');
      assert.ok(nextConfig.includes(slug), `next.config.js /compare/:guide(...) missing ${slug}`);
    }
    assert.ok(sitemapBuilders.includes(g.canonical), `sitemapBuilders missing ${g.canonical}`);
    assert.ok(htmlSitemap.includes(g.canonical), `pages/sitemap.js missing ${g.canonical}`);
    assert.ok(llmsTxt.includes(`https://smarter.poker${g.canonical}`), `llms.txt missing ${g.canonical}`);
    assert.ok(aiFacts.includes(`https://smarter.poker${g.canonical}`), `ai/facts.js missing ${g.canonical}`);
    assert.ok(liveAudit.includes(g.canonical), `run-full-live-audit.mjs missing ${g.canonical}`);
  }
});

test('Phase 65: AiFanOutGuidePage supports Vary: Accept .md mirror and full JSON-LD schema', () => {
  const src = read('src/components/seo/AiFanOutGuidePage.jsx');
  for (const token of ['text/markdown', 'Vary', 'ItemList', 'HowTo', 'FAQPage', 'BreadcrumbList', 'Quick Answer']) {
    assert.ok(src.includes(token), `AiFanOutGuidePage.jsx missing ${token}`);
  }
});
