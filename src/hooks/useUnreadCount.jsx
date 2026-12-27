/** Shared unread badges. Reads use the same server visibility rules as the
 * inboxes. Explicit persisted-read events refresh once and invalidate stale
 * requests; the existing visible-tab interval only observes incoming activity.
 */

import { useState, useEffect, useRef, useCallback, createContext, useContext } from 'react';
import { isLiveInvite, liveInviteHref } from '../lib/messenger/liveInvite.mjs';
import { supabase } from '../lib/supabase';
import { getAuthUser, getAccessToken } from '../lib/authUtils';
import { listenBroadcast, broadcastSync, BROADCAST_TAB_ID } from '../lib/broadcastSync';
import { getHeaderStats, headerStatsDelay, invalidateHeaderStats } from '../lib/headerStats';
import toast from '../stores/toastStore';
import { requestPushNudge } from '../lib/push/enrollment-nudge.mjs';
// Keep a large cross-device mark-all to one active enumeration per tab.
const pendingBanners = new Set();
let closingBanners = false;
function clearJoinBanners(ids) {
    if (typeof navigator==='undefined' || !navigator.serviceWorker) return;
    if (!ids) pendingBanners.add(null);
    else for (const id of ids) pendingBanners.add(id);
    if (closingBanners) return;
    closingBanners=true;
    import('../lib/notifications/joinSeen.mjs').then(async module=>{
        while (pendingBanners.size) {
            const batch=pendingBanners.has(null) ? null : [...pendingBanners];
            pendingBanners.clear();
            await module.closeJoinBanners(batch);
        }
    }).catch(error=>{
        pendingBanners.clear();
        console.warn('[UnreadProvider] Banner Cleanup Unavailable:',error?.name);
    }).finally(()=>{closingBanners=false;});
}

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

// Waitlist offer recovery: closes the mobile lock-screen / tab-resume gap when
// a `waitlist_seat_open` notification arrived while the Realtime socket was
// suspended. Checked on authenticated mount, visibility resume, and focus.
// Matches Club Arena's 60-second seat hold (`fn_offer_open_seat` uses
// `p_offer_ttl DEFAULT '00:01:00'`) so mobile players unlocking 36-59s after
// an offer still recover their live hold.
export const WAITLIST_OFFER_WINDOW_MS = 60_000;
export const WAITLIST_OFFER_CHECK_THROTTLE_MS = 5_000;
export const WAITLIST_OFFER_DEDUP_STORAGE_KEY = 'sp:waitlist-offer-navigated';
const WAITLIST_OFFER_ID_TTL_MS = 5 * 60 * 1000;

export function extractWaitlistOfferTableId(row) {
    if (!row || row.type !== 'waitlist_seat_open') return null;
    const data = row.data && typeof row.data === 'object' ? row.data : {};
    const metadata = row.metadata && typeof row.metadata === 'object' ? row.metadata : {};
    const raw = data.table_id || data.tableId || metadata.table_id || metadata.tableId || null;
    if (raw === null || raw === undefined) return null;
    const trimmed = String(raw).trim();
    return trimmed ? trimmed : null;
}

function readHandledOffers(storage, now) {
    const map = {};
    if (!storage) return map;
    try {
        const raw = storage.getItem(WAITLIST_OFFER_DEDUP_STORAGE_KEY);
        if (!raw) return map;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return map;
        for (const [k, ts] of Object.entries(parsed)) {
            if (typeof ts !== 'number') continue;
            const ttl = k.startsWith('id:') ? WAITLIST_OFFER_ID_TTL_MS : WAITLIST_OFFER_WINDOW_MS;
            if (now - ts < ttl) map[k] = ts;
        }
    } catch (_) {
        // Ignore storage errors (private browsing / restricted iframes).
    }
    return map;
}

function writeHandledOffers(storage, map) {
    if (!storage) return;
    try {
        storage.setItem(WAITLIST_OFFER_DEDUP_STORAGE_KEY, JSON.stringify(map));
    } catch (_) {
        // Ignore quota or private-mode errors.
    }
}

function isClubArenaPathname(pathname) {
    return pathname === '/hub/club-arena' || /^\/hub\/club-arena[/?#]/.test(pathname);
}

export function tryNavigateToWaitlistOffer(row, opts = {}) {
    const win = opts.windowObj ?? (typeof window !== 'undefined' ? window : null);
    if (!win || !win.location) return false;
    const pathname = String(win.location.pathname || '');
    if (isClubArenaPathname(pathname)) return false;
    if (!row || row.read === true || row.is_read === true) return false;

    const tid = extractWaitlistOfferTableId(row);
    if (!tid) return false;

    const now = typeof opts.now === 'number' ? opts.now : Date.now();
    const storage = opts.storage !== undefined ? opts.storage : (() => {
        try { return win.sessionStorage || null; } catch (_) { return null; }
    })();
    const seenMap = opts.seenRef?.current instanceof Map ? opts.seenRef.current : null;

    const idKey = row.id !== undefined && row.id !== null && String(row.id).trim()
        ? `id:${String(row.id).trim()}`
        : null;
    const tableKey = `table:${tid}`;

    // Check in-memory dedup map first.
    if (seenMap) {
        if (idKey && seenMap.has(idKey) && now - seenMap.get(idKey) < WAITLIST_OFFER_ID_TTL_MS) return false;
        if (seenMap.has(tableKey) && now - seenMap.get(tableKey) < WAITLIST_OFFER_WINDOW_MS) return false;
    }

    // Check sessionStorage dedup map so a Back navigation cannot re-trigger a redirect loop.
    const persisted = readHandledOffers(storage, now);
    if (idKey && persisted[idKey] !== undefined) return false;
    if (persisted[tableKey] !== undefined) return false;

    if (seenMap) {
        if (idKey) seenMap.set(idKey, now);
        seenMap.set(tableKey, now);
    }
    if (idKey) persisted[idKey] = now;
    persisted[tableKey] = now;
    writeHandledOffers(storage, persisted);

    const targetUrl = `/hub/club-arena/table/${encodeURIComponent(tid)}?buyin=1`;
    if (typeof opts.navigate === 'function') {
        opts.navigate(targetUrl);
    } else if (typeof win.location.assign === 'function') {
        win.location.assign(targetUrl);
    }
    return true;
}

export async function recoverPendingWaitlistOffer({
    supabaseClient = supabase,
    userId,
    identityRef,
    seenRef,
    lastCheckRef,
    windowObj,
    documentObj,
    storage,
    navigate,
    now = Date.now(),
    throttleMs = WAITLIST_OFFER_CHECK_THROTTLE_MS,
    windowMs = WAITLIST_OFFER_WINDOW_MS,
} = {}) {
    if (!userId) return false;
    const doc = documentObj ?? (typeof document !== 'undefined' ? document : null);
    if (doc && doc.visibilityState === 'hidden') return false;
    const win = windowObj ?? (typeof window !== 'undefined' ? window : null);
    if (!win || !win.location) return false;
    if (isClubArenaPathname(String(win.location.pathname || ''))) return false;

    if (lastCheckRef && now - (lastCheckRef.current || 0) < throttleMs) return false;
    if (lastCheckRef) lastCheckRef.current = now;

    try {
        const cutoffIso = new Date(now - windowMs).toISOString();
        const { data: rows, error } = await supabaseClient
            .from('notifications')
            .select('id, type, data, metadata, created_at, read, is_read')
            .eq('user_id', userId)
            .eq('type', 'waitlist_seat_open')
            .not('read', 'is', true)
            .not('is_read', 'is', true)
            .gte('created_at', cutoffIso)
            .order('created_at', { ascending: false })
            .limit(1);

        if (error || !Array.isArray(rows) || rows.length === 0) return false;
        if (identityRef && identityRef.current !== userId) return false;

        const row = rows[0];
        return tryNavigateToWaitlistOffer(row, {
            windowObj: win,
            storage,
            seenRef,
            navigate,
            now,
        });
    } catch (err) {
        console.warn('[UnreadProvider] waitlist offer recovery failed:', err?.message || err);
        return false;
    }
}


const UnreadContext = createContext({
    unreadCount: 0,
    messageCount: 0,
    notificationCount: 0,
    total: 0,
    refreshUnread: () => { },
    refreshNotifications: () => { },
    setNotificationCount: () => { },
});

export function UnreadProvider({ children }) {
    const [messageCount, setMessageCount] = useState(0);
    const [notificationCount, setNotificationCount] = useState(0);
    const [userId, setUserId] = useState(null);
    const notifDebounceRef = useRef(null);
    // The overlay and full page consume the badge's authenticated channel.
    // Independent listeners can detach without disconnecting each other.
    const feedListeners = useRef(new Set());
    const subscribeToNotifications = useCallback(listener => {
        const listeners = feedListeners.current;
        listeners.add(listener);
        return () => listeners.delete(listener);
    }, []);
    const [messengerUnread, setMessengerUnread] = useState(null);
    const identityRef = useRef(userId);
    identityRef.current = userId;
    const refreshSequence = useRef(0);
    const prevUserIdRef = useRef(null);
    const handledWaitlistOffersRef = useRef(new Map());
    const lastWaitlistOfferCheckRef = useRef(0);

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
                if (event === 'SIGNED_OUT') {
                    clearJoinBanners();
                    identityRef.current = null;
                    ++refreshSequence.current;
                    setMessageCount(0);
                    setNotificationCount(0);
                    setMessengerUnread(null);
                    setUserId(null);
                    return;
                }
                if (session?.access_token && typeof supabase.realtime?.setAuth === 'function') {
                    Promise.resolve(supabase.realtime.setAuth(session.access_token))
                        .catch(error => console.warn('[UnreadProvider] Channel Auth Unavailable:', error?.name));
                }
                const next = session?.user?.id || getAuthUser()?.id || null;
                if (next !== identityRef.current) {
                    if (identityRef.current) clearJoinBanners();
                    identityRef.current = next;
                    ++refreshSequence.current;
                    setMessageCount(0);
                    setNotificationCount(0);
                    setMessengerUnread(null);
                } else if (next && event === 'TOKEN_REFRESHED') {
                    invalidateHeaderStats();
                    for (const listener of feedListeners.current) listener('RECONNECT', null, next);
                }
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
        if (!userId || identityRef.current !== userId || globalThis.navigator?.onLine === false) return;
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
    const refreshUnread = () => {
        ++refreshSequence.current;
        invalidateHeaderStats();
        scheduleRefresh(0);
    };
    // The one timer for every event-driven read (HEADER-STATS-PACE-1).
    const scheduleRefresh = (ownDelayMs) => {
        if (!userId || identityRef.current !== userId || notifDebounceRef.current) return;
        const run = () => {
            notifDebounceRef.current = null;
            refreshCounts({ force: true, invalidate: true });
        };
        const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
        const delay = headerStatsDelay(ownDelayMs, { hidden });
        if (delay <= 0) run();
        else notifDebounceRef.current = setTimeout(run, delay);
    };
    const refreshNotifications = (opts) => refreshCounts(opts);

    // Refresh on mount and when userId changes
    useEffect(() => {
        setMessageCount(0);
        setNotificationCount(0);
        setMessengerUnread(null);
        ++refreshSequence.current;
        if (prevUserIdRef.current && prevUserIdRef.current !== userId) {
            invalidateHeaderStats();
        }
        prevUserIdRef.current = userId;
        if (userId) {
            const mountedAt = Date.now();
            lastWaitlistOfferCheckRef.current = 0;
            refreshNotifications();

            const checkPendingWaitlistOffer = () => {
                // Avoid burning the 5s throttle window on cold mount before auth hydrates.
                if (typeof getAccessToken === 'function' && !getAccessToken()) return;
                void recoverPendingWaitlistOffer({
                    supabaseClient: supabase,
                    userId,
                    identityRef,
                    seenRef: handledWaitlistOffersRef,
                    lastCheckRef: lastWaitlistOfferCheckRef,
                });
            };
            checkPendingWaitlistOffer();

            // ── Realtime subscription: notifications ───────────────────────
            // BUG-FIX-LIVE-6: subscribe to notifications inserts for THIS user
            // so both the global header bell AND the bottom-nav Alerts tab
            // receive the same update event in real time.
            //
            const scheduleNotifRefresh = () => {
                // A busy club can receive events continuously. Coalesce into
                // bounded windows without postponing the badge indefinitely.
                if (!cancelled) scheduleRefresh(300);
            };

            let notifChannel = null;
            let cancelled = false;
            const publish = (event, payload) => {
                if (cancelled || identityRef.current !== userId) return;
                for (const listener of feedListeners.current) listener(event, payload, userId);
            };
            let everSubscribed = false;
            let sawDisconnect = false;
            const openNotificationChannel = () => {
                if (cancelled || identityRef.current !== userId) return;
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
                            if (cancelled || identityRef.current !== userId || (payload.new?.user_id && payload.new.user_id !== userId)) return;
                            scheduleNotifRefresh();
                            publish('INSERT', payload);
                            if (payload.new?.data?.join_delivery === true && payload.new.user_id === userId) {
                                void import('../lib/notifications/joinSound.mjs')
                                    .then(({ playJoinSound }) => playJoinSound(payload.new, () => identityRef.current, window, Date.now(), getAccessToken))
                                    .catch(error => console.warn('[UnreadProvider] Join sound unavailable:', error?.name));
                            }
                            // A received message is the moment an alert is most
                            // obviously useful. The shared policy decides whether
                            // an ask may actually appear (never when push is on,
                            // turned off, blocked, or asked within the last day).
                            if (payload.new && payload.new.type === 'new_message') {
                                requestPushNudge('message_received');
                            }
                            if (payload.new && payload.new.type === 'waitlist_seat_open') {
                                tryNavigateToWaitlistOffer(payload.new, {
                                    seenRef: handledWaitlistOffersRef,
                                });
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
                        }, (payload) => {
                            const row=payload.new;
                            if (!cancelled && identityRef.current===userId && row?.user_id===userId && row.data?.join_delivery===true &&
                                (row.read || row.is_read || row.data.join_dismissed)) clearJoinBanners([row.id]);
                            publish('UPDATE', payload);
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
                        }, (payload) => {
                            publish('DELETE', payload);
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
                        .subscribe((status) => {
                            if (cancelled) return;
                            if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
                                sawDisconnect = true;
                                return;
                            }
                            if (status === 'SUBSCRIBED') {
                                const shouldRefresh = sawDisconnect || (everSubscribed && Date.now() - mountedAt >= 2500);
                                everSubscribed = true;
                                sawDisconnect = false;
                                if (shouldRefresh) {
                                    scheduleNotifRefresh();
                                    publish('RECONNECT');
                                }
                            }
                        });
                } catch (realtimeErr) {
                    console.warn('[UnreadProvider] notifications realtime subscription failed - falling back to polling:', realtimeErr);
                }
            };
            // Authenticate the Realtime socket before joining public.notifications:
            // restrictive RLS drops every INSERT/UPDATE/DELETE for anon sockets.
            const realtimeToken = typeof getAccessToken === 'function' ? getAccessToken() : null;
            if (realtimeToken && typeof supabase.realtime?.setAuth === 'function') {
                Promise.resolve(supabase.realtime.setAuth(realtimeToken))
                    .catch(() => { /* fall through to subscribe */ })
                    .then(() => openNotificationChannel());
            } else {
                openNotificationChannel();
            }

            // BroadcastChannel for cross-tab sync (instantly updates other tabs when read)
            const cleanupUnreadSync = listenBroadcast('smarter_poker_unread_sync', (msg) => {
                if (msg === 'refresh_unread') {
                    refreshUnread();
                }
            });

            const cleanupNotificationSync = listenBroadcast('smarter_poker_notif_sync', msg => {
                if (msg?.tabId === BROADCAST_TAB_ID || (msg?.userId && msg.userId !== userId)) return;
                scheduleNotifRefresh();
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
            // precisely the moment the user looks at it. Also recover any
            // `waitlist_seat_open` offer that arrived while the socket slept.
            const onVisibility = () => {
                if (document.visibilityState === 'visible') {
                    lastInputAt = Date.now();
                    missedWhileIdle = false;
                    if (notifDebounceRef.current) { clearTimeout(notifDebounceRef.current); notifDebounceRef.current = null; }
                    tick();
                    checkPendingWaitlistOffer();
                }
            };
            const onReconnect = event => {
                if (event.type === 'pageshow' && !event.persisted) return;
                if (!isHidden()) scheduleNotifRefresh();
            };
            const onWindowFocus = () => {
                checkPendingWaitlistOffer();
            };
            const onNotifClearedEvent = (e) => {
                const count = e?.detail?.count;
                if (typeof count === 'number') {
                    setNotificationCount(Math.max(0, count));
                }
                invalidateHeaderStats();
            };
            if (typeof document !== 'undefined') {
                document.addEventListener('visibilitychange', onVisibility);
            }
            if (typeof window !== 'undefined') {
                window.addEventListener('focus', onWindowFocus);
                window.addEventListener('online', onReconnect);
                window.addEventListener('pageshow', onReconnect);
                window.addEventListener(MESSENGER_ACTIVITY_EVENT, onActivity);
                window.addEventListener('sp:notif-cleared', onNotifClearedEvent);
                for (const type of UNREAD_INPUT_EVENTS) window.addEventListener(type, onInput, { passive: true });
            }

            return () => {
                cancelled = true;
                if (notifChannel) { try { supabase.removeChannel(notifChannel); } catch (_) { console.warn('[App] Handled exception:', _?.message || _); } }
                if (notifDebounceRef.current) { clearTimeout(notifDebounceRef.current); notifDebounceRef.current = null; }
                clearInterval(interval);
                if (typeof document !== 'undefined') {
                    document.removeEventListener('visibilitychange', onVisibility);
                }
                if (typeof window !== 'undefined') {
                    window.removeEventListener('focus', onWindowFocus);
                    window.removeEventListener('online', onReconnect);
                    window.removeEventListener('pageshow', onReconnect);
                    window.removeEventListener(MESSENGER_ACTIVITY_EVENT, onActivity);
                    window.removeEventListener('sp:notif-cleared', onNotifClearedEvent);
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

    // Sync PWA / iOS Home Screen app-icon badge whenever unread counts change.
    useEffect(() => {
        if (typeof navigator === 'undefined') return;
        try {
            if (userId && total > 0 && typeof navigator.setAppBadge === 'function') {
                navigator.setAppBadge(total).catch(() => {});
            } else if (typeof navigator.clearAppBadge === 'function') {
                navigator.clearAppBadge().catch(() => {});
            }
        } catch (_) { /* Badging API unsupported */ }
    }, [total, userId]);

    const syncNotificationCount = useCallback((nextOrUpdater) => {
        if (typeof nextOrUpdater === 'function') {
            setNotificationCount((prev) => {
                const candidate = nextOrUpdater(prev);
                if (typeof candidate !== 'number' || !Number.isFinite(candidate)) return prev;
                return Math.max(0, candidate);
            });
            return;
        }
        if (typeof nextOrUpdater !== 'number' || !Number.isFinite(nextOrUpdater)) return;
        setNotificationCount(Math.max(0, nextOrUpdater));
    }, []);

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
            setNotificationCount: syncNotificationCount,
            subscribeToNotifications,
            notificationUserId: userId,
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
