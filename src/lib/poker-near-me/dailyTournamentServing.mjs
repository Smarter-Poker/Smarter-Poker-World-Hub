/**
 * Which venue_daily_tournaments rows a request for a DAY may serve
 * (2026-11-29).
 *
 * Before this module the daily-tournaments API decided the requested date
 * from New York's clock for every venue and viewer, never checked that the
 * venue was still a listed room, served dated rows whose day had passed, and
 * listed the same tournament twice when two collectors wrote it
 * ("12:00PM" from PokerAtlas, "12:00 PM" from the venue's own site).
 *
 * The rules, all pure so they can be proven with a fixed clock:
 *   - A request's ANCHOR is an explicit viewer date (`exact_date`), a
 *     weekday name, "today", or "all". A browser always knows the viewer's
 *     date and should send it. Without one, each venue's date is read in that
 *     venue's own zone (pnmToday.mjs), so a 9:30 PM Pacific request for
 *     "Sunday" is Sunday at a Las Vegas room and next Sunday only at a room
 *     whose Sunday has already ended.
 *   - A row whose venue is not a listed room (inactive, suppressed, retired
 *     into a canonical row, or excluded) is never served.
 *   - A dated row, or a template projected onto a date, is never served once
 *     that date is over at the venue.
 *   - Two rows are the same tournament when they are at the same venue on the
 *     same date (or weekday template), start at the same minute and carry the
 *     same normalised name and buy-in, or come from different collectors with
 *     the same start, buy-in and game. The higher-quality row is kept.
 */
import { jitterCoord } from '../home-games/geoPrivacy.js';
import { gameStart } from '../home-games/playerSchedule.mjs';
import { homeListingHidden } from '../home-games/publicVenueProjection.mjs';
import {
  normalizeTournamentGame,
  parseDailyTournamentStartMinutes,
  projectDailyTournamentDate,
} from './dailyTournamentData.mjs';
import {
  PNM_DEFAULT_TIME_ZONE,
  US_SCHEDULE_TIME_ZONES,
  US_STATE_TIME_ZONES,
  canonicalWeekday,
  isIsoCalendarDate,
  isoDateInTimeZone,
  minutesInTimeZone,
  nextIsoDateForWeekday,
  scheduleTimeZoneForVenue,
  weekdayOfIsoDate,
} from './pnmToday.mjs';

/** Largest relative start window a caller may ask for, in minutes. */
export const MAX_START_WINDOW_MINUTES = 24 * 60;

/**
 * Turn request parameters into an anchor, or `{ error }` for a 400.
 * `window` is `{ after, before }` in minutes relative to the venue's current
 * local time (e.g. -30 and 360 for "underway or starting within 6 hours").
 */
export function resolveDailyTournamentAnchor({ day = null, exactDate = null, window = null } = {}) {
  if (window) {
    if (exactDate || (day && String(day).toLowerCase() !== 'today')) {
      return { error: 'starts_after_min and starts_before_min describe today; do not combine them with day or exact_date' };
    }
    return { kind: 'today', window };
  }
  if (exactDate) {
    if (!isIsoCalendarDate(exactDate)) return { error: 'exact_date must be a valid YYYY-MM-DD date' };
    return { kind: 'date', date: exactDate };
  }
  const rawDay = String(day || '').trim();
  if (!rawDay || rawDay.toLowerCase() === 'today') return { kind: 'today' };
  if (rawDay.toLowerCase() === 'all') return { kind: 'all' };
  const weekday = canonicalWeekday(rawDay);
  if (!weekday) return { error: 'day must be Sunday through Saturday, all, or paired with exact_date' };
  return { kind: 'weekday', weekday };
}

/** Parse the two window parameters. Neither present is `{ window: null }`. */
export function parseStartWindow(afterRaw, beforeRaw) {
  const present = (value) => value !== undefined && value !== null && String(value).trim() !== '';
  if (!present(afterRaw) && !present(beforeRaw)) return { window: null };
  const after = Number(present(afterRaw) ? afterRaw : 0);
  const before = Number(present(beforeRaw) ? beforeRaw : MAX_START_WINDOW_MINUTES);
  if (!Number.isInteger(after) || !Number.isInteger(before)
    || Math.abs(after) > MAX_START_WINDOW_MINUTES || Math.abs(before) > MAX_START_WINDOW_MINUTES
    || after > before) {
    return { error: 'starts_after_min and starts_before_min must be whole minutes between -1440 and 1440, after <= before' };
  }
  return { window: { after, before } };
}

/** The date an anchor means at a venue in `timeZone` (null for "all"). */
export function anchorDateForTimeZone(anchor, timeZone, now = new Date()) {
  if (!anchor || anchor.kind === 'all') return null;
  if (anchor.kind === 'date') return anchor.date;
  const today = isoDateInTimeZone(now, timeZone || PNM_DEFAULT_TIME_ZONE);
  if (!today) return null;
  if (anchor.kind === 'today') return today;
  return nextIsoDateForWeekday(anchor.weekday, today);
}

/** Every date the anchor can mean at some US venue right now. */
export function candidateAnchorDates(anchor, now = new Date()) {
  if (!anchor || anchor.kind === 'all') return [];
  if (anchor.kind === 'date') return [anchor.date];
  const dates = new Set();
  for (const zone of US_SCHEDULE_TIME_ZONES) {
    const date = anchorDateForTimeZone(anchor, zone, now);
    if (date) dates.add(date);
  }
  return [...dates].sort();
}

/** The weekday names those candidate dates fall on. */
export function candidateAnchorWeekdays(anchor, now = new Date()) {
  return [...new Set(candidateAnchorDates(anchor, now).map(weekdayOfIsoDate).filter(Boolean))];
}

function storedEventDate(row) {
  const stored = String(row?.event_date || '').slice(0, 10);
  return stored && stored !== '1970-01-01' ? stored : null;
}

function templateServesWeekday(row, weekday) {
  const day = String(row?.day_of_week || '').trim().toLowerCase();
  return day === 'daily' || day === String(weekday || '').toLowerCase();
}

/**
 * Bind each row to its venue's anchor date and drop what that venue cannot
 * serve. `venuesById` must hold ONLY listed rooms (the API reads it through
 * applyListedRoomFilter); a row whose venue is missing is not served.
 *
 * Returns `{ rows, dropped }`, where dropped counts each reason.
 */
export function qualifyDailyTournamentRows(rows, { anchor, venuesById, now = new Date(), window = null } = {}) {
  const dropped = { unlisted_venue: 0, other_date: 0, past_date: 0, outside_window: 0 };
  const served = [];
  for (const row of rows || []) {
    const venue = venuesById?.get(Number(row?.venue_id));
    if (!venue) { dropped.unlisted_venue += 1; continue; }
    const zone = scheduleTimeZoneForVenue(venue);
    const venueToday = isoDateInTimeZone(now, zone);
    const target = anchorDateForTimeZone(anchor, zone, now);
    const dated = storedEventDate(row);

    let bound;
    if (dated) {
      if (target && dated !== target) { dropped.other_date += 1; continue; }
      bound = row;
    } else if (!target) {
      // day=all serves the weekly template itself, not a projected date.
      bound = row;
    } else {
      if (!templateServesWeekday(row, weekdayOfIsoDate(target))) { dropped.other_date += 1; continue; }
      bound = projectDailyTournamentDate(row, target);
    }

    const boundDate = storedEventDate(bound);
    if (boundDate && venueToday && boundDate < venueToday) { dropped.past_date += 1; continue; }

    if (window) {
      const start = parseDailyTournamentStartMinutes(bound?.start_time);
      const nowMinutes = minutesInTimeZone(now, zone);
      const away = start - nowMinutes;
      if (start < 0 || nowMinutes === null || boundDate !== venueToday
        || away < window.after || away > window.before) {
        dropped.outside_window += 1;
        continue;
      }
    }
    served.push(bound);
  }
  return { rows: served, dropped };
}

// The room clock wins even in states with multiple time zones. State is a
// fallback for older records without a saved zone.
export function homeGameTournamentZone(game) {
  const state = String(game?.group?.state || '').trim().toUpperCase();
  return game?.timezone || game?.group?.timezone || US_STATE_TIME_ZONES[state] || PNM_DEFAULT_TIME_ZONE;
}

// An unlinked public group can still be reached by its share code. If a
// link exists, every linked page must allow publication. Read whole batches
// before returning any rows so an incomplete lookup cannot become permission.
export async function listedHomeGameTournaments(db, games) {
  const ids = [...new Set(games.map(game => String(game.group.id)))];
  const slugs = new Map();
  const withheld = new Set();
  for (let i = 0; i < ids.length; i += 75) {
    const batch = ids.slice(i, i + 75);
    for (let start = 0; ; start += 100) {
      const { data, error } = await db.from('social_pages')
        .select('id, slug, linked_entity_id, is_public, home_listing:metadata->home_listing')
        .eq('linked_entity_type', 'home_group')
        .in('linked_entity_id', batch)
        .order('id').range(start, start + 99);
      if (error) throw error;
      if (!Array.isArray(data)) throw new Error('Home Game Publication Unavailable');
      for (const page of data) {
        const key = String(page.linked_entity_id);
        if (homeListingHidden(page)) withheld.add(key);
        else if (page.slug) slugs.set(key, page.slug);
      }
      if (data.length < 100) break;
      if (start >= 9900) throw new Error('Incomplete Home Game Publication Read');
    }
  }
  return games.filter(game => !withheld.has(String(game.group.id)))
    .map(game => {
      const { id, latitude, longitude } = game.group;
      return {
        ...game, home_group_slug: slugs.get(String(id)) || null,
        // Radius filtering and the client venue dictionary must both use
        // the same coarse point as the Home Games directory.
        area: jitterCoord(id, latitude, longitude),
      };
    });
}

export function homeGameServesAnchor(homeGame, { anchor, now = new Date(), window = null } = {}) {
  const zone = homeGameTournamentZone(homeGame);
  if (!['scheduled', 'confirmed'].includes(homeGame?.status)
      || !(gameStart(homeGame, zone) > now.getTime())) return false;
  const date = String(homeGame?.scheduled_date || '').slice(0, 10);
  if (!isIsoCalendarDate(date)) return false;
  const today = isoDateInTimeZone(now, zone);
  if (today && date < today) return false;
  const target = anchorDateForTimeZone(anchor, zone, now);
  if (target && date !== target) return false;
  if (window) {
    const start = parseDailyTournamentStartMinutes(homeGame?.start_time);
    const nowMinutes = minutesInTimeZone(now, zone);
    if (start < 0 || nowMinutes === null || date !== today) return false;
    const away = start - nowMinutes;
    if (away < window.after || away > window.before) return false;
  }
  return true;
}

/* ------------------------------------------------------------------ *
 * Cross-source duplicates
 * ------------------------------------------------------------------ */

const QUALITY_RANK = Object.freeze({ scraped_verified: 3, manual_research: 2, scraped_inferred: 1 });

/** Higher is better: a human verification outranks every collector. */
export function dailyTournamentQualityRank(row) {
  return (row?.human_verified === true ? 10 : 0) + (QUALITY_RANK[row?.data_quality] || 0);
}

/** "No Limit Hold'em 6:00PM $60" and "No Limit Holdem 6:00 PM $60" compare equal. */
export function normalizeTournamentNameKey(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/&amp;/g, '&')
    .replace(/[^a-z0-9]+/g, '');
}

/** "12:00PM", "12:00 PM" and "12:00" compare equal; unparseable stays literal. */
export function normalizeTournamentStartKey(startTime) {
  const minutes = parseDailyTournamentStartMinutes(startTime);
  if (minutes >= 0) return `m${minutes}`;
  return String(startTime || '').toLowerCase().replace(/\s+/g, '');
}

function dateIdentity(row) {
  return storedEventDate(row) || `dow:${String(row?.day_of_week || '').trim().toLowerCase()}`;
}

function venueIdentity(row) {
  return row?.venue_id != null
    ? String(row.venue_id)
    : String(row?.venue_name || '').toLowerCase().trim();
}

/** Same venue, date, start minute, normalised name and buy-in. */
export function sameTournamentNameKey(row) {
  return [venueIdentity(row), dateIdentity(row), normalizeTournamentStartKey(row?.start_time),
    normalizeTournamentNameKey(row?.tournament_name), Number(row?.buy_in || 0)].join('|');
}

/** Same venue, date, start minute, buy-in and game (used across collectors only). */
export function sameTournamentSlotKey(row) {
  return [venueIdentity(row), dateIdentity(row), normalizeTournamentStartKey(row?.start_time),
    Number(row?.buy_in || 0), normalizeTournamentGame(row?.game_type || row?.tournament_name)].join('|');
}

function collectorOf(row) {
  return String(row?.scrape_source || row?.data_quality || 'unknown').toLowerCase();
}

/**
 * Collapse duplicates, keeping the best-quality row of each group (then the
 * most recently read). Survivors keep their input order.
 *
 * Two different tournaments from ONE collector at the same start and buy-in
 * are both kept: only a second collector's copy of a slot is a duplicate.
 */
export function collapseDuplicateDailyTournaments(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const ranked = list
    .map((row, index) => ({ row, index }))
    .sort((a, b) => (
      dailyTournamentQualityRank(b.row) - dailyTournamentQualityRank(a.row)
      || String(b.row?.last_scraped || '').localeCompare(String(a.row?.last_scraped || ''))
      || a.index - b.index
    ));
  const names = new Set();
  const slots = new Map();
  const keep = new Set();
  for (const { row, index } of ranked) {
    const nameKey = sameTournamentNameKey(row);
    if (names.has(nameKey)) continue;
    const slotKey = sameTournamentSlotKey(row);
    const collector = collectorOf(row);
    const slotCollectors = slots.get(slotKey);
    if (slotCollectors && [...slotCollectors].some((c) => c !== collector)) continue;
    names.add(nameKey);
    if (!slotCollectors) slots.set(slotKey, new Set([collector]));
    else slotCollectors.add(collector);
    keep.add(index);
  }
  const kept = list.filter((_row, index) => keep.has(index));
  return { rows: kept, removed: list.length - kept.length };
}
