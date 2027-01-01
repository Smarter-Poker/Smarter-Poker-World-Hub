import { hasPublishedTournamentDate } from './publishedTournamentDate.mjs';
import {
  classifyScraperMetricOutcome,
  parseScraperStatusReason,
} from './scraperMetrics.js';

export { parseScraperStatusReason };

export const DAILY_TOURNAMENT_PAGE_SIZE = 1000;
export const DAILY_TOURNAMENT_MAX_ROWS = 50000;
export const DAILY_RECURRING_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
export const DAILY_SCRAPED_TIME_FLOOR_MINUTES = 10 * 60;
export const DAILY_VERIFIED_MORNING_FLOOR_MINUTES = 8 * 60;

const SCRAPE_HASH_RE = /^[0-9a-f]{64}$/i;
const SCRAPE_BATCH_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const POKERATLAS_SCHEDULE_PATH_RE = /^\/poker-room\/[^/]+\/tournaments\/?$/i;

const SAFE_HTML_ENTITIES = Object.freeze({
  amp: '&',
  apos: "'",
  '#39': "'",
  '#039': "'",
  '#x27': "'",
  quot: '"',
  nbsp: ' ',
  lt: '<',
  gt: '>',
  ndash: ' - ',
  mdash: ' - ',
  lsquo: "'",
  rsquo: "'",
  ldquo: '"',
  rdquo: '"',
  hellip: '...',
  middot: ' - ',
  bull: ' - ',
  copy: '(c)',
  reg: '(R)',
  trade: '(TM)',
});

const SCRAPED_MARKUP_ARTIFACT_RE = /(?:<\s*\/?\s*[a-z!][^>]*>?|-->|^\s*>|(?:^|\s)(?:class|href|src|style|charset|content|data-[\w-]+)\s*=|[<>])/i;
// CSS/JavaScript text can survive a tag-stripping parser. It is source code,
// never a tournament title; check again after bounded entity decoding.
const SCRAPED_CODE_ARTIFACT_RE = /(?:\b(?:text-decoration|font-(?:size|family|weight)|display|background(?:-color)?|text-align|line-height|z-index)\s*:|\bcolor\s*:\s*(?:var\s*\(|rgba?\s*\(|#[\da-f])|@(?:media|supports|font-face)\b|\b(?:document|window)\.(?:querySelector|addEventListener|__\w+)|\bmodule\.exports|[{}])/i;
const UNFINISHED_ENTITY_RE = /(?:&(?:#[xX]?[0-9a-fA-F]+|amp|apos|quot|nbsp|lt|gt|ndash|mdash|lsquo|rsquo|ldquo|rdquo|hellip|middot|bull|copy|reg|trade)(?=$|[\s<>"'|,.\)\]])|&[a-zA-Z][a-zA-Z0-9]{2,}\s*$)/i;
const UNKNOWN_ENTITY_RE = /&(?:#[xX]?[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]+);/;

function decodeNumericTextEntity(entity) {
  const raw = entity.slice(1);
  const radix = raw[0]?.toLowerCase() === 'x' ? 16 : 10;
  const digits = radix === 16 ? raw.slice(1) : raw;
  if (!digits || !/^[0-9a-f]+$/i.test(digits)) return null;

  const codePoint = Number.parseInt(digits, radix);
  const punctuation = {
    34: '"',
    38: '&',
    39: "'",
    60: '<',
    62: '>',
    160: ' ',
    8211: ' - ',
    8212: ' - ',
    8216: "'",
    8217: "'",
    8220: '"',
    8221: '"',
    8230: '...',
  };
  if (Object.prototype.hasOwnProperty.call(punctuation, codePoint)) {
    return punctuation[codePoint];
  }
  if (codePoint >= 32 && codePoint <= 126) return String.fromCodePoint(codePoint);
  return null;
}

function decodeTextEntitiesOnce(value) {
  return value.replace(
    /&(#(?:[xX][0-9a-fA-F]+|\d+)|[a-zA-Z][a-zA-Z0-9]+);/g,
    (match, entity) => {
      if (entity.startsWith('#')) return decodeNumericTextEntity(entity) ?? match;
      return SAFE_HTML_ENTITIES[entity.toLowerCase()] ?? match;
    },
  );
}

/**
 * Decode safe text entities without ever passing scraped markup through.
 * Markup, attribute fragments, unfinished entities, and parser boundaries
 * fail closed to an empty string so callers can omit the contaminated row.
 */
export function decodeScrapedTournamentText(value) {
  if (typeof value !== 'string') return '';
  if (SCRAPED_MARKUP_ARTIFACT_RE.test(value) || SCRAPED_CODE_ARTIFACT_RE.test(value) || UNFINISHED_ENTITY_RE.test(value)) return '';

  // Two bounded passes cover doubly escaped source text such as &amp;rsquo;
  // without allowing entity expansion to recurse indefinitely.
  const decoded = decodeTextEntitiesOnce(decodeTextEntitiesOnce(value))
    .replace(/[\u2012-\u2015]/g, ' - ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b-\u200d\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!decoded
    || SCRAPED_MARKUP_ARTIFACT_RE.test(decoded)
    || SCRAPED_CODE_ARTIFACT_RE.test(decoded)
    || UNFINISHED_ENTITY_RE.test(decoded)
    || UNKNOWN_ENTITY_RE.test(decoded)) {
    return '';
  }
  return decoded;
}

/**
 * "No Limit Hold'em 6:00PM $200 Buy In" is a listing site's template. The time and price
 * are shown beside the name from their own columns, so the name is only the name.
 */
export function plainTournamentName(value) {
  const name = decodeScrapedTournamentText(value);
  return name.replace(/\s+\d{1,2}:\d{2}\s*[AP]M\s+\$[\d,]+\s+Buy[- ]?In$/i, '').trim() || name;
}

export function isSafeScrapedTournamentText(value) {
  return typeof value === 'string' && decodeScrapedTournamentText(value).length > 0;
}

/**
 * Parse a stored tournament start time without guessing an omitted meridiem.
 * Bare 24-hour values remain supported because older source-owned schedules
 * use them. Malformed values return -1 and must never acquire a plausible time.
 */
export function parseDailyTournamentStartMinutes(value) {
  if (typeof value !== 'string') return -1;
  const raw = value.trim();
  let match = /^(\d{1,2}):([0-5]\d)(?::[0-5]\d)?\s*([AP]M)?$/i.exec(raw);
  if (match) {
    let hour = Number.parseInt(match[1], 10);
    const minute = Number.parseInt(match[2], 10);
    const period = String(match[3] || '').toUpperCase();
    if (period) {
      if (hour < 1 || hour > 12) return -1;
      if (period === 'PM' && hour !== 12) hour += 12;
      if (period === 'AM' && hour === 12) hour = 0;
    } else if (hour > 23) {
      return -1;
    }
    return hour * 60 + minute;
  }

  match = /^(\d{1,2})\s*([AP]M)$/i.exec(raw);
  if (!match) return -1;
  let hour = Number.parseInt(match[1], 10);
  if (hour < 1 || hour > 12) return -1;
  const period = match[2].toUpperCase();
  if (period === 'PM' && hour !== 12) hour += 12;
  if (period === 'AM' && hour === 12) hour = 0;
  return hour * 60;
}

/**
 * Poker rooms do run real morning tournaments. The former blanket 10 AM floor
 * hid those events together with midnight/CSS/promotion parser artifacts.
 *
 * A scraped 8:00-9:59 AM row is servable only when it came from PokerAtlas's
 * room-specific schedule parser and carries every durable evidence field that
 * parser writes. `scraped_inferred`, bare-meridiem, generic venue-page, missing
 * hash/batch, future-dated, and sub-8 AM rows continue to fail closed. This is
 * deliberately narrower than trusting the time or venue name by itself.
 */
export function hasVerifiedMorningScheduleEvidence(row, nowMs = Date.now()) {
  const minutes = parseDailyTournamentStartMinutes(row?.start_time);
  if (minutes < DAILY_VERIFIED_MORNING_FLOOR_MINUTES
    || minutes >= DAILY_SCRAPED_TIME_FLOOR_MINUTES
    || !/AM\s*$/i.test(String(row?.start_time || ''))) {
    return false;
  }
  if (row?.data_quality !== 'scraped_verified') return false;
  if (row?.scrape_source !== 'pokeratlas') return false;
  if (!isSafeScrapedTournamentText(row?.venue_name)
    || !isSafeScrapedTournamentText(row?.tournament_name)) {
    return false;
  }

  let source;
  try {
    source = new URL(String(row?.source_url || ''));
  } catch (_) {
    return false;
  }
  const sourceHost = source.hostname.toLowerCase().replace(/^www\./, '');
  if (source.protocol !== 'https:'
    || sourceHost !== 'pokeratlas.com'
    || source.username
    || source.password
    || source.port
    || !POKERATLAS_SCHEDULE_PATH_RE.test(source.pathname)) {
    return false;
  }

  const hash = String(row?.scrape_html_hash || '');
  if (!SCRAPE_HASH_RE.test(hash) || /^0+$/.test(hash)) return false;
  if (!SCRAPE_BATCH_UUID_RE.test(String(row?.scrape_batch_id || ''))) return false;

  // The source read and its row-level verification must both be real and not
  // future-dated. Checking only `last_scraped || scrape_timestamp` allowed an
  // older last_scraped value to mask a future scrape_timestamp.
  const scrapeTimestampMs = row?.scrape_timestamp
    ? Date.parse(row.scrape_timestamp)
    : Number.NaN;
  const lastScrapedMs = row?.last_scraped
    ? Date.parse(row.last_scraped)
    : scrapeTimestampMs;
  if (!Number.isFinite(scrapeTimestampMs)
    || !Number.isFinite(lastScrapedMs)
    || scrapeTimestampMs > nowMs
    || lastScrapedMs > nowMs) {
    return false;
  }

  const buyIn = Number(row?.buy_in);
  return Number.isInteger(buyIn) && buyIn >= 5 && buyIn <= 100000;
}

/**
 * Apply the source-aware time contract to scraped casino schedule rows.
 * Missing/TBD remains an honest unknown. A non-empty malformed value is not.
 */
export function isServableDailyTournamentStartTime(row, nowMs = Date.now()) {
  const raw = String(row?.start_time || '').trim();
  if (!raw || /^(?:tbd|unknown|to be announced)$/i.test(raw)) return true;
  const minutes = parseDailyTournamentStartMinutes(raw);
  if (minutes < 0) return false;
  if (minutes >= DAILY_SCRAPED_TIME_FLOOR_MINUTES) return true;
  return hasVerifiedMorningScheduleEvidence(row, nowMs);
}

/**
 * Convert a stored 24-hour time to the public display format. Missing,
 * malformed, or out-of-range values remain unknown rather than acquiring a
 * plausible-looking default time.
 */
export function formatStoredTournamentStartTime(value) {
  if (typeof value !== 'string') return null;
  const match = /^(\d{1,2}):([0-5]\d)(?::[0-5]\d)?$/.exec(value.trim());
  if (!match) return null;

  const hour = Number.parseInt(match[1], 10);
  const minute = Number.parseInt(match[2], 10);
  if (hour < 0 || hour > 23) return null;

  const period = hour >= 12 ? 'PM' : 'AM';
  const displayHour = hour === 0 ? 12 : hour > 12 ? hour - 12 : hour;
  return `${displayHour}:${String(minute).padStart(2, '0')} ${period}`;
}

/**
 * Public Home Games share the daily endpoint with casino schedules but have a
 * synthetic venue identity. Keep every supplied discovery filter binding the
 * same way it does for casino rows so unrelated games can never leak into a
 * venue-specific response.
 */
export function matchesHomeGameTournamentFilters(homeGame, {
  venueId = null,
  venue = null,
  gameType = null,
  minBuyin = null,
  maxBuyin = null,
  targetDate = null,
} = {}) {
  const group = homeGame?.group || {};
  const syntheticVenueId = `home_game_${group.id || homeGame?.id || ''}`;
  const requestedVenueId = String(venueId || '').trim();
  if (requestedVenueId && syntheticVenueId !== requestedVenueId) return false;

  const requestedVenue = String(venue || '').trim().toLowerCase();
  const groupName = decodeScrapedTournamentText(group.name || '').toLowerCase();
  if (requestedVenue && !groupName.includes(requestedVenue)) return false;

  const requestedGame = String(gameType || '').trim().toLowerCase();
  const homeGameType = String(homeGame?.game_type || '').trim().toLowerCase();
  if (requestedGame && !homeGameType.includes(requestedGame)) return false;

  const minimum = minBuyin === null || minBuyin === '' ? null : Number(minBuyin);
  const maximum = maxBuyin === null || maxBuyin === '' ? null : Number(maxBuyin);
  const hasBuyIn = homeGame?.buyin_min !== null
    && homeGame?.buyin_min !== undefined
    && homeGame?.buyin_min !== ''
    && Number.isFinite(Number(homeGame.buyin_min));
  if ((Number.isFinite(minimum) || Number.isFinite(maximum)) && !hasBuyIn) return false;
  const buyIn = hasBuyIn ? Number(homeGame.buyin_min) : null;
  if (Number.isFinite(minimum) && buyIn < minimum) return false;
  if (Number.isFinite(maximum) && buyIn > maximum) return false;

  if (targetDate && String(homeGame?.scheduled_date || '').slice(0, 10) !== targetDate) {
    return false;
  }
  return true;
}

/**
 * A weekday alone never establishes an occurrence. Dated recurring
 * records also expire so a template cannot remain current
 * forever. Unknown or invalid verification timestamps therefore fail closed.
 */
export function isRecurringScheduleRow(row) {
  const eventDate = String(row?.event_date || '').slice(0, 10);
  const flags = Array.isArray(row?.flags) ? row.flags : [];
  return row?.is_recurring === true
    || flags.includes('pnm_recurring_projection')
    || !eventDate
    || eventDate === '1970-01-01';
}

export function isServableDailyTournamentRow(
  row,
  nowMs = Date.now(),
  maxRecurringAgeMs = DAILY_RECURRING_MAX_AGE_MS,
) {
  if (!hasPublishedTournamentDate(row)) return false;
  if (!isRecurringScheduleRow(row)) return true;

  const verifiedAt = row?.last_scraped || row?.scrape_timestamp;
  const verifiedMs = verifiedAt ? Date.parse(verifiedAt) : Number.NaN;
  if (!Number.isFinite(verifiedMs) || verifiedMs > nowMs) return false;
  return nowMs - verifiedMs <= maxRecurringAgeMs;
}

export function isValidIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function isValidIsoMonth(value) {
  if (!/^\d{4}-\d{2}$/.test(value || '')) return false;
  return isValidIsoDate(`${value}-01`);
}

/**
 * Exhaust a deterministic Supabase query in bounded 1,000-row pages.
 *
 * buildQuery must return a fresh builder with a stable, unique final ordering
 * on every call. Returning partial rows with an error would reintroduce the
 * national sampling bias this helper exists to remove, so callers must treat
 * any error or `truncated` result as degraded/incomplete.
 */
export async function fetchAllRows(
  buildQuery,
  { pageSize = DAILY_TOURNAMENT_PAGE_SIZE, maxRows = DAILY_TOURNAMENT_MAX_ROWS, concurrency = 1 } = {},
) {
  if (typeof buildQuery !== 'function') throw new TypeError('buildQuery must be a function');
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 1000) {
    throw new RangeError('pageSize must be an integer between 1 and 1000');
  }
  if (!Number.isInteger(maxRows) || maxRows < pageSize) {
    throw new RangeError('maxRows must be an integer at least as large as pageSize');
  }

  const waveSize = Number.isInteger(concurrency) && concurrency > 1 ? Math.min(concurrency, 6) : 1;
  const rows = [];
  let pagesFetched = 0;

  if (waveSize === 1) {
    for (let offset = 0; offset < maxRows; offset += pageSize) {
      const upper = Math.min(offset + pageSize, maxRows) - 1;
      const { data, error } = await buildQuery().range(offset, upper);
      pagesFetched += 1;
      if (error) return { rows: [], error, truncated: false, pagesFetched };

      const page = Array.isArray(data) ? data : [];
      rows.push(...page);
      if (page.length < upper - offset + 1) {
        return { rows, error: null, truncated: false, pagesFetched };
      }
    }
    return { rows, error: null, truncated: true, pagesFetched };
  }

  for (let baseOffset = 0; baseOffset < maxRows; baseOffset += pageSize * waveSize) {
    const waveRanges = [];
    for (let i = 0; i < waveSize; i += 1) {
      const offset = baseOffset + i * pageSize;
      if (offset >= maxRows) break;
      const upper = Math.min(offset + pageSize, maxRows) - 1;
      waveRanges.push({ offset, upper, expected: upper - offset + 1 });
    }
    const results = await Promise.all(
      waveRanges.map(({ offset, upper }) => buildQuery().range(offset, upper)),
    );
    pagesFetched += results.length;

    for (let i = 0; i < results.length; i += 1) {
      const { data, error } = results[i] || {};
      if (error) return { rows: [], error, truncated: false, pagesFetched };
      const page = Array.isArray(data) ? data : [];
      rows.push(...page);
      if (page.length < waveRanges[i].expected) {
        return { rows, error: null, truncated: false, pagesFetched };
      }
    }
  }

  return { rows, error: null, truncated: true, pagesFetched };
}

// Kept as a named compatibility wrapper for the daily-tournaments endpoint and
// its contract tests. The calendar also uses the generic helper for venues,
// series, tours, and public Home Games so none of its sources silently sample.
export function fetchAllDailyTournamentRows(buildQuery, options) {
  return fetchAllRows(buildQuery, options);
}

export function combineDailyTournamentQueryResults(cohorts) {
  const entries = Object.entries(cohorts || {});
  const failedCohorts = entries
    .filter(([_name, result]) => result?.error || result?.truncated)
    .map(([name]) => name);
  return {
    rows: failedCohorts.length > 0
      ? []
      : entries.flatMap(([_name, result]) => result?.rows || []),
    error: entries.find(([_name, result]) => result?.error)?.[1]?.error || null,
    truncated: entries.some(([_name, result]) => result?.truncated),
    pagesFetched: entries.reduce(
      (total, [_name, result]) => total + Number(result?.pagesFetched || 0),
      0,
    ),
    readErrorCount: failedCohorts.length,
    failedCohorts,
  };
}

export function normalizeTournamentGame(value) {
  const game = String(value || 'nlh').toLowerCase().trim();
  if (/\b(nlh|no\s*limit|hold[ '\u2019]?em)\b/.test(game)) return 'nlh';
  if (/\b(plo|omaha)\b/.test(game)) return 'omaha';
  if (/\b(mixed|horse)\b/.test(game)) return 'mixed';
  return game.replace(/\s+/g, ' ');
}

/** A recurring row and a one-off row on another day are not duplicates. */
export function dailyTournamentDedupKey(tournament) {
  const venue = tournament?.venue_id != null
    ? String(tournament.venue_id)
    : String(tournament?.venue_name || '').toLowerCase().trim();
  const dateIdentity = tournament?.event_date && String(tournament.event_date).slice(0, 10) !== '1970-01-01'
    ? String(tournament.event_date).slice(0, 10)
    : String(tournament?.day_of_week || '').toLowerCase().trim();
  const name = String(tournament?.tournament_name || '').toLowerCase().trim().replace(/\s+/g, ' ');
  const start = String(tournament?.start_time || '').toLowerCase().trim();
  const buyIn = Number(tournament?.buy_in || 0);
  return [venue, dateIdentity, start, normalizeTournamentGame(tournament?.game_type || name), buyIn, name].join('|');
}

/** Public profiles must qualify the same source rows as daily discovery. */
export function qualifyVenueTournamentRows(rows, nowMs = Date.now(), venueDay = null) {
  // Daily discovery and directory previews use the Eastern business day.
  // UTC midnight must not retire an event while that day is still in progress.
  const dateParts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date(nowMs));
  const part = type => dateParts.find(value => value.type === type).value;
  const today = `${part('year')}-${part('month')}-${part('day')}`;
  return (rows || []).flatMap(row => {
    const name = plainTournamentName(row?.tournament_name);
    if (!name || !['scraped_verified', 'scraped_inferred', 'manual_research'].includes(row?.data_quality)
      || row?.is_active === false || row?.is_suppressed === true
      || !isServableDailyTournamentRow(row, nowMs)
      || !isServableDailyTournamentStartTime(row, nowMs)) return [];
    const eventDate = String(row.event_date || '').slice(0, 10);
    if (eventDate < (venueDay?.(row) || today)) return [];
    return [{ ...row, tournament_name: name }];
  });
}

/** Shared SSR/API shape prevents stale rows returning during hydration. */
export function groupVenueDailyTournamentRows(rows, nowMs = Date.now()) {
  const qualified = qualifyVenueTournamentRows(rows, nowMs);
  const seen = new Set();
  const schedules = [];
  for (const row of qualified) {
    const key = dailyTournamentDedupKey(row);
    if (seen.has(key)) continue;
    seen.add(key);
    const schedule = {};
    for (const field of ['id', 'start_time', 'tournament_name', 'buy_in', 'rebuy_addon',
      'starting_stack', 'blind_levels', 'level_duration_minutes', 'late_registration',
      'structure_sheet_url', 'bounty_amount', 'number_of_levels', 'max_entries',
      'game_type', 'format', 'guaranteed', 'event_date']) {
      schedule[field] = row[field] ?? null;
    }
    schedule.day_of_week = String(row.event_date).slice(0, 10);
    schedules.push(schedule);
  }
  return schedules.length ? [{ source_url: qualified[0].source_url || null, schedules }] : [];
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const USUAL_WINDOW_DAYS = 35;
const USUAL_LATEST_DAYS = 14;
const USUAL_MIN_WEEKS = 3;
const USUAL_STATED_DAYS = 90;
const DAY_MS = 86400000;

/**
 * What a room usually runs each week, for a room with no confirmed date ahead.
 * Never a date, and never mixed into a dated schedule. Two sources only:
 *   - what its own published calendar showed on at least three of the last five
 *     weeks, on the same weekday at the same time, most recently within 14 days;
 *   - a weekly schedule the room states on its own website, read by a person
 *     within 90 days (venue_tournament_schedules).
 */
export function usualWeeklyTournaments({ past = [], stated = [], today }) {
  const day = (iso) => Date.parse(`${String(iso || '').slice(0, 10)}T00:00:00Z`);
  const now = day(today);
  if (!Number.isFinite(now)) return [];
  const usual = new Map();
  const slot = (dow, minutes) => `${dow}|${minutes}`;
  for (const row of stated) {
    const [hour, minute] = String(row?.start_time || '').split(':').map(Number);
    const start = formatStoredTournamentStartTime(String(row?.start_time || ''));
    const name = decodeScrapedTournamentText(row?.name);
    const age = (now - day(row?.updated_at)) / DAY_MS;
    if (!start || !name || row?.is_recurring !== true || !/^https?:\/\//.test(row?.source || '') || !(age >= -1 && age <= USUAL_STATED_DAYS)) continue;
    // Stored as 0 (Sunday) to 6 (Saturday).
    for (const dow of row.days_of_week || []) {
      if (!WEEKDAYS[dow]) continue;
      usual.set(slot(dow, hour * 60 + minute), { dow, minutes: hour * 60 + minute, day: WEEKDAYS[dow], start_time: start, name,
        buy_in: Number.isInteger(row.total_buyin) ? row.total_buyin : null, weeks_seen: null, checked: String(row.updated_at).slice(0, 10) });
    }
  }
  const seen = new Map();
  for (const row of past) {
    const at = day(row?.event_date);
    const minutes = parseDailyTournamentStartMinutes(row?.start_time);
    const name = plainTournamentName(row?.tournament_name);
    const flags = Array.isArray(row?.flags) ? row.flags : [];
    if (!(at < now && now - at <= USUAL_WINDOW_DAYS * DAY_MS) || minutes < 0 || !name || row.is_suppressed === true
      || !flags.includes('pa_calendar') || flags.includes('pnm_recurring_projection')) continue;
    const key = slot(new Date(at).getUTCDay(), minutes);
    if (!seen.has(key)) seen.set(key, { minutes, dates: new Set(), rows: [] });
    seen.get(key).dates.add(at);
    seen.get(key).rows.push({ at, name, buyIn: Number(row.buy_in) });
  }
  for (const [key, { minutes, dates, rows }] of seen) {
    const latest = Math.max(...dates);
    if (usual.has(key) || dates.size < USUAL_MIN_WEEKS || now - latest > USUAL_LATEST_DAYS * DAY_MS) continue;
    const names = new Set(rows.map((row) => row.name));
    const prices = new Set(rows.map((row) => row.buyIn));
    const dow = Number(key.split('|')[0]);
    usual.set(key, { dow, minutes, day: WEEKDAYS[dow],
      start_time: formatStoredTournamentStartTime(`${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`),
      // A name or price that changed from week to week is not the usual one.
      name: names.size === 1 ? rows[0].name : 'Tournament',
      buy_in: prices.size === 1 && rows[0].buyIn > 0 ? rows[0].buyIn : null,
      weeks_seen: dates.size, checked: null });
  }
  return [...usual.values()].sort((a, b) => a.dow - b.dow || a.minutes - b.minutes)
    .map(({ dow: _dow, minutes: _minutes, ...row }) => row);
}

/** Shared by the room page and /api/poker/venues so hydration cannot change it. */
export async function readUsualWeeklyTournaments(client, venue, confirmedCount, nowMs = Date.now()) {
  const id = Number(venue?.id);
  if (!Number.isInteger(id) || id < 1 || confirmedCount > 0 || /temporarily closed/i.test(venue?.hours || '')) return [];
  let today;
  try {
    today = new Intl.DateTimeFormat('en-CA', { timeZone: venue.timezone || 'America/Chicago' }).format(new Date(nowMs));
  } catch { return []; }
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - USUAL_WINDOW_DAYS * DAY_MS).toISOString().slice(0, 10);
  const [past, stated] = await Promise.all([
    client.from('venue_daily_tournaments').select('event_date,start_time,tournament_name,buy_in,flags,is_suppressed')
      .eq('venue_id', id).gte('event_date', from).lt('event_date', today).order('event_date').limit(500),
    client.from('venue_tournament_schedules').select('name,days_of_week,start_time,total_buyin,is_recurring,source,updated_at')
      .eq('venue_id', id).eq('is_recurring', true).limit(50),
  ]);
  if (past.error || stated.error) return [];
  return usualWeeklyTournaments({ past: past.data || [], stated: stated.data || [], today });
}

/** Complete, stably ordered profile/preview source read, never a partial success. */
export async function readVenueTournamentRows(client, venueIds, options) {
  const ids = (Array.isArray(venueIds) ? venueIds : [venueIds]).filter((v) => v != null && v !== '');
  if (ids.length === 0) return { rows: [], error: null, truncated: false };
  const CHUNK_SIZE = 150;
  if (ids.length <= CHUNK_SIZE) {
    const result = await fetchAllRows(() => client.from('venue_daily_tournaments')
      .select('*').in('venue_id', ids).eq('is_active', true)
      .in('data_quality', ['scraped_verified', 'scraped_inferred', 'manual_research'])
      .or('is_suppressed.is.null,is_suppressed.eq.false')
      .order('id', { ascending: true }), options);
    return result.error || result.truncated ? { ...result, rows: [] } : result;
  }
  const allRows = [];
  for (let i = 0; i < ids.length; i += CHUNK_SIZE) {
    const chunk = ids.slice(i, i + CHUNK_SIZE);
    const result = await fetchAllRows(() => client.from('venue_daily_tournaments')
      .select('*').in('venue_id', chunk).eq('is_active', true)
      .in('data_quality', ['scraped_verified', 'scraped_inferred', 'manual_research'])
      .or('is_suppressed.is.null,is_suppressed.eq.false')
      .order('id', { ascending: true }), options);
    if (result.error || result.truncated) return { ...result, rows: [] };
    allRows.push(...(result.rows || []));
  }
  return { rows: allRows, error: null, truncated: false };
}

/**
 * Health is output-aware: a fresh heartbeat cannot make a failed/empty write
 * healthy. `valid_empty`, `progress`, and `maintenance` are the explicit
 * zero-output success states. Progress means a durable sweep checkpoint moved
 * forward; maintenance means a durable cleanup/coverage check completed.
 */
export function classifyScraperHealth({
  heartbeat,
  heartbeatStaleMinutes,
  dataStaleMinutes,
  healthyMinutes,
  deadMinutes,
  dataHealthyMinutes = healthyMinutes,
  dataDeadMinutes = deadMinutes,
}) {
  if (!heartbeat || heartbeatStaleMinutes == null) {
    return { status: 'unknown', reason: 'No readable persisted scraper metric.' };
  }
  if (!Number.isFinite(Number(heartbeatStaleMinutes)) || Number(heartbeatStaleMinutes) < 0) {
    return { status: 'warning', reason: 'Latest persisted scraper metric has an invalid or future timestamp.' };
  }
  if (dataStaleMinutes != null
    && (!Number.isFinite(Number(dataStaleMinutes)) || Number(dataStaleMinutes) < 0)) {
    return { status: 'warning', reason: 'Latest persisted source row has an invalid or future timestamp.' };
  }

  if (heartbeatStaleMinutes > deadMinutes) {
    return { status: 'dead', reason: `Last persisted metric is ${heartbeatStaleMinutes} minutes old.` };
  }
  if (heartbeatStaleMinutes > healthyMinutes) {
    return { status: 'warning', reason: `Last persisted metric is ${heartbeatStaleMinutes} minutes old.` };
  }

  const runStatus = heartbeat.run_status || 'legacy';
  const metricOutcome = classifyScraperMetricOutcome(heartbeat);
  const saved = Number(heartbeat.records_saved || 0);
  const attempted = Number(heartbeat.records_attempted || 0);
  const rejected = Number(heartbeat.records_rejected || 0);
  const isHealthyZeroWrite = ['valid_empty', 'progress', 'maintenance'].includes(runStatus);
  if (runStatus !== 'legacy' && (!metricOutcome.consistent || metricOutcome.status === 'legacy')) {
    return {
      status: metricOutcome.status === 'failed' ? 'dead' : 'warning',
      reason: metricOutcome.reason || 'Latest metric has an unsupported run status.',
    };
  }
  if (metricOutcome.status === 'failed') {
    return { status: 'dead', reason: heartbeat.status_reason || metricOutcome.reason || 'Latest run failed.' };
  }
  if (metricOutcome.status === 'partial' || Number(heartbeat.errors || 0) > 0) {
    return { status: 'warning', reason: heartbeat.status_reason || 'Latest run persisted only partial output.' };
  }
  if (runStatus === 'success' && (rejected > 0
    || (heartbeat.records_attempted != null && attempted !== saved))) {
    return {
      status: 'warning',
      reason: heartbeat.status_reason || 'Latest run did not confirm every attempted row.',
    };
  }
  if (isHealthyZeroWrite && (saved > 0 || attempted > 0 || rejected > 0)) {
    return {
      status: 'warning',
      reason: `Invalid ${runStatus} metric reported write activity.`,
    };
  }
  if (saved <= 0 && !isHealthyZeroWrite) {
    return { status: 'warning', reason: 'Latest run persisted zero rows without an explicit valid-empty result.' };
  }

  if (!isHealthyZeroWrite && dataStaleMinutes != null) {
    if (dataStaleMinutes > dataDeadMinutes) {
      return { status: 'dead', reason: `Latest persisted source row is ${dataStaleMinutes} minutes old.` };
    }
    if (dataStaleMinutes > dataHealthyMinutes) {
      return { status: 'warning', reason: `Latest persisted source row is ${dataStaleMinutes} minutes old.` };
    }
  }

  const parsedReason = parseScraperStatusReason(heartbeat.status_reason);
  if (parsedReason.fullSweepOverdueHours > 0) {
    return {
      status: 'warning',
      reason: `Full National Sweep Overdue (${parsedReason.fullSweepOverdueHours}h Since Last Complete Pass)`,
    };
  }

  return {
    status: 'healthy',
    reason: isHealthyZeroWrite
      ? (heartbeat.status_reason || 'Source explicitly confirmed healthy zero-write progress.')
      : null,
  };
}

/**
 * Normalize a tournament guarantee value so legacy buy-in echoes (e.g. buy_in=60,
 * guaranteed=60 on "$1K Gtd. NLH") are repaired into the stated prize pool.
 */
export function normalizeTournamentGuarantee(guaranteed, buyIn, tournamentName = '') {
  const bi = Number(buyIn);
  const rawGtd = Number(guaranteed);
  const name = String(tournamentName || '');

  let parsedNameGtd = null;
  const kmMatch = name.match(/\$\s*(\d+(?:\.\d+)?)\s*([KkMm])\s*\.?\s*(?:GTD|Guaranteed|Guarantee)\b/i);
  if (kmMatch) {
    const mult = kmMatch[2].toLowerCase() === 'm' ? 1_000_000 : 1_000;
    parsedNameGtd = Math.round(Number.parseFloat(kmMatch[1]) * mult);
  } else {
    const numMatch = name.match(/\$\s*(\d{1,3}(?:,\d{3})+|\d{3,8})\s*\.?\s*(?:GTD|Guaranteed|Guarantee)\b/i);
    if (numMatch) {
      parsedNameGtd = Number.parseInt(numMatch[1].replace(/,/g, ''), 10);
    }
  }

  let effective = Number.isFinite(rawGtd) && rawGtd >= 100 ? Math.round(rawGtd) : null;
  if (parsedNameGtd && parsedNameGtd >= 100 && parsedNameGtd <= 50_000_000) {
    if (effective === null || (Number.isFinite(bi) && effective === bi && effective < parsedNameGtd)) {
      effective = parsedNameGtd;
    }
  } else if (
    effective !== null
    && Number.isFinite(bi)
    && effective === bi
    && effective < 500
  ) {
    effective = null;
  }
  return effective;
}

/**
 * Parse a tournament entry fee percentage from buy-in + name/fee string
 * (e.g. "$120+$30" -> 20%, "$350+$50" -> 12.5%). Returns null when fee is
 * not explicitly published so callers never invent rake estimates.
 */
export function parseTournamentFeePct(buyIn, tournamentName = '') {
  const name = String(tournamentName || '');
  const split = name.match(/\$\s*(\d{1,5})\s*\+\s*\$?\s*(\d{1,4})(?:\s*\+\s*\$?\s*(\d{1,4}))?/);
  if (split) {
    const prize = Number.parseInt(split[1], 10);
    const fee = Number.parseInt(split[2], 10) + (split[3] ? Number.parseInt(split[3], 10) : 0);
    const total = prize + fee;
    if (total > 0 && fee > 0 && fee < total) {
      return Math.round((fee / total) * 1000) / 10;
    }
  }
  return null;
}

/**
 * Classify tournament structure pace from blind level duration, starting stack,
 * and explicit title/format tokens (Turbo, Hyper-Turbo, Deepstack) without
 * fabricating speeds for unmarked rows.
 */
export function classifyTournamentStructureSpeed(startingStack, levelMinutes, nameOrFormat = '') {
  const mins = Number(levelMinutes);
  const stack = Number(startingStack);
  if (Number.isFinite(mins) && mins > 0) {
    if (mins <= 12) return 'Hyper-Turbo';
    if (mins <= 15) return 'Turbo';
    if (mins >= 30 && (!Number.isFinite(stack) || stack >= 20000)) return 'Deepstack';
    return 'Standard';
  }
  const text = String(nameOrFormat || '').toLowerCase();
  if (/\bhyper[\s-]?turbo\b|\bhyper\b/.test(text)) return 'Hyper-Turbo';
  if (/\bturbo\b/.test(text)) return 'Turbo';
  if (/\b(?:deep\s*stack|deepstack|mega\s*stack|super\s*stack|monster\s*stack)\b/.test(text)) return 'Deepstack';
  if (Number.isFinite(stack) && stack >= 30000) return 'Deepstack';
  return null;
}

/**
 * Compute lightweight decision-intelligence fields and strip internal scraper
 * columns from a public daily-tournament API row (including nested flights[]).
 */
export function sanitizePublicTournamentRow(row) {
  if (!row || typeof row !== 'object') return row;
  const {
    scrape_html_hash: _h,
    scrape_batch_id: _b,
    scrape_timestamp: _ts,
    scrape_source: _ss,
    human_verified: _hv,
    data_quality: _dq,
    ...publicRow
  } = row;
  publicRow.guaranteed = normalizeTournamentGuarantee(
    publicRow.guaranteed,
    publicRow.buy_in,
    publicRow.tournament_name,
  );
  if (Array.isArray(publicRow.flights)) {
    publicRow.flights = publicRow.flights.map((f) => sanitizePublicTournamentRow(f));
  }
  const bi = Number(publicRow.buy_in);
  const gtd = Number(publicRow.guaranteed);
  const entriesToCover = Number.isFinite(bi) && bi > 0 && Number.isFinite(gtd) && gtd > 0
    ? Math.ceil(gtd / bi)
    : null;
  const feePct = parseTournamentFeePct(bi, publicRow.tournament_name);
  const structureSpeed = classifyTournamentStructureSpeed(
    publicRow.starting_stack,
    publicRow.level_duration_minutes,
    `${publicRow.tournament_name || ''} ${publicRow.format || ''}`,
  );
  if (entriesToCover !== null) publicRow.entries_to_cover = entriesToCover;
  if (feePct !== null) publicRow.fee_pct = feePct;
  if (structureSpeed !== null) publicRow.structure_speed = structureSpeed;
  return publicRow;
}

/** "1 Tournament At 1 Venue Within 50 Mi": a count cut by distance says so. */
export function scheduleCountLine(tournaments, venues, miles = null) {
  const some = (count, word) => `${Number(count) || 0} ${word}${Number(count) === 1 ? '' : 's'}`;
  return `${some(tournaments, 'Tournament')} At ${some(venues, 'Venue')}${miles ? ` Within ${miles} Mi` : ''}`;
}
