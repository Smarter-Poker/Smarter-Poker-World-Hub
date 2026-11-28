import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildCanonicalShareUrl,
  readStoredReferralCode,
} from '../src/lib/seo/shareResultCard.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('OTC TIER 10C LAW 1: shareResultCard.mjs builds absolute canonical share URLs and auto-attaches ?ref from both smarter-poker-auth and sb-*-auth-token', () => {
  const guestUrl = buildCanonicalShareUrl('/tools/preflop-ranges/btn', { quiz_correct: 5, quiz_total: 5 }, null);
  assert.equal(guestUrl, 'https://smarter.poker/tools/preflop-ranges/btn?quiz_correct=5&quiz_total=5');

  const memberUrl = buildCanonicalShareUrl('/tools/odds/aa-vs-kk', {}, 'SP12345');
  assert.equal(memberUrl, 'https://smarter.poker/tools/odds/aa-vs-kk?ref=SP12345');

  const sbStorage = {
    length: 1,
    key: (i) => (i === 0 ? 'sb-kuklfnapbkmacvwxktbh-auth-token' : null),
    getItem: (k) =>
      k === 'sb-kuklfnapbkmacvwxktbh-auth-token'
        ? JSON.stringify({ user: { user_metadata: { player_number: '99421' } } })
        : null,
  };
  assert.equal(readStoredReferralCode(sbStorage), '99421', 'must extract player_number from sb-*-auth-token');

  const primaryStorage = {
    length: 1,
    key: () => 'smarter-poker-auth',
    getItem: (k) =>
      k === 'smarter-poker-auth'
        ? JSON.stringify({ user: { user_metadata: { player_number: '77810' } } })
        : null,
  };
  assert.equal(readStoredReferralCode(primaryStorage), '77810', 'must extract player_number from smarter-poker-auth');
});

test('OTC TIER 10C LAW 2: pages/api/og/tool-card.js supports preflop-quiz and matchup 1200x630 Satori cards with strict sanitization', () => {
  const src = read('pages/api/og/tool-card.js');
  assert.match(src, /tool === 'preflop-quiz'/, 'tool-card.js must handle tool=preflop-quiz');
  assert.match(src, /tool === 'matchup'/, 'tool-card.js must handle tool=matchup');
  assert.match(src, /export function sanitizeEquityPctParam\(/, 'must export sanitizeEquityPctParam');
  assert.match(src, /export function sanitizeQuizIntParam\(/, 'must export sanitizeQuizIntParam');
  assert.match(src, /mode:\s*'preflop-quiz'/, 'must emit preflop-quiz model');
  assert.match(src, /mode:\s*'matchup'/, 'must emit matchup model');
  assert.doesNotMatch(src, /#(?:d4af37|f59e0b|eab308|fbbf24|ffd700)/i, 'zero banned gold hexes in OG cards');
});

test('OTC TIER 10C LAW 3: Preflop Quiz and 150 Matchup pages wire dynamic OG scorecards and 1-click referral-aware Share buttons', () => {
  const preflopSrc = read('pages/tools/preflop-ranges/[position].js');
  const hubSrc = read('src/components/seo/PreflopRangeMatrixHub.jsx');
  const matchupSrc = read('pages/tools/odds/[matchup].js');
  const verifierSrc = read('scripts/seo/verify-live-conversion-and-sitemaps.mjs');

  assert.match(preflopSrc, /data-testid="preflop-quiz-share-btn"/, 'Preflop Quiz must render preflop-quiz-share-btn');
  assert.match(preflopSrc, /tool=preflop-quiz/, 'Preflop Quiz SSR must build dynamic preflop-quiz OG image');
  assert.match(preflopSrc, /seo_mini_gto_drill_share/, 'Preflop Quiz share must emit canonical seo_mini_gto_drill_share');
  assert.match(hubSrc, /ogImageOverride/, 'PreflopRangeMatrixHub must honor ogImageOverride');

  assert.match(matchupSrc, /data-testid="matchup-share-card-btn"/, 'Matchup page must render matchup-share-card-btn');
  assert.match(matchupSrc, /tool=matchup/, 'Matchup page must emit dynamic matchup OG image');
  assert.match(matchupSrc, /ogImage=\{matchupOgImage\}/, 'Matchup SEOHead must pass matchupOgImage');
  assert.match(matchupSrc, /seo_calculator_share_click/, 'Matchup share must emit canonical seo_calculator_share_click');
  assert.match(matchupSrc, /seo_member_referral_link_copied/, 'Signed-in matchup share must emit canonical referral telemetry');

  assert.match(verifierSrc, /\/sitemap-tournaments\.xml/, 'Live verifier must check sitemap-tournaments.xml');
  assert.match(verifierSrc, /\/sitemap-learn\.xml/, 'Live verifier must check sitemap-learn.xml');
  assert.match(verifierSrc, /tool=preflop-quiz/, 'Live verifier must check preflop-quiz OG PNG');
  assert.match(verifierSrc, /tool=matchup/, 'Live verifier must check matchup OG PNG');
  assert.match(verifierSrc, /\/freerolls/, 'Live verifier must check /freerolls');
  assert.match(verifierSrc, /\/hub\/poker-near-me\/in\/texas\/austin/, 'Live verifier must check PNM geo city route');
  assert.match(verifierSrc, /\/\^https:\\\/\\\//, 'Live verifier must assert absolute https:// og:image URLs');
});
