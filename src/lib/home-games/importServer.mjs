import { idBatches } from '../inBatches.mjs';
import { stateCode } from './adFacts.mjs';
import { collectHomeGames } from './collector.mjs';
import { checkedSource, DISALLOWED } from './collectorSource.mjs';

export const isId = (value) =>
  typeof value === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
const clean = (value) => (typeof value === 'string' ? value.trim() : '');
const area = /^[\p{L}][\p{L} .’'-]{0,59}$/u;

export function sourceInput(input, actor) {
  const row = Object.fromEntries(
    ['city', 'state', 'country', 'timezone', 'format', 'url', 'permission'].map((k) => [
      k,
      clean(input[k]),
    ])
  );
  // The public directory filters US listings by two-letter state.
  if (row.country === 'US') row.state = stateCode(row.state) || '';
  if (
    ![row.city, row.state, row.country].every((x) => area.test(x)) ||
    !/^[A-Z]{2}$/.test(row.country) ||
    !row.timezone ||
    row.permission.length < 10 ||
    row.permission.length > 500 ||
    input.authorized !== true
  )
    return null;
  try {
    new Intl.DateTimeFormat('en', { timeZone: row.timezone });
    return checkedSource({ ...row, created_by: actor });
  } catch {
    return null;
  }
}

const LISTING_DAYS = 30;
const EMPTY_FEED = 'Feed Returned No Eligible Games. Current Listings Were Kept.';
// The collector's own fixed refusals, in words staff can act on. Any other
// failure stays private.
const reasons = {
  'Disabled': 'This Source Is Paused.',
  'Check Feed Format': 'More Than 200 Games Returned. Check The Feed Address And Format.',
  'Unreadable Event Feed': 'The Feed Is Not Readable JSON. Check The Format.',
  'Invalid Event Feed': 'The Feed Has No Event List. Check The Address And Format.',
  'Incomplete Source Markup': 'The Page Is Cut Off Or Broken. Check The Address.',
  'No Recognized Event Markup': 'The Page Has No Event Data Or Article Blocks. Use Another Page Or Format.',
  'Invalid Source Input': 'The Feed Was Empty Or Too Large.',
  'Too Many Source Records': 'The Feed Lists Over 500 Records. Use A Smaller Feed.',
  'Unreachable Public Source': 'The Website Address Could Not Be Reached.',
  'Source Request Failed': 'The Website Did Not Answer. Try Again Later.',
  'Unexpected Source Response': 'The Website Refused The Request, Redirected Or Sent Another Format.',
  [DISALLOWED]: 'The Website’s Crawl Rules Do Not Allow This Address. It Is Paused At Its Next Collection.',
  'Website Rules Unavailable': 'The Website’s Crawl Rules Could Not Be Read. This Run Was Skipped.',
  'Website Asks For Slower Visits': 'The Website Asks For Slower Visits. This Run Was Skipped.',
  'Source Too Large': 'The Feed Is Over 512 KB. Use A Smaller Feed.',
  'Incomplete Source': 'The Website Sent An Empty Or Partial Answer. Try Again Later.',
  [EMPTY_FEED]: EMPTY_FEED,
};
export const sourceFailure = (error) =>
  typeof error?.message === 'string' && Object.hasOwn(reasons, error.message) ? reasons[error.message] : null;

// The ingest function expires every listing a batch leaves out, and never
// brings an unchanged one back. An empty answer is far more often a broken
// page than every game ending at once, so it may not clear a live source.
// Real endings still leave the directory at their own expiry date.
async function refuseEmptyFeed(db, source) {
  const { data, error } = await db.from('pnm_game_imports').select('id').eq('source_id', source.id)
    .in('status', ['review', 'published']).gt('expires_at', new Date().toISOString()).limit(1);
  if (error) throw error;
  if (data.length) throw Error(EMPTY_FEED);
}

// The ingest function compares the game type and name but never updates them,
// so a listing the parser now reads better would stop being seen and expire.
// Correct those facts first, and return the listing to review.
async function correctFacts(db, source, games) {
  const wanted = new Map(games.map((game) => [game.fingerprint, game]));
  for (const batch of idBatches([...wanted.keys()], 50)) {
    const { data, error } = await db.from('pnm_game_imports').select('id,fingerprint,name,game_type')
      .eq('source_id', source.id).in('status', ['review', 'published']).in('fingerprint', batch);
    if (error) throw error;
    for (const row of data) {
      const { name, game_type } = wanted.get(row.fingerprint);
      if (row.name === name && row.game_type === game_type) continue;
      const { error: failure } = await db.from('pnm_game_imports')
        .update({ name, game_type, status: 'review', reviewed_by: null, reviewed_at: null })
        .eq('id', row.id).in('status', ['review', 'published']);
      if (failure) throw failure;
    }
  }
}

// An advertised recurrence is the durable fact. Its next date moves every
// week, and the ingest function treats a new date as a new game: it would
// expire the listing on game day and send it back to review each time.
const durable = (game) => (game.frequency ? { ...game, starts_at: null } : game);

// Expired listings staff may look at again. A dated game that has started is
// over, and suppressed or claimed listings are final.
export async function expiredListings(db, start, now = new Date()) {
  const { data, error } = await db.from('pnm_game_imports').select('*,pnm_game_sources(url,enabled)')
    .in('status', ['review', 'published']).lte('expires_at', now.toISOString())
    .or('frequency.not.is.null,starts_at.gt.' + now.toISOString())
    .order('expires_at', { ascending: false }).order('id').range(start, start + 29);
  if (error) throw error;
  return data;
}

export async function renewListing(db, id, now = new Date()) {
  const stamp = now.toISOString();
  const { data: row, error } = await db.from('pnm_game_imports').select('id,frequency,starts_at').eq('id', id)
    .in('status', ['review', 'published']).lte('expires_at', stamp).maybeSingle();
  if (error) throw error;
  const start = row && !row.frequency ? Date.parse(row.starts_at) : null;
  if (!row || (start != null && !(start > now.getTime()))) return false;
  const limit = now.getTime() + LISTING_DAYS * 86400000;
  const { data, error: failure } = await db.from('pnm_game_imports').update({
    status: 'review', reviewed_by: null, reviewed_at: null,
    expires_at: new Date(start == null ? limit : Math.min(start, limit)).toISOString(),
    ...(start == null && { starts_at: null }),
  }).eq('id', id).in('status', ['review', 'published']).lte('expires_at', stamp).select('id').maybeSingle();
  if (failure) throw failure;
  return data?.id === id;
}

export async function refreshSource(db, source, run) {
  if (!source?.enabled) throw Error('Disabled');
  const started = new Date().toISOString();
  let batch;
  try {
    batch = await collectHomeGames(source, run);
    if (batch.games.length > 200)
      throw Error('Check Feed Format');
    if (batch.games.length) await correctFacts(db, source, batch.games);
    else await refuseEmptyFeed(db, source);
  } catch (error) {
    const { error: failure } = await db
      .from('pnm_game_sources')
      // Paused and failed together mean one thing: the website's rules refuse
      // us. Staff pausing a source clears its failure (see game-discovery.js).
      .update({ failed: true, last_run: started, ...(error?.message === DISALLOWED && { enabled: false }) })
      .eq('id', source.id)
      .or('last_run.is.null,last_run.lt.' + started);
    if (failure) throw failure;
    throw error;
  }
  const { data, error } = await db.rpc('pnm_game_ingest', {
    p_source: source.id,
    p_games: batch.games.map(durable),
    p_rejected: batch.rejected,
    p_started: started,
  });
  if (error) throw error;
  return data;
}

export function publicFilters(input) {
  const { id, city, state, offset = '0', limit = '20' } = input;
  if (id !== undefined && !isId(id)) return null;
  if (
    ![city, state].every((v) => v === undefined || (typeof v === 'string' && (!v || area.test(v))))
  )
    return null;
  if (
    ![limit, offset].every((v) => typeof v === 'string' && /^\d{1,5}$/.test(v)) ||
    +limit < 1 ||
    +limit > 50 ||
    +offset > 5000
  )
    return null;
  return { id, city, state, offset: +offset, limit: +limit };
}

export async function publicImports(db, filters, now = new Date()) {
  const { id, city, state, offset, limit } = filters;
  const fields = 'id,name,city,state,country,game_type,stakes,frequency,starts_at,last_seen_at';
  let q = db
    .from('pnm_game_imports')
    .select(fields + ',pnm_game_sources!inner(enabled)')
    .eq('status', 'published')
    .eq('pnm_game_sources.enabled', true)
    .gt('expires_at', now.toISOString());
  if (id) q = q.eq('id', id);
  if (city) q = q.ilike('city', city);
  if (state) q = q.ilike('state', state);
  const { data, error } = await q
    .order('last_seen_at', { ascending: false })
    .order('id')
    .range(offset, offset + limit);
  if (error) throw error;
  return {
    listings: data
      .slice(0, limit)
      .map((row) => Object.fromEntries(fields.split(',').map((k) => [k, row[k]]))),
    hasMore: data.length > limit,
  };
}

export function requestInput(body, actor) {
  const reason = clean(body?.reason);
  if (
    !isId(body?.id) ||
    !['claim', 'report'].includes(body.action) ||
    reason.length < 10 ||
    reason.length > 500
  )
    return null;
  if (body.group_id !== undefined && (body.action !== 'claim' || !isId(body.group_id))) return null;
  return {
    group_id: body.group_id || null,
    listing_id: body.id,
    reporter_id: actor,
    action: body.action,
    reason,
  };
}
