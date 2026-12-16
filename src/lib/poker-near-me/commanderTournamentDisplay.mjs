/**
 * Pure display & normalization helpers for Club Commander public tournament
 * pages (`clock.js` and `register.js`).
 */

const STATE_TIMEZONE_MAP = {
  AK: 'America/Anchorage',
  AL: 'America/Chicago',
  AR: 'America/Chicago',
  AZ: 'America/Phoenix',
  CA: 'America/Los_Angeles',
  CO: 'America/Denver',
  CT: 'America/New_York',
  DC: 'America/New_York',
  DE: 'America/New_York',
  FL: 'America/New_York',
  GA: 'America/New_York',
  HI: 'Pacific/Honolulu',
  IA: 'America/Chicago',
  ID: 'America/Denver',
  IL: 'America/Chicago',
  IN: 'America/Indiana/Indianapolis',
  KS: 'America/Chicago',
  KY: 'America/New_York',
  LA: 'America/Chicago',
  MA: 'America/New_York',
  MD: 'America/New_York',
  ME: 'America/New_York',
  MI: 'America/Detroit',
  MN: 'America/Chicago',
  MO: 'America/Chicago',
  MS: 'America/Chicago',
  MT: 'America/Denver',
  NC: 'America/New_York',
  ND: 'America/Chicago',
  NE: 'America/Chicago',
  NH: 'America/New_York',
  NJ: 'America/New_York',
  NM: 'America/Denver',
  NV: 'America/Los_Angeles',
  NY: 'America/New_York',
  OH: 'America/New_York',
  OK: 'America/Chicago',
  OR: 'America/Los_Angeles',
  PA: 'America/New_York',
  RI: 'America/New_York',
  SC: 'America/New_York',
  SD: 'America/Chicago',
  TN: 'America/Chicago',
  TX: 'America/Chicago',
  UT: 'America/Denver',
  VA: 'America/New_York',
  VT: 'America/New_York',
  WA: 'America/Los_Angeles',
  WI: 'America/Chicago',
  WV: 'America/New_York',
  WY: 'America/Denver',
};

/**
 * Normalize Commander `clock.currentMessage` (which may be a plain string OR
 * a `{ id, text, type, created_at, expires_at, created_by }` object) into a
 * render-safe string or `null`, preventing React Error #31 crashes.
 */
export function extractClockMessageText(rawMessage) {
  if (!rawMessage) return null;
  if (typeof rawMessage === 'string') {
    const trimmed = rawMessage.trim();
    return trimmed || null;
  }
  if (typeof rawMessage === 'object') {
    const candidate = typeof rawMessage.text === 'string'
      ? rawMessage.text
      : (typeof rawMessage.message === 'string' ? rawMessage.message : null);
    if (!candidate) return null;
    const trimmed = candidate.trim();
    return trimmed || null;
  }
  return null;
}

/**
 * Resolve venue metadata from Commander tournament payloads, which return the
 * joined venue under `poker_venues` (and sometimes `venue` or `venue_name`).
 */
export function resolveTournamentVenue(tournament) {
  if (!tournament || typeof tournament !== 'object') {
    return { id: null, name: null, state: null, timezone: null };
  }
  const venueObj = tournament.poker_venues || tournament.venue || null;
  return {
    id: tournament.venue_id ?? venueObj?.id ?? null,
    name: venueObj?.name || tournament.venue_name || null,
    state: venueObj?.state || tournament.venue_state || null,
    timezone: venueObj?.timezone || tournament.timezone || null,
  };
}

/**
 * Resolve the IANA timezone for a Commander tournament, preferring the venue's
 * explicit `timezone` column and falling back to US state-to-timezone mapping.
 */
export function resolveTournamentTimeZone(tournament) {
  const venue = resolveTournamentVenue(tournament);
  if (typeof venue.timezone === 'string' && venue.timezone.trim()) {
    return venue.timezone.trim();
  }
  if (typeof venue.state === 'string' && venue.state.trim()) {
    const mapped = STATE_TIMEZONE_MAP[venue.state.trim().toUpperCase()];
    if (mapped) return mapped;
  }
  return 'America/Chicago';
}

/**
 * Format a tournament start timestamp in the venue's local timezone with a
 * short timezone label (e.g., PST, CST, EST).
 */
export function formatTournamentStartTime(dateStr, tournament) {
  if (!dateStr || Number.isNaN(Date.parse(dateStr))) return 'TBD';
  const tz = resolveTournamentTimeZone(tournament);
  try {
    return new Date(dateStr).toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: tz,
      timeZoneName: 'short',
    });
  } catch {
    return new Date(dateStr).toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'UTC',
      timeZoneName: 'short',
    });
  }
}

/**
 * Format a tournament's prize pool accurately:
 * - Returns 'TBD' when both actual and guaranteed pools are 0 / absent.
 * - Appends ' GTD' only when displaying the guaranteed pool (not when actual
 *   exceeds the guarantee).
 */
export function formatTournamentPrizePool(tournament) {
  const actual = Number(tournament?.actual_prizepool || 0);
  const gtd = Number(tournament?.guaranteed_pool || tournament?.guaranteed_prizepool || 0);
  const safeActual = Number.isFinite(actual) && actual > 0 ? actual : 0;
  const safeGtd = Number.isFinite(gtd) && gtd > 0 ? gtd : 0;

  if (safeActual > safeGtd) {
    return `$${safeActual.toLocaleString('en-US')}`;
  }
  if (safeGtd > 0) {
    return `$${safeGtd.toLocaleString('en-US')} GTD`;
  }
  if (safeActual > 0) {
    return `$${safeActual.toLocaleString('en-US')}`;
  }
  return 'TBD';
}

/**
 * RFC 5545 §3.1: Content lines MUST NOT exceed 75 octets (UTF-8 bytes).
 * Fold long lines with CRLF + single SPACE without splitting multi-byte chars.
 */
export function foldIcsLine(line) {
  const str = String(line || '');
  if (Buffer.byteLength(str, 'utf8') <= 75) return str;
  const out = [];
  let current = '';
  let currentBytes = 0;
  for (const ch of str) {
    const chBytes = Buffer.byteLength(ch, 'utf8');
    if (currentBytes + chBytes > 75 && current.length > 0) {
      out.push(current);
      current = ` ${ch}`;
      currentBytes = 1 + chBytes;
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }
  if (current.length > 0) out.push(current);
  return out.join('\r\n');
}
