/**
 * ═══════════════════════════════════════════════════════════════════════════
 * useDiamondBalance — Shared hook for diamond balance state management
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Used by UniversalHeader & Marketplace surfaces to:
 * - Read cached balance from localStorage instantly (with strict userId & TTL guard)
 * - Fetch fresh balance from /api/user/get-header-stats with monotonic mutation-epoch
 *   fencing ("read-your-own-writes" — a stale pre-mutation fetch can NEVER overwrite
 *   a newer post-mutation balance)
 * - Receive profile.diamonds changes via the self-healing useProfileRealtime hook
 * - Listen for EventBus DIAMONDS_EARNED/SPENT events & smarter-poker:diamond-balance
 * - Sync across tabs via BroadcastChannel with strict userId account isolation
 * - Reconcile balance on wake / online / bfcache restore
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { listenBroadcast, broadcastSync, BROADCAST_TAB_ID } from '../lib/broadcastSync';
import { eventBus, EventType } from '../engine/EventBus';
import { useProfileRealtime } from './useProfileRealtime';
import { getHeaderStats, invalidateHeaderStats } from '../lib/headerStats';
import {
    createWalletSyncEnvelope,
    evaluateWalletSyncMessage,
    getLatestAuthoritativeBalance,
    getWalletMutationEpoch,
    onWalletBalanceInvalidated,
    readStoredAuthUserId,
    recordWalletBalanceMutation,
    shouldAcceptWalletFetchResult,
} from '../lib/walletBalanceAuthority.mjs';

// Wire shared headerStats invalidation whenever any wallet mutation advances the epoch
// so post-mutation refreshes NEVER coalesce onto an older pre-mutation in-flight promise.
onWalletBalanceInvalidated(() => {
    invalidateHeaderStats();
});

// ── Helper: update cached diamond balance in localStorage ──
// Never write an unattributed payload — an entry without a userId defeats the owner
// guard in BOTH this file and UniversalHeader.
function updateCachedBalance(diamonds, userId) {
    if (!userId) return;
    try {
        const cached = JSON.parse(localStorage.getItem('sp-cached-header-user') || '{}');
        const owner = cached?.userId || cached?.id || null;
        if (owner && owner !== userId) return; // belongs to another account
        cached.diamonds = diamonds;
        cached.userId = userId;
        cached.id = userId;
        cached._ts = Date.now(); // Refresh TTL on balance update
        localStorage.setItem('sp-cached-header-user', JSON.stringify(cached));
    } catch (_) {
        console.warn('[App] Handled exception:', _?.message || _);
    }
}

const DIAMOND_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
function getCachedBalance(userId) {
    const latestEpochBalance = getLatestAuthoritativeBalance(userId);
    if (latestEpochBalance !== null && Number.isFinite(latestEpochBalance)) {
        return latestEpochBalance;
    }
    try {
        const cached = localStorage.getItem('sp-cached-header-user');
        if (!cached) return 0;
        const data = JSON.parse(cached);
        const owner = data?.userId || data?.id || null;
        if (userId && owner && owner !== userId) return 0;   // different account
        if (!owner) return 0;                                 // unattributed — do not trust
        if (data?._ts && (Date.now() - data._ts) > DIAMOND_CACHE_TTL_MS) return 0;
        return data.diamonds ?? 0;
    } catch (_) {
        console.warn('[App] Handled exception:', _?.message || _);
    }
    return 0;
}

export function useDiamondBalance(userId) {
    const [balance, setBalance] = useState(() => {
        if (typeof window === 'undefined') return 0;
        return getCachedBalance(userId);
    });
    const mountedRef = useRef(true);
    const activeUserIdRef = useRef(userId || null);
    activeUserIdRef.current = userId || null;
    const fetchSeqRef = useRef(0);
    const latestAppliedSeqRef = useRef(0);

    // ── Core refresh function — fetches fresh balance from API with epoch fencing ──
    const refreshBalance = useCallback(async () => {
        if (!userId) return;
        const fetchUserId = userId;
        const startEpoch = getWalletMutationEpoch(fetchUserId);
        const mySeq = ++fetchSeqRef.current;
        try {
            const result = await getHeaderStats({ userId: fetchUserId, force: true });
            if (!mountedRef.current) return;
            // Read-your-own-writes fence: reject if account switched OR a newer wallet
            // mutation / Realtime commit occurred while this fetch was in flight.
            if (
                !shouldAcceptWalletFetchResult({
                    currentUserId: activeUserIdRef.current,
                    fetchUserId,
                    startEpoch,
                    fetchSeq: mySeq,
                    latestAppliedSeq: latestAppliedSeqRef.current,
                })
            ) {
                return;
            }
            if (result?.success && result.profile) {
                latestAppliedSeqRef.current = mySeq;
                const newBalance = result.profile.diamonds ?? 0;
                setBalance(newBalance);
                updateCachedBalance(newBalance, fetchUserId);
            }
        } catch (e) {
            console.warn('[useDiamondBalance] Refresh failed:', e.message);
        }
    }, [userId]);

    // ── Event listeners: custom events & global EventBus ──
    useEffect(() => {
        const handleRefreshEvent = (event) => {
            if (!userId) return;
            const detailUid = event?.detail?.userId || null;
            if (detailUid && detailUid !== userId) return;
            const storedUid = readStoredAuthUserId();
            if (storedUid && storedUid !== userId) return;
            recordWalletBalanceMutation(userId, null);
            void refreshBalance();
        };

        const applyDirectBalance = (event) => {
            if (!userId) return;
            const detail = event?.detail || {};
            if (detail.userId && detail.userId !== userId) return;
            const storedUid = readStoredAuthUserId();
            if (!detail.userId && storedUid && storedUid !== userId) return;
            const next = Number(detail.balance);
            if (!Number.isFinite(next) || next < 0) return;

            const envelope = createWalletSyncEnvelope({
                userId,
                balance: next,
                action: 'balance_committed',
                tabId: BROADCAST_TAB_ID,
            });
            setBalance(next);
            updateCachedBalance(next, userId);

            if (detail.broadcast !== false) {
                broadcastSync('smarter_poker_diamond_sync', envelope);
            }
        };

        const handleBusMutation = (event) => {
            if (!userId) return;
            const payload = event?.payload || {};
            if (payload.userId && payload.userId !== userId) return;
            const storedUid = readStoredAuthUserId();
            if (storedUid && storedUid !== userId) return;

            const authoritative = payload.newBalance ?? payload.balance_after;
            const numeric = authoritative !== undefined && authoritative !== null ? Number(authoritative) : NaN;
            if (Number.isFinite(numeric) && numeric >= 0) {
                recordWalletBalanceMutation(userId, numeric);
                setBalance(numeric);
                updateCachedBalance(numeric, userId);
            } else {
                recordWalletBalanceMutation(userId, null);
            }
            void refreshBalance();
        };

        window.addEventListener('diamond-balance-refresh', handleRefreshEvent);
        window.addEventListener('smarter-poker:diamond-balance', applyDirectBalance);

        const unsubscribeEarned = eventBus.on(EventType.DIAMONDS_EARNED, handleBusMutation);
        const unsubscribeSpent = eventBus.on(EventType.DIAMONDS_SPENT, handleBusMutation);

        return () => {
            window.removeEventListener('diamond-balance-refresh', handleRefreshEvent);
            window.removeEventListener('smarter-poker:diamond-balance', applyDirectBalance);
            unsubscribeEarned();
            unsubscribeSpent();
        };
    }, [refreshBalance, userId]);

    // ── Shared profile channel: diamonds field updates ──
    useEffect(() => {
        mountedRef.current = true;
        return () => { mountedRef.current = false; };
    }, []);

    useProfileRealtime(userId, {
        onDiamondsUpdate: (diamonds) => {
            if (mountedRef.current && userId && activeUserIdRef.current === userId) {
                const numeric = Number(diamonds);
                if (Number.isFinite(numeric) && numeric >= 0) {
                    recordWalletBalanceMutation(userId, numeric);
                    setBalance(numeric);
                    updateCachedBalance(numeric, userId);
                }
            }
        },
    });

    // Re-seed from cache when the resolved user changes (login, account switch).
    useEffect(() => {
        fetchSeqRef.current += 1;
        latestAppliedSeqRef.current = fetchSeqRef.current;
        if (!userId) {
            setBalance(0);
            return;
        }
        setBalance(getCachedBalance(userId));
    }, [userId]);

    // ── Cross-tab sync via BroadcastChannel (strict userId isolation + epoch fencing) ──
    useEffect(() => {
        if (!userId) return;

        const handleIncomingSync = (msg) => {
            const decision = evaluateWalletSyncMessage(msg, {
                activeUserId: userId,
                currentTabId: BROADCAST_TAB_ID,
            });
            if (!decision.accept) return;
            if (decision.mode === 'direct' && Number.isFinite(decision.balance)) {
                if (mountedRef.current && activeUserIdRef.current === userId) {
                    setBalance(decision.balance);
                    updateCachedBalance(decision.balance, userId);
                }
                return;
            }
            void refreshBalance();
        };

        const cleanupDiamondSync = listenBroadcast('smarter_poker_diamond_sync', handleIncomingSync);
        const cleanupChipSync = listenBroadcast('smarter_poker_chips_sync', handleIncomingSync);

        return () => {
            cleanupDiamondSync();
            cleanupChipSync();
        };
    }, [userId, refreshBalance]);

    // ── Wake, online, bfcache & network-handoff catch-up ──
    useEffect(() => {
        if (!userId || typeof window === 'undefined') return;
        const onWake = (event) => {
            if (event?.type === 'pageshow' && !event.persisted) return;
            if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
            if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
            const storedUid = readStoredAuthUserId();
            if (storedUid && storedUid !== userId) return;
            void refreshBalance();
        };
        const conn = typeof navigator !== 'undefined'
            ? (navigator.connection || navigator.mozConnection || navigator.webkitConnection || null)
            : null;

        if (typeof document !== 'undefined') {
            document.addEventListener('visibilitychange', onWake);
        }
        window.addEventListener('online', onWake);
        window.addEventListener('pageshow', onWake);
        conn?.addEventListener?.('change', onWake);

        return () => {
            if (typeof document !== 'undefined') {
                document.removeEventListener('visibilitychange', onWake);
            }
            window.removeEventListener('online', onWake);
            window.removeEventListener('pageshow', onWake);
            conn?.removeEventListener?.('change', onWake);
        };
    }, [userId, refreshBalance]);

    // ── Direct setter for cases where the balance comes from another API ──
    const setBalanceDirect = useCallback((newBalance, opts = {}) => {
        const numeric = Number(newBalance);
        if (!Number.isFinite(numeric) || numeric < 0) return;
        if (userId && opts?.fromBootFetch !== true) {
            recordWalletBalanceMutation(userId, numeric);
        }
        setBalance(numeric);
        if (userId) {
            updateCachedBalance(numeric, userId);
        }
    }, [userId]);

    return { balance, refreshBalance, setBalance: setBalanceDirect };
}

export default useDiamondBalance;
