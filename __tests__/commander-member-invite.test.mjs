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
import path from 'node:path';
import { test } from 'node:test';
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

  // Terminal 404 / 409 / 410 all clear storage
  for (const status of [404, 409, 410]) {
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
    profile_edit_url: '/hub/profile-edit',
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

// ── 4. Wiring & Safety Pins ──────────────────────────────────────────────────

const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');

test('signup, callback, verify-phone, and /club-invite/[token] are wired end-to-end safely', () => {
  const signup = read('pages/auth/signup.js');
  assert.match(signup, /from '\.\.\/\.\.\/src\/lib\/commanderMemberInvite'/);
  assert.ok((signup.match(/claimPendingCommanderInvite\(/g) || []).length >= 3, 'signup must claim in auto-confirm, OTP verify, and social completion');

  const callback = read('pages/auth/callback.js');
  assert.match(callback, /claimPendingCommanderInvite/);
  assert.match(callback, /safePostAuthInvitePath/);

  const verifyPhone = read('pages/hub/verify-phone.js');
  assert.match(verifyPhone, /safePostAuthInvitePath/);
  assert.match(verifyPhone, /\/club-invite\//);
  assert.match(verifyPhone, /\/hub\/profile-edit/);

  const invitePage = read('pages/club-invite/[token].js');
  assert.match(invitePage, /\/api\/commander-invite\/resolve\?token=/);
  assert.match(invitePage, /savePendingCommanderInvite/);
  assert.match(invitePage, /claimPendingCommanderInvite/);
  assert.match(invitePage, /signup_email_prefill/);
  assert.match(invitePage, /\/hub\/profile-edit/);
  assert.match(invitePage, /\/hub\/social-pages\?tab=following/);
  // Must use authUtils wrappers rather than direct supabase.auth.getSession()/getUser()
  assert.doesNotMatch(invitePage, /supabase\.auth\.getSession\(/);
  assert.doesNotMatch(invitePage, /supabase\.auth\.getUser\(/);
});
