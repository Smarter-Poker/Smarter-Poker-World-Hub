/**
 * Executes the real GET /api/social/pages handler against an in-memory
 * database (helpers/route-harness.mjs). No network, no credentials.
 * Run: node --experimental-vm-modules --test __tests__/social-pages-viewer-comes-from-the-token.test.mjs
 *
 * WHY (security review follow-up, 2026-12-10; the two items the 2026-12-09
 * note left open).
 *
 * 1. Follow state was reported for `?user_id=<any account id>`. With no
 *    sign-in, anyone could ask whether a given account follows a given page
 *    (is_following) and, with followed_only=true, list every page that
 *    account follows. The viewer is now the verified bearer token; the query
 *    value is not read.
 * 2. The single-page reads (by id, by slug, by linked venue) handed a page
 *    with is_public = false to anyone who had its id, slug or venue number.
 *    Such a page now answers like a page that does not exist, except to its
 *    owner, an active member of the club it is linked to, and the staff of
 *    the venue it is linked to. The linked-venue lookup still says that a
 *    page exists, and nothing else, because the Commander app asks that
 *    without a token.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { fakeDb, fakeRes, loadRoute } from './helpers/route-harness.mjs';

const ROUTE = 'pages/api/social/pages/index.js';
const OWNER = 'a0000000-0000-4000-8000-000000000001';
const STRANGER = 'b0000000-0000-4000-8000-000000000002';
const FOLLOWER = 'b0000000-0000-4000-8000-000000000003';
const MEMBER = 'b0000000-0000-4000-8000-000000000004';
const STAFF = 'b0000000-0000-4000-8000-000000000005';
const PUBLIC_PAGE = 'f0000000-0000-4000-8000-000000000001';
const PRIVATE_CLUB_PAGE = 'f0000000-0000-4000-8000-000000000002';
const PRIVATE_VENUE_PAGE = 'f0000000-0000-4000-8000-000000000003';
const CLUB = 'c0000000-0000-4000-8000-0000000000aa';
const VENUE = '77';

function seed() {
  return {
    social_pages: [
      { id: PUBLIC_PAGE, owner_id: OWNER, name: 'Friday Game', slug: 'friday-game', page_type: 'club', is_public: true, follower_count: 5, metadata: {} },
      { id: PRIVATE_CLUB_PAGE, owner_id: OWNER, name: 'Hidden Draft', slug: 'hidden-draft', page_type: 'club', is_public: false, follower_count: 0, metadata: {}, linked_entity_type: 'club', linked_entity_id: CLUB, contact_email: 'draft@club.invalid' },
      { id: PRIVATE_VENUE_PAGE, owner_id: OWNER, name: 'Card Room Not Yet Open', slug: 'card-room-soon', page_type: 'venue', is_public: false, follower_count: 0, metadata: {}, linked_venue_id: VENUE, phone: '555-0100' },
    ],
    profiles: [{ id: OWNER, username: 'owner_player', avatar_url: null }],
    club_members: [{ user_id: MEMBER, club_id: CLUB, status: 'active' }],
    // A whole number there, text on the page: production's own column types.
    commander_staff: [{ id: 1, venue_id: Number(VENUE), user_id: STAFF, linked_user_id: null, is_active: true, role: 'dealer' }],
    venue_managers: [],
    social_page_followers: [{ id: 1, page_id: PUBLIC_PAGE, user_id: FOLLOWER }],
    slug_history: [],
  };
}

async function get(query, { viewer = null } = {}) {
  const db = fakeDb(seed());
  const route = await loadRoute(ROUTE, {
    imports: {
      supabaseServerClient: { createClient: () => db },
      'auth-middleware': {
        requireAuth: async () => null,
        // A verified token answers its own user; no token answers null.
        optionalAuth: async (req) => (req.headers.authorization && viewer ? { id: viewer } : null),
      },
      'check-slug': { formatSlug: (v) => v, validateSlug: () => ({ valid: true }) },
      apiErrorHandler: { reportApiError() {} },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {}, read: {} } },
      clubLiveSnapshot: {
        fetchLiveSnapshotsForPages: async () => new Map(),
        isSyntheticTestClub: () => false,
        resolveCanonicalClubSlug: () => null,
      },
    },
    globals: {
      process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://db.invalid', SUPABASE_SERVICE_ROLE_KEY: 'test-only' } },
      fetch: async () => { throw new Error('no network in this test'); },
    },
  });
  const res = fakeRes();
  const headers = viewer ? { authorization: 'Bearer test' } : {};
  await route.default({ method: 'GET', headers, query: { include_live: 'false', ...query } }, res);
  await new Promise((resolve) => setTimeout(resolve, 5));
  return { res, db };
}

const ids = (rows) => rows.map((r) => r.id).sort();

// ── 1. Whose follows are reported ──────────────────────────────────────────

test('legitimate: a signed-in follower sees their own follow on the page, by id and by slug', async () => {
  for (const query of [{ id: PUBLIC_PAGE }, { slug: 'friday-game' }]) {
    const { res } = await get(query, { viewer: FOLLOWER });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.is_following, true, JSON.stringify(query));
  }
});

test('legitimate: a signed-in follower sees their follows in the list and in the followed-only list', async () => {
  const list = await get({}, { viewer: FOLLOWER });
  assert.equal(list.res.body.data.find((p) => p.id === PUBLIC_PAGE).is_following, true);
  const followed = await get({ followed_only: 'true' }, { viewer: FOLLOWER });
  assert.deepEqual(ids(followed.res.body.data), [PUBLIC_PAGE]);
});

test('restricted: nobody learns whether another account follows a page by naming it in user_id', async () => {
  for (const viewer of [null, STRANGER]) {
    for (const query of [{ id: PUBLIC_PAGE, user_id: FOLLOWER }, { slug: 'friday-game', user_id: FOLLOWER }]) {
      const { res } = await get(query, { viewer });
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.data.is_following, false, `${viewer} ${JSON.stringify(query)}`);
    }
    const list = await get({ user_id: FOLLOWER }, { viewer });
    assert.equal(list.res.statusCode, 200);
    for (const row of list.res.body.data) assert.notEqual(row.is_following, true, `${viewer} list`);
  }
});

test('restricted: nobody lists the pages another account follows', async () => {
  const anonymous = await get({ followed_only: 'true', user_id: FOLLOWER });
  assert.equal(anonymous.res.statusCode, 200);
  assert.deepEqual(anonymous.res.body.data, []);
  const stranger = await get({ followed_only: 'true', user_id: FOLLOWER }, { viewer: STRANGER });
  assert.deepEqual(stranger.res.body.data, []);
});

// ── 2. A page that is not public ───────────────────────────────────────────

test('legitimate: anyone reads a public page', async () => {
  for (const viewer of [null, STRANGER]) {
    const { res } = await get({ id: PUBLIC_PAGE }, { viewer });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.name, 'Friday Game');
  }
});

test('legitimate: the owner reads their non-public page by id and by slug', async () => {
  for (const query of [{ id: PRIVATE_CLUB_PAGE }, { slug: 'hidden-draft' }]) {
    const { res } = await get(query, { viewer: OWNER });
    assert.equal(res.statusCode, 200, JSON.stringify(query));
    assert.equal(res.body.data.name, 'Hidden Draft');
    assert.equal(res.body.data.viewer_is_owner, true);
  }
});

test('legitimate: an active member of the linked club and the staff of the linked venue read it', async () => {
  const member = await get({ id: PRIVATE_CLUB_PAGE }, { viewer: MEMBER });
  assert.equal(member.res.statusCode, 200);
  assert.equal(member.res.body.data.name, 'Hidden Draft');
  assert.equal(member.res.body.data.owner_id, undefined, 'a member is not handed the owner account id');
  const staff = await get({ id: PRIVATE_VENUE_PAGE }, { viewer: STAFF });
  assert.equal(staff.res.statusCode, 200);
  assert.equal(staff.res.body.data.name, 'Card Room Not Yet Open');
});

test('restricted: a non-public page answers 404 to a visitor with no sign-in and to a signed-in stranger', async () => {
  for (const viewer of [null, STRANGER]) {
    for (const query of [{ id: PRIVATE_CLUB_PAGE }, { slug: 'hidden-draft' }, { id: PRIVATE_VENUE_PAGE }, { slug: 'card-room-soon' }]) {
      const { res, db } = await get(query, { viewer });
      assert.equal(res.statusCode, 404, `${viewer} ${JSON.stringify(query)}`);
      assert.deepEqual(res.body, { success: false, error: 'Page not found' });
      assert.equal(db.rpcCalls.length, 0, 'a refused read does not count as a view');
    }
  }
});

test('restricted: membership of another club, or staff of another venue, opens nothing', async () => {
  assert.equal((await get({ id: PRIVATE_VENUE_PAGE }, { viewer: MEMBER })).res.statusCode, 404);
  assert.equal((await get({ id: PRIVATE_CLUB_PAGE }, { viewer: STAFF })).res.statusCode, 404);
});

test('restricted: the linked-venue lookup tells a stranger only that a page exists', async () => {
  for (const viewer of [null, STRANGER]) {
    const { res } = await get({ linked_venue_id: VENUE }, { viewer });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body.data, [{ id: PRIVATE_VENUE_PAGE, is_public: false, restricted: true, viewer_is_owner: false }]);
  }
});

test('legitimate: the venue staff and the owner get the whole page from the linked-venue lookup', async () => {
  for (const viewer of [STAFF, OWNER]) {
    const { res } = await get({ linked_venue_id: VENUE }, { viewer });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.length, 1);
    assert.equal(res.body.data[0].name, 'Card Room Not Yet Open');
    assert.equal(res.body.data[0].restricted, undefined);
  }
});
