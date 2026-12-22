// Shared hook for diamond balance state management with epoch fencing & cross-tab isolation.
import { useState, useEffect, useCallback, useRef } from 'react';
import { listenBroadcast, broadcastSync, BROADCAST_TAB_ID } from '../lib/broadcastSync';
import { eventBus, EventType } from '../engine/EventBus';
import { useProfileRealtime } from './useProfileRealtime';
import {
  getHeaderStats,
  invalidateHeaderStats,
  createWalletSyncEnvelope,
  evaluateWalletSyncMessage,
  getLatestAuthoritativeBalance,
  getWalletMutationEpoch,
  onWalletBalanceInvalidated,
  readStoredAuthUserId,
  recordWalletBalanceMutation,
  shouldAcceptWalletFetchResult,
} from '../lib/headerStats';

onWalletBalanceInvalidated(() => { invalidateHeaderStats(); });

function updateCachedBalance(diamonds, userId) {
  if (!userId) return;
  try {
    const cached = JSON.parse(localStorage.getItem('sp-cached-header-user') || '{}');
    const owner = cached?.userId || cached?.id || null;
    if (owner && owner !== userId) return;
    cached.diamonds = diamonds; cached.userId = userId; cached.id = userId; cached._ts = Date.now();
    localStorage.setItem('sp-cached-header-user', JSON.stringify(cached));
  } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }
}

const DIAMOND_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
function getCachedBalance(userId) {
  const latest = getLatestAuthoritativeBalance(userId);
  if (latest !== null && Number.isFinite(latest)) return latest;
  try {
    const cached = localStorage.getItem('sp-cached-header-user');
    if (!cached) return 0;
    const data = JSON.parse(cached);
    const owner = data?.userId || data?.id || null;
    if ((userId && owner && owner !== userId) || !owner) return 0;
    if (data?._ts && Date.now() - data._ts > DIAMOND_CACHE_TTL_MS) return 0;
    return data.diamonds ?? 0;
  } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }
  return 0;
}

export function useDiamondBalance(userId) {
  const [balance, setBalance] = useState(() => (typeof window === 'undefined' ? 0 : getCachedBalance(userId)));
  const mountedRef = useRef(true);
  const activeUserIdRef = useRef(userId || null);
  activeUserIdRef.current = userId || null;
  const fetchSeqRef = useRef(0);
  const latestAppliedSeqRef = useRef(0);

  const refreshBalance = useCallback(async () => {
    if (!userId) return;
    const fetchUserId = userId;
    const startEpoch = getWalletMutationEpoch(fetchUserId);
    const mySeq = ++fetchSeqRef.current;
    try {
      const result = await getHeaderStats({ userId: fetchUserId, force: true });
      if (!mountedRef.current) return;
      if (!shouldAcceptWalletFetchResult({
        currentUserId: activeUserIdRef.current, fetchUserId, startEpoch,
        fetchSeq: mySeq, latestAppliedSeq: latestAppliedSeqRef.current,
      })) return;
      if (result?.success && result.profile) {
        latestAppliedSeqRef.current = mySeq;
        const newBalance = result.profile.diamonds ?? 0;
        setBalance(newBalance);
        updateCachedBalance(newBalance, fetchUserId);
      }
    } catch (e) { console.warn('[useDiamondBalance] Refresh failed:', e.message); }
  }, [userId]);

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
      const envelope = createWalletSyncEnvelope({ userId, balance: next, action: 'balance_committed', tabId: BROADCAST_TAB_ID });
      setBalance(next);
      updateCachedBalance(next, userId);
      if (detail.broadcast !== false) broadcastSync('smarter_poker_diamond_sync', envelope);
    };
    const handleBusMutation = (event) => {
      if (!userId) return;
      const payload = event?.payload || {};
      if (payload.userId && payload.userId !== userId) return;
      const storedUid = readStoredAuthUserId();
      if (storedUid && storedUid !== userId) return;
      const authVal = payload.newBalance ?? payload.balance_after;
      const numeric = authVal !== undefined && authVal !== null ? Number(authVal) : NaN;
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
    const unsubEarned = eventBus.on(EventType.DIAMONDS_EARNED, handleBusMutation);
    const unsubSpent = eventBus.on(EventType.DIAMONDS_SPENT, handleBusMutation);
    return () => {
      window.removeEventListener('diamond-balance-refresh', handleRefreshEvent);
      window.removeEventListener('smarter-poker:diamond-balance', applyDirectBalance);
      unsubEarned(); unsubSpent();
    };
  }, [refreshBalance, userId]);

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

  useEffect(() => {
    fetchSeqRef.current += 1;
    latestAppliedSeqRef.current = fetchSeqRef.current;
    setBalance(userId ? getCachedBalance(userId) : 0);
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    const handleIncomingSync = (msg) => {
      const decision = evaluateWalletSyncMessage(msg, { activeUserId: userId, currentTabId: BROADCAST_TAB_ID });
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
    const cleanupDiamond = listenBroadcast('smarter_poker_diamond_sync', handleIncomingSync);
    const cleanupChip = listenBroadcast('smarter_poker_chips_sync', handleIncomingSync);
    return () => { cleanupDiamond(); cleanupChip(); };
  }, [userId, refreshBalance]);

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
    const conn = typeof navigator !== 'undefined' ? (navigator.connection || navigator.mozConnection || navigator.webkitConnection || null) : null;
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onWake);
    window.addEventListener('online', onWake);
    window.addEventListener('pageshow', onWake);
    conn?.addEventListener?.('change', onWake);
    return () => {
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('online', onWake);
      window.removeEventListener('pageshow', onWake);
      conn?.removeEventListener?.('change', onWake);
    };
  }, [userId, refreshBalance]);

  const setBalanceDirect = useCallback((newBalance, opts = {}) => {
    const numeric = Number(newBalance);
    if (!Number.isFinite(numeric) || numeric < 0) return;
    if (userId && opts?.fromBootFetch !== true) recordWalletBalanceMutation(userId, numeric);
    setBalance(numeric);
    if (userId) updateCachedBalance(numeric, userId);
  }, [userId]);

  return { balance, refreshBalance, setBalance: setBalanceDirect };
}

export default useDiamondBalance;
