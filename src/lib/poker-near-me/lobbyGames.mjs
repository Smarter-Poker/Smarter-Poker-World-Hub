import { cashGameFacts } from './cashGameView.mjs';
import { tournamentStartDate } from './eventSchema.mjs';
import { describeLateRegWindow } from './tournamentValue.mjs';

import { matchesPokerVariant, parseMoneyNumber } from './personalRanker.mjs';
import { getVenueOpenStatus } from './openNow.mjs';

export { getVenueOpenStatus };
export const defaultLobbyChoices = Object.freeze({kind:'ANY', stakes:'ANY', game:'ALL', cap:0, lead:0, saved:false, open:false, live:false});

export const lobbyCaps = [75,100,150,250,400,500,1000];
export const travelMinutes = [15,30,45,60,90,120];

export function lobbyProfileKey(account) {
  return 'pnm:lobby:v1:' + (account ? 'account:' + account : 'guest');
}

// Persist only display preferences. Never restore a location, alert setting,
// saved-room ID or an unknown choice from older versions of this screen.
export function lobbyPreferences(input, account) {
  return {
    kind: ['CASH','TOURNAMENT'].includes(input?.kind) ? input.kind : 'ANY',
    stakes: ['LOW','MID','HIGH'].includes(input?.stakes) ? input.stakes : 'ANY',
    game: ['NLH','PLO','MIXED'].includes(input?.game) ? input.game : 'ALL',
    cap: lobbyCaps.includes(input?.cap) ? input.cap : 0,
    lead: travelMinutes.includes(input?.lead) ? input.lead : 0,
    saved: Boolean(account) && input?.saved === true,
    open: input?.open === true,
    live: input?.live === true,
  };
}

// The game a player saved on the lobby, for every other screen to start from. It holds what they
// play and nothing about where they are or who they are.
const MY_GAME_KEY = 'pnm:my-game:v1';
export function rememberMyGame(choices) {
  const {kind, stakes, game, cap} = lobbyPreferences(choices, null);
  try { window.localStorage.setItem(MY_GAME_KEY, JSON.stringify({kind, stakes, game, cap})); } catch { /* Storage is optional. */ }
}
/** Has this player ever been asked what they play? One tap answers it for good, whatever the answer. */
const ASKED_KEY = 'pnm:my-game-asked:v1';
export function askedMyGame() {
  try { return window.localStorage.getItem(ASKED_KEY) === '1'; } catch { return true; }
}
export function nowAskedMyGame() {
  try { window.localStorage.setItem(ASKED_KEY, '1'); } catch { /* Asked again next time. */ }
}
export function readMyGame() {
  try { return lobbyPreferences(JSON.parse(window.localStorage.getItem(MY_GAME_KEY)), null); } catch { return defaultLobbyChoices; }
}

// Stable within each group so the nearest confirmed game appears first.
export function prioritizeCash(rows, liveOnly) {
  const live = [], other = [];
  for (const item of rows) {
    if (/^[1-9]\d* Live$/.test(item.status)) live.push(item);
    else if (!liveOnly) other.push(item);
  }
  return live.concat(other);
}

// `actBy` is the last moment to get in: the start, or the close of late registration.
export function eligibleTournament({row, at, actBy = at}, choices, favorites, now) {
  if (choices.saved && !favorites?.['venue-'+row.venue_id]) return false;
  if (choices.lead && actBy < now + choices.lead * 60000) return false;
  if (choices.cap) {
    const buyIn = parseMoneyNumber(row.buy_in);
    if (!(buyIn >= 0 && buyIn <= choices.cap)) return false;
  }
  return matchesPokerVariant([row.game_type,row.tournament_name].join(' '),choices.game);
}

export function eligibleRoom(room, choices, favorites, now) {
  if (choices.saved && !favorites?.['venue-'+room.id]) return false;
  return !choices.open || ['open','open_24h','closing_soon'].includes(getVenueOpenStatus(room,new Date(now)).state);
}

function matches(query, ...values) {
  const text = values.flat().filter(Boolean).join(' ').toLowerCase().replaceAll('$', '');
  return String(query || '').toLowerCase().replaceAll('$', '').trim().split(/\s+/)
    .every(term => text.includes(term));
}

// Never pair separate arrays of stakes and variants. Only a game row establishes a pair.
export function cashPicks(rooms, query, now = Date.now(), gameFilter = 'ALL') {
  return rooms.flatMap(room => {
    const feed = room.live_data;
    const labels = [];
    const stamp = Date.parse(feed?.last_activity_updated || feed?.last_updated || '');
    const expired = feed?.is_stale || !Number.isFinite(stamp) || stamp > now || now - stamp > 3 * 3600000;
    const confirmed = [];
    const counted = [];
    let observed = 0;
    let estimated = 0;
    const add = label => {
      if (typeof label === 'string' && label.trim() && matchesPokerVariant(label, gameFilter) && matches(query, room.name, room.city, room.state, label)) {
        labels.push(label.trim());
      }
    };
    for (const game of Array.isArray(feed?.games) ? feed.games : []) {
      if (game?.is_stale || game?.observation_kind === 'unqualified') continue;
      const before = labels.length;
      add(game?.canonical?.canonicalLabel || game?.game);
      if (before === labels.length) continue;
      const facts = cashGameFacts(game,feed,now);
      if (!(facts.tables > 0)) continue;
      if (facts.status === 'estimated') estimated += facts.tables;
      else if (facts.status === 'running') {
        observed += facts.tables;
        confirmed.push(labels.at(-1));
      } else continue;
      counted.push(labels.at(-1));
    }
    const matchedFeed = labels.length > 0;
    if (!labels.length && Array.isArray(room.stakes_cash)) {
      room.stakes_cash.forEach(add);
    }
    if (!labels.length) return [];
    let status = 'Listed';
    if (matchedFeed && feed?.live_count_known && !expired && Number.isSafeInteger(Number(feed.tables_running)) && feed.tables_running > 0) {
      if (feed.data_mode === 'live' && !feed.is_simulated && observed) status = Math.min(observed,feed.tables_running) + ' Live';
      if (feed.data_mode === 'estimated' && (estimated || observed)) status = 'Approx. ' + Math.min(estimated+observed,feed.tables_running);
    }
    const visible = status.endsWith(' Live') ? confirmed : status.startsWith('Approx.') ? counted : labels;
    return [{room, labels: [...new Set(visible)], status}];
  });
}

export function upcomingPicks(events, query, now = Date.now()) {
  const seen = new Set();
  return events.flatMap(row => {
    if (!row || row.cancelled || row.is_cancelled || row.canceled || row.is_canceled ||
        /^(cancelled|canceled|postponed|completed|expired|deleted)$/i.test(String(row.status || '').trim())) return [];
    if (!matches(query, row.venue_name, row.city, row.state, row.game_type, row.tournament_name, row.buy_in)) return [];
    const start = tournamentStartDate({date: row.event_date, time: row.start_time,
      timeZone: row.venue_timezone || row.timezone});
    if (!start?.includes('T') || !/(Z|[+-]\d\d:\d\d)$/.test(start)) return [];
    const at = Date.parse(start);
    if (!Number.isFinite(at) || at <= now) return [];
    // Reject normalized invalid dates and spring-forward gaps.
    const parts = new Intl.DateTimeFormat('en-CA',{timeZone:row.venue_timezone || row.timezone,
      year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(at);
    const clock = Object.fromEntries(parts.map(part=>[part.type,part.value]));
    if (start.slice(0,16) !== clock.year+'-'+clock.month+'-'+clock.day+'T'+clock.hour+':'+clock.minute) return [];
    // The same start can be supplied by the daily feed and a tour. Retain
    // distinct flights, formats and re-entries even when they share a clock.
    const identity = [row.venue_id || row.venue_name,at,row.tournament_name || row.id,
      row.game_type,row.format,row.buy_in,row.flight,row.series_id]
      .map(value => String(value ?? '').toLowerCase().trim()).join('|');
    if (seen.has(identity)) return [];
    seen.add(identity);
    const [hour, minute] = start.slice(11,16).split(':');
    const time = (Number(hour) % 12 || 12) + ':' + minute + (Number(hour) >= 12 ? ' PM' : ' AM');
    const date = new Date(start.slice(0,10) + 'T12:00:00Z')
      .toLocaleDateString('en-US', {month:'short',day:'numeric',timeZone:'UTC'});
    return [{row, at, time, date}];
  }).sort((a,b) => a.at - b.at);
}

/**
 * What a player can still enter today, soonest deadline first: tournaments that
 * have not started, and started ones whose room publishes a late registration
 * clock that has not run out. A window worked out from level counts is left out,
 * because breaks and delays move it.
 */
export function playingToday(events, query, now = Date.now()) {
  const ahead = upcomingPicks(events, query, now);
  const taken = new Set(ahead.map(({row}) => row));
  const clock = new Date(now);
  const open = events.flatMap(row => {
    if (!row || taken.has(row)) return [];
    const zone = row.venue_timezone || row.timezone;
    const win = describeLateRegWindow(row, zone, clock);
    if (win.status !== 'late_reg_open' || win.estimated) return [];
    // The same identity rules as an upcoming start, asked one minute before it began.
    const start = Date.parse(tournamentStartDate({date: row.event_date, time: row.start_time, timeZone: zone}) || '');
    const [entry] = Number.isFinite(start) ? upcomingPicks([row], query, start - 60000) : [];
    if (!entry) return [];
    const closesAt = Date.parse(win.closesAt);
    return [{...entry, actBy: closesAt, closesAt, closes: new Intl.DateTimeFormat('en-US',
      {timeZone: zone, hour: 'numeric', minute: '2-digit'}).format(closesAt)}];
  });
  const seen = new Set();
  const today = ahead.filter(({row}) => {
    const zone = row.venue_timezone || row.timezone;
    return String(row.event_date).slice(0, 10) === new Intl.DateTimeFormat('en-CA',
      {timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit'}).format(now);
  }).map(entry => ({...entry, actBy: entry.at}));
  return [...open, ...today].filter(({row, at}) => {
    const identity = [row.venue_id || row.venue_name, at, row.tournament_name, row.buy_in, row.flight].join('|').toLowerCase();
    return !seen.has(identity) && seen.add(identity);
  }).sort((a, b) => a.actBy - b.actBy);
}

// Compact schedules carry coordinates and approved logos once per venue.
export function scheduleRows(data) {
  const rows = data?.data || data?.tournaments || (Array.isArray(data) ? data : null);
  if (!Array.isArray(rows)) throw new Error('Missing schedule');
  return rows.map(row => {
    const meta = data?.venueMeta?.[row.venue_id];
    return meta ? {
      ...row,
      ...(meta.timezone && !row.timezone ? {timezone:meta.timezone} : {}),
      logo_url: row.logo_url || meta.logo || null,
      venue_slug: row.venue_slug || meta.slug || null,
      latitude: row.latitude ?? meta.lat ?? null,
      longitude: row.longitude ?? meta.lng ?? null,
    } : row;
  });
}

// Keep one short-lived public preview, scoped to the exact manual selection.
// Never cache a user's pin, live table counts, private groups or attendance.
const PREVIEW_KEY = 'pnm:public-preview:v1';
const PUBLIC_FIELDS = ['id','name','slug','city','state','latitude','longitude','logo_url',
  'venue_type','stakes_cash','venue_id','venue_name','venue_slug','event_date','start_time',
  'venue_timezone','timezone','buy_in','game_type','tournament_name','format','flight','series_id',
  'late_registration','late_reg_minutes'];
function previewRows(rows) {
  return rows.filter(r => r && !r.is_home_game && !r.is_private && !r.address_redacted &&
    !/home|private/i.test([r.venue_type,r.venueType,r.source,r.type].join(' ')) &&
    !r.host_username && !r.host_display_name && r.location_quality?.mappable !== false)
    .slice(0,60).map(row => Object.fromEntries(PUBLIC_FIELDS.filter(k => row[k] != null).map(k=>
      [k,k === 'stakes_cash' && Array.isArray(row[k]) ? row[k].filter(v=>typeof v==='string').slice(0,16) :
        ['string','number'].includes(typeof row[k]) ? row[k] : null])));
}

export function storePreview(area, rooms, events, now = Date.now()) {
  try {
    if (!area?.time || !area.radius) return;
    const payload = {stamp:area.time, radius:area.radius, now,
      rooms:previewRows(rooms), events:previewRows([...new Set([...playingToday(events,'',now), ...upcomingPicks(events,'',now)].map(item=>item.row))])};
    window.sessionStorage.setItem(PREVIEW_KEY, JSON.stringify(payload));
  } catch { /* Storage is optional. */ }
}

export function loadPreview(area, now = Date.now()) {
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(PREVIEW_KEY));
    if (!area?.time || saved?.stamp !== area.time || saved.radius !== area.radius ||
        !Number.isFinite(saved.now) || now < saved.now || now-saved.now >= 5*60000) return null;
    return {stamp:saved.stamp,radius:saved.radius,rooms:previewRows(saved.rooms),events:previewRows(saved.events),at:saved.now};
  } catch { return null; }
}

export function previewTime(area, venues, events) {
  if (!area || !venues || !events || ![venues, events].every(batch =>
    batch.lat === area.lat && batch.lng === area.lng && batch.radius === area.radius &&
    Number.isFinite(batch.at))) return null;
  return Math.min(venues.at,events.at);
}

// The venue search panel uses actual events, never the room's default
// stakes or an unknown price, as proof of a matching tournament.
export function pricedStarts(rows, min, max, variant, now) {
  const floor = min === '' ? 0 : parseMoneyNumber(min);
  const ceiling = max === '' ? Infinity : parseMoneyNumber(max);
  if (!(floor >= 0 && ceiling >= floor)) return [];
  return upcomingPicks(rows, '', now).filter(({row}) => {
    const amount = parseMoneyNumber(row.buy_in);
    return ((min === '' && max === '') || (amount >= floor && amount <= ceiling)) &&
      matchesPokerVariant([row.game_type,row.tournament_name].join(' '),variant.toUpperCase());
  }).map(({row}) => row);
}
