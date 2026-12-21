/**
 * push-deliver.js -- SERVER ONLY. Inline multi-device delivery.
 *
 * Sends a push to every ACTIVE subscription a user owns, right now, with no
 * queue in between. enqueuePush() calls this immediately after writing the
 * durable outbox row, which is why a phone buzzes within a second or two rather
 * than waiting up to 5 minutes for the dispatch cron.
 *
 * The cron is the safety net, not the delivery path.
 *
 * CONTRACT: never throws. Returns
 *   { attempted, accepted, expired, errors: [{ endpoint, error }] }
 */

import { mayDeliverNotification, isRoutedToProductionAlerts } from '../notifications/deliveryPolicy.mjs';
import { isPushConfigured } from './web-push';
import { isFcmConfigured } from './fcm';
import { sendPush, SUBSCRIPTION_COLUMNS } from './send-push';
import { isReceiptEvent, mintDeviceReceipt, withDeviceReceipt } from './device-receipt';
import { notePushAccepted } from './receipt-gap.mjs';

/**
 * Consecutive transient failures before an endpoint is retired. Permanent
 * errors (404/410/403/400) deactivate immediately via `expired`; this covers
 * the endpoint that merely never works.
 */
const FAILURE_THRESHOLD = 10;

export async function deliverPushNow(supabase, userId, payload, opts = {}) {
    const result = { attempted: 0, accepted: 0, expired: 0, errors: [] };

    if (!supabase || !userId) {
        result.errors.push({ endpoint: null, error: 'missing supabase client or userId' });
        return result;
    }
    if (!mayDeliverNotification(userId, { ...payload, event: payload?.data?.event || payload?.event })) {
        result.errors.push({ endpoint: null, error: 'platform_alert_recipient_not_allowed' });
        return result;
    }
    if (isRoutedToProductionAlerts({ ...payload, event: payload?.data?.event || payload?.event })) {
        result.errors.push({ endpoint: null, error: 'routed_to_production_alerts' });
        return result;
    }
    // Either transport being configured is enough to try; a row whose own
    // transport is not configured reports that on its own send.
    if (!isPushConfigured() && !isFcmConfigured()) {
        result.errors.push({ endpoint: null, error: 'vapid_not_configured' });
        return result;
    }

    let subs = [];
    try {
        const { data, error } = await supabase
            .from('push_subscriptions')
            .select(SUBSCRIPTION_COLUMNS)
            .eq('user_id', userId)
            .eq('is_active', true);
        if (error) {
            result.errors.push({ endpoint: null, error: error.message });
            return result;
        }
        subs = data || [];
        if ((payload?.data?.event || payload?.event) === 'self_test') {
            // Match locally so endpoint capabilities never enter query logs.
            const endpoint = opts.testEndpoint;
            const device = endpoint && subs.find(row => row.endpoint === endpoint);
            subs = device ? [device] : [];
        }
    } catch (e) {
        result.errors.push({ endpoint: null, error: e?.message || 'subscription lookup failed' });
        return result;
    }

    if (subs.length === 0) {
        result.errors.push({ endpoint: null, error: 'no_subscription' });
        return result;
    }

    const nowIso = new Date().toISOString();

    // DEVICE RECEIPT on the immediate path too (2026-12-11). A message push and
    // an inline enqueue send their claimed outbox row from here, not from the
    // dispatcher, so without this a message or join notice never carried a
    // receipt however long the allowlist. Same rule as the dispatcher: only an
    // allowlisted event with its own outbox id; a mint failure sends unchanged.
    const event = payload?.data?.event || payload?.event;
    const outboxId = payload?.data?.outboxId;
    const receiptRow = isReceiptEvent(event) && typeof outboxId === 'string' ? { id: outboxId, event } : null;

    // Fan out in parallel. A slow FCM endpoint must not delay an Apple one.
    await Promise.all(
        subs.map(async (sub) => {
            result.attempted += 1;
            const token = receiptRow ? await mintDeviceReceipt(supabase, receiptRow, sub) : null;
            const res = await sendPush(sub, withDeviceReceipt(payload, outboxId, token), opts);

            if (res.ok) {
                result.accepted += 1;
                try {
                    await supabase
                        .from('push_subscriptions')
                        .update({ last_used_at: nowIso, failure_count: 0, last_failure_reason: null })
                        .eq('id', sub.id);
                } catch { /* telemetry only -- never fail the send */ }
                // Accepted is not shown: retire a subscription that has stopped
                // sending receipts (src/lib/push/receipt-gap.mjs). Never throws.
                if (await notePushAccepted(supabase, sub)) result.expired += 1;
                return;
            }

            result.errors.push({ endpoint: sub.endpoint, error: res.error });

            if (res.expired) {
                // Dead endpoint. Deactivate so we stop paying for it forever.
                result.expired += 1;
                try {
                    await supabase
                        .from('push_subscriptions')
                        .update({
                            is_active: false,
                            last_failure_reason: `expired_${res.statusCode || 410}`,
                            updated_at: nowIso,
                        })
                        .eq('id', sub.id);
                } catch { /* ignore */ }
                return;
            }

            // Transient failure -- count it, and retire the endpoint once it has
            // failed enough times.
            const retired = await recordSendFailure(supabase, sub.id, res, nowIso);
            if (retired) result.expired += 1;
        })
    );

    return result;
}

/**
 * Record one failed send against a subscription, retiring it once it has failed
 * FAILURE_THRESHOLD times in a row.
 *
 * SHARED ON PURPOSE. This logic used to live only in deliverPushNow, while
 * /api/cron/push-dispatch had its own copy that incremented failure_count and
 * never acted on it. Since notifications now reach push_outbox mainly through
 * the DB mirror trigger, the CRON is the dominant delivery path -- so the
 * retirement lived on the path that almost never runs, and failure_count was
 * write-only in practice: an endpoint that failed every single send stayed
 * is_active = true forever and burned a request on every dispatch run.
 *
 * @returns {Promise<boolean>} true when the subscription was retired.
 */
export async function recordSendFailure(supabase, subscriptionId, res, nowIso = new Date().toISOString()) {
    try {
        const { data: row } = await supabase
            .from('push_subscriptions')
            .select('failure_count')
            .eq('id', subscriptionId)
            .maybeSingle();
        const nextCount = (row?.failure_count || 0) + 1;
        const retire = nextCount >= FAILURE_THRESHOLD;
        await supabase
            .from('push_subscriptions')
            .update({
                failure_count: nextCount,
                is_active: !retire,
                last_failure_reason: retire
                    ? `failure_threshold_${nextCount}`
                    : String(res?.error || 'unknown').slice(0, 300),
                updated_at: nowIso,
            })
            .eq('id', subscriptionId);
        return retire;
    } catch {
        return false;
    }
}

export default { deliverPushNow, recordSendFailure };
