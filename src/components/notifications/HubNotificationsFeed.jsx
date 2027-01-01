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
 *   4. UnreadProvider owns the authenticated realtime channel. Each feed
 *      observes it independently without opening another socket subscription.
 */

import { declineFriendship } from '../../lib/friends/declineFriendship.mjs';
import {
    createJoinRefresh, invalidateFeedReads, mergeFeedPage, orderFeedRows, rememberFeedChange, requestFeedPage, saveObservedReads,
} from '../../lib/notifications/feedSync.mjs';
import { useUnreadCount } from '../../hooks/useUnreadCount';
import { liveInviteHref } from '../../lib/messenger/liveInvite.mjs';
import { persistNotificationReads } from '../../lib/notificationReads.mjs';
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
import { hasUnresolvedActions } from '../../lib/notifications/joinNoticeView.mjs';
import { inboxFilters, safeDestination, validView } from '../../lib/notifications/center.mjs';
import { markJoinSeenInWorker, closeJoinBanners } from '../../lib/notifications/joinSeen.mjs';
import { createRefreshGate } from '../../lib/messenger/refreshGate.mjs';
import JoinWelcomeToolbar from './JoinWelcomeToolbar';
import JoinHistoryControls, { JoinTools, useJoinPreferences } from './JoinHistoryControls';
import { groupNotificationsByDate, groupNotificationsByClub, isClubAdmission, joinActions, matchesJoinFilter, shouldDismissSwipe, shouldReadSwipe, joinHistoryScope, burstRows, memberCount, priorityKeys } from '../../lib/notificationFeedGroups.mjs';
import { notificationMessageText } from '../../lib/notificationMessageText.mjs';
import {
    enforceNotificationTitleCase,
    formatNotificationDisplayText,
} from '../../lib/notifications/operationalCopy.mjs';
import { withOwnerAlertHeadline } from '../../lib/notifications/operationalCopy.mjs';
import { ACTIVE_OPERATIONAL_ALERT_REFRESH_MS, unresolvedOwnerOperationalAlertIds } from '../../lib/notifications/operationalResolution.mjs';
import { isOwnerId } from '../../lib/notifications/ownerOperationalClassifier.mjs';
import JoinNoticeActions from './JoinNoticeActions';
import KeepListing from '../home-games/KeepListing';

const C = {
    bg: '#F0F2F5', card: '#FFFFFF', text: '#050505', textSec: '#65676B',
    border: '#DADDE1', blue: '#1877F2', green: '#1D9BF0', red: '#E4405F',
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

const timeAgo = (date, now) => {
    if (!date) return '';
    const s = Math.floor((now - new Date(date).getTime()) / 1000);
    if (s < 60) return 'Just now';
    if (s < 3600) return `${Math.floor(s / 60)}m`;
    if (s < 86400) return `${Math.floor(s / 3600)}h`;
    return `${Math.floor(s / 86400)}d`;
};

export default function HubNotificationsFeed(props) {
    const { notificationUserId } = useUnreadCount();
    // A sign-out/account switch must drop rows, permissions and pending writes
    // from the old feed before the new account can interact with it.
    return <AccountFeed key={notificationUserId || 'guest'} {...props} accountId={notificationUserId} />;
}

function JoinDetails({ compact, children }) {
    if (!compact) return children;
    return (
        <details>
            <summary style={{ fontWeight: 600, fontSize: 14, cursor: 'pointer', color: '#144f90', padding: '8px 0' }}>
                Details And Actions
            </summary>
            {children}
        </details>
    );
}

function AccountFeed({ embedded = false, onNotifCleared, accountId }) {
    const router = useRouter();
    const instanceId = useId();
    const {
        notificationCount: liveNotificationCount,
        subscribeToNotifications,
        refreshNotifications,
        setNotificationCount: setLiveNotificationCount,
    } = useUnreadCount();
    const feedRoot = useRef(null);
    const [menuOpen, setMenuOpen] = useState(false);
    const [notifications, setNotifications] = useState([]);
    const notificationsRef = useRef([]);
    const feedRequestSequence = useRef(0);
    const returnKey = 'sp:notification-return:'+accountId+':'+embedded;
    const [returnTo] = useState(()=>{
        try {
            const v = JSON.parse(sessionStorage.getItem(returnKey));
            if (validView(v?.view) && v.path===window.location.pathname && Date.now()-v.at<1800000 &&
                Array.isArray(v.windows) && v.windows.length<=100 && v.windows.every(k=>typeof k==='string' && k.length<=512) &&
                typeof v.id==='string' && Number.isFinite(v.top)) return v;
        } catch { /* Storage may be disabled. */ }
        return null;
    });
    const restored = useRef(!returnTo);
    const paginationRef = useRef({cursor:null,loading:false,windows:returnTo?.windows||[],pages:returnTo?3:1});
    const undoReads = useRef(new Set());
    const navigationLock = useRef(false);
    const [view, setView] = useState(returnTo?.view || { filter: 'all', query: '', clubId: '' });
    const center = useJoinPreferences(accountId);
    const { prefs, clock } = center;
    const [expanded, setExpanded] = useState(Array.isArray(returnTo?.expanded) ? returnTo.expanded : []);
    const [selection, setSelection] = useState(null);
    const [applying, setApplying] = useState(false);
    const selectionLock = useRef(false);
    const history = Object.hasOwn(inboxFilters,view.filter) ? '' : view.filter === 'dismissed' ? 'dismissed' : 'joins';
    const dismissed = history === 'dismissed';
    const scope = joinHistoryScope(view, clock, prefs);
    const seenInWorker = useRef(new Set());
    const [undoJoin, setUndoJoin] = useState(null);
    const undoButton = useRef(null);
    const [restoring, setRestoring] = useState(null);
    const [offline, setOffline] = useState(false);
    const layout = prefs;
    const toggleLayout = key => center.save({[key]:!layout[key]});
    const [changingView, setChangingView] = useState(false);
    const updateView = (filter, query, clubId = '') => {
        if (selectionLock.current) return;
        setSelection(null);
        setExpanded([]);
        restored.current = true;
        setView({ filter, query, clubId });
    };
    const [nextCursor, setNextCursor] = useState(null);
    const [loadingMore, setLoadingMore] = useState(false);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState(null);
    const [user, setUser] = useState(null);
    const hasCacheRef = useRef(false);
    const [deletingIds, setDeletingIds] = useState(new Set());
    const busyNotifIdsRef = useRef(new Set());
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
    const [showClearAll, setShowClearAll] = useState(false);
    const [clearing, setClearing] = useState(false);
    const clearLock = useRef(false);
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
        if (!accountId || au?.id !== accountId) return;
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
    }, [accountId]);

    // Load currently muted per-type notification preferences so the long-press
    // action sheet accurately offers "Don't Receive" vs "Turn On".
    useEffect(() => {
        const au = getAuthUser();
        if (!accountId || au?.id !== accountId) return;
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
            if (!mounted.current || !msg?.key || msg.tabId === BROADCAST_TAB_ID ||
                (msg.userId && msg.userId !== accountId)) return;
            setMutedTypeKeys((prev) => {
                const next = new Set(prev);
                if (msg.enabled) next.delete(msg.key);
                else next.add(msg.key);
                return next;
            });
        });
        return () => { cancelled = true; cleanupPrefsBc(); };
    }, [accountId]);

    const clearLongPressTimer = useCallback(() => {
        if (longPressTimerRef.current) {
            clearTimeout(longPressTimerRef.current);
            longPressTimerRef.current = null;
        }
    }, []);

    useEffect(() => () => clearLongPressTimer(), [clearLongPressTimer]);

    // Auto-dismiss Undo bar after 8s so it does not linger across a session
    useEffect(() => {
        if (!undoJoin) return;
        // A removed row must not strand keyboard users on document.body.
        if (document.activeElement === document.body) undoButton.current?.focus({ preventScroll: true });
        const timer = setTimeout(() => setUndoJoin(null), 12000);
        return () => clearTimeout(timer);
    }, [undoJoin]);

    useEffect(() => {
        if (!undoMute) return;
        const timer = setTimeout(() => setUndoMute(null), 8000);
        return () => clearTimeout(timer);
    }, [undoMute]);

    useEffect(() => {
        if (!actionSheetNotif && !showMutedManager && !showClearAll) return;
        const dialog = feedRoot.current?.querySelector('[role="dialog"]');
        const previous = document.activeElement;
        const buttons = () => Array.from(dialog?.querySelectorAll('button:not(:disabled)') || []);
        buttons()[0]?.focus();
        const onKeyDown = (e) => {
            if (e.key==='Tab') {
                const controls=buttons();
                if (!controls.length) return;
                const first=controls[0],last=controls.at(-1);
                if (!dialog?.contains(document.activeElement) || document.activeElement===(e.shiftKey?first:last)) {
                    e.preventDefault();
                    (e.shiftKey?last:first).focus();
                }
            }
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopImmediatePropagation();
                setActionSheetNotif(null);
                setShowMutedManager(false);
                setShowClearAll(false);
            }
        };
        window.addEventListener('keydown', onKeyDown, true);
        return () => {
            window.removeEventListener('keydown',onKeyDown,true);
            if (previous?.isConnected) previous.focus({preventScroll:true});
        };
    }, [actionSheetNotif, showMutedManager, showClearAll]);

    const openActionSheet = useCallback((notif) => {
        clearLongPressTimer();
        setActionSheetNotif(notif);
    }, [clearLongPressTimer]);

    const startLongPress = useCallback((notif, e) => {
        clearLongPressTimer();
        const touch = e.touches?.[0];
        touchStartRef.current = {};
        if (notif.data?.join_dismissed || !touch || e.touches.length !== 1 || e.target.closest('button,a,input,textarea,select,summary')) return;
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
                userId: accountId,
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
    }, [mutingTypeKey, accountId]);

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
        if (!au || au.id !== accountId) {
            if (mounted.current) setLoading(false);
            return;
        }
        const pagination = paginationRef.current;
        const windows = pagination.windows || [];
        const rollover = append && pagination.pages>=3;
        const cursor = append ? pagination.cursor : windows.at(-1);
        if (append && (!cursor || paginationRef.current.loading)) return;
        if (!append) paginationRef.current.resetDetails?.();
        const { scope = '', dismissed = false } = paginationRef.current;
        paginationRef.current.loading = true;
        setLoadingMore(append);
        setUser(au);
        const requestSequence = ++feedRequestSequence.current;
        const changes = new Map();
        paginationRef.current.changes = changes;
        const current = () => !signal?.aborted && mounted.current && getAuthUser()?.id === au.id && feedRequestSequence.current === requestSequence;

        try {
            const token = await getAccessToken();
            if (!token) throw Object.assign(new Error('Session Ended'), { status: 401 });

            // ── Single unified API call: social + poker + actor profiles server-side ──
            if (!current()) return;
            const url = '/api/notifications/feed?limit=60&bust=1' + scope;
            const readPage = key => requestFeedPage(au.id, token, url + (key ? '&cursor=' + encodeURIComponent(key) : ''), fetch);
            let feedData = await readPage(cursor);
            if (!current()) return;
            if (!feedData.success || !Array.isArray(feedData.notifications)) {
                if (append && current()) toast.error('More Notifications Could Not Be Loaded. Please Try Again.');
                if (!append && current() && typeof setLoadError === 'function') setLoadError('Could Not Load Notifications. Please Try Again.');
                if (current()) setLoading(false);
                return;
            }

            // Revalidate the loaded window on reconnect, without replaying an unbounded history.
            // Only publish one complete snapshot with a cursor from the same read.
            const rows = [...feedData.notifications];
            const windowSize = append ? 1 : Math.min(3, pagination.pages || 1);
            for (let i = 1; i < windowSize && feedData.nextCursor; i++) {
                feedData = await readPage(feedData.nextCursor);
                if (!current()) return;
                if (!feedData.success || !Array.isArray(feedData.notifications)) throw new Error('Incomplete Feed');
                rows.push(...feedData.notifications);
            }
            const page = rows.filter(n => (!n.user_id || n.user_id === au.id) && isVisibleNotification(n, au.id, dismissed))
                .map(n => ({ ...n, read: n.read === true || n.is_read === true }));
            const enriched = mergeFeedPage(notificationsRef.current, page, append && !rollover, changes);
            const totalUnread = feedData.totalUnread ?? enriched.filter(n => !n.read).length;

            if (current()) {
                if (typeof setLoadError === 'function') setLoadError(null);
                if (Number.isFinite(feedData.serverTime)) center.syncTime(feedData.serverTime);
                if (rollover) pagination.windows=[...windows.slice(-99),cursor];
                pagination.pages=append && !rollover ? (pagination.pages||1)+1 : windowSize;
                if (rollover || pagination.focusFirst) {
                    pagination.focusFirst=false;
                    requestAnimationFrame(()=>feedRoot.current?.querySelector('[data-notif-id] > [tabindex]')?.focus());
                }
                notificationsRef.current = enriched;
                setNotifications(enriched);
                paginationRef.current.cursor = feedData.nextCursor || null;
                setNextCursor(feedData.nextCursor || null);
                setLoading(false);

                // ── Cache with timestamp for 5-min TTL on next load ──
                try {
                    const now = Date.now();
                    if (!scope && !pagination.windows?.length) localStorage.setItem('sp-notif-cache', notificationCache(enriched, au.id, now));
                } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }
            }

            if (totalUnread === 0 && enriched.length === 0 && current()) {
                setLoading(false);
            }

        } catch (err) {
            if (err?.name !== 'AbortError') {
                if (current() && (err?.status === 401 || err?.status === 403)) {
                    paginationRef.current.resetDetails?.();
                    notificationsRef.current = [];
                    setNotifications([]);
                    setNextCursor(null);
                    paginationRef.current.cursor = null;
                    setLoadError('Sign In Again To See Notifications.');
                    setLoading(false);
                    return;
                }
                console.warn('[Notifications] fetch failed:', err);
                if (append && current()) toast.error('More Notifications Could Not Be Loaded. Please Try Again.');
                if (!append && current() && typeof setLoadError === 'function') setLoadError('Could Not Load Notifications. Please Try Again.');
                if (current()) setLoading(false);
            }
        } finally {
            if (paginationRef.current.changes === changes) paginationRef.current.changes = null;
            if (current()) {
                paginationRef.current.loading = false;
                setLoadingMore(false);
                if (typeof setChangingView === 'function') setChangingView(false);
            }
        }
    }, [accountId]);

    // ── Delete notification ──────────────────────────────────────
    const reconcile = useCallback((id, patch, insert = false) => {
        if (!mounted.current || getAuthUser()?.id !== accountId) return;
        invalidateFeedReads(accountId);
        rememberFeedChange(paginationRef.current.changes, id, patch, insert);
        const current = notificationsRef.current;
        const found = current.some(n => n.id === id);
        if (!found && !insert) return;
        const next = !patch ? current.filter(n => n.id !== id)
            : !found ? orderFeedRows([patch, ...current])
            : current.map(n => n.id === id ? { ...n, ...patch } : n);
        notificationsRef.current = next;
        setNotifications(next);
        // Persist the final state of a realtime burst once per React commit.
        paginationRef.current.dirty = true;
    }, [accountId]);


    const handleDelete = useCallback(async (notifId, e) => {
        if (e) { e.stopPropagation(); e.preventDefault(); }
        if (!notifId || busyNotifIdsRef.current.has(notifId) || getAuthUser()?.id !== accountId) return;
        if (navigator.onLine === false) return toast.error('Reconnect To Dismiss A Notification.');
        const original = notificationsRef.current.find(n => n.id === notifId);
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
                    if (actor && !paginationRef.current.scope && !paginationRef.current.windows?.length) localStorage.setItem('sp-notif-cache', notificationCache(next, actor));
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

        // Only the animation is optimistic. A network failure must not hide
        // this notification from a sibling tab or decrement its badge.
        setDeletingIds(prev => new Set([...prev, notifId]));
        try {
            // [Audit#1] getAccessToken() is async — await and refuse null tokens
            const token = await getAccessToken();
            if (!token || getAuthUser()?.id !== actor) throw new Error('Missing auth token');
            const resp = await fetch('/api/notifications/delete', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                body: JSON.stringify({ id: notifId }),
                signal: globalThis.AbortSignal?.timeout?.(15000),
            });
            const data = await resp.json().catch(() => null);
            const deleteRefused = !resp.ok || data?.success !== true || data.deleted !== 1;
            if (deleteRefused) throw new Error('Dismissal Not Confirmed');
            invalidateFeedReads(actor);
            broadcastSync('smarter_poker_notif_sync', {
                action: 'delete', id: notifId, join: isClubAdmission(original), tabId: BROADCAST_TAB_ID, instanceId, userId: actor, persisted: true,
            });
            if (!mounted.current || getAuthUser()?.id !== actor) return;
            if (isClubAdmission(original)) {
                center.forget([notifId]);
                setUndoJoin({ id: notifId, revision: original.data?.join_restore_revision || '' });
                if (paginationRef.current.dismissed) fetchNotifications();
            }
            if (!paginationRef.current.dismissed) {
                reconcile(notifId, null);
                if (isClubAdmission(original)) window.dispatchEvent(new CustomEvent('sp:join-details', { detail: { id: notifId, dismissed: true } }));
            }
            setDeletingIds(prev => { const next = new Set(prev); next.delete(notifId); return next; });
            const fresh = await refreshNotifications({ force: true, invalidate: true });
            if (fresh && getAuthUser()?.id === actor) {
                publishCount(fresh.notificationCount);
                if (window.self !== window.top) window.parent.postMessage({ type: 'SP_NOTIF_CLEARED', count: fresh.notificationCount }, window.location.origin);
            }
        } catch (err) {
            console.warn('[Notifications] Dismissal failed:', err?.message);
            if (!mounted.current || getAuthUser()?.id !== actor) return;
            toast.error('Notification Could Not Be Dismissed. Please Try Again.');
            setDeletingIds(prev => { const next = new Set(prev); next.delete(notifId); return next; });
            invalidateFeedReads(actor);
            fetchNotifications();
            refreshNotifications({ force: true, invalidate: true });
        } finally {
            busyNotifIdsRef.current.delete(notifId);
        }
    }, [fetchNotifications, publishCount, refreshNotifications, setLiveNotificationCount, user?.id, accountId, instanceId, reconcile]);

    const restoreJoin = async ({ id, revision }) => {
        if (restoring || busyNotifIdsRef.current.has(id) || offline || getAuthUser()?.id !== accountId) return;
        busyNotifIdsRef.current.add(id);
        setRestoring(id);
        try {
            const token = await getAccessToken();
            if (!token || getAuthUser()?.id !== accountId) throw new Error('Session Ended');
            const response = await fetch('/api/notifications/delete', {
                method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'restore', id, revision }),
                signal: globalThis.AbortSignal?.timeout?.(15000),
            });
            const data = await response.json();
            if (!response.ok || data?.success !== true || data.restored !== 1) throw new Error('Restore Not Confirmed');
            invalidateFeedReads(accountId);
            broadcastSync('smarter_poker_notif_sync', { action: 'restore', id, userId: accountId, instanceId, tabId: BROADCAST_TAB_ID });
            if (!mounted.current || getAuthUser()?.id !== accountId) return;
            window.dispatchEvent(new CustomEvent('sp:join-details', { detail: { id, restore: true } }));
            toast.success('Join Restored As Read');
        } catch (error) {
            if (!mounted.current || getAuthUser()?.id !== accountId) return;
            toast.error('Restore Not Confirmed. Check Dismissed Joins.');
            invalidateFeedReads(accountId);
            fetchNotifications();
        } finally {
            busyNotifIdsRef.current.delete(id);
            setRestoring(null);
            setUndoJoin(prev => prev?.id === id ? null : prev);
        }
    };

    // 🛡️ INSTANT UI: Hydrate from localStorage AFTER mount (prevents SSR mismatch)
    // [Audit#20] Added 5-minute TTL — discard stale cache to prevent old data flashing
    useEffect(() => {
        try {
            const cached = localStorage.getItem('sp-notif-cache');
            if (cached && !returnTo) {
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
        if (paginationRef.current.scope || paginationRef.current.windows?.length || !paginationRef.current.dirty || accountId !== getAuthUser()?.id) return;
        paginationRef.current.dirty = false;
        try { localStorage.setItem('sp-notif-cache', notificationCache(notifications, accountId)); } catch (_) { /* storage unavailable */ }
    }, [notifications, accountId]);


    const mounted = useRef(true);
    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
            feedRequestSequence.current++;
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
        if (!accountId) { setLoading(false); return; }
        const controller = new AbortController();
        const { signal } = controller;
        if ((paginationRef.current.scope || '') !== scope) {
            setChangingView(true);
            paginationRef.current = { scope, dismissed, cursor: null, loading: false,
                windows:restored.current?[]:returnTo.windows,pages:restored.current?1:3 };
            notificationsRef.current = [];
            setNextCursor(null);
            setNotifications([]);
            setLoadError(null);
            setActionSheetNotif(null);
        }
        setOffline(navigator.onLine === false);
        fetchNotifications(signal);
        return () => controller.abort();
    }, [accountId, fetchNotifications, scope, dismissed]);

    // One authenticated channel per signed-in app. Reads and dismissals
    // patch only the affected rows. Privileged details always come from the
    // caller-scoped API, never raw socket data.
    useEffect(() => {
        if (!user?.id || user.id !== accountId) return;
        let closed = false;
        const current = () => !closed && mounted.current && getAuthUser()?.id === accountId;
        const hidden = () => document.visibilityState !== 'visible' || navigator.onLine === false;
        const incomingJoins = new Set();
        const silentAlertPolls = new Set();
        const joinRefresh = createJoinRefresh({
            overflow: () => { incomingJoins.clear(); silentAlertPolls.clear(); gate.request(true); },
            async request(ids) {
                const token = await getAccessToken();
                if (!token || !current()) throw Object.assign(new Error('Account Changed'), { status: 401 });
                return requestFeedPage(accountId, token, '/api/notifications/feed?ids=' + ids.join(',') + scope);
            },
            apply(id, row) {
                silentAlertPolls.delete(id);
                const existing = notificationsRef.current.find(n => n.id === id);
                const insert = incomingJoins.delete(id);
                if ((!existing && !insert) || !current()) return;
                if (!row || row.user_id !== accountId || !isVisibleNotification(row, accountId, dismissed)) return reconcile(id, null);
                const read = (existing?.read === true && !undoReads.current.has(id)) ||
                    row.read === true || row.is_read === true;
                const nextUnknownCount = row.operationalResolution?.status === 'unknown'
                    ? (existing?._unknownPollCount || 0) + 1
                    : 0;
                reconcile(id, {
                    ...row,
                    read,
                    is_read: read,
                    ...(nextUnknownCount > 0 ? { _unknownPollCount: nextUnknownCount } : { _unknownPollCount: undefined }),
                }, insert && !existing);
                if (!dismissed) setUndoJoin(prev => prev?.id === id ? null : prev);
            },
            failed(error, ids) {
                const allSilentAlertPolls = ids.length > 0 && ids.every(id => silentAlertPolls.has(id));
                ids.forEach(id => {
                    incomingJoins.delete(id);
                    silentAlertPolls.delete(id);
                });
                if (!current()) return;
                if (error.status === 401 || error.status === 403) {
                    feedRequestSequence.current++;
                    paginationRef.current.resetDetails?.();
                    paginationRef.current.loading = false;
                    paginationRef.current.cursor = null;
                    setChangingView(false);
                    setLoadingMore(false);
                    setLoading(false);
                    notificationsRef.current = [];
                    setNotifications([]);
                    setNextCursor(null);
                    setLoadError('Could Not Update Join Details. Please Try Again.');
                    return;
                }
                // Background 15s operational-alert status polling is non-blocking; a
                // transient non-auth failure must not lock out user feed controls.
                if (allSilentAlertPolls) return;
                setLoadError('Could Not Update Join Details. Please Try Again.');
            },
        });
        const pagination = paginationRef.current;
        pagination.resetDetails = () => {
            incomingJoins.clear();
            silentAlertPolls.clear();
            joinRefresh.reset();
        };
        const gate = createRefreshGate(async () => {
            if (!current()) return;
            invalidateFeedReads(accountId);
            await fetchNotifications();
        }, { isHidden: hidden });
        const catchUp = () => {
            if (!current()) return;
            setOffline(navigator.onLine === false);
            if (hidden()) return;
            failedReadIds.current.clear();
            gate.wake(true);
        };
        const queueJoin = (id, insert = false, { silentPoll = false } = {}) => {
            if (!current() || hidden()) return;
            if (!silentPoll) silentAlertPolls.delete(id);
            if (gate.pending.queued || !joinRefresh.queue(id)) return;
            if (silentPoll) silentAlertPolls.add(id);
            if (insert) incomingJoins.add(id);
            invalidateFeedReads(accountId);
        };
        const refreshOpenOperationalAlerts = () => {
            if (!current() || hidden()) return;
            const pendingAlertIds = unresolvedOwnerOperationalAlertIds(notificationsRef.current, accountId);
            for (const id of pendingAlertIds) queueJoin(id, false, { silentPoll: true });
        };
        const unsubscribe = subscribeToNotifications((event, payload, recipient) => {
            if (recipient !== accountId || !current()) return;
            if (event === 'RECONNECT') return catchUp();
            if (event === 'DELETE') {
                if (payload.old?.id) {
                    joinRefresh.cancel(payload.old.id);
                    incomingJoins.delete(payload.old.id);
                    silentAlertPolls.delete(payload.old.id);
                    reconcile(payload.old.id, null);
                }
                return;
            }
            const n = withOwnerAlertHeadline(payload.new);
            if (!n?.id || n.user_id !== accountId) return;
            const existing = notificationsRef.current.find(row => row.id === n.id);
            if (!existing && (paginationRef.current.windows?.length || notificationsRef.current.length>=180)) {
                if (!paginationRef.current.windows?.length) gate.request(true);
                return;
            }
            const nowRead = payload.new.read === true || payload.new.is_read === true;
            // The other device may have just undone mark-all. Do not
            // immediately acknowledge those same rows in the foreground.
            if (event==='UPDATE' && existing?.read && !nowRead) {
                undoReads.current.add(n.id);
                if (undoReads.current.size>10000) undoReads.current.delete(undoReads.current.values().next().value);
            }
            const join = n.data?.join_delivery || ['club_invite_joined', 'member_joined', 'join_request'].includes(n.type);
            if (join) {
                if (!existing && event === 'UPDATE' && !incomingJoins.has(n.id) &&
                    !n.data?.join_was_dismissed && !n.data?.join_dismissed && !n.data?.join_detail_version) return;
                // Socket and BroadcastChannel can arrive in either order. Never use raw
                // detail fields to overwrite a newer action, dismissal or restoration.
                const before = existing?.data;
                if (event === 'INSERT' && (existing || incomingJoins.has(n.id))) return;
                if (!existing || incomingJoins.has(n.id) || !isVisibleNotification(n, accountId, dismissed) ||
                    before?.join_detail_version !== n.data?.join_detail_version ||
                    before?.join_restore_revision !== n.data?.join_restore_revision ||
                    before?.join_closed !== n.data?.join_closed || before?.welcome_sent_at !== n.data?.welcome_sent_at || (existing.read && !nowRead)) {
                    return queueJoin(n.id, event === 'INSERT' || !!n.data?.join_dismissed || !!n.data?.join_was_dismissed);
                }
                if (nowRead && !existing.read) reconcile(n.id, { read: true, is_read: true });
                return;
            }
            if (scope) {
                if (!history) gate.request(true);
                return;
            }
            if (!isVisibleNotification(n, accountId)) return reconcile(n.id, null);
            if (event === 'INSERT') {
                if (existing) return;
                const isOwnerAlert =
                    n.type === 'system' &&
                    (n.data?.source === 'owner-real-alert' || n.data?.source === 'owner-attention') &&
                    n.data?.route !== 'digest';
                const formattedTitle = enforceNotificationTitleCase(
                    formatNotificationDisplayText(n.title || 'New Notification', n.type, n.data)
                );
                const formattedMessage = typeof n.message === 'string'
                    ? enforceNotificationTitleCase(formatNotificationDisplayText(n.message, n.type, n.data))
                    : n.message;
                const row = {
                    ...n,
                    title: formattedTitle,
                    message: formattedMessage,
                    read: nowRead,
                    _source: 'social',
                    actor_name: formattedTitle,
                    actor_avatar_url: null,
                    ...(isOwnerAlert ? { operationalResolution: { status: 'open' } } : {}),
                };
                reconcile(n.id, { ...row, link: resolveNotificationRoute(row) }, true);
                if (isOwnerAlert) queueJoin(n.id, false, { silentPoll: true });
            } else {
                const mergedData =
                    n.data && typeof n.data === 'object'
                        ? { ...(existing?.data && typeof existing.data === 'object' ? existing.data : {}), ...n.data }
                        : (n.data ?? existing?.data);
                const effectiveType = n.type || existing?.type;
                let nextTitle =
                    typeof n.title === 'string'
                        ? enforceNotificationTitleCase(formatNotificationDisplayText(n.title, effectiveType, mergedData))
                        : existing?.title;
                if (
                    existing?.operationalResolution?.status === 'resolved' &&
                    typeof nextTitle === 'string' &&
                    nextTitle &&
                    !nextTitle.endsWith(' (Resolved)')
                ) {
                    nextTitle = `${nextTitle} (Resolved)`;
                }
                let nextMessage =
                    typeof n.message === 'string'
                        ? enforceNotificationTitleCase(formatNotificationDisplayText(n.message, effectiveType, mergedData))
                        : existing?.message;
                if (
                    mergedData?.source === 'owner-attention' &&
                    existing?.operationalResolution?.status === 'resolved' &&
                    typeof nextMessage === 'string'
                ) {
                    nextMessage = nextMessage.replace(/\bIt is still open and waiting for your review\.?\s*$/i, 'Resolved.');
                }
                const nextActionUrl = n.action_url !== undefined ? n.action_url : existing?.action_url;
                const nextActorName =
                    existing && !existing.actor_username && existing.actor_name === existing.title && typeof nextTitle === 'string'
                        ? nextTitle
                        : existing?.actor_name;
                const candidateForRoute = {
                    ...existing,
                    ...n,
                    type: effectiveType,
                    title: nextTitle,
                    message: nextMessage,
                    data: mergedData,
                    action_url: nextActionUrl,
                    link: n.link ?? null,
                };
                reconcile(n.id, {
                    read: nowRead,
                    is_read: nowRead,
                    ...(nextTitle !== undefined ? { title: nextTitle } : {}),
                    ...(nextMessage !== undefined ? { message: nextMessage } : {}),
                    ...(nextActorName !== undefined ? { actor_name: nextActorName } : {}),
                    ...(nextActionUrl !== undefined ? { action_url: nextActionUrl } : {}),
                    data: mergedData,
                    link: resolveNotificationRoute(candidateForRoute),
                });
            }
        });
        const onJoinDetails = event => {
            const id = event.detail?.id;
            if (id && event.detail.dismissed) {
                joinRefresh.cancel(id);
                incomingJoins.delete(id);
                return;
            }
            if (id && (event.detail.restore || notificationsRef.current.some(n => n.id === id))) queueJoin(id, !!event.detail.restore);
        };
        const cleanupNotifBc = listenBroadcast('smarter_poker_notif_sync', (msg) => {
            if ((msg?.tabId === BROADCAST_TAB_ID && msg?.instanceId === instanceId) || !mounted.current) return;
            if (msg?.userId && msg.userId !== user.id) return;
            if (msg?.userId === user.id && msg.id && (msg.action === 'restore' || (msg.action === 'delete' && msg.join))) {
                queueJoin(msg.id, true);
                return;
            }
            if (msg?.action === 'delete' && msg?.id) {
                if (msg.persisted && msg.userId === user.id) {
                    incomingJoins.delete(msg.id);
                    reconcile(msg.id, null);
                } else if (msg.tabId !== BROADCAST_TAB_ID) setNotifications(prev => prev.filter(n => n.id !== msg.id));
                return;
            }
            if (msg?.action === 'mark_read' && Array.isArray(msg.ids) && msg.userId === user.id) {
                for (const id of msg.ids) {
                    reconcile(id, { read: true, is_read: true });
                    if (incomingJoins.has(id)) joinRefresh.queue(id);
                }
                return;
            }
            if (msg?.action==='undo_all_read' && msg.userId===user.id && Array.isArray(msg.ids)) {
                undoReads.current = new Set(msg.ids);
                catchUp();
                return;
            }
            const action = typeof msg === 'string' ? msg : msg?.action;
            if (['mark_read', 'mark_all_read', 'refresh_notifications'].includes(action)) {
                invalidateFeedReads(user.id);
                catchUp();
            }
        });
        window.addEventListener('sp:join-details', onJoinDetails);
        document.addEventListener('visibilitychange', catchUp);
        window.addEventListener('focus', refreshOpenOperationalAlerts);
        window.addEventListener('online', catchUp);
        window.addEventListener('offline', catchUp);
        const onShow = e => { if (e.persisted) catchUp(); };
        window.addEventListener('pageshow', onShow);
        const operationalAlertPoll = isOwnerId(accountId)
            ? setInterval(refreshOpenOperationalAlerts, ACTIVE_OPERATIONAL_ALERT_REFRESH_MS)
            : null;

        return () => {
            closed = true;
            delete pagination.resetDetails;
            unsubscribe();
            joinRefresh.close();
            cleanupNotifBc();
            if (operationalAlertPoll) clearInterval(operationalAlertPoll);
            window.removeEventListener('sp:join-details', onJoinDetails);
            document.removeEventListener('visibilitychange', catchUp);
            window.removeEventListener('focus', refreshOpenOperationalAlerts);
            window.removeEventListener('online', catchUp);
            window.removeEventListener('offline', catchUp);
            window.removeEventListener('pageshow', onShow);
        };
    }, [user?.id, instanceId, fetchNotifications, accountId, subscribeToNotifications, reconcile, scope, dismissed]);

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
            if (!token || getAuthUser()?.id !== actor) throw new Error('Read Status Could Not Be Saved');
            let savedIds, failure;
            try {
                savedIds = automatic
                    ? await saveObservedReads(actor, ids, () => persistNotificationReads(ids, token))
                    : await persistNotificationReads(ids, token);
                if (savedIds === null) return false;
            } catch (error) { savedIds = error.savedIds || []; failure = error; }
            if (!mounted.current || getAuthUser()?.id !== actor) return false;
            if (failure) ids.filter(id => !savedIds.includes(id)).forEach(id => failedReadIds.current.add(id));
            if (!savedIds.length) throw failure || new Error('Read Status Could Not Be Saved');
            invalidateFeedReads(actor);
            for (const id of savedIds) rememberFeedChange(paginationRef.current.changes, id, { read: true, is_read: true });
            const readIds = new Set(savedIds);
            // The socket can acknowledge these rows before the HTTP response.
            const changed = notificationsRef.current.filter(n => readIds.has(n.id) && !n.read).length;
            const next = notificationsRef.current.map(n => readIds.has(n.id) ? { ...n, read: true, is_read: true } : n);
            notificationsRef.current = next;
            setNotifications(next);
            try { if (!paginationRef.current.scope && !paginationRef.current.windows?.length) localStorage.setItem('sp-notif-cache', notificationCache(next, actor)); } catch (_) { /* storage unavailable */ }
            if (typeof setLiveNotificationCount === 'function') {
                setLiveNotificationCount(prev => Math.max(0, (typeof prev === 'number' ? prev : 0) - changed));
            }
            eventBus.emit(EventType.NOTIFICATIONS_READ, { count: changed, liveCountApplied: typeof setLiveNotificationCount === 'function' }, 'NotificationsPage');
            busEmit.dataMutated('notifications');
            broadcastSync('smarter_poker_notif_sync', { action: 'mark_read', ids: savedIds, tabId: BROADCAST_TAB_ID, instanceId, userId: actor });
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
        if (loading || !user?.id || notifications.length === 0 || offline || dismissed ||
            view.filter==='unread' || center.busy || !center.ready || loadError || actionSheetNotif || showMutedManager || showClearAll) return;
        const observer = new IntersectionObserver(entries => {
            // Two visible windows can observe the same arrival. Only the
            // foreground window acknowledges it. Refocus rechecks visibility.
            if (window.self === window.top && !document.hasFocus()) return;
            const visible = entries.filter(entry => entry.isIntersecting && entry.intersectionRatio >= 0.5);
            if (!visible.length || document.visibilityState !== 'visible') return;
            for (const entry of visible) {
                const { notifId, joinDelivery } = entry.target.dataset;
                const seen = seenInWorker.current;
                if (joinDelivery === 'true' && !seen.has(notifId)) {
                    seen.add(notifId);
                    if (seen.size > 256) seen.delete(seen.values().next().value);
                    void markJoinSeenInWorker(notifId);
                }
            }
            markAsRead(visible.map(entry => entry.target.getAttribute('data-notif-id')).filter(id=>!undoReads.current.has(id)), { automatic: true }).then(saved => {
                if (saved) visible.forEach(entry => observer.unobserve(entry.target));
            });
        }, { threshold: 0.5 });
        observerRef.current = observer;
        const observe = () => {
            observer.disconnect();
            feedRoot.current?.querySelectorAll('.unread-notification-row').forEach(el => observer.observe(el));
            // Another tab may have saved a read while a browser push was still in transit.
            feedRoot.current?.querySelectorAll('[data-join-delivery=true]:not(.unread-notification-row)').forEach(el => {
                if (!seenInWorker.current.has(el.dataset.notifId)) observer.observe(el);
            });
        };
        observe();
        window.addEventListener('focus', observe);
        return () => {
            window.removeEventListener('focus', observe);
            observer.disconnect();
        };
    }, [notifications, loading, user?.id, view, layout, offline, dismissed, expanded, prefs, clock, mutedTypeKeys, center.busy, center.ready, loadError, actionSheetNotif, showMutedManager, showClearAll]);

    const undoAll = async () => {
        const receipt = await center.mutate('undo');
        if (!receipt || !mounted.current || getAuthUser()?.id!==accountId) return;
        undoReads.current = new Set(receipt.changed);
        invalidateFeedReads(accountId);
        broadcastSync('smarter_poker_notif_sync',{action:'undo_all_read',ids:receipt.changed,
            userId:accountId,tabId:BROADCAST_TAB_ID,instanceId});
        await fetchNotifications();
        const fresh=await refreshNotifications({force:true,invalidate:true}).catch(()=>{
            toast.error('Unread Count Unavailable. Refresh Notifications.');
            return null;
        });
        if (fresh && mounted.current && getAuthUser()?.id===accountId) {
            setLiveNotificationCount(fresh.notificationCount);
            publishCount(fresh.notificationCount);
        }
        toast.success(receipt.affected+' Notifications Restored To Unread');
    };

    const markAllAsRead = async () => {
        const actor = getAuthUser()?.id;
        if (!actor || actor !== user?.id || document.visibilityState === 'hidden') return false;
        try {
            const before = new Set(notificationsRef.current.map(n => n.id));
            const receipt = await center.mutate('mark');
            if (!receipt) return false;
            undoReads.current.clear();
            void closeJoinBanners([...before]);
            invalidateFeedReads(actor);
            if (!mounted.current || getAuthUser()?.id !== actor) return false;
            feedRequestSequence.current++;
            paginationRef.current.loading = false;
            setLoadingMore(false);
            const next = notificationsRef.current.map(n => before.has(n.id) ? { ...n, read: true, is_read: true } : n);
            notificationsRef.current = next;
            setNotifications(next);
            try {
                if (!paginationRef.current.scope && !paginationRef.current.windows?.length) localStorage.setItem('sp-notif-cache', notificationCache(next, actor));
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

    // Clear every notification, including older pages that are not loaded, in
    // one request however many there are (Dan 2026-12-24: no limit on how many
    // a player can delete). Nothing newer than the top row is touched.
    const clearAll = async () => {
        const actor = getAuthUser()?.id;
        if (clearLock.current || !actor || actor !== user?.id) return;
        const rows = notificationsRef.current;
        const through = rows.reduce((newest, n) => {
            const at = n.created_at;
            if (typeof at !== 'string' || !Number.isFinite(Date.parse(at))) return newest;
            if (!newest) return at;
            const gap = Date.parse(at) - Date.parse(newest);
            return gap > 0 || (gap === 0 && at > newest) ? at : newest;
        }, null);
        if (!through) return;
        clearLock.current = true;
        setClearing(true);
        try {
            const token = await getAccessToken();
            if (!token || getAuthUser()?.id !== actor) throw new Error('Session Ended');
            const send = async (url, method, body) => {
                const response = await fetch(url, {
                    method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                    body: JSON.stringify(body),
                });
                const result = await response.json().catch(() => null);
                if (!response.ok || result?.success !== true) throw new Error('Clear All Refused');
                return result;
            };
            // A very long list is answered in parts. Each part removed rows or
            // the server would have refused, so this always ends.
            while ((await send('/api/notifications/delete', 'POST', { all: true, through })).done !== true) {
                if (!mounted.current || getAuthUser()?.id !== actor) return;
            }
            if (rows.some(n => String(n.id).startsWith('poker-'))) await send('/api/poker/notifications', 'PUT', { mark_all: true });
            invalidateFeedReads(actor);
            broadcastSync('smarter_poker_notif_sync', { action: 'mark_all_read', tabId: BROADCAST_TAB_ID, instanceId, userId: actor });
            if (!mounted.current || getAuthUser()?.id !== actor) return;
            const gone = new Set(rows.map(n => n.id));
            void closeJoinBanners([...gone]);
            center.forget([...gone]);
            setUndoJoin(null);
            setSelection(null);
            feedRequestSequence.current++;
            paginationRef.current.loading = false;
            setLoadingMore(false);
            const next = notificationsRef.current.filter(n => !gone.has(n.id));
            notificationsRef.current = next;
            setNotifications(next);
            try { localStorage.setItem('sp-notif-cache', notificationCache(next, actor)); } catch (_) { /* storage unavailable */ }
            setShowClearAll(false);
            toast.success('All Notifications Cleared');
            eventBus.emit(EventType.NOTIFICATIONS_READ, { count: gone.size, allRead: true }, 'NotificationsPage');
            busEmit.dataMutated('notifications');
            fetchNotifications();
            const fresh = await refreshNotifications({ force: true, invalidate: true });
            if (fresh && getAuthUser()?.id === actor) {
                if (typeof setLiveNotificationCount === 'function') setLiveNotificationCount(fresh.notificationCount);
                publishCount(fresh.notificationCount);
                if (window.self !== window.top) window.parent.postMessage({ type: 'SP_NOTIF_CLEARED', count: fresh.notificationCount }, window.location.origin);
            }
        } catch (error) {
            console.warn('[Notifications] Clear all failed:', error?.message);
            if (!mounted.current || getAuthUser()?.id !== actor) return;
            toast.error('Not Everything Could Be Cleared. Please Try Again.');
            invalidateFeedReads(actor);
            fetchNotifications();
        } finally {
            clearLock.current = false;
            if (mounted.current) setClearing(false);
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
            try {
                await declineFriendship(supabase, { friendshipId, requesterId, userId: user.id });
            } catch (declineErr) {
                console.warn('[notifications] Friend decline failed:', declineErr?.message || declineErr);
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
    const activeAccount = accountId && user?.id === accountId && accountId === getAuthUser()?.id;
    const visibleFilteredRows = !activeAccount || (paginationRef.current.scope || '') !== scope ? [] :
        shownNotifications.filter(n => isVisibleNotification(n, accountId, dismissed) && (view.filter==='unresolved' ?
            hasUnresolvedActions(n.joinNotice) : matchesJoinFilter(n, view.filter, prefs, clock)));
    const selectedRows = selection ? visibleFilteredRows.filter(n=>selection.includes(n.id) && isClubAdmission(n)) : [];
    const rank = n => prefs.pins.includes(n.id) ? 0 :
        priorityKeys(n).some(p=>prefs.priority.includes(p.key)) ? 1 : 2;
    if (history && !dismissed && (prefs.pins.length || prefs.priority.length)) {
        visibleFilteredRows.sort((a,b)=>rank(a)-rank(b));
    }
    const visibleNotificationGroups = layout.grouped ? groupNotificationsByClub(visibleFilteredRows)
        : groupNotificationsByDate(visibleFilteredRows, new Date(clock));
    const applySelection = async action => {
        const ids = selectedRows.map(row=>row.id);
        if (!activeAccount || offline || loadError || dismissed || !ids.length || selectionLock.current ||
            ids.length > 30 || ids.some(id=>busyNotifIdsRef.current.has(id))) return;
        if (action === 'dismiss' && !window.confirm('Dismiss ' + ids.length + ' Joins? Restore Them From Dismissed Joins.')) return;
        selectionLock.current = true;
        setApplying(true);
        try {
            if (action === 'read') {
                if (await markAsRead(ids)) setSelection(null);
                return;
            }
            ids.forEach(id=>busyNotifIdsRef.current.add(id));
            setDeletingIds(prev=>new Set([...prev,...ids]));
            const token = await getAccessToken();
            if (!token || !mounted.current || getAuthUser()?.id !== accountId) throw new Error('Session Ended');
            const response = await fetch('/api/notifications/delete', {
                method:'POST', headers:{'Content-Type':'application/json', Authorization:'Bearer ' + token},
                body:JSON.stringify({ids}), signal:globalThis.AbortSignal?.timeout?.(15000),
            });
            const result = await response.json();
            invalidateFeedReads(accountId);
            if (!response.ok || !result?.success || result.deleted !== ids.length) throw new Error('Incomplete Receipt');
            if (!mounted.current || getAuthUser()?.id !== accountId) return;
            for (const id of ids) {
                reconcile(id,null);
                window.dispatchEvent(new CustomEvent('sp:join-details',{detail:{id,dismissed:true}}));
                broadcastSync('smarter_poker_notif_sync',{ action:'delete',join:true,id,tabId:BROADCAST_TAB_ID,
                    userId:accountId,instanceId,persisted:true });
            }
            center.forget(ids);
            setSelection(null);
            toast.success('Joins Moved To Dismissed Joins');
        } catch {
            if (!mounted.current || getAuthUser()?.id !== accountId) return;
            toast.error('Dismissals Not Confirmed. Check Dismissed Joins Before Trying Again.');
            invalidateFeedReads(accountId);
            fetchNotifications();
        } finally {
            selectionLock.current = false;
            if (action === 'dismiss') {
                ids.forEach(id=>busyNotifIdsRef.current.delete(id));
                setDeletingIds(prev=>new Set([...prev].filter(id=>!ids.includes(id))));
                if (mounted.current && getAuthUser()?.id === accountId) refreshNotifications({force:true,invalidate:true});
            }
            setApplying(false);
        }
    };
    const onJoinSent = ids => {
        if (!mounted.current || getAuthUser()?.id !== accountId) return;
        for (const id of ids) window.dispatchEvent(new CustomEvent('sp:join-details', { detail: { id } }));
    };
    // Store only a keyset location and view choices. On return we load the
    // current authorized rows again and restore focus without caching a card.
    const rememberLocation = id => {
        const row = Array.from(feedRoot.current?.querySelectorAll('[data-notif-id]')||[]).find(el=>el.dataset.notifId===id);
        if (!row) return;
        try {
            sessionStorage.setItem(returnKey,JSON.stringify({id,view,expanded,at:Date.now(),top:row.getBoundingClientRect().top,
                path:window.location.pathname,windows:paginationRef.current.windows||[]}));
        } catch { /* The destination still works without tab storage. */ }
    };
    useEffect(()=>{
        if (restored.current || !activeAccount || loading || changingView || !center.ready || loadError) return;
        const el=Array.from(feedRoot.current?.querySelectorAll('[data-notif-id]')||[]).find(row=>row.dataset.notifId===returnTo.id);
        restored.current=true;
        try { sessionStorage.removeItem(returnKey); } catch { /* Optional. */ }
        if (!el) return;
        el.firstElementChild?.focus({preventScroll:true});
        let parent=el.parentElement;
        while (parent && !/auto|scroll/.test(getComputedStyle(parent).overflowY)) parent=parent.parentElement;
        (parent || window).scrollBy(0,el.getBoundingClientRect().top-returnTo.top);
    },[activeAccount,loading,changingView,center.ready,notifications,loadError]);
    const goBack = latest => {
        const p=paginationRef.current;
        if (p.loading) return;
        p.windows=latest?[]:p.windows.slice(0,-1);
        p.pages=latest?1:3;
        p.focusFirst=true;
        setChangingView(true);
        fetchNotifications();
    };
    const moveFocus = event => {
        if (event.target !== event.currentTarget || event.altKey || event.metaKey || event.ctrlKey) return;
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
        const rows = Array.from(feedRoot.current.querySelectorAll('[data-notif-id] > [tabindex]'));
        const index = rows.indexOf(event.currentTarget);
        const next = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: rows.length - 1 }[event.key];
        event.preventDefault();
        rows[next]?.focus();
    };
    const recordOpen = async id => {
        if (!activeAccount || dismissed || offline) return;
        try {
            const token = await getAccessToken();
            if (!token || getAuthUser()?.id !== accountId) return;
            const res = await fetch('/api/notifications/mark-read', {
                method: 'POST', keepalive: true,
                headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
                body: JSON.stringify({ notificationId: id, opened: true }),
            });
            if (!res.ok || !(await res.json())?.success) throw new Error('Join Open Not Confirmed');
            if (!mounted.current || getAuthUser()?.id !== accountId) return;
            reconcile(id, { read: true, is_read: true });
            refreshNotifications({ force: true, invalidate: true });
        } catch (error) {
            console.warn('[Notifications] Could Not Save Join Open:', error.message);
        }
    };

    if (loading) {
        return (
            <PageTransition>
                {/* Not when embedded: a popup must not retitle the tab or
                    rewrite the canonical URL of the page it is covering. */}
                {!isInIframe && <SEOHead title="Notifications" description="Loading notifications..." canonical="/hub/notifications" noindex={true} />}
                <div className="notifications-loading" aria-label="Loading Notifications" role="status" style={{ minHeight: '100vh', width: '100%', maxWidth: '100vw', overflowX: 'hidden', boxSizing: 'border-box', background: C.bg, fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif' }}>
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
                        @media (prefers-reduced-motion: reduce) { .notifications-loading * { animation: none !important; } }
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
                    /* A scroll container here traps the sticky Undo control. */
                    overflow-x: clip;
                    box-sizing: border-box;
                }
                .notifications-page :focus-visible { outline: 3px solid #1451a8; outline-offset: -3px; }
                .notifications-page [data-notif-id] { scroll-margin-block: 80px; }
                @media (prefers-reduced-motion: reduce) {
                    .notifications-page *, .notifications-list * { transition: none !important; animation: none !important; }
                }
                @media (max-width: 768px) {
                    .notifications-list {
                        max-width: 100% !important;
                        width: 100% !important;
                    }
                    .notif-header-bar {
                        padding: 10px 12px !important;
                        flex-wrap: wrap;
                        gap: 6px;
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
                <header className="notif-header-bar" style={{ flexWrap:'wrap',gap:8,background: C.card, padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: `1px solid ${C.border}` }}>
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
                                disabled={offline || changingView || loadingMore || !center.ready || center.busy || !!loadError}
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
                        {activeAccount && view.filter === 'all' && !view.query && !view.clubId && shownNotifications.length > 0 && (
                            <button
                                type="button"
                                data-testid="notif-clear-all"
                                disabled={offline || changingView || loadingMore || clearing || !!loadError}
                                onClick={() => setShowClearAll(true)}
                                style={{
                                    background: 'transparent', border: 'none', color: C.blue, whiteSpace: 'nowrap',
                                    fontWeight: 600, fontSize: 14, cursor: 'pointer', padding: '4px 8px'
                                }}
                            >
                                Clear All
                            </button>
                        )}
                    </div>
                </header>

                {activeAccount && center.undo>0 && (
                    <div role="status" style={{maxWidth:680,margin:'0 auto',background:'#173455',color:'#fff',padding:'8px 12px',
                        boxSizing:'border-box',fontSize:14,display:'flex',alignItems:'center',justifyContent:'space-between',gap:8}}>
                        <span>{center.undo} Marked Read · Undo Within 10 Minutes</span>
                        <button type="button" style={{fontWeight:600,color:'#173455',background:'#fff',border:0,borderRadius:6,padding:10,cursor:'pointer'}}
                            disabled={offline || center.busy || !center.ready} onClick={undoAll}>Undo Mark All</button>
                    </div>
                )}
                {activeAccount && (
                    <JoinHistoryControls filter={view.filter} query={view.query}
                        compact={layout.compact} grouped={layout.grouped}
                        update={updateView} toggle={toggleLayout} count={visibleFilteredRows.length}
                        members={memberCount(visibleFilteredRows)} center={center} clubId={view.clubId}
                        rows={shownNotifications} disabled={applying || offline || !!loadError}
                        selectMode={!!selection} select={()=>setSelection(selection ? null : [])}
                        selection={selectedRows.length} apply={applySelection}
                        more={!!nextCursor} pending={changingView || loadingMore} />
                )}
                {offline && (
                    <p role="status" style={{ maxWidth: 680, margin: '8px auto', padding: '0 12px', color: '#26425d' }}>
                        Offline. Join Actions Resume When You Reconnect.
                    </p>
                )}
                {activeAccount && undoJoin && (
                    <div role="status" style={{ maxWidth: 680, margin: '4px auto', padding: '6px 14px', display: 'flex', alignItems: 'center', gap: 10, boxSizing: 'border-box', position: 'sticky',
                        // The overlay scrolls below its own header. The standalone header includes the device inset.
                        top: isInIframe ? 0 : 'max(var(--sp-header-height, 0px), env(safe-area-inset-top, 0px))',
                        zIndex: 4, background: '#18395b', color: '#fff' }}>
                        <span style={{ flex: 1 }}>Join Dismissed</span>
                        <button ref={undoButton} type="button" disabled={offline || !!restoring} onClick={() => restoreJoin(undoJoin)}
                            style={{ color: '#fff', background: 'transparent', border: '1px solid #fff', borderRadius: 8, padding: '8px 16px', cursor: 'pointer' }}>
                            {restoring === undoJoin.id ? 'Restoring...' : 'Undo'}
                        </button>
                        <button type="button" aria-label="Close Undo" onClick={() => setUndoJoin(null)}
                            style={{ padding: 8, cursor: 'pointer', background: 'transparent', border: 0, color: '#fff' }}><X size={18} /></button>
                    </div>
                )}
                {activeAccount && !dismissed && !offline && !loadError && (
                    <div style={{ maxWidth: 680, margin: '0 auto' }}>
                        <JoinWelcomeToolbar key={accountId + ':' + scope + ':' + view.filter + ':' + !!selection}
                            notifications={selection ? selectedRows : visibleFilteredRows} subset={!!selection} textColor={C.text} onSent={onJoinSent} />
                    </div>
                )}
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

                {paginationRef.current.windows?.length>0 &&
                    <div style={{display:'flex',gap:16,justifyContent:'center',padding:12}}>
                        <button type="button" disabled={offline || changingView || loadingMore} onClick={()=>goBack(false)}>Previous Notifications</button>
                        <button type="button" disabled={offline || changingView || loadingMore} onClick={()=>goBack(true)}>Latest Notifications</button>
                    </div>}
                {/* Notifications List */}
                <div
                    className="notifications-list"
                    style={{ maxWidth: 680, margin: '0 auto' }}
                    aria-label="Notifications"
                    role="region"
                    aria-busy={changingView || loadingMore}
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
                    {changingView ? <p role="status" style={{ textAlign: 'center', padding: 12 }}>Loading Notifications...</p>
                    : history && !visibleFilteredRows.length && !loadError ? (
                        <p style={{ color: C.textSec, padding: 20, textAlign: 'center' }}>
                            {nextCursor ? 'No Matches On These Pages. Load More To Check Earlier Joins.' : 'No Matching Joins'}
                        </p>
                    ) : !visibleFilteredRows.length && (scope || prefs.historyDays) && !loadError ? (
                        <p role="status" style={{color:C.textSec,padding:20,textAlign:'center'}}>
                            {nextCursor?'No Matches On This Page. Load More To Check Earlier Notifications.':'No Matching Notifications'}
                        </p>
                    ) : notifications.length === 0 ? (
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
                            <section key={group.key || group.label} aria-label={group.label}>
                                <h2 style={{ margin: 0, padding: '14px 16px 8px', color: C.textSec, fontSize: 13, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', background: C.bg }}>
                                    {group.label}{layout.grouped && ' (' + group.notifications.length + ')'}
                                </h2>
                                {burstRows(group.notifications, expanded, prefs.pins).map(n => {
                            if (n.burst) return (
                                <button key={n.burst} type="button" aria-expanded={n.open}
                                    style={{ display:'flex', alignItems:'center', gap:10, padding:'13px 16px', color:'#173455',
                                        fontSize:15, fontWeight:600, width:'100%', minHeight:52, textAlign:'left', cursor:'pointer',
                                        background:'#f8fbff', border:0, borderBottom:'1px solid #ccd7e6' }}
                                    onClick={()=>setExpanded(prev=>n.open ? prev.filter(k=>k!==n.burst) : [...prev,n.burst])}>
                                    <span style={{ flex:1, minWidth:0, overflowWrap:'anywhere' }}>{n.count} Players Joined {n.club}
                                        {n.unread>0 && <small style={{display:'block',color:'#124ea0'}}>{n.unread} Unread</small>}
                                    </span>
                                    <span style={{color:'#124ea0'}}>{n.open ? 'Collapse' : 'Show'}</span>
                                </button>
                            );
                            // Comprehensive notification icon map — category-based + message parsing
                            const getNotifIcon = () => {
                                const s = 14; const clr = '#fff';
                                const t = n.type || '';
                                const msg = (n.message || '').toLowerCase();

                                // ── Settlement / Financial ──────────────────
                                if (t === 'settlement' || t === 'weekly_settlement' || t === 'settlement_hold')
                                    return { icon: <Banknote size={s} color={clr} />, bg: '#0369A1' };
                                if (t === 'payout' || t === 'rakeback' || t === 'refund' || t === 'bonus' || t === 'rakeback_sent' || t === 'rakeback_available')
                                    return { icon: <Banknote size={s} color={clr} />, bg: '#0369A1' };

                                // ── Home Games ──────────────────────────────
                                if (t === 'home_game_new' || t === 'home_game' || t === 'home_game_invite')
                                    return { icon: <Spade size={s} color={clr} />, bg: '#00d4ff' };
                                if (t === 'home_game_rsvp' || t === 'home_game_seat_request')
                                    return { icon: <UserCheck size={s} color={clr} />, bg: '#0096ff' };
                                if (t === 'home_game_rsvp_confirmed' || t === 'home_game_rsvp_approved')
                                    return { icon: <UserCheck size={s} color={clr} />, bg: '#0369A1' };
                                if (t === 'home_local_demand' || t === 'home_host_invite')
                                    return { icon: <Users size={s} color={clr} />, bg: '#0096ff' };
                                if (t === 'home_game_review_prompt' || t === 'home_group_stale_warning')
                                    return { icon: <Spade size={s} color={clr} />, bg: '#0096ff' };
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
                                if (t === 'home_group_friend_joined' || t === 'member_joined' || t === 'club_invite_joined') {
                                    if (msg.includes('seat')) return { icon: <UserCheck size={s} color={clr} />, bg: '#1877F2' };
                                    if (msg.includes('roster')) return { icon: <Users size={s} color={clr} />, bg: '#00d4ff' };
                                    if (msg.includes('rsvp') || msg.includes('late')) return { icon: <Bell size={s} color={clr} />, bg: '#ffd60a' };
                                    if (msg.includes('dm_')) return { icon: <MessageCircle size={s} color={clr} />, bg: '#1877F2' };
                                    return { icon: <UserPlus size={s} color={clr} />, bg: '#0369A1' };
                                }
                                if (t === 'home_group_approved' || t === 'home_group_pending_request')
                                    return { icon: <UserCheck size={s} color={clr} />, bg: '#0369A1' };
                                if (t === 'home_group_banned' || t === 'home_group_hidden')
                                    return { icon: <ShieldCheck size={s} color={clr} />, bg: '#FA383E' };

                                // ── Friends & Follows ───────────────────────
                                if (t === 'friend_request')
                                    return { icon: <UserPlus size={s} color={clr} />, bg: '#1877F2' };
                                if (t === 'friend_accepted' || t === 'friend_accept')
                                    return { icon: <UserCheck size={s} color={clr} />, bg: '#0369A1' };
                                if (t === 'new_follow' || t === 'follow' || t === 'follow_request' || t === 'page_new_follower')
                                    return { icon: <Eye size={s} color={clr} />, bg: '#0096ff' };

                                // ── Likes & Reactions ────────────────────────
                                if (t === 'like' || t === 'home_post_like' || t === 'page_like' || t === 'post_liked')
                                    return { icon: <ThumbsUp size={s} color={clr} />, bg: '#1877F2' };
                                if (t === 'love')
                                    return { icon: <Heart size={s} color={clr} />, bg: '#FA383E' };

                                // ── Comments & Messages ──────────────────────
                                if (t === 'comment' || t === 'home_post_comment' || t === 'page_comment' || t === 'post_commented' || t === 'strategy_comment')
                                    return { icon: <MessageCircle size={s} color={clr} />, bg: '#0369A1' };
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
                                if (msg.includes('settlement') || msg.includes('rake')) return { icon: <Banknote size={s} color={clr} />, bg: '#0369A1' };
                                if (msg.includes('friend')) return { icon: <UserPlus size={s} color={clr} />, bg: '#0369A1' };
                                if (msg.includes('tournament') || msg.includes('trophy')) return { icon: <Trophy size={s} color={clr} />, bg: '#ffd60a' };

                                // ── Default ─────────────────────────────────
                                return { icon: <Bell size={s} color={clr} />, bg: '#1877F2' };
                            };
                            const { icon: ActionIcon, bg: iconBg } = getNotifIcon();

                            // Navigate to page detail or user profile
                            const handleClick = async () => {
                                if (suppressNextClickRef.current) {
                                    suppressNextClickRef.current = false;
                                    return;
                                }
                                // [Audit#18] Mark as read on click-through
                                if (dismissed) return;
                                let targetRow=n;
                                if (isClubAdmission(n)) {
                                    if (navigationLock.current) return;
                                    if (offline || loadError) return toast.error('Refresh Notifications To Verify Member Access.');
                                    navigationLock.current=true;
                                    try {
                                        const token=await getAccessToken();
                                        if (!token || getAuthUser()?.id!==accountId) return;
                                        const response=await requestFeedPage(accountId,token,'/api/notifications/feed?ids='+encodeURIComponent(n.id));
                                        if (!mounted.current || getAuthUser()?.id!==accountId) return;
                                        const fresh=response.notifications?.find(row=>row.id===n.id);
                                        if (!fresh || !isClubAdmission(fresh) || (n.joinNotice && !fresh.joinNotice) || fresh.joinNotice?.stale || fresh.joinNotice?.detailsUnavailable ||
                                            fresh.joinNotice?.state==='unknown') {
                                            reconcile(n.id,fresh||null);
                                            return toast.error('This Member Is No Longer Available.');
                                        }
                                        targetRow=fresh;
                                        void recordOpen(n.id);
                                    } catch { return toast.error('Could Not Verify Access. Try Again.'); }
                                    finally { navigationLock.current=false; }
                                } else if (!n.read) markAsRead(n.id);

                                const navigate = (path) => {
                                    if (!path) return;
                                    
                                    const urlObj=safeDestination(path,window.location.origin);
                                    if (!urlObj || getAuthUser()?.id!==accountId) return toast.error('Destination Unavailable.');
                                    const localPath = urlObj.pathname + urlObj.search + urlObj.hash;
                                    rememberLocation(n.id);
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
                                            if (
                                                embedder === 'ca' &&
                                                (localPath === '/hub/club-arena' || /^\/hub\/club-arena[/?#]/.test(localPath))
                                            ) {
                                                window.parent.postMessage(
                                                    { type: 'SP_NOTIF_NAVIGATE', path: localPath },
                                                    window.location.origin
                                                );
                                                return;
                                            }
                                            window.top.location.href = localPath;
                                        } else if (
                                            localPath === '/hub/club-arena' ||
                                            localPath.startsWith('/hub/club-arena/') ||
                                            localPath.startsWith('/hub/club-arena?') ||
                                            localPath.startsWith('/hub/club-arena#')
                                        ) {
                                            // `/hub/club-arena*` is a Next.js reverse-proxy rewrite to
                                            // `ca-static.smarter.poker`; client-side `router.push` fails across the rewrite.
                                            window.location.assign(localPath);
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
                                if (!targetRow.link && !targetRow.action_url) {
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
                                // venue route; a raw /hub/home-games/<uuid> 404s. Club Arena
                                // `member_joined` rows carry `club_id`/`clubId` without `group_id`
                                // and must fall through to resolveNotificationRoute (`/hub/club-arena/clubs/<id>/members`).
                                const homeGroupId = d.group_id || d.groupId || d.home_group_id;
                                if (!targetRow.link && !targetRow.action_url
                                    && (t.startsWith('home_group') || t.startsWith('home_game')
                                        || (t === 'member_joined' && (homeGroupId || (!d.club_id && !d.clubId))))) {
                                    if (homeGroupId || d.slug || d.host_social_page_slug || d.home_group_slug || d.club_code || d.home_group_club_code) {
                                        navigate(homeGameUrl({
                                            slug: d.slug || d.host_social_page_slug || d.home_group_slug,
                                            club_code: d.club_code || d.home_group_club_code,
                                            id: homeGroupId,
                                        }));
                                        return;
                                    }
                                    navigate('/hub/home-games'); return;
                                }

                                // ── Everything else: ONE resolver, shared with the API ──
                                // /api/notifications/feed already ran this and put the
                                // answer in n.link. Running it again here costs nothing
                                // and covers rows that arrived by realtime INSERT without
                                // passing through the API. See src/lib/notificationRoute.js.
                                const target = resolveNotificationRoute(targetRow);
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
                            const isClickable = !dismissed && !!safeDestination(resolveNotificationRoute(n),window.location.origin);

                            const isDeleting = deletingIds.has(n.id);

                            return (
                                <div
                                    key={n.id}
                                    className={!n.read ? "unread-notification-row" : ""}
                                    data-notif-id={n.id}
                                    data-join-delivery={n.data?.join_delivery === true || undefined}
                                    role="article"
                                    aria-busy={isDeleting}
                                    aria-label={(n.read ? '' : 'Unread. ') + (n.actor_name || n.title || 'Notification')}
                                    onClickCapture={e => {
                                        const anchor=e.target.closest('a[href]');
                                        if (anchor) {
                                            if (!safeDestination(anchor.getAttribute('href'),window.location.origin) || !activeAccount || offline || loadError) {
                                                e.preventDefault();
                                                e.stopPropagation();
                                                return toast.error('Destination Unavailable. Refresh Notifications.');
                                            }
                                            rememberLocation(n.id);
                                            if (isClubAdmission(n)) void recordOpen(n.id);
                                        }
                                    }}
                                    style={{
                                        position: 'relative', overflow: 'hidden',
                                        borderBottom: `1px solid ${C.border}`,
                                        opacity: isDeleting ? 0.55 : 1,
                                        pointerEvents: isDeleting ? 'none' : 'auto',
                                        transition: 'opacity 0.2s ease',
                                    }}
                                >
                                    {/* Main notification row */}
                                    <div
                                        tabIndex={0}
                                        role="group"
                                        aria-label={isClickable ? 'Open Notification' : 'Notification Actions'}
                                        aria-keyshortcuts={isClickable ? 'Enter Space ArrowUp ArrowDown Home End' : 'ArrowUp ArrowDown Home End'}
                                        onClick={e => {
                                            if (isClickable && !e.target.closest('a,button,input,label,textarea,select,summary,details')) handleClick();
                                        }}
                                        onKeyDown={e => {
                                            if (e.target !== e.currentTarget) return;
                                            if ((e.key==='ContextMenu' || (e.shiftKey && e.key==='F10')) && !dismissed) {
                                                e.preventDefault();
                                                openActionSheet(n);
                                                return;
                                            }
                                            moveFocus(e);
                                            if (isClickable && (e.key === 'Enter' || e.key === ' ')) {
                                                e.preventDefault();
                                                handleClick();
                                            }
                                        }}
                                        onTouchStart={(e) => startLongPress(n, e)}
                                        onTouchEndCapture={e => {
                                            if (!dismissed && !offline && !loadError && !actionSheetNotif && !e.touches.length) {
                                                const end = e.changedTouches[0];
                                                if (shouldDismissSwipe(touchStartRef.current, end, n.id)) {
                                                    if (e.cancelable) e.preventDefault();
                                                    clearLongPressTimer();
                                                    if (isClubAdmission(n)) handleDelete(n.id);
                                                    else openActionSheet(n);
                                                } else if (shouldReadSwipe(touchStartRef.current, end, n.id)) {
                                                    if (e.cancelable) e.preventDefault();
                                                    clearLongPressTimer();
                                                    markAsRead(n.id);
                                                }
                                            }
                                        }}
                                        onTouchMove={moveLongPress}
                                        onTouchEnd={clearLongPressTimer}
                                        onTouchCancel={clearLongPressTimer}
                                        onContextMenu={(e) => {
                                            e.preventDefault();
                                            if (!dismissed) openActionSheet(n);
                                        }}
                                        style={{
                                            padding: layout.compact ? '8px 12px' : 16, display: 'flex', gap: layout.compact ? 8 : 12, alignItems: 'flex-start',
                                            background: n.read ? C.card : 'rgba(24, 119, 242, 0.08)',
                                            cursor: isClickable ? 'pointer' : 'default',
                                            position: 'relative', zIndex: 2,
                                            transition: 'background 0.2s ease',
                                            WebkitTouchCallout: 'none',
                                            userSelect: 'none',
                                        }}
                                    >
                                        {/* Avatar with Lucide action badge */}
                                        <div style={{ position: 'relative', flexShrink: 0, display: layout.compact ? 'none' : 'block' }}>
                                            <img
                                                src={n.actor_avatar_url || '/default-avatar.png'}
                                                alt=""
                                                onError={event=>{
                                                    const image=event.currentTarget;
                                                    if (image.getAttribute('src')!=='/default-avatar.png') image.src='/default-avatar.png';
                                                }}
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
                                        <div style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
                                            {selection && isClubAdmission(n) && <label style={{display:'block',padding:'8px 0',fontSize:14,color:'#173455'}}>
                                                <input type="checkbox" checked={selection.includes(n.id)} disabled={applying ||
                                                    (selection.length>=30 && !selection.includes(n.id))}
                                                    aria-label={'Select ' + (n.actor_name || n.title)}
                                                    onChange={()=>setSelection(prev=>prev.includes(n.id) ? prev.filter(id=>id!==n.id) : [...prev,n.id])} /> Select
                                            </label>}
                                            <div style={{ fontSize: 15, color: C.text, lineHeight: 1.4 }}>
                                                <span style={{ fontWeight: 700 }}>{n.actor_name || n.title}</span>
                                                {center.ready && prefs.previews ? <> {' '}{notificationMessageText(n)}</> :
                                                    <details onClick={e=>e.stopPropagation()}>
                                                        <summary style={{cursor:'pointer',padding:'6px 0',color:'#144f90'}}>Preview Message</summary>
                                                        {notificationMessageText(n)}
                                                    </details>}
                                            </div>
                                            <div style={{ fontSize: 12, color: n.read ? C.textSec : C.blue, marginTop: 4, fontWeight: n.read ? 400 : 600, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                                <time dateTime={n.created_at} title={new Date(n.created_at).toLocaleString()}>{timeAgo(n.created_at, center.now())}</time>
                                                {isClubAdmission(n) && !dismissed && (
                                                    <span style={{ color: '#144f90', fontWeight: 600 }}>
                                                        {joinActions(n).attention ? 'Action Needed' :
                                                            n.joinNotice?.state === 'unknown' || n.joinNotice?.detailsUnavailable || n.joinNotice?.benefitsUnavailable
                                                                ? 'Status Unavailable' : 'Routine'}
                                                        {n.data?.join_favorite && ' · Favorite'}
                                                    </span>
                                                )}
                                            </div>

                                            {n.operationalResolution && n.operationalResolution.status !== 'resolved' && (
                                                <div data-alert-status={n.operationalResolution.status}
                                                    style={{ fontSize: 12, marginTop: 4, color: C.textSec }}>
                                                    {n.operationalResolution.status === 'open' ? 'Open' : 'Status Unavailable'}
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
                                                        color: '#075985',
                                                        background: 'rgba(56, 189, 248, 0.14)',
                                                    }}
                                                >
                                                    {`✓ ${n.data?.resolution_label || n.metadata?.resolution_label}`}
                                                </div>
                                            )}

                                            {view.filter==='unread' && <button type="button" disabled={offline || !!loadError}
                                                style={{background:'#fff',padding:8,color:'#144f90',border:'1px solid #b3c8de',borderRadius:8,marginTop:6}}
                                                onClick={()=>markAsRead(n.id)}>Mark Read</button>}
                                            {isClubAdmission(n) && !dismissed && <JoinTools item={n} center={center} />}
                                            {/* Join notices: Approve / Deny while pending, current state after (clubJoinNotice.mjs). */}
                                            {n.joinNotice && (
                                                !dismissed && !offline && !loadError && (
                                                    <JoinDetails compact={!center.ready || !prefs.previews || (layout.compact && isClubAdmission(n))}>
                                                        <JoinNoticeActions
                                                            notice={n.joinNotice} viewerId={accountId} notificationId={n.id}
                                                            textColor={C.text}
                                                            playerName={n.actor_name}
                                                            onState={(state) => setNotifications(prev => prev.map(row =>
                                                                row.id === n.id ? { ...row, joinNotice: { ...row.joinNotice, state } } : row))}
                                                        />
                                                    </JoinDetails>
                                                )
                                            )}

                                            {/* A quiet listing is kept with one tap (KeepListing.jsx). */}
                                            {(n.type === 'home_group_stale_warning' || n.type === 'home_group_hidden') && n.data?.action === 'keep_listing'
                                                && !dismissed && !offline && !loadError && (
                                                <KeepListing groupId={n.data.group_id} inline onKept={() => markAsRead(n.id)} />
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
                                        {dismissed ? (
                                            <button type="button" disabled={!!restoring || offline}
                                                onClick={() => restoreJoin({ id: n.id, revision: n.data?.join_restore_revision || '' })}
                                                style={{ color: '#144f90', border: '1px solid #bccddd', background: '#fff', borderRadius: 8, padding: '9px', cursor: 'pointer' }}>
                                                {restoring === n.id ? 'Restoring...' : 'Restore'}
                                            </button>
                                        ) : <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0, marginTop: 4 }}>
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
                                                aria-label={isClubAdmission(n) ? 'Dismiss Join' : 'Delete Notification'}
                                                disabled={isDeleting || offline}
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
                                                title={isClubAdmission(n) ? 'Dismiss Join' : 'Delete Notification'}
                                            >
                                                <X size={16} color={C.textSec} />
                                            </button>
                                        </div>}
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
                        <button type="button" disabled={loadingMore || offline}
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
                {showClearAll && (
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-label="Clear All Notifications"
                        data-testid="notif-clear-all-sheet"
                        onClick={() => setShowClearAll(false)}
                        style={{ position: 'fixed', inset: 0, zIndex: 10050, background: 'rgba(0, 0, 0, 0.5)',
                            display: 'flex', alignItems: 'flex-end', justifyContent: 'center', padding: 12 }}
                    >
                        <div
                            onClick={(e) => e.stopPropagation()}
                            style={{ width: '100%', maxWidth: 480, background: C.card, borderRadius: 16,
                                padding: 16, boxShadow: '0 12px 32px rgba(0, 0, 0, 0.28)' }}
                        >
                            <div style={{ fontSize: 16, fontWeight: 700, color: C.text }}>Clear All Notifications?</div>
                            <p style={{ fontSize: 14, lineHeight: 1.4, color: C.textSec, margin: '8px 0 14px' }}>
                                This Removes Every Notification, Read And Unread, Including Older Ones Not Shown Yet. It Cannot Be Undone.
                            </p>
                            <div style={{ display: 'flex', gap: 8 }}>
                                <button type="button" onClick={() => setShowClearAll(false)}
                                    style={{ flex: 1, minHeight: 44, borderRadius: 8, border: 'none', background: '#E4E6EB',
                                        color: C.text, fontSize: 15, fontWeight: 600, cursor: 'pointer' }}>
                                    {clearing ? 'Close' : 'Keep Them'}
                                </button>
                                <button type="button" disabled={clearing} onClick={clearAll}
                                    style={{ flex: 1, minHeight: 44, borderRadius: 8, border: 'none', background: C.blue,
                                        color: '#FFFFFF', fontSize: 15, fontWeight: 600, cursor: clearing ? 'wait' : 'pointer' }}>
                                    {clearing ? 'Clearing...' : 'Clear All'}
                                </button>
                            </div>
                        </div>
                    </div>
                )}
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
