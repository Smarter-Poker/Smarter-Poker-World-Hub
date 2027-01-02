/**
 * Says when Poker Near Me goes blank, by asking the live site what a player would get.
 *
 * On 2026-12-26 the program behind the table counts was switched off. Every room read "Live
 * Count Unknown" for six days and the owner had to point it out: nothing failed, the answers
 * were just empty. So this reads the answers, every fifteen minutes, and a low one must be
 * read twice before it counts. One alert while it lasts; it closes itself.
 */
import { openFiringAlertIds, recordOperationalAlerts } from '../operationalAlerts.mjs';
import { ROOM_FACTS, ROOM_TYPES, TOO_MANY_OVERDUE, roomsDue } from '../poker-near-me/roomsDue.mjs';

export const PNM_WATCH = { source: 'worldhub.poker-near-me', alertname: 'PokerNearMeIsBlank' };
const SITE = 'https://smarter.poker';

/** What is read, and the least it may answer. About half of a normal day (2027-01-01). */
export const PNM_FLOORS = [
  { key: 'rooms', floor: 400, path: '/api/poker/platform-counts', count: (body) => body?.directory?.public_playable, say: 'poker rooms listed' },
  { key: 'tables', floor: 150, path: '/api/poker/live-tables', count: (body) => body?.venues?.filter((room) => room.live_count_known === true).length, say: 'rooms with a table count' },
  { key: 'tournaments', floor: 2500, path: null, say: 'upcoming tournaments' },
];

async function readOne({ path, count }, fetchImpl, upcoming) {
  if (!path) return upcoming();
  const response = await fetchImpl(SITE + path, { headers: { 'User-Agent': 'SmarterPokerWatch/1.0' }, signal: AbortSignal.timeout(12000) });
  const found = response.ok ? count(await response.json()) : null;
  return Number.isInteger(found) ? found : 0;
}

export async function watchPokerNearMe(sb, {
  nowMs = Date.now(), fetchImpl = fetch, record = recordOperationalAlerts, findOpen = openFiringAlertIds,
  pause = (ms) => new Promise((done) => { setTimeout(done, ms); }),
} = {}) {
  // The pager runs every five minutes; a quarter of an hour is soon enough here.
  if (new Date(nowMs).getUTCMinutes() % 15 >= 5) return { skipped: true };
  const upcoming = async () => {
    const { count, error } = await sb.from('venue_daily_tournaments').select('id', { count: 'exact', head: true })
      .eq('is_active', true).gte('event_date', new Date(nowMs - 12 * 3600 * 1000).toISOString().slice(0, 10));
    if (error) throw new Error(`tournament count: ${error.message}`);
    return count ?? 0;
  };
  const read = (check) => readOne(check, fetchImpl, upcoming).catch(() => 0);
  const first = await Promise.all(PNM_FLOORS.map(read));
  let low = PNM_FLOORS.map((check, index) => ({ ...check, found: first[index] })).filter((check) => check.found < check.floor);
  if (low.length) {
    await pause(5000);
    const again = await Promise.all(low.map(read));
    low = low.map((check, index) => ({ ...check, found: again[index] })).filter((check) => check.found < check.floor);
  }
  const open = await findOpen({ ...PNM_WATCH, field: 'scope', value: 'poker-near-me' });
  const at = new Date(nowMs).toISOString();
  if (!low.length) {
    if (open.length) {
      await record([{ ...PNM_WATCH, event_key: `${PNM_WATCH.alertname}:resolved:${open.join(',')}`, status: 'resolved', severity: 'info',
        payload: { scope: 'poker-near-me', resolves_event_ids: open, resolved_at: at, summary: 'Poker Near Me shows its rooms, tables and tournaments again' } }]);
    }
    return { ok: true, resolved: open.length, read: Object.fromEntries(PNM_FLOORS.map((check, index) => [check.key, first[index]])) };
  }
  const summary = `Poker Near Me is blank or nearly: ${low.map((check) => `${check.found} ${check.say}, expected at least ${check.floor}`).join('; ')}`;
  if (!open.length) {
    await record([{ ...PNM_WATCH, event_key: `${PNM_WATCH.alertname}:${at}`, status: 'firing', severity: 'critical',
      payload: { scope: 'poker-near-me', detected_at: at, summary, low: low.map(({ key, found, floor }) => ({ key, found, floor })) } }]);
  }
  return { ok: false, low: low.map(({ key, found }) => ({ key, found })) };
}

export const ROOM_FACTS_WATCH = { source: 'worldhub.poker-near-me', alertname: 'PokerRoomFactsAreOld' };

/** Once a day: one alert while more than a fifth of the rooms have gone 90 days without a check. */
export async function watchRoomFacts(sb, { nowMs = Date.now(), record = recordOperationalAlerts, findOpen = openFiringAlertIds } = {}) {
  const clock = new Date(nowMs);
  if (clock.getUTCHours() !== 15 || clock.getUTCMinutes() >= 5) return { skipped: true };
  const { data, error } = await sb.from('poker_venues').select(ROOM_FACTS).eq('is_active', true)
    // in-list: bounded to four room types
    .in('venue_type', ROOM_TYPES).limit(1000);
  if (error) throw new Error(`room facts: ${error.message}`);
  const { total, overdue } = roomsDue(data, nowMs, 0);
  const old = total > 0 && overdue / total > TOO_MANY_OVERDUE;
  const open = await findOpen({ ...ROOM_FACTS_WATCH, field: 'scope', value: 'poker-rooms' });
  const at = clock.toISOString();
  if (old && !open.length) {
    await record([{ ...ROOM_FACTS_WATCH, event_key: `${ROOM_FACTS_WATCH.alertname}:${at}`, status: 'firing', severity: 'warning',
      payload: { scope: 'poker-rooms', detected_at: at, summary: `${overdue} of ${total} poker rooms have not been checked in 90 days. The list is at /hub/admin/pnm-search-gaps` } }]);
  }
  if (!old && open.length) {
    await record([{ ...ROOM_FACTS_WATCH, event_key: `${ROOM_FACTS_WATCH.alertname}:resolved:${open.join(',')}`, status: 'resolved', severity: 'info',
      payload: { scope: 'poker-rooms', resolves_event_ids: open, resolved_at: at, summary: 'Most poker rooms have been checked in the last 90 days again' } }]);
  }
  return { ok: !old, total, overdue };
}
