/**
 * HUB NOTIFICATIONS FEED
 * ═══════════════════════════════════════════════════════════════════════════
 * The notifications list. Rendered two ways, from ONE copy of this code:
 *
 *   * as the `/hub/notifications` route (pages/hub/notifications.js), and
 *   * directly inside the full-screen popup (GlobalPageOverlay).
 *
 * WHY IT MOVED HERE, 2026-09-02
 * ───────────────────────────────────────────────────────────────────────────
 * Dan: "IT SHOULD CREATE A 'FULL SCREEN POP UP' SO YOU STAY ON THE PAGE YOU
 * WERE ON." The popup was doing that by FRAMING this page in an iframe, which
 * meant tapping the bell booted a second Next.js application on top of the warm
 * one — fresh document, the Next runtime, _app, hydration, a second Supabase
 * client, a second realtime subscription — all serial, all behind a spinner,
 * before the feed request could even start. Club Arena removed exactly that
 * cost on 2026-08-27 and its popup now paints from cache on frame one; this one
 * still showed a spinner. Rendered as a component there is no second boot at
 * all: it is a render, like any other component.
 *
 * WHAT WAS AND WAS NOT CHANGED IN THE MOVE
 * ───────────────────────────────────────────────────────────────────────────
 * `pages/hub/notifications.js` is listed in `.agent/PROTECTED_FILES.md` under
 * "DO NOT MODIFY: Notification fetching, display, click handlers, profile
 * navigation", and `.agent/workflows/social-feed-protection.md` was followed
 * for this change. The move was made with `sed`, not by retyping, so the
 * fetching, the display, the click handlers and the routing are byte-for-byte
 * what they were. Only the import depth changed (`../../src/` -> `../../`).
 *
 * Four deliberate additions, each one required for the un-framed path and none
 * of them touching a protected behaviour:
 *
 *   1. `embedded` — what `isInIframe` used to detect. When the popup renders
 *      this natively there is no iframe to detect, so the caller says so. The
 *      iframe check is still there and still wins, so the framed path (other
 *      surfaces may still frame this URL) behaves exactly as before.
 *   2. `onNotifCleared` — the badge sync. Framed, this posts SP_NOTIF_CLEARED
 *      up to the parent window; rendered natively there IS no parent, so the
 *      count would never reach the header. Both now fire; the postMessage is
 *      untouched and simply no-ops when not framed.
 *   3. SEOHead is skipped when embedded. A popup must not retitle the tab or
 *      rewrite the canonical URL of the page it is covering.
 *   4. The realtime channel name carries an instance id. Two copies of this
 *      component can be alive at once — a player already on /hub/notifications
 *      who taps the bell — and two subscribers sharing one channel topic means
 *      the loser silently stops receiving inserts. This is the same defect that
 *      was found and fixed in Club Arena's surface the same day.
 */

import { useUnreadCount } from '../../hooks/useUnreadCount';
import { liveInviteHref } from '../../lib/messenger/liveInvite.mjs';
import { persistNotificationReads, persistMarkAllNotificationsRead } from '../../lib/notificationReads.mjs';
import {
    LONG_PRESS_MS,
    LONG_PRESS_MOVE_PX,
    listTurnedOffNotificationTargets,
    resolveNotificationMuteTarget,
    isNotificationTypeTurnedOff,
    fetchTurnedOffNotificationTypes,
    setNotificationTypeEnabled,
} from '../../lib/notificationTypeMute.mjs';
import SEOHead from '../../components/seo/SEOHead';
import { ThumbsUp, Heart, MessageCircle, AtSign, UserPlus, UserCheck, Eye, Radio, Spade, Bell, BellOff, MoreHorizontal, Share2, Star, Trophy, Banknote, ShieldCheck, Users, Megaphone, Gift, TrendingUp, Zap, Trash2, X } from 'lucide-react';
import { useRouter } from 'next/router';
import toast from '../../stores/toastStore';
import { useState, useEffect, useId, useRef, useCallback } from 'react';
import { supabase } from '../../lib/supabase';
import { getAuthUser } from '../../lib/authUtils';
import { isVisibleNotification, notificationCache, readNotificationCache } from '../../lib/notificationVisibility.mjs';
import { eventBus, EventType, busEmit } from '../../engine/EventBus';
import useTrainingBus from '../../hooks/useTrainingBus';
import { broadcastSync, listenBroadcast, BROADCAST_TAB_ID } from '../../lib/broadcastSync';

// God-Mode Stack
import PageTransition from '../../components/transitions/PageTransition';
import UniversalHeader from '../../components/ui/UniversalHeader';
import HamburgerMenu from '../../components/ui/HamburgerMenu';
import { getMenuConfig } from '../../config/hamburgerMenus';
import { getAccessToken } from '../../lib/authUtils';
import { homeGameUrl } from '../../lib/home-games/urls';
import { resolveNotificationRoute } from '../../lib/notificationRoute';
import { groupNotificationsByDate } from '../../lib/notificationFeedGroups.mjs';
import { notificationMessageText } from '../../lib/notificationMessageText.mjs';
import JoinNoticeActions from './JoinNoticeActions';

const C = {
    bg: '#F0F2F5', card: '#FFFFFF', text: '#050505', textSec: '#65676B',
    border: '#DADDE1', blue: '#1877F2', green: '#42B72A', red: '#E4405F',
};

// Push categories stored in the user_notification_preferences table.
// pages/api/notifications/send.js selects the column matching a notification's
// `category` and drops any recipient whose value is false — so writing these columns
// genuinely stops delivery. The hamburger's "Push Notifications" item is a master
// switch over all of them; Settings edits them individually.
// Keep this list in sync with pages/hub/settings.js.
const PUSH_CATEGORIES = [
    'live_notifications',
    'messenger_alerts',
    'daily_challenges',
    'diamond_rewards',
    'club_updates',
    'friend_activity',
    'social_mentions',
    'tournament_reminders',
    'venue_alerts',
];

const timeAgo = (date) => {
    if (!date) return '';
    const s = Math.floor((Date.now() - new Date(date).getTime()) / 1000);
    if (s < 60) return 'Just now';
    if (s < 3600) return `${Math.floor(s / 60)}m`;
    if (s < 86400) return `${Math.floor(s / 3600)}h`;
    return `${Math.floor(s / 86400)}d`;
};

export default function HubNotificationsFeed({ embedded = false, onNotifCleared } = {}) {
    const router = useRouter();
    // Distinguishes two live copies of this component from each other. See
    // note 4 in the header: without it they share one realtime channel topic
    // and the loser stops receiving inserts.
    const instanceId = useId();
    const {
        notificationCount: liveNotificationCount,
        refreshNotifications,
        setNotificationCount: setLiveNotificationCount,
    } = useUnreadCount();
    const feedRoot = useRef(null);
    const [menuOpen, setMenuOpen] = useState(false);
    const [notifications, setNotifications] = useState([]);
    const notificationsRef = useRef([]);
    const feedRequestSequence = useRef(0);
    const paginationRef = useRef({ cursor: null, loading: false });
    const [nextCursor, setNextCursor] = useState(null);
    const [loadingMore, setLoadingMore] = useState(false);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState(null);
    const [user, setUser] = useState(null);
    const hasCacheRef = useRef(false);
    const [deletingIds, setDeletingIds] = useState(new Set());
    const busyNotifIdsRef = useRef(new Set());
    const deleteTimersRef = useRef(new Map());
    const processingReadIds = useRef(new Set());
    const failedReadIds = useRef(new Set());
    const touchStartRef = useRef({ x: 0, y: 0, id: null });
    const longPressTimerRef = useRef(null);
    const suppressNextClickRef = useRef(false);
    const [actionSheetNotif, setActionSheetNotif] = useState(null);
    const [mutedTypeKeys, setMutedTypeKeys] = useState(() => new Set());
    const [mutingTypeKey, setMutingTypeKey] = useState(null);
    const [undoMute, setUndoMute] = useState(null);
    const [showMutedManager, setShowMutedManager] = useState(false);
    // 🔲 Hide our own chrome when we are not the page. Two ways that happens:
    // the caller renders us inside the popup (`embedded`), or some surface
    // still frames this URL in an iframe. The iframe check is unchanged; it is
    // now an OR rather than the only signal, because a natively rendered popup
    // has no frame to detect.
    const [isInIframe, setIsInIframe] = useState(embedded);
    useEffect(() => {
        try { setIsInIframe(embedded || window.self !== window.top); } catch (_) { setIsInIframe(true); }
    }, [embedded]);

    /**
     * Publish a fresh unread count to whoever is showing the badge.
     *
     * Framed, that is the parent window over postMessage — the original line,
     * untouched below, which simply does nothing when there is no parent.
     * Rendered natively inside the popup there IS no parent, so the count would
     * never reach the header at all; the callback is how it gets there.
     */
    const publishCount = useCallback((count) => {
        try { onNotifCleared?.(count); } catch (_) { /* a bad listener must not break a read */ }
    }, [onNotifCleared]);

    // ── Hamburger menu push master switch ──
    // Backed by the real user_notification_preferences row, so it actually changes
    // delivery (see PUSH_CATEGORIES above). Default true matches the table's column
    // defaults; the row is read after mount, never in the useState initializer.
    const [pushEnabled, setPushEnabled] = useState(true);

    useEffect(() => {
        const au = getAuthUser();
        if (!au?.id) return;
        let cancelled = false;
        supabase
            .from('user_notification_preferences')
            .select(PUSH_CATEGORIES.join(','))
            .eq('user_id', au.id)
            .maybeSingle()
            .then(({ data, error }) => {
                if (cancelled || error || !data) return;
                // Master reads as ON unless every category is explicitly off, so a user
                // who disabled a single category in Settings does not see "all off".
                const anyOn = PUSH_CATEGORIES.some(c => data[c] !== false);
                setPushEnabled(anyOn);
            })
            .catch(err => console.warn('[Notifications] prefs load failed:', err?.message || err));
        return () => { cancelled = true; };
    }, []);

    // Load currently muted per-type notification preferences so the long-press
    // action sheet accurately offers "Don't Receive" vs "Turn On".
    useEffect(() => {
        const au = getAuthUser();
        if (!au?.id) return;
        let cancelled = false;
        (async () => {
            try {
                const token = await getAccessToken();
                if (!token || cancelled) return;
                const muted = await fetchTurnedOffNotificationTypes(token);
                if (!cancelled) setMutedTypeKeys(muted);
            } catch (_) {
                /* default-on fallback; explicit toggle still persists authoritatively */
            }
        })();
        const cleanupPrefsBc = listenBroadcast('smarter_poker_notif_prefs_sync', (msg) => {
            if (!mounted.current || !msg?.key || msg.tabId === BROADCAST_TAB_ID) return;
            setMutedTypeKeys((prev) => {
                const next = new Set(prev);
                if (msg.enabled) next.delete(msg.key);
                else next.add(msg.key);
                return next;
            });
        });
        return () => { cancelled = true; cleanupPrefsBc(); };
    }, [user?.id]);

    const clearLongPressTimer = useCallback(() => {
        if (longPressTimerRef.current) {
            clearTimeout(longPressTimerRef.current);
            longPressTimerRef.current = null;
        }
    }, []);

    useEffect(() => () => clearLongPressTimer(), [clearLongPressTimer]);

    // Auto-dismiss Undo bar after 8s so it does not linger across a session
    useEffect(() => {
        if (!undoMute) return;
        const timer = setTimeout(() => setUndoMute(null), 8000);
        return () => clearTimeout(timer);
    }, [undoMute]);

    useEffect(() => {
        if (!actionSheetNotif && !showMutedManager) return;
        const onKeyDown = (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopImmediatePropagation();
                setActionSheetNotif(null);
                setShowMutedManager(false);
            }
        };
        window.addEventListener('keydown', onKeyDown, true);
        return () => window.removeEventListener('keydown', onKeyDown, true);
    }, [actionSheetNotif, showMutedManager]);

    const openActionSheet = useCallback((notif) => {
        clearLongPressTimer();
        setActionSheetNotif(notif);
    }, [clearLongPressTimer]);

    const startLongPress = useCallback((notif, e) => {
        clearLongPressTimer();
        const touch = e.touches?.[0];
        if (!touch) return;
        touchStartRef.current = { x: touch.clientX, y: touch.clientY, id: notif.id };
        longPressTimerRef.current = setTimeout(() => {
            longPressTimerRef.current = null;
            suppressNextClickRef.current = true;
            try { navigator.vibrate?.(15); } catch (_) { /* unsupported */ }
            setActionSheetNotif(notif);
        }, LONG_PRESS_MS);
    }, [clearLongPressTimer]);

    const moveLongPress = useCallback((e) => {
        if (!longPressTimerRef.current) return;
        const touch = e.touches?.[0];
        if (!touch) return;
        const dx = Math.abs(touch.clientX - touchStartRef.current.x);
        const dy = Math.abs(touch.clientY - touchStartRef.current.y);
        if (dx > LONG_PRESS_MOVE_PX || dy > LONG_PRESS_MOVE_PX) {
            clearLongPressTimer();
        }
    }, [clearLongPressTimer]);

    const handleToggleNotificationType = useCallback(async (target, nextEnabled) => {
        if (!target?.key || mutingTypeKey) return;
        setMutingTypeKey(target.key);
        try {
            const token = getAccessToken();
            await setNotificationTypeEnabled(target.key, nextEnabled, token);
            if (!mounted.current) return;
            setMutedTypeKeys((prev) => {
                const next = new Set(prev);
                if (nextEnabled) next.delete(target.key);
                else next.add(target.key);
                return next;
            });
            broadcastSync('smarter_poker_notif_prefs_sync', {
                key: target.key,
                enabled: Boolean(nextEnabled),
                tabId: BROADCAST_TAB_ID,
            });
            setActionSheetNotif(null);
            if (!nextEnabled) {
                setUndoMute({ key: target.key, label: target.label });
                toast.success(`Turned Off ${target.label} Notifications`);
            } else {
                setUndoMute(null);
                toast.success(`Turned On ${target.label} Notifications`);
            }
        } catch (err) {
            console.warn('[Notifications] type mute failed:', err?.message || err);
            if (mounted.current) toast.error('Could Not Update Notification Preference');
        } finally {
            if (mounted.current) setMutingTypeKey(null);
        }
    }, [mutingTypeKey]);

    const handleSetPushEnabled = useCallback(async (val) => {
        const next = !!val;
        const prev = pushEnabled;
        setPushEnabled(next); // optimistic

        const au = getAuthUser();
        if (!au?.id) {
            toast?.error?.('Sign in to change notification settings');
            setPushEnabled(prev);
            return;
        }

        const patch = Object.fromEntries(PUSH_CATEGORIES.map(c => [c, next]));
        try {
            // upsert: a user who has never opened Settings has no row yet.
            const { error } = await supabase
                .from('user_notification_preferences')
                .upsert({ user_id: au.id, ...patch }, { onConflict: 'user_id' });
            if (error) throw error;
        } catch (err) {
            console.warn('[Notifications] prefs save failed:', err?.message || err);
            setPushEnabled(prev); // revert so the switch never lies about what was saved
            toast?.error?.('Could not save notification settings');
        }
    }, [pushEnabled]);

    // ── Fetch Notifications (Authoritative Sync) ──
    const fetchNotifications = useCallback(async (signal, { append = false } = {}) => {
        const au = getAuthUser();
        if (!au) {
            if (mounted.current) setLoading(false);
            return;
        }
        const cursor = append ? paginationRef.current.cursor : null;
        if (append && (!cursor || paginationRef.current.loading)) return;
        paginationRef.current.loading = append;
        setLoadingMore(append);
        setUser(au);
        const requestSequence = ++feedRequestSequence.current;
        const current = () => mounted.current && getAuthUser()?.id === au.id && feedRequestSequence.current === requestSequence;

        try {
            const token = await getAccessToken();
            if (!token) {
                if (current()) setLoading(false);
                return;
            }

            // ── Single unified API call: social + poker + actor profiles server-side ──
            const res = await fetch('/api/notifications/feed?limit=60&bust=1' + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''), {
                headers: { Authorization: 'Bearer ' + token },
                cache: 'no-store',
                signal,
            });

            if (!res.ok) {
                console.warn('[Notifications] feed API returned', res.status);
                if (append && current()) toast.error('More Notifications Could Not Be Loaded. Please Try Again.');
                if (!append && current() && typeof setLoadError === 'function') setLoadError('Could Not Load Notifications. Please Try Again.');
                if (current()) setLoading(false);
                return;
            }

            const feedData = await res.json();
            if (!feedData.success) {
                if (append && current()) toast.error('More Notifications Could Not Be Loaded. Please Try Again.');
                if (!append && current() && typeof setLoadError === 'function') setLoadError('Could Not Load Notifications. Please Try Again.');
                if (current()) setLoading(false);
                return;
            }

            const page = (feedData.notifications || []).filter(n => isVisibleNotification(n, au.id))
                .map(n => ({ ...n, read: n.read === true || n.is_read === true }));
            const enriched = append ? [...new Map([...notificationsRef.current, ...page].map(n => [n.id, n])).values()] : page;
            const totalUnread = feedData.totalUnread ?? enriched.filter(n => !n.read).length;

            if (current()) {
                if (typeof setLoadError === 'function') setLoadError(null);
                notificationsRef.current = enriched;
                setNotifications(enriched);
                paginationRef.current.cursor = feedData.nextCursor || null;
                setNextCursor(feedData.nextCursor || null);
                setLoading(false);

                // ── Cache with timestamp for 5-min TTL on next load ──
                try {
                    const now = Date.now();
                    localStorage.setItem('sp-notif-cache', notificationCache(enriched, au.id, now));
                } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }
            }

            if (totalUnread === 0 && enriched.length === 0 && current()) {
                setLoading(false);
            }

        } catch (err) {
            if (err?.name !== 'AbortError') {
                console.warn('[Notifications] fetch failed:', err);
                if (append && current()) toast.error('More Notifications Could Not Be Loaded. Please Try Again.');
                if (!append && current() && typeof setLoadError === 'function') setLoadError('Could Not Load Notifications. Please Try Again.');
                if (current()) setLoading(false);
            }
        } finally {
            if (current()) {
                paginationRef.current.loading = false;
                setLoadingMore(false);
            }
        }
    }, []);

    // ── Delete notification ──────────────────────────────────────
    const handleDelete = useCallback(async (notifId, e) => {
        if (e) { e.stopPropagation(); e.preventDefault(); }
        if (!notifId || busyNotifIdsRef.current.has(notifId)) return;
        busyNotifIdsRef.current.add(notifId);
        const actor = getAuthUser()?.id || user?.id;
        // [Audit#5] Synthetic poker-prefixed rows live in shared page_notifications and
        // cannot be deleted per user — mark them read instead of dropping them ephemerally.
        const isPokerNotif = typeof notifId === 'string' && notifId.startsWith('poker-');
        const wasUnread = notificationsRef.current.some(n => n.id === notifId && !n.read);

        if (isPokerNotif) {
            try {
                const token = await getAccessToken();
                if (!token) {
                    if (mounted.current) toast.error('Sign In Again To Dismiss This Notification.');
                    return;
                }
                await persistNotificationReads([notifId], token);
                if (!mounted.current) return;
                const next = notificationsRef.current.filter(n => n.id !== notifId);
                notificationsRef.current = next;
                setNotifications(next);
                try {
                    if (actor) localStorage.setItem('sp-notif-cache', notificationCache(next, actor));
                } catch (_) { /* storage unavailable */ }
                if (wasUnread && typeof setLiveNotificationCount === 'function') {
                    setLiveNotificationCount(prev => Math.max(0, (typeof prev === 'number' ? prev : 0) - 1));
                }
                const fresh = await refreshNotifications({ force: true, invalidate: true });
                if (fresh && typeof fresh.notificationCount === 'number') {
                    publishCount(fresh.notificationCount);
                    try { if (window.self !== window.top) window.parent.postMessage({ type: 'SP_NOTIF_CLEARED', count: fresh.notificationCount }, window.location.origin); } catch (_) {}
                }
            } catch (err) {
                console.warn('[Delete Notif] Could not dismiss page notification:', err?.message || err);
                if (mounted.current) toast.error('Notification Could Not Be Dismissed. Please Try Again.');
            } finally {
                busyNotifIdsRef.current.delete(notifId);
            }
            return;
        }

        // If deleting an unread notification, decrement header badge immediately
        if (wasUnread) {
            if (typeof setLiveNotificationCount === 'function') {
                setLiveNotificationCount(prev => Math.max(0, (typeof prev === 'number' ? prev : 0) - 1));
            }
            eventBus.emit(EventType.NOTIFICATIONS_READ, { count: 1, liveCountApplied: typeof setLiveNotificationCount === 'function' }, 'NotificationsPage');
            let newCount = 0;
            try {
                newCount = Math.max(0, parseInt(localStorage.getItem('sp-notif-count') || '0', 10) - 1);
                localStorage.setItem('sp-notif-count', String(newCount));
            } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }
            try { if (window.self !== window.top) window.parent.postMessage({ type: 'SP_NOTIF_CLEARED', count: newCount }, window.location.origin); } catch (_) {}
            publishCount(newCount);
        }

        // Optimistic removal with cancellable fade timer (cancelled if server refuses)
        setDeletingIds(prev => new Set([...prev, notifId]));
        const existingTimer = deleteTimersRef.current.get(notifId);
        if (existingTimer) clearTimeout(existingTimer);
        const fadeTimer = setTimeout(() => {
            deleteTimersRef.current.delete(notifId);
            if (!mounted.current) return;
            const next = notificationsRef.current.filter(n => n.id !== notifId);
            notificationsRef.current = next;
            setNotifications(next);
            setDeletingIds(prev => { const s = new Set(prev); s.delete(notifId); return s; });
            // [Audit#4] Sync localStorage cache with full version/user/timestamp metadata
            try {
                if (actor) localStorage.setItem('sp-notif-cache', notificationCache(next, actor));
            } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }
        }, 300);
        deleteTimersRef.current.set(notifId, fadeTimer);

        // [Audit#11] Broadcast delete to other tabs so they remove it too
        broadcastSync('smarter_poker_notif_sync', { action: 'delete', id: notifId, tabId: BROADCAST_TAB_ID, userId: actor });
        try {
            // [Audit#1] getAccessToken() is async — await and refuse null tokens
            const token = await getAccessToken();
            if (!token) throw new Error('Missing auth token');
            const resp = await fetch('/api/notifications/delete', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                body: JSON.stringify({ id: notifId }),
            });
            const data = await resp.json().catch(() => null);
            const deleteRefused = !resp.ok || data?.success === false || (typeof data?.deleted === 'number' && data.deleted === 0);
            // [Audit#2] Cancel pending fade timer, restore list, and refresh badge on refusal
            if (deleteRefused) {
                const pendingTimer = deleteTimersRef.current.get(notifId);
                if (pendingTimer) {
                    clearTimeout(pendingTimer);
                    deleteTimersRef.current.delete(notifId);
                }
                if (mounted.current) {
                    console.warn('[Delete Notif] API refused deletion, syncing state from server');
                    toast.error('Notification Could Not Be Dismissed. Please Try Again.');
                    setDeletingIds(prev => { const s = new Set(prev); s.delete(notifId); return s; });
                    fetchNotifications();
                }
                const fresh = await refreshNotifications({ force: true, invalidate: true });
                if (fresh && typeof fresh.notificationCount === 'number') {
                    if (typeof setLiveNotificationCount === 'function') setLiveNotificationCount(fresh.notificationCount);
                    publishCount(fresh.notificationCount);
                }
                if (wasUnread) {
                    broadcastSync('smarter_poker_notif_sync', { action: 'refresh_notifications', tabId: BROADCAST_TAB_ID, userId: actor });
                }
                return;
            }
            const fresh = await refreshNotifications({ force: true, invalidate: true });
            if (fresh && typeof fresh.notificationCount === 'number') {
                if (typeof setLiveNotificationCount === 'function') setLiveNotificationCount(fresh.notificationCount);
                publishCount(fresh.notificationCount);
                try { if (window.self !== window.top) window.parent.postMessage({ type: 'SP_NOTIF_CLEARED', count: fresh.notificationCount }, window.location.origin); } catch (_) {}
            }
        } catch (err) {
            console.warn('[App] Handled exception:', err?.message || err);
            const pendingTimer = deleteTimersRef.current.get(notifId);
            if (pendingTimer) {
                clearTimeout(pendingTimer);
                deleteTimersRef.current.delete(notifId);
            }
            if (mounted.current) {
                toast.error('Notification Could Not Be Dismissed. Please Try Again.');
                setDeletingIds(prev => { const s = new Set(prev); s.delete(notifId); return s; });
                fetchNotifications();
            }
            const fresh = await refreshNotifications({ force: true, invalidate: true });
            if (fresh && typeof fresh.notificationCount === 'number') {
                if (typeof setLiveNotificationCount === 'function') setLiveNotificationCount(fresh.notificationCount);
                publishCount(fresh.notificationCount);
            }
            if (wasUnread) {
                broadcastSync('smarter_poker_notif_sync', { action: 'refresh_notifications', tabId: BROADCAST_TAB_ID, userId: actor });
            }
        } finally {
            busyNotifIdsRef.current.delete(notifId);
        }
    }, [fetchNotifications, publishCount, refreshNotifications, setLiveNotificationCount, user?.id]);

    // 🛡️ INSTANT UI: Hydrate from localStorage AFTER mount (prevents SSR mismatch)
    // [Audit#20] Added 5-minute TTL — discard stale cache to prevent old data flashing
    useEffect(() => {
        try {
            const cached = localStorage.getItem('sp-notif-cache');
            if (cached) {
                const parsed = readNotificationCache(cached, getAuthUser()?.id);
                if (parsed?.length) {
                    setNotifications(parsed);
                    setLoading(false); // Skip shimmer — show cached data immediately
                    hasCacheRef.current = true;
                }
            }
        } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }
    }, []);

    // Sync ref to state
    useEffect(() => {
        notificationsRef.current = notifications;
    }, [notifications]);


    const mounted = useRef(true);
    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
            feedRequestSequence.current++;
            for (const t of deleteTimersRef.current.values()) clearTimeout(t);
            deleteTimersRef.current.clear();
        };
    }, []);

    useTrainingBus('notifications');

    const menuConfig = getMenuConfig(
        'notifications',
        user,
        { pushEnabled },
        { setPushEnabled: handleSetPushEnabled }
    );

    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;
        fetchNotifications(signal);
        return () => controller.abort();
    }, [fetchNotifications]);

    // Realtime subscription — live updates
    useEffect(() => {
        if (!user?.id) return;
        let _ch = null;
        let cancelled = false;
        const startRealtime = async () => {
            try {
                const token = await getAccessToken();
                if (token && typeof supabase.realtime?.setAuth === 'function') {
                    await supabase.realtime.setAuth(token);
                }
            } catch (_) { /* best effort before subscribe */ }
            if (cancelled || !mounted.current) return;
            _ch = supabase
                // The instance id keeps two live copies of this component off one
                // channel topic. See note 4 in the header.
                .channel(`notifs:${user.id}:${instanceId}`)
                .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` }, (payload) => {
                    // Prepend new notification to the list in real-time
                    if (payload.new && isVisibleNotification(payload.new, user.id)) {
                        const n = payload.new;
                        if (mounted.current && getAuthUser()?.id === user.id) {
                            // Realtime rows arrive straight from Postgres and never
                            // pass through /api/notifications/feed, so nothing has
                            // resolved a destination for them. Resolve here or the
                            // newest notification — the one the user is most likely
                            // to tap — would be the only dead one in the list.
                            const row = {
                                ...n,
                                read: n.read === true || n.is_read === true,
                                _source: 'social',
                                actor_name: n.title || 'New Notification',
                                actor_avatar_url: null,
                            };
                            setNotifications(prev => prev.some(existing => existing.id === row.id)
                                ? prev
                                : [{ ...row, link: resolveNotificationRoute(row) }, ...prev]);
                        }
                    }
                })
                // An archived club payout becomes part of the weekly summary; a
                // read update from another tab/device marks the row read here.
                .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` }, (payload) => {
                    if (!payload.new?.id || !mounted.current || getAuthUser()?.id !== user.id) return;
                    if (!isVisibleNotification(payload.new, user.id)) {
                        setNotifications(prev => prev.filter(n => n.id !== payload.new.id));
                        try { localStorage.removeItem('sp-notif-cache'); } catch (_) { console.warn('[App] Notification Cache Unavailable'); }
                        return;
                    }
                    const nowRead = payload.new.read === true || payload.new.is_read === true;
                    setNotifications(prev => prev.map(n => n.id === payload.new.id ? { ...n, read: nowRead, is_read: nowRead } : n));
                })
                // [Audit#3] Subscribe to DELETE events so other-device deletes sync to this tab
                .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` }, (payload) => {
                    if (payload.old?.id && mounted.current) {
                        const next = notificationsRef.current.filter(n => n.id !== payload.old.id);
                        notificationsRef.current = next;
                        setNotifications(next);
                        try {
                            localStorage.setItem('sp-notif-cache', notificationCache(next, user.id));
                        } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }
                    }
                })
                .subscribe();
        };
        void startRealtime();

        const cleanupNotifBc = listenBroadcast('smarter_poker_notif_sync', (msg) => {
            if ((msg?.tabId === BROADCAST_TAB_ID && msg?.instanceId === instanceId) || !mounted.current) return;
            if (msg?.userId && msg.userId !== user.id) return;
            // Deletion has an existing optimistic animation and broadcasts
            // before persistence. Preserve that flow; its failure emits refresh.
            if (msg?.action === 'delete' && msg?.id) {
                if (msg.tabId !== BROADCAST_TAB_ID) setNotifications(prev => prev.filter(n => n.id !== msg.id));
                return;
            }
            const action = typeof msg === 'string' ? msg : msg?.action;
            if (['mark_read', 'mark_all_read', 'refresh_notifications'].includes(action)) {
                // The broadcast is an invalidation, never authority to read or
                // delete every row. Fetch the persisted state for this account.
                fetchNotifications();
            }
        });
        const catchUp = () => {
            if (document.visibilityState === 'visible') fetchNotifications();
        };
        document.addEventListener('visibilitychange', catchUp);
        window.addEventListener('online', catchUp);

        return () => {
            cancelled = true;
            if (_ch) supabase.removeChannel(_ch);
            cleanupNotifBc();
            document.removeEventListener('visibilitychange', catchUp);
            window.removeEventListener('online', catchUp);
        };
    }, [user?.id, instanceId, fetchNotifications]);

    const markAsRead = async (input, { automatic = false } = {}) => {
        const actor = getAuthUser()?.id;
        if (!actor || actor !== user?.id || document.visibilityState === 'hidden') return false;
        const requested = Array.isArray(input) ? input : [input];
        const ids = [...new Set(requested)].filter(id =>
            !processingReadIds.current.has(id) && (!automatic || !failedReadIds.current.has(id)) &&
            notificationsRef.current.some(n => n.id === id && !n.read));
        if (!ids.length) return !requested.some(id => notificationsRef.current.some(n => n.id === id && !n.read));
        ids.forEach(id => { processingReadIds.current.add(id); failedReadIds.current.delete(id); });
        try {
            const token = await getAccessToken();
            if (!token) throw new Error('Read Status Could Not Be Saved');
            let savedIds, failure;
            try { savedIds = await persistNotificationReads(ids, token); }
            catch (error) { savedIds = error.savedIds || []; failure = error; }
            if (!mounted.current || getAuthUser()?.id !== actor) return false;
            if (failure) ids.filter(id => !savedIds.includes(id)).forEach(id => failedReadIds.current.add(id));
            if (!savedIds.length) throw failure || new Error('Read Status Could Not Be Saved');
            // Discard any response that began before this persisted write.
            feedRequestSequence.current++;
            paginationRef.current.loading = false;
            setLoadingMore(false);
            const readIds = new Set(savedIds);
            const next = notificationsRef.current.map(n => readIds.has(n.id) ? { ...n, read: true, is_read: true } : n);
            notificationsRef.current = next;
            setNotifications(next);
            try { localStorage.setItem('sp-notif-cache', notificationCache(next, actor)); } catch (_) { /* storage unavailable */ }
            if (typeof setLiveNotificationCount === 'function') {
                setLiveNotificationCount(prev => Math.max(0, (typeof prev === 'number' ? prev : 0) - savedIds.length));
            }
            eventBus.emit(EventType.NOTIFICATIONS_READ, { count: savedIds.length, liveCountApplied: typeof setLiveNotificationCount === 'function' }, 'NotificationsPage');
            busEmit.dataMutated('notifications');
            broadcastSync('smarter_poker_notif_sync', { action: 'refresh_notifications', tabId: BROADCAST_TAB_ID, instanceId, userId: actor });
            const fresh = await refreshNotifications({ force: true, invalidate: true });
            if (fresh && getAuthUser()?.id === actor) {
                if (typeof setLiveNotificationCount === 'function') setLiveNotificationCount(fresh.notificationCount);
                publishCount(fresh.notificationCount);
                if (window.self !== window.top) window.parent.postMessage({ type: 'SP_NOTIF_CLEARED', count: fresh.notificationCount }, window.location.origin);
            }
            if (failure) throw failure;
            return true;
        } catch (error) {
            ids.filter(id => notificationsRef.current.some(n => n.id === id && !n.read))
                .forEach(id => failedReadIds.current.add(id));
            console.warn('[Notifications] Read persistence failed:', error);
            toast.error('Read Status Could Not Be Saved. Please Try Again.');
            return false;
        } finally {
            ids.forEach(id => processingReadIds.current.delete(id));
        }
    };

    // Opening notifications reads rows actually shown, including later scrolls.
    // Observe this feed only: a popup and route may be mounted at the same time.
    const observerRef = useRef(null);
    useEffect(() => {
        if (loading || !user?.id || notifications.length === 0) return;
        const observer = new IntersectionObserver(entries => {
            const visible = entries.filter(entry => entry.isIntersecting);
            if (!visible.length) return;
            markAsRead(visible.map(entry => entry.target.getAttribute('data-notif-id')), { automatic: true }).then(saved => {
                if (saved) visible.forEach(entry => observer.unobserve(entry.target));
            });
        }, { threshold: 0.5 });
        observerRef.current = observer;
        feedRoot.current?.querySelectorAll('.unread-notification-row').forEach(el => observer.observe(el));
        return () => observer.disconnect();
    }, [notifications, loading, user?.id]);

    const markAllAsRead = async () => {
        const actor = getAuthUser()?.id;
        if (!actor || actor !== user?.id || document.visibilityState === 'hidden') return false;
        try {
            const token = await getAccessToken();
            if (!token) throw new Error('Read Status Could Not Be Saved');
            await persistMarkAllNotificationsRead(token);
            if (!mounted.current || getAuthUser()?.id !== actor) return false;
            feedRequestSequence.current++;
            paginationRef.current.loading = false;
            setLoadingMore(false);
            const next = notificationsRef.current.map(n => ({ ...n, read: true, is_read: true }));
            notificationsRef.current = next;
            setNotifications(next);
            try {
                localStorage.setItem('sp-notif-cache', notificationCache(next, actor));
                localStorage.setItem('sp-notif-count', '0');
            } catch (_) { /* storage unavailable */ }
            if (typeof setLiveNotificationCount === 'function') setLiveNotificationCount(0);
            publishCount(0);
            if (window.self !== window.top) window.parent.postMessage({ type: 'SP_NOTIF_CLEARED', count: 0 }, window.location.origin);
            eventBus.emit(EventType.NOTIFICATIONS_READ, { count: next.length, allRead: true }, 'NotificationsPage');
            busEmit.dataMutated('notifications');
            broadcastSync('smarter_poker_notif_sync', { action: 'mark_all_read', tabId: BROADCAST_TAB_ID, instanceId, userId: actor });
            const fresh = await refreshNotifications({ force: true, invalidate: true });
            if (fresh && getAuthUser()?.id === actor) {
                if (typeof setLiveNotificationCount === 'function') setLiveNotificationCount(fresh.notificationCount);
                publishCount(fresh.notificationCount);
                if (window.self !== window.top) window.parent.postMessage({ type: 'SP_NOTIF_CLEARED', count: fresh.notificationCount }, window.location.origin);
            }
            return true;
        } catch (error) {
            console.warn('[Notifications] Mark all read failed:', error);
            toast.error('Read Status Could Not Be Saved. Please Try Again.');
            return false;
        }
    };

    // ═══════════════════════════════════════════════════════════════════════════
    // FRIEND REQUEST HANDLERS (SmarterPoker-style: Decline = Auto-Follow)
    // ═══════════════════════════════════════════════════════════════════════════

    const handleAcceptFriendRequest = async (notification, e) => {
        e.stopPropagation(); // Prevent navigation
        if (!notification?.id || busyNotifIdsRef.current.has(notification.id)) return;

        // Get sender_id from notification data (stored by the trigger)
        const requesterId = notification.data?.sender_id || notification.data?.actor_id || notification.actor_id;
        const friendshipId = notification.data?.friendship_id;


        if (!requesterId || !user) {
            console.warn('Missing requesterId or user');
            return;
        }

        busyNotifIdsRef.current.add(notification.id);
        try {
            // Use friendship_id directly if available, otherwise find it
            let requestId = friendshipId;

            if (!requestId) {
                const { data: request } = await supabase
                    .from('friendships')
                    .select('id')
                    .eq('user_id', requesterId)
                    .eq('friend_id', user.id)
                    .eq('status', 'pending')
                    .maybeSingle();
                requestId = request?.id;
            }

            if (requestId) {
                const token = await getAccessToken();
                // ACCEPT THROUGH THE DEFINER DOOR (2026-11-26). `friendships`
                // has no UPDATE grant for authenticated. Verify { error } before
                // showing success so a failed RPC never lies to the player.
                const accepted = await supabase.rpc('accept_friendship', { p_friendship_id: requestId });
                if (accepted?.error || accepted?.data?.success === false) {
                    console.warn('[notifications] Friend accept refused:', accepted?.error?.message || accepted?.data?.error);
                    if (mounted.current) toast.error('Failed to accept friend request. Try again.');
                    fetchNotifications();
                    return;
                }

                if (token) {
                    try { await persistNotificationReads([notification.id], token); } catch (_) { /* best-effort read receipt */ }
                }
                if (mounted.current) {
                    const next = notificationsRef.current.map(n =>
                        n.id === notification.id
                            ? { ...n, message: 'Is Now Your Friend!', type: 'friend_accepted', handled: true, read: true, is_read: true }
                            : n
                    );
                    notificationsRef.current = next;
                    setNotifications(next);
                    try { localStorage.setItem('sp-notif-cache', notificationCache(next, user.id)); } catch (_) { /* storage unavailable */ }
                    toast.success('Friend request accepted!');
                }
                const fresh = await refreshNotifications({ force: true, invalidate: true });
                if (fresh && typeof fresh.notificationCount === 'number') {
                    if (typeof setLiveNotificationCount === 'function') setLiveNotificationCount(fresh.notificationCount);
                    publishCount(fresh.notificationCount);
                }

                // Sync friends page cross-tab + EventBus
                busEmit.dataMutated('friends');
                broadcastSync('smarter_poker_friends_sync', 'refresh');
                broadcastSync('smarter_poker_notif_sync', { action: 'refresh_notifications', tabId: BROADCAST_TAB_ID, instanceId, userId: user.id });
            } else {
                console.warn('Could not find friendship to accept');
                toast.error('Could not find friend request.');
            }
        } catch (err) {
            console.warn('Error accepting friend request:', err);
            toast.error('Failed to accept friend request. Try again.');
        } finally {
            busyNotifIdsRef.current.delete(notification.id);
        }
    };

    const handleDeclineFriendRequest = async (notification, e) => {
        e.stopPropagation(); // Prevent navigation
        if (!notification?.id || busyNotifIdsRef.current.has(notification.id)) return;

        // Get sender_id from notification data (stored by the trigger)
        const requesterId = notification.data?.sender_id || notification.data?.actor_id || notification.actor_id;
        const friendshipId = notification.data?.friendship_id;


        if (!requesterId || !user) {
            console.warn('Missing requesterId or user');
            return;
        }

        busyNotifIdsRef.current.add(notification.id);
        try {
            const deleteQuery = friendshipId
                ? supabase.from('friendships').delete().eq('id', friendshipId)
                : supabase.from('friendships').delete().eq('user_id', requesterId).eq('friend_id', user.id).eq('status', 'pending');
            const { error: deleteErr } = await deleteQuery;
            if (deleteErr) {
                console.warn('[notifications] Friend decline failed:', deleteErr.message);
                if (mounted.current) toast.error('Failed to decline request. Try again.');
                fetchNotifications();
                return;
            }

            const token = await getAccessToken();
            if (token) {
                try { await persistNotificationReads([notification.id], token); } catch (_) { /* best-effort read receipt */ }
            }

            if (mounted.current) {
                const next = notificationsRef.current.map(n =>
                    n.id === notification.id
                        ? { ...n, message: 'Friend Request Declined', handled: true, read: true, is_read: true }
                        : n
                );
                notificationsRef.current = next;
                setNotifications(next);
                try { localStorage.setItem('sp-notif-cache', notificationCache(next, user.id)); } catch (_) { /* storage unavailable */ }
                toast.success('Friend request declined.');
            }
            const fresh = await refreshNotifications({ force: true, invalidate: true });
            if (fresh && typeof fresh.notificationCount === 'number') {
                if (typeof setLiveNotificationCount === 'function') setLiveNotificationCount(fresh.notificationCount);
                publishCount(fresh.notificationCount);
            }

            // Sync friends page cross-tab + EventBus
            busEmit.dataMutated('friends');
            broadcastSync('smarter_poker_friends_sync', 'refresh');
            broadcastSync('smarter_poker_notif_sync', { action: 'refresh_notifications', tabId: BROADCAST_TAB_ID, instanceId, userId: user.id });
        } catch (err) {
            console.warn('Error declining friend request:', err);
            toast.error('Failed to decline request. Try again.');
        } finally {
            busyNotifIdsRef.current.delete(notification.id);
        }
    };

    // A type the player turned off is not received (Dan, 2026-12-17): its rows
    // are left out of the list and the unread count, never painted "Muted".
    // The feed API already leaves them out; this covers a row that arrived over
    // Realtime or sat in a page before the switch.
    const shownNotifications = notifications.filter(n => !isNotificationTypeTurnedOff(n, mutedTypeKeys));
    const unreadCount = shownNotifications.filter(n => !n.read).length;
    // Sections are presentation-only. Keep every source row intact so the
    // existing per-notification read/delete/routing rules remain unchanged.
    const visibleNotificationGroups = groupNotificationsByDate(
        shownNotifications.filter(n => isVisibleNotification(n, user?.id) && user?.id === getAuthUser()?.id)
    );

    if (loading) {
        return (
            <PageTransition>
                {/* Not when embedded: a popup must not retitle the tab or
                    rewrite the canonical URL of the page it is covering. */}
                {!isInIframe && <SEOHead title="Notifications" description="Loading notifications..." canonical="/hub/notifications" noindex={true} />}
                <div style={{ minHeight: '100vh', width: '100%', maxWidth: '100vw', overflowX: 'hidden', boxSizing: 'border-box', background: C.bg, fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif' }}>
                    {!isInIframe && <UniversalHeader pageDepth={1} onMenuClick={() => setMenuOpen(true)} />}
                    <div style={{ maxWidth: 680, margin: '0 auto', padding: 16 }}>
                        {[1,2,3,4,5].map(i => (
                            <div key={i} style={{ display: 'flex', gap: 12, padding: 16, background: C.card, borderBottom: `1px solid ${C.border}` }}>
                                <div style={{ width: 56, height: 56, borderRadius: '50%', background: '#E4E6EB', animation: 'shimmer 1.5s infinite' }} />
                                <div style={{ flex: 1 }}>
                                    <div style={{ width: '70%', height: 14, borderRadius: 7, background: '#E4E6EB', marginBottom: 8, animation: 'shimmer 1.5s infinite' }} />
                                    <div style={{ width: '40%', height: 10, borderRadius: 5, background: '#E4E6EB', animation: 'shimmer 1.5s infinite' }} />
                                </div>
                            </div>
                        ))}
                    </div>
                    <style>{`
                        @keyframes shimmer { 0%, 100% { opacity: 1; } 50% { opacity: 0.4; } }
                    `}</style>
                </div>
            </PageTransition>
        );
    }

    return (
        <PageTransition>
            {/* Not when embedded — see the loading branch above. */}
            {!isInIframe && (
                <SEOHead
                    title="Notifications"
                    description="Stay Updated With Your Latest Activity, Friend Requests, Game Invitations, And Community Updates."
                    canonical="/hub/notifications"
                    noindex={true}
                />
            )}
            <style>{`
                .notifications-page {
                    padding-bottom: 70px;
                    width: 100%;
                    max-width: 100vw;
                    overflow-x: hidden;
                    box-sizing: border-box;
                }
                @media (max-width: 768px) {
                    .notifications-list {
                        max-width: 100% !important;
                        width: 100% !important;
                    }
                    .notif-header-bar {
                        padding: 10px 12px !important;
                    }
                }
            `}</style>
            <div ref={feedRoot} className="notifications-page" style={{ minHeight: '100vh', background: C.bg, fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif' }}>
                {/* Header - Universal Header (hidden when inside overlay iframe) */}
                {!isInIframe && <UniversalHeader pageDepth={1} onMenuClick={() => setMenuOpen(true)} />}
                {!isInIframe && <HamburgerMenu
                    isOpen={menuOpen}
                    onClose={() => setMenuOpen(false)}
                    direction="right"
                    theme="light"
                    user={user}
                    menuItems={menuConfig.menuItems}
                    bottomLinks={menuConfig.bottomLinks}
                />}
                <header className="notif-header-bar" style={{ background: C.card, padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: `1px solid ${C.border}` }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: C.text }}>Notifications</h1>
                        {Math.max(unreadCount, liveNotificationCount || 0) > 0 && (
                            <span style={{
                                background: C.red, color: 'white', borderRadius: 12,
                                padding: '2px 8px', fontSize: 12, fontWeight: 600
                            }}>{Math.max(unreadCount, liveNotificationCount || 0)}</span>
                        )}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        {(() => {
                            const turnedOffCount = listTurnedOffNotificationTargets(mutedTypeKeys).length;
                            if (turnedOffCount === 0) return null;
                            return (
                                <button
                                    type="button"
                                    data-testid="notif-turned-off-manager-trigger"
                                    onClick={() => setShowMutedManager(true)}
                                    style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: 5,
                                        background: '#E4E6EB',
                                        border: 'none',
                                        borderRadius: 16,
                                        color: C.text,
                                        fontWeight: 600,
                                        fontSize: 13,
                                        cursor: 'pointer',
                                        padding: '5px 10px',
                                    }}
                                >
                                    <BellOff size={14} color={C.textSec} />
                                    {`Turned Off (${turnedOffCount})`}
                                </button>
                            );
                        })()}
                        {Math.max(unreadCount, liveNotificationCount || 0) > 0 && (
                            <button
                                type="button"
                                onClick={async () => {
                                    const saved = await markAllAsRead();
                                    if (saved) toast.success('All Notifications Marked As Read');
                                }}
                                style={{
                                    background: 'transparent', border: 'none', color: C.blue,
                                    fontWeight: 600, fontSize: 14, cursor: 'pointer', padding: '4px 8px'
                                }}
                            >
                                Mark All As Read
                            </button>
                        )}
                    </div>
                </header>

                {undoMute && (
                    <div
                        role="status"
                        data-testid="notif-mute-undo-bar"
                        style={{
                            maxWidth: 680,
                            margin: '8px auto 0',
                            padding: '10px 14px',
                            background: '#1C1E21',
                            color: '#FFFFFF',
                            borderRadius: 10,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 12,
                            fontSize: 13,
                            fontWeight: 500,
                        }}
                    >
                        <span>{`Turned Off ${undoMute.label} Notifications`}</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <button
                                type="button"
                                disabled={mutingTypeKey === undoMute.key}
                                onClick={() => handleToggleNotificationType(undoMute, true)}
                                style={{
                                    background: 'transparent',
                                    border: 'none',
                                    color: '#4599FF',
                                    fontWeight: 700,
                                    fontSize: 13,
                                    cursor: 'pointer',
                                    padding: '2px 6px',
                                }}
                            >
                                Undo
                            </button>
                            <button
                                type="button"
                                aria-label="Dismiss Notice"
                                onClick={() => setUndoMute(null)}
                                style={{
                                    background: 'transparent',
                                    border: 'none',
                                    color: '#B0B3B8',
                                    cursor: 'pointer',
                                    display: 'flex',
                                    padding: 2,
                                }}
                            >
                                <X size={15} />
                            </button>
                        </div>
                    </div>
                )}

                {/* Notifications List */}
                <div
                    className="notifications-list"
                    style={{ maxWidth: 680, margin: '0 auto' }}
                >
                    {loadError && (
                        <div
                            role="alert"
                            style={{
                                margin: '12px 16px',
                                padding: '12px 14px',
                                background: '#FFF1F2',
                                border: '1px solid #FECDD3',
                                borderRadius: 10,
                                color: '#9F1239',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 12,
                                fontSize: 13,
                                fontWeight: 600,
                            }}
                        >
                            <span>{loadError}</span>
                            <button
                                type="button"
                                onClick={() => { setLoadError(null); setLoading(true); fetchNotifications(); }}
                                style={{
                                    background: '#9F1239',
                                    color: '#FFFFFF',
                                    border: 'none',
                                    borderRadius: 8,
                                    padding: '6px 12px',
                                    fontSize: 12,
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                }}
                            >
                                Retry
                            </button>
                        </div>
                    )}
                    {notifications.length === 0 ? (
                        <div style={{ padding: 40, textAlign: 'center' }}>
                            <div style={{ fontSize: 48, display: 'flex', justifyContent: 'center', marginBottom: 8 }}>
                                <Bell size={48} color={C.textSec} />
                            </div>
                            <h3 style={{ color: C.text, marginTop: 8 }}>{loadError ? 'Notifications Unavailable' : 'No Notifications Yet'}</h3>
                            <p style={{ color: C.textSec }}>{loadError ? 'We Could Not Reach Your Notifications Right Now. Tap Retry Above To Try Again.' : "When Someone Likes, Comments, Or Tags You, You'll See It Here."}</p>
                        </div>
                    ) : visibleNotificationGroups.length === 0 ? (
                        <div style={{ padding: 40, textAlign: 'center' }}>
                            <div style={{ fontSize: 48, display: 'flex', justifyContent: 'center', marginBottom: 8 }}>
                                <BellOff size={44} color={C.textSec} />
                            </div>
                            <h3 style={{ color: C.text, marginTop: 8 }}>All Current Notifications Are Turned Off</h3>
                            <p style={{ color: C.textSec }}>You Turned Off The Notification Types Matching Your Current Feed.</p>
                            {listTurnedOffNotificationTargets(mutedTypeKeys).length > 0 && (
                                <button
                                    type="button"
                                    onClick={() => setShowMutedManager(true)}
                                    style={{
                                        marginTop: 8,
                                        background: C.blue,
                                        color: '#FFFFFF',
                                        border: 'none',
                                        borderRadius: 8,
                                        padding: '8px 16px',
                                        fontSize: 13,
                                        fontWeight: 600,
                                        cursor: 'pointer',
                                    }}
                                >
                                    Manage Turned Off Types
                                </button>
                            )}
                        </div>
                    ) : (
                        visibleNotificationGroups.map(group => (
                            <section key={group.label} aria-label={group.label}>
                                <h2 style={{ margin: 0, padding: '14px 16px 8px', color: C.textSec, fontSize: 13, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', background: C.bg }}>
                                    {group.label}
                                </h2>
                                {group.notifications.map(n => {
                            // Comprehensive notification icon map — category-based + message parsing
                            const getNotifIcon = () => {
                                const s = 14; const clr = '#fff';
                                const t = n.type || '';
                                const msg = (n.message || '').toLowerCase();

                                // ── Settlement / Financial ──────────────────
                                if (t === 'settlement' || t === 'weekly_settlement' || t === 'settlement_hold')
                                    return { icon: <Banknote size={s} color={clr} />, bg: '#22C55E' };
                                if (t === 'payout' || t === 'rakeback' || t === 'refund' || t === 'bonus' || t === 'rakeback_sent' || t === 'rakeback_available')
                                    return { icon: <Banknote size={s} color={clr} />, bg: '#22C55E' };

                                // ── Home Games ──────────────────────────────
                                if (t === 'home_game_new' || t === 'home_game' || t === 'home_game_invite')
                                    return { icon: <Spade size={s} color={clr} />, bg: '#00d4ff' };
                                if (t === 'home_game_rsvp' || t === 'home_game_seat_request')
                                    return { icon: <UserCheck size={s} color={clr} />, bg: '#0096ff' };
                                if (t === 'home_game_rsvp_confirmed' || t === 'home_game_rsvp_approved')
                                    return { icon: <UserCheck size={s} color={clr} />, bg: '#22C55E' };
                                if (t === 'home_game_cancelled')
                                    return { icon: <Bell size={s} color={clr} />, bg: '#FA383E' };
                                if (t === 'home_game_host_broadcast' || t === 'home_game_reminder')
                                    return { icon: <Megaphone size={s} color={clr} />, bg: '#ffd60a' };

                                // ── Group / Club ────────────────────────────
                                if (t === 'home_group_announcement' || t === 'home_group_announcement_followed' || t === 'club_announcement' || t === 'venue_announcement') {
                                    if (msg.includes('seat')) return { icon: <UserCheck size={s} color={clr} />, bg: '#1877F2' };
                                    if (msg.includes('roster')) return { icon: <Users size={s} color={clr} />, bg: '#00d4ff' };
                                    return { icon: <Megaphone size={s} color={clr} />, bg: '#ffd60a' };
                                }
                                if (t === 'home_group_friend_joined' || t === 'member_joined') {
                                    if (msg.includes('seat')) return { icon: <UserCheck size={s} color={clr} />, bg: '#1877F2' };
                                    if (msg.includes('roster')) return { icon: <Users size={s} color={clr} />, bg: '#00d4ff' };
                                    if (msg.includes('rsvp') || msg.includes('late')) return { icon: <Bell size={s} color={clr} />, bg: '#ffd60a' };
                                    if (msg.includes('dm_')) return { icon: <MessageCircle size={s} color={clr} />, bg: '#1877F2' };
                                    return { icon: <UserPlus size={s} color={clr} />, bg: '#42B72A' };
                                }
                                if (t === 'home_group_approved' || t === 'home_group_pending_request')
                                    return { icon: <UserCheck size={s} color={clr} />, bg: '#42B72A' };
                                if (t === 'home_group_banned' || t === 'home_group_hidden')
                                    return { icon: <ShieldCheck size={s} color={clr} />, bg: '#FA383E' };

                                // ── Friends & Follows ───────────────────────
                                if (t === 'friend_request')
                                    return { icon: <UserPlus size={s} color={clr} />, bg: '#1877F2' };
                                if (t === 'friend_accepted' || t === 'friend_accept')
                                    return { icon: <UserCheck size={s} color={clr} />, bg: '#42B72A' };
                                if (t === 'new_follow' || t === 'follow' || t === 'follow_request' || t === 'page_new_follower')
                                    return { icon: <Eye size={s} color={clr} />, bg: '#0096ff' };

                                // ── Likes & Reactions ────────────────────────
                                if (t === 'like' || t === 'home_post_like' || t === 'page_like' || t === 'post_liked')
                                    return { icon: <ThumbsUp size={s} color={clr} />, bg: '#1877F2' };
                                if (t === 'love')
                                    return { icon: <Heart size={s} color={clr} />, bg: '#FA383E' };

                                // ── Comments & Messages ──────────────────────
                                if (t === 'comment' || t === 'home_post_comment' || t === 'page_comment' || t === 'post_commented' || t === 'strategy_comment')
                                    return { icon: <MessageCircle size={s} color={clr} />, bg: '#22C55E' };
                                if (t === 'mention' || t === 'page_mention')
                                    return { icon: <AtSign size={s} color={clr} />, bg: '#00d4ff' };
                                if (t === 'message' || t === 'messenger_message' || t === 'missed_call')
                                    return { icon: <MessageCircle size={s} color={clr} />, bg: '#1877F2' };
                                if (t === 'share')
                                    return { icon: <Share2 size={s} color={clr} />, bg: '#1877F2' };

                                // ── Tournaments ─────────────────────────────
                                if (t.startsWith('tournament'))
                                    return { icon: <Trophy size={s} color={clr} />, bg: '#ffd60a' };

                                // ── Achievements & Badges ───────────────────
                                if (t === 'achievement' || t === 'home_badges_earned' || t === 'level_up' || t === 'streak' || t === 'streak_reward')
                                    return { icon: <Star size={s} color={clr} />, bg: '#ffd60a' };

                                // ── Live / Venue ────────────────────────────
                                if (t === 'live' || t === 'live_game' || t === 'called_for_seat' || t === 'seat_ready' || t === 'waitlist_update')
                                    return { icon: <Radio size={s} color={clr} />, bg: '#FA383E' };
                                if (t === 'venue' || t === 'venue_claim_approved' || t === 'venue_review')
                                    return { icon: <Spade size={s} color={clr} />, bg: '#00d4ff' };

                                // ── System / Admin ──────────────────────────
                                if (t === 'system' || t === 'moderation_alert' || t === 'geofence_alert' || t === 'fraud_alert')
                                    return { icon: <Zap size={s} color={clr} />, bg: '#00d4ff' };

                                // ── Smart message-content fallback ──────────
                                if (msg.includes('settlement') || msg.includes('rake')) return { icon: <Banknote size={s} color={clr} />, bg: '#22C55E' };
                                if (msg.includes('friend')) return { icon: <UserPlus size={s} color={clr} />, bg: '#42B72A' };
                                if (msg.includes('tournament') || msg.includes('trophy')) return { icon: <Trophy size={s} color={clr} />, bg: '#ffd60a' };

                                // ── Default ─────────────────────────────────
                                return { icon: <Bell size={s} color={clr} />, bg: '#1877F2' };
                            };
                            const { icon: ActionIcon, bg: iconBg } = getNotifIcon();

                            // Navigate to page detail or user profile
                            const handleClick = () => {
                                if (suppressNextClickRef.current) {
                                    suppressNextClickRef.current = false;
                                    return;
                                }
                                // [Audit#18] Mark as read on click-through
                                if (!n.read) markAsRead(n.id);

                                const navigate = (path) => {
                                    if (!path) return;
                                    
                                    // Handle absolute URLs correctly instead of passing them to router.push
                                    let localPath = path;
                                    if (path.startsWith('http://') || path.startsWith('https://')) {
                                        try {
                                            const urlObj = new URL(path);
                                            // Only use pathname+search+hash if it's our domain, else redirect fully
                                            if (urlObj.hostname === window.location.hostname || urlObj.hostname === 'smarter.poker') {
                                                localPath = urlObj.pathname + urlObj.search + urlObj.hash;
                                            } else {
                                                window.open(path, '_blank');
                                                return;
                                            }
                                        } catch(e) {
                                            console.warn('Invalid URL:', path);
                                        }
                                    }

                                    try {
                                        if (window.self !== window.top) {
                                            // Club Arena embeds this page (?embed=ca) and can
                                            // route to its own paths in-SPA. Handing it the
                                            // path instead of reloading the top document keeps
                                            // the already-warm table client alive — reloading
                                            // to open a seat-open alert would tear down the
                                            // socket and rebuild the whole SPA.
                                            // The parent ignores anything outside its basename,
                                            // so fall through to a real navigation for those.
                                            const embedder = new URLSearchParams(window.location.search).get('embed');
                                            if (embedder === 'ca' && localPath.startsWith('/hub/club-arena')) {
                                                window.parent.postMessage(
                                                    { type: 'SP_NOTIF_NAVIGATE', path: localPath },
                                                    window.location.origin
                                                );
                                                return;
                                            }
                                            window.top.location.href = localPath;
                                        } else {
                                            router.push(localPath);
                                        }
                                    } catch (_) {
                                        window.location.href = localPath;
                                    }
                                };

                                const t = n.type || '';
                                const d = n.data || {};

                                // ── Live streams: viewer state, not a plain route ──────
                                // These stay local because they need the stream id folded
                                // into the social-media viewer mount, and live_invite has
                                // to unpack a '[LIVE_INVITE]' prefixed querystring out of
                                // data.content. Everything below them is generic routing
                                // and belongs to the shared resolver.
                                if (!n.link && !n.action_url) {
                                    if (t === 'live' || t === 'live_started' || t === 'live_now') {
                                        const sid = d.stream_id || d.streamId;
                                        if (sid) { navigate(`/hub/social-media?stream=${sid}`); return; }
                                        navigate('/hub/lives'); return;
                                    }
                                    if (t === 'live_invite') {
                                        navigate(liveInviteHref(d.content || '')); return;
                                    }
                                    if (t === 'live_scheduled') { navigate('/hub/lives'); return; }
                                }

                                // ── Home games keep their slug-aware URL builder ───────
                                // homeGameUrl() resolves a group UUID through the Phase 41
                                // venue route; a raw /hub/home-games/<uuid> 404s.
                                if (!n.link && !n.action_url
                                    && (t.startsWith('home_group') || t.startsWith('home_game') || t === 'member_joined')) {
                                    if (d.group_id) { navigate(homeGameUrl({ id: d.group_id })); return; }
                                    navigate('/hub/home-games'); return;
                                }

                                // ── Everything else: ONE resolver, shared with the API ──
                                // /api/notifications/feed already ran this and put the
                                // answer in n.link. Running it again here costs nothing
                                // and covers rows that arrived by realtime INSERT without
                                // passing through the API. See src/lib/notificationRoute.js.
                                const target = resolveNotificationRoute(n);
                                if (target) { navigate(target); return; }

                                // Genuinely nowhere to go. The row is rendered
                                // unclickable (see isClickable), so this is unreachable
                                // in practice — it exists so a future type that slips
                                // past the resolver fails visibly in the console rather
                                // than looking like a broken tap.
                                console.warn('[notifications] No route for type:', t, n.id);
                            };


                            
                            // BUG-16 fix: include home_game/home_group types in isClickable
                            // BUG-14 fix: n.link / n.action_url makes any notification clickable
                            // A row shows the pointer cursor only when tapping it
                            // will actually go somewhere. This used to be its own
                            // hand-maintained list of payload keys that drifted from
                            // the routing switch below it, so rows advertised
                            // themselves as clickable and then did nothing.
                            // Now it asks exactly the same question handleClick does.
                            const isClickable = !!(
                                resolveNotificationRoute(n) ||
                                (n.type && (n.type.startsWith('live') || n.type.startsWith('home_') || n.type === 'member_joined'))
                            );

                            const isDeleting = deletingIds.has(n.id);

                            return (
                                <div
                                    key={n.id}
                                    className={!n.read ? "unread-notification-row" : ""}
                                    data-notif-id={n.id}
                                    style={{
                                        position: 'relative', overflow: 'hidden',
                                        borderBottom: `1px solid ${C.border}`,
                                        opacity: isDeleting ? 0 : 1,
                                        // [Audit#10] 800px to fit friend_request rows with Accept+Decline buttons
                                        maxHeight: isDeleting ? 0 : 800,
                                        transition: 'opacity 0.3s ease, max-height 0.3s ease',
                                    }}
                                >
                                    {/* Main notification row */}
                                    <div
                                        role={isClickable ? 'button' : undefined}
                                        tabIndex={isClickable ? 0 : undefined}
                                        onClick={handleClick}
                                        onKeyDown={isClickable ? (e) => {
                                            if (e.key === 'Enter' || e.key === ' ') {
                                                e.preventDefault();
                                                handleClick();
                                            }
                                        } : undefined}
                                        onTouchStart={(e) => startLongPress(n, e)}
                                        onTouchMove={moveLongPress}
                                        onTouchEnd={clearLongPressTimer}
                                        onTouchCancel={clearLongPressTimer}
                                        onContextMenu={(e) => {
                                            e.preventDefault();
                                            openActionSheet(n);
                                        }}
                                        style={{
                                            padding: 16, display: 'flex', gap: 12, alignItems: 'flex-start',
                                            background: n.read ? C.card : 'rgba(24, 119, 242, 0.08)',
                                            cursor: isClickable ? 'pointer' : 'default',
                                            position: 'relative', zIndex: 2,
                                            transition: 'background 0.2s ease',
                                            WebkitTouchCallout: 'none',
                                            userSelect: 'none',
                                        }}
                                    >
                                        {/* Avatar with Lucide action badge */}
                                        <div style={{ position: 'relative', flexShrink: 0 }}>
                                            <img
                                                src={n.actor_avatar_url || '/default-avatar.png'}
                                                alt={n.actor_name || 'User'}
                                                style={{
                                                    width: 56, height: 56, borderRadius: '50%',
                                                    objectFit: 'cover', border: '2px solid #ddd'
                                                }}
                                                loading="lazy" />
                                            <div style={{
                                                position: 'absolute', bottom: -2, right: -2,
                                                width: 24, height: 24, borderRadius: '50%',
                                                background: iconBg, border: '2px solid white',
                                                display: 'flex', alignItems: 'center', justifyContent: 'center'
                                            }}>{ActionIcon}</div>
                                        </div>
                                        <div style={{ flex: 1 }}>
                                            <div style={{ fontSize: 15, color: C.text, lineHeight: 1.4 }}>
                                                <span style={{ fontWeight: 700 }}>{n.actor_name || n.title}</span>
                                                {' '}{notificationMessageText(n)}
                                            </div>
                                            <div style={{ fontSize: 12, color: n.read ? C.textSec : C.blue, marginTop: 4, fontWeight: n.read ? 400 : 600, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                                <span>{timeAgo(n.created_at)}</span>
                                            </div>

                                            {n.operationalResolution && n.operationalResolution.status !== 'resolved' && (
                                                <div data-alert-status={n.operationalResolution.status}
                                                    style={{ fontSize: 12, marginTop: 4, color: n.operationalResolution.status === 'resolved' ? C.green : C.textSec }}>
                                                    {n.operationalResolution.status === 'resolved' ? 'Resolved' : n.operationalResolution.status === 'open' ? 'Open' : 'Status Unavailable'}
                                                </div>
                                            )}
                                            {(n.type === 'cashout_overdue' || n.type === 'cashout_prebreach_warning') && (n.data?.resolution_label || n.metadata?.resolution_label) && (
                                                <div
                                                    data-payout-resolution={n.data?.resolution_status || n.metadata?.resolution_status || 'resolved'}
                                                    style={{
                                                        display: 'inline-flex',
                                                        alignItems: 'center',
                                                        gap: 4,
                                                        marginTop: 5,
                                                        padding: '2px 8px',
                                                        borderRadius: 999,
                                                        fontSize: 11,
                                                        fontWeight: 700,
                                                        color: '#166534',
                                                        background: 'rgba(34, 197, 94, 0.14)',
                                                    }}
                                                >
                                                    {`✓ ${n.data?.resolution_label || n.metadata?.resolution_label}`}
                                                </div>
                                            )}

                                            {/* Join notices: Approve / Deny while pending, current state after (clubJoinNotice.mjs). */}
                                            {n.joinNotice && (
                                                <JoinNoticeActions
                                                    notice={n.joinNotice}
                                                    playerName={n.actor_name}
                                                    onState={(state) => setNotifications(prev => prev.map(row =>
                                                        row.id === n.id ? { ...row, joinNotice: { ...row.joinNotice, state } } : row))}
                                                />
                                            )}

                                            {/* Accept/Decline buttons for friend requests */}
                                            {n.type === 'friend_request' && !n.handled && (
                                                <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                                                    <button
                                                        onClick={(e) => handleAcceptFriendRequest(n, e)}
                                                        style={{
                                                            padding: '8px 20px',
                                                            borderRadius: 20,
                                                            border: 'none',
                                                            background: C.blue,
                                                            color: 'white',
                                                            fontWeight: 600,
                                                            fontSize: 14,
                                                            cursor: 'pointer',
                                                            transition: 'all 0.2s',
                                                            minWidth: 90,
                                                            boxSizing: 'border-box'
                                                        }}
                                                    >
                                                        Confirm
                                                    </button>
                                                    <button
                                                        onClick={(e) => handleDeclineFriendRequest(n, e)}
                                                        style={{
                                                            padding: '8px 20px',
                                                            borderRadius: 20,
                                                            border: 'none',
                                                            background: '#E4E6EB',
                                                            color: C.text,
                                                            fontWeight: 600,
                                                            fontSize: 14,
                                                            cursor: 'pointer',
                                                            transition: 'all 0.2s',
                                                            minWidth: 90,
                                                            boxSizing: 'border-box'
                                                        }}
                                                        title="They'll Become Your Follower"
                                                    >
                                                        Decline
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                        {/* Unread dot + options + delete button */}
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0, marginTop: 4 }}>
                                            {!n.read && (
                                                <div style={{ width: 12, height: 12, borderRadius: '50%', background: C.blue }} />
                                            )}
                                            <button
                                                type="button"
                                                aria-label="Notification Options"
                                                title="Notification Options"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    openActionSheet(n);
                                                }}
                                                style={{
                                                    background: 'none', border: 'none', cursor: 'pointer',
                                                    padding: 4, borderRadius: '50%', display: 'flex',
                                                    opacity: 0.65, transition: 'opacity 0.2s'
                                                }}
                                                onMouseEnter={(e) => e.currentTarget.style.opacity = '1'}
                                                onMouseLeave={(e) => e.currentTarget.style.opacity = '0.65'}
                                            >
                                                <MoreHorizontal size={18} color={C.textSec} />
                                            </button>
                                            <button
                                                type="button"
                                                aria-label="Delete Notification"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleDelete(n.id, e);
                                                }}
                                                style={{
                                                    background: 'none', border: 'none', cursor: 'pointer',
                                                    padding: 4, borderRadius: '50%', display: 'flex',
                                                    opacity: 0.4, transition: 'opacity 0.2s'
                                                }}
                                                onMouseEnter={(e) => e.currentTarget.style.opacity = '1'}
                                                onMouseLeave={(e) => e.currentTarget.style.opacity = '0.4'}
                                                title="Delete Notification"
                                            >
                                                <X size={16} color={C.textSec} />
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            );
                                })}
                            </section>
                        ))
                    )}
                </div>

                {nextCursor && (
                    <div style={{ maxWidth: 680, margin: '16px auto', textAlign: 'center' }}>
                        <button type="button" disabled={loadingMore}
                            onClick={() => fetchNotifications(undefined, { append: true })}
                            style={{ padding: '12px 24px', borderRadius: 12, border: `1px solid ${C.border}`, background: C.card, color: C.blue, cursor: loadingMore ? 'wait' : 'pointer' }}>
                            {loadingMore ? 'Loading Notifications...' : 'Load More Notifications'}
                        </button>
                    </div>
                )}

                {/* Bottom padding for mobile nav — CSS .notifications-page handles 70px clearance for non-iframe */}
                <div style={{ height: isInIframe ? 20 : 0 }} />

                {actionSheetNotif && (() => {
                    const muteTarget = resolveNotificationMuteTarget(actionSheetNotif);
                    const isMuted = muteTarget ? mutedTypeKeys.has(muteTarget.key) : false;
                    const busy = muteTarget && mutingTypeKey === muteTarget.key;
                    return (
                        <div
                            role="dialog"
                            aria-modal="true"
                            aria-label="Notification Options"
                            data-testid="notif-action-sheet"
                            onClick={() => setActionSheetNotif(null)}
                            style={{
                                position: 'fixed',
                                inset: 0,
                                zIndex: 10050,
                                background: 'rgba(0, 0, 0, 0.5)',
                                display: 'flex',
                                alignItems: 'flex-end',
                                justifyContent: 'center',
                                padding: 12,
                            }}
                        >
                            <div
                                onClick={(e) => e.stopPropagation()}
                                style={{
                                    width: '100%',
                                    maxWidth: 480,
                                    background: C.card,
                                    borderRadius: 16,
                                    padding: '16px 14px 14px',
                                    boxShadow: '0 12px 32px rgba(0, 0, 0, 0.28)',
                                }}
                            >
                                <div style={{
                                    fontSize: 13,
                                    color: C.textSec,
                                    padding: '0 6px 12px',
                                    borderBottom: `1px solid ${C.border}`,
                                    marginBottom: 8,
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap',
                                }}>
                                    {actionSheetNotif.actor_name || actionSheetNotif.title || 'Notification'}
                                </div>

                                {muteTarget && (
                                    <button
                                        type="button"
                                        disabled={Boolean(busy)}
                                        onClick={() => handleToggleNotificationType(muteTarget, isMuted)}
                                        style={{
                                            width: '100%',
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: 12,
                                            padding: '12px 10px',
                                            borderRadius: 10,
                                            border: 'none',
                                            background: 'transparent',
                                            cursor: busy ? 'wait' : 'pointer',
                                            textAlign: 'left',
                                            color: C.text,
                                        }}
                                    >
                                        <span style={{
                                            width: 36,
                                            height: 36,
                                            borderRadius: '50%',
                                            background: '#E4E6EB',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            flexShrink: 0,
                                        }}>
                                            {isMuted ? <Bell size={18} color={C.text} /> : <BellOff size={18} color={C.text} />}
                                        </span>
                                        <span style={{ flex: 1 }}>
                                            <span style={{ display: 'block', fontSize: 15, fontWeight: 600 }}>
                                                {isMuted
                                                    ? `Turn On ${muteTarget.label} Notifications`
                                                    : `Don't Receive ${muteTarget.label} Notifications`}
                                            </span>
                                            <span style={{ display: 'block', fontSize: 12, color: C.textSec, marginTop: 2 }}>
                                                {isMuted
                                                    ? 'Resume Receiving These Notifications.'
                                                    : 'Stop Receiving These Notifications. You Can Re-Enable Anytime In Settings.'}
                                            </span>
                                        </span>
                                    </button>
                                )}

                                <button
                                    type="button"
                                    onClick={(e) => {
                                        const targetId = actionSheetNotif.id;
                                        setActionSheetNotif(null);
                                        handleDelete(targetId, e);
                                    }}
                                    style={{
                                        width: '100%',
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: 12,
                                        padding: '12px 10px',
                                        borderRadius: 10,
                                        border: 'none',
                                        background: 'transparent',
                                        cursor: 'pointer',
                                        textAlign: 'left',
                                        color: C.text,
                                    }}
                                >
                                    <span style={{
                                        width: 36,
                                        height: 36,
                                        borderRadius: '50%',
                                        background: '#E4E6EB',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        flexShrink: 0,
                                    }}>
                                        <Trash2 size={18} color={C.text} />
                                    </span>
                                    <span style={{ fontSize: 15, fontWeight: 600 }}>Remove This Notification</span>
                                </button>

                                <button
                                    type="button"
                                    onClick={() => setActionSheetNotif(null)}
                                    style={{
                                        width: '100%',
                                        marginTop: 8,
                                        padding: '11px 12px',
                                        borderRadius: 10,
                                        border: 'none',
                                        background: '#E4E6EB',
                                        color: C.text,
                                        fontSize: 15,
                                        fontWeight: 600,
                                        cursor: 'pointer',
                                    }}
                                >
                                    Cancel
                                </button>
                            </div>
                        </div>
                    );
                })()}
                {showMutedManager && (() => {
                    const mutedTargets = listTurnedOffNotificationTargets(mutedTypeKeys);
                    return (
                        <div
                            role="dialog"
                            aria-modal="true"
                            aria-label="Turned Off Notifications"
                            data-testid="notif-turned-off-manager-sheet"
                            onClick={() => setShowMutedManager(false)}
                            style={{
                                position: 'fixed',
                                inset: 0,
                                zIndex: 10050,
                                background: 'rgba(0, 0, 0, 0.5)',
                                display: 'flex',
                                alignItems: 'flex-end',
                                justifyContent: 'center',
                                padding: 12,
                            }}
                        >
                            <div
                                onClick={(e) => e.stopPropagation()}
                                style={{
                                    width: '100%',
                                    maxWidth: 480,
                                    maxHeight: '75vh',
                                    overflowY: 'auto',
                                    background: C.card,
                                    borderRadius: 16,
                                    padding: '16px 14px 14px',
                                    boxShadow: '0 12px 32px rgba(0, 0, 0, 0.28)',
                                }}
                            >
                                <div style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    padding: '0 6px 12px',
                                    borderBottom: `1px solid ${C.border}`,
                                    marginBottom: 10,
                                }}>
                                    <div>
                                        <div style={{ fontSize: 16, fontWeight: 700, color: C.text }}>Turned Off Notifications</div>
                                        <div style={{ fontSize: 12, color: C.textSec, marginTop: 2 }}>
                                            You Do Not Receive These. Turn Any Back On At Any Time.
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        aria-label="Close Turned Off Notifications"
                                        onClick={() => setShowMutedManager(false)}
                                        style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4, display: 'flex' }}
                                    >
                                        <X size={18} color={C.textSec} />
                                    </button>
                                </div>

                                {mutedTargets.length === 0 ? (
                                    <div style={{ padding: '18px 8px', textAlign: 'center', color: C.textSec, fontSize: 14 }}>
                                        No Notification Types Are Turned Off.
                                    </div>
                                ) : (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                        {mutedTargets.map((target) => {
                                            const busy = mutingTypeKey === target.key;
                                            return (
                                                <div
                                                    key={target.key}
                                                    style={{
                                                        display: 'flex',
                                                        alignItems: 'center',
                                                        justifyContent: 'space-between',
                                                        gap: 12,
                                                        padding: '10px 10px',
                                                        borderRadius: 10,
                                                        background: '#F0F2F5',
                                                    }}
                                                >
                                                    <div style={{ flex: 1, minWidth: 0 }}>
                                                        <div style={{ fontSize: 14, fontWeight: 600, color: C.text }}>{target.label}</div>
                                                        {target.desc && (
                                                            <div style={{ fontSize: 12, color: C.textSec, marginTop: 2 }}>{target.desc}</div>
                                                        )}
                                                    </div>
                                                    <button
                                                        type="button"
                                                        disabled={busy}
                                                        onClick={() => handleToggleNotificationType(target, true)}
                                                        style={{
                                                            flexShrink: 0,
                                                            padding: '7px 12px',
                                                            borderRadius: 8,
                                                            border: 'none',
                                                            background: C.blue,
                                                            color: '#FFFFFF',
                                                            fontSize: 13,
                                                            fontWeight: 600,
                                                            cursor: busy ? 'wait' : 'pointer',
                                                        }}
                                                    >
                                                        Turn On
                                                    </button>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}

                                <button
                                    type="button"
                                    onClick={() => setShowMutedManager(false)}
                                    style={{
                                        width: '100%',
                                        marginTop: 12,
                                        padding: '11px 12px',
                                        borderRadius: 10,
                                        border: 'none',
                                        background: '#E4E6EB',
                                        color: C.text,
                                        fontSize: 15,
                                        fontWeight: 600,
                                        cursor: 'pointer',
                                    }}
                                >
                                    Done
                                </button>
                            </div>
                        </div>
                    );
                })()}
            </div>
    </PageTransition>
    );
}
