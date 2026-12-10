/**
 * Executes the real DELETE /api/social/pages/posts and POST
 * /api/social/create-post handlers (helpers/route-harness.mjs). No network.
 * Run: node --experimental-vm-modules --test __tests__/deleting-a-page-post-removes-only-the-authors-own-media.test.mjs
 *
 * WHY (2026-12-10, found by route audit WH-D4, the same defect it closed in
 * /api/posts/delete). Deleting a page post removed, as the service role,
 * every social-media storage object the post's media_urls named. media_urls
 * is whatever was sent when the post was written, so an account could write
 * a page post naming another player's photo or video and delete it: the
 * other player's object was removed from storage. Only objects in the post
 * author's own folder (<folder>/<account id>/<file>) are removed now.
 * create-post stored media_urls unchecked, whatever it held; it now takes a
 * list of addresses and nothing else.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { fakeDb, fakeRes, loadRoute } from './helpers/route-harness.mjs';

const AUTHOR = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const VICTIM = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const PAGE_OWNER = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const PAGE = 'f0000000-0000-4000-8000-000000000001';
const BASE = 'https://fixture.invalid/storage/v1/object/public/social-media/';
const ENV = { NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.invalid', SUPABASE_SERVICE_ROLE_KEY: 'unit-test' };

async function deletePagePost({ mediaUrls, caller = AUTHOR }) {
  const removed = [];
  const db = fakeDb({
    social_page_posts: [{ id: 'post-1', author_id: AUTHOR, page_id: PAGE, media_urls: mediaUrls }],
    social_pages: [{ id: PAGE, owner_id: PAGE_OWNER }],
    social_posts: [],
  });
  db.storage = { from: (bucket) => ({ remove: async (paths) => { removed.push(...paths.map((p) => `${bucket}/${p}`)); return { error: null }; } }) };
  const route = await loadRoute('pages/api/social/pages/posts.js', {
    imports: {
      serverAuth: { getServerUserWithFallback: async () => ({ user: null }) },
      supabaseServerClient: { createClient: () => db },
      'auth-middleware': { requireAuth: async () => ({ id: caller }) },
      apiErrorHandler: { reportApiError() {} },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {}, read: {} } },
      socialPrivacyServer: { isHomeGameSocialPage: () => false, homeGamePagePublicFlags: async () => new Map(), homeGameSocialWriteAccess: async () => ({}) },
    },
    globals: { process: { env: ENV } },
  });
  const res = fakeRes();
  await route.default({ method: 'DELETE', headers: { authorization: 'Bearer t' }, query: { id: 'post-1' }, body: {} }, res);
  return { res, removed, db };
}

test('legitimate: deleting a page post removes the author\'s own photos and videos', async () => {
  const { res, removed, db } = await deletePagePost({
    mediaUrls: [`${BASE}photos/${AUTHOR}/1765300000000_ab12cd_hand.jpg`, `${BASE}videos/${AUTHOR}/1765300000001_ef34gh_clip.mp4?t=1`],
  });
  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  assert.deepEqual(removed, [
    `social-media/photos/${AUTHOR}/1765300000000_ab12cd_hand.jpg`,
    `social-media/videos/${AUTHOR}/1765300000001_ef34gh_clip.mp4`,
  ]);
  assert.equal(db.tables.social_page_posts.length, 0, 'the post is gone');
});

test('restricted: a page post that names another account\'s object does not get that object removed', async () => {
  const theirs = `${BASE}photos/${VICTIM}/1765300000000_zz99yy_family.jpg`;
  const { res, removed, db } = await deletePagePost({ mediaUrls: [theirs, `${BASE}photos/${AUTHOR}/1765300000003_mine.jpg`] });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(removed, [`social-media/photos/${AUTHOR}/1765300000003_mine.jpg`]);
  assert.equal(db.tables.social_page_posts.length, 0, 'the post itself is still deleted');
});

test('restricted: a path that climbs, is encoded or only mentions the author is not treated as the author\'s', async () => {
  const { removed } = await deletePagePost({
    mediaUrls: [
      `${BASE}photos/${AUTHOR}/../${VICTIM}/secret.jpg`,
      `${BASE}photos/${VICTIM}/${AUTHOR}`,
      `${BASE}photos/%2e%2e/${AUTHOR}/x.jpg`,
      `${BASE}photos/${VICTIM}/x-${AUTHOR}.jpg`,
      `${BASE}photos//${AUTHOR}/x.jpg`,
    ],
  });
  assert.deepEqual(removed, []);
});

test('restricted: the page owner removing a member\'s post removes that member\'s objects and nobody else\'s', async () => {
  const { res, removed } = await deletePagePost({
    caller: PAGE_OWNER,
    mediaUrls: [`${BASE}photos/${AUTHOR}/1.jpg`, `${BASE}photos/${VICTIM}/2.jpg`, `${BASE}photos/${PAGE_OWNER}/3.jpg`],
  });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(removed, [`social-media/photos/${AUTHOR}/1.jpg`]);
});

test('restricted: a stranger deletes nothing and removes nothing', async () => {
  const { res, removed, db } = await deletePagePost({ caller: VICTIM, mediaUrls: [`${BASE}photos/${AUTHOR}/1.jpg`] });
  assert.equal(res.statusCode, 403);
  assert.deepEqual(removed, []);
  assert.equal(db.tables.social_page_posts.length, 1);
});

// ── create-post: media_urls is a list of addresses ─────────────────────────
async function createPost(body) {
  const db = fakeDb({ social_posts: [], profiles: [{ id: AUTHOR, username: 'author' }] }, {
    rpc: { fn_create_social_post: async () => ({ data: { success: true, id: 'new-post' }, error: null }) },
  });
  const route = await loadRoute('pages/api/social/create-post.js', {
    imports: {
      supabaseServerClient: { createClient: () => db },
      'auth-middleware': { requireAuth: async () => ({ id: AUTHOR }) },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {}, read: {} } },
      apiErrorHandler: { reportApiError() {} },
      socialTopics: { deriveSocialPostTopics: () => ({ topic: null, topics: [] }) },
    },
    globals: { process: { env: ENV } },
  });
  const res = fakeRes();
  await route.default({ method: 'POST', headers: { authorization: 'Bearer t' }, query: {}, body }, res);
  return { res, db };
}

test('legitimate: a post with photo addresses is created', async () => {
  const { res, db } = await createPost({ content: 'River card', media_urls: [`${BASE}photos/${AUTHOR}/1.jpg`] });
  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  assert.equal(db.rpcCalls.filter((c) => c.name === 'fn_create_social_post').length, 1);
});

test('restricted: media that is not a list of addresses is refused before anything is written', async () => {
  for (const media_urls of ['https://x.invalid/a.jpg', { 0: 'a' }, [{ url: 'a' }], [null], [42], [''], ['x'.repeat(2049)]]) {
    const { res, db } = await createPost({ content: 'River card', media_urls });
    assert.equal(res.statusCode, 400, JSON.stringify(media_urls).slice(0, 60));
    assert.equal(db.rpcCalls.length, 0);
    assert.equal(db.writes.length, 0);
  }
});
