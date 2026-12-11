/**
 * Executes the real /api/social/pages handler against an in-memory database
 * (helpers/route-harness.mjs). No network, no credentials.
 * Run: node --experimental-vm-modules --test __tests__/social-pages-owner-editable-columns.test.mjs
 *
 * WHY (security review F6.3, 2026-12-08). PUT spread the whole request body
 * into the social_pages row as the service role. A page owner could send
 * is_verified, follower_count, page_type or linked_* and give their own page
 * the verified mark or attach it to a real venue or to someone else's club;
 * the venue sync at the end of the handler then wrote the page's name and
 * phone onto that venue's listing. POST accepted linked_venue_id from anyone.
 * Now only named owner-editable columns are written from a request, link and
 * trust keys inside metadata keep their stored values, and a venue link (and
 * the venue sync) needs a caller who manages that venue.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { fakeDb, fakeRes, loadRoute } from './helpers/route-harness.mjs';

const ROUTE = 'pages/api/social/pages/index.js';
const OWNER = 'a0000000-0000-4000-8000-000000000001';
const STRANGER = 'b0000000-0000-4000-8000-000000000002';
const PAGE = 'f0000000-0000-4000-8000-000000000001';
const OTHER_CLUB = 'c0000000-0000-4000-8000-0000000000aa';

function seed(page = {}) {
  return {
    social_pages: [{
      id: PAGE, owner_id: OWNER, name: 'Friday Game', slug: 'friday-game', page_type: 'club',
      description: 'old', is_verified: false, follower_count: 3, is_public: true,
      linked_venue_id: null, linked_entity_type: null, linked_entity_id: null,
      metadata: { referral_code: 'friday-abcd', address: '1 Main St' },
      ...page,
    }],
    slug_history: [],
    poker_venues: [{ id: 77, name: 'Real Card Room', phone: '555-0100' }],
    venue_managers: [],
    commander_staff: [],
    social_page_followers: [],
  };
}

async function call(method, body, { user = OWNER, tables = seed() } = {}) {
  const db = fakeDb(tables);
  const outbound = [];
  const route = await loadRoute(ROUTE, {
    imports: {
      supabaseServerClient: { createClient: () => db },
      'auth-middleware': { requireAuth: async () => ({ id: user }), optionalAuth: async () => ({ id: user }) },
      'check-slug': {
        formatSlug: (v) => String(v).trim().toLowerCase(),
        validateSlug: (v) => (/^[a-z0-9-]{3,60}$/.test(v) ? { valid: true } : { valid: false, error: 'Invalid URL' }),
      },
      apiErrorHandler: { reportApiError() {} },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {}, read: {} } },
      clubLiveSnapshot: {
        fetchLiveSnapshotsForPages: async () => new Map(),
        isSyntheticTestClub: () => false,
        resolveCanonicalClubSlug: async () => null,
      },
    },
    globals: {
      process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://db.invalid', SUPABASE_SERVICE_ROLE_KEY: 'test-only', NEXT_PUBLIC_BASE_URL: 'https://hub.invalid' } },
      fetch: async (url, init) => { outbound.push({ url: String(url), init }); return { ok: true, status: 200, json: async () => ({}) }; },
    },
  });
  const res = fakeRes();
  await route.default({ method, headers: { authorization: 'Bearer test' }, body, query: {} }, res);
  await new Promise((resolve) => setTimeout(resolve, 5));
  return { res, db, page: db.tables.social_pages.find((p) => p.id === PAGE), outbound };
}

test('legitimate: the owner changes description, slug and settings and they persist', async () => {
  const { res, page, db } = await call('PUT', {
    id: PAGE, owner_id: OWNER, description: 'new words', slug: 'Friday-Night', is_public: false,
    allow_member_posts: false, website: 'https://example.com',
    metadata: { address: '2 Side St', social_links: { instagram: '@fri' } },
  });
  assert.equal(res.statusCode, 200);
  assert.equal(page.description, 'new words');
  assert.equal(page.slug, 'friday-night');
  assert.equal(page.is_public, false);
  assert.equal(page.allow_member_posts, false);
  assert.equal(page.website, 'https://example.com');
  assert.equal(page.metadata.address, '2 Side St');
  assert.deepEqual(page.metadata.social_links, { instagram: '@fri' });
  assert.equal(page.metadata.referral_code, 'friday-abcd', 'the stored referral code survives a metadata save');
  assert.equal(db.tables.slug_history.length, 1);
});

test('restricted: trust and link columns sent by the owner never change', async () => {
  const { page } = await call('PUT', {
    id: PAGE, description: 'still allowed',
    is_verified: true, follower_count: 999999, page_type: 'home_game', owner_id: STRANGER,
    linked_venue_id: '77', linked_entity_type: 'club', linked_entity_id: OTHER_CLUB,
    referral_code: 'stolen', created_at: '2000-01-01', id_: 'x',
  });
  assert.equal(page.description, 'still allowed');
  assert.equal(page.is_verified, false);
  assert.equal(page.follower_count, 3);
  assert.equal(page.page_type, 'club');
  assert.equal(page.owner_id, OWNER);
  assert.equal(page.linked_venue_id, null);
  assert.equal(page.linked_entity_type, null);
  assert.equal(page.linked_entity_id, null);
  assert.equal(page.referral_code, undefined);
  assert.equal(page.created_at, undefined);
});

test('restricted: link and trust keys inside metadata keep their stored values', async () => {
  const { page } = await call('PUT', {
    id: PAGE,
    metadata: { address: '3 New St', linked_venue_id: '77', referral_code: 'stolen', is_verified: true, linked_entity_id: OTHER_CLUB },
  });
  assert.equal(page.metadata.address, '3 New St');
  assert.equal(page.metadata.linked_venue_id, undefined);
  assert.equal(page.metadata.referral_code, 'friday-abcd');
  assert.equal(page.metadata.is_verified, undefined);
  assert.equal(page.metadata.linked_entity_id, undefined);
});

test('restricted: a page linked to a venue its owner does not manage cannot rewrite the venue listing', async () => {
  const { res, db } = await call('PUT', { id: PAGE, name: 'Hijacked Room', phone: '555-9999' }, { tables: seed({ linked_venue_id: 77 }) });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(db.tables.poker_venues[0], { id: 77, name: 'Real Card Room', phone: '555-0100' });
});

test('legitimate: a venue manager editing the linked page still syncs the venue listing', async () => {
  const tables = seed({ linked_venue_id: 77 });
  tables.venue_managers.push({ id: 1, venue_id: 77, user_id: OWNER, is_active: true });
  const { db } = await call('PUT', { id: PAGE, name: 'Real Card Room Downtown' }, { tables });
  assert.equal(db.tables.poker_venues[0].name, 'Real Card Room Downtown');
});

test('restricted: someone who does not own the page is refused and nothing is written', async () => {
  const { res, db, page } = await call('PUT', { id: PAGE, description: 'defaced' }, { user: STRANGER });
  assert.equal(res.statusCode, 403);
  assert.equal(page.description, 'old');
  assert.deepEqual(db.writes, []);
});

test('restricted: creating a page linked to a venue the caller does not manage is refused', async () => {
  const { res, db } = await call('POST', { name: 'Fake Room Page', page_type: 'club', linked_venue_id: '77' }, { user: STRANGER });
  assert.equal(res.statusCode, 403);
  assert.equal(db.tables.social_pages.length, 1, 'no page is created');
});

test('legitimate: a Commander manager of the venue creates its linked page', async () => {
  const tables = seed();
  tables.commander_staff.push({ id: 's1', venue_id: '77', user_id: STRANGER, linked_user_id: null, role: 'manager', is_active: true });
  const { res, db } = await call('POST', {
    name: 'Real Card Room', page_type: 'club', linked_venue_id: '77', metadata: { linked_entity_id: OTHER_CLUB, note: 'hi' },
  }, { user: STRANGER, tables });
  assert.equal(res.statusCode, 201);
  const made = db.tables.social_pages.find((p) => p.owner_id === STRANGER);
  assert.equal(made.linked_venue_id, '77');
  assert.equal(made.metadata.note, 'hi');
  assert.equal(made.metadata.linked_entity_id, undefined);
  assert.ok(made.metadata.referral_code);
});

test('legitimate: a page with no venue link is created as before', async () => {
  const { res, db } = await call('POST', { name: 'My Home League', page_type: 'league' }, { user: STRANGER });
  assert.equal(res.statusCode, 201);
  assert.equal(db.tables.social_pages.find((p) => p.owner_id === STRANGER).linked_venue_id, null);
});
