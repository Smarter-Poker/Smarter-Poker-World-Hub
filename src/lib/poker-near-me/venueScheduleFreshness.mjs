/**
 * How current a venue's tournament schedule is, and how the public venue page
 * must say so.
 *
 * Why this exists (2026-11-28): /hub/venues/1828 (Lodge Austin) showed
 * "Data Last Updated: Aug 14, 2026" above "Tournament Schedule Data Is Being
 * Collected For This Venue". Both were untrue. The badge read the legacy
 * `poker_venues.last_scraped` column, which the current collector
 * (scripts/tournament-schedule-daemon.py) never writes; and the empty state
 * implied a collection in progress while PokerAtlas had been saying every day
 * that the room "does not currently run any poker tournaments".
 *
 * The collector's own record of a successful read is
 * `schedule_last_scraped_at`, with `scrape_status = 'no_tournaments'` when the
 * source explicitly listed nothing. This module turns those, plus the
 * qualified schedule rows, into one public-safe summary so the server render
 * and the API (which the page revalidates against) say the same thing.
 */

import { formatLastChecked, LAST_CHECKED_PREFIX } from './venueLastChecked.mjs';

export const SCHEDULE_STALE_AFTER_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

function validPastMs(value, nowMs) {
  if (!value) return null;
  const ms = Date.parse(String(value));
  if (!Number.isFinite(ms) || ms > nowMs + 5 * 60 * 1000) return null;
  return ms;
}

/**
 * @param {object} venue    poker_venues row (schedule_last_scraped_at, scrape_status)
 * @param {object[]} qualifiedRows rows already passed through qualifyVenueTournamentRows
 * @returns {{status: 'current'|'stale'|'verified_empty'|'stale_empty'|'not_current'|'unknown',
 *            verified_at: string|null, stale_after_days: number}}
 */
export function describeVenueScheduleFreshness(venue, qualifiedRows, nowMs = Date.now()) {
  const rows = Array.isArray(qualifiedRows) ? qualifiedRows : [];
  const venueReadMs = validPastMs(venue?.schedule_last_scraped_at, nowMs);
  let verifiedMs = venueReadMs;
  for (const row of rows) {
    const rowMs = validPastMs(row?.last_scraped || row?.scrape_timestamp, nowMs);
    if (rowMs !== null && (verifiedMs === null || rowMs > verifiedMs)) verifiedMs = rowMs;
  }
  const verified_at = verifiedMs === null ? null : new Date(verifiedMs).toISOString();
  const fresh = verifiedMs !== null && nowMs - verifiedMs <= SCHEDULE_STALE_AFTER_DAYS * DAY_MS;
  const base = { verified_at, stale_after_days: SCHEDULE_STALE_AFTER_DAYS };

  if (rows.length > 0) return { ...base, status: fresh ? 'current' : 'stale' };
  if (verifiedMs === null) return { ...base, status: 'unknown' };
  if (venue?.scrape_status === 'no_tournaments') {
    return { ...base, status: fresh ? 'verified_empty' : 'stale_empty' };
  }
  // The last good read had rows; none of them qualify any more and no newer
  // read has confirmed anything.
  return { ...base, status: 'not_current' };
}

/**
 * Title Case copy for the badge and the empty state. `badge` is null when
 * there is no verified read to cite.
 */
export function venueScheduleFreshnessCopy(freshness, { readError = false, timeZone = 'America/New_York', nowMs = Date.now() } = {}) {
  const status = freshness?.status || 'unknown';
  // One stamp for every venue page block (venueLastChecked.mjs), in the
  // venue's own zone. Server and browser renders produce the same text.
  const date = formatLastChecked(freshness?.verified_at, { timeZone, nowMs });
  const isStale = status === 'stale' || status === 'stale_empty' || status === 'not_current';

  let badge = null;
  if (date) {
    badge = isStale
      ? `${LAST_CHECKED_PREFIX} ${date} · May Be Out Of Date`
      : `${LAST_CHECKED_PREFIX} ${date}`;
  }

  let emptyMessage;
  if (readError) emptyMessage = 'Tournament Schedule Could Not Be Loaded. Please Try Again.';
  else if (status === 'verified_empty') emptyMessage = 'No Tournaments Are Currently Listed For This Venue.';
  else if (status === 'stale_empty' || status === 'not_current') emptyMessage = 'No Current Tournament Schedule Is Available For This Venue.';
  else emptyMessage = 'No Tournament Schedule Is Available For This Venue Yet.';

  return { badge, emptyMessage, isStale };
}

const PROOF_DAYS = 14;
/**
 * What we can honestly say about whether this room is open for poker. Only three things
 * count: somebody at the room runs its page, a person checked it, or its own schedule was
 * read in the last two weeks. An edit to our record is not a check (2026-12-31: 117 rooms
 * nobody had confirmed showed the day the row was last saved, as if it were one).
 */
export function roomProof(venue, nowMs = Date.now()) {
  const day = (iso) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/Chicago' });
  const past = (iso) => { const ms = Date.parse(iso || ''); return ms > 0 && ms <= nowMs + 86400000 ? ms : null; };
  if (venue?.is_claimed === true || venue?.commander_enabled === true) return { confirmed: true, label: 'Kept Up To Date By The Room' };
  if (venue?.website_health_status === 'permanently_closed') return { confirmed: false, label: 'Its Website Mentions A Closing. Call Before You Go.' };
  const read = venue?.schedule_freshness?.status === 'current' ? past(venue.schedule_freshness.verified_at) : null;
  const checked = past(venue?.last_verified_at);
  if (read && nowMs - read <= PROOF_DAYS * 86400000 && read >= (checked || 0)) return { confirmed: true, label: `Schedule Read ${day(read)}` };
  if (checked) return { confirmed: true, label: `Checked ${day(checked)}` };
  return { confirmed: false, label: 'Not Confirmed Yet. Call Before You Go.' };
}
