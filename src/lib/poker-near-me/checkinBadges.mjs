/**
 * CHECK-IN BADGES AND STREAKS, ONE DEFINITION (2026-11-30).
 *
 * The same twelve badges were defined twice, in pages/api/poker/checkins/
 * badges.js and pages/api/poker/profile-aggregate.js, each with a bare emoji
 * as its icon (CLAUDE.md rule 7: bare emoji in source break the SWC build).
 * Both routes read them from here now, and an icon is a plain Unicode symbol
 * that is not an emoji, so the profile page still has a glyph to print.
 *
 * Pure: no imports. Day keys are the UTC date of each check-in, as both
 * routes have always computed them.
 */

const DAY_MS = 86_400_000;

export const CHECKIN_BADGES = Object.freeze([
  { id: 'first_timer', name: 'First Timer', icon: '◉', desc: 'Made your first check-in', tier: 'bronze', metric: 'total', threshold: 1 },
  { id: 'regular', name: 'Regular', icon: '★', desc: '10 total check-ins', tier: 'silver', metric: 'total', threshold: 10 },
  { id: 'veteran', name: 'Veteran', icon: '✦', desc: '50 total check-ins', tier: 'gold', metric: 'total', threshold: 50 },
  { id: 'legend', name: 'Legend', icon: '♛', desc: '100 total check-ins', tier: 'platinum', metric: 'total', threshold: 100 },
  { id: 'loyal', name: 'Loyal Regular', icon: '⌂', desc: '10+ check-ins at one venue', tier: 'silver', metric: 'one_venue', threshold: 10 },
  { id: 'vip', name: 'VIP Status', icon: '◆', desc: '25+ check-ins at one venue', tier: 'gold', metric: 'one_venue', threshold: 25 },
  { id: 'explorer', name: 'Explorer', icon: '⌖', desc: 'Checked in at 5+ venues', tier: 'silver', metric: 'venues', threshold: 5 },
  { id: 'globetrotter', name: 'Globetrotter', icon: '◎', desc: 'Checked in at 20+ venues', tier: 'gold', metric: 'venues', threshold: 20 },
  { id: 'road_warrior', name: 'Road Warrior', icon: '➤', desc: 'Checked in across 3+ states', tier: 'silver', metric: 'states', threshold: 3 },
  { id: 'national', name: 'National Circuit', icon: '⚑', desc: 'Checked in across 10+ states', tier: 'gold', metric: 'states', threshold: 10 },
  { id: 'streak_master', name: 'Streak Master', icon: '▲', desc: '7-day check-in streak', tier: 'silver', metric: 'streak', threshold: 7 },
  { id: 'iron_will', name: 'Iron Will', icon: '↯', desc: '30-day check-in streak', tier: 'gold', metric: 'streak', threshold: 30 },
].map((badge) => Object.freeze(badge)));

/** The badges the "next badge" progress bar walks through, in order. */
export const NEXT_BADGE_ORDER = Object.freeze([
  'regular', 'veteran', 'legend', 'explorer', 'globetrotter', 'road_warrior', 'streak_master',
]);

const METRIC_KEY = Object.freeze({
  total: 'total',
  one_venue: 'maxAtOneVenue',
  venues: 'uniqueVenues',
  states: 'uniqueStates',
  streak: 'longestStreak',
});

function dayKeys(checkins) {
  const days = new Set();
  for (const checkin of checkins || []) {
    const key = String(checkin?.created_at || '').slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(key)) days.add(key);
  }
  return [...days].sort();
}

function consecutive(a, b) {
  return Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`) === DAY_MS;
}

/**
 * Streak facts from check-in rows ({ created_at }): the current run ending
 * today or yesterday (UTC), the longest run, and the last check-in day.
 */
export function computeCheckinStreak(checkins, nowMs = Date.now()) {
  const days = dayKeys(checkins);
  if (days.length === 0) {
    return { currentStreak: 0, longestStreak: 0, totalCheckins: 0, lastCheckinDate: null };
  }
  let longestStreak = 1;
  let run = 1;
  for (let i = 1; i < days.length; i += 1) {
    run = consecutive(days[i - 1], days[i]) ? run + 1 : 1;
    longestStreak = Math.max(longestStreak, run);
  }
  const today = new Date(nowMs).toISOString().slice(0, 10);
  const yesterday = new Date(nowMs - DAY_MS).toISOString().slice(0, 10);
  const last = days[days.length - 1];
  let currentStreak = 0;
  if (last === today || last === yesterday) {
    currentStreak = 1;
    for (let i = days.length - 1; i > 0 && consecutive(days[i - 1], days[i]); i -= 1) currentStreak += 1;
  }
  return { currentStreak, longestStreak, totalCheckins: (checkins || []).length, lastCheckinDate: last };
}

/**
 * Badges earned from aggregate facts, plus progress toward the next one.
 * `stats` = { total, maxAtOneVenue, uniqueVenues, uniqueStates, longestStreak }.
 */
export function computeCheckinBadges(stats = {}) {
  const value = (metric) => Number(stats[METRIC_KEY[metric]]) || 0;
  const badges = CHECKIN_BADGES
    .filter((badge) => value(badge.metric) >= badge.threshold)
    .map(({ id, name, icon, desc, tier }) => ({ id, name, icon, desc, tier }));
  const earned = new Set(badges.map((badge) => badge.id));
  const next = NEXT_BADGE_ORDER
    .map((id) => CHECKIN_BADGES.find((badge) => badge.id === id))
    .find((badge) => badge && !earned.has(badge.id));
  const nextBadge = next ? {
    id: next.id,
    name: next.name,
    threshold: next.threshold,
    current: value(next.metric),
    metric: next.metric === 'one_venue' ? 'one_venue' : next.metric,
    progress: Math.min(1, value(next.metric) / next.threshold),
  } : null;
  return { badges, nextBadge };
}
