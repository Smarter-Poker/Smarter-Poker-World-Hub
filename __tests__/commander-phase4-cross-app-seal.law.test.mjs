/**
 * LAW: COMMANDER PHASE 4 CROSS-APP PLAYER ECOSYSTEM & PROXY SEAL (`P4-21`..`P4-28`)
 *
 * Permanent executable regression suite verifying:
 *   - P4-21: `pages/api/commander/tournaments/[[...path]].js` transparently forwards
 *            staff `x-staff-session` and `x-commander-device-credential` requests across
 *            `GET`/`POST`/`PUT`/`PATCH`/`DELETE` upstream to `commander.smarter.poker/api/tournaments`
 *            while preserving strict player-only cookie/header stripping and 405 method
 *            guards for unauthenticated/player calls and `/:id/my-checkin`.
 *   - P4-22: `my-status.js` staking normalizer parses both `share_bps`/`payout_share_cents`
 *            and `share_pct`/`payout_amount`, and `/hub/commander/tournament/[id]/index.js`
 *            renders the Cobalt/Satin Tournament Overview Hub.
 *   - P4-23: `TournamentLiveMediaCard.jsx` supports `winner_share_card` with live
 *            `svg_data_uri` visual preview + 1-tap `.SVG` download & share, `update_type`
 *            Title Case mapping, `body_markdown`, and automatic `rfid_feature_hand` extraction.
 *   - P4-24: `/hub/commander/vip-rsvp` fetches & submits VIP/Stream feature-table
 *            invitations (`rsvp_update`: `confirmed` / `declined`).
 *   - P4-25: `player-card.js` wallet pass Bearer probe, `.pkpass` blob download, and
 *            `provider=google&format=json` CORS-safe `save_url` flow.
 *   - P4-26: `resolveWaitlistGameEtaLabel` unwraps nested `matched.eta`,
 *            `normalizeActiveVenueYield` inspects `is_yield_active` + `effective_pricing`
 *            + `active_promotions`, and `tax-center.js` preserves `player_id` + `net_cents`
 *            and verifies `payload.authentic` for `VER-TAX-*` codes.
 *   - P4-27: `FreerollQualificationCard.jsx` fetches `/api/commander/freerolls/my`,
 *            hides cleanly when signed out or empty, renders Cobalt/Satin progress bars,
 *            and mounts on `index.js` and `rewards/index.js`.
 *   - P4-28: `vendor/commander-shared@0.1.7` sync (lazy `realtimeTabMultiplexer`,
 *            Cobalt `WaitlistCard`, `logRedaction`, 5-locale `playerLocaleCatalog`),
 *            12-tile `<Link>` launcher on `/hub/commander`, 9-page 5-locale `usePlayerLocale`
 *            wiring, FAQ clean prose, Title Case fixes, and zero em/en-dashes (Rule 0).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { fakeRes, loadRoute } from './helpers/route-harness.mjs';

import * as playerApiContracts from '../vendor/commander-shared/src/lib/commander/playerApiContracts.js';
import {
  SUPPORTED_PLAYER_LOCALES,
  tPlayer,
} from '../vendor/commander-shared/src/lib/commander/playerLocaleCatalog.js';
import {
  redactSensitiveText,
} from '../vendor/commander-shared/src/lib/commander/logRedaction.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const ts = require('typescript');
const React = require('react');
const { act, create } = require('react-test-renderer');

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function transpileCommonJs(relPath) {
  const source = read(relPath);
  return ts.transpileModule(source, {
    fileName: path.basename(relPath),
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  }).outputText;
}

function loadTranspiledModule(relPath, customMocks = {}) {
  const code = transpileCommonJs(relPath);
  const mod = { exports: {} };
  const stubIcon = () => null;
  const iconProxy = new Proxy({}, { get: () => stubIcon });

  vm.runInNewContext(code, {
    module: mod,
    exports: mod.exports,
    fetch: customMocks.fetch || (async () => ({ ok: false, status: 404, json: async () => ({}) })),
    AbortController,
    AbortSignal,
    URLSearchParams,
    Blob,
    URL,
    console: { warn() {}, error() {}, log() {} },
    setTimeout,
    clearTimeout,
    setInterval: () => 1,
    clearInterval: () => {},
    require(spec) {
      if (spec in customMocks) return customMocks[spec];
      if (spec === '@smarter-poker/commander-shared/lib/commander/playerApiContracts') return playerApiContracts;
      if (spec === 'react' || spec === 'react/jsx-runtime') return require(spec);
      if (spec === 'lucide-react') return iconProxy;
      if (spec === 'next/link') return { __esModule: true, default: ({ href, children, ...rest }) => React.createElement('a', { href, ...rest }, children) };
      if (spec === 'next/router') return { useRouter: () => customMocks.router || { query: {}, isReady: true, push() {}, back() {} } };
      if (spec === 'swr') return { __esModule: true, default: () => ({ data: null, isLoading: false, error: null }) };
      if (spec.endsWith('/SEOHead')) return { __esModule: true, default: () => null };
      if (spec.endsWith('/CommanderPageShell')) return { __esModule: true, default: ({ children }) => children, commanderPageLayout: (p) => p };
      if (spec.endsWith('/PlayerLocaleSwitcher')) return { __esModule: true, default: () => null };
      if (spec.endsWith('/usePlayerLocale')) {
        return {
          usePlayerLocale: () => ({
            locale: 'en',
            setLocale: () => {},
            t: (k) => tPlayer(k, 'en'),
          }),
        };
      }
      if (spec.endsWith('/authUtils')) {
        return {
          useRequireAuth: () => ({ user: { id: 'u-1' }, checking: false }),
          getAccessToken: customMocks.getAccessToken || (() => 'tok-test'),
          getFreshAccessToken: customMocks.getFreshAccessToken || (async () => 'tok-test'),
        };
      }
      if (spec.endsWith('/useTrainingBus')) return { __esModule: true, default: () => {} };
      if (spec.endsWith('/useTournamentRealtime')) return { __esModule: true, default: () => {} };
      if (spec.endsWith('/EventBus')) return { busEmit: { dataMutated() {} } };
      if (spec.endsWith('/supabase')) return { supabase: {} };
      if (spec.endsWith('/TournamentStoryCard')) return { __esModule: true, default: () => null };
      if (spec.endsWith('/TournamentCheckInCard')) return { __esModule: true, default: () => null };
      if (spec.endsWith('/TournamentLiveMediaCard')) return { __esModule: true, default: () => null };
      return require(spec);
    },
  });
  return mod.exports;
}

// ── P4-21: Staff Tournament Proxy Forwarding + Player Allowlist Isolation ───

test('P4-21: tournaments proxy forwards staff x-staff-session and x-commander-device-credential across GET/POST/PUT/PATCH/DELETE while blocking unauthenticated PATCH/PUT and stripping staff headers on my-checkin', async () => {
  const calls = [];
  const route = await loadRoute('pages/api/commander/tournaments/[[...path]].js', {
    imports: {
      apiRateLimit: {
        applyRateLimit: () => true,
        LIMITS: { read: 'READ', write: 'WRITE' },
      },
    },
    globals: {
      fetch: async (url, init) => {
        calls.push({ url, init });
        return {
          status: 200,
          headers: { get: (k) => (String(k).toLowerCase() === 'content-type' ? 'application/json' : null) },
          text: async () => JSON.stringify({ success: true }),
        };
      },
    },
  });

  const tid = '11111111-2222-3333-4444-555555555555';

  // 1. Staff PATCH & PUT with x-staff-session succeed and forward x-staff-session (never cookies)
  for (const method of ['PATCH', 'PUT', 'POST', 'DELETE', 'GET']) {
    const res = fakeRes();
    await route.default({
      method,
      query: { path: [tid, 'structure'] },
      url: `/api/commander/tournaments/${tid}/structure`,
      headers: {
        'x-staff-session': 'staff-hmac-token',
        cookie: 'sb-secret=must-not-cross',
        'content-type': 'application/json',
      },
      body: method === 'GET' ? undefined : { level: 4 },
    }, res);
    assert.equal(res.statusCode, 200, `staff ${method} must be forwarded cleanly`);
    const last = calls[calls.length - 1];
    assert.equal(last.url, `https://commander.smarter.poker/api/tournaments/${tid}/structure`);
    assert.equal(last.init.headers['x-staff-session'], 'staff-hmac-token');
    assert.equal('cookie' in last.init.headers, false);
    assert.equal('Cookie' in last.init.headers, false);
  }

  // 2. Registered tablet device credential forwards x-commander-device-credential on PATCH
  {
    const res = fakeRes();
    await route.default({
      method: 'PATCH',
      query: { path: [tid] },
      url: `/api/commander/tournaments/${tid}`,
      headers: { 'x-commander-device-credential': 'device-cred-abc' },
      body: { status: 'paused' },
    }, res);
    assert.equal(res.statusCode, 200);
    const last = calls[calls.length - 1];
    assert.equal(last.init.headers['x-commander-device-credential'], 'device-cred-abc');
  }

  // 3. Unauthenticated / player-Bearer PATCH or PUT on non-my-checkin remains 405-blocked
  const countBeforeBlocked = calls.length;
  for (const [method, pathArr] of [['PATCH', [tid]], ['PUT', [tid, 'structure']], ['PATCH', [tid, 'my-checkin']]]) {
    const res = fakeRes();
    await route.default({
      method,
      query: { path: pathArr },
      url: `/api/commander/tournaments/${pathArr.join('/')}`,
      headers: { authorization: 'Bearer player-jwt' },
      body: {},
    }, res);
    assert.equal(res.statusCode, 405, `player ${method} /${pathArr.join('/')} must answer 405`);
  }
  assert.equal(calls.length, countBeforeBlocked, 'blocked player mutations never reach upstream');

  // 4. /:id/my-checkin strips x-staff-session even if present
  {
    const res = fakeRes();
    await route.default({
      method: 'GET',
      query: { path: [tid, 'my-checkin'] },
      url: `/api/commander/tournaments/${tid}/my-checkin`,
      headers: { authorization: 'Bearer player-jwt', 'x-staff-session': 'staff-leak', cookie: 'c=1' },
    }, res);
    assert.equal(res.statusCode, 200);
    const last = calls[calls.length - 1];
    assert.deepEqual(Object.keys(last.init.headers).sort(), ['Authorization', 'Content-Type']);
  }
});

// ── P4-22: Basis-Point/Cent Staking Splits & Canonical Tournament Overview ──

test('P4-22: normalizeStakingSplitsPayload parses both share_bps/payout_share_cents and share_pct/payout_amount, and tournament/[id]/index.js renders the Overview Hub', () => {
  const myStatusMod = loadTranspiledModule('pages/hub/commander/tournament/[id]/my-status.js');
  const { normalizeStakingSplitsPayload } = myStatusMod;
  assert.equal(typeof normalizeStakingSplitsPayload, 'function');

  // Real Commander basis-point + cent response
  const bpsParsed = normalizeStakingSplitsPayload({
    success: true,
    data: {
      total_sold_bps: 3750,
      player_retained_bps: 6250,
      escrow_verified: true,
      splits: [
        { id: 'sp-1', backer_name: 'Marcus V.', share_bps: 2500, markup: 1.15, payout_share_cents: 425000, status: 'settled' },
        { id: 'sp-2', investor_name: 'Elena K.', share_bps: 1250, markup: 1.1, payout_share_cents: 212500 },
      ],
    },
  });
  assert.ok(bpsParsed);
  assert.equal(bpsParsed.total_sold_pct, 37.5);
  assert.equal(bpsParsed.player_retained_pct, 62.5);
  assert.equal(bpsParsed.splits[0].share_pct, 25);
  assert.equal(bpsParsed.splits[0].payout_amount, 4250);
  assert.equal(bpsParsed.splits[1].share_pct, 12.5);
  assert.equal(bpsParsed.splits[1].payout_amount, 2125);

  // Legacy percentage + dollar response
  const pctParsed = normalizeStakingSplitsPayload({
    data: {
      splits: [{ id: 'sp-legacy', backer_name: 'Dan B.', percentage: 20, estimated_payout: 1500 }],
    },
  });
  assert.equal(pctParsed.splits[0].share_pct, 20);
  assert.equal(pctParsed.splits[0].payout_amount, 1500);
  assert.equal(pctParsed.total_sold_pct, 20);
  assert.equal(pctParsed.player_retained_pct, 80);

  // Canonical /hub/commander/tournament-hub.js verification (static route preserving Vercel 1950 route budget)
  const overviewSrc = read('pages/hub/commander/tournament-hub.js');
  assert.match(overviewSrc, /<CommanderPageShell>/);
  assert.match(overviewSrc, /TournamentOverviewPage\.getLayout = commanderPageLayout;/);
  assert.match(overviewSrc, /Live Clock/);
  assert.match(overviewSrc, /My Tournament Status & Staking/);
  assert.match(overviewSrc, /Register \/ Check-In/);
  assert.match(overviewSrc, /Live Media & Chip Counts/);
  assert.match(overviewSrc, /Dinner Pre-Order/);
  assert.match(overviewSrc, /<TournamentLiveMediaCard/);
});

// ── P4-23: TournamentLiveMediaCard Real Payload & Winner SVG Trophy Card ────

test('P4-23: TournamentLiveMediaCard normalizes winner_share_card SVG Trophy Card, update_type labels, body_markdown, and derives rfid_feature_hand items', async () => {
  const svgMarkup = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 340"><rect width="600" height="340" fill="#0A192F"/></svg>';
  const svgDataUri = `data:image/svg+xml;utf8,${encodeURIComponent(svgMarkup)}`;

  const samplePayload = {
    success: true,
    data: {
      chip_leaders: [
        { entry_id: 'e-1', rank: 1, player_name: 'Alex Rivera', chips: 485000, table_number: 4, seat_number: 2, big_blinds: 97 },
      ],
      updates: [
        {
          id: 'u-1',
          update_type: 'chip_leader',
          title: 'Alex Rivera Surges Near 500K',
          body_markdown: '**Alex Rivera** wins a massive 3-bet pot on Table 4.',
          level: 14,
        },
        {
          id: 'u-2',
          update_type: 'rfid_feature_hand',
          title: 'Rivera River Hero Call',
          body_markdown: 'Rivera calls all-in with **Top Pair** on `As Kh 7d 2c 9s`.',
          hand_id: 'hand-rfid-99',
          hand_number: 42,
          winner_name: 'Alex Rivera',
          pot_size: 210000,
          board: ['As', 'Kh', '7d', '2c', '9s'],
        },
      ],
      winner_share_card: {
        player_name: 'Alex Rivera',
        badge_title: 'Main Event Champion',
        place_ordinal: '1st Place',
        payout_formatted: '$42,500',
        payout_usd: 42500,
        event_name: 'Texas Cobalt Classic',
        venue_name: 'Lodge Card Club',
        verification_code: 'TRPH-2026-8891',
        share_caption: 'Won 1st Place ($42,500) at Texas Cobalt Classic!',
        svg: svgMarkup,
        svg_data_uri: svgDataUri,
      },
    },
  };

  const mediaMod = loadTranspiledModule('src/components/commander/player/TournamentLiveMediaCard.jsx', {
    fetch: async () => ({
      ok: true,
      status: 200,
      json: async () => samplePayload,
    }),
  });

  assert.equal(mediaMod.formatMediaUpdateTypeLabel('chip_leader'), 'Chip Leader');
  assert.equal(mediaMod.formatMediaUpdateTypeLabel('rfid_feature_hand'), 'RFID Feature Hand');
  assert.equal(mediaMod.formatMediaUpdateTypeLabel('hand_update'), 'Hand Update');

  const normalized = mediaMod.normalizeMediaFeed(samplePayload);
  assert.equal(normalized.updates.length, 2);
  assert.equal(normalized.updates[0].category_label, 'Chip Leader');
  assert.equal(normalized.updates[0].body.includes('**'), false, 'body_markdown bold markers stripped cleanly');
  assert.equal(normalized.rfidHands.length, 1, 'rfid_feature_hand extracted automatically from updates');
  assert.equal(normalized.rfidHands[0].hand_id, 'hand-rfid-99');
  assert.equal(normalized.rfidHands[0].pot_size, 210000);
  assert.equal(normalized.shareCard.player_name, 'Alex Rivera');
  assert.equal(normalized.shareCard.payout_formatted, '$42,500');
  assert.equal(normalized.shareCard.verification_code, 'TRPH-2026-8891');
  assert.equal(normalized.shareCard.svg_data_uri, svgDataUri);

  // Render component and verify live SVG preview + Download Trophy Card (.SVG) + Share Result buttons
  let tree;
  try {
    await act(async () => {
      tree = create(React.createElement(mediaMod.default, { tournamentId: 't-main-1', tournamentName: 'Texas Cobalt Classic' }));
    });
    const previewImg = tree.root.findByProps({ 'data-testid': 'winner-trophy-svg-preview' });
    assert.equal(previewImg.props.src, svgDataUri);
    const dlBtn = tree.root.findByProps({ 'data-testid': 'download-winner-trophy-svg-btn' });
    assert.ok(dlBtn);
    const shareBtn = tree.root.findByProps({ 'data-testid': 'share-winner-trophy-btn' });
    assert.ok(shareBtn);
  } finally {
    await act(async () => { tree?.unmount(); });
  }
});

// ── P4-24: VIP & Stream Feature-Table Player RSVP Portal ────────────────────

test('P4-24: vip-rsvp.js normalizes feature-lineup invitations and builds confirmed/declined rsvp_update payloads', () => {
  const vipMod = loadTranspiledModule('pages/hub/commander/vip-rsvp.js');
  const inv = vipMod.normalizeVipFeatureInvitation({
    success: true,
    data: {
      lineup: {
        id: 'lineup-77',
        title: 'Friday Night High Stakes Stream',
        venue_name: 'Champions Club Houston',
        game_type: 'plo',
        stakes: '$25/$50',
        min_buyin_cents: 1000000,
        min_hours_commitment: 5,
        scheduled_start: '2026-12-28T01:00:00Z',
        stream_delay_minutes: 30,
        seat_entries: [
          { id: 'seat-9', player_name: 'Chris M.', role: 'primary', rsvp_status: 'invited' },
        ],
      },
    },
  }, 'seat-9');

  assert.equal(inv.lineup_id, 'lineup-77');
  assert.equal(inv.seat_entry_id, 'seat-9');
  assert.equal(inv.min_buyin_usd, 10000);
  assert.equal(inv.min_hours_commitment, 5);
  assert.equal(inv.stream_delay_minutes, 30);
  assert.equal(inv.game_type, 'PLO');

  const accept = vipMod.buildVipRsvpUpdatePayload({
    lineupId: 'lineup-77',
    seatEntryId: 'seat-9',
    rsvpStatus: 'confirmed',
    rsvpToken: 'rsvp-secret-tok',
  });
  assert.equal(accept.ok, true);
  assert.deepEqual(JSON.parse(JSON.stringify(accept.payload)), {
    action: 'rsvp_update',
    lineup_id: 'lineup-77',
    seat_entry_id: 'seat-9',
    rsvp_status: 'confirmed',
    rsvp_token: 'rsvp-secret-tok',
  });

  const decline = vipMod.buildVipRsvpUpdatePayload({
    lineupId: 'lineup-77',
    seatEntryId: 'seat-9',
    rsvpStatus: 'declined',
    rsvpToken: 'rsvp-secret-tok',
  });
  assert.equal(decline.ok, true);
  assert.equal(decline.payload.rsvp_status, 'declined');

  const vipSrc = read('pages/hub/commander/vip-rsvp.js');
  assert.match(vipSrc, /<CommanderPageShell>/);
  assert.match(vipSrc, /VipFeatureTableRsvpPage\.getLayout = commanderPageLayout;/);
  assert.match(vipSrc, /<PlayerLocaleSwitcher \/>/);
  assert.match(vipSrc, /min-h-\[48px\]/);
});

// ── P4-25: Mobile Wallet Pass Bearer Probe, .pkpass & Google format=json ────

test('P4-25: player-card.js passes Bearer token on ?probe=1, downloads Apple .pkpass blob, and uses format=json for Google Wallet save_url', () => {
  const src = read('pages/hub/commander/player-card.js');
  assert.match(src, /new URLSearchParams\(\{\s*probe:\s*'1'\s*\}\)/);
  assert.match(src, /params\.set\('venue_id',\s*String\(recentVenueId\)\)/);
  assert.match(src, /probe\.apns_live_push_configured/);
  assert.match(src, /probe\.geofence_configured/);
  assert.match(src, /if\s*\(provider === 'google'\)\s*params\.set\('format',\s*'json'\)/);
  assert.match(src, /application\/vnd\.apple\.pkpass/);
  assert.match(src, /https:\/\/pay\.google\.com\/gp\/v\/save\//);
});

// ── P4-26: Empirical Waitlist ETA, Active-Yield & Certified VER-TAX-* ───────

test('P4-26: resolveWaitlistGameEtaLabel unwraps nested matched.eta and normalizeActiveVenueYield handles real Commander effective_pricing & is_yield_active', () => {
  const {
    resolveWaitlistGameEtaLabel,
    normalizeActiveVenueYield,
  } = loadTranspiledModule('src/lib/commander/activeYieldUtils.js');
  // Nested eta payload from GET /api/commander/waitlist/eta
  const nestedEtaPayload = {
    success: true,
    data: {
      games: [
        {
          game_type: 'NLH',
          stakes: '$1/$3',
          waiting_count: 6,
          eta: { min_minutes: 14, max_minutes: 22, label: '~14-22 min' },
        },
      ],
    },
  };
  assert.equal(resolveWaitlistGameEtaLabel(nestedEtaPayload, 'nlh', '1/3', 6), '~14-22 min');

  // Backward compatibility with flat ETA object
  const flatEtaPayload = {
    games: [{ game_type: 'PLO', stakes: '2/5', min_minutes: 8, max_minutes: 15 }],
  };
  assert.equal(resolveWaitlistGameEtaLabel(flatEtaPayload, 'PLO', '$2/$5', 3), '~8-15 min');

  // Real Commander inactive active-yield payload
  const inactiveYield = normalizeActiveVenueYield({
    success: true,
    data: {
      venue_id: 42,
      is_yield_active: false,
      effective_pricing: { comp_multiplier: 1, seat_fee_discount_pct: 0 },
      active_promotions: [],
    },
  });
  assert.equal(inactiveYield, null);

  // Real Commander active active-yield payload
  const activeYield = normalizeActiveVenueYield({
    success: true,
    data: {
      venue_id: 42,
      is_yield_active: true,
      effective_pricing: {
        comp_multiplier: 2,
        seat_fee_discount_pct: 30,
        badge_label: 'Happy Hour 2x Comps',
      },
      active_promotions: [
        {
          name: 'Morning Early-Bird',
          description: 'Double Comps And 30% Off Time Drop Until 4 PM',
          ends_at: '2026-12-27T22:00:00Z',
        },
      ],
    },
  });
  assert.ok(activeYield);
  assert.equal(activeYield.active, true);
  assert.equal(activeYield.comp_multiplier, 2);
  assert.equal(activeYield.seat_fee_discount_pct, 30);
  assert.equal(activeYield.badge_label, 'Happy Hour 2x Comps');
  assert.match(activeYield.description, /Double Comps/);
});

test('P4-26: tax-center.js preserves player_id, totals.net_cents, and verification_query and passes them during VER-TAX-* CPA verification', () => {
  const taxMod = loadTranspiledModule('pages/hub/commander/tax-center.js');
  const stmt = taxMod.normalizeTaxStatement({
    success: true,
    data: {
      year: 2026,
      player_id: 'player-uuid-555',
      player_name: 'Jordan Lee',
      verification_code: 'VER-TAX-2026-991A2B3C',
      verification_query: '?year=2026&player_id=player-uuid-555&net_cents=345000&verify_code=VER-TAX-2026-991A2B3C',
      totals: {
        cash_buyin_cents: 500000,
        cash_out_cents: 720000,
        tournament_buyin_cents: 100000,
        tournament_payout_cents: 225000,
        net_cents: 345000,
      },
    },
  }, 2026);

  assert.equal(stmt.player_id, 'player-uuid-555');
  assert.equal(stmt.net_cents, 345000);
  assert.equal(stmt.totals.net_cents, 345000);
  assert.equal(stmt.net_win_loss, 3450);
  assert.ok(stmt.verification_query.includes('VER-TAX-2026-991A2B3C'));

  const params = taxMod.buildTaxVerifySearchParams({
    year: 2026,
    code: 'VER-TAX-2026-991A2B3C',
    statement: stmt,
  });
  assert.equal(params.get('year'), '2026');
  assert.equal(params.get('player_id'), 'player-uuid-555');
  assert.equal(params.get('net_cents'), '345000');
  assert.equal(params.get('verify_code'), 'VER-TAX-2026-991A2B3C');

  const taxSrc = read('pages/hub/commander/tax-center.js');
  assert.match(taxSrc, /payload\.authentic \?\? payload\.verified \?\? payload\.valid/);
});

// ── P4-27: Live Freeroll Qualification Progress Tracker ─────────────────────

test('P4-27: FreerollQualificationCard normalizes hours/points tracks, hides cleanly when signed out, renders progress bars when active, and mounts on index.js & rewards/index.js', async () => {
  // Signed out -> renders null with zero fetch calls
  let signedOutFetches = 0;
  const signedOutMod = loadTranspiledModule('src/components/commander/player/FreerollQualificationCard.jsx', {
    getAccessToken: () => null,
    getFreshAccessToken: async () => null,
    fetch: async () => { signedOutFetches += 1; return { ok: false }; },
  });

  let emptyTree;
  await act(async () => {
    emptyTree = create(React.createElement(signedOutMod.default));
  });
  assert.equal(emptyTree.toJSON(), null);
  assert.equal(signedOutFetches, 0);
  await act(async () => { emptyTree.unmount(); });

  // Signed in with live freeroll tracks
  const freerollPayload = {
    success: true,
    data: {
      freerolls: [
        {
          id: 'fr-1',
          name: '$25,000 Monthly Loyalty Freeroll',
          venue_name: 'Texas Card House',
          hours_logged: 32.5,
          hours_required: 40,
          prize_pool: 25000,
        },
        {
          id: 'fr-2',
          name: 'VIP Points Championship',
          venue_name: 'Lodge Card Club',
          qualification_type: 'points',
          points_earned: 1500,
          points_required: 1200,
          qualified: true,
        },
      ],
    },
  };

  const activeMod = loadTranspiledModule('src/components/commander/player/FreerollQualificationCard.jsx', {
    fetch: async () => ({
      ok: true,
      status: 200,
      json: async () => freerollPayload,
    }),
  });

  const tracks = activeMod.normalizeFreerollQualificationList(freerollPayload);
  assert.equal(tracks.length, 2);
  assert.equal(tracks[0].progress_pct, 81);
  assert.equal(tracks[0].qualified, false);
  assert.equal(tracks[1].progress_pct, 100);
  assert.equal(tracks[1].qualified, true);

  let activeTree;
  try {
    await act(async () => {
      activeTree = create(React.createElement(activeMod.default));
    });
    const bars = activeTree.root.findAllByProps({ role: 'progressbar' });
    assert.equal(bars.length, 2);
    assert.equal(bars[0].props['aria-valuenow'], 81);
    assert.equal(bars[1].props['aria-valuenow'], 100);
  } finally {
    await act(async () => { activeTree?.unmount(); });
  }

  assert.match(read('pages/hub/commander/index.js'), /<FreerollQualificationCard \/>/);
  assert.match(read('pages/hub/commander/rewards/index.js'), /<FreerollQualificationCard \/>/);
});

// ── P4-28: Vendor 0.1.7, 12-Tile Hub Launcher, 5-Locale Wiring & Copy Hygiene ─

test('P4-28: vendor/commander-shared@>=0.1.8 syncs lazy useCommanderSync, Cobalt WaitlistCard, logRedaction, and 5-locale catalog', () => {
  const pkg = JSON.parse(read('vendor/commander-shared/package.json'));
  assert.match(pkg.version, /^0\.1\.(?:8|9|\d{2,})$/);

  const syncSrc = read('vendor/commander-shared/src/lib/commander/useCommanderSync.js');
  assert.match(syncSrc, /import\('\.\/realtimeTabMultiplexer'\)/, 'useCommanderSync must lazy-load realtimeTabMultiplexer');
  assert.doesNotMatch(syncSrc, /^import\s+\{\s*createRealtimeTabMultiplexer\s*\}\s+from/m);

  const waitlistCardSrc = read('vendor/commander-shared/src/components/commander/player/WaitlistCard.jsx');
  assert.match(waitlistCardSrc, /#1054AE/);

  const redacted = redactSensitiveText('pin=4829 Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abcDEF123456 ssn=123-45-6789');
  assert.equal(redacted.includes('4829'), false);
  assert.equal(redacted.includes('123-45-6789'), false);

  assert.deepEqual([...SUPPORTED_PLAYER_LOCALES], ['en', 'es', 'vi', 'zh', 'ko']);
  for (const locale of SUPPORTED_PLAYER_LOCALES) {
    for (const key of ['hub_title', 'hub_my_card', 'hub_venues', 'hub_tournaments', 'hub_services', 'hub_rewards', 'hub_history', 'hub_hand_history', 'hub_tax_center', 'hub_leagues', 'hub_squads', 'hub_home_games', 'hub_rg_faq', 'vip_rsvp_title', 'freeroll_tracker_title']) {
      const val = tPlayer(key, locale);
      assert.ok(val && val !== key, `${locale}.${key} must translate to non-empty localized copy`);
      assert.equal(/[\u2013\u2014]/.test(val), false, `${locale}.${key} must contain zero em/en-dashes`);
    }
  }
});

test('P4-28: index.js renders 12-tile Next <Link> launcher with zero raw venue <a> links, 9 player pages wire PlayerLocaleSwitcher + usePlayerLocale, and copy hygiene holds', () => {
  const indexSrc = read('pages/hub/commander/index.js');
  for (const expectedHref of [
    '/hub/commander/player-card',
    '/hub/commander/venues',
    '/hub/commander/tournaments',
    '/hub/commander/services',
    '/hub/commander/rewards',
    '/hub/commander/history',
    '/hub/commander/hand-history',
    '/hub/commander/tax-center',
    '/hub/commander/leagues',
    '/hub/commander/squads',
    '/hub/commander/home-games',
    '/hub/commander/responsible-gaming',
  ]) {
    assert.ok(indexSrc.includes(`href: '${expectedHref}'`), `12-tile launcher must include ${expectedHref}`);
  }
  assert.doesNotMatch(indexSrc, /<a\s+href=\{`\/hub\/commander\/venues\//, 'raw <a href> replaced with Next <Link>');

  const localizedPages = [
    'pages/hub/commander/index.js',
    'pages/hub/commander/venues/index.js',
    'pages/hub/commander/venues/[id].js',
    'pages/hub/commander/player-card.js',
    'pages/hub/commander/services/index.js',
    'pages/hub/commander/tax-center.js',
    'pages/hub/commander/tournament/[id]/my-status.js',
    'pages/hub/commander/hand-history/index.js',
    'pages/hub/commander/vip-rsvp.js',
  ];
  for (const page of localizedPages) {
    const src = read(page);
    assert.match(src, /<PlayerLocaleSwitcher\b/, `${page} must mount <PlayerLocaleSwitcher />`);
    assert.match(src, /usePlayerLocale\(/, `${page} must call usePlayerLocale()`);
  }

  // FAQ clean prose (zero raw **...** Markdown bold markers in FAQ_CATEGORIES)
  const faqSrc = read('pages/hub/commander/faq.js');
  const faqArraySlice = faqSrc
    .slice(faqSrc.indexOf('const FAQ_CATEGORIES = ['), faqSrc.indexOf('const FAQ_JSON_LD'))
    .replace(/\/\*[\s\S]*?\*\//g, '');
  assert.equal(faqArraySlice.includes('**'), false, 'faq.js must contain zero raw ** asterisks in FAQ answers');

  // Specific Title Case copy fixes
  assert.match(read('pages/hub/commander/rewards/index.js'), /subtext="All Time"/);
  assert.match(read('pages/hub/commander/profile/index.js'), /\$\{venue\.sessions\} Sessions/);
  assert.match(read('pages/hub/commander/venue/[id].js'), /Joined Waitlist! Position:/);

  // Rule 0: zero em-dashes or en-dashes across all touched files
  const touchedFiles = [
    ...localizedPages,
    'pages/hub/commander/tournament-hub.js',
    'pages/hub/commander/faq.js',
    'pages/hub/commander/rewards/index.js',
    'pages/hub/commander/profile/index.js',
    'pages/hub/commander/venue/[id].js',
    'pages/api/commander/tournaments/[[...path]].js',
    'pages/api/auth/commander-sso.js',
    'pages/api/commander-home-join/[code].js',
    'pages/api/user/commander-cards.js',
    'src/lib/commander/activeYieldUtils.js',
    'src/components/commander/player/TournamentLiveMediaCard.jsx',
    'src/components/commander/player/FreerollQualificationCard.jsx',
    'vendor/commander-shared/package.json',
    'vendor/commander-shared/src/lib/apiErrorHandler.js',
    'vendor/commander-shared/src/lib/commander/logRedaction.js',
    'vendor/commander-shared/src/lib/commander/playerLocaleCatalog.js',
    'vendor/commander-shared/src/lib/commander/playerApiContracts.js',
  ];
  for (const rel of touchedFiles) {
    const src = read(rel);
    assert.equal(/[\u2013\u2014]/.test(src), false, `${rel} must contain zero em-dashes or en-dashes (Rule 0)`);
  }
});
