/**
 * Phase 95 Site Quality Score & Behavioral Signals Fortress:
 *  - Crawl-Budget Hygiene: ?embed=1 and ?embed=true emit X-Robots-Tag: noindex, follow via setPublicSeoHtmlCache
 *  - Interactive Annual Savings / ROI Calculator wired on all Compare pages in /club-commander/[slug]
 *  - Zero-Inline-Style NextStepSessionChain wired on flagship Home Games & Club Commander pages
 *  - Live Top-25 Money Pages Quality, CTR & Crawl-Hygiene Audit script
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setPublicSeoHtmlCache } from '../src/lib/seo/edgeCacheHeaders.mjs';
import { TOP_25_MONEY_PAGES } from '../scripts/seo/audit-top-money-pages.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 95 Law 1: setPublicSeoHtmlCache emits X-Robots-Tag: noindex, follow for ?embed=1 and ?embed=true only', () => {
  const mkRes = (url) => {
    const headers = {};
    return {
      req: { url },
      headers,
      setHeader(k, v) { headers[k] = v; },
      getHeader(k) { return headers[k]; },
    };
  };

  const normal = mkRes('/tools/home-game-director?players=9');
  setPublicSeoHtmlCache(normal);
  assert.equal(normal.headers['X-Robots-Tag'], undefined);

  const embed1 = mkRes('/tools/home-game-director?embed=1&players=9');
  setPublicSeoHtmlCache(embed1);
  assert.equal(embed1.headers['X-Robots-Tag'], 'noindex, follow');

  const embedTrue = mkRes('/tools/home-game-kit?players=8&embed=true');
  setPublicSeoHtmlCache(embedTrue);
  assert.equal(embedTrue.headers['X-Robots-Tag'], 'noindex, follow');
});

test('Phase 95 Law 2: /club-commander/[slug] renders interactive Annual Savings Calculator on Compare pages & NextStepSessionChain', () => {
  const src = read('pages/club-commander/[slug].js');
  assert.ok(src.includes("page.slug === 'pricing' || page.category === 'Compare'"));
  assert.ok(src.includes('data-testid="commander-annual-savings-calculator"'));
  assert.ok(src.includes('NextStepSessionChain'));
});

test('Phase 95 Law 3: Zero-inline-style NextStepSessionChain is wired on home-game-director and home-game-kit', () => {
  const comp = read('src/components/seo/NextStepSessionChain.jsx');
  assert.ok(comp.includes('data-testid="next-step-session-chain"'));
  assert.equal(comp.includes('style={{'), false, 'NextStepSessionChain must use SmarterDesign classes with 0 inline styles');

  for (const p of ['pages/tools/home-game-director.js', 'pages/tools/home-game-kit.js']) {
    const src = read(p);
    assert.ok(src.includes('NextStepSessionChain'), `${p} missing NextStepSessionChain`);
    assert.ok(src.includes('setPublicSeoHtmlCache(res, { req })'), `${p} must pass { req } to setPublicSeoHtmlCache`);
    assert.equal(src.includes('style={{'), false, `${p} must remain 0 inline styles`);
  }
});

test('Phase 95 Law 4: Top-25 Money Pages audit script covers 25 priority URLs and checks ?embed=1 noindex header', () => {
  assert.equal(TOP_25_MONEY_PAGES.length, 25);
  assert.ok(TOP_25_MONEY_PAGES.includes('/tools/home-game-director'));
  assert.ok(TOP_25_MONEY_PAGES.includes('/club-commander/vs-blind-valet'));
  const scriptSrc = read('scripts/seo/audit-top-money-pages.mjs');
  assert.ok(scriptSrc.includes('x-robots-tag') && scriptSrc.includes('noindex'));
});
