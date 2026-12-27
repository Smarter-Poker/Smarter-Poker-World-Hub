/**
 * Operational alert producer & twin-event resolver for Earn Diamonds settlements.
 *
 * A settlement the database refused (status === 'db_error', e.g. DR6 refusal or
 * RPC failure) opens one critical OfferwallSettlementRefused row keyed by
 * provider:transactionId:kind. When the provider's retry of the same transaction
 * settles (result.ok === true), a :resolved twin closes the open firing row. So
 * does settling the stored message later (postbackInbox.mjs), and a held reward
 * whose release failed (payoutHold.mjs) uses the same row and the same twin.
 */
import { openFiringAlertIds, recordOperationalAlerts } from '../operationalAlerts.mjs';

export const SETTLEMENT_ALERT_SOURCE = 'worldhub.offerwall-settlement';
export const SETTLEMENT_ALERT_NAME = 'OfferwallSettlementRefused';

export async function reportSettlement(event, result, {
  stored = null,
  record = recordOperationalAlerts,
  openIds = openFiringAlertIds,
  now = () => new Date(),
} = {}) {
  const settlement = `${event.provider}:${event.transactionId}:${event.test ? 'test' : event.kind}`;
  try {
    if (result?.status === 'db_error') {
      const error = String(result.error || 'no answer from the database');
      // The partner stops after a few tries, so say what happens then.
      const after = {
        true: ' The message is stored and unsettled. If the partner stops retrying, it settles when this player next opens Micro Tasks or another message for them arrives.',
        false: ' The message could not be stored. If the partner stops retrying, it must be paid by hand from this alert.',
      }[stored] || '';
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
          error: error.slice(0, 300),
          ...(stored === null ? {} : { stored, stored_state: stored ? 'stored_unsettled' : 'not_stored' }),
          summary: `An offer reward from ${event.provider} was not settled: ${error.slice(0, 160)}.${after}`,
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

/** Asks an operator to look at a conversion that was held instead of paid. */
export async function reportHeldConversion(event, { record = recordOperationalAlerts } = {}) {
  const conversion = `${event.provider}:${event.transactionId}`;
  try {
    await record([{
      source: SETTLEMENT_ALERT_SOURCE,
      event_key: `OfferwallConversionHeld:${conversion}`,
      alertname: 'OfferwallConversionHeld',
      status: 'firing',
      severity: 'warning',
      payload: {
        conversion,
        provider: event.provider,
        offer_id: event.offerId || null,
        user_id: event.userId || null,
        payout_usd: event.payoutUsd ?? null,
        reason: event.held,
        summary: `An offer conversion from ${event.provider} was held, not paid: ${event.held}`,
      },
    }]);
    return 'firing';
  } catch (error) {
    console.error('[offerwall] held conversion alert not recorded', conversion, error?.message || error);
    return 'unrecorded';
  }
}

export async function reportStreakBonusFailure(credit, failure, { record = recordOperationalAlerts } = {}) {
  const error = String(failure?.message || failure || 'unknown').slice(0, 300);
  console.error('[offerwall] streak bonus not paid', credit.provider, credit.transactionId, error);
  try {
    await record([{
      source: SETTLEMENT_ALERT_SOURCE,
      event_key: `MicroTaskStreakBonusNotPaid:${credit.provider}:${credit.transactionId}`,
      alertname: 'MicroTaskStreakBonusNotPaid',
      status: 'firing',
      severity: 'error',
      payload: { ...credit, error, summary: `A Micro Task streak bonus was not paid: ${error}` },
    }]);
  } catch (alertError) {
    console.error('[offerwall] streak alert not recorded', alertError?.message || alertError);
  }
}

/**
 * One open row per player whose passed survey was not paid, closed when the
 * same player is paid. The answer to the player never waits on it.
 */
export async function reportSurveyReward({ userId }, reward, {
  record = recordOperationalAlerts,
  openIds = openFiringAlertIds,
} = {}) {
  const alertname = 'PlayerSurveyRewardNotPaid';
  const settlement = `player-survey:${userId}`;
  const row = { source: SETTLEMENT_ALERT_SOURCE, alertname };
  try {
    if (!reward.paid) {
      await record([{
        ...row,
        event_key: `${alertname}:${settlement}`,
        status: 'firing',
        severity: 'error',
        payload: {
          settlement,
          user_id: userId,
          reason: reward.reason,
          summary: `A passed Player Survey was not paid: ${reward.reason}`,
        },
      }]);
      return 'firing';
    }
    const ids = await openIds({ source: SETTLEMENT_ALERT_SOURCE, alertname, field: 'settlement', value: settlement });
    if (!ids.length) return 'none';
    await record([{
      ...row,
      event_key: `${alertname}:${settlement}:resolved`,
      status: 'resolved',
      severity: 'info',
      payload: { settlement, resolves_event_ids: ids, summary: 'The Player Survey reward was paid' },
    }]);
    return 'resolved';
  } catch (error) {
    console.error('[player-survey] reward alert not recorded', error?.message || error);
    return 'unrecorded';
  }
}
