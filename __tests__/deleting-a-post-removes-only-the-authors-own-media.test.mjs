/**
 * Route audit WH-D4 (2026-12-10). /api/posts/delete removed, as the service
 * role, every social-media storage object a post's media_urls named.
 * media_urls is whatever the author sent when creating the post
 * (pages/api/social/create-post.js stores it unchecked), so an account could
 * create a post naming another player's photo or video and delete the post:
 * the other player's object was removed from storage.
 *
 * Only objects in the post author's own folder are removed now. Uploads are
 * stored as <folder>/<account id>/<file>. These cases run the real handler.
 * Run: node --experimental-vm-modules --test __tests__/deleting-a-post-removes-only-the-authors-own-media.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRouteContext, loadModule, response, fakeSupabase } from './helpers/api-route-vm.mjs';

const AUTHOR = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const VICTIM = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const GOD = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const BASE = 'https://fixture.invalid/storage/v1/object/public/social-media/';

async function deletePost({ mediaUrls, caller = AUTHOR, callerRole = 'player' }) {
    const removed = [];
    const db = fakeSupabase({
        authUsers: { [caller]: { id: caller } },
        tables: {
            profiles: [{ id: caller, role: callerRole }],
            social_posts: [{ id: 'post-1', author_id: AUTHOR, media_urls: mediaUrls }],
        },
    });
    db.storage = { from: bucket => ({ remove: async paths => { removed.push(...paths.map(path => `${bucket}/${path}`)); return { error: null }; } }) };
    const context = createRouteContext({
        process: { env: { SUPABASE_SERVICE_ROLE_KEY: 'unit-test', NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.invalid' } },
        Array, String, JSON,
    });
    const route = await loadModule('pages/api/posts/delete.js', {
        supabaseServerClient: { createClient: () => db },
        apiErrorHandler: { reportApiError() {} },
        apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {} } },
    }, context);
    const res = response();
    await route.namespace.default({ method: 'POST', headers: { authorization: 'Bearer t' }, body: { postId: 'post-1' } }, res);
    return { res, removed, db };
}

test('legitimate: deleting a post removes the author\'s own photos and videos', async () => {
    const { res, removed, db } = await deletePost({
        mediaUrls: [`${BASE}photos/${AUTHOR}/1765300000000_ab12cd_hand.jpg`, `${BASE}videos/${AUTHOR}/1765300000001_ef34gh_clip.mp4?t=1`, `${BASE}${AUTHOR}/1765300000002_ij56kl_note.png`],
    });
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    assert.deepEqual(removed, [
        `social-media/photos/${AUTHOR}/1765300000000_ab12cd_hand.jpg`,
        `social-media/videos/${AUTHOR}/1765300000001_ef34gh_clip.mp4`,
        `social-media/${AUTHOR}/1765300000002_ij56kl_note.png`,
    ]);
    assert.equal(db.tables.social_posts.length, 0, 'the post is gone');
});

test('restricted: a post that names another account\'s object does not get that object removed', async () => {
    const theirs = `${BASE}photos/${VICTIM}/1765300000000_zz99yy_family.jpg`;
    const { res, removed, db } = await deletePost({ mediaUrls: [theirs, `${BASE}videos/${VICTIM}/1765300000001_clip.mp4`] });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(removed, [], 'nothing of the other account was removed');
    assert.equal(db.tables.social_posts.length, 0, 'the caller\'s own post is still deleted');
});

test('restricted: a mixed post removes only the author\'s objects', async () => {
    const { removed } = await deletePost({
        mediaUrls: [`${BASE}photos/${VICTIM}/a.jpg`, `${BASE}photos/${AUTHOR}/b.jpg`, `${BASE}sandbox/hand-1765300000000.png`],
    });
    assert.deepEqual(removed, [`social-media/photos/${AUTHOR}/b.jpg`]);
});

test('restricted: a path cannot be dressed up as the author\'s folder', async () => {
    const { removed } = await deletePost({
        mediaUrls: [
            `${BASE}photos/${AUTHOR}/../${VICTIM}/a.jpg`,
            `${BASE}photos/${AUTHOR}%2F..%2F${VICTIM}/a.jpg`,
            `${BASE}photos/${VICTIM}/${AUTHOR}`,
            `${BASE}photos/${VICTIM}/x${AUTHOR}/a.jpg`,
            `${BASE}photos//${VICTIM}/a.jpg`,
            `${BASE}${AUTHOR}`,
            { url: `${BASE}photos/${VICTIM}/a.jpg` },
        ],
    });
    assert.deepEqual(removed, []);
});

test('legitimate: a moderator deleting a post removes the AUTHOR\'s media, not their own folder', async () => {
    const { res, removed } = await deletePost({
        caller: GOD, callerRole: 'god',
        mediaUrls: [`${BASE}photos/${AUTHOR}/b.jpg`, `${BASE}photos/${GOD}/mine.jpg`],
    });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(removed, [`social-media/photos/${AUTHOR}/b.jpg`]);
});
