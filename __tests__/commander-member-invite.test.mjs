/**
 * Club Commander Member Invite -> Signup / Auto-Connect -> Profile Picture Flow
 *
 * Tests:
 *   1. Client helper (storage persistence, token validation, strict open-redirect guard,
 *      non-throwing claim helper clearing on terminal statuses only).
 *   2. GET /api/commander-invite/resolve (SHA-256 hash lookup, Cache-Control: no-store,
 *      valid/claimed/expired/not_found states, zero PII leakage, email omitted when
 *      not valid, 503 when service role key is missing).
 *   3. POST /api/commander-invite/claim (Bearer JWT verification, 401/404/409/410,
 *      idempotent re-claim by same user, commander_members.user_id linking honoring
 *      venue uniqueness, auto-follow across commander_venue_followers + page_followers
 *      + social_page_followers, null-only profiles birth_year/birthday backfill).
 *   4. Auth & landing wiring pins (signup.js, callback.js, verify-phone.js,
 *      pages/club-invite/[token].js).
 *
 * Run: node --experimental-vm-modules --test __tests__/commander-member-invite.test.mjs
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';
import { fakeDb, fakeRes, loadRoute, ROOT } from './helpers/route-harness.mjs';
import {
  COMMANDER_MEMBER_INVITE_STORAGE_KEY,
  claimPendingCommanderInvite,
  clearPendingCommanderInvite,
  isCommanderInviteToken,
  readPendingCommanderInvite,
  safePostAuthInvitePath,
  savePendingCommanderInvite,
} from '../src/lib/commanderMemberInvite.js';

const VALID_TOKEN = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-ab';
const VALID_HASH = crypto.createHash('sha256').update(VALID_TOKEN, 'utf8').digest('hex');

function memoryStorage(seed = {}) {
  const map = new Map(Object.entries(seed));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    has: (k) => map.has(k),
  };
}

// ── 1. Client Helper & Open-Redirect Guard ───────────────────────────────────

test('token validation and dual-storage persistence round-trip cleanly', () => {
  assert.equal(isCommanderInviteToken(VALID_TOKEN), true);
  for (const bad of ['', null, undefined, 'short', 'a'.repeat(129), 'bad token with spaces 1234567890', 'bad!char$12345678901234567890']) {
    assert.equal(isCommanderInviteToken(bad), false, `must reject ${JSON.stringify(bad)}`);
  }

  const ls = memoryStorage();
  const ss = memoryStorage();
  assert.equal(savePendingCommanderInvite(VALID_TOKEN, { localStorage: ls, sessionStorage: ss }), VALID_TOKEN);
  assert.equal(ls.getItem(COMMANDER_MEMBER_INVITE_STORAGE_KEY), VALID_TOKEN);
  assert.equal(ss.getItem(COMMANDER_MEMBER_INVITE_STORAGE_KEY), VALID_TOKEN);
  assert.equal(readPendingCommanderInvite({ localStorage: ls, sessionStorage: ss }), VALID_TOKEN);

  // Falls back to localStorage when sessionStorage is empty (e.g. email confirmation in new tab)
  ss.removeItem(COMMANDER_MEMBER_INVITE_STORAGE_KEY);
  assert.equal(readPendingCommanderInvite({ localStorage: ls, sessionStorage: ss }), VALID_TOKEN);

  clearPendingCommanderInvite({ localStorage: ls, sessionStorage: ss });
  assert.equal(readPendingCommanderInvite({ localStorage: ls, sessionStorage: ss }), null);
});

test('safePostAuthInvitePath allows only /club-invite/, /hub/profile-edit, and /hub/club-arena/ and blocks open redirects', () => {
  const allowed = [
    `/club-invite/${VALID_TOKEN}`,
    '/hub/profile-edit',
    '/hub/profile-edit?welcome=club',
    '/hub/profile-edit?tab=avatar',
    '/hub/profile-edit#photo',
    '/hub/club-arena/invite/kings?ref=1&i=ABC2345',
  ];
  for (const ok of allowed) {
    assert.equal(safePostAuthInvitePath(ok), ok, `must allow ${ok}`);
  }

  const blocked = [
    '',
    null,
    undefined,
    '/',
    '/hub',
    '/hub/settings',
    '/hub/profile-edit-evil',
    '/club-invite/../../hub/settings',
    '/club-invite/%2e%2e/evil',
    '/hub/club-arena/../other',
    '//evil.com/club-invite/abc',
    '/\\evil.com',
    '/\t/evil.com',
    'https://evil.com/club-invite/abc',
    'javascript:alert(1)',
    '/%2f/evil.com',
  ];
  for (const bad of blocked) {
    assert.equal(safePostAuthInvitePath(bad), null, `must block ${JSON.stringify(bad)}`);
  }
});

test('claimPendingCommanderInvite sends Bearer token, clears on terminal statuses, and preserves on retryable failures', async () => {
  const ls = memoryStorage({ [COMMANDER_MEMBER_INVITE_STORAGE_KEY]: VALID_TOKEN });
  const ss = memoryStorage({ [COMMANDER_MEMBER_INVITE_STORAGE_KEY]: VALID_TOKEN });
  const calls = [];

  // Retryable 503 preserves storage
  const r503 = await claimPendingCommanderInvite('jwt-abc', {
    localStorage: ls,
    sessionStorage: ss,
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      return { ok: false, status: 503, json: async () => ({ ok: false }) };
    },
  });
  assert.equal(r503.ok, false);
  assert.equal(r503.httpStatus, 503);
  assert.equal(ls.has(COMMANDER_MEMBER_INVITE_STORAGE_KEY), true);
  assert.equal(calls[0].url, '/api/commander-invite/claim');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer jwt-abc');
  assert.equal(calls[0].init.keepalive, true);
  assert.deepEqual(JSON.parse(calls[0].init.body), { token: VALID_TOKEN });

  // Network throw never throws and preserves storage
  const rNet = await claimPendingCommanderInvite('jwt-abc', {
    localStorage: ls,
    sessionStorage: ss,
    fetchImpl: async () => { throw new Error('offline'); },
  });
  assert.equal(rNet, null);
  assert.equal(ls.has(COMMANDER_MEMBER_INVITE_STORAGE_KEY), true);

  // Success clears both storages and returns body
  const r200 = await claimPendingCommanderInvite('jwt-abc', {
    localStorage: ls,
    sessionStorage: ss,
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, venue_id: 42, club_name: 'River Club', profile_edit_url: '/hub/profile-edit' }),
    }),
  });
  assert.equal(r200.ok, true);
  assert.equal(r200.venue_id, 42);
  assert.equal(ls.has(COMMANDER_MEMBER_INVITE_STORAGE_KEY), false);
  assert.equal(ss.has(COMMANDER_MEMBER_INVITE_STORAGE_KEY), false);

  // Terminal 403 / 404 / 409 / 410 all clear storage (including banned/suspended 403)
  for (const status of [403, 404, 409, 410]) {
    const ls2 = memoryStorage({ [COMMANDER_MEMBER_INVITE_STORAGE_KEY]: VALID_TOKEN });
    const ss2 = memoryStorage({ [COMMANDER_MEMBER_INVITE_STORAGE_KEY]: VALID_TOKEN });
    const res = await claimPendingCommanderInvite('jwt-abc', {
      localStorage: ls2,
      sessionStorage: ss2,
      fetchImpl: async () => ({ ok: false, status, json: async () => ({ ok: false }) }),
    });
    assert.equal(res.httpStatus, status);
    assert.equal(ls2.has(COMMANDER_MEMBER_INVITE_STORAGE_KEY), false, `status ${status} must clear localStorage`);
    assert.equal(ss2.has(COMMANDER_MEMBER_INVITE_STORAGE_KEY), false, `status ${status} must clear sessionStorage`);
  }
});

// ── 2. GET /api/commander-invite/resolve ─────────────────────────────────────

async function loadResolveRoute(db, { serviceKeyMissing = false } = {}) {
  const apiImports = {
    'node:crypto': { default: crypto, ...crypto },
    supabaseServerClient: { createClient: () => db },
    apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
    apiErrorHandler: { reportApiError: () => {} },
  };
  if (serviceKeyMissing) {
    const err = new Error('missing key');
    err.code = 'SERVICE_ROLE_KEY_MISSING';
    apiImports.serviceRoleKey = {
      requireServiceRoleKey: () => { throw err; },
      sendServiceKeyMissing: (res, e) => {
        if (e?.code !== 'SERVICE_ROLE_KEY_MISSING') return false;
        res.status(503).json({ success: false, code: 'SERVICE_ROLE_KEY_MISSING' });
        return true;
      },
    };
  }
  return loadRoute('pages/api/commander-invite/resolve.js', { imports: apiImports });
}

test('resolve API returns valid preview with Cache-Control: no-store and omits sensitive member PII', async () => {
  const futureIso = new Date(Date.now() + 86_400_000).toISOString();
  const db = fakeDb({
    commander_member_invites: [{
      id: 'inv-1',
      venue_id: 77,
      member_id: 'mem-1',
      email: 'Jordan.Player@Example.COM',
      token_hash: VALID_HASH,
      expires_at: futureIso,
      claimed_at: null,
      claimed_by_user_id: null,
    }],
    poker_venues: [{ id: 77, name: 'Austin Card House', city: 'Austin', state: 'TX' }],
    commander_members: [{
      id: 'mem-1',
      venue_id: 77,
      first_name: 'Jordan',
      email: 'jordan.player@example.com',
      user_id: null,
      id_number: 'DL-999999',
      date_of_birth: '1988-05-14',
      address: '123 Secret St',
      phone: '+15551234567',
    }],
  });

  const route = await loadResolveRoute(db);

  // Valid token
  const res = fakeRes();
  await route.default({ method: 'GET', query: { token: VALID_TOKEN }, headers: {} }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['cache-control'], 'no-store');
  assert.deepEqual(res.body, {
    ok: true,
    status: 'valid',
    club: { id: 77, name: 'Austin Card House', city: 'Austin', state: 'TX' },
    member: { firstName: 'Jordan', emailHint: 'j***@example.com', email: 'jordan.player@example.com' },
    alreadyLinked: false,
  });
  // Verify PII is never leaked
  const serialized = JSON.stringify(res.body);
  for (const secret of ['DL-999999', '1988-05-14', '123 Secret St', '+15551234567']) {
    assert.equal(serialized.includes(secret), false, `response must never leak ${secret}`);
  }

  // Bad format or unknown token -> 404
  const badRes = fakeRes();
  await route.default({ method: 'GET', query: { token: 'too-short' }, headers: {} }, badRes);
  assert.equal(badRes.statusCode, 404);
  assert.deepEqual(badRes.body, { ok: false, status: 'not_found' });

  // Non-GET -> 405
  const postRes = fakeRes();
  await route.default({ method: 'POST', query: { token: VALID_TOKEN }, headers: {} }, postRes);
  assert.equal(postRes.statusCode, 405);
});

test('resolve API masks and omits full email when invite is expired or claimed', async () => {
  const expiredToken = 'ExPiReD_ToKeN_12345678901234567890123456';
  const expiredHash = crypto.createHash('sha256').update(expiredToken, 'utf8').digest('hex');
  const claimedToken = 'ClAiMeD_ToKeN_12345678901234567890123456';
  const claimedHash = crypto.createHash('sha256').update(claimedToken, 'utf8').digest('hex');

  const db = fakeDb({
    commander_member_invites: [
      {
        id: 'inv-exp',
        venue_id: 77,
        member_id: 'mem-1',
        email: 'expired@example.com',
        token_hash: expiredHash,
        expires_at: new Date(Date.now() - 60_000).toISOString(),
        claimed_at: null,
        claimed_by_user_id: null,
      },
      {
        id: 'inv-clm',
        venue_id: 77,
        member_id: 'mem-2',
        email: 'claimed@example.com',
        token_hash: claimedHash,
        expires_at: new Date(Date.now() + 86_400_000).toISOString(),
        claimed_at: new Date().toISOString(),
        claimed_by_user_id: 'user-1',
      },
    ],
    poker_venues: [{ id: 77, name: 'Austin Card House', city: 'Austin', state: 'TX' }],
    commander_members: [
      { id: 'mem-1', first_name: 'Alex', email: 'expired@example.com', user_id: null },
      { id: 'mem-2', first_name: 'Sam', email: 'claimed@example.com', user_id: 'user-1' },
    ],
  });

  const route = await loadResolveRoute(db);

  const expRes = fakeRes();
  await route.default({ method: 'GET', query: { token: expiredToken }, headers: {} }, expRes);
  assert.equal(expRes.statusCode, 200);
  assert.equal(expRes.body.status, 'expired');
  assert.equal('email' in expRes.body.member, false, 'expired invite must not leak full email');
  assert.equal(expRes.body.member.emailHint, 'e***@example.com');

  const clmRes = fakeRes();
  await route.default({ method: 'GET', query: { token: claimedToken }, headers: {} }, clmRes);
  assert.equal(clmRes.statusCode, 200);
  assert.equal(clmRes.body.status, 'claimed');
  assert.equal(clmRes.body.alreadyLinked, true);
  assert.equal('email' in clmRes.body.member, false, 'claimed invite must not leak full email');
  assert.equal(clmRes.body.member.emailHint, 'c***@example.com');
});

test('resolve API returns 503 SERVICE_ROLE_KEY_MISSING when server key is absent', async () => {
  const route = await loadResolveRoute(fakeDb(), { serviceKeyMissing: true });
  const res = fakeRes();
  await route.default({ method: 'GET', query: { token: VALID_TOKEN }, headers: {} }, res);
  assert.equal(res.statusCode, 503);
  assert.equal(res.body.code, 'SERVICE_ROLE_KEY_MISSING');
});

// ── 3. POST /api/commander-invite/claim ──────────────────────────────────────

async function loadClaimRoute(db, authUserByToken = {}) {
  const client = {
    ...db,
    auth: {
      getUser: async (jwt) => {
        const user = authUserByToken[jwt] || null;
        return user
          ? { data: { user }, error: null }
          : { data: { user: null }, error: { message: 'Invalid token' } };
      },
    },
  };
  return loadRoute('pages/api/commander-invite/claim.js', {
    imports: {
      'node:crypto': { default: crypto, ...crypto },
      supabaseServerClient: { createClient: () => client },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
      apiErrorHandler: { reportApiError: () => {} },
    },
  });
}

test('claim API enforces auth, claims atomically, links member, follows all 3 tables, backfills null DOB, and is idempotent for same user', async () => {
  const futureIso = new Date(Date.now() + 86_400_000).toISOString();
  const db = fakeDb({
    commander_member_invites: [{
      id: 'inv-1',
      venue_id: 99,
      member_id: 'mem-1',
      email: 'player@example.com',
      token_hash: VALID_HASH,
      expires_at: futureIso,
      claimed_at: null,
      claimed_by_user_id: null,
    }],
    commander_members: [{
      id: 'mem-1',
      venue_id: 99,
      user_id: null,
      date_of_birth: '1991-07-22',
      first_name: 'Taylor',
      last_name: 'River',
    }],
    poker_venues: [{ id: 99, name: 'Lodge Poker Club' }],
    social_pages: [{ id: 'sp-99', slug: 'lodge-poker-club', linked_venue_id: '99', linked_entity_type: null, linked_entity_id: null }],
    commander_venue_followers: [],
    page_followers: [],
    poker_near_me_favorites: [],
    social_page_followers: [],
    profiles: [{ id: 'user-A', birth_year: null, birthday: null }],
  });

  const route = await loadClaimRoute(db, {
    'token-A': { id: 'user-A', email: 'player@example.com' },
    'token-B': { id: 'user-B', email: 'other@example.com' },
  });

  // Unauthenticated -> 401
  const r401 = fakeRes();
  await route.default({ method: 'POST', headers: {}, body: { token: VALID_TOKEN } }, r401);
  assert.equal(r401.statusCode, 401);

  // First claim by user-A -> 200
  const r200 = fakeRes();
  await route.default({
    method: 'POST',
    headers: { authorization: 'Bearer token-A' },
    body: { token: VALID_TOKEN },
  }, r200);
  assert.equal(r200.statusCode, 200);
  assert.equal(r200.headers['cache-control'], 'no-store');
  assert.deepEqual(r200.body, {
    ok: true,
    venue_id: 99,
    club_name: 'Lodge Poker Club',
    club_page_slug: 'lodge-poker-club',
    club_url: '/hub/social-pages/lodge-poker-club',
    profile_edit_url: '/hub/profile-edit?welcome=club',
    clubs_url: '/hub/social-pages?tab=following',
  });

  // Verify DB mutations
  assert.equal(db.tables.commander_member_invites[0].claimed_by_user_id, 'user-A');
  assert.ok(db.tables.commander_member_invites[0].claimed_at);
  assert.equal(db.tables.commander_members[0].user_id, 'user-A');
  assert.equal(db.tables.commander_venue_followers.length, 1);
  assert.deepEqual(db.tables.commander_venue_followers[0], { venue_id: 99, user_id: 'user-A' });
  assert.equal(db.tables.page_followers.length, 1);
  assert.deepEqual(db.tables.page_followers[0], { user_id: 'user-A', page_type: 'venue', page_id: '99' });
  assert.equal(db.tables.poker_near_me_favorites.length, 1);
  assert.deepEqual(db.tables.poker_near_me_favorites[0], {
    user_id: 'user-A',
    venue_id: '99',
    venue_name: 'Lodge Poker Club',
    venue_type: 'poker_club',
  });
  assert.equal(db.tables.social_page_followers.length, 1);
  assert.deepEqual(db.tables.social_page_followers[0], { page_id: 'sp-99', user_id: 'user-A', role: 'follower', status: 'approved' });
  assert.equal(db.tables.profiles[0].birth_year, 1991);
  assert.equal(db.tables.profiles[0].birthday, '1991-07-22');

  // Re-claim by SAME user -> idempotent 200
  const rIdem = fakeRes();
  await route.default({
    method: 'POST',
    headers: { authorization: 'Bearer token-A' },
    body: { token: VALID_TOKEN },
  }, rIdem);
  assert.equal(rIdem.statusCode, 200);
  assert.equal(rIdem.body.ok, true);

  // Claim by DIFFERENT user -> 409
  const r409 = fakeRes();
  await route.default({
    method: 'POST',
    headers: { authorization: 'Bearer token-B' },
    body: { token: VALID_TOKEN },
  }, r409);
  assert.equal(r409.statusCode, 409);
  assert.equal(r409.body.status, 'claimed');
});

test('claim API rejects expired unclaimed invites (410), respects venue user_id uniqueness, preserves existing birth_year, and supports linked_entity social page lookup', async () => {
  const expiredToken = 'ExPiReD_ClAiM_ToKeN_12345678901234567890';
  const expiredHash = crypto.createHash('sha256').update(expiredToken, 'utf8').digest('hex');
  const activeToken = 'AcTiVe_ClAiM_ToKeN_123456789012345678901';
  const activeHash = crypto.createHash('sha256').update(activeToken, 'utf8').digest('hex');

  const db = fakeDb({
    commander_member_invites: [
      {
        id: 'inv-exp',
        venue_id: 50,
        member_id: 'mem-new',
        email: 'a@example.com',
        token_hash: expiredHash,
        expires_at: new Date(Date.now() - 10_000).toISOString(),
        claimed_at: null,
        claimed_by_user_id: null,
      },
      {
        id: 'inv-ok',
        venue_id: 50,
        member_id: 'mem-new',
        email: 'a@example.com',
        token_hash: activeHash,
        expires_at: new Date(Date.now() + 86_400_000).toISOString(),
        claimed_at: null,
        claimed_by_user_id: null,
      },
    ],
    commander_members: [
      { id: 'mem-existing', venue_id: 50, user_id: 'user-A', date_of_birth: null, first_name: 'Existing', last_name: 'Row' },
      { id: 'mem-new', venue_id: 50, user_id: null, date_of_birth: '1985-03-10', first_name: 'New', last_name: 'Row' },
    ],
    poker_venues: [{ id: 50, name: 'Bayou Poker' }],
    social_pages: [{ id: 'sp-50', slug: 'bayou-poker', linked_venue_id: null, linked_entity_type: 'venue', linked_entity_id: '50' }],
    commander_venue_followers: [],
    page_followers: [],
    social_page_followers: [],
    profiles: [{ id: 'user-A', birth_year: 1990, birthday: null }],
  });

  const route = await loadClaimRoute(db, { 'token-A': { id: 'user-A' } });

  // Expired -> 410
  const r410 = fakeRes();
  await route.default({
    method: 'POST',
    headers: { authorization: 'Bearer token-A' },
    body: { token: expiredToken },
  }, r410);
  assert.equal(r410.statusCode, 410);
  assert.equal(r410.body.status, 'expired');

  // Active -> 200, respects existing venue user_id uniqueness, preserves non-null birth_year, finds social_pages via linked_entity
  const rOk = fakeRes();
  await route.default({
    method: 'POST',
    headers: { authorization: 'Bearer token-A' },
    body: { token: activeToken },
  }, rOk);
  assert.equal(rOk.statusCode, 200);
  assert.equal(rOk.body.club_page_slug, 'bayou-poker');
  // mem-new must stay unlinked because mem-existing already links user-A at venue 50
  assert.equal(db.tables.commander_members.find((m) => m.id === 'mem-new').user_id, null);
  // Existing birth_year (1990) must NEVER be overwritten
  assert.equal(db.tables.profiles[0].birth_year, 1990);
  assert.equal(db.tables.profiles[0].birthday, null);
  // Linked social page was followed
  assert.equal(db.tables.social_page_followers.length, 1);
  assert.equal(db.tables.social_page_followers[0].page_id, 'sp-50');
});

test('security hardening: rejects member linked to another account (409), banned/suspended (403), preserves rejected social follow, and skips writes on self-reclaim', async () => {
  const tokLinkedOther = 'LiNkEd_OtHeR_ToKeN_123456789012345678901';
  const tokBanned = 'BaNnEd_MeMbEr_ToKeN_12345678901234567890';
  const tokRejected = 'ReJeCtEd_SpF_ToKeN_123456789012345678901';
  const h = (t) => crypto.createHash('sha256').update(t, 'utf8').digest('hex');

  const db = fakeDb({
    commander_member_invites: [
      { id: 'i1', venue_id: 60, member_id: 'm-other', email: 'other@example.com', token_hash: h(tokLinkedOther), expires_at: new Date(Date.now() + 86_400_000).toISOString(), claimed_at: null, claimed_by_user_id: null },
      { id: 'i2', venue_id: 60, member_id: 'm-banned', email: 'ban@example.com', token_hash: h(tokBanned), expires_at: new Date(Date.now() + 86_400_000).toISOString(), claimed_at: null, claimed_by_user_id: null },
      { id: 'i3', venue_id: 60, member_id: 'm-rej', email: 'rej@example.com', token_hash: h(tokRejected), expires_at: new Date(Date.now() + 86_400_000).toISOString(), claimed_at: null, claimed_by_user_id: null },
    ],
    commander_members: [
      { id: 'm-other', venue_id: 60, user_id: 'user-A', membership_status: 'active', date_of_birth: '1980-01-02', first_name: 'Alice', last_name: 'A' },
      { id: 'm-banned', venue_id: 60, user_id: null, membership_status: 'banned', date_of_birth: '1981-02-03', first_name: 'Bad', last_name: 'B' },
      { id: 'm-rej', venue_id: 60, user_id: null, membership_status: 'active', date_of_birth: '1982-03-04', first_name: 'Rej', last_name: 'C' },
    ],
    poker_venues: [{ id: 60, name: 'Hardened Club' }],
    social_pages: [{ id: 'sp-60', slug: 'hardened-club', linked_venue_id: '60', linked_entity_type: 'venue', linked_entity_id: '60' }],
    commander_venue_followers: [],
    page_followers: [],
    social_page_followers: [{ id: 'spf-1', page_id: 'sp-60', user_id: 'user-C', role: 'follower', status: 'rejected' }],
    profiles: [
      { id: 'user-B', birth_year: null, birthday: null },
      { id: 'user-C', birth_year: null, birthday: null },
    ],
  });

  // resolve.js must treat member already linked to user-A as claimed and omit full email
  const resolveRoute = await loadResolveRoute(db);
  const resResolve = fakeRes();
  await resolveRoute.default({ method: 'GET', query: { token: tokLinkedOther } }, resResolve);
  assert.equal(resResolve.statusCode, 200);
  assert.equal(resResolve.body.status, 'claimed');
  assert.equal(resResolve.body.member.email, undefined);

  const claimRoute = await loadClaimRoute(db, {
    'tok-B': { id: 'user-B' },
    'tok-C': { id: 'user-C' },
  });

  // Member already linked to user-A -> 409 for user-B, zero DOB copy, zero follows
  const r409 = fakeRes();
  await claimRoute.default({ method: 'POST', headers: { authorization: 'Bearer tok-B' }, body: { token: tokLinkedOther } }, r409);
  assert.equal(r409.statusCode, 409);
  assert.equal(db.tables.profiles.find((p) => p.id === 'user-B').birthday, null);
  assert.equal(db.tables.commander_venue_followers.length, 0);

  // Banned member -> 403, invite remains unclaimed
  const r403 = fakeRes();
  await claimRoute.default({ method: 'POST', headers: { authorization: 'Bearer tok-B' }, body: { token: tokBanned } }, r403);
  assert.equal(r403.statusCode, 403);
  assert.equal(db.tables.commander_member_invites.find((i) => i.id === 'i2').claimed_at, null);

  // Rejected social_page_followers row must NOT be overwritten to approved
  const rRej = fakeRes();
  await claimRoute.default({ method: 'POST', headers: { authorization: 'Bearer tok-C' }, body: { token: tokRejected } }, rRej);
  assert.equal(rRej.statusCode, 200);
  assert.equal(db.tables.social_page_followers[0].status, 'rejected');

  // Self-reclaim after removing follows must perform ZERO write mutations
  db.tables.commander_venue_followers.length = 0;
  const rReplay = fakeRes();
  await claimRoute.default({ method: 'POST', headers: { authorization: 'Bearer tok-C' }, body: { token: tokRejected } }, rReplay);
  assert.equal(rReplay.statusCode, 200);
  assert.equal(db.tables.commander_venue_followers.length, 0);
});

test('claim API falls back club_url/clubs_url to /hub/venues/<id> when no social_pages row exists and resolves social_hub_page_id, poker_venue, and metadata->>linked_venue_id deterministically', async () => {
  const h = (t) => crypto.createHash('sha256').update(t, 'utf8').digest('hex');
  const tokNoSocial = 'NoSoCiAl_PaGe_ToKeN_12345678901234567890';
  const tokHubPage = 'SoCiAl_HuB_Id_ToKeN_12345678901234567890';
  const tokPokerVenue = 'PoKeR_VeNuE_TyPe_ToKeN_12345678901234567';
  const tokMetaLink = 'MeTaDaTa_LiNk_ToKeN_12345678901234567890';
  const futureIso = new Date(Date.now() + 86_400_000).toISOString();

  // Enhanced in-memory DB wrapper supporting PostgREST JSON path filters (metadata->>key) and order(created_at)
  const baseDb = fakeDb({
    commander_member_invites: [
      { id: 'inv-ns', venue_id: 404, member_id: 'm-ns', email: 'ns@example.com', token_hash: h(tokNoSocial), expires_at: futureIso, claimed_at: null, claimed_by_user_id: null },
      { id: 'inv-hp', venue_id: 405, member_id: 'm-hp', email: 'hp@example.com', token_hash: h(tokHubPage), expires_at: futureIso, claimed_at: null, claimed_by_user_id: null },
      { id: 'inv-pv', venue_id: 406, member_id: 'm-pv', email: 'pv@example.com', token_hash: h(tokPokerVenue), expires_at: futureIso, claimed_at: null, claimed_by_user_id: null },
      { id: 'inv-ml', venue_id: 407, member_id: 'm-ml', email: 'ml@example.com', token_hash: h(tokMetaLink), expires_at: futureIso, claimed_at: null, claimed_by_user_id: null },
    ],
    commander_members: [
      { id: 'm-ns', venue_id: 404, user_id: null, membership_status: 'active', date_of_birth: null, first_name: 'N', last_name: 'S' },
      { id: 'm-hp', venue_id: 405, user_id: null, membership_status: 'active', date_of_birth: null, first_name: 'H', last_name: 'P' },
      { id: 'm-pv', venue_id: 406, user_id: null, membership_status: 'active', date_of_birth: null, first_name: 'P', last_name: 'V' },
      { id: 'm-ml', venue_id: 407, user_id: null, membership_status: 'active', date_of_birth: null, first_name: 'M', last_name: 'L' },
    ],
    poker_venues: [
      { id: 404, name: 'No Social Club', social_hub_page_id: null },
      { id: 405, name: 'Hub Page Club', social_hub_page_id: 'sp-405' },
      { id: 406, name: 'Poker Venue Club', social_hub_page_id: null },
      { id: 407, name: 'Meta Linked Club', social_hub_page_id: null },
    ],
    social_pages: [
      { id: 'sp-405', slug: 'hub-page-club', linked_venue_id: null, linked_entity_type: null, linked_entity_id: null, metadata: null, created_at: '2026-01-01T00:00:00Z' },
      { id: 'sp-406-new', slug: 'newer-pv-club', linked_venue_id: null, linked_entity_type: 'poker_venue', linked_entity_id: '406', metadata: null, created_at: '2026-06-01T00:00:00Z' },
      { id: 'sp-406-old', slug: 'oldest-pv-club', linked_venue_id: null, linked_entity_type: 'poker_venue', linked_entity_id: '406', metadata: null, created_at: '2026-02-01T00:00:00Z' },
      { id: 'sp-407-new', slug: 'newer-meta-club', linked_venue_id: null, linked_entity_type: null, linked_entity_id: null, metadata: { linked_venue_id: '407' }, created_at: '2026-05-01T00:00:00Z' },
      { id: 'sp-407-old', slug: 'oldest-meta-club', linked_venue_id: null, linked_entity_type: null, linked_entity_id: null, metadata: { linked_venue_id: '407' }, created_at: '2026-03-01T00:00:00Z' },
    ],
    commander_venue_followers: [],
    page_followers: [],
    poker_near_me_favorites: [],
    social_page_followers: [],
    profiles: [{ id: 'u-1', birth_year: null, birthday: null }],
  });

  const enhancedDb = {
    ...baseDb,
    from(table) {
      if (table !== 'social_pages') return baseDb.from(table);
      const filters = [];
      let orderSpec = null;
      let limitN = null;
      let single = false;
      const api = {
        select() { return api; },
        eq(col, val) {
          if (col.includes('->>')) {
            const [jsonCol, key] = col.split('->>');
            filters.push((r) => String(r[jsonCol]?.[key] ?? '') === String(val));
          } else {
            filters.push((r) => r[col] === val);
          }
          return api;
        },
        in(col, vals) { filters.push((r) => vals.includes(r[col])); return api; },
        order(col, opts = {}) { orderSpec = { col, ascending: opts.ascending !== false }; return api; },
        limit(n) { limitN = n; return api; },
        maybeSingle() { single = true; return api; },
        then(resolve, reject) {
          let rows = baseDb.tables.social_pages.filter((r) => filters.every((f) => f(r)));
          if (orderSpec) {
            rows = [...rows].sort((a, b) => {
              const av = String(a[orderSpec.col] || '');
              const bv = String(b[orderSpec.col] || '');
              return orderSpec.ascending ? av.localeCompare(bv) : bv.localeCompare(av);
            });
          }
          if (limitN != null) rows = rows.slice(0, limitN);
          return Promise.resolve({ data: single ? (rows[0] ?? null) : rows, error: null }).then(resolve, reject);
        },
      };
      return api;
    },
  };

  const route = await loadClaimRoute(enhancedDb, { 'tok-1': { id: 'u-1' } });

  // 1. Venue without social_pages -> truthful /hub/venues/404 fallback + poker_near_me_favorites upserted
  const rNs = fakeRes();
  await route.default({ method: 'POST', headers: { authorization: 'Bearer tok-1' }, body: { token: tokNoSocial } }, rNs);
  assert.equal(rNs.statusCode, 200);
  assert.equal(rNs.body.club_page_slug, null);
  assert.equal(rNs.body.club_url, '/hub/venues/404');
  assert.equal(rNs.body.clubs_url, '/hub/venues/404');
  assert.equal(rNs.body.profile_edit_url, '/hub/profile-edit?welcome=club');
  assert.equal(baseDb.tables.poker_near_me_favorites.some((f) => f.venue_id === '404' && f.user_id === 'u-1' && f.venue_type === 'poker_club'), true);

  // 2. Venue linked via poker_venues.social_hub_page_id
  const rHp = fakeRes();
  await route.default({ method: 'POST', headers: { authorization: 'Bearer tok-1' }, body: { token: tokHubPage } }, rHp);
  assert.equal(rHp.statusCode, 200);
  assert.equal(rHp.body.club_page_slug, 'hub-page-club');
  assert.equal(rHp.body.club_url, '/hub/social-pages/hub-page-club');
  assert.equal(rHp.body.clubs_url, '/hub/social-pages?tab=following');
  assert.equal(baseDb.tables.social_page_followers.some((f) => f.page_id === 'sp-405' && f.user_id === 'u-1'), true);

  // 3. Venue linked via linked_entity_type='poker_venue' (deterministic oldest created_at)
  const rPv = fakeRes();
  await route.default({ method: 'POST', headers: { authorization: 'Bearer tok-1' }, body: { token: tokPokerVenue } }, rPv);
  assert.equal(rPv.statusCode, 200);
  assert.equal(rPv.body.club_page_slug, 'oldest-pv-club');
  assert.equal(rPv.body.club_url, '/hub/social-pages/oldest-pv-club');
  assert.equal(rPv.body.clubs_url, '/hub/social-pages?tab=following');

  // 4. Venue linked via metadata->>linked_venue_id (deterministic oldest created_at)
  const rMl = fakeRes();
  await route.default({ method: 'POST', headers: { authorization: 'Bearer tok-1' }, body: { token: tokMetaLink } }, rMl);
  assert.equal(rMl.statusCode, 200);
  assert.equal(rMl.body.club_page_slug, 'oldest-meta-club');
  assert.equal(rMl.body.club_url, '/hub/social-pages/oldest-meta-club');
  assert.equal(rMl.body.clubs_url, '/hub/social-pages?tab=following');
});

test('claim API handles expired staff-linked idempotent 200, partial self-reclaim repair, and same-user concurrent race', async () => {
  const h = (t) => crypto.createHash('sha256').update(t, 'utf8').digest('hex');
  const tokExpiredStaff = 'ExPiReD_StAfF_LiNk_123456789012345678901';
  const tokRepair = 'PaRtIaL_RePaIr_ToKeN_1234567890123456789';
  const tokRace = 'SaMe_UsEr_RaCe_ToKeN_1234567890123456789';
  const pastIso = new Date(Date.now() - 60_000).toISOString();
  const futureIso = new Date(Date.now() + 86_400_000).toISOString();

  const db = fakeDb({
    commander_member_invites: [
      { id: 'i-exp-staff', venue_id: 80, member_id: 'm-staff', email: 's@example.com', token_hash: h(tokExpiredStaff), expires_at: pastIso, claimed_at: null, claimed_by_user_id: null },
      { id: 'i-repair', venue_id: 81, member_id: 'm-repair', email: 'r@example.com', token_hash: h(tokRepair), expires_at: futureIso, claimed_at: new Date().toISOString(), claimed_by_user_id: 'user-R' },
      { id: 'i-race', venue_id: 82, member_id: 'm-race', email: 'c@example.com', token_hash: h(tokRace), expires_at: futureIso, claimed_at: null, claimed_by_user_id: null },
    ],
    commander_members: [
      { id: 'm-staff', venue_id: 80, user_id: 'user-S', membership_status: 'active', date_of_birth: null, first_name: 'Staff', last_name: 'Linked' },
      { id: 'm-repair', venue_id: 81, user_id: null, membership_status: 'active', date_of_birth: '1989-04-12', first_name: 'Repair', last_name: 'Me' },
      { id: 'm-race', venue_id: 82, user_id: null, membership_status: 'active', date_of_birth: null, first_name: 'Race', last_name: 'User' },
    ],
    poker_venues: [
      { id: 80, name: 'Expired Staff Club', social_hub_page_id: null },
      { id: 81, name: 'Repair Club', social_hub_page_id: null },
      { id: 82, name: 'Race Club', social_hub_page_id: null },
    ],
    social_pages: [],
    commander_venue_followers: [],
    page_followers: [],
    poker_near_me_favorites: [],
    social_page_followers: [],
    profiles: [
      { id: 'user-S', birth_year: null, birthday: null },
      { id: 'user-R', birth_year: null, birthday: null },
      { id: 'user-C', birth_year: null, birthday: null },
    ],
  });

  const route = await loadClaimRoute(db, {
    'tok-S': { id: 'user-S' },
    'tok-R': { id: 'user-R' },
    'tok-C': { id: 'user-C' },
  });

  // 1. Expired invite where member.user_id is ALREADY linked to user-S -> idempotent 200 with zero writes
  const writesBeforeStaff = db.writes.length;
  const rStaff = fakeRes();
  await route.default({ method: 'POST', headers: { authorization: 'Bearer tok-S' }, body: { token: tokExpiredStaff } }, rStaff);
  assert.equal(rStaff.statusCode, 200);
  assert.equal(rStaff.body.ok, true);
  assert.equal(rStaff.body.clubs_url, '/hub/venues/80');
  assert.equal(db.writes.length, writesBeforeStaff, 'expired staff-linked self-claim must perform zero writes');

  // 2. Self-reclaim recovery: claimed_by_user_id === user-R but member.user_id is still null -> repairs link + follows + favorites!
  const rRepair = fakeRes();
  await route.default({ method: 'POST', headers: { authorization: 'Bearer tok-R' }, body: { token: tokRepair } }, rRepair);
  assert.equal(rRepair.statusCode, 200);
  assert.equal(db.tables.commander_members.find((m) => m.id === 'm-repair').user_id, 'user-R');
  assert.equal(db.tables.commander_venue_followers.some((f) => f.venue_id === 81 && f.user_id === 'user-R'), true);
  assert.equal(db.tables.poker_near_me_favorites.some((f) => f.venue_id === '81' && f.user_id === 'user-R'), true);
  assert.equal(db.tables.profiles.find((p) => p.id === 'user-R').birth_year, 1989);

  // Subsequent self-reclaim after repair must now hit read-only fast path (zero writes)
  const writesAfterRepair = db.writes.length;
  const rRepairAgain = fakeRes();
  await route.default({ method: 'POST', headers: { authorization: 'Bearer tok-R' }, body: { token: tokRepair } }, rRepairAgain);
  assert.equal(rRepairAgain.statusCode, 200);
  assert.equal(db.writes.length, writesAfterRepair, 'post-repair self-reclaim must take read-only fast path');

  // 3. Same-user concurrent race: simulate atomic UPDATE losing to concurrent same-user request
  let interceptedUpdate = false;
  const raceDb = {
    ...db,
    from(table) {
      const b = db.from(table);
      if (table !== 'commander_member_invites') return b;
      const origUpdate = b.update.bind(b);
      b.update = (payload) => {
        if (!interceptedUpdate && payload?.claimed_by_user_id === 'user-C') {
          interceptedUpdate = true;
          // Simulate winning sibling request having just written claimed_by_user_id = 'user-C'
          const inv = db.tables.commander_member_invites.find((i) => i.id === 'i-race');
          inv.claimed_by_user_id = 'user-C';
          inv.claimed_at = new Date().toISOString();
        }
        return origUpdate(payload);
      };
      return b;
    },
  };
  const raceRoute = await loadClaimRoute(raceDb, { 'tok-C': { id: 'user-C' } });
  const writesBeforeRace = db.writes.length;
  const rRace = fakeRes();
  await raceRoute.default({ method: 'POST', headers: { authorization: 'Bearer tok-C' }, body: { token: tokRace } }, rRace);
  assert.equal(rRace.statusCode, 200);
  assert.equal(rRace.body.ok, true);
  // 4. Stale (>15m) or expired self-reclaim after staff unlink MUST be read-only (zero writes, never re-attaches user_id)
  const tokStaleUnlink = 'StAlE_UnLiNk_ToKeN_123456789012345678901';
  const tokExpiredUnlink = 'ExPiReD_UnLiNk_ToKeN_1234567890123456789';
  const tokDbErrRepair = 'DbErR_RePaIr_ToKeN_123456789012345678901';
  const staleClaimedIso = new Date(Date.now() - 20 * 60 * 1000).toISOString();
  db.tables.commander_member_invites.push(
    { id: 'i-stale-unlink', venue_id: 83, member_id: 'm-stale', email: 'u@example.com', token_hash: h(tokStaleUnlink), expires_at: futureIso, claimed_at: staleClaimedIso, claimed_by_user_id: 'user-R' },
    { id: 'i-exp-unlink', venue_id: 84, member_id: 'm-exp-unlink', email: 'e@example.com', token_hash: h(tokExpiredUnlink), expires_at: pastIso, claimed_at: new Date().toISOString(), claimed_by_user_id: 'user-R' },
    { id: 'i-dberr', venue_id: 85, member_id: 'm-dberr', email: 'd@example.com', token_hash: h(tokDbErrRepair), expires_at: futureIso, claimed_at: new Date().toISOString(), claimed_by_user_id: 'user-R' }
  );
  db.tables.commander_members.push(
    { id: 'm-stale', venue_id: 83, user_id: null, membership_status: 'active', date_of_birth: '1988-01-01', first_name: 'Stale', last_name: 'Unlink' },
    { id: 'm-exp-unlink', venue_id: 84, user_id: null, membership_status: 'active', date_of_birth: '1988-01-01', first_name: 'Expired', last_name: 'Unlink' },
    { id: 'm-dberr', venue_id: 85, user_id: null, membership_status: 'active', date_of_birth: '1988-01-01', first_name: 'DbErr', last_name: 'Repair' }
  );
  db.tables.poker_venues.push(
    { id: 83, name: 'Stale Unlink Club', social_hub_page_id: null },
    { id: 84, name: 'Expired Unlink Club', social_hub_page_id: null },
    { id: 85, name: 'DbErr Club', social_hub_page_id: null }
  );

  const writesBeforeStale = db.writes.length;
  const rStale = fakeRes();
  await route.default({ method: 'POST', headers: { authorization: 'Bearer tok-R' }, body: { token: tokStaleUnlink } }, rStale);
  assert.equal(rStale.statusCode, 200);
  assert.equal(db.tables.commander_members.find((m) => m.id === 'm-stale').user_id, null, 'stale (>15m) self-reclaim must NOT undo staff unlink');
  assert.equal(db.writes.length, writesBeforeStale, 'stale self-reclaim must perform zero writes');

  const writesBeforeExpUnlink = db.writes.length;
  const rExpUnlink = fakeRes();
  await route.default({ method: 'POST', headers: { authorization: 'Bearer tok-R' }, body: { token: tokExpiredUnlink } }, rExpUnlink);
  assert.equal(rExpUnlink.statusCode, 200);
  assert.equal(db.tables.commander_members.find((m) => m.id === 'm-exp-unlink').user_id, null, 'expired self-reclaim must NOT undo staff unlink');
  assert.equal(db.writes.length, writesBeforeExpUnlink, 'expired self-reclaim must perform zero writes');

  // 5. DB error during existingAtVenue lookup in repair window MUST fail safe (500, zero writes)
  let memberQueries = 0;
  const errDb = {
    ...db,
    from(table) {
      const b = db.from(table);
      if (table !== 'commander_members') return b;
      memberQueries += 1;
      // 1st query is member lookup by id; 2nd query is existingAtVenue lookup by venue_id + user_id
      if (memberQueries === 2) {
        const origThen = b.then.bind(b);
        b.then = (resolve, reject) => Promise.resolve({ data: null, error: { message: 'simulated lookup timeout' } }).then(resolve, reject);
        void origThen;
      }
      return b;
    },
  };
  const errRoute = await loadClaimRoute(errDb, { 'tok-R': { id: 'user-R' } });
  const writesBeforeDbErr = db.writes.length;
  const rDbErr = fakeRes();
  await errRoute.default({ method: 'POST', headers: { authorization: 'Bearer tok-R' }, body: { token: tokDbErrRepair } }, rDbErr);
  assert.equal(rDbErr.statusCode, 500, 'existingAtVenue DB error in repair path must fail safe with 500');
  assert.equal(db.tables.commander_members.find((m) => m.id === 'm-dberr').user_id, null);
  assert.equal(db.writes.length, writesBeforeDbErr, 'failed repair lookup must perform zero writes');
});

// ── 3b. GET /api/social/player-club-rewards (user_id lookup + dedup) ─────────

test('player-club-rewards queries commander_members by user_id (finding mismatched-email members) and deduplicates by id', async () => {
  const db = fakeDb({
    commander_members: [
      {
        id: 'mem-diff-email',
        venue_id: 101,
        user_id: 'user-hub-1',
        email: 'club-desk@different.example',
        qr_code: 'QR-OTHER',
        membership_tier: 'VIP',
        membership_status: 'active',
        comp_balance: 45.5,
        comp_lifetime_earned: 120,
        total_hours_played: 12.5,
        total_visits: 7,
        time_balance_minutes: 90,
      },
      {
        id: 'mem-same-email',
        venue_id: 102,
        user_id: 'user-hub-1',
        email: 'player@hub.example',
        qr_code: 'user-hub-1',
        membership_tier: 'Gold',
        membership_status: 'active',
        comp_balance: 10,
        comp_lifetime_earned: 25,
        total_hours_played: 5,
        total_visits: 2,
        time_balance_minutes: 30,
      },
    ],
  });

  // Make ilike match email case-insensitively on fakeDb
  const rewardsDb = {
    ...db,
    from(table) {
      const b = db.from(table);
      const origIlike = b.ilike.bind(b);
      b.ilike = (col, val) => b.eq(col, val);
      void origIlike;
      return b;
    },
  };

  const rewardsRoute = await loadRoute('pages/api/social/player-club-rewards.js', {
    imports: {
      supabaseServerClient: { createClient: () => rewardsDb },
      'auth-middleware': {
        requireAuth: async () => ({ id: 'user-hub-1', email: 'player@hub.example' }),
      },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
      apiErrorHandler: { reportApiError: () => {} },
    },
  });

  const res = fakeRes();
  await rewardsRoute.default({ method: 'GET', query: {}, headers: {} }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);
  assert.equal(res.body.rewards.clubs_linked, 2, 'must find mismatched-email row by user_id and deduplicate overlapping matches');
  assert.equal(res.body.rewards.comp_balance, 55.5);
  assert.equal(res.body.rewards.total_hours_played, 17.5);
  assert.equal(res.body.rewards.total_visits, 9);
  assert.equal(res.body.rewards.time_balance_minutes, 120);
});

// ── 4. Wiring & Safety Pins ──────────────────────────────────────────────────

const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');

test('signup, callback, login, verify-phone, profile-edit, middleware, next.config, and /club-invite/[token] are wired end-to-end safely', () => {
  const signup = read('pages/auth/signup.js');
  assert.match(signup, /from '\.\.\/\.\.\/src\/lib\/commanderMemberInvite'/);
  assert.ok((signup.match(/claimPendingCommanderInvite\(/g) || []).length >= 3, 'signup must claim in auto-confirm, OTP verify, and social completion');
  assert.match(signup, /resolveCommanderClaimProfileDest/);
  assert.match(signup, /applyCommanderClaimSocialDest/);
  assert.match(signup, /\/hub\/profile-edit\?welcome=club/);

  const callback = read('pages/auth/callback.js');
  assert.match(callback, /claimPendingCommanderInvite/);
  assert.match(callback, /safePostAuthInvitePath/);
  // OAuth Step 2 deadlock guard: callback must NEVER call claimPendingCommanderInvite when bridgeSignup is true
  assert.match(
    callback,
    /if\s*\(\s*!bridgeSignup[\s\S]{0,240}claimPendingCommanderInvite\s*\(\s*session\.access_token\s*\)/,
    'callback.js must gate claimPendingCommanderInvite behind !bridgeSignup so profiles.birth_year stays null for Step 2 signup-details'
  );

  const login = read('pages/auth/login.js');
  assert.match(login, /from '\.\.\/\.\.\/src\/lib\/commanderMemberInvite'/);
  assert.match(login, /readPendingCommanderInvite/);
  assert.match(login, /claimPendingCommanderInvite/);
  assert.match(login, /\/hub\/profile-edit\?welcome=club/);

  const verifyPhone = read('pages/hub/verify-phone.js');
  assert.match(verifyPhone, /safePostAuthInvitePath/);
  assert.match(verifyPhone, /\/club-invite\//);
  assert.match(verifyPhone, /\/hub\/profile-edit/);

  const invitePage = read('pages/club-invite/[token].js');
  assert.match(invitePage, /\/api\/commander-invite\/resolve\?token=/);
  assert.match(invitePage, /savePendingCommanderInvite/);
  assert.match(invitePage, /claimPendingCommanderInvite/);
  assert.match(invitePage, /signup_email_prefill/);
  assert.doesNotMatch(invitePage, /&email=/, 'club-invite must pass email via sessionStorage only, never in URL query strings');
  assert.match(invitePage, /\/hub\/profile-edit\?welcome=club/);
  assert.match(invitePage, /\/hub\/social-pages\?tab=following/);
  assert.match(invitePage, /view === 'restricted'/);
  assert.match(invitePage, /httpStatus === 403/);
  assert.doesNotMatch(invitePage, /[\u2014\u2013]/, 'club-invite UI copy must contain zero em/en dashes');
  // Must use authUtils wrappers rather than direct supabase.auth.getSession()/getUser()
  assert.doesNotMatch(invitePage, /supabase\.auth\.getSession\(/);
  assert.doesNotMatch(invitePage, /supabase\.auth\.getUser\(/);

  // Geo-block allowlist in both middleware.ts and config/geo-blocks.json
  const mw = read('middleware.ts');
  const authAllowBlock = mw.match(/const AUTH_ALWAYS_ALLOW\s*=\s*\[([\s\S]*?)\];/);
  assert.ok(authAllowBlock, 'middleware.ts must declare AUTH_ALWAYS_ALLOW');
  assert.match(authAllowBlock[1], /'\/club-invite'/);
  assert.match(authAllowBlock[1], /'\/club-invite\/'/);

  const geoBlocks = JSON.parse(read('config/geo-blocks.json'));
  assert.ok(geoBlocks.allow_paths.includes('/club-invite'), 'config/geo-blocks.json must allowlist /club-invite');
  assert.ok(geoBlocks.allow_paths.includes('/club-invite/'), 'config/geo-blocks.json must allowlist /club-invite/');

  // Profile edit auth hydration + login redirect + club welcome banner
  const profileHandlers = read('src/components/profile-edit/profileHandlers.js');
  assert.match(profileHandlers, /ensureAuthReady\s*\(\s*supabase\s*\)/);

  const profileEdit = read('pages/hub/profile-edit.js');
  assert.match(profileEdit, /\/auth\/login\?redirect=\/hub\/profile-edit/);
  assert.match(profileEdit, /rawWelcome === 'club'/);
  assert.match(profileEdit, /data-testid="club-welcome-photo-banner"/);
  const bannerSection = profileEdit.slice(
    profileEdit.indexOf('club-welcome-photo-banner'),
    profileEdit.indexOf('Got It', profileEdit.indexOf('club-welcome-photo-banner')) + 20
  );
  assert.doesNotMatch(bannerSection, /[\u2014\u2013]/, 'club welcome banner must contain zero em/en dashes');

  // X-Robots-Tag noindex, nofollow for /club-invite/:path*
  const nextConfig = read('next.config.js');
  assert.match(
    nextConfig,
    /source:\s*'\/club-invite\/:path\*'[\s\S]{0,200}key:\s*'X-Robots-Tag'[\s\S]{0,120}value:\s*'noindex, nofollow'/
  );
});

test('callback.js bridgeSignup guard skips commander invite claim during new OAuth signup and runs it on non-bridge sign-in', async () => {
  const callback = read('pages/auth/callback.js');
  const start = callback.indexOf('const bridgeSignup =');
  const end = callback.indexOf('// ── 6.6 Claim the club invite', start);
  assert.ok(start >= 0 && end > start, 'callback section 6.5 block not found');
  const snippet = callback.slice(start, end);

  const runSnippet = async ({ isNewSocial, pending }) => {
    const claimCalls = [];
    const ctx = {
      user: { id: 'u-oauth', app_metadata: { signup_profile_details_pending: pending } },
      router: { query: { signup_profile: isNewSocial ? '1' : undefined } },
      session: { access_token: 'jwt-oauth' },
      isNewSocialSignup: () => isNewSocial,
      redeemPendingSignupCodes: async () => null,
      redeemGrowthOffers: async () => null,
      claimPendingCommanderInvite: async (tok) => {
        claimCalls.push(tok);
        return { ok: true, profile_edit_url: '/hub/profile-edit?welcome=club' };
      },
      Promise,
    };
    await vm.runInNewContext(`(async () => { ${snippet}; await commanderInviteDone; })()`, ctx);
    return claimCalls;
  };

  assert.deepEqual(await runSnippet({ isNewSocial: true, pending: false }), [], 'new OAuth signup (bridgeSignup=true) must NOT claim prematurely');
  assert.deepEqual(await runSnippet({ isNewSocial: false, pending: true }), [], 'resumed Step 2 OAuth signup (bridgeSignup=true) must NOT claim prematurely');
  assert.deepEqual(await runSnippet({ isNewSocial: false, pending: false }), ['jwt-oauth'], 'non-bridge callback must claim pending commander invite');
});

test('signup.js claim destination helpers route claimed invites to /hub/profile-edit?welcome=club while preserving /hub/verify-phone', () => {
  const signup = read('pages/auth/signup.js');
  const start = signup.indexOf('const CLUB_WELCOME_PROFILE_EDIT_PATH');
  const end = signup.indexOf('// Password policy messages', start);
  assert.ok(start >= 0 && end > start, 'signup commander destination helpers not found');
  const helpers = vm.runInNewContext(
    `${signup.slice(start, end)}; ({ resolveCommanderClaimProfileDest, applyCommanderClaimSocialDest })`,
    { safePostAuthInvitePath, URL, encodeURIComponent }
  );

  const okClaim = { ok: true, profile_edit_url: '/hub/profile-edit?welcome=club' };
  assert.equal(helpers.resolveCommanderClaimProfileDest(okClaim), '/hub/profile-edit?welcome=club');
  assert.equal(helpers.resolveCommanderClaimProfileDest({ ok: true }), '/hub/profile-edit?welcome=club');
  assert.equal(helpers.resolveCommanderClaimProfileDest({ ok: false }), null);
  assert.equal(helpers.resolveCommanderClaimProfileDest(null), null);

  // Verify-phone flow rewrites ?next= from /club-invite/<token> or /hub/training/academy to /hub/profile-edit?welcome=club
  assert.equal(
    helpers.applyCommanderClaimSocialDest(`/hub/verify-phone?welcome=1&next=${encodeURIComponent(`/club-invite/${VALID_TOKEN}`)}`, okClaim),
    '/hub/verify-phone?welcome=1&next=%2Fhub%2Fprofile-edit%3Fwelcome%3Dclub'
  );
  assert.equal(
    helpers.applyCommanderClaimSocialDest('/hub/verify-phone?welcome=1&next=%2Fhub%2Ftraining%2Facademy', okClaim),
    '/hub/verify-phone?welcome=1&next=%2Fhub%2Fprofile-edit%3Fwelcome%3Dclub'
  );
  // Direct social destination routes straight to /hub/profile-edit?welcome=club
  assert.equal(helpers.applyCommanderClaimSocialDest(`/club-invite/${VALID_TOKEN}`, okClaim), '/hub/profile-edit?welcome=club');
  assert.equal(helpers.applyCommanderClaimSocialDest('/hub', null), '/hub');
});

test('login.js claims pending commander invite after sign-in and routes to /hub/profile-edit?welcome=club only when no explicit redirect was provided', async () => {
  const require = createRequire(import.meta.url);
  const ts = require('typescript');
  const React = require('react');
  const { act, create } = require('react-test-renderer');
  const compiled = ts.transpileModule(read('pages/auth/login.js'), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    fileName: 'login.jsx',
  }).outputText;

  const runLogin = async ({ query = {}, hasPendingToken = true, mfaEnabled = false }) => {
    const destinations = [];
    const claimCalls = [];
    const storage = new Map();
    const storageApi = {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: (k) => storage.delete(k),
    };
    const module = { exports: {} };
    const deps = {
      'next/router': { useRouter: () => ({ query, isReady: true, push: (p) => destinations.push(p), replace: () => {} }) },
      'next/head': { default: () => null },
      CinematicIntro: { useSignInOpening: () => ({ beginOpening: async () => {}, cancelOpening() {}, OpeningComponent: null }) },
      BridgeAuthShell: { default: ({ children }) => React.createElement('main', null, children) },
      AuthEntryChoices: { default: () => null },
      clubInvite: { authSwitchHref: (p) => p, isSafeRelativePath: (p) => typeof p === 'string' && p.startsWith('/') && !p.startsWith('//'), safeClubArenaPath: () => null },
      'safeRedirect.mjs': { safeRedirectPath: (p, fb) => (typeof p === 'string' && p.startsWith('/') ? p : fb) },
      commanderMemberInvite: {
        readPendingCommanderInvite: () => (hasPendingToken ? VALID_TOKEN : null),
        claimPendingCommanderInvite: async (tok) => {
          claimCalls.push(tok);
          return { ok: true, profile_edit_url: '/hub/profile-edit?welcome=club' };
        },
        safePostAuthInvitePath,
      },
      frontDoorClient: { passFrontDoor: async () => ({ ok: true }), FrontDoorRefusal: class extends Error {} },
      authUtils: { getAuthUser: async () => null },
      analytics: { capture: () => {}, identify: () => {}, FunnelEvents: { FIRST_LOGIN: 'first_login' } },
      phoneWelcome: { shouldOfferPhoneWelcome: () => false },
      reportSignInDevice: { reportSignInDevice: () => {} },
      authErrors: { AUTH_ORIGIN_KEY: 'auth_origin', OAUTH_PROVIDERS: ['google', 'facebook'], authErrorMessage: (c) => c, reportAuthError: () => {}, takeAuthErrorDetail: () => null },
      supabase: {
        supabase: {
          auth: {
            signInWithPassword: async () => ({
              data: { user: { id: 'u-login', email: 'member@example.com' }, session: { access_token: 'jwt-login-1' } },
              error: null,
            }),
          },
        },
      },
    };
    vm.runInNewContext(compiled, {
      module,
      exports: module.exports,
      console: { log() {}, warn() {} },
      setTimeout,
      clearTimeout,
      fetch: async () => ({ ok: true, json: async () => ({ mfaEnabled }) }),
      sessionStorage: storageApi,
      localStorage: storageApi,
      window: { location: { assign: (p) => destinations.push(p) } },
      require: (name) => {
        if (name === 'react' || name === 'react/jsx-runtime') return require(name);
        return deps[name] || deps[name.split('/').pop()] || {};
      },
    });
    let tree;
    await act(async () => { tree = create(React.createElement(module.exports.default)); });
    await act(async () => {
      tree.root.findByProps({ id: 'login-email' }).props.onChange({ target: { value: 'member@example.com' } });
      tree.root.findByProps({ id: 'login-password' }).props.onChange({ target: { value: 'ValidPass123!' } });
    });
    await act(async () => {
      await tree.root.findByType('form').props.onSubmit({ preventDefault() {} });
    });
    await act(async () => { tree.unmount(); });
    return { destinations, claimCalls };
  };

  // No explicit redirect + pending invite -> claims invite and lands on /hub/profile-edit?welcome=club
  const noRedirect = await runLogin({ query: {}, hasPendingToken: true });
  assert.deepEqual(noRedirect.claimCalls, ['jwt-login-1']);
  assert.deepEqual(noRedirect.destinations, ['/hub/profile-edit?welcome=club']);

  // Explicit redirect + pending invite -> claims invite and still honors explicit redirect
  const withRedirect = await runLogin({ query: { redirect: '/hub/training' }, hasPendingToken: true });
  assert.deepEqual(withRedirect.claimCalls, ['jwt-login-1']);
  assert.deepEqual(withRedirect.destinations, ['/hub/training']);

  // No pending invite -> does not call claim and lands on /hub
  const noPending = await runLogin({ query: {}, hasPendingToken: false });
  assert.deepEqual(noPending.claimCalls, []);
  assert.deepEqual(noPending.destinations, ['/hub']);

  // MFA-enrolled account + pending invite -> MUST NOT claim before second factor completes
  const withMfa = await runLogin({
    query: { redirect: `/club-invite/${VALID_TOKEN}` },
    hasPendingToken: true,
    mfaEnabled: true,
  });
  assert.deepEqual(withMfa.claimCalls, [], 'login.js must NEVER claim a pending invite before MFA challenge passes');
  assert.equal(withMfa.destinations.length, 1);
  assert.match(withMfa.destinations[0], /^\/auth\/mfa\?next=%2Fclub-invite%2F/);
});
