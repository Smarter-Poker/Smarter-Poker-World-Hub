/** Shared unread badges. Reads use the same server visibility rules as the
 * inboxes. Explicit persisted-read events refresh once and invalidate stale
 * requests; the existing visible-tab interval only observes incoming activity.
 */

import { useState, useEffect, useRef, createContext, useContext } from 'react';
import { isLiveInvite, liveInviteHref } from '../lib/messenger/liveInvite.mjs';
import { supabase } from '../lib/supabase';
import { getAuthUser } from '../lib/authUtils';
import { listenBroadcast, broadcastSync, BROADCAST_TAB_ID } from '../lib/broadcastSync';
import { getHeaderStats, invalidateHeaderStats } from '../lib/headerStats';
import toast from '../stores/toastStore';
import { requestPushNudge } from '../lib/push/enrollment-nudge.mjs';
// The dock announces incoming messages with this same-tab event
// (src/lib/messenger/refreshGate.mjs, MESSENGER_ACTIVITY_EVENT). Spelled here
// rather than imported: this hook is in pages/_app.js's static module graph,
// which is capped (otc-tier8 law), and the gate module is the dock's.
export const MESSENGER_ACTIVITY_EVENT = 'sp:messenger-activity';

// Slow drift check for activity no event reports (see CHANGE-DRIVEN BADGES).
export const UNREAD_DRIFT_CHECK_MS = 120000;
// No pointer, key, scroll or touch for this long: stop the drift check until
// the person is back (their first input runs the check it skipped).
export const UNREAD_IDLE_AFTER_MS = 10 * 60 * 1000;
const UNREAD_INPUT_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'];


const UnreadContext = createContext({
    unreadCount: 0,
    messageCount: 0,
    notificationCount: 0,
    total: 0,
    refreshUnread: () => { },
    refreshNotifications: () => { },
});

export function UnreadProvider({ children }) {
    const [messageCount, setMessageCount] = useState(0);
    const [notificationCount, setNotificationCount] = useState(0);
    const [userId, setUserId] = useState(null);
    const notifDebounceRef = useRef(null);
    const [messengerUnread, setMessengerUnread] = useState(null);
    const identityRef = useRef(userId);
    identityRef.current = userId;
    const refreshSequence = useRef(0);

    // Resolve the current user — and KEEP resolving it.
    // BUGFIX (header-audit #4): this was a single localStorage read on mount.
    // UnreadProvider mounts at app root, i.e. BEFORE login, so after an SPA sign-in with
    // no full reload userId stayed null forever: both refresh functions early-returned,
    // no realtime channel was ever created, and BOTH header badges read 0 for the entire
    // session. Symmetrically, sign-out never cleared it, so the previous user's counts
    // persisted on a shared device. Seed from localStorage for instant paint, then track
    // auth properly. Note we only clear on an explicit SIGNED_OUT — INITIAL_SESSION can
    // legitimately arrive with a null session while localStorage still holds a valid
    // user (the navigator.locks AbortError path), and clearing there would regress.
    useEffect(() => {
        const seed = getAuthUser();
        if (seed?.id) setUserId(seed.id);

        let sub = null;
        try {
            const { data } = supabase.auth.onAuthStateChange((event, session) => {
                if (event === 'SIGNED_OUT') { setUserId(null); return; }
                const next = session?.user?.id || getAuthUser()?.id || null;
                setUserId(prev => (prev === next ? prev : next));
            });
            sub = data?.subscription || null;
        } catch (e) {
            console.warn('[UnreadProvider] auth subscription failed:', e?.message || e);
        }
        return () => { try { sub?.unsubscribe(); } catch (_) { /* already gone */ } };
    }, []);

    // One authoritative snapshot serves both badges and the club tab counts.
    // Explicit read events invalidate in-flight pre-read responses as well.
    const refreshCounts = async (opts = {}) => {
        if (!userId) return;
        const requestId = ++refreshSequence.current;
        if (opts?.invalidate) invalidateHeaderStats();
        try {
            const result = await getHeaderStats({ userId, force: opts === true || opts?.force === true });
            if (identityRef.current !== userId || requestId !== refreshSequence.current) return;
            if (!result?.success || typeof result.unreadMessages !== 'number' || typeof result.notificationCount !== 'number') {
                throw new Error('Unread Counts Unavailable');
            }
            setMessageCount(result.unreadMessages);
            setNotificationCount(result.notificationCount);
            setMessengerUnread(result.messengerUnread || null);
            return result;
        } catch (error) {
            console.warn('[UnreadProvider] Count refresh failed:', error?.message || error);
        }
    };
    const refreshUnread = () => refreshCounts({ force: true, invalidate: true });
    const refreshNotifications = (opts) => refreshCounts(opts);

    // Refresh on mount and when userId changes
    useEffect(() => {
        setMessageCount(0);
        setNotificationCount(0);
        setMessengerUnread(null);
        ++refreshSequence.current;
        invalidateHeaderStats();
        if (userId) {
            refreshNotifications();

            // ── Realtime subscription: notifications ───────────────────────
            // BUG-FIX-LIVE-6: subscribe to notifications inserts for THIS user
            // so both the global header bell AND the bottom-nav Alerts tab
            // receive the same update event in real time.
            //
            const scheduleNotifRefresh = () => {
                if (notifDebounceRef.current) clearTimeout(notifDebounceRef.current);
                notifDebounceRef.current = setTimeout(() => {
                    notifDebounceRef.current = null;
                    refreshCounts({ force: true, invalidate: true });
                }, 300);
            };

            let notifChannel = null;
            try {
                const notifSuffix = Math.random().toString(36).slice(2, 8);
                notifChannel = supabase
                    .channel(`unread-notifications:${userId}:${notifSuffix}`)
                    .on('postgres_changes', {
                        event: 'INSERT',
                        schema: 'public',
                        table: 'notifications',
                        filter: `user_id=eq.${userId}`,
                    }, (payload) => {
                        scheduleNotifRefresh();
                        // A received message is the moment an alert is most
                        // obviously useful. The shared policy decides whether
                        // an ask may actually appear (never when push is on,
                        // turned off, blocked, or asked within the last day).
                        if (payload.new && payload.new.type === 'new_message') {
                            requestPushNudge('message_received');
                        }
                        if (
                            payload.new &&
                            payload.new.type === 'waitlist_seat_open' &&
                            typeof window !== 'undefined' &&
                            !window.location.pathname.startsWith('/hub/club-arena')
                        ) {
                            const data = payload.new.data || {};
                            const tid = data.table_id || data.tableId;
                            if (tid) {
                                window.location.assign(
                                    `/hub/club-arena/table/${encodeURIComponent(String(tid))}?buyin=1`
                                );
                            }
                        }
                        if (payload.new && payload.new.type === 'live_invite') {
                            const data = payload.new.data || {};
                            const content = data.content || '';
                            const senderName = data.sender_name || 'Someone';
                            if (isLiveInvite(content)) {
                                const joinUrl = liveInviteHref(content);
                                toast.action(
                                    `🎥 ${senderName} invited you to join their live stream as a guest co-host!`,
                                    () => {
                                        window.location.href = joinUrl;
                                    },
                                    'info'
                                );
                            }
                        }
                    })
                    .on('postgres_changes', {
                        event: 'UPDATE',
                        schema: 'public',
                        table: 'notifications',
                        filter: `user_id=eq.${userId}`,
                    }, () => {
                        // Mark-as-read updates — recalculate the count, since UPDATE
                        // payloads don't tell us whether `read` flipped.
                        // PERF (header-audit #9): Supabase emits ONE event per row, so a
                        // mark-all over 40 notifications used to fire 40 concurrent count
                        // queries. Coalesce them.
                        scheduleNotifRefresh();
                    })
                    .on('postgres_changes', {
                        event: 'DELETE',
                        schema: 'public',
                        table: 'notifications',
                        filter: `user_id=eq.${userId}`,
                    }, () => {
                        scheduleNotifRefresh();
                    })
                    .on('postgres_changes', {
                        event: 'INSERT',
                        schema: 'public',
                        table: 'club_notice_board',
                    }, (payload) => {
                        if (payload?.new?.author_id && payload.new.author_id !== userId) {
                            scheduleNotifRefresh();
                        }
                    })
                    .subscribe();
            } catch (realtimeErr) {
                console.warn('[UnreadProvider] notifications realtime subscription failed - falling back to polling:', realtimeErr);
            }

            // BroadcastChannel for cross-tab sync (instantly updates other tabs when read)
            const cleanupUnreadSync = listenBroadcast('smarter_poker_unread_sync', (msg) => {
                if (msg === 'refresh_unread') {
                    refreshUnread();
                }
            });

            const cleanupNotificationSync = listenBroadcast('smarter_poker_notif_sync', msg => {
                if (msg?.tabId === BROADCAST_TAB_ID) return;
                refreshCounts({ force: true, invalidate: true });
            });

            // CHANGE-DRIVEN BADGES (2026-12-05). This was a forced full
            // get-header-stats read every 30 seconds per visible tab - about a
            // dozen database requests each, the World Hub's largest polling
            // load (2026-12-05 23:00-23:10 UTC edge logs: ~135 header reads in
            // ten minutes). The badge now refreshes when something happens:
            //   - a notification row for this user (direct messages write one;
            //     the realtime channel above),
            //   - an incoming message the dock's existing realtime listener saw
            //     (MESSENGER_ACTIVITY_EVENT, same tab, no new subscription),
            //   - a cross-tab read or notification broadcast,
            //   - the tab becoming visible again.
            // The interval stays only as a slow drift check for activity none of
            // those sees (an invoice written by a database job, a page without
            // the dock), and it never runs for a hidden tab or an idle person.
            const isHidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';
            let lastInputAt = Date.now();
            let missedWhileIdle = false;
            const tick = () => {
                if (isHidden()) return;
                if (Date.now() - lastInputAt > UNREAD_IDLE_AFTER_MS) { missedWhileIdle = true; return; }
                // force: a drift-correction tick must never be answered from the
                // shared short-lived result cache.
                refreshNotifications({ force: true });
            };
            const interval = setInterval(tick, UNREAD_DRIFT_CHECK_MS);
            const onInput = () => {
                lastInputAt = Date.now();
                if (missedWhileIdle) { missedWhileIdle = false; tick(); }
            };
            const onActivity = () => { if (!isHidden()) scheduleNotifRefresh(); };

            // Catch-up on return. Without this the badge could be stale at
            // precisely the moment the user looks at it.
            const onVisibility = () => {
                if (document.visibilityState === 'visible') { lastInputAt = Date.now(); missedWhileIdle = false; tick(); }
            };
            if (typeof document !== 'undefined') {
                document.addEventListener('visibilitychange', onVisibility);
            }
            if (typeof window !== 'undefined') {
                window.addEventListener(MESSENGER_ACTIVITY_EVENT, onActivity);
                for (const type of UNREAD_INPUT_EVENTS) window.addEventListener(type, onInput, { passive: true });
            }

            return () => {
                if (notifChannel) { try { supabase.removeChannel(notifChannel); } catch (_) { console.warn('[App] Handled exception:', _?.message || _); } }
                if (notifDebounceRef.current) { clearTimeout(notifDebounceRef.current); notifDebounceRef.current = null; }
                clearInterval(interval);
                if (typeof document !== 'undefined') {
                    document.removeEventListener('visibilitychange', onVisibility);
                }
                if (typeof window !== 'undefined') {
                    window.removeEventListener(MESSENGER_ACTIVITY_EVENT, onActivity);
                    for (const type of UNREAD_INPUT_EVENTS) window.removeEventListener(type, onInput);
                }
                cleanupUnreadSync();
                cleanupNotificationSync();
            };
        }
    }, [userId]);

    // Enhanced setMessageCount that also broadcasts to other tabs
    const setAndBroadcastUnreadCount = (count) => {
        setMessageCount(count);
        // Only broadcast if we are specifically clearing/changing it
        broadcastSync('smarter_poker_unread_sync', 'refresh_unread');
    };

    // ── Derived totals + backwards-compat alias ────────────────────────────
    const total = messageCount + notificationCount;

    return (
        <UnreadContext.Provider value={{
            // Legacy alias — `unreadCount` historically meant messages-only.
            // Existing callers (messenger badges) keep working unchanged.
            unreadCount: messageCount,
            messageCount,
            messengerUnread,
            notificationCount,
            total,
            refreshUnread,
            refreshNotifications,
            setUnreadCount: setAndBroadcastUnreadCount,
        }}>
            {children}
        </UnreadContext.Provider>
    );
}

export function useUnreadCount() {
    return useContext(UnreadContext);
}

// UnreadBadge was removed on 2026-09-10. It was a standalone presentational
// badge "for use anywhere", and the only place that ever used it was
// src/components/social/SmarterPokerLayout.jsx - one of the 39 unreachable
// files deleted in the same pass. With that gone the export had no importer
// anywhere in pages, src, scripts or the test trees, which is exactly what
// scripts/training-surface-inventory.mjs flagged: functionPhaseReview went
// 0 -> 1 and named this export.
//
// UnreadProvider and useUnreadCount above are untouched and still live -
// _app.js provides the context, and messenger and the feed consume it.
