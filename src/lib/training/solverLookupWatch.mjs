/**
 * A hand audit whose solver lookups read the whole question cache.
 *
 * Each lookup is one indexed read (training_question_cache_solver_node_idx, Club
 * Arena). Without that index each one read the whole table: every minute of audit
 * traffic read on 2026-12-31 and 2027-01-01 averaged between 877 and 2,110 ms a
 * lookup, and one audit sends hundreds. Nobody was told, because the answers were
 * right. The mean of a whole audit is judged, not one call, so a single slow reply
 * is not an alert.
 */
import { recordOperationalAlerts } from '../operationalAlerts.mjs';

export const SOLVER_LOOKUP_SOURCE = 'worldhub.hand-audit';
export const MIN_LOOKUPS = 20;
export const SLOW_MEAN_MS = 500;

/** One alert a UTC day, or null when the audit was small or its lookups were quick. Pure. */
export function slowSolverLookupEvent({ lookups, totalMs }, nowMs = Date.now()) {
  if (!(lookups >= MIN_LOOKUPS) || !(totalMs / lookups > SLOW_MEAN_MS)) return null;
  const meanMs = Math.round(totalMs / lookups);
  return {
    source: SOLVER_LOOKUP_SOURCE,
    event_key: `solver-lookup-slow:${new Date(nowMs).toISOString().slice(0, 10)}`,
    alertname: 'HandAuditSolverLookupSlow',
    status: 'firing',
    severity: 'warning',
    payload: {
      summary: `A hand audit's solver lookups averaged ${meanMs} ms over ${lookups} calls (limit ${SLOW_MEAN_MS} ms)`,
      lookups, mean_ms: meanMs, limit_ms: SLOW_MEAN_MS,
      check_first: 'training_question_cache_solver_node_idx exists, is valid, and matches the filters in findQuestion',
    },
  };
}

/** Never fails the player's audit: an alert that cannot be stored is logged. */
export async function watchSolverLookups(stats, { record = recordOperationalAlerts } = {}) {
  const event = slowSolverLookupEvent(stats);
  if (!event) return false;
  try {
    await record([event]);
    return true;
  } catch (error) {
    console.error('[HandAudit] Slow solver lookups could not be reported:', error?.message || error);
    return false;
  }
}
