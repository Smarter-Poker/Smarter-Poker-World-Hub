/**
 * REPORT A PROBLEM ON A VENUE (2026-12-01).
 *
 * A player tells us a listing is wrong: a tournament time, a room that has
 * closed, a bad phone number, address or website, or something else. The
 * report is stored in public.pnm_venue_reports and delivered to the owner
 * through the one existing route every Report A Bug submission takes: a
 * live_help_tickets row marked [BUG], which the zz_bug_report_reaches_owner
 * trigger turns into a Messenger message in the owner's Report A Bug inbox
 * and a phone push (fn_route_bug_report_to_owner). This module builds that
 * ticket's subject and description, so what arrives in the inbox always
 * names the venue, links it, says which field is wrong and carries the
 * player's own words.
 *
 * The route lifts "Page: <url>" out of the "\n\n---\nPage: " footer that
 * fn_submit_bug_report_to_admin writes, so the description ends with the same
 * footer and the inbox shows the venue link as the report's Page.
 *
 * Pure: no imports.
 */

export const VENUE_REPORT_FIELDS = Object.freeze([
  { id: 'time', label: 'Wrong Time' },
  { id: 'hours', label: 'Wrong Hours' },
  { id: 'stakes', label: 'Wrong Stakes' },
  { id: 'closed', label: 'Room Closed' },
  { id: 'phone', label: 'Wrong Phone' },
  { id: 'address', label: 'Wrong Address' },
  { id: 'website', label: 'Wrong Website' },
  { id: 'other', label: 'Something Else' },
]);

export const VENUE_REPORT_DETAILS_MIN = 3;
export const VENUE_REPORT_DETAILS_MAX = 1000;
export const VENUE_REPORT_TOURNAMENT_MAX = 200;
export const SITE_ORIGIN = 'https://smarter.poker';

const FIELD_LABELS = new Map(VENUE_REPORT_FIELDS.map((field) => [field.id, field.label]));

export function venueReportFieldLabel(id) {
  return FIELD_LABELS.get(id) || null;
}

function oneLine(value, max) {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

/**
 * Validates a submitted report body. Returns { ok: true, value } or
 * { ok: false, error } with Title Case copy the sheet can show as is.
 */
export function validateVenueReport(body) {
  const venueId = Number.parseInt(String(body?.venue_id ?? ''), 10);
  if (!Number.isSafeInteger(venueId) || venueId < 1 || String(venueId) !== String(body?.venue_id ?? '').trim()) {
    return { ok: false, error: 'Unknown Venue' };
  }
  const field = typeof body?.field === 'string' ? body.field : '';
  if (!FIELD_LABELS.has(field)) return { ok: false, error: 'Choose What Is Wrong' };
  if (typeof body?.details !== 'string') return { ok: false, error: 'Tell Us What Is Wrong' };
  const details = body.details.replace(/\r\n/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]+/g, ' ').trim();
  if (details.length < VENUE_REPORT_DETAILS_MIN) return { ok: false, error: 'Tell Us What Is Wrong' };
  if (details.length > VENUE_REPORT_DETAILS_MAX) return { ok: false, error: 'Keep It Under 1,000 Characters' };
  const tournament = body?.tournament == null ? '' : oneLine(body.tournament, VENUE_REPORT_TOURNAMENT_MAX);
  return { ok: true, value: { venueId, field, details, tournament: tournament || null } };
}

/**
 * The ticket the owner reads. `venue` is the poker_venues row ({ id, name,
 * city, state }); `reporter` is a public label or null for anonymous.
 */
export function buildVenueReportTicket({ venue, field, details, tournament = null, userAgent = '' }) {
  const label = venueReportFieldLabel(field) || 'Something Else';
  const name = oneLine(venue?.name, 120) || `Venue ${venue?.id}`;
  const place = [oneLine(venue?.city, 60), oneLine(venue?.state, 20)].filter(Boolean).join(', ');
  const link = `${SITE_ORIGIN}/hub/venues/${encodeURIComponent(String(venue?.id))}`;
  const subject = `Poker Near Me: ${label} At ${name}`.slice(0, 200);
  const lines = [
    `Venue: ${name}${place ? ` (${place})` : ''}`,
    `Venue Link: ${link}`,
    `What Is Wrong: ${label}`,
  ];
  if (tournament) lines.push(`Tournament: ${tournament}`);
  lines.push('', 'Player Says:', details);
  const description = `${lines.join('\n')}\n\n---\nPage: ${link}\nUser Agent: ${oneLine(userAgent, 300) || 'unknown'}\nReported: ${new Date().toISOString()}`;
  return { subject, description, link, label };
}
