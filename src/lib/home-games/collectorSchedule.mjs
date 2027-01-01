import { DISALLOWED } from './collectorSource.mjs';
import { HOST_SENT, refreshSource } from './importServer.mjs';

// The daily Poker Near Me refresh owns this batch. Keep the work bounded
// and let older sources go first, including rows that have never run.
const LIMIT = 12;
const WIDTH = 3;
const TABLE = 'pnm_game_sources';

async function attempt(db, row, run) {
  // Compare-and-set against the observed version before opening any socket.
  // Stamp even a failed attempt so a broken source cannot starve the queue.
  // The successful ingest must start strictly after this reservation.
  const stamp = new Date(Date.now() - 1000).toISOString();
  const claim = db.from(TABLE).update({ last_run: stamp }).eq('id', row.id).eq('enabled', true);
  const current = row.last_run == null ? claim.is('last_run', null) : claim.eq('last_run', row.last_run);
  const { data, error } = await current
    .select('id,url,format,city,state,country,timezone,enabled,read_by').maybeSingle();
  if (error) throw error;
  if (!data) return 'skipped';
  try {
    await refreshSource(db, data, run);
    return 'refreshed';
  } catch (failure) {
    if (failure?.message === DISALLOWED) return 'paused';
    // Network refusals already advance last_run. A failed ingest may not.
    // Never overwrite the result of a more recent or committed operation.
    const result = await db.from(TABLE).update({ failed: true }).eq('id', row.id).eq('last_run', stamp);
    throw result.error || failure;
  }
}

export async function refreshDueSources(db) {
  const cutoff = new Date(Date.now() - 6 * 3600000).toISOString();
  const { data, error } = await db.from(TABLE).select('id,last_run').eq('enabled', true)
    .eq('read_by', 'collector').not('url', 'like', HOST_SENT + '%')
    .or('last_run.is.null,last_run.lt.' + cutoff)
    .order('last_run', { ascending: true, nullsFirst: true }).order('id').limit(LIMIT);
  if (error || !Array.isArray(data)) throw Error('Discovery Registry Unavailable');
  const counts = { refreshed: 0, failed: 0, skipped: 0, paused: 0 };
  // One answer per website about its crawl rules, for this run only.
  const run = new Map();
  for (let index = 0; index < data.length; index += WIDTH) {
    const batch = data.slice(index, index + WIDTH);
    const results = await Promise.allSettled(batch.map(row => attempt(db, row, run)));
    for (const result of results) counts[result.status === 'fulfilled' ? result.value : 'failed']++;
  }
  return counts;
}

// One website being down is an ordinary day: its source is marked failed and
// staff see it first on the discovery board. The job itself is unhealthy only
// when nothing it tried worked. An unreadable registry throws before this.
export const discoveryDown = ({ refreshed, failed }) => failed > 0 && refreshed === 0;
