/**
 * A HOME GAME'S TABLES SIT ON THE DAYS IT ACTUALLY PLAYS (2026-11-30).
 *
 * The venue page filed every configured home-game table under today's
 * weekday, whatever day it was, and the grid then badged them "Today". The
 * Midway Club plays Monday, Wednesday, Friday and Saturday at 7 PM; on a
 * Sunday its page said all three tables were running today.
 *
 * The days come from the group's typical_day ("monday,wednesday,friday,
 * saturday") and, when that is blank, from its published schedule summary
 * ("Every Monday, Wednesday, Friday & Saturday"). A group that names no day
 * gets no weekday grid at all: a guessed day is worse than none. "Today" is
 * the weekday in the venue's own time zone, not the viewer's.
 */

export const WEEK_DAYS = Object.freeze([
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
]);

const DAY_PATTERNS = WEEK_DAYS.map((day) => [day, new RegExp(`\\b${day.slice(0, 3)}(?:${day.slice(3)})?s?\\b`, 'i')]);

/** Weekday keys named in a typical_day value or a schedule summary, in week order. */
export function homeGameDays(typicalDay, summary) {
  const read = (text) => DAY_PATTERNS
    .filter(([, pattern]) => pattern.test(String(text || '')))
    .map(([day]) => day);
  const fromTypical = read(typicalDay);
  if (fromTypical.length) return fromTypical;
  return read(summary);
}

/** The weekday key of an instant in a time zone; the runtime's own zone when none is usable. */
export function weekdayKeyInZone(now = new Date(), timeZone = null) {
  const instant = now instanceof Date ? now : new Date(now);
  if (timeZone) {
    try {
      const name = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'long' }).format(instant);
      const key = name.toLowerCase();
      if (WEEK_DAYS.includes(key)) return key;
    } catch { /* invalid zone: fall through to the runtime clock */ }
  }
  return WEEK_DAYS[(instant.getDay() + 6) % 7];
}

function displayTime(value) {
  const match = String(value || '').match(/^(\d{1,2}):(\d{2})/);
  if (!match) return String(value || '').trim();
  const hours = Number(match[1]);
  if (hours > 23) return String(value || '').trim();
  const suffix = hours >= 12 ? 'PM' : 'AM';
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${hour12}:${match[2]} ${suffix}`;
}

/**
 * The weekday grid for a home game: each configured table on every day the
 * group plays. Null when the group has no tables or names no day.
 */
export function homeGameWeekSchedule(venue) {
  const tables = Array.isArray(venue?.settings?.tables) ? venue.settings.tables : [];
  if (!tables.length) return null;
  const days = homeGameDays(venue?.typical_day, venue?.settings?.schedule_summary);
  if (!days.length) return null;
  const schedule = Object.fromEntries(WEEK_DAYS.map((day) => [day, []]));
  for (const day of days) {
    tables.forEach((table, index) => {
      schedule[day].push({
        id: `hg-${day}-${index}`,
        game_name: `${table?.game_type ? String(table.game_type).toUpperCase() : 'Poker'} ${table?.stakes || ''}`.trim(),
        start_time: displayTime(venue?.typical_time),
        end_time: '',
        notes: venue?.settings?.schedule_summary || '',
      });
    });
  }
  return schedule;
}
