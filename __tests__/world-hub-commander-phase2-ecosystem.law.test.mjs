/**
 * PERMANENT BLOCKING CI LAW TEST - World Hub Commander Phase-2 Ecosystem
 *
 * Covers P2-23, P2-25, P2-31, and P2-32 across World Hub:
 *   1. P2-32 Brag Card API (`pages/api/commander-brag-card.js`) unshadowed in `vercel.json`,
 *      fail-closed secret resolution, Bearer JWT + Supabase ownership enforcement across
 *      all 4 achievement kinds, public GET HMAC verification & tamper rejection, and Cache-Control.
 *   2. P2-32 `src/components/commander/BragCardModal.jsx` + History `"Share Brag Card"` wiring.
 *   3. P2-32 Unified Club Room + Canonical World Hub Notifications (`pages/hub/commander/notifications/index.js`),
 *      source badges, deduplication, newest-first sort, source-aware mark-read/delete with `!res.ok` rollback,
 *      and `"Open All World Hub Notifications"` navigation to `/hub/notifications`.
 *   4. P2-32 1-Tap Completed Commander Session Sync into World Hub Bankroll Tracker
 *      (`pages/hub/commander/history/index.js` -> `POST /api/bankroll/import-commander-session`).
 *   5. P2-25 Masked W-2G Tax Vault Display (`pages/hub/commander/tax-center.js`) with
 *      `TIN On File: ***-**-${tin_last4}`, `Signed ${date}`, `"IRS Form W-2G Certified"`,
 *      and zero raw TIN or ciphertext exposure.
 *   6. P2-31 Calibrated P50-P80 Wait-Time Range Display (`waitlist/[venueId].js` & `venues/[id].js`)
 *      with strict ASCII hyphens (`-`).
 *   7. P2-23 Tournament Dinner-Break Pre-Order Panel (`pages/hub/commander/services/index.js`).
 *   8. Zero emojis, zero em/en-dashes (`\u2014` / `\u2013`), and zero `.single()` across all touched files.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import * as bragCardContract from '../vendor/commander-shared/src/lib/commander/bragCardContract.js';
import { normalizePlayerNotificationRow } from '../vendor/commander-shared/src/lib/commander/playerApiContracts.js';
import {
  mergeUnifiedCommanderNotifications,
  resolveNotificationMutationTarget,
  buildBankrollSessionImportPayload,
  extractSyncedCommanderSessionIds,
  normalizeW2gTaxEvent,
  normalizeWaitTimePredictions,
  matchWaitTimePrediction,
  buildDinnerPreorderPayload,
  DINNER_PICKUP_WAVES,
  DINNER_PAYMENT_METHODS,
} from '../src/lib/commander/ecosystemHelpers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const OWNER_ID = '11111111-2222-3333-4444-555555555555';
const OTHER_ID = '99999999-8888-7777-6666-555555555555';
const TEST_SECRET = 'commander-phase2-brag-card-secret-9876543210';

const TOUCHED_FILES = [
  'src/lib/commander/ecosystemHelpers.mjs',
  'pages/api/commander-brag-card.js',
  'src/components/commander/BragCardModal.jsx',
  'pages/hub/commander/notifications/index.js',
  'pages/hub/commander/history/index.js',
  'pages/hub/commander/tax-center.js',
  'pages/hub/commander/waitlist/[venueId].js',
  'pages/hub/commander/venues/[id].js',
  'pages/hub/commander/services/index.js',
];

function deployedRewrite(pathname) {
  const { convertRewrites } = require('next/dist/compiled/@vercel/routing-utils');
  const rules = JSON.parse(read('vercel.json')).rewrites || [];
  for (const rule of convertRewrites(rules)) {
    const pattern = new RegExp(rule.src);
    if (pattern.test(pathname)) return pathname.replace(pattern, rule.dest);
  }
  return null;
}

async function runBragCardRouteMatrix() {
  const { fakeDb, fakeRes, loadRoute } = await import('./helpers/route-harness.mjs');

  const db = fakeDb({
    profiles: [
      { id: OWNER_ID, display_name: 'Daniel River', username: 'driver', referral_code: 'REF777' },
    ],
    poker_venues: [
      { id: 1828, name: 'The Lodge Card Club' },
    ],
    commander_player_sessions: [
      {
        id: 'sess-completed-1',
        player_id: OWNER_ID,
        venue_id: 1828,
        status: 'completed',
        total_time_minutes: 245,
        total_buyin: 500,
        stakes: '$2/$5',
        game_type: 'nlh',
        check_in_at: '2026-12-26T18:00:00Z',
        check_out_at: '2026-12-26T22:05:00Z',
      },
      {
        id: 'sess-active-1',
        player_id: OWNER_ID,
        venue_id: 1828,
        status: 'active',
        total_time_minutes: 30,
        total_buyin: 300,
      },
      {
        id: 'sess-other-player',
        player_id: OTHER_ID,
        venue_id: 1828,
        status: 'completed',
        total_time_minutes: 120,
        total_buyin: 300,
      },
    ],
    commander_tournaments: [
      {
        id: 'tourn-101',
        venue_id: 1828,
        name: 'Friday Monster Stack',
        scheduled_start: '2026-12-26T19:00:00Z',
      },
    ],
    commander_tournament_entries: [
      {
        id: 'entry-owner-1',
        tournament_id: 'tourn-101',
        player_id: OWNER_ID,
        finish_position: 2,
        payout_amount: 4250,
        bounty_winnings: 300,
      },
      {
        id: 'entry-other-1',
        tournament_id: 'tourn-101',
        player_id: OTHER_ID,
        finish_position: 1,
        payout_amount: 7500,
      },
    ],
    commander_high_hands: [
      {
        id: 'hh-owner-1',
        venue_id: 1828,
        player_id: OWNER_ID,
        hand_description: 'Quad Aces',
        prize_amount: 1000,
        created_at: '2026-12-26T21:00:00Z',
      },
      {
        id: 'hh-other-1',
        venue_id: 1828,
        player_id: OTHER_ID,
        hand_description: 'Royal Flush',
        prize_amount: 2500,
      },
    ],
    commander_league_standings: [
      {
        id: 'lg-owner-1',
        venue_id: 1828,
        player_id: OWNER_ID,
        league_name: 'Winter Championship Series',
        rank: 1,
        points: 1840,
        updated_at: '2026-12-26T23:00:00Z',
      },
      {
        id: 'lg-other-1',
        venue_id: 1828,
        player_id: OTHER_ID,
        league_name: 'Winter Championship Series',
        rank: 3,
        points: 1210,
      },
    ],
  });

  const envObj = {
    NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.supabase.test',
    NEXT_PUBLIC_SITE_URL: 'https://smarter.poker',
    COMMANDER_BRAG_CARD_SECRET: '',
  };

  const route = await loadRoute('pages/api/commander-brag-card.js', {
    imports: {
      bragCardContract,
      supabaseServerClient: { createClient: () => db },
      serverAuth: {
        getServerUserWithFallback: async (req) =>
          req.headers?.authorization === 'Bearer valid-owner-jwt'
            ? { user: { id: OWNER_ID, email: 'owner@smarter.poker' }, error: null }
            : { user: null, error: 'Unauthorized' },
      },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
      apiErrorHandler: { reportApiError: () => {} },
    },
    globals: {
      process: { env: envObj },
    },
  });

  // 1. Secret fallback order & fail-closed < 16 chars
  assert.equal(route.resolveBragCardSecret({}), null);
  assert.equal(route.resolveBragCardSecret({ COMMANDER_BRAG_CARD_SECRET: 'short' }), null);
  assert.equal(
    route.resolveBragCardSecret({ CRON_SECRET: 'cron-fallback-secret-123456' }),
    'cron-fallback-secret-123456'
  );
  assert.equal(
    route.resolveBragCardSecret({
      COMMANDER_PIN_SESSION_SECRET: 'pin-session-secret-123456',
      CRON_SECRET: 'cron-fallback-secret-123456',
    }),
    'pin-session-secret-123456'
  );

  // 503 fail-closed when secret is missing, with zero secret leakage
  const noSecretRes = fakeRes();
  await route.default({ method: 'POST', headers: { authorization: 'Bearer valid-owner-jwt' }, body: {} }, noSecretRes);
  assert.equal(noSecretRes.statusCode, 503);
  assert.equal(noSecretRes.headers['cache-control'], 'private, no-store');

  // Enable signing secret for remaining tests
  envObj.COMMANDER_BRAG_CARD_SECRET = TEST_SECRET;

  // 405 on unsupported method
  const putRes = fakeRes();
  await route.default({ method: 'PUT', headers: {} }, putRes);
  assert.equal(putRes.statusCode, 405);
  assert.equal(putRes.headers['cache-control'], 'private, no-store');

  // 401 when Bearer JWT is missing/invalid
  const unauthRes = fakeRes();
  await route.default(
    { method: 'POST', headers: {}, body: { kind: 'verified_session', referenceId: 'sess-completed-1' } },
    unauthRes
  );
  assert.equal(unauthRes.statusCode, 401);
  assert.equal(unauthRes.headers['cache-control'], 'private, no-store');

  // 403 when attempting to mint a brag card for another player's session
  const spoofSessionRes = fakeRes();
  await route.default(
    {
      method: 'POST',
      headers: { authorization: 'Bearer valid-owner-jwt' },
      body: { kind: 'verified_session', referenceId: 'sess-other-player' },
    },
    spoofSessionRes
  );
  assert.equal(spoofSessionRes.statusCode, 403);

  // 400 when session is still active (not completed)
  const activeSessionRes = fakeRes();
  await route.default(
    {
      method: 'POST',
      headers: { authorization: 'Bearer valid-owner-jwt' },
      body: { kind: 'verified_session', referenceId: 'sess-active-1' },
    },
    activeSessionRes
  );
  assert.equal(activeSessionRes.statusCode, 400);

  // 200 for owned completed verified_session
  const okSessionRes = fakeRes();
  await route.default(
    {
      method: 'POST',
      headers: { authorization: 'Bearer valid-owner-jwt' },
      body: { kind: 'verified_session', referenceId: 'sess-completed-1' },
    },
    okSessionRes
  );
  assert.equal(okSessionRes.statusCode, 200);
  assert.equal(okSessionRes.headers['cache-control'], 'private, no-store');
  assert.equal(okSessionRes.body.success, true);
  assert.match(okSessionRes.body.data.token, /^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  assert.equal(okSessionRes.body.data.payload.venueName, 'The Lodge Card Club');
  assert.equal(okSessionRes.body.data.payload.playerAlias, 'Daniel River');
  assert.match(okSessionRes.body.data.referralUrl, /\/hub\/commander\/venues\/1828\?src=brag_card/);
  assert.equal(JSON.stringify(okSessionRes.body).includes(TEST_SECRET), false);

  // 200 + 403 checks across tournament_finish, high_hand, and league_standing
  for (const [kind, ownedId, otherId] of [
    ['tournament_finish', 'entry-owner-1', 'entry-other-1'],
    ['high_hand', 'hh-owner-1', 'hh-other-1'],
    ['league_standing', 'lg-owner-1', 'lg-other-1'],
  ]) {
    const forbiddenRes = fakeRes();
    await route.default(
      {
        method: 'POST',
        headers: { authorization: 'Bearer valid-owner-jwt' },
        body: { kind, referenceId: otherId },
      },
      forbiddenRes
    );
    assert.equal(forbiddenRes.statusCode, 403, `${kind} must reject non-owner with 403`);

    const allowedRes = fakeRes();
    await route.default(
      {
        method: 'POST',
        headers: { authorization: 'Bearer valid-owner-jwt' },
        body: { kind, referenceId: ownedId },
      },
      allowedRes
    );
    assert.equal(allowedRes.statusCode, 200, `${kind} must sign owned achievement with 200`);
    assert.equal(allowedRes.body.data.payload.kind, kind);
  }

  // GET verification succeeds on authentic token with public edge Cache-Control
  const signedToken = okSessionRes.body.data.token;
  const verifyOkRes = fakeRes();
  await route.default(
    { method: 'GET', query: { token: signedToken }, headers: {} },
    verifyOkRes
  );
  assert.equal(verifyOkRes.statusCode, 200);
  assert.equal(verifyOkRes.headers['cache-control'], 'public, s-maxage=60, stale-while-revalidate=300');
  assert.equal(verifyOkRes.body.data.verified, true);
  assert.equal(verifyOkRes.body.data.payload.referenceId, 'sess-completed-1');

  // GET rejects tampered HMAC signature with 400 and private, no-store
  const tamperedToken = signedToken.slice(0, -2) + (signedToken.endsWith('aa') ? 'bb' : 'aa');
  const tamperRes = fakeRes();
  await route.default(
    { method: 'GET', query: { token: tamperedToken }, headers: {} },
    tamperRes
  );
  assert.equal(tamperRes.statusCode, 400);
  assert.equal(tamperRes.headers['cache-control'], 'private, no-store');
  assert.equal(tamperRes.body.success, false);
}

// ── 1. Brag Card Route Unshadowed & Full Behavioral Execution ────────────────

test('P2-32: /api/commander-brag-card is unshadowed in vercel.json and enforces auth, ownership, cryptographic verification, and Cache-Control', async () => {
  assert.ok(fs.existsSync(path.join(ROOT, 'pages/api/commander-brag-card.js')));
  assert.equal(
    deployedRewrite('/api/commander-brag-card'),
    null,
    '/api/commander-brag-card must NEVER be rewritten to commander.smarter.poker by vercel.json'
  );
  assert.equal(
    deployedRewrite('/api/commander/notifications/my'),
    'https://commander.smarter.poker/api/notifications/my',
    'canonical /api/commander/:path* rewrite remains intact'
  );

  if (typeof vm.SourceTextModule === 'function') {
    await runBragCardRouteMatrix();
  } else {
    // When invoked under plain `node --test` without `--experimental-vm-modules`,
    // execute the VM route harness in a subprocess with `--experimental-vm-modules`
    // so every behavioral route assertion runs for real under both invocations.
    const selfUrl = import.meta.url;
    execFileSync(
      process.execPath,
      [
        '--experimental-vm-modules',
        '--input-type=module',
        '-e',
        `import { runBragCardRouteMatrixSubprocess } from ${JSON.stringify(selfUrl)}; await runBragCardRouteMatrixSubprocess();`,
      ],
      { cwd: ROOT, stdio: 'inherit', env: { ...process.env, BRAG_CARD_SUBPROCESS: '1' } }
    );
  }
});

export async function runBragCardRouteMatrixSubprocess() {
  await runBragCardRouteMatrix();
}

// ── 2. BragCardModal & Session History Share Wiring ──────────────────────────

test('P2-32: BragCardModal renders Verified By Club Commander seal, QR code, Copy Verified Link, and navigator.share, wired in history/index.js', () => {
  const modalSrc = read('src/components/commander/BragCardModal.jsx');
  assert.match(modalSrc, /Verified By Club Commander/);
  assert.match(modalSrc, /QRCode\.toDataURL/);
  assert.match(modalSrc, /Copy Verified Link/);
  assert.match(modalSrc, /navigator\.share/);
  assert.match(modalSrc, /\/api\/commander-brag-card/);

  const historySrc = read('pages/hub/commander/history/index.js');
  assert.match(historySrc, /BragCardModal/);
  assert.match(historySrc, /Share Brag Card/);
  assert.match(historySrc, /kind="verified_session"/);
});

// ── 3. Unified Commander + World Hub Notifications ───────────────────────────

test('P2-32: notifications/index.js unifies Club Room + World Hub feeds, deduplicates, sorts newest-first, routes mutations by source with !res.ok rollback, and links to /hub/notifications', () => {
  const unified = mergeUnifiedCommanderNotifications({
    commanderRows: [
      {
        id: 'cmd-1',
        notification_type: 'seat_called',
        title: 'Your Seat Is Ready At $1/$3 NLH',
        message: 'Report To Desk Within 5 Minutes',
        poker_venues: { name: 'The Lodge Card Club' },
        created_at: '2026-12-26T20:00:00Z',
        read_at: null,
      },
    ],
    hubRows: [
      // Duplicate of cmd-1 within same minute -> deduplicated
      {
        id: 'hub-dup',
        type: 'seat_called',
        title: 'Your Seat Is Ready At $1/$3 NLH',
        message: 'Report To Desk Within 5 Minutes',
        created_at: '2026-12-26T20:00:12Z',
        read: false,
      },
      // Unrelated social post like -> filtered out of Commander view
      {
        id: 'hub-social-like',
        type: 'like',
        title: 'Alex Liked Your Post',
        created_at: '2026-12-26T21:00:00Z',
        read: false,
      },
      // Relevant World Hub tournament notification (newer than cmd-1) -> kept & sorted first
      {
        id: 'hub-tourn-1',
        type: 'tournament',
        title: 'Late Registration Closing Soon',
        message: 'Friday Monster Stack Closes In 15 Minutes',
        data: { venue_name: 'Texas Card House', tournament_id: 't-99' },
        link: '/hub/commander/tournament/t-99/clock',
        created_at: '2026-12-26T20:30:00Z',
        read: false,
      },
    ],
    normalizeCommanderRow: normalizePlayerNotificationRow,
  });

  assert.equal(unified.length, 2);
  assert.equal(unified[0].id, 'world_hub:hub-tourn-1');
  assert.equal(unified[0].source, 'world_hub');
  assert.equal(unified[0].source_label, 'World Hub');
  assert.equal(unified[0].venue_name, 'Texas Card House');

  assert.equal(unified[1].id, 'commander:cmd-1');
  assert.equal(unified[1].source, 'commander');
  assert.equal(unified[1].source_label, 'Club Room');
  assert.equal(unified[1].venue_name, 'The Lodge Card Club');

  // Source-aware mutation targets
  const hubMarkRead = resolveNotificationMutationTarget(unified[0], 'mark_read');
  assert.equal(hubMarkRead.url, '/api/notifications/mark-read');
  assert.equal(hubMarkRead.method, 'POST');
  assert.deepEqual(hubMarkRead.body, { notificationId: 'hub-tourn-1' });

  const hubDelete = resolveNotificationMutationTarget(unified[0], 'delete');
  assert.equal(hubDelete.url, '/api/notifications/delete');
  assert.equal(hubDelete.method, 'POST');
  assert.deepEqual(hubDelete.body, { id: 'hub-tourn-1' });

  const cmdMarkRead = resolveNotificationMutationTarget(unified[1], 'mark_read');
  assert.equal(cmdMarkRead.url, '/api/commander/notifications/cmd-1');
  assert.equal(cmdMarkRead.method, 'PATCH');

  const cmdDelete = resolveNotificationMutationTarget(unified[1], 'delete');
  assert.equal(cmdDelete.url, '/api/commander/notifications/cmd-1');
  assert.equal(cmdDelete.method, 'DELETE');

  const notifPageSrc = read('pages/hub/commander/notifications/index.js');
  assert.match(notifPageSrc, /\/api\/commander\/notifications\/my/);
  assert.match(notifPageSrc, /\/api\/notifications\/feed/);
  assert.match(notifPageSrc, /Open All World Hub Notifications/);
  assert.match(notifPageSrc, /\/hub\/notifications/);
  assert.match(notifPageSrc, /if\s*\(!res\.ok\)/);
});

// ── 4. 1-Tap Completed Session Sync Into World Hub Bankroll Tracker ──────────

test('P2-32: 1-tap Bankroll sync builds valid poker_cash payload tagged with [Commander Session <id>], prevents double-posting, and checks res.ok', () => {
  // Rejects active session
  const activeAttempt = buildBankrollSessionImportPayload(
    { id: 's-active', status: 'active', total_buyin: 300 },
    '450'
  );
  assert.equal(activeAttempt.ok, false);

  // Rejects blank or negative cash-out
  assert.equal(
    buildBankrollSessionImportPayload({ id: 's-1', status: 'completed', total_buyin: 300 }, '').ok,
    false
  );
  assert.equal(
    buildBankrollSessionImportPayload({ id: 's-1', status: 'completed', total_buyin: 300 }, '-25').ok,
    false
  );

  // Builds compliant bankroll_ledger import payload
  const valid = buildBankrollSessionImportPayload(
    {
      id: 'sess-77',
      venue_id: 1828,
      venue_name: 'The Lodge Card Club',
      status: 'completed',
      total_buyin: 500,
      stakes: '$2/$5',
      game_type: 'nlh',
      check_in_at: '2026-12-26T18:00:00Z',
      check_out_at: '2026-12-26T23:00:00Z',
    },
    '1125.50'
  );
  assert.equal(valid.ok, true);
  assert.equal(valid.payload.category, 'poker_cash');
  assert.equal(valid.payload.buy_in, 500);
  assert.equal(valid.payload.cash_out, 1125.5);
  assert.equal(valid.payload.entry_date, '2026-12-26');
  assert.match(valid.payload.notes, /\[Commander Session sess-77\]/);

  // Extracts already-synced IDs from external_ref and notes
  const syncedSet = extractSyncedCommanderSessionIds([
    { external_ref: 'commander:sess-77', notes: '' },
    { external_ref: null, notes: '[Commander Session sess-88] Synced From Club Commander' },
  ]);
  assert.equal(syncedSet.has('sess-77'), true);
  assert.equal(syncedSet.has('sess-88'), true);
  assert.equal(syncedSet.has('sess-99'), false);

  const historySrc = read('pages/hub/commander/history/index.js');
  assert.match(historySrc, /\/api\/bankroll\/import-commander-session/);
  assert.match(historySrc, /Sync To Bankroll/);
  assert.match(historySrc, /Synced To Bankroll/);
  assert.match(historySrc, /if\s*\(!res\.ok\s*\|\|\s*!json\?\.success\)/);
});

// ── 5. P2-25 Masked W-2G Tax Vault Display & Ciphertext Stripping ────────────

test('P2-25: Tax Center masks tin_last4, renders Signed date and IRS Form W-2G Certified badge, and strips all raw TIN/SSN/ciphertext fields', () => {
  const normalized = normalizeW2gTaxEvent({
    id: 'w2g-901',
    event_name: 'Main Event Final Table',
    venue_name: 'The Lodge Card Club',
    event_date: '2026-12-20',
    gross_amount_cents: 1250000,
    buy_in_cents: 50000,
    net_amount_cents: 1200000,
    withholding_amount_cents: 288000,
    tin_last4: '6789',
    signed_at: '2026-12-20T22:15:00Z',
    w2g_generated: true,
    // Adversarial sensitive fields that MUST NEVER survive normalization
    tin: '123-45-6789',
    ssn: '123456789',
    raw_tin: '123456789',
    tin_ciphertext: 'AES256GCM:SECRET_CIPHERTEXT_PAYLOAD',
    tin_encrypted: 'ENC_BLOB_999',
    encrypted_tin: 'ENC_BLOB_888',
    signature_data: 'data:image/png;base64,RAW_SIG_BYTES',
  });

  assert.equal(normalized.tin_last4, '6789');
  assert.equal(normalized.masked_tin_label, 'TIN On File: ***-**-6789');
  assert.match(normalized.signed_date_label, /^Signed /);
  assert.equal(normalized.w2g_certified, true);
  assert.equal(normalized.gross_winnings, 12500);
  assert.equal(normalized.net_reportable, 12000);
  assert.equal(normalized.federal_withholding, 2880);

  const serialized = JSON.stringify(normalized);
  for (const forbiddenSecret of [
    '123-45-6789',
    '123456789',
    'SECRET_CIPHERTEXT_PAYLOAD',
    'ENC_BLOB_999',
    'ENC_BLOB_888',
    'RAW_SIG_BYTES',
  ]) {
    assert.equal(
      serialized.includes(forbiddenSecret),
      false,
      `normalized W-2G object must never contain sensitive token ${forbiddenSecret}`
    );
  }

  // Rejects accidentally unmasked 9-digit string passed in tin_last4
  const malformedLast4 = normalizeW2gTaxEvent({
    id: 'w2g-902',
    tin_last4: '123456789',
  });
  assert.equal(malformedLast4.tin_last4, null);
  assert.equal(malformedLast4.masked_tin_label, null);

  const taxCenterSrc = read('pages/hub/commander/tax-center.js');
  assert.match(taxCenterSrc, /TIN On File: \*\*\*-\*\*-\{ev\.tin_last4\}/);
  assert.match(taxCenterSrc, /IRS Form W-2G Certified/);
  assert.match(taxCenterSrc, /ev\.signed_date_label/);
  assert.doesNotMatch(taxCenterSrc, /ev\.(?:tin|ssn|raw_tin|tin_ciphertext|tin_encrypted|encrypted_tin)\b/);
});

// ── 6. P2-31 Calibrated P50-P80 Wait-Time Ranges ─────────────────────────────

test('P2-31: calibrated P50-P80 wait-time ranges normalize to ASCII hyphens and wire into waitlist/[venueId].js and venues/[id].js', () => {
  const map = normalizeWaitTimePredictions({
    success: true,
    data: {
      predictions: [
        {
          game_type: 'nlhe',
          stakes: '1/3',
          p50_minutes: 15,
          p80_minutes: 30,
          range_label: '15\u201330 min', // upstream en-dash sanitized to ASCII '-'
          confidence: 0.82,
          current_waitlist: 6,
        },
        {
          game_type: 'plo',
          stakes: '$2/$5',
          estimated_minutes: 25,
          confidence: 0.6,
          current_waitlist: 3,
        },
      ],
    },
  });

  const nlhMatch = matchWaitTimePrediction(map, 'NLH', '$1/$3');
  assert.ok(nlhMatch);
  assert.equal(nlhMatch.range_label, '15-30 Min');
  assert.equal(nlhMatch.confidence_label, 'High Confidence');
  assert.doesNotMatch(nlhMatch.range_label, /[\u2013\u2014]/);

  const ploMatch = matchWaitTimePrediction(map, 'plo4', '2/5');
  assert.ok(ploMatch);
  assert.match(ploMatch.range_label, /^\d+-\d+ Min$/);
  assert.equal(ploMatch.confidence_label, 'Calibrated');

  assert.equal(matchWaitTimePrediction(map, 'stud', '10/20'), null);
  assert.deepEqual(normalizeWaitTimePredictions(null), {});

  const waitlistSrc = read('pages/hub/commander/waitlist/[venueId].js');
  const venueDetailSrc = read('pages/hub/commander/venues/[id].js');
  assert.match(waitlistSrc, /\/api\/commander\/ai\/wait-time\/\$\{encodeURIComponent\(venueId\)\}/);
  assert.match(waitlistSrc, /normalizeWaitTimePredictions/);
  assert.match(venueDetailSrc, /\/api\/commander\/ai\/wait-time\/\$\{encodeURIComponent\(id\)\}/);
  assert.match(venueDetailSrc, /normalizeWaitTimePredictions/);
});

// ── 7. P2-23 Tournament Dinner-Break Pre-Order Panel ─────────────────────────

test('P2-23: services/index.js wires Tournament Dinner Pre-Order across Wave 1-3 and comps/prepaid/cash_at_counter', () => {
  assert.deepEqual(
    DINNER_PICKUP_WAVES.map((w) => w.value),
    ['Wave 1', 'Wave 2', 'Wave 3']
  );
  assert.deepEqual(
    DINNER_PAYMENT_METHODS.map((p) => p.value),
    ['comps', 'prepaid', 'cash_at_counter']
  );

  const invalid = buildDinnerPreorderPayload({
    tournamentId: '',
    pickupWave: 'Wave 1',
    paymentMethod: 'comps',
    cartEntries: [],
  });
  assert.equal(invalid.ok, false);

  const valid = buildDinnerPreorderPayload({
    tournamentId: 'tourn-2026-main',
    venueId: 1828,
    pickupWave: 'Wave 2',
    paymentMethod: 'comps',
    notes: 'No Onions',
    cartEntries: [
      { item: { id: 'm-1', name: ' Ribeye Steak Box ', price: 24.5 }, qty: 1 },
      { item: { id: 'm-2', name: 'Iced Tea', price: 3 }, qty: 2 },
    ],
  });
  assert.equal(valid.ok, true);
  assert.equal(
    valid.endpoint,
    '/api/commander/tournaments/tourn-2026-main/dinner-preorders'
  );
  assert.equal(valid.payload.pickup_wave, 'Wave 2');
  assert.equal(valid.payload.payment_method, 'comps');
  assert.equal(valid.payload.items.length, 2);
  assert.equal(valid.payload.items[0].price_cents, 2450);

  const servicesSrc = read('pages/hub/commander/services/index.js');
  assert.match(servicesSrc, /Tournament Dinner Pre-Order/);
  assert.match(servicesSrc, /router\.query\?\.tournament_id/);
  assert.match(servicesSrc, /buildDinnerPreorderPayload/);
  assert.match(servicesSrc, /dinner-preorder-wave-badge/);
  assert.match(servicesSrc, /Authorization:\s*`Bearer \$\{token\}`/);
});

// ── 8. Strict Copy & Source Hygiene Law Across All Touched Files ─────────────

test('Hygiene Law: zero emojis, zero em/en-dashes (U+2014 / U+2013), and zero .single() across all Phase-2 ecosystem files', () => {
  const emojiRe = /\p{Extended_Pictographic}/u;
  const dashRe = /[\u2012\u2013\u2014\u2015]/;

  for (const rel of TOUCHED_FILES) {
    const src = read(rel);
    assert.equal(dashRe.test(src), false, `${rel} must contain zero em-dashes or en-dashes`);
    assert.equal(emojiRe.test(src), false, `${rel} must contain zero emojis`);
    assert.equal(/\.single\s*\(/.test(src), false, `${rel} must never call .single()`);
  }

  // Protected files must remain completely untouched
  const forbiddenDirty = execFileSync(
    'git',
    ['status', '--porcelain', '--', '.github/workflows/global-footer-e2e.yml', 'e2e/trivia-pwa-rollback.spec.ts', 'package.json'],
    { cwd: ROOT, encoding: 'utf8' }
  ).trim();
  assert.equal(forbiddenDirty, '', 'protected workflow, e2e spec, and package.json must remain untouched');
});
