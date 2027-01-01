import { idBatches } from '../inBatches.mjs';
import { createHash, randomUUID } from 'node:crypto';
import { stateCode } from './adFacts.mjs';
import { collectHomeGames } from './collector.mjs';
import { checkedSource, DISALLOWED } from './collectorSource.mjs';
import { listingTextProblem } from './listingText.mjs';
import { organizerLogo } from './foundGames.mjs';
import { cityTitleToSlug } from './locationUtils.js';
import { milesToTown, statesWithin } from './geoDirectoryServer.mjs';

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

// A game its host sent us in a reply has no page to collect. This address marks
// it, so the collector never visits it and never expires it as missing.
export const HOST_SENT = 'https://smarter.poker/host-sent/';
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const RATES = ['weekly', 'biweekly', 'monthly'];
const CONTACT = /@|https?:|www\.|(?:\d[\s().-]*){7,}/i;
const STREET = /\b\d{1,6}\s+(?:[\w.'-]+\s+){0,4}(?:st|street|ave|avenue|rd|road|dr|drive|ln|lane|blvd|boulevard|ct|court|way|pl|place|cir|circle|pkwy|parkway|hwy|highway|ter|terrace)\b/i;

/** What a host told us, as one source and one listing waiting for review, or a reason in plain words. */
export function hostSentInput(input, actor, { id = randomUUID(), now = new Date() } = {}) {
  const [name, game, stakes, day, time, rate, heard] = ['name', 'game', 'stakes', 'day', 'time', 'rate', 'heard'].map((k) => clean(input?.[k]));
  const source = sourceInput({ ...input, url: HOST_SENT + id, format: 'text', authorized: input?.authorized === true,
    permission: `The Host Asked Us To List This Game: ${heard}` }, actor);
  if (!source) return { error: 'Check The City, State, Time Zone And How The Host Told Us' };
  if (name.length < 3 || name.length > 80 || !game || game.length > 40 || stakes.length > 40) return { error: 'Check The Name, Game And Buy-In' };
  if (!DAYS.includes(day) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) || !RATES.includes(rate)) return { error: 'Choose The Day, Time And How Often' };
  if (heard.length < 10 || heard.length > 300) return { error: 'Say Who Told Us And When' };
  const written = [name, game, stakes].join(' ');
  if (CONTACT.test(written) || STREET.test(written)) return { error: 'Leave Out Street Addresses, Phone Numbers, Emails And Links' };
  const fee = listingTextProblem(written);
  if (fee) return { error: fee };
  const clock = `${Number(time.slice(0, 2)) % 12 || 12}${time.slice(2)} ${time < '12' ? 'AM' : 'PM'}`;
  return { source: { ...source, accepted: 1, rejected: 0 }, listing: {
    name: `${name}, ${day} ${clock}`, city: source.city, state: source.state, country: source.country, game_type: game, stakes: stakes || null, frequency: rate,
    starts_at: null, expires_at: new Date(now.getTime() + LISTING_DAYS * 86400000).toISOString(),
    fingerprint: createHash('sha256').update(JSON.stringify(['host-sent', source.country, source.state, source.city, name, day, time].map((v) => v.toLowerCase()))).digest('hex'),
  } };
}

export async function addHostSent(db, input, actor) {
  const made = hostSentInput(input, actor);
  if (made.error) return made;
  const { data: twin, error: lookup } = await db.from('pnm_game_imports').select('id').eq('fingerprint', made.listing.fingerprint).maybeSingle();
  if (lookup) throw lookup;
  if (twin) return { error: 'This Game Is Already Listed Or Was Taken Down' };
  const { data: source, error } = await db.from('pnm_game_sources').insert(made.source).select('id').maybeSingle();
  if (error || !source) throw error || Error('Source Not Saved');
  const { data: listing, error: failure } = await db.from('pnm_game_imports').insert({ ...made.listing, source_id: source.id }).select('id').maybeSingle();
  if (failure || !listing) {
    await db.from('pnm_game_sources').delete().eq('id', source.id);
    throw failure || Error('Listing Not Saved');
  }
  return { id: listing.id };
}

const LISTING_DAYS = 30;
const EMPTY_FEED = 'Feed Returned No Eligible Games. Current Listings Were Kept.';
// The collector's own fixed refusals, in words staff can act on. Any other
// failure stays private.
const reasons = {
  'Disabled': 'This Source Is Paused.',
  'Host Sent': 'The Host Sent Us This Game. There Is No Page To Collect.',
  'Read By A Person': 'A Person Read This Page. It Is Checked Again By Itself Every Two Weeks.',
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
  if (source.url?.startsWith(HOST_SENT)) throw Error('Host Sent');
  // Collecting it would expire every game the person read from it.
  if (source.read_by === 'person') throw Error('Read By A Person');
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
  const { id, city, state, day, all, lat, lng, radius, offset = '0', limit = '20' } = input;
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
  if (day !== undefined && !/^(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day$/.test(day)) return null;
  if (all !== undefined && all !== '1') return null;
  const point = [lat, lng, radius].map((v) => (v === undefined ? null : typeof v === 'string' && /^-?\d{1,3}(?:\.\d{1,6})?$/.test(v) ? +v : NaN));
  if (point.some(Number.isNaN) || (point[0] === null) !== (point[1] === null) || Math.abs(point[0]) > 90 || Math.abs(point[1]) > 180
    || (point[2] !== null && (point[0] === null || point[2] < 1 || point[2] > 500))) return null;
  return { id, city, state, day, all: all === '1', offset: +offset, limit: +limit,
    ...(point[0] !== null && { from: { lat: point[0], lng: point[1] }, radius: point[2] }) };
}

const PAGE = 1000;
/**
 * Published games, the ones a player can reach by phone or email unless `all` is asked for.
 * With a place to measure from, the nearest town comes first.
 */
export async function publicImports(db, filters, now = new Date()) {
  const { id, city, state, day, all, from, radius, offset, limit } = filters;
  const fields = 'id,name,city,state,country,game_type,stakes,frequency,starts_at,last_seen_at';
  const reachable = !all && !id;
  const read = (first, last) => {
    let q = db
      .from('pnm_game_imports')
      .select(`${fields},pnm_game_sources!inner(enabled),pnm_game_contacts${reachable ? '!inner' : ''}(organizer,kind,phone,email,contact_url)`, { count: 'exact' })
      .eq('status', 'published')
      .eq('pnm_game_sources.enabled', true)
      .gt('expires_at', now.toISOString());
    if (reachable) q = q.or('phone.not.is.null,email.not.is.null', { referencedTable: 'pnm_game_contacts' });
    if (id) q = q.eq('id', id);
    if (city) q = q.ilike('city', city);
    if (state) q = q.ilike('state', state);
    // in-list: bounded by the fifty states
    else if (from && radius) q = q.in('state', statesWithin(from, radius));
    // A found game's night is the last part of its name: "..., 2nd Friday 7:00 PM".
    if (day) q = q.ilike('name', `%, %${day}%`);
    return q.order('state').order('city').order('name').order('id').range(first, last);
  };
  let rows = [];
  let total = null;
  let page;
  if (from) {
    for (let start = 0; !page || page.length === PAGE; start += PAGE) {
      const { data, error } = await read(start, start + PAGE - 1);
      if (error) throw error;
      page = data;
      rows.push(...page.map((row) => ({ ...row, miles: milesToTown(from, row.city, row.state) })));
    }
    if (radius) rows = rows.filter((row) => row.miles !== null && row.miles <= radius);
    // The database's own order settles two games in one town.
    rows.sort((a, b) => (a.miles ?? Infinity) - (b.miles ?? Infinity) || 0);
    total = rows.length;
    rows = rows.slice(offset, offset + limit + 1);
  } else {
    const { data, error, count } = await read(offset, offset + limit);
    if (error) throw error;
    rows = data;
    if (Number.isInteger(count)) total = count;
  }
  return {
    listings: rows
      .slice(0, limit)
      .map((row) => {
        const contact = [row.pnm_game_contacts].flat()[0];
        const logo = contact ? organizerLogo(contact.organizer) : null;
        // Players get the published phone. An organization with no phone is reached at the
        // address it publishes. A private host's page is all anybody is given.
        const email = contact && !contact.phone && contact.kind !== 'home_group' ? contact.email : null;
        return { ...Object.fromEntries(fields.split(',').map((k) => [k, row[k]])),
          ...(from && { miles: row.miles }),
          ...(contact && { contact: { organizer: contact.organizer, kind: contact.kind, phone: contact.phone, url: contact.contact_url, ...(email && { email }), ...(logo !== null && { logo }) } }) };
      }),
    hasMore: rows.length > limit,
    ...(total !== null && { total }),
  };
}

/** Every town with a game a player can reach, and how many it has: [{ state, city, count }]. */
export async function publicGameTowns(db, states = null, now = new Date()) {
  const towns = new Map();
  for (let start = 0, page; !page || page.length === PAGE; start += PAGE) {
    let q = db.from('pnm_game_imports').select('id,state,city,pnm_game_sources!inner(enabled),pnm_game_contacts!inner(phone,email)')
      .eq('status', 'published').eq('pnm_game_sources.enabled', true).gt('expires_at', now.toISOString())
      .or('phone.not.is.null,email.not.is.null', { referencedTable: 'pnm_game_contacts' });
    // in-list: bounded by the fifty states
    if (states) q = q.in('state', states);
    const { data, error } = await q.order('id').range(start, start + PAGE - 1);
    if (error || !Array.isArray(data)) throw error || Error('Public Games Unavailable');
    page = data;
    for (const { state, city } of page) {
      const key = state + '|' + city;
      towns.set(key, { state, city, count: (towns.get(key)?.count || 0) + 1 });
    }
  }
  return [...towns.values()];
}

/** One town's public games, by the town's address on the site ("st-louis"), and the town's written name. */
export async function publicGamesInTown(db, state, slug) {
  const { listings } = await publicImports(db, { state, offset: 0, limit: PAGE });
  const games = listings.filter((row) => cityTitleToSlug(row.city) === slug);
  return { city: games[0]?.city || null, games };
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
