// LAW: a player's room photo is seen by nobody until the owner says yes (2026-12-31).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { addGamePhoto, addPhoto, decidePhoto, removePlayerPhotos, shownGamePhotos, shownPhotos, venueNumber, waitingPhotos } from '../src/lib/poker-near-me/venuePhotos.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const ACTOR = '11111111-1111-4111-8111-111111111111'; const PHOTO = '22222222-2222-4222-8222-222222222222';
function world({ rows = [], insertFails = false } = {}) {
  const files = []; const removed = []; const asked = [];
  const store = { upload: async (path) => { files.push(path); return { error: null }; }, remove: async (paths) => { removed.push(...paths); return { error: null }; }, getPublicUrl: (path) => ({ data: { publicUrl: 'https://files.test/' + path } }) };
  const from = (table) => {
    let insert = null; let patch = null; const where = [];
    const q = new Proxy({}, { get: (_, key) => key === 'then' ? (done) => {
      asked.push({ table, where, insert, patch });
      if (insert) return done(insertFails ? { data: null, error: { message: 'refused' } } : { data: { id: PHOTO }, error: null });
      const found = rows.filter((r) => r.table === table && where.every(([k, v]) => r[k] === v));
      if (patch) found.forEach((r) => Object.assign(r, patch));
      return done({ data: found, error: null });
    } : (...args) => { if (key === 'insert') insert = args[0]; if (key === 'update') patch = args[0]; if (key === 'eq') where.push(args); return q; } });
    return q;
  };
  return { db: { from, storage: { from: () => store } }, files, removed, asked, rows };
}
const room = { table: 'poker_venues', id: 7, is_active: true };

test('a new photo waits, and only approved photos are shown', async () => {
  const w = world({ rows: [room, { table: 'pnm_venue_photos', id: PHOTO, venue_id: 7, status: 'pending', path: 'venue-photos/7/a.jpg' }] });
  assert.deepEqual(await addPhoto(w.db, { venueId: 7, userId: ACTOR, buffer: Buffer.from('x'), mime: 'image/jpeg', ext: 'jpg' }), { id: PHOTO });
  const saved = w.asked.find((a) => a.insert); assert.equal(saved.insert.status, undefined, 'the database starts every photo as pending'); assert.match(saved.insert.path, /^venue-photos\/7\/[0-9a-f-]{36}\.jpg$/);
  assert.deepEqual(await shownPhotos(w.db, 7), []);
  assert.deepEqual(await decidePhoto(w.db, { id: PHOTO, decision: 'approved' }, ACTOR), { id: PHOTO });
  const [shown] = await shownPhotos(w.db, 7); assert.equal(shown.id, PHOTO); assert.deepEqual(Object.keys(shown).sort(), ['id', 'takenAt', 'url'], 'nobody is told who took it');
});

test('a refused photo loses its file, a decision is made once, and an unsaved row leaves no file', async () => {
  const w = world({ rows: [{ table: 'pnm_venue_photos', id: PHOTO, venue_id: 7, status: 'pending', path: 'venue-photos/7/b.jpg' }] });
  await decidePhoto(w.db, { id: PHOTO, decision: 'rejected' }, ACTOR); assert.deepEqual(w.removed, ['venue-photos/7/b.jpg']);
  assert.equal((await decidePhoto(w.db, { id: PHOTO, decision: 'approved' }, ACTOR)).code, 409);
  assert.equal((await decidePhoto(w.db, { id: PHOTO, decision: 'approved' }, null)).code, 400);
  const broken = world({ rows: [room], insertFails: true });
  await assert.rejects(addPhoto(broken.db, { venueId: 7, userId: ACTOR, buffer: Buffer.from('x'), mime: 'image/png', ext: 'png' }));
  assert.deepEqual(broken.removed, broken.files);
  assert.equal((await addPhoto(world().db, { venueId: 9, userId: ACTOR, buffer: Buffer.from('x'), mime: 'image/png', ext: 'png' })).code, 404);
  for (const bad of ['0', '-1', '1;2', 'x', null, '9999999999']) assert.equal(venueNumber(bad), null);
});

test('the upload needs a sign-in, a real picture, a cleaned picture and a daily limit, in that order', () => {
  const route = read('pages/api/poker/venue-photos.js');
  const order = ['getServerUserWithFallback(req, db)', 'validateUploadBuffer(raw', 'stripImageExif(raw', '!clean.stripped', 'pnm-venue-photo:${user.id}', 'addPhoto(db'].map((part) => route.indexOf(part));
  assert.ok(order.every((at, i) => at > 0 && (i === 0 || at > order[i - 1])), String(order));
  assert.doesNotMatch(route, /fields\??\.user/);
  assert.match(read('pages/api/admin/venue-photos.js'), /export default withAdminSecondFactor\(handler\)/);
});

test('both screens are wired in and the owner is told', () => {
  assert.match(read('pages/hub/venues/[id].js'), /<VenuePhotos venueId=\{venue\.id\}/);
  assert.match(read('pages/admin/venue-reports.js'), /<VenuePhotoReview \/>/);
  const sql = read('supabase/migrations/20270101010500_players_show_what_a_room_looks_like.sql');
  assert.match(sql, /AFTER INSERT ON public\.pnm_venue_photos/); assert.match(sql, /\/admin\/venue-reports#photos/); assert.match(sql, /@probe\.smarter\.poker/);
});

test('closing an account removes the player\'s photos', async () => {
  const w = world({ rows: [{ table: 'pnm_venue_photos', id: PHOTO, user_id: ACTOR, status: 'approved', path: 'venue-photos/7/c.jpg' }] });
  assert.equal(await removePlayerPhotos(w.db, ACTOR), 1); assert.deepEqual(w.removed, ['venue-photos/7/c.jpg']);
  assert.match(read('src/lib/account/earnPrivacyRows.mjs'), /await removePlayerPhotos\(supabase, userId\)/);
});

// An answer with no photo list once took the whole room page down with it (2026-12-31).
test('an odd answer shows no photos, and never takes the page down', () => {
  assert.match(read('src/components/poker-near-me/VenuePhotos.jsx'), /Array\.isArray\(j\?\.photos\)\) setPhotos/);
  assert.match(read('src/components/admin/VenuePhotoReview.jsx'), /setPhotos\(Array\.isArray\(j\.photos\) \? j\.photos : \[\]\)/);
});

test('a poker night photo waits for the same yes, belongs to a player who said they went, and leaves with them', async () => {
  const GAME = '33333333-3333-4333-8333-333333333333';
  const visit = { table: 'pnm_game_visits', id: PHOTO, listing_id: GAME, user_id: ACTOR, photo_url: null, photo_status: 'none' };
  const photo = { listingId: GAME, userId: ACTOR, buffer: Buffer.from('x'), mime: 'image/jpeg', ext: 'jpg' };
  assert.equal((await addGamePhoto(world().db, photo)).code, 409, 'nobody adds a photo of a night they did not go to');
  const w = world({ rows: [visit] });
  await addGamePhoto(w.db, photo);
  assert.match(w.files[0], new RegExp('^game-photos/' + GAME + '/[0-9a-f-]{36}\\.jpg$'));
  assert.equal(visit.photo_status, 'review');
  assert.deepEqual(await shownGamePhotos(w.db, GAME), []);
  const [waiting] = await waitingPhotos(w.db);
  assert.deepEqual([waiting.id, waiting.listingId, 'user_id' in waiting], [PHOTO, GAME, false]);
  assert.equal((await decidePhoto(w.db, { id: PHOTO, decision: 'approved', url: 'https://x.example/other.jpg', game: true }, ACTOR)).code, 409, 'a yes is for the picture staff saw, not one sent since');
  await decidePhoto(w.db, { id: PHOTO, decision: 'approved', url: waiting.url, game: true }, ACTOR);
  assert.deepEqual(Object.keys((await shownGamePhotos(w.db, GAME))[0]).sort(), ['id', 'takenAt', 'url']);
  assert.equal((await decidePhoto(w.db, { id: PHOTO, decision: 'rejected', game: true }, ACTOR)).code, 409);
  await addGamePhoto(w.db, photo);
  assert.deepEqual(w.removed, [w.files[0]], 'the photo it replaces is removed');
  assert.equal(visit.photo_status, 'review', 'and the new one waits again');
  await removePlayerPhotos(w.db, ACTOR);
  assert.equal(w.removed.at(-1), w.files[1]);
});
