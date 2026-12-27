/**
 * push-enqueue.js -- SERVER ONLY. THE entry point for sending a web push.
 *
 * Three steps, in this order:
 *   1. GATE   -- read notification_preferences and decide whether to send.
 *   2. QUEUE  -- write a durable push_outbox row (audit trail + retry insurance).
 *   3. DELIVER-- call deliverPushNow(); if inline delivery succeeds, flip the
 *                outbox row to `sent` so the cron never touches it.
 *
 * If the process dies between step 2 and step 3, the row stays `pending` and
 * /api/cron/push-dispatch picks it up within 5 minutes. That is the entire
 * point of the outbox: a crash costs latency, never a lost notification.
 *
 * Feature code should NOT call this directly -- call notify() in src/lib/notify.js,
 * which fires the in-app bell and the push together.
 *
 * CONTRACT: never throws. Returns { sent, outboxId, skipped, reason, accepted }.
 */

import { mayDeliverNotification, isRoutedToProductionAlerts } from '../notifications/deliveryPolicy.mjs';
import { formatNotificationDisplayText } from '../notifications/operationalCopy.mjs';
import { deliverPushNow } from './push-deliver';
import { HELD_UNTIL_MORNING_EVENTS, loadGateContext, gateDecision, needsDailyCount, countSentToday, reserveOptionalPush } from './push-gate';
import { isPushConfigured } from './web-push';
import { isOwnerOperationalPush, enqueueOperationalPush } from './operational-push-routing.mjs';

const TITLE_MAX = 120;
const BODY_MAX = 500;
const SAFE_PUSH_DATA_KEYS = Object.freeze([
    'source',
    'alert',
    'alertname',
    'kind',
    'type',
    'table_id',
    'tournament_id',
    'club_id',
    'union_id',
    'hand_id',
    'conversation_id',
    'message_id',
]);

function extractSafePushData(rawData) {
    if (!rawData || typeof rawData !== 'object' || Array.isArray(rawData)) return {};
    const safe = {};
    for (const key of SAFE_PUSH_DATA_KEYS) {
        const val = rawData[key];
        if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
            safe[key] = val;
        }
    }
    return safe;
}

/**
 * Read the gate for ONE user. Delegates to src/lib/push/push-gate.js so the
 * inline path and the dispatch cron cannot drift apart -- they must agree on
 * what a user consented to.
 */
async function checkGate(supabase, userId, event) {
    try {
        const ctx = await loadGateContext(supabase, [userId]);
        const entry = ctx.get(userId) || { prefs: null, legacy: null };
        const opts = {};
        if (needsDailyCount(entry, event)) {
            opts.sentToday = await countSentToday(supabase, userId);
        }
        return gateDecision(entry, event, opts);
    } catch (e) {
        const fallback = gateDecision({ unavailable:true }, event);
        if (!fallback.allowed) return fallback;
        console.warn('[push-enqueue] gate unavailable:', e?.message || e);
        return { allowed: true, reason: 'gate_error_default_allow' };
    }
}

export async function enqueuePush(supabase, args = {}) {
    const out = { sent: false, outboxId: null, skipped: false, reason: null, accepted: 0 };

    const userId = args.userId;
    if (!supabase || !userId) {
        out.skipped = true;
        out.reason = 'missing_supabase_or_user';
        return out;
    }

    if (!mayDeliverNotification(userId, args)) {
        return { ...out, skipped: true, reason: 'platform_alert_recipient_not_allowed' };
    }

    // The owner's incident destination applies even to force:true callers and
    // when push credentials/preferences are unavailable. This path never
    // reports a phone send for an operational-inbox receipt.
    if (isOwnerOperationalPush(userId, args)) {
        return enqueueOperationalPush(supabase, args);
    }

    const rawEvent = args.event || args.type || null;
    const rawData = args.data && typeof args.data === 'object' && !Array.isArray(args.data) ? args.data : null;
    const safeData = extractSafePushData(rawData);
    const formattedTitle = formatNotificationDisplayText(String(args.title || 'Smarter Poker'), rawEvent, rawData);
    const formattedBody = formatNotificationDisplayText(String(args.body || ''), rawEvent, rawData);

    // Operational alerts go to Production Alerts, never to a phone. Record the
    // suppression (the DB guard would mark the row the same way) and return
    // before the inline deliverPushNow below can send it.
    if (isRoutedToProductionAlerts({ ...args, type: rawEvent })) {
        try {
            await supabase.from('push_outbox').insert({
                recipient_user_id: userId,
                title: String(formatNotificationDisplayText(String(args.title || ''), rawEvent, rawData)).slice(0, TITLE_MAX),
                body: String(formattedBody || '').slice(0, BODY_MAX),
                url: args.url || '/hub',
                event: rawEvent,
                tag: args.tag || null,
                status: 'skipped',
                failure_reason: 'routed_to_production_alerts',
                related_entity_id: args.relatedEntityId || null,
            });
        } catch { /* the in-app notification is the delivery; this row is bookkeeping */ }
        return { ...out, skipped: true, reason: 'routed_to_production_alerts' };
    }

    const title = String(formattedTitle || 'Smarter Poker').slice(0, TITLE_MAX);
    const body = String(formattedBody || '').slice(0, BODY_MAX);
    const rawUrl = args.url || '/hub';
    const url = (
        /^\/hub\/messenger\?/.test(rawUrl)
        && !/[?&]message=/.test(rawUrl)
        && typeof safeData.message_id === 'string'
        && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(safeData.message_id)
    )
        ? `${rawUrl}&message=${encodeURIComponent(safeData.message_id)}`
        : rawUrl;
    const event = args.event || null;

    // A self-test is one explicit request for this device. The account
    // outbox has no endpoint binding and a retry there would reach all devices.
    if (event === 'self_test') {
        if (!args.testEndpoint) return { ...out, skipped: true, reason: 'no_subscription' };
        try {
            const ctx = await loadGateContext(supabase, [userId], { strict: true });
            const decision = gateDecision(ctx.get(userId), event);
            if (!decision.allowed) return { ...out, skipped: true, reason: decision.reason };
            const result = await deliverPushNow(supabase, userId, {
                title, body, url, tag: args.tag, data: { ...safeData, event },
            }, { testEndpoint: args.testEndpoint, ttl: 60 });
            const sent = result.accepted === 1;
            const missing = result.errors?.some(e => e.error === 'no_subscription');
            return { ...out, sent, accepted: result.accepted,
                reason: sent ? null : missing ? 'no_subscription' : 'test_unconfirmed' };
        } catch {
            return { ...out, reason: 'test_unconfirmed' };
        }
    }

    // -- 1. GATE -------------------------------------------------------------
    let topic;
    if (args.force !== true) {
        const gate = await checkGate(supabase, userId, event);
        topic = gate.topic;
        if (!gate.allowed) {
            out.skipped = true;
            out.reason = gate.reason;
            // Record the suppression so /admin/push-health can distinguish
            // "user opted out" from "we are broken".
            try {
                await supabase.from('push_outbox').insert({
                    recipient_user_id: userId,
                    title,
                    body,
                    url,
                    event,
                    tag: args.tag || null,
                    // A once-only money notice waits for morning; the dispatch
                    // cron re-gates it and sends it when quiet hours end.
                    status: gate.reason === 'quiet_hours' && HELD_UNTIL_MORNING_EVENTS.has(event) ? 'pending' : 'skipped',
                    failure_reason: gate.reason,
                    related_entity_id: args.relatedEntityId || null,
                });
            } catch { /* ignore */ }
            return out;
        }
    }

    // -- 2. QUEUE ------------------------------------------------------------
    let outboxId = null;
    try {
        const { data, error } = await supabase
            .from('push_outbox')
            .insert({
                recipient_user_id: userId,
                title,
                body,
                url,
                event,
                tag: args.tag || null,
                icon_url: args.icon || null,
                badge_url: args.badge || null,
                image_url: args.image || null,
                related_entity_id: args.relatedEntityId || null,
                // 'processing', NOT 'pending'. The cron claims on
                // status='pending', so inserting as pending opened a window
                // where a dispatch run fired between this INSERT and the inline
                // send below -- delivering the same push twice. Claiming the row
                // for ourselves up front closes it; if this process dies here,
                // requeue_stuck_push_outbox releases the row after the stale
                // window and the cron picks it up.
                status: 'processing',
                claimed_at: new Date().toISOString(),
            })
            .select('id,status,failure_reason')
            .maybeSingle();
        if (error) {
            out.reason = `outbox_insert_failed:${error.message}`;
        } else {
            if (data?.id && data.status !== 'processing') {
                return { ...out, skipped:true, outboxId:data.id, reason:data.failure_reason || 'outbox_not_claimed' };
            }
            outboxId = data?.id || null;
            out.outboxId = outboxId;
        }
    } catch (e) {
        out.reason = `outbox_insert_threw:${e?.message || e}`;
    }

    // On a lost acknowledgement the row might already be queued. Only the
    // database-confirmed owner may contact a provider.
    if (!outboxId) return { ...out, skipped:true, reason:out.reason || 'outbox_unconfirmed' };

    // Not configured -- hand the row back to the queue so the dispatch cron
    // drains the backlog the moment VAPID env vars land. It was claimed as
    // 'processing' above, so it must be released explicitly or it would sit
    // until the stale-claim sweep.
    if (!isPushConfigured()) {
        out.reason = 'vapid_not_configured_queued';
        if (outboxId) {
            try {
                await supabase
                    .from('push_outbox')
                    .update({ status: 'pending', claimed_at: null })
                    .eq('id', outboxId);
            } catch { /* the stale sweep is the backstop */ }
        }
        return out;
    }

    if (topic) {
        const reason = (await reserveOptionalPush(supabase,[{ id:outboxId, topic }])).get(outboxId);
        if (reason) {
            try {
                const { error } = await supabase.from('push_outbox').update({ status:'skipped',failure_reason:reason })
                    .eq('id',outboxId).eq('status','processing');
                if (error) throw error;
            } catch { return { ...out, reason:'suppression_unconfirmed' }; }
            return { ...out, skipped:true, reason };
        }
    }

    // -- 3. DELIVER ----------------------------------------------------------
    const payload = {
        title,
        body,
        url,
        tag: args.tag,
        icon: args.icon,
        badge: args.badge,
        image: args.image,
        requireInteraction: args.requireInteraction,
        actions: args.actions,
        data: { ...safeData, event, outboxId },
    };

    const delivery = await deliverPushNow(supabase, userId, payload);
    out.accepted = delivery.accepted;

    if (outboxId) {
        // NOTE: `attempts` is deliberately NOT written here. That column is
        // owned by claim_push_outbox_batch, which increments it on every claim.
        // Writing attempts:1 from the inline path reset the cron's counter and
        // broke the MAX_ATTEMPTS ceiling, so a permanently failing row could be
        // retried indefinitely.
        //
        // Every update is also scoped to .eq('status','processing') so we only
        // ever finalise the row WE claimed. If the stale sweep has already
        // released it to another runner, our late write is a no-op rather than
        // resurrecting a row that runner is mid-send on.
        try {
            if (delivery.accepted > 0) {
                await supabase
                    .from('push_outbox')
                    .update({ status: 'sent', sent_at: new Date().toISOString() })
                    .eq('id', outboxId)
                    .eq('status', 'processing');
            } else {
                const noSub = delivery.errors.some((e) => e.error === 'no_subscription');
                await supabase
                    .from('push_outbox')
                    .update({
                        // No devices is terminal for THIS send; anything else is
                        // released back to the queue for the cron to retry.
                        status: noSub ? 'skipped' : 'pending',
                        claimed_at: noSub ? undefined : null,
                        failure_reason: noSub
                            ? 'no_subscription'
                            : String(delivery.errors[0]?.error || 'inline_delivery_failed').slice(0, 300),
                    })
                    .eq('id', outboxId)
                    .eq('status', 'processing');
            }
        } catch { /* ignore */ }
    }

    out.sent = delivery.accepted > 0;
    out.reason = out.reason || (out.sent ? 'delivered' : 'queued_for_retry');
    return out;
}

export default { enqueuePush };
