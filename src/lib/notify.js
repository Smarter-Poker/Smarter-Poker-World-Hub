/**
 * notify.js -- SERVER ONLY. THE master notification gateway.
 *
 * PepNationLab parity clone (2026-08-19 handoff). One call fires BOTH pipelines:
 *   Branch A: INSERT into public.notifications  -> Supabase Realtime -> header
 *             bell rings via useUnreadCount's postgres_changes channel.
 *   Branch B: enqueuePush() -> push_outbox + inline VAPID web push -> phone.
 *
 * DESIGN RULE 1: feature code calls notify() (or a typed helper below), never
 * raw INSERTs into notifications, never enqueuePush() directly. That keeps the
 * audit trail unified and the two pipelines in lockstep.
 *
 * DESIGN RULE 6: never throws. A notification failure must never break the
 * primary operation (a hand finishing, a message sending).
 *
 * smarter.poker ADAPTATIONS vs the PepNationLab original:
 *   - The notifications table already existed here with columns
 *     (title, message, data, action_url, link, read, is_read). We write those,
 *     not the PNL (title, body, url) shape. read_at is kept in sync by the
 *     trg_sync_notification_read_state DB trigger.
 *   - In-memory API caches (feed + unread count) must be invalidated on every
 *     insert or the header badge serves stale data for up to its TTL.
 */

import { mayDeliverNotification, isPushOnlyNotification, PLATFORM_ALERT_RECIPIENTS } from './notifications/deliveryPolicy.mjs';
import { randomUUID } from 'node:crypto';
import { enqueuePush } from './push/push-enqueue';
import { isOwnerOperationalNotification, retryOwnerNotificationDestination, ROUTED_REASON } from './push/operational-push-routing.mjs';
import { ALERT_TASK_ID } from './operationalAlerts.mjs';

// Lazy so importing notify.js from a non-API context can't explode on the
// pages/api module graph. These modules only hold in-memory Maps + handlers.
function invalidateCaches(userId) {
    try {
        // eslint-disable-next-line global-require
        const { invalidateFeedCache } = require('../../pages/api/notifications/feed');
        if (typeof invalidateFeedCache === 'function') invalidateFeedCache(userId);
    } catch { /* cache module unavailable -- harmless */ }
    try {
        // eslint-disable-next-line global-require
        const { invalidateUnreadCache } = require('../../pages/api/notifications/unread-count');
        if (typeof invalidateUnreadCache === 'function') invalidateUnreadCache(userId);
    } catch { /* harmless */ }
}

const TITLE_MAX = 120;
const BODY_MAX = 500;

/**
 * Fire a notification through both pipelines.
 *
 * @param {object} supabase  service-role Supabase client
 * @param {object} args {
 *   userId    -- recipient auth.users id (required)
 *   type      -- notifications.type value (see src/lib/push/push-prefs.js)
 *   title     -- short heading (<=120 chars)
 *   body      -- longer text (<=500 chars) -> notifications.message
 *   url       -- deep link -> notifications.action_url + push click target
 *   data      -- optional jsonb payload -> notifications.data
 *   actorId   -- optional actor -> notifications.actor_id
 *   withPush  -- default true. false = in-app bell only (design rule 2:
 *                one event = one push; features that already push set false)
 *   tag       -- push replacement/dedup tag
 *   event     -- push gate key override (defaults to `type`)
 *   requireInteraction, actions, relatedEntityId -- push extras
 * }
 * @returns {Promise<{ ok, notificationId, push }>}  never throws
 */
export async function notify(supabase, args = {}) {
    const out = { ok: false, notificationId: null, push: null };
    if (!supabase || !args.userId || !args.type || !args.title) {
        // Silently dropping notifications is how a feature "works on my machine"
        // and never fires in production. Say something.
        console.warn('[notify] dropped -- missing required field:', {
            hasClient: Boolean(supabase),
            userId: args.userId || null,
            type: args.type || null,
            title: args.title || null,
        });
        return out;
    }

    if (!mayDeliverNotification(args.userId, args)) {
        return { ...out, refused: 'platform_alert_recipient_not_allowed' };
    }
    if (isPushOnlyNotification(args)) {
        try {
            out.push = await enqueuePush(supabase, { ...args, event: args.type });
            out.ok = Boolean(out.push?.outboxId || out.push?.sent);
            out.destination = 'push_only';
        } catch (error) {
            console.warn('[notify] push-only delivery failed:', error?.message || error);
        }
        return out;
    }

    const title = String(args.title).slice(0, TITLE_MAX);
    const body = args.body ? String(args.body).slice(0, BODY_MAX) : null;
    const url = args.url || null;
    const wantsPush = args.withPush !== false;
    const operational = isOwnerOperationalNotification(args.userId, {
        type: args.type, title, data: args.data,
    });
    // Store-only delivery (Club Arena migration 20260927235053): the database
    // captures an owner-operational original into its operational destination
    // and writes NO personal row, so INSERT ... RETURNING returns nothing for
    // it (before that migration is installed, the row comes back carrying the
    // id sent). The gateway therefore names the row itself and confirms the
    // destination by that exact id. Ordinary rows keep the database default.
    const routedId = operational ? randomUUID() : null;

    // Stamp how push was handled for this row. The DB trigger
    // fn_mirror_notification_to_push_outbox mirrors every UNMARKED notification
    // into push_outbox -- that bridge is what makes the 21 API routes and the
    // friend-request DB triggers push-enabled without touching them. Rows that
    // came through here are already decided, so they must carry a marker:
    //   'inline' -> enqueuePush below is handling it (mirroring = double send)
    //   'none'   -> caller passed withPush:false and means it (bell only)
    const notifData = { ...(args.data || {}), _push: wantsPush ? 'inline' : 'none' };

    // -- Branch A: in-app bell ------------------------------------------------
    let inserted = false;
    let duplicateConflict = false;
    try {
        const { data, error } = await supabase
            .from('notifications')
            .insert({
                ...(routedId ? { id: routedId } : {}),
                user_id: args.userId,
                type: args.type,
                title,
                message: body,
                // Both columns: `action_url` is what this gateway has always
                // written, `link` is what older readers in the repo expect.
                // The feed coalesces them, but anything reading `.link`
                // directly would otherwise get null.
                action_url: url,
                link: url,
                data: notifData,
                actor_id: args.actorId || null,
                read: false,
                is_read: false,
            })
            // PLURAL ON PURPOSE: awaited without .single() or .maybeSingle().
            // A routed original comes back as no row at all. A singular
            // request is one sent with Accept: application/vnd.pgrst.object+json,
            // which .single() always sends and .maybeSingle() sends for an
            // insert in @supabase/postgrest-js 1.x; PostgREST rolls that
            // transaction back when it returns zero rows (406, PGRST116),
            // erasing the captured destination and its receipt. The locked
            // 2.112.4 maybeSingle() only counts rows in the client, so it
            // would not - but a plural request keeps this gateway correct
            // whichever client is installed.
            .select('id');
        if (error) {
            if (String(error.code || '') === '23505') {
                duplicateConflict = true;
            }
            console.warn('[notify] notifications insert failed:', error.message);
        } else {
            // The row the database returned; a routed original under
            // store-only delivery returns none. The owner-operational branch
            // below names its original by the confirmed destination instead.
            const row = Array.isArray(data) ? data[0] : data;
            // A BEFORE INSERT policy can intentionally suppress the entire
            // delivery. An inline push must not bypass that decision.
            if (!operational && !row?.id) {
                if (wantsPush) out.push = { sent: false, skipped: true, reason: 'notification_suppressed' };
                return out;
            }
            out.notificationId = row?.id || null;
            out.ok = true;
            inserted = true;
            invalidateCaches(args.userId);
        }
    } catch (e) {
        console.warn('[notify] notifications insert threw:', e?.message || e);
    }

    // The DB destination outbox handles both in-app-only and pushed operational
    // originals. Do not emit a second inline push after that transaction. Read
    // its actual receipt: a notification INSERT alone is not queue acceptance,
    // and a failed or thrown INSERT is not proof that nothing was stored - the
    // transaction can commit and its response still be lost in transit. So the
    // destination is read by the id the gateway chose whatever the INSERT
    // answered, and that read alone decides: ok means the destination and its
    // receipt are confirmed, and notificationId is set only once the
    // destination is. There is never a personal push fallback.
    if (operational) {
        out.destination = 'operational_task';
        out.operationalEventId = null;
        out.ok = false;
        if (inserted && out.notificationId !== null && out.notificationId !== routedId) {
            console.warn('[notify] operational insert answered with an id the gateway did not send');
        }
        out.notificationId = null;
        try {
            const { data: destination, error } = await supabase
                .from('operational_notification_destinations')
                .select('notification_id,target_task_id,inbox_event_id')
                .eq('notification_id', routedId)
                .eq('target_task_id', ALERT_TASK_ID)
                .abortSignal(AbortSignal.timeout(9000))
                .maybeSingle();
            if (error || destination?.notification_id !== routedId
                || destination.target_task_id !== ALERT_TASK_ID
                || (destination.inbox_event_id !== null
                    && (!Number.isSafeInteger(destination.inbox_event_id) || destination.inbox_event_id <= 0))) {
                throw new Error('Operational destination was not acknowledged');
            }
            if (!inserted) console.warn('[notify] operational original is durable despite the failed insert');
            out.notificationId = routedId;
            out.operationalEventId = destination.inbox_event_id || null;
            if (out.operationalEventId === null) {
                const retry = await retryOwnerNotificationDestination(supabase, routedId);
                out.operationalEventId = retry.eventId;
                if (retry.error) console.warn('[notify] operational original remains pending:', retry.error);
            }
            // A stored pending original is not a completed route to the
            // investigation queue. Retain it but tell the caller the truth.
            out.ok = out.operationalEventId !== null;
            if (wantsPush) out.push = { sent: false, skipped: true,
                reason: out.operationalEventId ? ROUTED_REASON : 'operational_inbox_pending' };
        } catch (error) {
            out.ok = false;
            console.warn('[notify] operational destination confirmation failed:', error?.message || error);
        }
        return out;
    }

    // -- Branch B: web push ---------------------------------------------------
    // Mirror the actor sources checked by fn_notification_delivery_guard.
    // A lost insert response gives us no evidence that this actor was allowed.
    const requiresReceipt = args.actorId || ['member_joined', 'club_invite_joined',
        'new_message', 'friend_accept', 'comment', 'like', 'home_game_new', 'home_game_cancelled',
        'home_group_announcement'].includes(args.type) ||
        ['referee_id', 'actor_id', 'newUserId', 'sender_id', 'friend_id', 'liker_id', 'commenter_id']
            .some(key => args.data?.[key]);
    if (wantsPush && !inserted && !duplicateConflict && requiresReceipt) {
        out.push = { sent: false, skipped: true, reason: 'notification_unconfirmed' };
    } else if (wantsPush && duplicateConflict) {
        out.push = { sent: false, skipped: true, reason: 'duplicate_notification' };
    } else if (wantsPush) {
        try {
            out.push = await enqueuePush(supabase, {
                userId: args.userId,
                title,
                body: body || '',
                url: url || '/hub',
                event: args.data?.audience === 'platform_admin' ? 'platform_admin_alert' : args.event || args.type,
                data: args.data,
                tag: args.tag,
                // Identity beats decoration: an avatar as the icon makes a push
                // recognisable on a lock screen in a way the app name never is.
                icon: args.icon,
                image: args.image,
                requireInteraction: args.requireInteraction,
                actions: args.actions,
                relatedEntityId: args.relatedEntityId,
            });
            // NOTE: deliberately does NOT set out.ok. `ok` means the in-app
            // notification row landed. A push that was correctly suppressed by
            // the user's own preferences is not a failure, and a push that
            // succeeded does not make a failed bell insert a success.
        } catch (e) {
            console.warn('[notify] enqueuePush threw:', e?.message || e);
        }
    }

    return out;
}

// ═══════════════════════════════════════════════════════════════════════════
// TYPED HELPERS -- call these from API routes. Poker-domain equivalents of the
// PepNationLab order/commission helpers.
// ═══════════════════════════════════════════════════════════════════════════

export function notifyNewMessage(supabase, recipientId, senderName, preview, conversationId, senderAvatarUrl, senderId) {
    return notify(supabase, {
        userId: recipientId,
        type: 'new_message',
        title: `Message from ${senderName}`,
        body: preview,
        url: conversationId ? `/hub/messenger?conversation=${encodeURIComponent(conversationId)}` : '/hub/messenger',
        tag: conversationId ? `msg-${conversationId}` : 'msg',
        // The sender's avatar, not the app logo. On a lock screen the face is
        // what tells you whether this is worth opening; "Smarter Poker" on every
        // notification tells you nothing. Falls back to the default icon when
        // the profile has no avatar.
        icon: senderAvatarUrl || undefined,
        // The sender is the actor. Recording it (actor_id plus senderId in
        // data) lets the bell and the feed show who wrote; the photo comes
        // from the actor's profile, which the feed already joins.
        actorId: senderId || undefined,
        data: {
            conversationId,
            ...(senderId ? { senderId } : {}),
        },
    });
}

export function notifyFriendRequest(supabase, recipientId, requesterName, requesterId) {
    return notify(supabase, {
        userId: recipientId,
        type: 'friend_request',
        title: 'New friend request',
        body: `${requesterName} wants to connect`,
        url: '/hub/friends',
        actorId: requesterId,
    });
}

export function notifyFriendAccepted(supabase, recipientId, accepterName, accepterId) {
    return notify(supabase, {
        userId: recipientId,
        type: 'friend_accept',
        title: 'Friend request accepted',
        body: `${accepterName} accepted your request`,
        url: '/hub/friends',
        actorId: accepterId,
    });
}

export function notifyTournamentStarting(supabase, userId, tournamentName, startsInMinutes, url) {
    return notify(supabase, {
        userId,
        type: 'tournament_starting',
        title: 'Tournament starting',
        body: `${tournamentName} begins in ${startsInMinutes} minutes`,
        url: url || '/hub/tournaments',
        // Per-tournament: a constant tag would make a second tournament's
        // alert silently replace the first on the lock screen.
        tag: `tournament-start:${tournamentName || 'any'}`,
        requireInteraction: true,
    });
}

export function notifyLateRegClosing(supabase, userId, tournamentName, url) {
    return notify(supabase, {
        userId,
        type: 'late_reg_closing',
        title: 'Late registration closing',
        body: `Last call to enter ${tournamentName}`,
        url: url || '/hub/tournaments',
        tag: `late-reg:${tournamentName || 'any'}`,
    });
}

export function notifyTableInvite(supabase, userId, inviterName, tableName, url) {
    return notify(supabase, {
        userId,
        type: 'table_invite',
        title: 'Table invite',
        body: `${inviterName} invited you to ${tableName}`,
        url: url || '/hub/club-arena/',
    });
}

/**
 * NOT THE LIVE PRODUCER, and worth knowing before you read a dashboard.
 *
 * Every seat offer in production comes from the Club Arena engine instead
 * (server/src/services/supabase/seats.ts, notifyWaitlistSeatOpen), which
 * writes `type: 'waitlist_seat_open'`. This helper has no callers and emits
 * `seat_open`. Both resolve to the same canonical key through EVENT_ALIASES
 * in src/lib/push/push-prefs.js, so a preference set against one governs the
 * other -- but push_outbox.event will read `waitlist_seat_open` for real
 * traffic, and any query that groups on the raw string needs that name.
 *
 * Kept rather than deleted because it is correct and a hub-side seat offer is
 * plausible. If you call it, nothing else has to change.
 */
export function notifySeatOpen(supabase, userId, tableName, url) {
    return notify(supabase, {
        userId,
        type: 'seat_open',
        title: 'Your seat is ready',
        body: `A seat opened at ${tableName}`,
        url: url || '/hub/club-arena/',
        requireInteraction: true,
        tag: `seat-open:${tableName || 'any'}`,
    });
}

export function notifyClubAnnouncement(supabase, userId, clubName, preview, url) {
    return notify(supabase, {
        userId,
        type: 'club_announcement',
        title: `${clubName} announcement`,
        body: preview,
        url: url || '/hub/club-arena/',
    });
}

export function notifyDiamondsReceived(supabase, userId, amount, fromName) {
    return notify(supabase, {
        userId,
        type: 'diamond_received',
        title: 'Diamonds received',
        body: fromName ? `${fromName} sent you ${Number(amount).toLocaleString()} diamonds` : `${Number(amount).toLocaleString()} diamonds landed in your account`,
        url: '/hub/diamond-store',
    });
}

export function notifyBonus(supabase, userId, title, body, url) {
    return notify(supabase, {
        userId,
        type: 'bonus',
        title: title || 'Bonus unlocked',
        body: body || '',
        url: url || '/hub',
    });
}

export function notifyAchievement(supabase, userId, achievementName, url) {
    return notify(supabase, {
        userId,
        type: 'achievement',
        title: 'Achievement unlocked',
        body: achievementName,
        url: url || '/hub/club-arena/',
    });
}

export function notifyDailyChallenge(supabase, userId, title, body) {
    return notify(supabase, {
        userId,
        type: 'daily_challenge',
        title: title || 'Daily challenges are live',
        body: body || 'A fresh set of challenges just dropped',
        url: '/hub/club-arena/',
        tag: 'daily-challenge', // constant on purpose: one per day, collapsing is correct
    });
}

export function notifyVip(supabase, userId, title, body) {
    return notify(supabase, {
        userId,
        type: 'vip',
        title,
        body: body || '',
        url: '/hub/promotions',
    });
}

export function notifyLiveStarted(supabase, userId, streamerName, url) {
    return notify(supabase, {
        userId,
        type: 'live',
        title: `${streamerName} is live`,
        body: 'Tap to watch the stream',
        url: url || '/hub/lives',
        tag: `live:${streamerName || 'any'}`,
    });
}

export function notifyVenueAlert(supabase, userId, title, body, url) {
    return notify(supabase, {
        userId,
        type: 'venue_alert',
        title,
        body: body || '',
        url: url || '/hub/poker-near-me/lobby',
    });
}

export function notifySystem(supabase, userId, title, body, url) {
    return notify(supabase, {
        userId,
        type: 'system',
        title,
        body: body || '',
        url: url || '/hub',
    });
}

/**
 * Fan out only to the owner's two verified accounts. Used by push-health and
 * platform alerts. skipUserIds avoids self-notifying the triggering admin.
 */
export async function notifyAdmins(supabase, { type = 'system', title, body, url, skipUserIds = [] } = {}) {
    try {
        const { data: admins, error } = await supabase
            .from('profiles')
            .select('id')
            .in('id', PLATFORM_ALERT_RECIPIENTS)
            .limit(50);
        if (error || !admins) return { ok: false, sent: 0 };
        const skip = new Set(skipUserIds);
        let sent = 0;
        for (const a of admins) {
            if (skip.has(a.id)) continue;
            // Sequential on purpose: 50 admins max, and parallel fan-out here can
            // exhaust the Supabase connection pool inside a hot API route.
            // eslint-disable-next-line no-await-in-loop
            const delivered = await notify(supabase, { userId: a.id, type, title, body, url, data: { audience: 'platform_admin' } });
            if (delivered.ok) sent += 1;
        }
        return { ok: true, sent };
    } catch (e) {
        console.warn('[notify] notifyAdmins threw:', e?.message || e);
        return { ok: false, sent: 0 };
    }
}

export default notify;
