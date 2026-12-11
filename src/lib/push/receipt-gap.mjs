/**
 * receipt-gap.mjs -- SERVER ONLY. Retire a silently dead Web Push subscription
 * at the moment of sending (2026-12-11).
 *
 * A 404/410 from the push service is retired where the answer arrives (the
 * `expired` branch of every sender). An iPhone home-screen subscription can
 * also die without either: Apple keeps answering 201 and nothing is shown.
 * The only witness is the service worker's receipt (last_receipt_at, written
 * by /api/push/receipt for every push it displays). So every provider-accepted
 * send is noted here, and Club Arena's public.fn_note_push_accepted
 * (migration 20261211142733) retires the subscription as
 * `no_receipt_<n>_sends` once THRESHOLD accepted sends and MIN_SPAN_HOURS have
 * passed without one receipt. Only webpush rows are counted; the Club Arena
 * app's FCM transport cannot acknowledge and is never retired here.
 *
 * Why 8 sends over 48 hours: a phone switched off for a weekend still answers
 * with receipts when it returns (the push service holds each message for its
 * TTL), and eight unanswered pushes across two days is not sleep. A wrong
 * retirement costs little: src/lib/push/subscription-repair.mjs treats the
 * reason as a system retirement, so the device silently re-subscribes on its
 * next open while permission is still granted.
 *
 * CONTRACT: never throws; returns true only when this call retired the row.
 */
export const THRESHOLD = 8;
export const MIN_SPAN_HOURS = 48;

export async function notePushAccepted(supabase, subscription) {
    try {
        if (!supabase || !subscription?.id) return false;
        if ((subscription.transport || 'webpush') !== 'webpush') return false;
        const { data, error } = await supabase.rpc('fn_note_push_accepted', {
            p_subscription_id: subscription.id, p_threshold: THRESHOLD, p_min_span_hours: MIN_SPAN_HOURS,
        });
        return !error && data?.retired === true;
    } catch {
        return false;
    }
}

export default { notePushAccepted, THRESHOLD, MIN_SPAN_HOURS };
