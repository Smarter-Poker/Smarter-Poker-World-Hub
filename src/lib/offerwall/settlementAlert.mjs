/**
 * A settlement the database refused means a player finished an offer and got
 * nothing. Until 2026-12-23 that was only an HTTP 500 to the provider, so every
 * reward was refused and no alert said so.
 *
 * One store row per provider transaction: a retry of the same transaction adds
 * to that row, and the retry that settles posts the resolved event.
 */
import { openFiringAlertIds, recordOperationalAlerts } from '../operationalAlerts.mjs';

export const SETTLEMENT_ALERT_SOURCE = 'worldhub.offerwall-settlement';
const ALERTNAME = 'OfferwallSettlementRefused';

export async function reportSettlement(event, result, {
  record = recordOperationalAlerts, openIds = openFiringAlertIds, now = () => new Date(),
} = {}) {
  const settlement = `${event.provider}:${event.transactionId}:${event.test ? 'test' : event.kind}`;
  try {
    if (result?.status === 'db_error') {
      await record([{
        source: SETTLEMENT_ALERT_SOURCE, event_key: `${ALERTNAME}:${settlement}`, alertname: ALERTNAME,
        status: 'firing', severity: 'critical',
        payload: {
          settlement, provider: event.provider, transaction_id: event.transactionId, kind: event.kind,
          user_id: event.userId || null, diamonds: event.diamonds ?? null,
          error: String(result.error || 'no answer from the database').slice(0, 300),
          summary: `An offer reward from ${event.provider} was not settled: ${String(result.error || 'no answer from the database').slice(0, 160)}`,
        },
      }]);
      return 'firing';
    }
    if (!result?.ok) return 'none';
    const ids = await openIds({
      source: SETTLEMENT_ALERT_SOURCE, alertname: ALERTNAME, field: 'settlement', value: settlement,
    });
    if (!ids.length) return 'none';
    await record([{
      source: SETTLEMENT_ALERT_SOURCE, event_key: `${ALERTNAME}:${settlement}:resolved`, alertname: ALERTNAME,
      status: 'resolved', severity: 'info',
      payload: {
        settlement, resolves_event_ids: ids, resolved_at: now().toISOString(),
        summary: `The offer reward ${settlement} has settled (${result.status})`,
      },
    }]);
    return 'resolved';
  } catch (error) {
    // The provider's answer must follow the settlement, never the alert store.
    console.error('[offerwall] settlement alert not recorded', settlement, error?.message || error);
    return 'unrecorded';
  }
}
