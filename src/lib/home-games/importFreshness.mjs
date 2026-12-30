const DAY = 86400000;
export const AGING_DAYS = 7;

// The date an ad was last seen on its source, in words. An old sighting is
// not proof that a game ended, so it asks for confirmation instead.
export function importFreshness(lastSeen, now = Date.now()) {
  const at = typeof lastSeen === 'string' ? Date.parse(lastSeen) : NaN;
  if (!Number.isFinite(at)) return null;
  const days = Math.max(0, Math.floor((now - at) / DAY));
  const label = !days ? 'Seen In The Last Day' : 'Seen ' + days + (days === 1 ? ' Day' : ' Days') + ' Ago';
  return { label, aging: days >= AGING_DAYS };
}
