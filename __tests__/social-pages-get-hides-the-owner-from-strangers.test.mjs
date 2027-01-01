/**
 * Executes the real GET /api/social/pages handler against an in-memory
 * database (helpers/route-harness.mjs). No network, no credentials.
 * Run: node --experimental-vm-modules --test __tests__/social-pages-get-hides-the-owner-from-strangers.test.mjs
 *
 * WHY (security review follow-up, 2026-12-09). GET is anonymous and returned
 * whole rows, so anyone could read which account owns a page (owner_id, the
 * owner profile's id, an owner_id kept inside metadata). Worse,
 * `?owner_id=<any account id>` with no sign-in returned that account's
 * non-public and home-game pages, and with include_memberships=true the pages
 * of every club it belongs to plus its per-identity unread counts. The owner
 * view is now granted from the verified bearer token only.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { fakeDb, fakeRes, loadRoute } from './helpers/route-harness.mjs';

const ROUTE = 'pages/api/social/pages/index.js';
const OWNER = 'a0000000-0000-4000-8000-000000000001';
const STRANGER = 'b0000000-0000-4000-8000-000000000002';
const PUBLIC_PAGE = 'f0000000-0000-4000-8000-000000000001';
const PRIVATE_PAGE = 'f0000000-0000-4000-8000-000000000002';
const HOME_PAGE = 'f0000000-0000-4000-8000-000000000003';
const CLUB = 'c0000000-0000-4000-8000-0000000000aa';

function seed() {
  return {
    social_pages: [
      { id: PUBLIC_PAGE, owner_id: OWNER, name: 'Friday Game', slug: 'friday-game', page_type: 'club', is_public: true, follower_count: 5, metadata: { owner_id: OWNER, address: '1 Main St' } },
      { id: PRIVATE_PAGE, owner_id: OWNER, name: 'Hidden Draft', slug: 'hidden-draft', page_type: 'club', is_public: false, follower_count: 0, metadata: {} },
      { id: HOME_PAGE, owner_id: OWNER, name: 'Kitchen Table', slug: 'kitchen-table', page_type: 'home_game', is_public: true, follower_count: 0, metadata: {} },
    ],
    profiles: [{ id: OWNER, username: 'owner_player', avatar_url: 'https://cdn.invalid/a.png' }],
    club_members: [{ user_id: OWNER, club_id: CLUB, status: 'active' }],
    social_page_followers: [],
    slug_history: [],
  };
}

async function get(query, { viewer = null, fixtures = seed() } = {}) {
  const db = fakeDb(fixtures);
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
const mentionsOwner = (value) => JSON.stringify(value).includes(OWNER);

test('legitimate: the signed-in owner lists all of their own pages, private and home game included', async () => {
  const { res } = await get({ owner_id: OWNER }, { viewer: OWNER });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(ids(res.body.data), [PUBLIC_PAGE, PRIVATE_PAGE, HOME_PAGE].sort());
  for (const row of res.body.data) {
    assert.equal(row.owner_id, OWNER);
    assert.equal(row.viewer_is_owner, true);
  }
});

test('legitimate: the signed-in owner opening their page sees it as the owner', async () => {
  const { res } = await get({ id: PUBLIC_PAGE }, { viewer: OWNER });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.owner_id, OWNER);
  assert.equal(res.body.data.viewer_is_owner, true);
  assert.equal(res.body.data.owner.username, 'owner_player');
});

test('legitimate: a stranger still sees the public page, its name and the owner username', async () => {
  const { res } = await get({ slug: 'friday-game' });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.name, 'Friday Game');
  assert.equal(res.body.data.owner.username, 'owner_player');
  assert.equal(res.body.data.metadata.address, '1 Main St');
  assert.equal(res.body.data.viewer_is_owner, false);
});

test('restricted: a signed-out GET by id or slug carries no owner account id anywhere', async () => {
  for (const query of [{ id: PUBLIC_PAGE }, { slug: 'friday-game' }]) {
    const { res } = await get(query);
    assert.equal(res.statusCode, 200);
    assert.equal('owner_id' in res.body.data, false, 'owner_id is not returned to a non-owner');
    assert.equal(mentionsOwner(res.body), false, 'the owner id appears nowhere in the answer (owner.id, metadata.owner_id)');
  }
});

test('restricted: a different signed-in player gets no owner account id either', async () => {
  const { res } = await get({ id: PUBLIC_PAGE }, { viewer: STRANGER });
  assert.equal(mentionsOwner(res.body), false);
});

test('restricted: ?owner_id with no sign-in lists only that account public, non-home-game pages, without the owner id', async () => {
  const { res } = await get({ owner_id: OWNER });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(ids(res.body.data), [PUBLIC_PAGE]);
  assert.equal(mentionsOwner(res.body.data), false);
});

test('restricted: another player passing ?owner_id&include_memberships gets no private pages, memberships or unread counts', async () => {
  const { res, db } = await get({ owner_id: OWNER, include_memberships: 'true' }, { viewer: STRANGER });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(ids(res.body.data), [PUBLIC_PAGE]);
  assert.equal(db.reads.some((r) => r.table === 'club_members'), false, 'the target account memberships are not read');
  assert.equal(db.rpcCalls.some((c) => c.name === 'fn_get_all_identity_unread_counts'), false, 'no unread counts for someone else');
  assert.equal(res.body.data.some((p) => 'unread_count' in p), false);
});

test('generic Social Pages withhold promoted Home Games on every public lookup', async () => {
  for (const page_type of ['home_game', 'club']) {
    const fixtures = seed();
    const home = fixtures.social_pages.find(row => row.id === HOME_PAGE);
    Object.assign(home, { page_type, linked_entity_type: 'home_group', linked_entity_id: 'group',
      linked_venue_id: '71', metadata: { address: '12 Private Lane' } });
    for (const query of [{ id: HOME_PAGE }, { slug: home.slug }]) {
      const { res } = await get(query, { fixtures });
      assert.equal(res.statusCode, 404);
      assert.doesNotMatch(JSON.stringify(res.body), /Private Lane/);
    }
    const venue = await get({ linked_venue_id: '71' }, { fixtures });
    assert.deepEqual(ids(venue.res.body.data), []);
    const list = await get({}, { fixtures });
    assert.deepEqual(ids(list.res.body.data), [PUBLIC_PAGE]);
  }
});

test('the promoted Social Page redirects to the public Home Game without embedding private details in its HTML', async () => {
  const source = await readFile(new URL('../pages/hub/social-pages/[pageId].js', import.meta.url), 'utf8');
  const ssr = source.slice(source.indexOf('export async function getServerSideProps(')).replace('export ', '');
  const db = fakeDb({ social_pages: [{ id: HOME_PAGE, slug: 'friday', page_type: 'club', linked_entity_type: 'home_group',
    is_public: true, name: 'Friday Night', description: '12 Private Lane' }] });
  const render = new Function('_spgssGetSupabase', ssr + ';return getServerSideProps;')(() => db);
  for (const pageId of [HOME_PAGE, 'friday']) {
    const result = await render({ params: { pageId } });
    assert.equal(result.redirect.destination, '/hub/home-games/friday');
    assert.equal(result.props, undefined);
  }
});

// January 1, 2027: a closed club is kept and its members keep their rows, so every
// club a person was ever in stayed in the header menu as a page to act as.
test('the pages a person can act as leave out closed clubs, and only there', async () => {
  const fixtures = seed();
  const CLOSED = 'c0000000-0000-4000-8000-0000000000bb';
  const page = (id, club, owner_id = STRANGER) => ({ id, owner_id, name: id, slug: id, page_type: 'club',
    is_public: true, follower_count: 0, metadata: {}, linked_entity_type: 'club', linked_entity_id: club });
  fixtures.clubs = [
    { id: CLUB, owner_id: STRANGER, lifecycle_status: 'active' },
    { id: CLOSED, owner_id: OWNER, lifecycle_status: 'retired' },
    { id: 'left', owner_id: STRANGER, lifecycle_status: 'retired' },
  ];
  for (const club_id of [CLOSED, 'left']) fixtures.club_members.push({ user_id: OWNER, club_id, status: 'active' });
  fixtures.social_pages.push(page('closed-own', CLOSED, OWNER), page('closed-joined', 'left'), page('open-joined', CLUB));
  const acting = await get({ owner_id: OWNER, include_memberships: 'true' }, { viewer: OWNER, fixtures });
  assert.equal(acting.res.statusCode, 200);
  assert.deepEqual(ids(acting.res.body.data), [HOME_PAGE, PRIVATE_PAGE, PUBLIC_PAGE, 'open-joined'].sort());
  const managing = await get({ owner_id: OWNER }, { viewer: OWNER, fixtures });
  assert.ok(ids(managing.res.body.data).includes('closed-own'), 'its owner can still find it among his pages');
});
