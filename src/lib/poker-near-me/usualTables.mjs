/**
 * About how many cash tables a room has going at this hour (owner, 2027-01-01).
 *
 * Nobody reports live counts for most rooms, so the number is worked out from what was
 * collected about the room: how often each game runs ("Always", "Usually one table",
 * "Weekends"), its opening hours and its number of tables. The rise and fall through the
 * day and week is the original simulator's curve. It is an estimate, and every row says so.
 *
 * It is worked out when the page asks. The simulator it replaces was a separate program:
 * when that stopped, every room on the site said "Live Count Unknown".
 */
import { activityRowBasis } from './dataTruth.js';
import { getVenueOpenStatus, surelyShut } from './openNow.mjs';

/** The words a listing uses when nobody should be sent there tonight. One list for every reader. */
export const SHUT_WORDS = ['temporarily closed', 'reported closed', 'permanently closed', 'not open yet', 'poker not confirmed'];
export const ROOM_IS_SHUT = new RegExp(SHUT_WORDS.join('|'), 'i');

export const USUAL_TABLES_SLOT_MS = 15 * 60 * 1000;

// Share of a room's usual games going at each local hour, midnight first.
const HOUR = [0.85, 0.70, 0.55, 0.40, 0.28, 0.20, 0.18, 0.22, 0.28, 0.32, 0.38, 0.45,
  0.52, 0.55, 0.58, 0.62, 0.68, 0.76, 0.85, 0.92, 1.00, 0.98, 0.95, 0.90];
// Sunday first.
const DAY = [1.00, 0.72, 0.70, 0.75, 0.80, 1.10, 1.35];

const evening = ({ hour }) => hour >= 17 || hour < 2;
const weekend = ({ day, hour }) => day === 6 || day === 0 || (day === 5 && (hour >= 17 || hour < 5));
// [steadiness, most tables, when]. "Occasionally", "Rarely", "Once per week" and a blank say
// too little about this hour: those games stay listed and count for nothing.
const RUNS = {
  always: [0, 1, () => true],
  'usually one table': [1, 1, () => true],
  'one or two tables': [1, 2, () => true],
  'most evenings': [2, 1, evening],
  weekdays: [2, 1, ({ day }) => day >= 1 && day <= 5],
  daytime: [2, 1, ({ hour }) => hour >= 10 && hour < 17],
  weekends: [3, 1, weekend],
  'weekends and evenings': [3, 1, (at) => weekend(at) || evening(at)],
  'friday and saturday': [3, 1, ({ day }) => day === 5 || day === 6],
  'during busier hours': [4, 1, (at) => evening(at) || (weekend(at) && at.hour >= 13)],
};
const pattern = (runs) => RUNS[String(runs || '').trim().toLowerCase()] || null;

/** The room's own hour and poker day: 1 AM on Saturday is still Friday night. */
const clocks = new Map();
export function roomClock(timeZone, now) {
  try {
    if (!clocks.has(timeZone)) clocks.set(timeZone, new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short', hour: 'numeric', hourCycle: 'h23' }));
    const parts = Object.fromEntries(clocks.get(timeZone).formatToParts(new Date(now)).map((part) => [part.type, part.value]));
    const hour = Number(parts.hour);
    const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday);
    return timeZone && day >= 0 ? { hour, day: hour < 6 ? (day + 6) % 7 : day } : null;
  } catch { return null; }
}

/** Tables for each game, in the order given; null where its listing says too little. */
export function usualTablesByGame(games, room, now = Date.now()) {
  const none = games.map(() => null);
  const at = room?.timezone ? roomClock(room.timezone, now) : null;
  const known = games.map((game, index) => ({ index, rule: pattern(game.runs_schedule ?? game.runs) })).filter((game) => game.rule);
  // Players there keep finding something else entirely: no number beats a wrong one (learnedTables.mjs).
  if (room?.usual_scale === 0) return none;
  if (!at || !known.length || ROOM_IS_SHUT.test(room.hours || '')) return none;
  const open = getVenueOpenStatus(room, new Date(now));
  if (open.state === 'closed' || (open.state === 'unknown' && surelyShut(room, new Date(now)))) return none.map((_, index) => (index === known[0].index ? 0 : null));
  // With no hours on file, the small hours are a guess nobody can stand behind.
  if (open.state === 'unknown' && at.hour >= 2 && at.hour < 11) return none;

  const going = known.filter(({ rule }) => rule[2](at)).sort((a, b) => a.rule[0] - b.rule[0] || a.index - b.index);
  const most = going.reduce((sum, { rule }) => sum + rule[1], 0);
  const steady = going.some(({ rule }) => rule[0] <= 1) ? 1 : 0;
  const limit = Number(room.poker_tables) > 0 ? Number(room.poker_tables) : Infinity;
  // What players in the room have reported, against what the listing suggested (learnedTables.mjs).
  const busier = Number(room.usual_scale) > 0 ? Number(room.usual_scale) : 1;
  let left = Math.min(limit, Math.max(steady, Math.round(most * Math.min(1, HOUR[at.hour] * DAY[at.day]) * busier)));
  const tables = [...none];
  if (!left) { tables[known[0].index] = 0; return tables; }
  for (let round = 1; left > 0 && round <= 2; round += 1) {
    for (const { index, rule } of going) {
      if (left > 0 && rule[1] >= round) { tables[index] = (tables[index] || 0) + 1; left -= 1; }
    }
  }
  return tables;
}

/**
 * How much stands behind a room's estimate: 'players' have reported enough to correct it,
 * 'usual' means its hours and at least one steady game are on file, 'rough' is the rest.
 */
export function estimateBasis(games, room) {
  if (Number(room?.usual_scale) > 0) return 'players';
  const steady = games.some((game) => (pattern(game.runs_schedule ?? game.runs)?.[0] ?? 9) <= 1);
  return steady && getVenueOpenStatus(room, new Date()).state !== 'unknown' ? 'usual' : 'rough';
}

/** The whole room through one day, for "Usually Busiest Around 8 PM". */
export function usualTablesThroughTheDay(games, room, now = Date.now()) {
  const at = room?.timezone ? roomClock(room.timezone, now) : null;
  if (!at) return null;
  const hours = Array(24).fill(null);
  const hourMs = 60 * 60 * 1000;
  // Start at the room's 6 AM so one poker day is read, not the ends of two.
  const start = now - ((at.hour + 18) % 24) * hourMs;
  for (let step = 0; step < 24; step += 1) {
    const when = start + step * hourMs;
    const counted = usualTablesByGame(games, room, when).filter((count) => count !== null);
    if (counted.length) hours[roomClock(room.timezone, when).hour] = counted.reduce((sum, count) => sum + count, 0);
  }
  return hours.some((count) => count > 0) ? hours : null;
}

/**
 * Every room's usual week added together: tables going at each hour of each poker day, in each
 * room's own time. The same estimate as the counts, so "busiest" and "how many now" agree.
 */
export function usualWeek(rooms, now = Date.now()) {
  const totals = Array.from({ length: 7 }, () => Array(24).fill(0));
  let counted = 0;
  for (const { games, room } of rooms) {
    let used = false;
    for (let step = 0; step < 7; step += 1) {
      const when = now + step * 24 * 60 * 60 * 1000;
      const hours = usualTablesThroughTheDay(games, room, when);
      if (!hours) continue;
      used = true;
      const { day } = roomClock(room.timezone, when);
      hours.forEach((count, hour) => { totals[day][hour] += count || 0; });
    }
    if (used) counted += 1;
  }
  const most = Math.max(0, ...totals.flat());
  if (!most) return null;
  const cells = totals.flatMap((hours, day) => hours.map((tables, hour) => ({ day, hour, tables, intensity: Math.round((tables / most) * 100) })));
  const { day, hour } = cells.find((cell) => cell.tables === most);
  return { rooms: counted, cells, busiest: { day, hour, tables: most } };
}

/**
 * Listing rows in, listing rows out, with the estimate on the games that have one. A room
 * that reports its own count is left alone: a report always beats an estimate.
 */
export function withUsualTables(rows, roomOf, now = Date.now(), reported = () => false) {
  const byRoom = new Map();
  rows.forEach((row, index) => {
    if (!row?.bravo_slug || !row.game_name || activityRowBasis(row) !== 'catalog') return;
    if (!byRoom.has(row.bravo_slug)) byRoom.set(row.bravo_slug, []);
    byRoom.get(row.bravo_slug).push(index);
  });
  const out = [...rows];
  const stamp = new Date(Math.floor(now / USUAL_TABLES_SLOT_MS) * USUAL_TABLES_SLOT_MS).toISOString();
  for (const indexes of byRoom.values()) {
    const first = rows[indexes[0]];
    const room = roomOf(first);
    if (!room || reported(first, room)) continue;
    // The same game listed twice is one game.
    const seen = new Set();
    const games = indexes.filter((index) => {
      const key = String(rows[index].game_name).trim().toLowerCase().replace(/\s+/g, ' ');
      return !seen.has(key) && seen.add(key);
    });
    usualTablesByGame(games.map((index) => rows[index]), room, now).forEach((tables, position) => {
      if (tables === null) return;
      const row = rows[games[position]];
      out[games[position]] = { ...row, tables_running: tables, players_waiting: null, scrape_timestamp: stamp,
        scrape_batch_id: `sim-usual-${stamp}`, data_quality: 'modeled_estimate', observation_kind: 'modeled' };
    });
  }
  return out;
}
