/**
 * ═══════════════════════════════════════════════════════════════════════════
 * useWalletData — Real-Time Wallet Balance Hook for Club Arena
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Fetches all wallet balances for the current user in a club, then subscribes
 * to Supabase Realtime for live updates with bounded backoff self-recovery,
 * channel retirement, wake/network-handoff recovery, and proactive 30s JWT refresh.
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { useProfileRealtime } from './useProfileRealtime';
import { readOwnProfile } from '../lib/ownProfile';
import { subscribeResilientRealtimeChannel } from '../lib/walletRealtimeResilience.mjs';
import {
  getWalletMutationEpoch,
  recordWalletBalanceMutation,
  shouldAcceptWalletFetchResult,
} from '../lib/walletBalanceAuthority.mjs';

export default function useWalletData({ supabase, userId, clubId }) {
  const [diamondBalance, setDiamondBalance] = useState(0);
  const [bbjAmount, setBbjAmount] = useState(0);
  const [chipBalance, setChipBalance] = useState(0);
  const [clubBankBalance, setClubBankBalance] = useState(null);
  const [agentBalance, setAgentBalance] = useState(null);
  const [promoBalance, setPromoBalance] = useState(0);
  const [bbjAnimating, setBbjAnimating] = useState(false);
  const [loading, setLoading] = useState(true);
  const [role, setRole] = useState('player');
  const bbjTimeoutRef = useRef(null);
  const bbjAmountRef = useRef(0);
  const roleRef = useRef('player');
  const activeUserIdRef = useRef(userId || null);
  const activeClubIdRef = useRef(clubId || null);
  activeUserIdRef.current = userId || null;
  activeClubIdRef.current = clubId || null;
  const loadSeqRef = useRef(0);
  const latestAppliedSeqRef = useRef(0);
  const realtimeWriteEpochRef = useRef(0);

  // ── Initial & Reconnect Data Fetch (fenced against concurrent live mutations) ──
  const loadWalletData = useCallback(async () => {
    if (!supabase || !userId || !clubId) {
      setLoading(false);
      return;
    }

    const reqUserId = userId;
    const reqClubId = clubId;
    const startDiamondEpoch = getWalletMutationEpoch(reqUserId);
    const startRealtimeEpoch = realtimeWriteEpochRef.current;
    const mySeq = ++loadSeqRef.current;

    try {
      setLoading(true);
      const [profileRes, memberRes, bbjRes, agentRes, clubRes] = await Promise.allSettled([
        readOwnProfile(supabase, 'diamonds', { expectId: reqUserId }),
        supabase.from('club_members').select('chip_balance, promo_balance, role').eq('club_id', reqClubId).eq('user_id', reqUserId).maybeSingle(),
        supabase.rpc('fn_bbj_pool_for_club', { p_club_id: reqClubId }),
        supabase.from('agents').select('business_balance, status').eq('club_id', reqClubId).eq('user_id', reqUserId).eq('status', 'active').maybeSingle(),
        supabase.from('clubs').select('chip_treasury').eq('id', reqClubId).maybeSingle(),
      ]);

      if (
        activeUserIdRef.current !== reqUserId ||
        activeClubIdRef.current !== reqClubId ||
        mySeq < latestAppliedSeqRef.current
      ) {
        return;
      }
      latestAppliedSeqRef.current = mySeq;

      // Diamonds (global) — fenced against newer wallet mutations
      if (
        profileRes.status === 'fulfilled' &&
        profileRes.value?.data &&
        shouldAcceptWalletFetchResult({
          currentUserId: activeUserIdRef.current,
          fetchUserId: reqUserId,
          startEpoch: startDiamondEpoch,
          fetchSeq: mySeq,
          latestAppliedSeq: latestAppliedSeqRef.current,
        })
      ) {
        setDiamondBalance(profileRes.value.data.diamonds || 0);
      }

      // Only apply club balances if no Realtime UPDATE arrived while this fetch was in flight
      const clubRealtimeAdvanced = realtimeWriteEpochRef.current !== startRealtimeEpoch;

      let userRole = roleRef.current || 'player';
      if (memberRes.status === 'fulfilled' && memberRes.value?.data) {
        const m = memberRes.value.data;
        if (!clubRealtimeAdvanced) {
          setChipBalance(m.chip_balance || 0);
          setPromoBalance(m.promo_balance || 0);
        }
        userRole = m.role || 'player';
        setRole(userRole);
        roleRef.current = userRole;
      }

      if (bbjRes.status === 'fulfilled' && bbjRes.value?.data) {
        const bbjRow = Array.isArray(bbjRes.value.data)
          ? bbjRes.value.data[0]
          : bbjRes.value.data;
        const amt = Number(bbjRow?.main_balance || 0);
        setBbjAmount(amt);
        bbjAmountRef.current = amt;
      }

      if (!clubRealtimeAdvanced) {
        if (agentRes.status === 'fulfilled' && agentRes.value?.data) {
          setAgentBalance(agentRes.value.data.business_balance || 0);
        } else {
          setAgentBalance(null);
        }

        if (['owner', 'admin'].includes(userRole) && clubRes.status === 'fulfilled' && clubRes.value?.data) {
          setClubBankBalance(clubRes.value.data.chip_treasury || 0);
        } else {
          setClubBankBalance(null);
        }
      }
    } catch (e) {
      console.warn('[useWalletData] Load error:', e);
    } finally {
      if (activeUserIdRef.current === reqUserId && activeClubIdRef.current === reqClubId) {
        setLoading(false);
      }
    }
  }, [supabase, userId, clubId]);

  useEffect(() => { loadWalletData(); }, [loadWalletData]);

  // ── Shared profile channel: diamond balance ──────────────────────────
  useProfileRealtime(userId, {
    onDiamondsUpdate: (diamonds) => {
      if (activeUserIdRef.current === userId) {
        recordWalletBalanceMutation(userId, diamonds);
        setDiamondBalance(diamonds);
      }
    },
  });

  // ── Role-gated Resilient Realtime subscriptions ──────────────────────
  useEffect(() => {
    if (!supabase || !userId || !clubId) return;
    let isMounted = true;

    const reconcileOnReconnect = () => {
      if (isMounted) {
        void loadWalletData();
      }
    };

    // 1. Club member chip/promo balance changes (all roles need this).
    const memberSub = subscribeResilientRealtimeChannel({
      supabase,
      isPrivate: true,
      onReconnect: reconcileOnReconnect,
      createChannel: (instanceSuffix) =>
        supabase
          .channel(`wallet-member:${clubId}:${userId}:${instanceSuffix}`)
          .on('postgres_changes', {
            event: 'UPDATE', schema: 'public', table: 'club_members',
            filter: `user_id=eq.${userId}`,
          }, (payload) => {
            if (!isMounted) return;
            if (payload.new?.user_id === userId && payload.new?.club_id === clubId) {
              realtimeWriteEpochRef.current += 1;
              if (payload.new.chip_balance !== undefined) setChipBalance(payload.new.chip_balance);
              if (payload.new.promo_balance !== undefined) setPromoBalance(payload.new.promo_balance);
              if (payload.new.role && payload.new.role !== roleRef.current) {
                roleRef.current = payload.new.role;
                setRole(payload.new.role);
              }
            }
          }),
    });

    // 2. BBJ pool poll (paused while hidden, catch-up on visibilitychange)
    let bbjInFlight = false;
    let bbjMissedWhileHidden = false;
    const readBbjPool = async () => {
      if (!isMounted || bbjInFlight) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        bbjMissedWhileHidden = true;
        return;
      }
      bbjInFlight = true;
      try {
        const { data } = await supabase.rpc('fn_bbj_pool_for_club', { p_club_id: clubId });
        if (!isMounted) return;
        const row = Array.isArray(data) ? data[0] : data;
        const amt = Number(row?.main_balance || 0);
        if (!Number.isFinite(amt) || amt === bbjAmountRef.current) return;
        bbjAmountRef.current = amt;
        setBbjAmount(amt);
        setBbjAnimating(true);
        if (bbjTimeoutRef.current) clearTimeout(bbjTimeoutRef.current);
        bbjTimeoutRef.current = setTimeout(() => setBbjAnimating(false), 800);
      } catch {
        /* Leave the last known figure up rather than zeroing it. */
      } finally {
        bbjInFlight = false;
      }
    };
    const bbjTimer = setInterval(readBbjPool, 30000);
    const onBbjVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible' && bbjMissedWhileHidden) {
        bbjMissedWhileHidden = false;
        void readBbjPool();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onBbjVisibility);
    }

    // 3. Agent balance changes — ROLE-GATED: only open for agents
    let agentSub = null;
    if (roleRef.current === 'agent') {
      agentSub = subscribeResilientRealtimeChannel({
        supabase,
        isPrivate: true,
        onReconnect: reconcileOnReconnect,
        createChannel: (instanceSuffix) =>
          supabase
            .channel(`wallet-agent:${clubId}:${userId}:${instanceSuffix}`)
            .on('postgres_changes', {
              event: 'UPDATE', schema: 'public', table: 'agents',
              filter: `user_id=eq.${userId}`,
            }, (payload) => {
              if (!isMounted) return;
              if (payload.new?.user_id === userId && payload.new?.club_id === clubId) {
                realtimeWriteEpochRef.current += 1;
                setAgentBalance(payload.new.business_balance || 0);
              }
            }),
      });
    }

    // 4. Club treasury changes — ROLE-GATED: only open for owner/admin
    let clubSub = null;
    if (['owner', 'admin'].includes(roleRef.current)) {
      clubSub = subscribeResilientRealtimeChannel({
        supabase,
        isPrivate: true,
        onReconnect: reconcileOnReconnect,
        createChannel: (instanceSuffix) =>
          supabase
            .channel(`wallet-treasury:${clubId}:${instanceSuffix}`)
            .on('postgres_changes', {
              event: 'UPDATE', schema: 'public', table: 'clubs',
              filter: `id=eq.${clubId}`,
            }, (payload) => {
              if (!isMounted) return;
              if (payload.new?.chip_treasury !== undefined) {
                realtimeWriteEpochRef.current += 1;
                setClubBankBalance(payload.new.chip_treasury);
              }
            }),
      });
    }

    return () => {
      isMounted = false;
      memberSub.dispose();
      clearInterval(bbjTimer);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onBbjVisibility);
      }
      if (agentSub) agentSub.dispose();
      if (clubSub) clubSub.dispose();
      if (bbjTimeoutRef.current) clearTimeout(bbjTimeoutRef.current);
    };
  }, [supabase, userId, clubId, role, loadWalletData]);

  return {
    diamondBalance, bbjAmount, chipBalance, clubBankBalance,
    agentBalance, promoBalance, bbjAnimating, loading, role,
    reload: loadWalletData,
  };
}
