/**
 * Operational alert producer & twin-event resolver for Earn Diamonds settlements.
 *
 * A settlement the database refused (status === 'db_error', e.g. DR6 refusal or
 * RPC failure) opens one critical OfferwallSettlementRefused row keyed by
 * provider:transactionId:kind. When the provider's retry of the same transaction
 * settles (result.ok === true), a :resolved twin closes the open firing row.
 */
import { openFiringAlertIds, recordOperationalAlerts } from '../operationalAlerts.mjs';

export const SETTLEMENT_ALERT_SOURCE = 'worldhub.offerwall-settlement';
export const SETTLEMENT_ALERT_NAME = 'OfferwallSettlementRefused';

export async function reportSettlement(event, result, {
  record = recordOperationalAlerts,
  openIds = openFiringAlertIds,
  now = () => new Date(),
} = {}) {
  const settlement = `${event.provider}:${event.transactionId}:${event.test ? 'test' : event.kind}`;
  try {
    if (result?.status === 'db_error') {
      await record([{
        source: SETTLEMENT_ALERT_SOURCE,
        event_key: `${SETTLEMENT_ALERT_NAME}:${settlement}`,
        alertname: SETTLEMENT_ALERT_NAME,
        status: 'firing',
        severity: 'critical',
        payload: {
          settlement,
          provider: event.provider,
          transaction_id: event.transactionId,
          kind: event.kind,
          user_id: event.userId || null,
          diamonds: event.diamonds ?? null,
          error: String(result.error || 'no answer from the database').slice(0, 300),
          summary: `An offer reward from ${event.provider} was not settled: ${String(result.error || 'no answer from the database').slice(0, 160)}`,
        },
      }]);
      return 'firing';
    }
    if (!result?.ok) return 'none';
    const ids = await openIds({
      source: SETTLEMENT_ALERT_SOURCE,
      alertname: SETTLEMENT_ALERT_NAME,
      field: 'settlement',
      value: settlement,
    });
    if (!ids.length) return 'none';
    await record([{
      source: SETTLEMENT_ALERT_SOURCE,
      event_key: `${SETTLEMENT_ALERT_NAME}:${settlement}:resolved`,
      alertname: SETTLEMENT_ALERT_NAME,
      status: 'resolved',
      severity: 'info',
      payload: {
        settlement,
        resolves_event_ids: ids,
        resolved_at: now().toISOString(),
        summary: `The offer reward ${settlement} has settled (${result.status})`,
      },
    }]);
    return 'resolved';
  } catch (error) {
    // The provider's HTTP response must follow the settlement, never the alert store.
    console.error('[offerwall] settlement alert not recorded', settlement, error?.message || error);
    return 'unrecorded';
  }
}
