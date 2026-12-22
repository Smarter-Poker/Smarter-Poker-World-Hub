import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 57 Club Commander Link-Magnet & Global Fortress: 2027 Benchmark, Printable Payout Structures, International Hub, .md rewrites, sitemaps, llms.txt & /api/ai/facts', () => {
  const routes = [
    { file: 'pages/club-commander/2027-cardroom-benchmark.js', path: '/club-commander/2027-cardroom-benchmark', schema: "'@type': 'Report'" },
    { file: 'pages/club-commander/payout-structures.js', path: '/club-commander/payout-structures', schema: "'@type': 'WebApplication'" },
    { file: 'pages/club-commander/international.js', path: '/club-commander/international', schema: "'@type': 'SoftwareApplication'" },
  ];

  const nextCfg = read('next.config.js');
  const sitemapXml = read('src/lib/seo/sitemapBuilders.mjs');
  const sitemapHtml = read('pages/sitemap.js');
  const llmsTxt = read('public/llms.txt');
  const factsApi = read('pages/api/ai/facts.js');
  const hubIndex = read('pages/club-commander/index.js');

  for (const r of routes) {
    const src = read(r.file);
    assert.ok(src.includes(r.schema), `${r.file} must emit ${r.schema}`);
    assert.match(src, /res\.setHeader\('Vary',\s*'Accept'\)/, `${r.file} must set Vary: Accept`);
    assert.ok(!/[\u2014\u2013]/.test(src), `${r.file} must have zero em/en dashes`);
    assert.ok(
      nextCfg.includes(`'${r.path}.md'`) || nextCfg.includes("'/club-commander/:slug.md'"),
      `next.config.js must rewrite ${r.path}.md`
    );
    assert.ok(sitemapXml.includes(`'${r.path}'`), `sitemapBuilders.mjs must include ${r.path}`);
    assert.ok(sitemapHtml.includes(`'${r.path}'`), `pages/sitemap.js must include ${r.path}`);
    assert.ok(llmsTxt.includes(r.path), `llms.txt must include ${r.path}`);
    assert.ok(factsApi.includes(`https://smarter.poker${r.path}`), `/api/ai/facts must include ${r.path}`);
    assert.ok(hubIndex.includes(`href="${r.path}"`), `/club-commander must link ${r.path}`);
  }

  const payoutSrc = read('pages/club-commander/payout-structures.js');
  assert.match(payoutSrc, /@media print/);
  assert.match(payoutSrc, /window\.print\(\)/);
});
