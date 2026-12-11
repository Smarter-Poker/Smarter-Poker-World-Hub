/**
 * Deliver the outbox committed by fn_send_message_once without creating a
 * second notification. Both an original send and its explicit retry use the
 * receipt-owned claim; the existing dispatcher can claim the same pending
 * rows, so only the successful claimant may call the provider.
 */
import { deliverPushNow } from './push-deliver';
import { loadGateContext, gateDecision, needsDailyCount, countSentTodayBatch } from './push-gate';
import { isPushConfigured } from './web-push';
import { isFcmConfigured } from './fcm';

const MAX_ATTEMPTS = 5;
const isUUID = value => typeof value === 'string'
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

async function finishClaim(supabase, row, values) {
    const { data, error } = await supabase.from('push_outbox')
        .update(values)
        .eq('id', row.id)
        .eq('status', 'processing')
        .eq('claimed_at', row.claimed_at)
        .select('id');
    // A silent no-op is an unconfirmed result too. Never let an old claimant
    // finalise a row after another request has obtained a newer claim.
    if (error || !Array.isArray(data) || data.length !== 1 || data[0]?.id !== row.id) {
        throw new Error('Message push result could not be confirmed');
    }
}

export async function deliverCommittedMessagePushes(supabase, senderId, requestId, expectedOutboxIds) {
    if (!supabase || !isUUID(senderId) || !isUUID(requestId)
        || !Array.isArray(expectedOutboxIds) || !expectedOutboxIds.every(isUUID)) {
        throw new Error('Invalid message push request');
    }
    const expected = new Set(expectedOutboxIds.map(id => id.toLowerCase()));
    if (expected.size !== expectedOutboxIds.length) throw new Error('Invalid message push request');
    if (expected.size === 0) return { claimed: 0, accepted: 0 };
    // Native FCM is a supported transport too. Unconfigured delivery must not
    // consume a claim or an attempt; the original rows remain pending.
    if (!isPushConfigured() && !isFcmConfigured()) return { claimed: 0, accepted: 0 };

    const { data: rows, error } = await supabase.rpc('fn_claim_message_push', {
        p_sender_id: senderId,
        p_request_id: requestId,
    });
    if (error || !Array.isArray(rows)) throw new Error('Message push claim could not be confirmed');
    const ids = new Set();
    for (const row of rows) {
        if (!isUUID(row?.id) || !expected.has(row.id.toLowerCase()) || !isUUID(row.recipient_user_id)
            || row.event !== 'new_message' || row.status !== 'processing'
            || typeof row.claimed_at !== 'string' || !Number.isFinite(Date.parse(row.claimed_at))
            || !Number.isInteger(row.attempts) || row.attempts < 1 || row.attempts > MAX_ATTEMPTS
            || ids.has(row.id.toLowerCase())) throw new Error('Invalid message push claim');
        ids.add(row.id.toLowerCase());
    }
    if (rows.length === 0) return { claimed: 0, accepted: 0 };

    let context, counts;
    try {
        // Missing preference rows retain the shared default. A failed read is
        // different: with durable originals available, defer rather than guess
        // whether the recipient opted out. This scopes strict reads to this
        // immediate path; it does not change the existing generic dispatcher.
        context = await loadGateContext(supabase, rows.map(row => row.recipient_user_id), { strict: true });
        const capped = rows.filter(row => needsDailyCount(context.get(row.recipient_user_id), row.event));
        counts = await countSentTodayBatch(supabase, capped.map(row => row.recipient_user_id), { strict: true });
    } catch {
        // No provider has been called. Return only our own unused attempts;
        // never reset a later claimant's count or strand another recipient
        // because one release fails. A failed release remains durably claimed.
        const releases = await Promise.allSettled(rows.map(row => finishClaim(supabase, row, {
            status: 'pending', claimed_at: null, attempts: row.attempts - 1,
            failure_reason: 'message_push_consent_unavailable',
        })));
        const unconfirmed = releases.filter(result => result.status === 'rejected').length;
        throw new Error(`Message push consent could not be confirmed; ${unconfirmed} release(s) unconfirmed`);
    }

    const results = await Promise.allSettled(rows.map(async row => {
        const gate = gateDecision(context.get(row.recipient_user_id), row.event, {
            sentToday: counts.get(row.recipient_user_id) || 0,
        });
        if (!gate.allowed) {
            await finishClaim(supabase, row, { status: 'skipped', failure_reason: gate.reason });
            return 0;
        }
        const delivery = await deliverPushNow(supabase, row.recipient_user_id, {
            title: row.title,
            body: row.body,
            url: row.url,
            tag: row.tag || undefined,
            icon: row.icon_url || undefined,
            badge: row.badge_url || undefined,
            image: row.image_url || undefined,
            data: { event: row.event, outboxId: row.id },
        });
        if (!delivery || !Number.isInteger(delivery.accepted) || delivery.accepted < 0
            || !Array.isArray(delivery.errors)) throw new Error('Message push provider result could not be confirmed');
        if (delivery.accepted > 0) {
            await finishClaim(supabase, row, {
                status: 'sent', sent_at: new Date().toISOString(), failure_reason: null,
            });
        } else {
            const noSubscription = delivery.errors.some(item => item.error === 'no_subscription');
            const exhausted = row.attempts >= MAX_ATTEMPTS;
            await finishClaim(supabase, row, {
                status: noSubscription ? 'skipped' : exhausted ? 'failed' : 'pending',
                ...(!noSubscription && !exhausted ? { claimed_at: null } : {}),
                failure_reason: noSubscription ? 'no_subscription'
                    : String(delivery.errors[0]?.error || 'inline_delivery_failed').slice(0, 300),
            });
        }
        return delivery.accepted;
    }));
    const incomplete = results.filter(result => result.status === 'rejected');
    if (incomplete.length > 0) {
        // Await every claimed recipient before returning; one failed device
        // must not abandon the other in-flight sends when the route completes.
        throw new Error(`Message push delivery incomplete for ${incomplete.length} committed row(s)`);
    }
    return { claimed: rows.length, accepted: results.reduce((total, result) => total + result.value, 0) };
}
