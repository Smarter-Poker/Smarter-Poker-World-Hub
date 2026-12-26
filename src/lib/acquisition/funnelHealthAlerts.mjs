/**
 * Signup funnel problems, recorded in the production alert store.
 *
 * Until 2026-12-22 the hourly funnel check wrote these to the owner's personal
 * inbox and phone and never to the store, so nobody who fixes alerts saw them.
 * Whether an alert also reaches the owner is decided by the store's own owner
 * route, never here.
 *
 * Imported by the cron route only: ticketQueueReconcile.mjs is also imported by
 * an admin page, and the store writer needs node:crypto.
 */
import { recordOperationalAlerts } from '../operationalAlerts.mjs';

export const FUNNEL_HEALTH_SOURCE = 'worldhub.signup-funnel-health';
const ALERTNAME = 'SignupFunnelHealth';

/**
 * One firing event per new problem, one resolved event per open alert whose
 * problem has ended. A problem that could not be checked is never resolved. Pure.
 */
export function funnelHealthEvents(health, openRows, nowMs) {
  const issues = health?.issues || [];
  const unread = new Set(health?.unreadCodes || []);
  const open = new Set(openRows.map((r) => r.payload?.subject));
  const now = new Set(issues.map((i) => i.code));
  // At most one a day for one problem, also if somebody closes it while it still fails.
  const day = new Date(nowMs).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
  const firing = issues.filter((i) => !open.has(i.code)).map((i) => ({
    source: FUNNEL_HEALTH_SOURCE, event_key: `${ALERTNAME}:${i.code}:${day}`, alertname: ALERTNAME,
    status: 'firing', severity: i.severity || 'warning',
    payload: { problem_key: `${ALERTNAME}:${i.code}`, subject: i.code, summary: i.message, detail: health.metrics || null },
  }));
  const ended = openRows
    .filter((r) => !now.has(r.payload?.subject) && !unread.has(r.payload?.subject))
    .map((r) => ({
      source: FUNNEL_HEALTH_SOURCE, event_key: `${ALERTNAME}:resolved:${r.id}`, alertname: ALERTNAME,
      status: 'resolved', severity: 'info',
      payload: {
        subject: r.payload?.subject, resolves_event_ids: [r.id], resolved_at: new Date(nowMs).toISOString(),
        summary: `${r.payload?.subject} is no longer reported`,
      },
    }));
  return [...firing, ...ended];
}

/**
 * The low chips notice, watched here because it is the one place in this hourly
 * job that opens an alert and closes it again. On 2026-12-25 its first send
 * failed four times, was only logged, and the run still answered success. One
 * list, one stage or one receipt that fails is enough: the others going out must
 * not hide it. `promoLimit` is what the one-a-day limit could not do
 * (promoLimit.mjs), and it holds promotions back while it fails. Pure.
 */
export function withLowChipsHealth(health, lowChips, promoLimit = null) {
  const why = lowChips?.error
    || (lowChips?.failedStages?.length ? `every send failed for: ${lowChips.failedStages.join(', ')}` : null)
    || (lowChips?.failed > 0 && !(lowChips.emailed + lowChips.texted + lowChips.pushed) ? `all ${lowChips.failed} sends failed` : null)
    || (lowChips?.skipped?.claim_failed ? `${lowChips.skipped.claim_failed} notice(s) could not be claimed` : null)
    || (lowChips?.skipped?.receipt_not_saved ? `${lowChips.skipped.receipt_not_saved} receipt(s) could not be saved` : null);
  const limit = promoLimit?.errors?.length ? promoLimit.errors : null;
  if (!why && !limit) return health;
  return {
    ...health,
    issues: [...(health?.issues || []),
      ...(why ? [{
        code: 'low_chips_notice_failed', severity: 'critical',
        message: `Players who are out of chips, low, or holding free chips are not being told: ${why}`,
      }] : []),
      ...(limit ? [{
        code: 'promo_limit_failed', severity: 'critical',
        message: `The one promotional message a day limit is failing, so promotional messages are held back: ${limit.join('; ').slice(0, 600)}`,
      }] : [])],
  };
}

/**
 * A feature players used every day that nobody has managed to use for two days
 * (public.quiet_features). Saving an article, following from a profile and
 * declining a request each failed for weeks and were found by hand on 2026-12-26:
 * a refused save writes nothing, so there was nothing to count but silence. The
 * hourly job opens one alert a feature and closes it when the feature is used
 * again. An unreadable answer is its own problem, never "nothing is quiet".
 */
export async function withQuietFeatures(sb, health) {
  const { data, error } = await sb.rpc('quiet_features');
  if (error || !Array.isArray(data)) {
    const known = await sb.from('operational_alert_events').select('payload')
      .eq('source', FUNNEL_HEALTH_SOURCE).eq('status', 'firing').in('investigation_status', ['new', 'investigating']).limit(200);
    const quiet = (known.data || []).map((r) => r.payload?.subject).filter((s) => String(s || '').startsWith('quiet_'));
    return {
      ...health, unreadCodes: [...(health?.unreadCodes || []), ...quiet],
      issues: [...(health?.issues || []), {
        code: 'features_unread', severity: 'warning',
        message: `Whether every feature is still being used could not be checked: ${error?.message || 'no rows returned'}`,
      }],
    };
  }
  return {
    ...health,
    issues: [...(health?.issues || []), ...data.map((f) => ({
      code: `quiet_${f.feature}`, severity: 'critical',
      message: `Nobody has used ${f.name} for two days, where about ${Math.round(Number(f.usual))} are usual. Players may be unable to.`,
    }))],
  };
}

/** Throws when the store cannot be read or written; the next hourly run tries again. */
export async function recordFunnelHealth(sb, health, { nowMs = Date.now(), record = recordOperationalAlerts } = {}) {
  const { data: openRows, error } = await sb.from('operational_alert_events')
    .select('id,payload').eq('source', FUNNEL_HEALTH_SOURCE).eq('status', 'firing')
    .in('investigation_status', ['new', 'investigating']).limit(200);
  if (error) throw new Error(`open funnel alerts: ${error.message}`);
  const events = funnelHealthEvents(health, openRows || [], nowMs);
  if (events.length) await record(events);
  return events.length;
}
