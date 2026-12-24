/**
 * Micro Task streak: the one place that says what a streak is and what it pays.
 * The feed shows these numbers, so a player is never promised a bonus that does
 * not exist.
 *
 * A streak day is an America/Chicago day with at least one partner-paid credit.
 * A screen-out consolation is house money and does not extend a streak.
 */
// Empty until award_diamonds_v2 has catalog rows to pay them from. The header
// names a bonus only when one is listed here.
export const STREAK_BONUSES = Object.freeze([]);

const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' });

export function chicagoDay(ms) {
  return dayFormat.format(new Date(ms));
}

function dayBefore(day) {
  return new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
}

export function computeStreak(ledgerRows = [], now = Date.now()) {
  const days = new Set();
  let earnedTodayCount = 0;
  const today = chicagoDay(now);
  for (const row of Array.isArray(ledgerRows) ? ledgerRows : []) {
    if (String(row?.status || '').trim().toLowerCase() !== 'credited') continue;
    const at = Date.parse(row?.created_at || '');
    if (!Number.isFinite(at)) continue;
    const day = chicagoDay(at);
    days.add(day);
    if (day === today) earnedTodayCount += 1;
  }
  let cursor = days.has(today) ? today : dayBefore(today);
  let currentDays = 0;
  let startDay = '';
  while (days.has(cursor)) {
    currentDays += 1;
    startDay = cursor;
    cursor = dayBefore(cursor);
  }
  const next = STREAK_BONUSES.find((bonus) => bonus.days > currentDays) || null;
  return {
    currentDays,
    startDay,
    earnedTodayCount,
    nextMilestoneDays: next ? next.days : null,
    nextBonusDiamonds: next ? next.diamonds : 0,
  };
}
