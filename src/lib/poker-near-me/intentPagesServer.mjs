/**
 * Server reads for the search-intent landing pages (intentPages.mjs).
 *
 * Tournament rows come from /api/poker/daily-tournaments, the same feed and
 * the same qualification the daily schedule and the weekend page serve, so
 * a landing page never lists a tournament those pages would not. A read
 * that fails is reported as incomplete: the page then answers 503 (come
 * back) instead of 404 (gone), and the sitemap and links leave tournament
 * pages out of that build rather than list one that may not exist.
 */
import { buildSsrHeaders, internalSsrToken, isInternalSsrOrigin } from './seriesSeo.mjs';
import { tournamentDay, tournamentPagePath, tournamentTime, tournamentTitle } from './tournamentPage.mjs';
import { parseTimeToMinutes } from './tournamentValue.mjs';
import { getWeekendDates } from './weekendSchedule.mjs';
import { addDaysToIsoDate, isoDateInTimeZone } from './pnmToday.mjs';
import { cityTitleToSlug } from '../home-games/locationUtils.js';
import {
  BUDGET_BUY_IN_LIMIT,
  BUDGET_WINDOW_DAYS,
  gameIntentInventory,
  gamePageTitle,
  intentGameBySlug,
  tournamentIntentInventory,
  tournamentPageTitle,
} from './intentPages.mjs';

const READ_TIMEOUT_MS = 4000;
const INVENTORY_TTL_MS = 10 * 60 * 1000;
let inventoryCache = null;

const ALLOWED_INTENT_HOST_RE = /^(?:(?:[a-z0-9-]+\.)?smarter\.poker|[a-z0-9-]+-smarter-poker\.vercel\.app|localhost(?::\d+)?|127\.0\.0\.1(?::\d+)?)$/i;

export function requestOrigin(req) {
  if (process.env.SITE_ORIGIN) return process.env.SITE_ORIGIN;
  const rawHost = String(req?.headers?.['x-forwarded-host'] || req?.headers?.host || '').split(',')[0].trim();
  const vercelHost = String(process.env.VERCEL_URL || '').replace(/^https?:\/\//i, '').trim();
  const allowed = Boolean(
    rawHost && (ALLOWED_INTENT_HOST_RE.test(rawHost) || (vercelHost && rawHost.toLowerCase() === vercelHost.toLowerCase()))
  );
  if (!allowed) return 'https://smarter.poker';
  const isLocal = /^localhost(?::\d+)?$|^127\.0\.0\.1(?::\d+)?$/i.test(rawHost);
  const rawProto = String(req?.headers?.['x-forwarded-proto'] || '').trim().split(',')[0].toLowerCase();
  const proto = isLocal ? (rawProto === 'https' ? 'https' : 'http') : 'https';
  return `${proto}://${rawHost}`;
}

/** Today and the six days after it, in the platform zone. */
export function budgetWindowDates(now = new Date()) {
  const today = isoDateInTimeZone(now);
  return Array.from({ length: BUDGET_WINDOW_DAYS }, (_, i) => addDaysToIsoDate(today, i)).filter(Boolean);
}

/** This weekend's Friday to Sunday, without any day already past. */
export function weekendWindowDates(now = new Date()) {
  const today = isoDateInTimeZone(now);
  return getWeekendDates(now).dates.filter((date) => date >= today);
}

/** The dates one page covers. */
export function intentWindowDates(intent, now = new Date()) {
  return intent === 'this-weekend' ? weekendWindowDates(now) : budgetWindowDates(now);
}

async function readDay(origin, date, { state = null, maxBuyin = null, venue = null } = {}) {
  const params = new URLSearchParams({ exact_date: date });
  if (state) params.set('state', state);
  if (venue) params.set('venue_id', String(venue));
  if (maxBuyin) params.set('maxBuyin', String(maxBuyin));
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), READ_TIMEOUT_MS) : null;
  try {
    // Our own pages say who they are. As strangers they shared one visitor's allowance, and a
    // search engine reading ten pages at once was answered 503 on most of them (2027-01-02).
    const token = isInternalSsrOrigin(origin) ? await internalSsrToken() : null;
    const response = await fetch(`${origin}/api/poker/daily-tournaments?${params}`, {
      headers: { ...buildSsrHeaders(undefined), Accept: 'application/json', ...(token && { 'x-sp-internal-ssr': token }) },
      ...(controller ? { signal: controller.signal } : {}),
    });
    const body = await response.json().catch(() => null);
    if (!response.ok || !body || body.success === false || !Array.isArray(body.tournaments)) {
      return { ok: false, rows: [] };
    }
    return { ok: true, rows: body.tournaments };
  } catch {
    return { ok: false, rows: [] };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Rows for the given dates (optionally one state and a buy-in cap). */
export async function fetchIntentRows({ origin, dates, state = null, budgetOnly = false }) {
  const results = await Promise.all((dates || []).map((date) => readDay(origin, date, {
    state,
    maxBuyin: budgetOnly ? BUDGET_BUY_IN_LIMIT : null,
  })));
  return {
    complete: results.every((result) => result.ok),
    rows: results.flatMap((result) => result.rows),
  };
}

/**
 * Every qualifying tournament page, from one national read per date. Cached
 * per server instance for ten minutes: the sitemap and the location pages
 * call it on every render, and the schedule changes on scraper cadence.
 */
export async function fetchTournamentIntentInventory({ origin, now = new Date() }) {
  const budgetDates = budgetWindowDates(now);
  const weekendDates = weekendWindowDates(now);
  const key = `${origin}|${budgetDates.join(',')}|${weekendDates.join(',')}`;
  if (inventoryCache && inventoryCache.key === key && inventoryCache.expiresAt > Date.now()) {
    return inventoryCache.value;
  }
  const dates = [...new Set([...budgetDates, ...weekendDates])];
  const { complete, rows } = await fetchIntentRows({ origin, dates });
  const value = complete
    ? { complete: true, pages: tournamentIntentInventory(rows, { budgetDates, weekendDates, now }) }
    : { complete: false, pages: [] };
  if (complete) inventoryCache = { key, value, expiresAt: Date.now() + INVENTORY_TTL_MS };
  return value;
}

/** The fields a tournament page renders and its markup needs; nothing else. */
export function publicTournamentRow(row) {
  return {
    venue_id: Number(row.venue_id),
    venue_name: String(row.venue_name || ''),
    tournament_name: String(row.tournament_name || ''),
    event_date: String(row.event_date || '').slice(0, 10),
    start_time: row.start_time ?? null,
    buy_in: typeof row.buy_in === 'number' ? row.buy_in : null,
    guaranteed: typeof row.guaranteed === 'number' && row.guaranteed > 0 ? row.guaranteed : null,
    starting_stack: typeof row.starting_stack === 'number' && row.starting_stack > 0 ? row.starting_stack : null,
    level_duration_minutes: typeof row.level_duration_minutes === 'number' && row.level_duration_minutes > 0 ? row.level_duration_minutes : null,
    blind_levels: row.blind_levels ?? null,
    late_registration: row.late_registration ?? null,
    late_reg_minutes: typeof row.late_reg_minutes === 'number' && row.late_reg_minutes > 0 ? row.late_reg_minutes : null,
    late_reg_levels: typeof row.late_reg_levels === 'number' && row.late_reg_levels > 0 ? row.late_reg_levels : null,
    structure_speed: row.structure_speed ?? null,
    entries_to_cover: typeof row.entries_to_cover === 'number' && row.entries_to_cover > 0 ? row.entries_to_cover : null,
    fee_pct: typeof row.fee_pct === 'number' ? row.fee_pct : null,
    game_type: row.game_type ?? null,
    format: row.format ?? null,
    rebuy_addon: row.rebuy_addon ?? null,
    structure_sheet_url: row.structure_sheet_url ?? null,
    city: row.city ?? null,
    state: row.state ?? null,
    venue_timezone: row.venue_timezone ?? null,
    venue_address: row.venue_address ?? null,
    venue_zip: row.venue_zip ?? null,
    venueType: row.venueType ?? null,
  };
}

/**
 * Links from one page to the other intent pages that exist for its state
 * (and city), its state and city directories, and the national schedules.
 * Tournament pages come from the inventory: a page is linked only when the
 * same rule that serves it says it exists. When the inventory is not ready
 * within `waitMs`, tournament links are left out rather than guessed.
 */
export async function intentRelatedLinks({ origin, state, city = null, venues = null, excludePath = null, waitMs = 1500 }) {
  const links = [];
  const stateName = state.name;
  links.push({ href: `/hub/poker-near-me/in/${state.slug}`, name: `Poker Rooms In ${stateName}` });
  if (city) {
    links.push({ href: `/hub/poker-near-me/in/${state.slug}/${cityTitleToSlug(city)}`, name: `Poker Rooms In ${city}` });
  }
  if (Array.isArray(venues)) {
    for (const entry of gameIntentInventory(venues).filter((e) => e.state === state.code)) {
      const game = intentGameBySlug(entry.game);
      links.push({ href: entry.path, name: gamePageTitle(game, stateName), meta: `${entry.count} Rooms` });
    }
  }
  const inventory = await Promise.race([
    fetchTournamentIntentInventory({ origin }).catch(() => ({ complete: false, pages: [] })),
    new Promise((resolve) => setTimeout(() => resolve({ complete: false, pages: [] }), waitMs)),
  ]);
  const citySlug = city ? cityTitleToSlug(city) : null;
  for (const entry of inventory.pages.filter((e) => e.state === state.code
    && (!citySlug || !e.city || cityTitleToSlug(e.city) === citySlug))) {
    links.push({
      href: entry.path,
      name: tournamentPageTitle(entry.intent, entry.city || stateName, entry.near),
      meta: `${entry.count} Tournaments`,
    });
  }
  links.push({ href: '/hub/tournaments/this-weekend', name: 'Poker Tournaments This Weekend Nationwide' });
  links.push({ href: '/hub/daily-tournaments', name: 'Daily Poker Tournaments Nationwide' });
  const seen = new Set();
  return links.filter((link) => {
    if (link.href === excludePath || seen.has(link.href)) return false;
    seen.add(link.href);
    return true;
  });
}

// A read that succeeded below the publication floor is a real 404. Keep it
// in Pages Router: the generic App Router fallback needs inline Flight data,
// which this site's script policy correctly refuses to execute.
export function sparseIntentResponse(res, state) {
  res.statusCode = 404;
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Robots-Tag', 'noindex, follow');
  return { props: { state, sparse: true } };
}

/**
 * One dated tournament, only if the public schedule lists it: the same feed and
 * the same qualification every other page reads. { ok: false } means try again.
 */
export async function fetchPublicTournament({ origin, id, lookup }) {
  const found = await lookup(id);
  if (found === null) return { ok: false, row: null };
  if (!found?.event_date || !found.venue_id) return { ok: true, row: null };
  const day = String(found.event_date).slice(0, 10);
  const { ok, rows } = await readDay(origin, day, { venue: found.venue_id });
  return { ok, row: rows.find((row) => String(row.id).toLowerCase() === String(id).toLowerCase()) || null };
}

let nextDays = null;

/**
 * What these rooms are running next: today's tournaments that have not started where the room
 * is, then tomorrow's. A city page listed thirteen rooms and not one start time, and "poker
 * tonight" is what people search for. One national read per day, kept five minutes; anything
 * slow or broken leaves the section out.
 */
export async function nextTournamentsAt({ origin, venues, now = new Date(), limit = 8, waitMs = 1800, read = fetchIntentRows }) {
  const rooms = new Set((venues || []).map((venue) => Number(venue.id)).filter(Boolean));
  if (!rooms.size) return [];
  const today = isoDateInTimeZone(now);
  const dates = [today, addDaysToIsoDate(today, 1)];
  const key = `${origin}|${dates.join()}`;
  let rows = nextDays?.key === key && nextDays.until > Date.now() ? nextDays.rows : null;
  if (!rows) {
    const answer = await Promise.race([read({ origin, dates }), new Promise((done) => { setTimeout(() => done(null), waitMs); })]).catch(() => null);
    // Null is "could not be read", which is not "nothing is on".
    if (!answer?.complete) return null;
    rows = answer.rows;
    nextDays = { key, rows, until: Date.now() + 5 * 60 * 1000 };
  }
  return rows.filter((row) => rooms.has(Number(row.venue_id)) && tournamentPagePath(row.id) && parseTimeToMinutes(row.start_time) != null)
    .map((row) => {
      const zone = row.venue_timezone || 'America/Chicago';
      const clock = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now).map((part) => [part.type, part.value]));
      const here = `${clock.year}-${clock.month}-${clock.day}`;
      const day = String(row.event_date || '').slice(0, 10);
      const starts = parseTimeToMinutes(row.start_time);
      const nowHere = Number(clock.hour) * 60 + Number(clock.minute);
      const minutesAway = Math.round((Date.parse(`${day}T00:00Z`) - Date.parse(`${here}T00:00Z`)) / 60000) + starts - nowHere;
      return { row, day, minutesAway, over: !(minutesAway > 0), tonight: day === here };
    })
    .filter((item) => !item.over)
    .sort((a, b) => a.minutesAway - b.minutesAway)
    .slice(0, limit)
    .map(({ row, day, minutesAway, tonight }) => ({ venueId: Number(row.venue_id), minutesAway, clock: tournamentTime(row.start_time), href: tournamentPagePath(row.id), name: tournamentTitle(row), room: String(row.venue_name || ''), place: [row.city, row.state].filter(Boolean).join(', '),
      when: `${tonight ? 'Today' : tournamentDay(day, { weekday: 'long' })} ${tournamentTime(row.start_time)}`, gtd: Number(row.guaranteed) > 0 ? `$${Number(row.guaranteed).toLocaleString('en-US')} Guaranteed` : null, tonight }));
}
