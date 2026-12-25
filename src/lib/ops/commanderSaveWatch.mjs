/**
 * Club Commander saves the database refused, in the private alert store.
 *
 * Commander writes one commander_system_log row (action write_failed) for each
 * refused save. Only the owner's morning email read them: on 2026-12-23 the
 * check-out button failed on every hourly try for thirteen hours and the fleet
 * was never told. The critical pager (Vercel, every 5 minutes) opens one alert
 * per save and error code, and closes it after two hours without another: the
 * check-out check runs hourly, so one quiet hour is not a recovery.
 */
import { recordOperationalAlerts } from '../operationalAlerts.mjs';
import { jobWatchEvents } from './scheduledJobWatch.mjs';

export const SAVE_WATCH_SOURCE = 'worldhub.commander-save-watch';
export const SAVE_WINDOW_MS = 2 * 60 * 60 * 1000;
const ROW_LIMIT = 1000;

/** One condition per failing save and error code. Pure. */
export function commanderSaveConditions(rows) {
  const groups = new Map();
  for (const row of rows) {
    const label = String(row?.details?.label || 'unknown');
    const code = String(row?.details?.code || 'no code');
    const subject = `${label} ${code}`;
    const group = groups.get(subject) || { label, code, count: 0, venues: new Set(),
      message: String(row?.details?.message || 'no error text').slice(0, 300), last_at: row?.created_at };
    group.count += 1;
    if (row?.venue_id != null) group.venues.add(row.venue_id);
    groups.set(subject, group);
  }
  return [...groups].map(([subject, group]) => ({
    alertname: 'CommanderSaveRefused', subject, detail: { ...group, venues: [...group.venues] },
    summary: `Club Commander could not save ${group.label}: ${group.message} (${group.count} in the last 2 hours)`,
  }));
}

export async function watchCommanderSaves(sb, { nowMs = Date.now(), record = recordOperationalAlerts } = {}) {
  const { data: rows, error } = await sb.from('commander_system_log').select('venue_id,details,created_at')
    .eq('action', 'write_failed').gte('created_at', new Date(nowMs - SAVE_WINDOW_MS).toISOString())
    .order('created_at', { ascending: false }).limit(ROW_LIMIT);
  if (error || !Array.isArray(rows)) throw new Error(`commander saves: ${error?.message || 'no answer'}`);
  const { data: openRows, error: openError } = await sb.from('operational_alert_events')
    .select('id,alertname,payload').eq('source', SAVE_WATCH_SOURCE).eq('status', 'firing')
    .in('investigation_status', ['new', 'investigating']).limit(200);
  if (openError) throw new Error(`open alerts: ${openError.message}`);
  const conditions = commanderSaveConditions(rows);
  const events = jobWatchEvents(conditions, openRows || [], nowMs, SAVE_WATCH_SOURCE);
  if (events.length) await record(events);
  return { conditions: conditions.length, recorded: events.length };
}
