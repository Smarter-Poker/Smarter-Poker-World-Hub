/**
 * A Micro Task deadline is only what the partner published.
 *
 * Partners rarely send an expiry timestamp. Many game offers do publish a
 * window in the requirements ("within 30 days", "complete all tasks within
 * 14 days"). That window starts when the player starts the task. Nothing here
 * invents a deadline the partner did not write.
 */

const DAY_MS = 86_400_000;
const WITHIN_RE = /\b(?:within|in|inside)\s+(\d{1,3})\s+days?\b/i;
const COMPLETE_WITHIN_RE = /\b(?:complete|finish|reach|earn).{0,80}?\b(?:within|in)\s+(\d{1,3})\s+days?\b/i;

function wordsOf(offer) {
  return [
    offer?.requirements,
    offer?.description,
    offer?.instructions,
    ...(Array.isArray(offer?.milestones) ? offer.milestones.map((step) => step?.title || step?.description || '') : []),
  ].map((part) => String(part || '')).join(' \n ');
}

/** Days the partner named, or 0 when none were published. */
export function publishedDeadlineDays(offer) {
  const words = wordsOf(offer);
  const match = COMPLETE_WITHIN_RE.exec(words) || WITHIN_RE.exec(words);
  const days = match ? Number(match[1]) : 0;
  return Number.isFinite(days) && days >= 1 && days <= 365 ? days : 0;
}

export function deadlineAtMs(offer, startedAt) {
  const started = Date.parse(startedAt || '');
  const days = publishedDeadlineDays(offer);
  if (!Number.isFinite(started) || days < 1) return null;
  return started + days * DAY_MS;
}

export function timeLeftMs(deadlineAt, now = Date.now()) {
  const at = typeof deadlineAt === 'number' ? deadlineAt : Date.parse(deadlineAt || '');
  if (!Number.isFinite(at)) return null;
  return at - now;
}

/** Player-facing remaining time, or '' when there is no published deadline. */
export function timeLeftWords(deadlineAt, now = Date.now()) {
  const left = timeLeftMs(deadlineAt, now);
  if (left === null) return '';
  if (left <= 0) return 'Deadline Passed';
  const days = Math.floor(left / DAY_MS);
  if (days >= 2) return `${days} Days Left`;
  if (days === 1) return '1 Day Left';
  const hours = Math.max(1, Math.ceil(left / 3_600_000));
  return hours === 1 ? '1 Hour Left' : `${hours} Hours Left`;
}

/** True when a published deadline is still ahead and inside the reminder window. */
export function deadlineReminderDue(deadlineAt, now = Date.now(), windowMs = 36 * 3_600_000) {
  const left = timeLeftMs(deadlineAt, now);
  return left !== null && left > 0 && left <= windowMs;
}
