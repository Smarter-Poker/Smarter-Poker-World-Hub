/**
 * PERMANENT REGRESSION LAW TEST — World Hub Player Commander Pre-Launch Seal-Up
 *
 * Covers all 21 World Hub Slice-6 audit findings + cross-origin shared contracts:
 *   1. Vendor sync (`vendor/commander-shared` @ `6b0ced8e01d387d74a6d6203dc2842c4ee6fdfbb`)
 *   2. C-13 & M-21 — `/hub/commander/player-card` signed CMDPLR1 QR & live stats/comps
 *   3. C-14 — `/hub/commander/services` JSONB `details` normalization (no React object-child crash)
 *   4. C-15 — `/hub/commander/responsible-gaming` Bearer auth, permanent self-exclusion, error feedback, no staff `check/[playerId]`
 *   5. C-16 & M-22 — `/hub/commander/squads/**` `normalizeSquadRecord`, Share guard, member ID resolution, non-blocking modal
 *   6. H-23, H-24, M-22, L-12 — Home Games reviews Bearer + `is_anonymous`, unshadowed `/api/commander-home-join/[code]` relay with `signRelayClient` & stripped cookies/staff headers, zero native `window.confirm` / `window.alert`
 *   7. H-25, H-26, H-27, M-21, L-12 — Hand History null-safe profit, Venues null-safe search + non-hijacked Link + active promotions + 308 singular redirect, History `status=all&period=` + venue fallback, Rewards `comps/rates?venue_id=` with Bearer, Notifications normalizer, Rate Table guided selector, Profile `total_buyins` + guarded AI recs, Waitlist `?game=` preselection, Profile Edit dead Camera removal & FAQ alignment.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { calculateICM, calculateChipChop } from '../vendor/commander-shared/src/lib/commander/icm-utils.js';
import { buildFinalTableDealComparison } from '../vendor/commander-shared/src/lib/commander/tournamentOperationsWave5.js';
import { SENSITIVE_ROUTES, isSensitiveRoute, canRoleAccessRoute } from '../vendor/commander-shared/src/lib/commander/roleAccess.js';
import {
  canAccessRoute,
  evaluateSubscriptionLiveShiftAccess,
  LIVE_SHIFT_GRACE_MS,
} from '../vendor/commander-shared/src/lib/commander/tierConfig.js';
import { brandingCacheKeyForVenue } from '../vendor/commander-shared/src/lib/commander/brandingCacheKey.js';
import {
  isSignedPlayerCardQr,
  normalizeSquadRecord,
  normalizeServiceRequestRecord,
  buildServiceRequestDetailsJson,
  normalizePlayerNotificationRow,
  normalizeSelfExclusionRequest,
} from '../vendor/commander-shared/src/lib/commander/playerApiContracts.js';
import * as relayClientAddress from '../src/lib/commander/relayClientAddress.mjs';
import * as joinCodeRelayBudget from '../src/lib/home-games/joinCodeRelayBudget.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const stripComments = (src) =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

test('Wave 3.1: vendor/commander-shared is synced with exact ICM, route/tier gates, branding cache keys, VenueCard, LeaderboardDisplay, and playerApiContracts', () => {
  const icm = calculateICM([50000, 30000, 20000], [5000, 3000, 2000]);
  const totalCents = Math.round(icm.reduce((s, r) => s + r.equity, 0) * 100);
  assert.equal(totalCents, 10000 * 100);

  const chop = calculateChipChop([80000, 15000, 5000], [10000, 6000, 4000]);
  assert.ok(chop[2].chop >= 4000);

  const deal = buildFinalTableDealComparison({
    players: [90000, 60000, 30000].map((chips, i) => ({ player_id: `p${i}`, chips })),
    remainingPayouts: [10000, 6000, 4000],
    leftToPlayPct: 0,
  });
  assert.equal(deal.penny_exact_verified, true);

  assert.ok(SENSITIVE_ROUTES.includes('/commander/arena-ledger'));
  assert.equal(isSensitiveRoute('/commander/arena-ledger'), true);
  assert.equal(canRoleAccessRoute('floor', '/commander/arena-ledger'), false);
  assert.equal(canAccessRoute('home_game', '/commander/arena-ledger'), false);
  assert.equal(canAccessRoute('charity', '/commander/arena-ledger'), true);

  const now = Date.parse('2026-12-26T00:00:00Z');
  const expiredPastDue = new Date(now - (LIVE_SHIFT_GRACE_MS + 3600_000)).toISOString();
  assert.equal(
    evaluateSubscriptionLiveShiftAccess({
      subscriptionStatus: 'past_due',
      pastDueSince: expiredPastDue,
      route: '/commander/cashier',
      nowMs: now,
    }).allowed,
    true
  );

  assert.equal(brandingCacheKeyForVenue(77), 'commander_branding:77');
  assert.equal(brandingCacheKeyForVenue(null), 'commander_branding');

  const venueCard = read('vendor/commander-shared/src/components/commander/player/VenueCard.jsx');
  assert.match(venueCard, /\/hub\/commander\/venues\/\$\{venue\.id\}/);
  assert.doesNotMatch(venueCard, /\/hub\/commander\/venue\/\$\{venue\.id\}/);
  assert.match(venueCard, /\[venue\?\.city,\s*venue\?\.state\]\.filter\(Boolean\)\.join\(', '\)/);

  const lb = read('vendor/commander-shared/src/components/commander/leaderboards/LeaderboardDisplay.jsx');
  assert.match(lb, /is_me === true/);
});

test('C-13 & M-21: /hub/commander/player-card fetches signed CMDPLR1 QR tokens every 4m with Bearer auth and real Commander stats/comps', () => {
  const src = stripComments(read('pages/hub/commander/player-card.js'));
  assert.doesNotMatch(src, /\bbtoa\s*\(/, 'player-card must never fabricate unsigned base64 QR payloads');
  assert.match(src, /\/api\/commander\/player-card\/qr/);
  assert.match(src, /isSignedPlayerCardQr/);
  assert.match(src, /4\s*\*\s*60\s*\*\s*1000/);
  assert.match(src, /Authorization:\s*`Bearer \$\{token\}`/);
  assert.match(src, /\/api\/commander\/profile\/stats/);
  assert.match(src, /\/api\/commander\/comps\/balances/);
  assert.match(src, /Try Again/, 'offline/error QR state must expose an explicit retry button');
  assert.doesNotMatch(src, /href:\s*['"]\/hub\/commander\/rate-table['"]/, 'must not expose a queryless /hub/commander/rate-table dead-end');
  assert.match(src, /rateTableParams\.set\('venue_id'/);

  assert.equal(
    isSignedPlayerCardQr('CMDPLR1.11111111-2222-3333-4444-555555555555.1766700000.0123456789abcdef0123456789abcdef'),
    true
  );
  const current = 'CMDPLR1.11111111-2222-3333-4444-555555555555.1234567.aZ_-0123456789abcdefghij';
  assert.equal(isSignedPlayerCardQr(current), true);
  assert.equal(isSignedPlayerCardQr(current.slice(0, -1)), false);
  assert.match(src, /Math.min\(remaining, QR_REFRESH_MS\)/);
  assert.match(src, /clearTimeout\(qrTimerRef.current\)/);
  assert.doesNotMatch(src, /fetchSignedQr, qrToken/);
  assert.equal(isSignedPlayerCardQr('eyJwaWQiOiIxMjMifQ=='), false);
});

test('C-14: /hub/commander/services normalizes JSONB details to guaranteed string detail_text and never renders raw object details', () => {
  const jsonb = buildServiceRequestDetailsJson({
    details: '$500 Chip Fill',
    table_id: 'tbl-9',
    table_number: 9,
    seat_number: 4,
  });
  const norm = normalizeServiceRequestRecord({
    id: 'req-1',
    request_type: 'chips',
    status: 'pending',
    details: jsonb,
  });
  assert.equal(typeof norm.detail_text, 'string');
  assert.equal(norm.detail_text, '$500 Chip Fill');
  assert.equal(norm.table_number, 9);
  assert.equal(norm.seat_number, 4);

  const src = stripComments(read('pages/hub/commander/services/index.js'));
  assert.match(src, /normalizeServiceRequestRecord/);
  assert.match(src, /normalized\.detail_text/);
  assert.doesNotMatch(src, /\{request\.details\}/, 'rendering raw JSONB request.details crashes React');
});

test('C-15: /hub/commander/responsible-gaming attaches Bearer auth, supports permanent self-exclusion, surfaces errors, and removes staff check/[playerId]', () => {
  const perm = normalizeSelfExclusionRequest({ exclusion_type: 'permanent', duration_days: null });
  assert.equal(perm.ok, true);
  assert.equal(perm.exclusion_type, 'permanent');
  assert.equal(perm.duration_days, null);
  assert.equal(perm.expires_at, null);

  const temp = normalizeSelfExclusionRequest({ exclusion_type: 'temporary', duration_days: 30 });
  assert.equal(temp.ok, true);
  assert.equal(temp.duration_days, 30);
  assert.ok(temp.expires_at);

  const src = stripComments(read('pages/hub/commander/responsible-gaming/index.js'));
  assert.match(src, /\/api\/commander\/responsible-gaming\/limits/);
  assert.match(src, /\/api\/commander\/responsible-gaming\/exclusion/);
  assert.match(src, /Authorization:\s*`Bearer \$\{token\}`/);
  assert.match(src, /normalizeSelfExclusionRequest/);
  assert.match(src, /session_duration_limit/);
  assert.match(src, /alerts_enabled/);
  assert.match(src, /showFeedback\('error'/);
  assert.doesNotMatch(src, /\/api\/commander\/responsible-gaming\/check\//, 'player page must not call staff-only check/[playerId]');
});

test('C-16 & M-22: /hub/commander/squads/** normalizes squad records, guards missing invite_code on Share, resolves member IDs, and uses styled confirmation modals', () => {
  const norm = normalizeSquadRecord(
    {
      id: 'sq-1',
      leader_id: 'user-1',
      group_status: 'forming',
      poker_venues: { name: 'Lodge Card Club' },
      members: [{ user_id: 'user-1', member_status: 'confirmed' }, { player_id: 'user-2', status: 'pending' }],
    },
    'user-1'
  );
  assert.equal(norm.status, 'forming');
  assert.equal(norm.group_status, 'forming');
  assert.equal(norm.is_leader, true);
  assert.equal(norm.venue_name, 'Lodge Card Club');
  assert.equal(norm.members[0].status, 'confirmed');
  assert.equal(norm.members[0].player_id, 'user-1');

  const indexSrc = stripComments(read('pages/hub/commander/squads/index.js'));
  const detailSrc = stripComments(read('pages/hub/commander/squads/[id].js'));
  const joinSrc = stripComments(read('pages/hub/commander/squads/join/[code].js'));

  assert.match(indexSrc, /normalizeSquadRecord/);
  assert.match(detailSrc, /normalizeSquadRecord/);
  assert.match(joinSrc, /normalizeSquadRecord/);

  assert.match(detailSrc, /if\s*\(!squad\?\.invite_code\)/, 'handleShare must guard missing invite_code');
  assert.match(detailSrc, /member\.player_id\s*\|\|\s*member\.user_id\s*\|\|\s*member\.id/);
  assert.doesNotMatch(detailSrc, /\b(?:window\.)?confirm\s*\(/, 'squads/[id].js must not call native confirm()');
  assert.match(detailSrc, /role="dialog"/);
});

test('H-23, H-24, M-22 & L-12: Home Games reviews send Bearer & honor is_anonymous, join relay runs outside /api/commander/* with signed client IP & stripped cookies/staff headers, and zero native confirm/alert remain', () => {
  const hgDetail = stripComments(read('pages/hub/commander/home-games/[id].js'));
  assert.match(
    hgDetail,
    /fetch\(`\/api\/commander\/home-games\/events\/\$\{encodeURIComponent\(gameId\)\}\/reviews`,\s*\{\s*headers:\s*reviewHeaders/
  );
  assert.match(hgDetail, /!review\.is_anonymous\s*&&\s*review\.profiles\?\.avatar_url/);
  assert.match(hgDetail, /review\.is_anonymous\s*\?\s*'Anonymous'/);

  // H-24: unshadowed local relay route outside vercel.json's /api/commander/:path* rewrite
  const vercel = JSON.parse(read('vercel.json'));
  const cmdCatchAll = vercel.rewrites.find((r) => r.source === '/api/commander/:path*');
  assert.ok(cmdCatchAll, 'vercel.json contains /api/commander/:path* catch-all');
  assert.equal('/api/commander-home-join/ABC123'.startsWith('/api/commander/'), false);

  const relaySrc = stripComments(read('pages/api/commander-home-join/[code].js'));
  assert.match(relaySrc, /signRelayClient/);
  assert.match(relaySrc, /RELAY_CLIENT_HEADER/);
  assert.match(relaySrc, /joinRelayCaller/);
  assert.match(relaySrc, /applyRateLimit/);
  assert.doesNotMatch(relaySrc, /headers\[['"]x-staff-session['"]\]\s*=/);
  assert.doesNotMatch(relaySrc, /headers\.cookie\s*=/i);

  const legacyJoinProxy = stripComments(read('pages/api/commander/home-games/join/[code].js'));
  assert.doesNotMatch(legacyJoinProxy, /headers\[['"]x-staff-session['"]\]\s*=/);

  const hgJoinPage = stripComments(read('pages/hub/commander/home-games/join.js'));
  const hgIndexPage = stripComments(read('pages/hub/commander/home-games/index.js'));
  assert.match(hgJoinPage, /\/api\/commander-home-join\//);
  assert.match(hgIndexPage, /\/api\/commander-home-join\//);

  // Fixed-vector verification that relayClientAddress + joinCodeRelayBudget work together
  const secret = 'test-only-relay-secret-0123456789';
  const ts = Date.UTC(2026, 11, 21, 18, 0, 0);
  const sig = relayClientAddress.signRelayClient({ address: '203.0.113.9', code: 'ZZ0001', nowMs: ts, secret });
  assert.equal(
    relayClientAddress.verifiedRelayClient(
      { headers: { [relayClientAddress.RELAY_CLIENT_HEADER]: sig }, query: { code: 'ZZ0001' } },
      { nowMs: ts, secret }
    ),
    '203.0.113.9'
  );
  const budgeted = joinCodeRelayBudget.joinRelayCaller(
    { url: '/api/commander-home-join/ZZ0001', headers: { 'x-real-ip': '203.0.113.9' } },
    null
  );
  assert.equal(budgeted.request.headers['x-real-ip'], '203.0.113.9');

  // M-22: Zero native window.confirm / window.alert across create.js and all src/components/home-games/*.jsx
  const homeGameUiFiles = [
    'pages/hub/commander/home-games/create.js',
    ...fs.readdirSync(path.join(ROOT, 'src/components/home-games'))
      .filter((f) => f.endsWith('.jsx'))
      .map((f) => `src/components/home-games/${f}`),
  ];
  for (const rel of homeGameUiFiles) {
    const clean = stripComments(read(rel));
    assert.doesNotMatch(clean, /\bwindow\.(?:confirm|alert)\s*\(/, `${rel} must not use blocking window.confirm/alert`);
  }
});

test('H-25: Hand History renders null profit as neutral hyphen, negative as red -$X, and positive as green +$X', () => {
  const indexSrc = read('pages/hub/commander/hand-history/index.js');
  const detailSrc = read('pages/hub/commander/hand-history/[handId].js');

  for (const [label, src] of [['hand-history/index.js', indexSrc], ['hand-history/[handId].js', detailSrc]]) {
    const clean = stripComments(src);
    assert.doesNotMatch(clean, /hand\.profit\s*>=\s*0\s*\?\s*'\+'/, `${label} must not treat null profit as >= 0`);
    assert.doesNotMatch(clean, /session\.profit\s*>=\s*0\s*\?\s*'\+'/, `${label} must not treat null session profit as >= 0`);
    assert.match(clean, /profit === null \|\| profit === undefined/);
    assert.match(clean, /text:\s*'-'/);
    assert.doesNotMatch(clean, /—/, `${label} must never render banned em-dashes`);
    assert.match(clean, /`-\$\$\{Math\.abs\(num\)/);
    assert.match(clean, /`\+\$\$\{num/);
  }
});

test('H-26: Venues discovery guards null city/state and removes Link click-hijack, Venue detail calls public promotions/active, and singular venue/[id] returns 308 redirect', () => {
  const venuesIdx = stripComments(read('pages/hub/commander/venues/index.js'));
  assert.match(venuesIdx, /\(v\.city \|\| ''\)\.toLowerCase\(\)/);
  assert.match(venuesIdx, /\(v\.state \|\| ''\)\.toLowerCase\(\)/);
  const venueCardFn = venuesIdx.slice(
    venuesIdx.indexOf('function VenueCard'),
    venuesIdx.indexOf('export async function getServerSideProps')
  );
  assert.doesNotMatch(venueCardFn, /preventDefault/, 'VenueCard Link must not hijack clicks with preventDefault');
  assert.match(venueCardFn, /Quick Check-In/);
  assert.match(venueCardFn, /<Link\s+href=\{`\/hub\/commander\/venues\/\$\{venue\.id\}`\}/);

  const venueDetail = stripComments(read('pages/hub/commander/venues/[id].js'));
  assert.match(venueDetail, /\/api\/commander\/promotions\/active\?venue_id=/);
  assert.doesNotMatch(venueDetail, /\/api\/commander\/promotions\?venue_id=/);

  const singularVenue = read('pages/hub/commander/venue/[id].js');
  assert.match(singularVenue, /export async function getServerSideProps/);
  assert.match(singularVenue, /destination:\s*`\/hub\/commander\/venues\/\$\{venueId\}/);
  assert.match(singularVenue, /statusCode:\s*308/);
});

test('H-27, M-21 & L-12: History, Rewards, Notifications, Rate Table, Profile, Waitlist, Profile Edit, and FAQ contracts', () => {
  const historySrc = stripComments(read('pages/hub/commander/history/index.js'));
  assert.match(historySrc, /\/api\/commander\/sessions\?status=all&period=\$\{encodeURIComponent\(selectedPeriod\)\}/);
  assert.match(historySrc, /Authorization:\s*`Bearer \$\{token\}`/);
  assert.match(historySrc, /session\.venue_name \|\| session\.poker_venues\?\.name \|\| 'Poker Room'/);

  const rewardsSrc = stripComments(read('pages/hub/commander/rewards/index.js'));
  assert.match(rewardsSrc, /\/api\/commander\/comps\/rates\?venue_id=\$\{encodeURIComponent\(primaryVenueId\)\}/);
  assert.match(rewardsSrc, /headers:\s*authHeaders/);

  const notifRow = normalizePlayerNotificationRow({
    id: 'n-9',
    notification_type: 'seat_called',
    poker_venues: { name: 'Texas Card House' },
  });
  assert.equal(notifRow.type, 'seat_called');
  assert.equal(notifRow.venue_name, 'Texas Card House');
  const notifSrc = stripComments(read('pages/hub/commander/notifications/index.js'));
  assert.match(notifSrc, /normalizePlayerNotificationRow/);

  const rateTableSrc = stripComments(read('pages/hub/commander/rate-table.js'));
  assert.match(rateTableSrc, /Select Venue &amp; Table/);
  assert.match(rateTableSrc, /Select A Poker Venue Before Submitting Your Rating\./);
  assert.match(rateTableSrc, /validTableNum \? `Rate Table \$\{parsedTableNum\}` : 'Rate A Table'/);

  const profileSrc = stripComments(read('pages/hub/commander/profile/index.js'));
  assert.match(profileSrc, /sessionsBuyinSum/);
  assert.match(profileSrc, /r\.ok \? r\.json\(\)/, 'AI recommendations fetch must guard !r.ok cleanly');

  const waitlistSrc = stripComments(read('pages/hub/commander/waitlist/[venueId].js'));
  assert.match(waitlistSrc, /game:\s*requestedGameParam/);
  assert.match(waitlistSrc, /Join Selected Game/);

  const editSrc = stripComments(read('pages/hub/commander/profile/edit.js'));
  assert.doesNotMatch(editSrc, /\bCamera\b/, 'dead unwired Camera button overlay must be removed from profile/edit.js');

  const faqSrc = read('pages/hub/commander/faq.js');
  assert.match(faqSrc, /\/hub\/profile/);
  assert.match(faqSrc, /Join By Code/);
  assert.match(faqSrc, /Permanent Self-Exclusion/);
});
