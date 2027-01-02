import { idBatches } from '../inBatches.mjs';
import { createHash, randomUUID } from 'node:crypto';
import { stateCode } from './adFacts.mjs';
import { collectHomeGames } from './collector.mjs';
import { checkedSource, DISALLOWED } from './collectorSource.mjs';
import { listingTextProblem } from './listingText.mjs';
import { cleanIcsText } from '../poker-near-me/calendarExport.mjs';
import { nextNight, lastNight, offLabel, closedDates, nightLabel, organizerLogo, whosePhone, zoneOf } from './foundGames.mjs';
import { cityTitleToSlug } from './locationUtils.js';
import { knownTowns, leagueSlug, milesToPoint, milesToTown, statesWithin } from './geoDirectoryServer.mjs';
import { coarsePoint } from './savedSearchMatch.mjs';
import { tournamentStartDate } from '../poker-near-me/eventSchema.mjs';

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
  'Read By A Person': 'A Person Read This Page. It Is Checked Again By Itself About Once A Week.',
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

export const PRIZES = Object.freeze(['points', 'gift', 'food', 'seat', 'cash', 'none']);
// Minutes after midnight on the bar's own clock.
const STARTS = Object.freeze({ day: [0, 1019], evening: [1020, 1139], late: [1140, 1439] });
export function publicFilters(input) {
  const { id, city, state, day, all, bars, lat, lng, radius, start, prize, offset = '0', limit = '20' } = input;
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
  if ((start !== undefined && !Object.hasOwn(STARTS, String(start))) || (prize !== undefined && !PRIZES.includes(prize))) return null;
  if ([all, bars].some((v) => v !== undefined && v !== '1')) return null;
  const point = [lat, lng, radius].map((v) => (v === undefined ? null : typeof v === 'string' && /^-?\d{1,3}(?:\.\d{1,6})?$/.test(v) ? +v : NaN));
  if (point.some(Number.isNaN) || (point[0] === null) !== (point[1] === null) || Math.abs(point[0]) > 90 || Math.abs(point[1]) > 180
    || (point[2] !== null && (point[0] === null || point[2] < 1 || point[2] > 500))) return null;
  return { id, city, state, day, all: all === '1', ...(bars && { bars: true }), ...(start && { start }), ...(prize && { prize }), offset: +offset, limit: +limit,
    ...(point[0] !== null && { from: { lat: point[0], lng: point[1] }, radius: point[2] }) };
}

const PAGE = 1000;
// Tonight comes before a closer game next week, but only where a player would drive tonight.
const DRIVE = 60;
const VOTE_LIFE = 30 * 86400000;
const nightOrder = (row) => (row.night?.sure ? row.night.days : 90);
const titleOf = (name) => (name.includes(', ') ? name.slice(0, name.lastIndexOf(', ')) : name);

/** One row for a bar with all its nights, the next one first. */
function byBar(rows) {
  const bars = new Map();
  for (const row of rows) {
    const contact = [row.pnm_game_contacts].flat()[0];
    const key = [row.state, row.city, titleOf(row.name), contact?.phone].join('|').toLowerCase();
    bars.set(key, [...(bars.get(key) || []), row]);
  }
  return [...bars.values()].map((nights) => {
    nights.sort((a, b) => nightOrder(a) - nightOrder(b) || (a.night?.starts ?? 0) - (b.night?.starts ?? 0));
    return { ...nights[0], title: titleOf(nights[0].name), nights };
  });
}

/**
 * Published games, the ones a player can contact unless `all` is asked for. With a place to
 * measure from, the nearest town comes first. With `bars`, each bar is one row with all its
 * nights, and tonight's games come first.
 */
export async function publicImports(db, filters, now = new Date()) {
  const { id, ids, city, state, day, all, bars, league, from, radius, start, prize, offset, limit } = filters;
  const fields = 'id,name,city,state,country,game_type,stakes,frequency,starts_at,last_seen_at';
  const reachable = !all && !id && !ids;
  const towns = from ? await knownTowns(db) : null;
  const read = (first, last, place = { city, state }) => {
    let q = db
      .from('pnm_game_imports')
      .select(`${fields},pnm_game_sources!inner(enabled,state,timezone),pnm_game_votes(vote,voted_at),pnm_game_closures(off_on),pnm_game_visits(user_id,went_on,table_count,prize,again),pnm_game_going(on_date),pnm_game_contacts${reachable ? '!inner' : ''}(organizer,kind,phone,email,contact_url,address,lat,lng,logo_hidden,other_phone)`, { count: 'exact' })
      .eq('status', 'published')
      .eq('pnm_game_sources.enabled', true)
      .gt('expires_at', now.toISOString());
    // A private host's only contact is the public page they chose, which is always kept.
    if (reachable) q = q.or('phone.not.is.null,email.not.is.null,kind.eq.home_group', { referencedTable: 'pnm_game_contacts' });
    if (id && !place.whole) q = q.eq('id', id);
    // in-list: bounded to 100 saved games by savedGames
    if (ids) q = q.in('id', ids);
    if (place.city) q = q.ilike('city', place.city);
    if (place.state) q = q.ilike('state', place.state);
    // in-list: bounded by the fifty states
    else if (from && radius) q = q.in('state', statesWithin(from, radius, towns));
    // A found game's night is the last part of its name: "..., 2nd Friday 7:00 PM".
    if (day) q = q.ilike('name', `%, %${day}%`);
    return q.order('state').order('city').order('name').order('id').range(first, last);
  };
  const everything = async (place) => {
    const rows = [];
    for (let start = 0, page; !page || page.length === PAGE; start += PAGE) {
      const { data, error } = await read(start, start + PAGE - 1, place);
      if (error) throw error;
      page = data;
      rows.push(...page);
    }
    return rows;
  };
  const dated = (row) => ({ ...row, night: nextNight({ ...row, timezone: zoneOf(row), closed: closedDates(row) }, now) });
  let rows = [];
  let total = null;
  if (from || bars || league || start || prize) {
    rows = await everything(undefined);
    // One bar's page shows its other nights too.
    if (id && bars && rows.length) {
      const found = rows[0];
      rows = byBar((await everything({ city: found.city, state: found.state, whole: true })).map(dated))
        .filter((bar) => bar.nights.some((night) => night.id === id))
        .map((bar) => ({ ...bar, ...dated(found), title: bar.title, nights: bar.nights }));
    } else {
      if (league) rows = rows.filter((row) => { const contact = [row.pnm_game_contacts].flat()[0]; return contact?.kind === 'bar_league' && leagueSlug(contact.organizer) === league; });
      if (from) {
        rows = rows.map((row) => {
          const { lat, lng } = [row.pnm_game_contacts].flat()[0] || {};
          return { ...row, miles: Number.isFinite(lat) && Number.isFinite(lng) ? milesToPoint(from, [lat, lng]) : milesToTown(from, row.city, row.state, towns) };
        });
        if (radius) rows = rows.filter((row) => row.miles !== null && row.miles <= radius);
      }
      if (start) rows = rows.filter((row) => { const starts = dated(row).night?.starts; return Number.isInteger(starts) && starts >= STARTS[start][0] && starts <= STARTS[start][1]; });
      if (bars) rows = byBar(rows.map(dated));
      if (prize) rows = rows.filter((row) => went(row, now)?.prize === prize);
      // The database's own order settles two games in one town.
      const soon = (row) => (bars && (!from || (row.miles !== null && row.miles <= DRIVE)) ? nightOrder(row) : 99);
      rows.sort((a, b) => soon(a) - soon(b) || (from ? (a.miles ?? Infinity) - (b.miles ?? Infinity) || 0 : 0));
    }
    total = rows.length;
    rows = rows.slice(offset, offset + limit + 1);
  } else {
    const { data, error, count } = await read(offset, offset + limit);
    if (error) throw error;
    rows = data;
    if (Number.isInteger(count)) total = count;
  }
  const said = (row, vote) => [...new Set([row, ...(row.nights || [])])].reduce((most, { pnm_game_votes: votes }) =>
    Math.max(most, (votes || []).filter((one) => one.vote === vote && Date.parse(one.voted_at) > now.getTime() - VOTE_LIFE).length), 0);
  return {
    listings: rows
      .slice(0, limit)
      .map((row) => {
        const contact = [row.pnm_game_contacts].flat()[0];
        const home = contact?.kind === 'home_group';
        const logo = contact && !contact.logo_hidden ? organizerLogo(contact.organizer) : null;
        // Players get the published phone. An organization with no phone is reached at the
        // address it publishes. A private host's page is all anybody is given.
        const email = contact && !contact.phone && !home ? contact.email : null;
        const votes = { running: said(row, 'running'), closed: said(row, 'closed') };
        return { ...Object.fromEntries(fields.split(',').map((k) => [k, row[k]])),
          ...(from && { miles: row.miles }),
          ...(row.night?.off && { off: offLabel(row.night) }),
          ...(row.night?.sure && goingTo(row) && { going: goingTo(row) }),
          ...(row.nights && { title: row.title, when: nightLabel(row.night, row.name, row.frequency),
            nights: row.nights.map((night) => ({ id: night.id, when: nightLabel(night.night, night.name, night.frequency), name: night.name.slice(night.name.lastIndexOf(', ') + 2) })),
            ...(row.night?.sure && row.night.starts !== null && { starts: tournamentStartDate({ date: row.night.date,
              time: [Math.floor(row.night.starts / 60), row.night.starts % 60].map((part) => String(part).padStart(2, '0')).join(':'), timeZone: zoneOf(row) }) }) }),
          ...((votes.running || votes.closed) && { votes }),
          ...(went(row, now) && { went: went(row, now) }),
          ...(contact && { contact: { organizer: contact.organizer, kind: contact.kind, phone: contact.phone, url: contact.contact_url, ...(email && { email }), ...(logo !== null && { logo }),
            ...(contact.phone && { whose: whosePhone(contact, row.name) }), ...(contact.phone && contact.other_phone && { unsure: true }),
            // A bar is a public place. A private host's street is never stored, and never sent if it were.
            ...(!home && contact.address && { address: contact.address }),
            ...(!home && Number.isFinite(contact.lat) && { lat: contact.lat, lng: contact.lng }) } }) };
      }),
    hasMore: rows.length > limit,
    ...(total !== null && { total }),
  };
}

const NEAR = 25;
const AHEAD = 6 * 3600000;
const KEPT = 500;
const asked = new Map();

/** "27.91,-82.79" as the Hub sends it. Anything finer than about a mile, or not a place, is refused. */
export function areaPoint(text) {
  const [, lat, lng] = /^(-?\d{1,2}(?:\.\d{1,2})?),(-?\d{1,3}(?:\.\d{1,2})?)$/.exec(typeof text === 'string' ? text : '') || [];
  return +lat || +lng ? coarsePoint({ lat, lng }) : null;
}

/** Where a town is, by its name in any case, or null when we do not know it. */
async function townPoint(db, city, state) {
  if (!city || !/^[A-Z]{2}$/.test(state || '')) return null;
  const at = Object.entries((await knownTowns(db))[state] || {}).find(([name]) => name.toLowerCase() === city.toLowerCase())?.[1];
  return at ? { lat: at[0], lng: at[1] } : null;
}

/** The public nights within 25 miles of a town, tonight's first. A town we cannot place answers for itself. */
export async function nightsNearTown(db, { city, state, limit }, now = new Date()) {
  const from = await townPoint(db, city, state);
  return (await publicImports(db, { ...(from ? { from, radius: NEAR } : { city, state }), bars: true, offset: 0, limit }, now)).listings;
}

/**
 * The nearest public game that starts in the next six hours within 25 miles of a town or a
 * shared area ({ lat, lng } from areaPoint), or null. The World Hub asks each minute for every
 * player, so an answer is kept ten minutes. An area is kept under its own rounded point: two
 * players share an answer only when they stand in the same place, so its miles are right for both.
 */
export async function pokerTonight(db, { city, state, lat, lng }, now = new Date()) {
  const point = coarsePoint({ lat, lng });
  if (!point && (!city || !/^[A-Z]{2}$/.test(state || ''))) return null;
  const key = point ? point.lat + ',' + point.lng : state + '|' + city.toLowerCase();
  const kept = asked.get(key);
  let bars = kept && now.getTime() - kept.at < 600000 && now.getTime() >= kept.at ? kept.bars : null;
  if (!bars) {
    const from = point || await townPoint(db, city, state);
    bars = from ? (await publicImports(db, { from, radius: NEAR, bars: true, offset: 0, limit: 20 }, now)).listings : [];
    // The oldest answer goes, never all of them: areas are many more than towns.
    asked.delete(key);
    if (asked.size >= KEPT) asked.delete(asked.keys().next().value);
    asked.set(key, { at: now.getTime(), bars });
  }
  const bar = bars.find((row) => { const ahead = Date.parse(row.starts) - now.getTime(); return ahead > 0 && ahead < AHEAD && row.contact?.kind !== 'home_group'; });
  return bar ? { id: bar.id, name: bar.title, clock: bar.when.replace(/^\D+/, ''), miles: bar.miles } : null;
}

/** One town's public bars, by the town's address on the site ("st-louis"), its written name, and how many nights they hold. */
export async function publicGamesInTown(db, state, slug, now = new Date()) {
  const { listings } = await publicImports(db, { state, bars: true, offset: 0, limit: PAGE }, now);
  const games = listings.filter((row) => cityTitleToSlug(row.city) === slug && row.contact?.kind !== 'home_group');
  return { city: games[0]?.city || null, games, nights: games.reduce((sum, row) => sum + row.nights.length, 0) };
}

/** Every bar of one league, by state and town. */
export async function publicLeague(db, slug, now = new Date()) {
  const { listings } = await publicImports(db, { league: slug, bars: true, offset: 0, limit: PAGE }, now);
  const games = listings.filter((row) => row.contact.phone || row.contact.email)
    .sort((a, b) => a.state.localeCompare(b.state) || a.city.localeCompare(b.city) || a.title.localeCompare(b.title));
  return { games, nights: games.reduce((sum, row) => sum + row.nights.length, 0) };
}

/** Search engines' own words for a public night with a street address and a known next date. */
export function pokerNightEvents(bars, page) {
  return bars.flatMap((bar) => {
    const [, street, town, region, zip] = /^(.+), ([^,]+), ([A-Z]{2}) (\d{5})$/.exec(bar.contact?.address || '') || [];
    if (!street || !bar.starts || bar.contact.kind === 'home_group') return [];
    const place = / At (.+)$/.exec(bar.title)?.[1] || bar.contact.organizer;
    const night = bar.nights[0];
    return [{
      '@type': 'Event', name: bar.title, startDate: bar.starts, url: page,
      description: `${bar.title} In ${bar.city}, ${bar.state}. ${night.name}. Call Before You Go.`,
      image: 'https://smarter.poker/api/og/tool-card?tool=pnm&title=' + encodeURIComponent(bar.title),
      eventStatus: 'https://schema.org/EventScheduled', eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
      ...(bar.frequency === 'weekly' && { eventSchedule: { '@type': 'Schedule', repeatFrequency: 'P1W', byDay: 'https://schema.org/' + DAYS.find((day) => night.name.includes(day)) } }),
      ...(/^free$/i.test(bar.stakes || '') && { isAccessibleForFree: true }),
      organizer: { '@type': 'Organization', name: bar.contact.organizer, url: bar.contact.url },
      location: { '@type': 'Place', name: place, address: { '@type': 'PostalAddress', streetAddress: street, addressLocality: town, addressRegion: region, postalCode: zip, addressCountry: 'US' },
        ...(Number.isFinite(bar.contact.lat) && { geo: { '@type': 'GeoCoordinates', latitude: bar.contact.lat, longitude: bar.contact.lng } }) },
    }];
  });
}

const SITE = 'https://smarter.poker';
/**
 * The next nights of one listing as a calendar file, twelve at most: a league may stop, and a
 * calendar nobody updates should not say otherwise for years. Null when the next date is not known.
 */
export async function nightCalendar(db, id, now = new Date()) {
  const { data: row, error } = await db.from('pnm_game_imports').select('id,name,state,frequency,pnm_game_sources!inner(enabled,state,timezone),pnm_game_closures(off_on),pnm_game_contacts(kind,phone,address)')
    .eq('id', id).eq('status', 'published').eq('pnm_game_sources.enabled', true).gt('expires_at', now.toISOString()).maybeSingle();
  if (error) throw error;
  const zone = row && zoneOf(row);
  const closed = row ? closedDates(row) : [];
  const night = row && nextNight({ ...row, timezone: zone, closed }, now);
  if (!night?.sure || night.starts === null) return null;
  const contact = [row.pnm_game_contacts].flat()[0];
  const at = (date, minutes) => new Date(Date.parse(date + 'T00:00:00Z') + minutes * 60000).toISOString().slice(0, 16).replace(/[-:]/g, '') + '00';
  const weeks = /, ((?:\d(?:st|nd|rd|th)|Last)(?: And (?:\d(?:st|nd|rd|th)|Last))*) \w+day\b/.exec(row.name);
  const code = new Date(night.date + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }).slice(0, 2).toUpperCase();
  const rule = weeks ? 'FREQ=MONTHLY;BYDAY=' + weeks[1].split(' And ').map((week) => (week === 'Last' ? '-1' : week[0]) + code).join(',') : row.frequency === 'weekly' ? 'FREQ=WEEKLY' : '';
  // A line over 75 bytes is folded, which is what the calendar standard asks.
  const fold = (line) => line.match(/[\s\S]{1,60}/gu).join('\r\n ');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Smarter.Poker//Poker Near Me//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT', `UID:public-game-${row.id}@smarter.poker`,
    'DTSTAMP:' + now.toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z', `DTSTART;TZID=${zone}:${at(night.date, night.starts)}`, `DTEND;TZID=${zone}:${at(night.date, night.starts + 180)}`,
    ...(rule ? [`RRULE:${rule};COUNT=12`, ...closed.filter((date) => date > night.date).map((date) => `EXDATE;TZID=${zone}:${at(date, night.starts)}`)] : []),
    'SUMMARY:' + cleanIcsText(titleOf(row.name)), ...(contact?.address && contact.kind !== 'home_group' ? ['LOCATION:' + cleanIcsText(contact.address)] : []),
    'DESCRIPTION:' + cleanIcsText(`Call Before You Go${contact?.phone && contact.kind !== 'home_group' ? ': ' + contact.phone : '.'}\n${SITE}/hub/home-games/imported/${row.id}`),
    `URL:${SITE}/hub/home-games/imported/${row.id}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Poker Tonight', 'TRIGGER:-PT3H', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'];
  return lines.map(fold).join('\r\n') + '\r\n';
}

/** Counts a town somebody searched that had no game at all, so we know where to look next. Who asked is not written. */
/** Search engines, link previews and our own checks look for games too. Only a player's empty search is a gap. */
export const isPersonsBrowser = (agent) => /^Mozilla\/5\.0 \(/.test(agent || '') && !/bot|crawl|spider|slurp|preview|headless|facebookexternalhit|https?:/i.test(agent);
export async function countGap(db, { city, state, day, start, prize, offset }, total) {
  if (total !== 0 || offset || day || start || prize || !city || !state) return;
  await db.rpc('pnm_game_gap', { p_state: state.toUpperCase(), p_city: city.toLowerCase() });
}

export const TAPS = Object.freeze(['call', 'email', 'page', 'directions', 'view', 'share', 'calendar', 'arena']);
/** Counts one tap on a listing. Nothing about who tapped is written. */
export async function countTap(db, { id, kind }) {
  if (!isId(id) || !TAPS.includes(kind)) return false;
  const { error } = await db.rpc('pnm_game_tap', { p_listing: id, p_kind: kind });
  if (error) throw error;
  return true;
}

const LISTED = 30 * 86400000;
/**
 * One player's word on whether a game still runs, which they may change. A game nobody calls
 * closed is kept another 30 days. Two players who call it closed take it out of sight until
 * staff look; one alone only puts a warning on it. "none" takes the player's word back.
 */
export async function voteOnGame(db, { id, vote, user }, now = new Date()) {
  if (!isId(id) || !['running', 'closed', 'none'].includes(vote)) return { error: 'Check Your Answer' };
  const stamp = now.toISOString();
  const { data: game, error: unread } = await db.from('pnm_game_imports').select('id,expires_at').eq('id', id).eq('status', 'published').gt('expires_at', stamp).maybeSingle();
  if (unread) throw unread;
  if (!game) return { missing: true };
  const wait = vote === 'none' ? null : await notYet(db, user, vote === 'closed', now);
  if (wait) return { error: wait };
  const { error } = await (vote === 'none' ? db.from('pnm_game_votes').delete().eq('listing_id', id).eq('user_id', user)
    : db.from('pnm_game_votes').upsert({ listing_id: id, user_id: user, vote, voted_at: stamp }, { onConflict: 'listing_id,user_id' }));
  if (error) throw error;
  const { data: votes, error: uncounted } = await db.from('pnm_game_votes').select('vote').eq('listing_id', id).gt('voted_at', new Date(now.getTime() - VOTE_LIFE).toISOString()).limit(1000);
  if (uncounted) throw uncounted;
  const closed = votes.filter((row) => row.vote === 'closed').length;
  const running = votes.length - closed;
  const until = new Date(now.getTime() + LISTED).toISOString();
  const change = vote === 'closed' && closed > 1 && closed > running ? { status: 'review', reviewed_by: null, reviewed_at: null }
    : vote === 'running' && !closed && Date.parse(game.expires_at) < Date.parse(until) ? { expires_at: until } : null;
  if (change) {
    const { error: refused } = await db.from('pnm_game_imports').update(change).eq('id', id).eq('status', 'published');
    if (refused) throw refused;
  }
  return { votes: { running, closed }, hidden: change?.status === 'review' };
}

/** How many players say they are going to the next night of a listing. */
const goingTo = (row) => (row.pnm_game_going || []).filter((one) => one.on_date === row.night.date).length;
const FULL_VOICE = 3 * 86400000;
const A_DAY = 15;
/** Why a player's answer about a game cannot count yet, or null. Two fresh accounts could otherwise hide a rival bar. */
async function notYet(db, user, closing, now) {
  const since = new Date(now.getTime() - 86400000).toISOString();
  const [player, votes] = await Promise.all([
    db.from('profiles').select('created_at').eq('id', user).maybeSingle(),
    db.from('pnm_game_votes').select('listing_id', { count: 'exact', head: true }).eq('user_id', user).gt('voted_at', since),
  ]);
  if (player.error || votes.error) throw player.error || votes.error;
  if (closing && !(Date.parse(player.data?.created_at) < now.getTime() - FULL_VOICE)) return 'New Accounts Can Mark A Game Closed After Three Days. Use Report Listing To Tell Us Now.';
  return votes.count >= A_DAY ? 'That Is Enough Answers For One Day. Come Back Tomorrow.' : null;
}

async function goers(db, id, date) {
  const { count, error } = await db.from('pnm_game_going').select('listing_id', { count: 'exact', head: true }).eq('listing_id', id).eq('on_date', date);
  if (error) throw error;
  return { on_date: date, players: count };
}
/** A player says they are going to the next night of one game, or takes it back. */
export async function goToGame(db, { id, on, user }, now = new Date()) {
  if (!isId(id)) return { error: 'Choose A Game' };
  if (!on) {
    const { error } = await db.from('pnm_game_going').delete().eq('listing_id', id).eq('user_id', user);
    if (error) throw error;
  }
  const { data: row, error } = await db.from('pnm_game_imports').select('id,name,state,frequency,pnm_game_sources!inner(state,timezone),pnm_game_closures(off_on)').eq('id', id).eq('status', 'published').gt('expires_at', now.toISOString()).maybeSingle();
  if (error) throw error;
  if (!row) return { missing: true };
  const night = nextNight({ ...row, timezone: zoneOf(row), closed: closedDates(row) }, now);
  if (!night?.sure) return { error: 'Call This Game For Its Next Date' };
  if (!on) return { going: false, ...(await goers(db, id, night.date)) };
  const { count, error: uncounted } = await db.from('pnm_game_going').select('listing_id', { count: 'exact', head: true }).eq('user_id', user).gte('on_date', now.toISOString().slice(0, 10)).neq('listing_id', id);
  if (uncounted) throw uncounted;
  if (count >= 14) return { error: 'You Are Going To Fourteen Games Already. Take One Back First.' };
  const { error: unsaved } = await db.from('pnm_game_going').upsert({ listing_id: id, user_id: user, on_date: night.date, created_at: now.toISOString() }, { onConflict: 'listing_id,user_id' });
  if (unsaved) throw unsaved;
  return { going: true, ...(await goers(db, id, night.date)) };
}

const VISIT_LIFE = 120 * 86400000;
const most = (values) => { const tally = new Map(); for (const value of values) tally.set(value, (tally.get(value) || 0) + 1); return [...tally].sort((a, b) => b[1] - a[1])[0]?.[0]; };
/** What players who went say about a bar: { nights, tables, prize, again } from the last four months. */
function went(row, now) {
  // One player is one voice, however many weeks they went. Who they are never leaves here.
  const visits = [...new Map((row.nights || [row]).flatMap((night) => night.pnm_game_visits || []).filter((visit) => Date.parse(visit.went_on) > now.getTime() - VISIT_LIFE)
    .sort((a, b) => a.went_on.localeCompare(b.went_on)).map((visit) => [visit.user_id, visit])).values()];
  if (!visits.length) return null;
  const tables = visits.map((visit) => visit.table_count).filter(Boolean).sort((a, b) => a - b);
  const again = visits.filter((visit) => visit.again !== null && visit.again !== undefined);
  const prize = most(visits.map((visit) => visit.prize).filter(Boolean));
  return { players: visits.length, ...(tables.length && { tables: tables[Math.floor(tables.length / 2)] }), ...(prize && { prize }), ...(again.length && { again: again.filter((visit) => visit.again).length, asked: again.length }) };
}
/** One player's word on the last night they played. Saying they went also says the game still runs. */
export async function visitGame(db, { id, tables, prize, again, user }, now = new Date()) {
  const count = tables === undefined || tables === null || tables === '' ? null : Number(tables);
  if (!isId(id) || (count !== null && (!Number.isInteger(count) || count < 1 || count > 30)) || (prize && !PRIZES.includes(prize)) || ![undefined, null, true, false].includes(again)) return { error: 'Check Your Answers' };
  const { data: row, error } = await db.from('pnm_game_imports').select('id,name,state,frequency,pnm_game_sources!inner(state,timezone),pnm_game_closures(off_on)').eq('id', id).eq('status', 'published').gt('expires_at', now.toISOString()).maybeSingle();
  if (error) throw error;
  if (!row) return { missing: true };
  const on = lastNight({ ...row, timezone: zoneOf(row), closed: closedDates(row) }, now, 35);
  if (!on) return { error: 'This Night Has Not Met Yet' };
  const wait = await notYet(db, user, false, now);
  if (wait) return { error: wait };
  const { error: unsaved } = await db.from('pnm_game_visits').upsert({ listing_id: id, user_id: user, went_on: on, table_count: count, prize: prize || null, again: again ?? null }, { onConflict: 'listing_id,user_id,went_on' });
  if (unsaved) throw unsaved;
  const voted = await voteOnGame(db, { id, vote: 'running', user }, now);
  return { went_on: on, ...(voted.votes && { votes: voted.votes }) };
}

/** One town whose new games a player wants to hear about, or none. */
export async function townAlert(db, { on, city, state, weekly, newGames, user }, now = new Date()) {
  if (!on) {
    const { error } = await db.from('pnm_game_area_alerts').delete().eq('user_id', user);
    if (error) throw error;
    return { alert: null };
  }
  const code = typeof state === 'string' ? state.trim().toUpperCase() : '';
  const town = typeof city === 'string' && /^[A-Z]{2}$/.test(code) && Object.entries((await knownTowns(db))[code] || {}).find(([name]) => name.toLowerCase() === city.trim().toLowerCase());
  if (!town) return { error: 'We Do Not Know That Town. Try The Nearest Bigger One.' };
  const [name, [lat, lng]] = town;
  const kinds = { new_games: newGames !== false, weekly: weekly === true };
  if (!kinds.new_games && !kinds.weekly) return townAlert(db, { on: false, user }, now);
  // News that is already waiting for this town is not lost by changing another switch.
  const { data: old, error: unread } = await db.from('pnm_game_area_alerts').select('city,state,new_games,told_through').eq('user_id', user).maybeSingle();
  if (unread) throw unread;
  const told = old?.new_games && old.city === name && old.state === code ? old.told_through : now.toISOString();
  const { error } = await db.from('pnm_game_area_alerts').upsert({ user_id: user, state: code, city: name, lat, lng, told_through: told, ...kinds }, { onConflict: 'user_id' });
  if (error) throw error;
  return { alert: { city: name, state: code, ...kinds } };
}
export async function myTownAlert(db, user) {
  const { data, error } = await db.from('pnm_game_area_alerts').select('city,state,new_games,weekly').eq('user_id', user).maybeSingle();
  if (error) throw error;
  return data || null;
}
/** Which messages about saved games a player gets, and the games they say they are going to. */
export async function mySettings(db, user, now = new Date()) {
  const [settings, going] = await Promise.all([
    db.from('pnm_game_player_settings').select('remind,ask_after').eq('user_id', user).maybeSingle(),
    db.from('pnm_game_going').select('listing_id,on_date').eq('user_id', user).gte('on_date', new Date(now.getTime() - 86400000).toISOString().slice(0, 10)).limit(20),
  ]);
  if (settings.error || going.error) throw settings.error || going.error;
  return { settings: { remind: settings.data?.remind ?? true, ask_after: settings.data?.ask_after ?? true }, going: going.data.map((row) => [row.listing_id, row.on_date]) };
}
export async function saveSettings(db, { remind, ask_after, user }) {
  if (![remind, ask_after].every((one) => typeof one === 'boolean')) return { error: 'Check Your Answers' };
  const { error } = await db.from('pnm_game_player_settings').upsert({ user_id: user, remind, ask_after }, { onConflict: 'user_id' });
  if (error) throw error;
  return { settings: { remind, ask_after } };
}

const SAVES = 100;
/** Saves every night of one bar for a player, or takes them off. */
export async function saveGames(db, { ids, on, user }) {
  if (!Array.isArray(ids) || !ids.length || ids.length > 14 || !ids.every(isId)) return { error: 'Choose A Game' };
  if (!on) {
    // in-list: bounded to fourteen nights
    const { error } = await db.from('pnm_game_saves').delete().eq('user_id', user).in('listing_id', ids);
    if (error) throw error;
    return { saved: false };
  }
  const { count, error: uncounted } = await db.from('pnm_game_saves').select('listing_id', { count: 'exact', head: true }).eq('user_id', user);
  if (uncounted) throw uncounted;
  if (count + ids.length > SAVES) return { error: 'You Have Saved The Most Games Allowed. Remove One First.' };
  const { error } = await db.from('pnm_game_saves').upsert(ids.map((listing_id) => ({ user_id: user, listing_id })), { onConflict: 'user_id,listing_id', ignoreDuplicates: true });
  if (error?.code === '23503') return { missing: true };
  if (error) throw error;
  return { saved: true };
}
/** The games a player saved that are still listed, one row for each bar. */
export async function savedGames(db, user, now = new Date()) {
  const { data, error } = await db.from('pnm_game_saves').select('listing_id').eq('user_id', user).order('saved_at', { ascending: false }).limit(SAVES);
  if (error || !Array.isArray(data)) throw error || Error('Saved Games Unavailable');
  if (!data.length) return { listings: [], hasMore: false, total: 0 };
  return publicImports(db, { ids: data.map((row) => row.listing_id), bars: true, offset: 0, limit: SAVES }, now);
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
