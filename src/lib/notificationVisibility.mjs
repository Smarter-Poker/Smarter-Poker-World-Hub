// A pre-destination feed can contain retained operational originals. Do not
// paint that cached personal list after the destination cutover.
import { isOwnerOperationalRow } from './notifications/ownerOperationalClassifier.mjs';

import { mayDeliverNotification, isPushOnlyNotification } from './notifications/deliveryPolicy.mjs';

const CACHE_VERSION = 6;
const CACHE_MAX_AGE_MS = 300_000;

// Chat/conversation messages belong in Messenger, never in the Notifications
// bell feed or bell unread count. Keep `new_message` rows in public.notifications
// only so Realtime live-message popups (Club Arena MessageAlertsHost) and push
// nudges keep working, while every Notifications feed/list/count surface hides them.
export const CHAT_MESSAGE_NOTIFICATION_TYPES = Object.freeze([
    'new_message',
    'message',
    'messenger_message',
    'direct_message',
]);

export const FEED_HIDDEN_NOTIFICATION_TYPES = Object.freeze([
    'accounting_invoice_detail',
    ...CHAT_MESSAGE_NOTIFICATION_TYPES,
]);

export const FEED_VISIBLE_TYPE_OR_FILTER = `type.is.null,type.not.in.(${FEED_HIDDEN_NOTIFICATION_TYPES.join(',')})`;

export function isChatMessageNotification(row) {
    const type = typeof row?.type === 'string' ? row.type.trim().toLowerCase() : '';
    return CHAT_MESSAGE_NOTIFICATION_TYPES.includes(type);
}

// `/api/notifications/feed` reads from the `personal_notifications` view,
// which already excludes the owner's routed operational originals (its own
// WHERE clause, independent of role/RLS-bypass — see
// supabase/components/owner-operational-notification-destination.sql). But
// two components subscribe to RAW `postgres_changes` INSERT/UPDATE events on
// `public.notifications` instead (src/components/notifications/
// HubNotificationsFeed.jsx, src/hooks/useUnreadCount.jsx), and paint or count
// whatever payload the socket delivers without ever calling that view or the
// feed API. Whether Supabase Realtime honours the table's RESTRICTIVE
// `personal_notification_destination` policy for every one of those payloads
// is exactly the kind of provider behaviour CLAUDE.md 10.86 says never to
// take on faith. This filter is the client-side backstop: even if a routed
// operational row's INSERT reaches the socket anyway, it must never be
// painted into the owner's own feed. `userId` is required so a non-owner's
// identically-typed row (there is no such thing today, but this must not
// silently start hiding a normal customer's own financial_incident-shaped
// row if one is ever added) is never affected.
// A type the player turned off is never shown (Dan, 2026-12-17). The shared
// database stores such a row already read with data.turned_off = true (Club
// Arena migration 20261218015640) instead of dropping it, because producers
// read their row back. Realtime payloads and cached lists carry the marker, so
// this predicate keeps every client surface from painting the row.
export function isStoredTurnedOff(row) {
    const v = row?.data && typeof row.data === 'object' ? row.data.turned_off : undefined;
    return v === true || v === 'true';
}

// Retain old ticket records for audit, but only show the membership receipt.
// The ticket producer used camelCase identity and risk fields. The receipt,
// player welcome and separate payout events have different payloads.
const TICKET_FIELDS = ['inviteCode', 'userId', 'clubId', 'riskLevel'];
export const NOT_TICKET_SIGNUP_OR_FILTER = [
    'type.is.null', 'type.neq.club_invite_joined', ...TICKET_FIELDS.map(key => `data->>${key}.is.null`),
].join(',');

export function isVisibleNotification(row, userId, dismissedOnly = false) {
    // Independent of push preferences. Keep the stored receipt for audit and deduplication.
    if (String(row?.data?.in_app_disabled) === 'true' || String(row?.data?.join_fixture) === 'true') return false;
    if ((String(row?.data?.join_dismissed) === 'true') !== dismissedOnly) return false;
    if (dismissedOnly && !['club_invite_joined', 'member_joined'].includes(row.type)) return false;
    if (row?.type === 'club_invite_joined' && TICKET_FIELDS.every(key => row.data?.[key] != null)) return false;
    const ledgerHidden = row?.data?._push === 'ledger_only' && row?.type !== 'diamond_spin_settlement';
    return !!row && !isStoredTurnedOff(row) && mayDeliverNotification(userId, row) && !isPushOnlyNotification(row) && !isChatMessageNotification(row) && row.type !== 'accounting_invoice_detail' && !ledgerHidden && !isOwnerOperationalRow(userId, row);
}

// Join details are role-dependent and may have been dismissed on another
// device. Authorize them afresh on open, including for caches from old builds.
function cacheable(row, userId) {
    return isVisibleNotification(row, userId) && !row.joinNotice && !row.data?.join_delivery &&
        row.type !== 'club_invite_joined' && row.type !== 'member_joined';
}

export function notificationCache(rows, userId, now = Date.now()) {
    if (!userId) return null;
    const visible = rows.filter((row) => cacheable(row, userId)).slice(0, 30);
    return JSON.stringify(visible.map((row, index) => index === 0 ? {
        ...row, _cache_ts: now, _cache_user: userId, _cache_version: CACHE_VERSION,
    } : row));
}

export function readNotificationCache(raw, userId, now = Date.now()) {
    if (!raw || !userId) return null;
    try {
        const rows = JSON.parse(raw);
        const first = Array.isArray(rows) ? rows[0] : null;
        const age = now - first?._cache_ts;
        if (!first || first._cache_version !== CACHE_VERSION || first._cache_user !== userId ||
            !Number.isFinite(age) || age < 0 || age >= CACHE_MAX_AGE_MS) return null;
        return rows.filter((row) => cacheable(row, userId));
    } catch { return null; }
}
