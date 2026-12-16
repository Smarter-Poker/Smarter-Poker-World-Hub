import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

test('Phase 46 Forensic Law 1: /api/og/poker-iq supports 200-scale IQ + tier param + rate limiting and poker-iq-test passes scale=200', () => {
  const ogSrc = fs.readFileSync(path.join(ROOT, 'pages/api/og/poker-iq.js'), 'utf8');
  assert.match(ogSrc, /applyRateLimit\(req,\s*res,\s*LIMITS\.read\)/, 'poker-iq OG endpoint must apply read rate limit');
  assert.match(ogSrc, /req\.query\?\.tier/, 'poker-iq OG endpoint must read req.query.tier');
  assert.match(ogSrc, /maxScore = is200Scale \? 200 : 100/, 'poker-iq OG endpoint must support 200-scale scores');
  assert.match(ogSrc, /\$\{score\}\/\$\{maxScore\}/, 'poker-iq OG endpoint must render dynamic score/maxScore');

  const testPageSrc = fs.readFileSync(path.join(ROOT, 'pages/tools/poker-iq-test.js'), 'utf8');
  assert.match(testPageSrc, /&scale=200/, 'poker-iq-test must pass scale=200 to /api/og/poker-iq');
});

test('Phase 46 Forensic Law 2: HubPageSummary resolves safe non-404 redirectPath for non-1:1 summary keys', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/components/seo/HubPageSummary.js'), 'utf8');
  assert.match(src, /function resolveSafeHubRedirectPath\(/);
  assert.match(src, /if \(!key \|\| key === 'hub'\) return '\/hub';/);
  assert.match(src, /key === 'authors-index'\) return '\/authors';/);
  assert.match(src, /key === 'compare-decision-matrix'\) return '\/compare\/decision-matrix';/);
  assert.match(src, /key\.startsWith\('commander-'\)/);
  assert.match(src, /key\.startsWith\('personal-assistant-'\)/);
  assert.match(src, /key\.startsWith\('training-'\)/);
  assert.match(src, /key\.startsWith\('pnm-'\)/);
  assert.match(src, /redirectPath=\{safeRedirectPath\}/);
});

test('Phase 46 Forensic Law 3: SmarterScheduleAlertBar hides for signed-in users, MobileStickyCta parses JSON session, and signed-in banners exclude /auth & /admin without overlap', () => {
  const barSrc = fs.readFileSync(path.join(ROOT, 'src/components/seo/SmarterScheduleAlertBar.jsx'), 'utf8');
  assert.match(barSrc, /hasValidSignedInSession/);
  assert.match(barSrc, /if \(isSignedIn\) return null;/);

  const stickySrc = fs.readFileSync(path.join(ROOT, 'src/components/seo/SmarterMobileStickyCta.jsx'), 'utf8');
  assert.match(stickySrc, /JSON\.parse\(val\)/);
  assert.match(stickySrc, /parsed\?\.access_token \|\| parsed\?\.user/);

  const kingsSrc = fs.readFileSync(path.join(ROOT, 'src/components/seo/KingsClubOfferBanner.jsx'), 'utf8');
  assert.match(kingsSrc, /EXCLUDED_PREFIXES = \['\/auth', '\/admin'\]/);
  assert.match(kingsSrc, /dataset\.kingsClubBanner/);

  const checklistSrc = fs.readFileSync(path.join(ROOT, 'src/components/seo/SmarterStarterChecklistBanner.jsx'), 'utf8');
  assert.match(checklistSrc, /EXCLUDED_PREFIXES = \['\/auth', '\/admin'\]/);
  assert.match(checklistSrc, /hasKingsClubBanner/);
});

test('Phase 46 Forensic Law 4: my-pending-chip-offer passes supabase to getServerUserWithFallback, uses requireServiceRoleKey, rate limits, and sets private no-store headers; /api/mcp uses dynamic MCP_TOOLS.length', () => {
  const offerSrc = fs.readFileSync(path.join(ROOT, 'pages/api/club-arena/my-pending-chip-offer.js'), 'utf8');
  assert.match(offerSrc, /applyRateLimit\(req,\s*res,\s*LIMITS\.read\)/);
  assert.match(offerSrc, /requireServiceRoleKey\(/);
  assert.match(offerSrc, /sendServiceKeyMissing\(res,\s*err\)/);
  assert.match(offerSrc, /getServerUserWithFallback\(req,\s*supabase\)/);
  assert.match(offerSrc, /Cache-Control',\s*'private, no-store'/);
  assert.match(offerSrc, /Vary',\s*'Authorization, Cookie'/);

  const mcpSrc = fs.readFileSync(path.join(ROOT, 'pages/api/mcp/index.js'), 'utf8');
  assert.match(mcpSrc, /exposing \$\{MCP_TOOLS\.length\} zero-auth/);
});

test('Phase 46 Forensic Law 5: SEOHead auto-resolves .md alternates & dynamic OG for daily-spot, daily-tournaments, 2027 series, and ES/PT poker-trivia; ES/PT trivia serve markdown; llms.txt & llms-full.txt stay in sync', () => {
  const seoSrc = fs.readFileSync(path.join(ROOT, 'src/components/seo/SEOHead.js'), 'utf8');
  assert.match(seoSrc, /prefix:\s*'\/daily-spot'/);
  assert.match(seoSrc, /prefix:\s*'\/daily-tournaments'/);
  assert.match(seoSrc, /pathname === '\/daily-spot'/);
  assert.match(seoSrc, /pathname === '\/es\/poker-trivia'/);
  assert.match(seoSrc, /pathname === '\/pt\/poker-trivia'/);
  assert.match(seoSrc, /pathname === '\/poker-series\/2027'/);

  const cfgSrc = fs.readFileSync(path.join(ROOT, 'next.config.js'), 'utf8');
  assert.match(cfgSrc, /source:\s*'\/es\/poker-trivia\.md'/);
  assert.match(cfgSrc, /source:\s*'\/pt\/poker-trivia\.md'/);

  for (const rel of ['pages/es/poker-trivia.js', 'pages/pt/poker-trivia.js']) {
    const s = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.match(s, /text\/markdown; charset=utf-8/, `${rel} must serve text/markdown`);
  }

  const llms = fs.readFileSync(path.join(ROOT, 'public/llms.txt'), 'utf8');
  assert.ok(llms.includes('https://smarter.poker/es/poker-trivia.md'));
  assert.ok(llms.includes('https://smarter.poker/pt/poker-trivia.md'));
  assert.ok(llms.includes('https://smarter.poker/tools/gto-leak-finder'));
  assert.ok(llms.includes('https://smarter.poker/verification-methodology'));

  const llmsFull = fs.readFileSync(path.join(ROOT, 'public/llms-full.txt'), 'utf8');
  assert.ok(llmsFull.includes('https://smarter.poker/daily-spot.md'));
  assert.ok(llmsFull.includes('https://smarter.poker/es/poker-trivia.md'));
  assert.ok(llmsFull.includes('https://smarter.poker/pt/poker-trivia.md'));
  assert.ok(llmsFull.includes('https://smarter.poker/search'));
});

test('Phase 46 Forensic Law 6: Flagship CRO & Embed parity on compare, glossary, daily-tournaments index, and 2027 series detail pages', () => {
  for (const rel of ['pages/compare/index.js', 'pages/glossary/index.js']) {
    const s = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.match(s, /<SmarterScheduleAlertBar\b/, `${rel} must mount SmarterScheduleAlertBar`);
  }
  for (const rel of ['pages/daily-tournaments/index.js', 'pages/poker-series/2027/[slug].js']) {
    const s = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.match(s, /<SmarterScheduleEmbedBox\b/, `${rel} must mount SmarterScheduleEmbedBox`);
  }
});
