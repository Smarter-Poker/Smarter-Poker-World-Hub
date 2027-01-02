// A player's photo of a room: kept out of sight until the owner approves it.
import { randomUUID } from 'node:crypto';

export const PHOTO_BUCKET = 'social-media';
export const PHOTO_TYPES = Object.freeze(['image/jpeg', 'image/png', 'image/webp']);
export const PHOTO_MAX_BYTES = 4 * 1024 * 1024;
// Sized for one signed-in player showing the room he is in; the owner looks at each.
// The four-hourly live check adds one as a test player each time.
export const PHOTOS_A_DAY = 12;
export const PHOTOS_SHOWN = 12;
const isId = (value) => typeof value === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

export const venueNumber = (value) => (/^[1-9]\d{0,8}$/.test(String(value ?? '')) ? Number(value) : null);
const urlOf = (db, path) => db.storage.from(PHOTO_BUCKET).getPublicUrl(path).data.publicUrl;
const read = async (query) => { const { data, error } = await query; if (error) throw error; return data; };

/** Approved photos of one room. Who took them is not shown. */
export async function shownPhotos(db, venueId) {
  const rows = await read(db.from('pnm_venue_photos').select('id, path, created_at').eq('venue_id', venueId).eq('status', 'approved')
    .order('created_at', { ascending: false }).limit(PHOTOS_SHOWN));
  return rows.map((row) => ({ id: row.id, url: urlOf(db, row.path), takenAt: row.created_at }));
}

/** Saves a checked picture as waiting. The file goes if its row cannot be kept. */
export async function addPhoto(db, { venueId, userId, buffer, mime, ext }) {
  const [room] = await read(db.from('poker_venues').select('id').eq('id', venueId).eq('is_active', true).is('home_group_id', null).limit(1));
  if (!room) return { code: 404, error: 'This Room Is Not Listed' };
  const path = `venue-photos/${venueId}/${randomUUID()}.${ext}`;
  const store = db.storage.from(PHOTO_BUCKET);
  const { error } = await store.upload(path, buffer, { contentType: mime, cacheControl: '31536000', upsert: false });
  if (error) throw error;
  const { data, error: failure } = await db.from('pnm_venue_photos').insert({ venue_id: venueId, user_id: userId, path }).select('id').maybeSingle();
  if (failure || !data) { await store.remove([path]); throw failure || new Error('Photo Not Saved'); }
  return { id: data.id };
}

const GAME_PATH = /\/(game-photos\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(?:jpg|jpeg|png|webp))$/;
/** Approved photos of one public poker night, the newest first. */
export async function shownGamePhotos(db, listingId) {
  const rows = await read(db.from('pnm_game_visits').select('id, photo_url, went_on').eq('listing_id', listingId).eq('photo_status', 'shown').order('went_on', { ascending: false }).limit(PHOTOS_SHOWN));
  return rows.map((row) => ({ id: row.id, url: row.photo_url, takenAt: row.went_on }));
}
/** A photo of the night a player just said they went to. Each night holds one, and a new one replaces it. */
export async function addGamePhoto(db, { listingId, userId, buffer, mime, ext }) {
  const [visit] = await read(db.from('pnm_game_visits').select('id, photo_url').eq('listing_id', listingId).eq('user_id', userId).order('went_on', { ascending: false }).limit(1));
  if (!visit) return { code: 409, error: 'Tell Us You Went First, Then Add A Photo' };
  const old = GAME_PATH.exec(visit.photo_url || '')?.[1];
  const path = `game-photos/${listingId}/${randomUUID()}.${ext}`;
  const store = db.storage.from(PHOTO_BUCKET);
  const { error } = await store.upload(path, buffer, { contentType: mime, cacheControl: '31536000', upsert: false });
  if (error) throw error;
  const { data, error: failure } = await db.from('pnm_game_visits').update({ photo_url: urlOf(db, path), photo_status: 'review', photo_reviewed_by: null }).eq('id', visit.id).select('id').maybeSingle();
  if (failure || !data) { await store.remove([path]); throw failure || new Error('Photo Not Saved'); }
  if (old) await store.remove([old]);
  return { id: data.id };
}
async function waitingGamePhotos(db) {
  const rows = await read(db.from('pnm_game_visits').select('id, photo_url, created_at, listing_id, user_id, pnm_game_imports(name, city, state)').eq('photo_status', 'review').order('created_at').limit(50));
  return rows.map((row) => ({ id: row.id, url: row.photo_url, at: row.created_at, listingId: row.listing_id, user_id: row.user_id,
    room: [row.pnm_game_imports?.name, row.pnm_game_imports?.city, row.pnm_game_imports?.state].filter(Boolean).join(', ') }));
}

export async function waitingPhotos(db) {
  const rows = await read(db.from('pnm_venue_photos').select('id, path, created_at, venue_id, user_id, poker_venues(name, city, state)').eq('status', 'pending')
    .order('created_at').limit(50));
  const games = await waitingGamePhotos(db);
  const people = rows.length || games.length
    // in-list: bounded by the 100 photos above
    ? await read(db.from('profiles').select('id, username').in('id', [...new Set([...rows, ...games].map((row) => row.user_id))])) : [];
  const names = new Map(people.map((row) => [row.id, row.username]));
  return [...games.map(({ user_id, ...row }) => ({ ...row, by: names.get(user_id) || null })), ...rows.map((row) => ({ id: row.id, url: urlOf(db, row.path), at: row.created_at, venueId: row.venue_id,
    room: [row.poker_venues?.name, row.poker_venues?.city, row.poker_venues?.state].filter(Boolean).join(', '), by: names.get(row.user_id) || null }))];
}

/** Approve shows it. Refuse, or take down later, removes the file as well. */
export async function decidePhoto(db, { id, decision, url, game = false }, actor) {
  if (!isId(id) || !['approved', 'rejected'].includes(decision) || !isId(actor)) return { code: 400, error: 'Choose A Photo And A Decision' };
  if (game) {
    const [shown] = await read(db.from('pnm_game_visits').update({ photo_status: decision === 'approved' ? 'shown' : 'hidden', photo_reviewed_by: actor })
      // A player may have sent another picture since staff opened this page. The yes is for the one they saw.
      .eq('id', id).eq('photo_status', 'review').eq('photo_url', String(url || '')).select('id, photo_url'));
    if (!shown) return { code: 409, error: 'This Photo Was Already Decided' };
    const path = GAME_PATH.exec(shown.photo_url || '')?.[1];
    if (decision === 'rejected' && path) { const { error } = await db.storage.from(PHOTO_BUCKET).remove([path]); if (error) throw error; }
    return { id: shown.id };
  }
  const [row] = await read(db.from('pnm_venue_photos').update({ status: decision, decided_at: new Date().toISOString(), decided_by: actor })
    .eq('id', id).eq('status', 'pending').select('id, path'));
  if (!row) return { code: 409, error: 'This Photo Was Already Decided' };
  if (decision === 'rejected') {
    const { error } = await db.storage.from(PHOTO_BUCKET).remove([row.path]);
    if (error) throw error;
  }
  return { id: row.id };
}

/** A closed account leaves no photo behind, shown or waiting. */
export async function removePlayerPhotos(db, userId) {
  const rows = await read(db.from('pnm_venue_photos').select('id, path').eq('user_id', userId).limit(1000));
  for (let i = 0; i < rows.length; i += 100) {
    const { error } = await db.storage.from(PHOTO_BUCKET).remove(rows.slice(i, i + 100).map((row) => row.path));
    if (error) throw error;
  }
  if (rows.length) await read(db.from('pnm_venue_photos').delete().eq('user_id', userId).select('id'));
  const visits = await read(db.from('pnm_game_visits').select('id, photo_url').eq('user_id', userId).limit(1000));
  const paths = visits.map((row) => GAME_PATH.exec(row.photo_url || '')?.[1]).filter(Boolean);
  for (let i = 0; i < paths.length; i += 100) {
    const { error } = await db.storage.from(PHOTO_BUCKET).remove(paths.slice(i, i + 100));
    if (error) throw error;
  }
  if (visits.length) await read(db.from('pnm_game_visits').delete().eq('user_id', userId).select('id'));
  return rows.length;
}
