/**
 * LiveClubFloorPanel — Complete Live Floor & "Live Look" UI for Club Social Pages.
 *
 * Supports two modes:
 *   - compact={true}: Hero live floor bar rendered above tabs/posts on /hub/social-pages/[pageId]
 *   - compact={false}: Full Live Games & Waitlist floor view with:
 *       * Live KPI strip (Tables Running, Players Seated, Open Seats, On Waitlist, Checked In Today)
 *       * Friends Here Now banner (when authenticated & friends checked in)
 *       * Active High Hands & Live Tournaments strip
 *       * Interactive visual table felt / seat map ("Live Look") per running table with visible
 *         "First L." player chips (mobile readable, never hidden in HTML title tooltips), dealer badge,
 *         open seat indicators, and instant waitlist/seat action
 *       * Full Waitlist queue per game/stakes (including forming lists with 0 running tables) with
 *         visible "First L." chips and instant "Put Name On List" CTA (never gated by !g.source!)
 */
import React, { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import {
  Users,
  Clock,
  Eye,
  ListPlus,
  RefreshCw,
  Trophy,
  Flame,
  MapPin,
  UserCheck,
  Bell,
  BellOff,
  ArrowLeftRight,
  Wallet,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { getAccessToken, getFreshAccessToken } from '../../lib/authUtils';
import { estimateWaitMinutes } from '../../lib/social/clubLiveSnapshot.mjs';
import { applyRealtimeFloorDelta } from '../../lib/social/realtimeFloorPatch.mjs';
import LivePromoTickerBar from './LivePromoTickerBar';
import PlayerIcmCalculatorModal from './PlayerIcmCalculatorModal';
import LivePokerTableOval, { formatChipStack } from './LivePokerTableOval';
import { resolveSocialPlayerAvatar, fallbackSocialPlayerAvatar } from '../../lib/social/playerAvatar.mjs';

export default function LiveClubFloorPanel({
  page,
  floorData,
  loading = false,
  user = null,
  isFollowing = false,
  onRefresh = null,
  onOpenGamesTab = null,
  onOpenWaitlistModal = null,
  onTakeSocialSeat = null,
  seatActionBusy = null,
  friendsHere = null,
  compact = false,
}) {
  const [liveFloorOverride, setLiveFloorOverride] = useState(null);
  const [watchAlert, setWatchAlert] = useState(null); // { id, active }
  const [watchBusy, setWatchBusy] = useState(false);
  const [watchNotice, setWatchNotice] = useState('');
  const [seatChangeBusy, setSeatChangeBusy] = useState(false);
  const [seatChangeNotice, setSeatChangeNotice] = useState('');
  const [showBankrollForm, setShowBankrollForm] = useState(false);
  const [bankrollBuyIn, setBankrollBuyIn] = useState('300');
  const [bankrollCashOut, setBankrollCashOut] = useState('');
  const [bankrollStakes, setBankrollStakes] = useState('1/3');
  const [bankrollBusy, setBankrollBusy] = useState(false);
  const [bankrollNotice, setBankrollNotice] = useState('');
  const [fetchedFriends, setFetchedFriends] = useState(null);
  const [interestBusy, setInterestBusy] = useState(false);
  const [interestNotice, setInterestNotice] = useState('');
  const [interestGame, setInterestGame] = useState('PLO');
  const [interestStakes, setInterestStakes] = useState('2/5');
  const [multiSelectedKeys, setMultiSelectedKeys] = useState([]);
  const [multiJoinBusy, setMultiJoinBusy] = useState(false);
  const [multiJoinNotice, setMultiJoinNotice] = useState('');
  const [icmTournament, setIcmTournament] = useState(null);
  const [showIcmModal, setShowIcmModal] = useState(false);
  const [showCompactTables, setShowCompactTables] = useState(false);
  const [venueOfferings, setVenueOfferings] = useState(null);
  const realtimeDebounceRef = useRef(null);

  const effectiveFloor = liveFloorOverride || floorData || {};
  const games = Array.isArray(effectiveFloor?.games) ? effectiveFloor.games : [];
  const waitlists = Array.isArray(effectiveFloor?.waitlists) ? effectiveFloor.waitlists : [];
  const highHands = Array.isArray(effectiveFloor?.high_hands) ? effectiveFloor.high_hands : [];
  const activeTournaments = Array.isArray(effectiveFloor?.active_tournaments) ? effectiveFloor.active_tournaments : [];
  const progressiveJackpots = Array.isArray(effectiveFloor?.progressive_jackpots)
    ? effectiveFloor.progressive_jackpots
    : Array.isArray(effectiveFloor?.summary?.progressive_jackpots)
      ? effectiveFloor.summary.progressive_jackpots
      : [];
  const summary = effectiveFloor?.summary || page?.live_summary || {};

  const resolvedVenueId = effectiveFloor?.venue_id || page?.linked_venue_id || summary.venue_id || null;
  const resolvedPageId = page?.id || summary.page_id || null;
  const resolvedClubId = page?.linked_entity_type === 'club' ? (page?.linked_entity_id || null) : null;
  const venueDisplayName = page?.name || 'Poker Club';
  const clubLogoUrl = effectiveFloor?.club_logo_url || page?.avatar_url || null;
  const activeTournamentIdsKey = activeTournaments.map((t) => t?.id).filter(Boolean).slice(0, 15).join(',');

  const triggerFloorRefresh = useCallback(async () => {
    if (typeof onRefresh === 'function') {
      onRefresh();
      return;
    }
    if (!resolvedPageId && !resolvedVenueId) return;
    try {
      const url = resolvedPageId
        ? `/api/social/pages/games?page_id=${encodeURIComponent(resolvedPageId)}`
        : `/api/public/venue/${encodeURIComponent(resolvedVenueId)}`;
      // The session goes along when there is one: a private Home Game answers only its host and approved players.
      const res = await fetch(url, { cache: 'no-store', headers: ((t) => (t ? { Authorization: `Bearer ${t}` } : {}))(getAccessToken()) });
      if (!res.ok) return;
      const json = await res.json();
      if (!json.success) return;
      if (resolvedPageId) {
        setLiveFloorOverride({
          games: json.data || [],
          waitlists: json.waitlists || [],
          summary: json.summary || null,
          high_hands: json.high_hands || [],
          progressive_jackpots: json.progressive_jackpots || [],
          active_tournaments: json.active_tournaments || [],
          club_logo_url: json.club_logo_url || json.page?.avatar_url || null,
          room_open: json.room_open === true,
          source: json.source || null,
          venue_id: json.venue_id || resolvedVenueId,
          checkins_24h: json.checkins_24h || 0,
        });
      } else {
        const d = json.data || {};
        setLiveFloorOverride({
          games: d.live_games || [],
          waitlists: d.waitlists || [],
          summary: d.live_summary || null,
          high_hands: d.high_hands || [],
          active_tournaments: d.active_tournaments || [],
          club_logo_url: d.club_logo_url || d.venue?.logo_url || null,
          room_open: d.room_open === true,
          source: d.venue?.commander_enabled ? 'commander' : null,
          venue_id: d.venue?.id || resolvedVenueId,
          checkins_24h: d.checkins_24h || 0,
        });
      }
    } catch {
      /* non-fatal realtime refresh miss */
    }
  }, [onRefresh, resolvedPageId, resolvedVenueId]);

  useEffect(() => {
    if (floorData) setLiveFloorOverride(null);
  }, [floorData]);

  // Fetch opted-in Membership Plans and Earned Venue Rewards from Commander (graceful silent fallback)
  useEffect(() => {
    if (compact || !resolvedVenueId || !/^\d+$/.test(String(resolvedVenueId))) {
      setVenueOfferings(null);
      return undefined;
    }
    const controller = new AbortController();
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `/api/commander/public/venue-offerings?venue_id=${encodeURIComponent(String(resolvedVenueId))}`,
          { signal: controller.signal },
        );
        if (!res.ok) {
          if (!cancelled) setVenueOfferings(null);
          return;
        }
        const json = await res.json().catch(() => null);
        const payload = json?.success && json?.data ? json.data : null;
        if (!cancelled) {
          const hasPlans = payload?.membership_plans_published === true && Array.isArray(payload?.membership_plans) && payload.membership_plans.length > 0;
          const hasRewards = payload?.earned_rewards_published === true && Array.isArray(payload?.earned_rewards?.tiers) && payload.earned_rewards.tiers.length > 0;
          setVenueOfferings(hasPlans || hasRewards ? payload : null);
        }
      } catch {
        if (!cancelled) setVenueOfferings(null);
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [compact, resolvedVenueId]);

  // Sub-second debounced Supabase Realtime subscription for live floor state
  useEffect(() => {
    if (!resolvedVenueId && !resolvedPageId) return undefined;
    if (!supabase || typeof supabase.channel !== 'function') return undefined;

    const scheduleRealtimeRefresh = () => {
      if (realtimeDebounceRef.current) clearTimeout(realtimeDebounceRef.current);
      realtimeDebounceRef.current = setTimeout(() => {
        triggerFloorRefresh();
      }, 350);
    };

    const handleRealtimeDelta = (tableName) => (payload) => {
      let needsRefresh = false;
      setLiveFloorOverride((prev) => {
        const base = prev || floorData;
        if (!base) {
          needsRefresh = true;
          return prev;
        }
        const { floor: nextFloor, needsFullRefresh } = applyRealtimeFloorDelta(base, {
          ...payload,
          table: tableName,
        });
        if (needsFullRefresh) needsRefresh = true;
        return nextFloor;
      });
      if (needsRefresh) scheduleRealtimeRefresh();
    };

    const chName = `live-club-floor:${resolvedVenueId || resolvedPageId}:${compact ? 'compact' : 'full'}`;
    let ch = supabase.channel(chName);
    if (resolvedVenueId) {
      ch = ch
        .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_tables', filter: `venue_id=eq.${resolvedVenueId}` }, handleRealtimeDelta('commander_tables'))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_table_sessions', filter: `venue_id=eq.${resolvedVenueId}` }, handleRealtimeDelta('commander_table_sessions'))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_waitlist', filter: `venue_id=eq.${resolvedVenueId}` }, handleRealtimeDelta('commander_waitlist'))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_high_hands', filter: `venue_id=eq.${resolvedVenueId}` }, handleRealtimeDelta('commander_high_hands'))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_tournaments', filter: `venue_id=eq.${resolvedVenueId}` }, scheduleRealtimeRefresh);
      if (activeTournamentIdsKey) {
        ch = ch.on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'commander_tournament_entries', filter: `tournament_id=in.(${activeTournamentIdsKey})` },
          scheduleRealtimeRefresh
        );
      }
    }
    if (resolvedPageId) {
      ch = ch
        .on('postgres_changes', { event: '*', schema: 'public', table: 'club_games', filter: `page_id=eq.${resolvedPageId}` }, scheduleRealtimeRefresh)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'club_live_games', filter: `page_id=eq.${resolvedPageId}` }, scheduleRealtimeRefresh)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'club_game_seats' }, scheduleRealtimeRefresh);
    }
    if (resolvedClubId) {
      ch = ch.on('postgres_changes', { event: '*', schema: 'public', table: 'tables', filter: `club_id=eq.${resolvedClubId}` }, scheduleRealtimeRefresh);
    }
    ch.subscribe();

    return () => {
      if (realtimeDebounceRef.current) clearTimeout(realtimeDebounceRef.current);
      supabase.removeChannel(ch);
    };
  }, [resolvedVenueId, resolvedPageId, resolvedClubId, activeTournamentIdsKey, compact, triggerFloorRefresh, floorData]);

  const handleSignalInterest = async () => {
    if (!resolvedVenueId) return;
    if (!user) {
      setInterestNotice('Sign In To Request A Game Tonight.');
      return;
    }
    setInterestBusy(true);
    setInterestNotice('');
    try {
      const token = (await getFreshAccessToken()) || getAccessToken();
      if (!token) {
        setInterestNotice('Sign In To Request A Game Tonight.');
        return;
      }
      const res = await fetch('/api/social/pages/games', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          action: 'signal_interest',
          venue_id: resolvedVenueId,
          game_type: interestGame,
          stakes: interestStakes,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setInterestNotice(json?.error || 'Could Not Record Interest.');
      } else {
        setInterestNotice(
          `${json.interest_count} Player${json.interest_count === 1 ? '' : 's'} Interested In ${json.stakes} ${json.game_type}${json.ready_to_launch ? ' - Ready To Launch' : ''}`
        );
        triggerFloorRefresh();
      }
    } catch {
      setInterestNotice('Network Error Recording Interest.');
    } finally {
      setInterestBusy(false);
    }
  };

  // Load existing alert watch status when signed in
  useEffect(() => {
    if (!user || !venueDisplayName) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const token = (await getFreshAccessToken().catch(() => null)) || getAccessToken();
        if (!token || cancelled) return;
        const res = await fetch('/api/poker/venue-alerts', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        if (!res.ok || cancelled) return;
        const json = await res.json();
        const match = (json.alerts || []).find(
          (a) => String(a.venue_name || '').toLowerCase() === String(venueDisplayName).toLowerCase()
        );
        if (!cancelled && match) setWatchAlert({ id: match.id, active: true });
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, venueDisplayName]);

  // Opt-in privacy-safe friends playing here lookup when parent didn't pass friendsHere
  useEffect(() => {
    if (friendsHere !== null || !user || !resolvedVenueId) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const token = (await getFreshAccessToken().catch(() => null)) || getAccessToken();
        if (!token || cancelled) return;
        const res = await fetch(`/api/poker/checkins/whos-here?venue_id=${encodeURIComponent(resolvedVenueId)}`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        if (!res.ok || cancelled) return;
        const json = await res.json();
        if (!cancelled && json.success) setFetchedFriends(json);
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [friendsHere, user, resolvedVenueId]);

  const handleToggleWatchAlert = async () => {
    setWatchNotice('');
    const token = (await getFreshAccessToken().catch(() => null)) || getAccessToken();
    if (!token) {
      setWatchNotice('Sign In To Enable Seat-Open And Game-Launch Alerts.');
      return;
    }
    setWatchBusy(true);
    try {
      if (watchAlert?.active && watchAlert.id) {
        const res = await fetch('/api/poker/venue-alerts', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ id: watchAlert.id }),
        });
        if (res.ok) {
          setWatchAlert(null);
          setWatchNotice('Seat Alert Watch Removed.');
        }
      } else {
        const primaryGame = (summary.games_summary && summary.games_summary[0]?.label) || 'Any Cash Game';
        const res = await fetch('/api/poker/venue-alerts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            venue_name: venueDisplayName,
            game_type: primaryGame,
            alert_via: 'push',
          }),
        });
        const json = await res.json().catch(() => ({}));
        if (res.ok && json.alert?.id) {
          setWatchAlert({ id: json.alert.id, active: true });
          setWatchNotice('Watching This Room For Open Seats And Game Launches.');
        } else {
          setWatchNotice(json.error || 'Could Not Save Alert Preference.');
        }
      }
    } catch {
      setWatchNotice('Network Error Updating Alert Preference.');
    } finally {
      setWatchBusy(false);
    }
  };

  const handleRequestSeatChange = async (game) => {
    if (!resolvedVenueId) return;
    setSeatChangeNotice('');
    const token = (await getFreshAccessToken().catch(() => null)) || getAccessToken();
    if (!token) {
      setSeatChangeNotice('Sign In To Request A Seat Change.');
      return;
    }
    setSeatChangeBusy(true);
    try {
      const res = await fetch('/api/social/pages/games', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          action: 'request_seat_change',
          venue_id: resolvedVenueId,
          current_table: game?.table_number || 'Current Table',
          game_type: game?.game_type || 'NLH',
          stakes: game?.stakes || '',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        setSeatChangeNotice('Seat Change Request Sent To The Brush Stand.');
      } else {
        setSeatChangeNotice(json.error || 'Could Not Submit Seat Change Request.');
      }
    } catch {
      setSeatChangeNotice('Network Error Submitting Seat Change Request.');
    } finally {
      setSeatChangeBusy(false);
    }
  };

  const handleSyncBankroll = async (e) => {
    e.preventDefault();
    setBankrollNotice('');
    const token = (await getFreshAccessToken().catch(() => null)) || getAccessToken();
    if (!token) {
      setBankrollNotice('Sign In To Log Sessions To Your Bankroll Tracker.');
      return;
    }
    setBankrollBusy(true);
    try {
      const res = await fetch('/api/bankroll/import-commander-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          session_id: `floor-${resolvedVenueId || resolvedPageId}-${new Date().toISOString().slice(0, 13)}`,
          venue_id: resolvedVenueId || undefined,
          venue_name: venueDisplayName,
          category: 'poker_cash',
          stakes: bankrollStakes || '1/3',
          game_type: 'NLH',
          buy_in: Number(bankrollBuyIn) || 0,
          cash_out: Number(bankrollCashOut) || 0,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        setBankrollNotice(json.already_imported ? 'Session Already Logged In Bankroll Tracker.' : 'Session Logged To Your Bankroll Tracker.');
        setShowBankrollForm(false);
      } else {
        setBankrollNotice(json.error || 'Could Not Log Session To Bankroll.');
      }
    } catch {
      setBankrollNotice('Network Error Syncing Session To Bankroll.');
    } finally {
      setBankrollBusy(false);
    }
  };

  const tablesRunning = Number(summary.tables_running ?? games.filter((g) => g.status === 'running').length ?? 0);
  const totalSeated = Number(summary.total_seated ?? games.reduce((sum, g) => sum + Number(g.seated_count ?? g.current_players ?? 0), 0));
  const openSeats = Number(summary.open_seats ?? games.reduce((sum, g) => sum + Math.max(0, Number(g.max_seats || 9) - Number(g.seated_count ?? g.current_players ?? 0)), 0));
  const totalWaiting = Number(summary.total_waiting ?? waitlists.reduce((sum, w) => sum + Number(w.count || 0), 0));
  const checkins24h = Number(effectiveFloor?.checkins_24h ?? summary.checkins_24h ?? 0);
  const gamesSummary = Array.isArray(summary.games_summary) ? summary.games_summary : [];
  const roomOpen = effectiveFloor?.room_open === true || summary.room_open === true || tablesRunning > 0 || totalWaiting > 0;
  const hasVenue = Boolean(resolvedVenueId);
  const effectiveFriends = friendsHere || fetchedFriends;
  const friendsList = Array.isArray(effectiveFriends?.friends) ? effectiveFriends.friends : [];

  // ── COMPACT HERO MODE (above Posts / Tabs) ────────────────────────────────
  if (compact) {
    // Only hide compact hero if it's not a Commander venue AND has zero live/social games/waitlists/check-ins
    if (!loading && !hasVenue && tablesRunning === 0 && totalWaiting === 0 && games.length === 0 && checkins24h === 0 && friendsList.length === 0) {
      return null;
    }

    return (
      <div
        style={{
          background: 'linear-gradient(135deg, #0F172A 0%, #16233D 100%)',
          borderRadius: 12,
          border: tablesRunning > 0 ? '1px solid rgba(34, 197, 94, 0.45)' : '1px solid #334155',
          padding: 14,
          marginBottom: 14,
          color: '#F8FAFC',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
            marginBottom: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              style={{
                width: 9,
                height: 9,
                borderRadius: '50%',
                background: roomOpen ? '#22C55E' : '#64748B',
                boxShadow: roomOpen ? '0 0 8px rgba(34, 197, 94, 0.85)' : 'none',
                display: 'inline-block',
              }}
            />
            <span style={{ fontSize: 14, fontWeight: 800, color: '#F8FAFC' }}>
              {tablesRunning > 0 ? 'Live Poker Floor' : roomOpen ? 'Room Open - Lists Forming' : 'Live Floor Status'}
            </span>
            {activeTournaments.length > 0 && (
              <span
                style={{
                  padding: '2px 8px',
                  borderRadius: 999,
                  fontSize: 11,
                  fontWeight: 700,
                  background: 'rgba(34, 211, 238, 0.16)',
                  color: '#22D3EE',
                }}
              >
                {activeTournaments.length} Tournament{activeTournaments.length === 1 ? '' : 's'}
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {onOpenGamesTab && (
              <button
                type="button"
                onClick={onOpenGamesTab}
                style={{
                  padding: '6px 12px',
                  borderRadius: 8,
                  border: '1px solid #475569',
                  background: '#1E293B',
                  color: '#E2E8F0',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <Eye size={13} />
                Live Look
              </button>
            )}
            {onOpenWaitlistModal && (hasVenue || games.length > 0 || waitlists.length > 0) && (
              <button
                type="button"
                onClick={() => onOpenWaitlistModal(null)}
                style={{
                  padding: '6px 12px',
                  borderRadius: 8,
                  border: 'none',
                  background: '#1877F2',
                  color: '#FFFFFF',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <ListPlus size={13} />
                Put Name On List
              </button>
            )}
          </div>
        </div>

        {/* Compact KPI Strip */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(92px, 1fr))',
            gap: 8,
          }}
        >
          <div style={{ background: '#0B1324', border: '1px solid #334155', borderRadius: 8, padding: '8px 10px' }}>
            <div style={{ fontSize: 10, color: '#94A3B8', fontWeight: 600 }}>Tables Live</div>
            <div style={{ fontSize: 16, fontWeight: 800, color: tablesRunning > 0 ? '#34D399' : '#CBD5E1' }}>
              {loading ? '...' : tablesRunning}
            </div>
          </div>
          <div style={{ background: '#0B1324', border: '1px solid #334155', borderRadius: 8, padding: '8px 10px' }}>
            <div style={{ fontSize: 10, color: '#94A3B8', fontWeight: 600 }}>Players Seated</div>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#F8FAFC' }}>
              {loading ? '...' : totalSeated}
            </div>
          </div>
          <div style={{ background: '#0B1324', border: '1px solid #334155', borderRadius: 8, padding: '8px 10px' }}>
            <div style={{ fontSize: 10, color: '#94A3B8', fontWeight: 600 }}>Open Seats</div>
            <div style={{ fontSize: 16, fontWeight: 800, color: openSeats > 0 ? '#34D399' : '#CBD5E1' }}>
              {loading ? '...' : openSeats}
            </div>
          </div>
          <div style={{ background: '#0B1324', border: '1px solid #334155', borderRadius: 8, padding: '8px 10px' }}>
            <div style={{ fontSize: 10, color: '#94A3B8', fontWeight: 600 }}>On Waitlist</div>
            <div style={{ fontSize: 16, fontWeight: 800, color: totalWaiting > 0 ? '#22D3EE' : '#CBD5E1' }}>
              {loading ? '...' : totalWaiting}
            </div>
          </div>
          {checkins24h > 0 && (
            <div style={{ background: '#0B1324', border: '1px solid #334155', borderRadius: 8, padding: '8px 10px' }}>
              <div style={{ fontSize: 10, color: '#94A3B8', fontWeight: 600 }}>Checked In</div>
              <div style={{ fontSize: 16, fontWeight: 800, color: '#38BDF8' }}>{checkins24h}</div>
            </div>
          )}
        </div>

        {/* Live High Hand, Progressive Jackpot & Tournament Overlay Ticker */}
        <div style={{ marginTop: 10 }}>
          <LivePromoTickerBar
            highHandTicker={effectiveFloor?.high_hand_ticker || summary?.high_hand_ticker || null}
            tournaments={activeTournaments}
            progressiveJackpots={progressiveJackpots}
          />
        </div>

        {/* Player-Driven Interest List ("Request A Game Tonight") & Waitlist Fairness */}
        {resolvedVenueId && (
          <div
            data-testid="interest-signal-bar"
            style={{
              marginTop: 10,
              padding: '8px 10px',
              borderRadius: 8,
              background: '#0B1324',
              border: '1px solid #334155',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 11, fontWeight: 800, color: '#22D3EE' }}>Request A Game Tonight</span>
              <select
                aria-label="Requested Game Type"
                value={interestGame}
                onChange={(e) => setInterestGame(e.target.value)}
                style={{ padding: '4px 6px', borderRadius: 6, background: '#1E293B', border: '1px solid #334155', color: '#F8FAFC', fontSize: 11, fontWeight: 700 }}
              >
                <option value="PLO">PLO</option>
                <option value="NLH">NLH</option>
                <option value="MIXED">Mixed</option>
                <option value="BIGO">Big O</option>
              </select>
              <select
                aria-label="Requested Stakes"
                value={interestStakes}
                onChange={(e) => setInterestStakes(e.target.value)}
                style={{ padding: '4px 6px', borderRadius: 6, background: '#1E293B', border: '1px solid #334155', color: '#F8FAFC', fontSize: 11, fontWeight: 700 }}
              >
                <option value="1/2">$1/2</option>
                <option value="1/3">$1/3</option>
                <option value="2/5">$2/5</option>
                <option value="5/10">$5/10</option>
              </select>
              <button
                type="button"
                disabled={interestBusy}
                onClick={handleSignalInterest}
                style={{
                  padding: '4px 10px',
                  borderRadius: 6,
                  border: 'none',
                  background: '#1877F2',
                  color: '#FFFFFF',
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {interestBusy ? 'Saving...' : 'Signal Interest'}
              </button>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11, color: '#94A3B8' }}>
              {effectiveFloor?.waitlist_fairness && (
                <span>
                  Queue Transparency: {effectiveFloor.waitlist_fairness.checked_in_priority_pct}% Checked-In Priority
                </span>
              )}
              <a
                href={`/display/${encodeURIComponent(String(page?.slug || page?.canonical_slug || page?.id || resolvedVenueId))}`}
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: '#34D399', fontWeight: 700, textDecoration: 'none' }}
              >
                Wall TV Board
              </a>
            </div>
            {interestNotice && (
              <div style={{ width: '100%', fontSize: 11, color: '#34D399', fontWeight: 700 }}>
                {interestNotice}
              </div>
            )}
          </div>
        )}

        {/* Game/Stakes Pills + ETA + Friends Playing Here */}
        {(gamesSummary.length > 0 || friendsList.length > 0) && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10, alignItems: 'center' }}>
            {gamesSummary.slice(0, 6).map((gs) => {
              const eta = gs.estimated_wait_minutes ?? estimateWaitMinutes(gs.waitlist_count, gs.tables_running);
              return (
                <button
                  key={gs.key}
                  type="button"
                  onClick={() => onOpenWaitlistModal?.(gs)}
                  style={{
                    padding: '4px 9px',
                    borderRadius: 999,
                    border: '1px solid #334155',
                    background: '#1E293B',
                    color: '#E2E8F0',
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {gs.label}
                  {gs.tables_running > 0 ? ` · ${gs.tables_running}T` : ' · Forming'}
                  {gs.waitlist_count > 0 ? ` · ${gs.waitlist_count}W` : ''}
                  {eta > 0 ? ` · Est. ${eta}m Wait` : ''}
                </button>
              );
            })}
            {friendsList.length > 0 && (
              <span
                style={{
                  padding: '4px 9px',
                  borderRadius: 999,
                  background: 'rgba(16, 185, 129, 0.16)',
                  border: '1px solid rgba(16, 185, 129, 0.4)',
                  color: '#34D399',
                  fontSize: 11,
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <UserCheck size={12} />
                {friendsList.length} {friendsList.length === 1 ? 'Friend' : 'Friends'} Playing Here:{' '}
                {friendsList.slice(0, 3).map((f) => f.full_name || f.username || f.user_name).join(', ')}
              </span>
            )}
          </div>
        )}

        {/* Live Tables & Seated Player Faces Preview right on the main social feed */}
        {(games.length > 0 || activeTournaments.some((t) => Array.isArray(t.live_tables) && t.live_tables.length > 0)) && (
          <div style={{ marginTop: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
              <span style={{ fontSize: 11, fontWeight: 800, color: '#CBD5E1', textTransform: 'uppercase', letterSpacing: 0.6 }}>
                Live Tables &amp; Players Seated Now
              </span>
              <button
                type="button"
                onClick={() => setShowCompactTables((prev) => !prev)}
                style={{
                  padding: '3px 9px',
                  borderRadius: 999,
                  border: '1px solid #475569',
                  background: '#1E293B',
                  color: '#38BDF8',
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {showCompactTables ? 'Hide Table View' : 'Show Live Tables'}
              </button>
            </div>
            <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4 }}>
              {games.slice(0, 8).map((g) => {
                const seated = (g.seats || []).filter((s) => s && s.status !== 'waitlist');
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => (onOpenGamesTab ? onOpenGamesTab() : setShowCompactTables(true))}
                    style={{
                      minWidth: 170,
                      textAlign: 'left',
                      padding: '8px 10px',
                      borderRadius: 10,
                      border: '1px solid #334155',
                      background: '#0B1324',
                      color: '#F8FAFC',
                      cursor: 'pointer',
                      flexShrink: 0,
                    }}
                  >
                    <div style={{ fontSize: 12, fontWeight: 800, color: '#F8FAFC' }}>
                      {g.game_name || `${g.game_type || 'NLH'} ${g.stakes || ''}`}
                    </div>
                    <div style={{ fontSize: 11, color: '#94A3B8', marginTop: 2 }}>
                      {g.table_number || 'Table'} · {g.seated_count ?? seated.length}/{g.max_seats || 9} Seated
                    </div>
                    {seated.length > 0 && (
                      <div style={{ display: 'flex', alignItems: 'center', marginTop: 6 }}>
                        {seated.slice(0, 6).map((s, idx) => {
                          const seed = `${g.id}-s${s.seat_number || idx}-${s.player_name || ''}`;
                          return (
                            <img
                              key={s.id || idx}
                              src={resolveSocialPlayerAvatar(s.avatar_url, seed)}
                              alt={s.player_name || 'Player'}
                              title={s.player_name || 'Player'}
                              onError={(e) => {
                                const fb = fallbackSocialPlayerAvatar(seed);
                                if (e.currentTarget && !e.currentTarget.src.endsWith(fb)) e.currentTarget.src = fb;
                              }}
                              style={{
                                width: 24,
                                height: 24,
                                borderRadius: '50%',
                                objectFit: 'cover',
                                border: '1.5px solid #0B1324',
                                marginLeft: idx === 0 ? 0 : -6,
                                background: '#1E293B',
                              }}
                            />
                          );
                        })}
                        {seated.length > 6 && (
                          <span style={{ fontSize: 10, fontWeight: 700, color: '#94A3B8', marginLeft: 4 }}>
                            +{seated.length - 6}
                          </span>
                        )}
                      </div>
                    )}
                  </button>
                );
              })}
              {activeTournaments.flatMap((t) =>
                (t.live_tables || []).slice(0, 4).map((lt) => ({ tourney: t, table: lt }))
              ).map(({ tourney, table }) => {
                const seated = table.seats || [];
                return (
                  <button
                    key={table.id}
                    type="button"
                    onClick={() => (onOpenGamesTab ? onOpenGamesTab() : setShowCompactTables(true))}
                    style={{
                      minWidth: 185,
                      textAlign: 'left',
                      padding: '8px 10px',
                      borderRadius: 10,
                      border: '1px solid rgba(34, 211, 238, 0.45)',
                      background: '#0B1324',
                      color: '#F8FAFC',
                      cursor: 'pointer',
                      flexShrink: 0,
                    }}
                  >
                    <div style={{ fontSize: 12, fontWeight: 800, color: '#22D3EE', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {tourney.name}
                    </div>
                    <div style={{ fontSize: 11, color: '#94A3B8', marginTop: 2 }}>
                      {table.table_number} · {table.seated_count}/{table.max_seats} Seated
                    </div>
                    {seated.length > 0 && (
                      <div style={{ display: 'flex', alignItems: 'center', marginTop: 6 }}>
                        {seated.slice(0, 6).map((s, idx) => {
                          const seed = `${table.id}-s${s.seat_number || idx}-${s.player_name || ''}`;
                          return (
                            <img
                              key={s.id || idx}
                              src={resolveSocialPlayerAvatar(s.avatar_url, seed)}
                              alt={s.player_name || 'Player'}
                              title={s.current_chips ? `${s.player_name} (${formatChipStack(s.current_chips)} chips)` : (s.player_name || 'Player')}
                              onError={(e) => {
                                const fb = fallbackSocialPlayerAvatar(seed);
                                if (e.currentTarget && !e.currentTarget.src.endsWith(fb)) e.currentTarget.src = fb;
                              }}
                              style={{
                                width: 24,
                                height: 24,
                                borderRadius: '50%',
                                objectFit: 'cover',
                                border: '1.5px solid #0B1324',
                                marginLeft: idx === 0 ? 0 : -6,
                                background: '#1E293B',
                              }}
                            />
                          );
                        })}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
            {showCompactTables && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10 }}>
                {games.slice(0, 4).map((g) => (
                  <div key={`compact-oval-${g.id}`} style={{ borderRadius: 12, overflow: 'hidden', border: '1px solid #334155' }}>
                    <LivePokerTableOval
                      clubName={venueDisplayName}
                      clubLogoUrl={clubLogoUrl}
                      tableLabel={g.table_number || 'Table'}
                      gameLabel={g.game_type || g.game_name || 'NLH'}
                      stakesLabel={g.stakes || ''}
                      maxSeats={Number(g.max_seats || g.max_players || 9)}
                      seats={g.seats || []}
                      dealerName={g.dealer_name || null}
                      isTournament={false}
                    />
                  </div>
                ))}
                {activeTournaments.flatMap((t) =>
                  (t.live_tables || []).slice(0, 2).map((lt) => (
                    <div key={`compact-toval-${lt.id}`} style={{ borderRadius: 12, overflow: 'hidden', border: '1px solid rgba(34, 211, 238, 0.45)' }}>
                      <LivePokerTableOval
                        clubName={venueDisplayName}
                        clubLogoUrl={clubLogoUrl}
                        tableLabel={lt.table_number}
                        gameLabel={t.name || 'Tournament'}
                        tournamentSublabel={[
                          t.current_level ? `Level ${t.current_level}` : '',
                          t.players_remaining ? `${t.players_remaining} Left` : '',
                        ].filter(Boolean).join(' · ')}
                        maxSeats={Number(lt.max_seats || 9)}
                        seats={lt.seats || []}
                        dealerName={lt.dealer_name || null}
                        isTournament={true}
                      />
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}

        {/* One-Tap Watch Alert Toggle in Compact Mode */}
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 10 }}>
          {user ? (
            <button
              type="button"
              disabled={watchBusy}
              onClick={handleToggleWatchAlert}
              style={{
                padding: '5px 10px',
                borderRadius: 8,
                border: watchAlert?.active ? '1px solid #22C55E' : '1px solid #334155',
                background: watchAlert?.active ? 'rgba(34, 197, 94, 0.16)' : '#1E293B',
                color: watchAlert?.active ? '#34D399' : '#E2E8F0',
                fontSize: 11,
                fontWeight: 700,
                cursor: watchBusy ? 'default' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              {watchAlert?.active ? <BellOff size={12} /> : <Bell size={12} />}
              {watchAlert?.active ? 'Watching Seat Alerts' : 'Notify Me When A Seat Opens'}
            </button>
          ) : (
            <Link
              href="/auth/login"
              style={{
                padding: '5px 10px',
                borderRadius: 8,
                border: '1px solid #334155',
                background: '#1E293B',
                color: '#38BDF8',
                fontSize: 11,
                fontWeight: 700,
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <Bell size={12} />
              Sign In For Seat Open Alerts
            </Link>
          )}
          {watchNotice && (
            <span style={{ fontSize: 11, color: '#38BDF8', fontWeight: 600 }}>{watchNotice}</span>
          )}
        </div>
      </div>
    );
  }

  // ── FULL LIVE FLOOR MODE (Live Games Tab) ─────────────────────────────────
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Live Floor Header + KPI Strip */}
      <div
        style={{
          background: '#0F172A',
          borderRadius: 12,
          border: '1px solid #334155',
          padding: 16,
          color: '#F8FAFC',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
            marginBottom: 14,
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: '50%',
                  background: roomOpen ? '#22C55E' : '#64748B',
                  boxShadow: roomOpen ? '0 0 8px rgba(34, 197, 94, 0.85)' : 'none',
                }}
              />
              <h2 style={{ fontSize: 18, fontWeight: 800, color: '#F8FAFC', margin: 0 }}>
                Live Floor &amp; Live Look
              </h2>
            </div>
            <div style={{ fontSize: 12, color: '#94A3B8', marginTop: 2 }}>
              Real-Time Tables, Open Seats, Seated Players, And Waitlists
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            {user ? (
              <button
                type="button"
                disabled={watchBusy}
                onClick={handleToggleWatchAlert}
                style={{
                  padding: '8px 12px',
                  borderRadius: 8,
                  border: watchAlert?.active ? '1px solid #22C55E' : '1px solid #475569',
                  background: watchAlert?.active ? 'rgba(34, 197, 94, 0.16)' : '#1E293B',
                  color: watchAlert?.active ? '#34D399' : '#E2E8F0',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: watchBusy ? 'default' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                {watchAlert?.active ? <BellOff size={13} /> : <Bell size={13} />}
                {watchAlert?.active ? 'Watching Seat Alerts' : 'Notify Me When A Seat Opens'}
              </button>
            ) : (
              <Link
                href="/auth/login"
                style={{
                  padding: '8px 12px',
                  borderRadius: 8,
                  border: '1px solid #475569',
                  background: '#1E293B',
                  color: '#38BDF8',
                  fontSize: 12,
                  fontWeight: 700,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <Bell size={13} />
                Notify Me
              </Link>
            )}
            {user && hasVenue && (
              <button
                type="button"
                onClick={() => setShowBankrollForm((prev) => !prev)}
                style={{
                  padding: '8px 12px',
                  borderRadius: 8,
                  border: '1px solid #475569',
                  background: '#1E293B',
                  color: '#34D399',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <Wallet size={13} />
                Log To Bankroll
              </button>
            )}
            {(onRefresh || resolvedVenueId || resolvedPageId) && (
              <button
                type="button"
                onClick={triggerFloorRefresh}
                style={{
                  padding: '8px 12px',
                  borderRadius: 8,
                  border: '1px solid #475569',
                  background: '#1E293B',
                  color: '#E2E8F0',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <RefreshCw size={13} />
                Refresh
              </button>
            )}
            {onOpenWaitlistModal && (hasVenue || games.length > 0 || waitlists.length > 0) && (
              <button
                type="button"
                onClick={() => onOpenWaitlistModal(null)}
                style={{
                  padding: '8px 14px',
                  borderRadius: 8,
                  border: 'none',
                  background: '#1877F2',
                  color: '#FFFFFF',
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <ListPlus size={14} />
                Put Name On List
              </button>
            )}
          </div>
        </div>

        {(watchNotice || seatChangeNotice || bankrollNotice) && (
          <div style={{ marginBottom: 10, padding: '8px 12px', borderRadius: 8, background: 'rgba(56, 189, 248, 0.14)', border: '1px solid rgba(56, 189, 248, 0.35)', color: '#E2E8F0', fontSize: 12, fontWeight: 600 }}>
            {watchNotice || seatChangeNotice || bankrollNotice}
          </div>
        )}

        {showBankrollForm && user && hasVenue && (
          <form
            onSubmit={handleSyncBankroll}
            style={{
              marginBottom: 12,
              padding: 12,
              borderRadius: 10,
              background: '#1E293B',
              border: '1px solid #334155',
              display: 'flex',
              flexWrap: 'wrap',
              gap: 8,
              alignItems: 'flex-end',
            }}
          >
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11, color: '#94A3B8' }}>
              Stakes
              <input
                type="text"
                value={bankrollStakes}
                onChange={(e) => setBankrollStakes(e.target.value)}
                placeholder="1/3"
                style={{ width: 78, padding: '6px 8px', borderRadius: 6, border: '1px solid #475569', background: '#0F172A', color: '#F8FAFC', fontSize: 12 }}
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11, color: '#94A3B8' }}>
              Buy-In USD
              <input
                type="number"
                min="0"
                step="1"
                value={bankrollBuyIn}
                onChange={(e) => setBankrollBuyIn(e.target.value)}
                style={{ width: 92, padding: '6px 8px', borderRadius: 6, border: '1px solid #475569', background: '#0F172A', color: '#F8FAFC', fontSize: 12 }}
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11, color: '#94A3B8' }}>
              Cash-Out USD
              <input
                type="number"
                min="0"
                step="1"
                value={bankrollCashOut}
                onChange={(e) => setBankrollCashOut(e.target.value)}
                placeholder="0"
                style={{ width: 96, padding: '6px 8px', borderRadius: 6, border: '1px solid #475569', background: '#0F172A', color: '#F8FAFC', fontSize: 12 }}
              />
            </label>
            <button
              type="submit"
              disabled={bankrollBusy}
              style={{
                padding: '7px 14px',
                borderRadius: 8,
                border: 'none',
                background: '#16A34A',
                color: '#FFFFFF',
                fontSize: 12,
                fontWeight: 700,
                cursor: bankrollBusy ? 'default' : 'pointer',
              }}
            >
              {bankrollBusy ? 'Saving...' : 'Save Session'}
            </button>
          </form>
        )}

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(105px, 1fr))',
            gap: 8,
          }}
        >
          <div style={{ background: '#1E293B', border: '1px solid #334155', borderRadius: 10, padding: '10px 12px' }}>
            <div style={{ fontSize: 11, color: '#94A3B8', fontWeight: 600 }}>Tables Running</div>
            <div style={{ fontSize: 20, fontWeight: 800, color: tablesRunning > 0 ? '#34D399' : '#CBD5E1' }}>
              {tablesRunning}
            </div>
          </div>
          <div style={{ background: '#1E293B', border: '1px solid #334155', borderRadius: 10, padding: '10px 12px' }}>
            <div style={{ fontSize: 11, color: '#94A3B8', fontWeight: 600 }}>Players Seated</div>
            <div style={{ fontSize: 20, fontWeight: 800, color: '#F8FAFC' }}>{totalSeated}</div>
          </div>
          <div style={{ background: '#1E293B', border: '1px solid #334155', borderRadius: 10, padding: '10px 12px' }}>
            <div style={{ fontSize: 11, color: '#94A3B8', fontWeight: 600 }}>Open Seats</div>
            <div style={{ fontSize: 20, fontWeight: 800, color: openSeats > 0 ? '#34D399' : '#CBD5E1' }}>
              {openSeats}
            </div>
          </div>
          <div style={{ background: '#1E293B', border: '1px solid #334155', borderRadius: 10, padding: '10px 12px' }}>
            <div style={{ fontSize: 11, color: '#94A3B8', fontWeight: 600 }}>On Waitlist</div>
            <div style={{ fontSize: 20, fontWeight: 800, color: totalWaiting > 0 ? '#22D3EE' : '#CBD5E1' }}>
              {totalWaiting}
            </div>
          </div>
          <div style={{ background: '#1E293B', border: '1px solid #334155', borderRadius: 10, padding: '10px 12px' }}>
            <div style={{ fontSize: 11, color: '#94A3B8', fontWeight: 600 }}>Checked In Today</div>
            <div style={{ fontSize: 20, fontWeight: 800, color: '#38BDF8' }}>{checkins24h}</div>
          </div>
        </div>

        {/* Multi-Game One-Tap Waitlist Batch Join */}
        {!compact && resolvedVenueId && games.length >= 2 && (
          <div
            data-testid="multi-game-batch-join-bar"
            style={{
              marginTop: 12,
              padding: '10px 12px',
              borderRadius: 10,
              background: '#0F172A',
              border: '1px solid #334155',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <span style={{ fontSize: 12, fontWeight: 800, color: '#F8FAFC' }}>
                Multi-Game Quick Waitlist Join
              </span>
              {user ? (
                <button
                  type="button"
                  disabled={multiJoinBusy || multiSelectedKeys.length === 0}
                  onClick={async () => {
                    if (multiSelectedKeys.length === 0) return;
                    setMultiJoinBusy(true);
                    setMultiJoinNotice('');
                    try {
                      const token = (await getFreshAccessToken().catch(() => null)) || getAccessToken();
                      if (!token) {
                        setMultiJoinNotice('Please Sign In To Join Multiple Waitlists.');
                        return;
                      }
                      const payloadGames = multiSelectedKeys.map((k) => {
                        const [game_type, stakes] = k.split('|');
                        return { game_type, stakes };
                      });
                      const res = await fetch('/api/social/pages/games', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                        body: JSON.stringify({
                          action: 'multi_join',
                          venue_id: resolvedVenueId,
                          games: payloadGames,
                        }),
                      });
                      const json = await res.json().catch(() => ({}));
                      if (res.ok && json.success) {
                        setMultiJoinNotice(`Joined ${json.entries?.length || payloadGames.length} Waitlists! Check-In Window: ${json.call_in_window_minutes || 60}m.`);
                        setMultiSelectedKeys([]);
                        triggerFloorRefresh();
                      } else {
                        setMultiJoinNotice(json.error || 'Could Not Join Selected Lists.');
                      }
                    } finally {
                      setMultiJoinBusy(false);
                    }
                  }}
                  style={{
                    padding: '6px 12px',
                    borderRadius: 8,
                    border: 'none',
                    background: multiSelectedKeys.length > 0 ? '#1877F2' : '#334155',
                    color: '#FFFFFF',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: multiSelectedKeys.length > 0 ? 'pointer' : 'not-allowed',
                  }}
                >
                  {multiJoinBusy ? 'Joining...' : `Join ${multiSelectedKeys.length} Selected Lists`}
                </button>
              ) : (
                <Link href="/auth/login" style={{ fontSize: 12, fontWeight: 700, color: '#38BDF8', textDecoration: 'none' }}>
                  Sign In For Multi-List Join
                </Link>
              )}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {Array.from(
                new Map(
                  games
                    .filter((g) => g.game_type && g.stakes)
                    .map((g) => [`${String(g.game_type).toUpperCase()}|${String(g.stakes)}`, g])
                ).entries()
              ).slice(0, 8).map(([key, g]) => {
                const picked = multiSelectedKeys.includes(key);
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() =>
                      setMultiSelectedKeys((prev) =>
                        prev.includes(key) ? prev.filter((x) => x !== key) : prev.length < 5 ? [...prev, key] : prev
                      )
                    }
                    style={{
                      padding: '5px 10px',
                      borderRadius: 999,
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: 'pointer',
                      border: picked ? '1px solid #22D3EE' : '1px solid #334155',
                      background: picked ? 'rgba(34, 211, 238, 0.2)' : '#1E293B',
                      color: picked ? '#22D3EE' : '#CBD5E1',
                    }}
                  >
                    {picked ? '✓ ' : '+ '}
                    {g.stakes} {g.game_type}
                  </button>
                );
              })}
            </div>
            {multiJoinNotice && (
              <div style={{ fontSize: 12, color: '#34D399', fontWeight: 600 }}>{multiJoinNotice}</div>
            )}
          </div>
        )}

        <PlayerIcmCalculatorModal
          open={showIcmModal}
          onClose={() => setShowIcmModal(false)}
          tournament={icmTournament}
        />

        {/* Friends Here Now */}
        {friendsList.length > 0 && (
          <div
            style={{
              marginTop: 12,
              padding: '10px 12px',
              borderRadius: 10,
              background: 'rgba(16, 185, 129, 0.14)',
              border: '1px solid rgba(16, 185, 129, 0.35)',
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 8,
            }}
          >
            <span style={{ fontSize: 12, fontWeight: 800, color: '#34D399', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <MapPin size={13} />
              Friends Here Now:
            </span>
            {friendsList.map((f) => (
              <span
                key={f.user_id}
                style={{
                  padding: '3px 8px',
                  borderRadius: 999,
                  background: '#0F172A',
                  border: '1px solid rgba(16, 185, 129, 0.4)',
                  fontSize: 12,
                  fontWeight: 600,
                  color: '#F8FAFC',
                }}
              >
                {f.full_name || f.username || f.user_name}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* High Hands & Live Tournaments Strip */}
      {(highHands.length > 0 || activeTournaments.length > 0) && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
          {highHands.length > 0 && (
            <div style={{ background: '#0F172A', borderRadius: 12, border: '1px solid #334155', padding: 14, color: '#F8FAFC' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                <Flame size={15} color="#F97316" />
                <span style={{ fontSize: 14, fontWeight: 800, color: '#F8FAFC' }}>Active High Hands</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {highHands.slice(0, 3).map((hh) => (
                  <div
                    key={hh.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '7px 10px',
                      borderRadius: 8,
                      background: '#1E293B',
                      fontSize: 12,
                    }}
                  >
                    <div>
                      <span style={{ fontWeight: 700, color: '#F8FAFC' }}>{hh.hand_description || 'High Hand'}</span>
                      <span style={{ color: '#94A3B8' }}> · {hh.player_name}</span>
                    </div>
                    {hh.prize_amount != null && (
                      <span style={{ fontWeight: 800, color: '#34D399' }}>
                        ${Number(hh.prize_amount).toLocaleString()}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTournaments.length > 0 && (
            <div style={{ background: '#0F172A', borderRadius: 12, border: '1px solid #334155', padding: 14, color: '#F8FAFC' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Trophy size={15} color="#22D3EE" />
                  <span style={{ fontSize: 14, fontWeight: 800, color: '#F8FAFC' }}>Active Tournaments</span>
                </div>
                <button
                  type="button"
                  data-testid="open-free-icm-calculator"
                  onClick={() => {
                    setIcmTournament(activeTournaments[0] || null);
                    setShowIcmModal(true);
                  }}
                  style={{
                    padding: '4px 10px',
                    borderRadius: 999,
                    border: '1px solid #38BDF8',
                    background: 'rgba(56, 189, 248, 0.14)',
                    color: '#38BDF8',
                    fontSize: 11,
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  Free ICM Calculator
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {activeTournaments.slice(0, 3).map((t) => (
                  <div
                    key={t.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '7px 10px',
                      borderRadius: 8,
                      background: '#1E293B',
                      fontSize: 12,
                      gap: 8,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, color: '#F8FAFC', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {t.name}
                      </div>
                      <div style={{ color: '#94A3B8', fontSize: 11 }}>
                        ${Number(t.buyin_amount || 0).toLocaleString()}
                        {t.current_entries > 0 ? ` · ${t.current_entries} entries` : ''}
                      </div>
                    </div>
                    <span
                      style={{
                        padding: '2px 8px',
                        borderRadius: 999,
                        fontSize: 10,
                        fontWeight: 800,
                        textTransform: 'uppercase',
                        background: t.status === 'running' ? 'rgba(34, 197, 94, 0.18)' : 'rgba(34, 211, 238, 0.16)',
                        color: t.status === 'running' ? '#34D399' : '#22D3EE',
                        flexShrink: 0,
                      }}
                    >
                      {t.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Running Tables — Interactive "Live Look" Seat Maps */}
      <div
        style={{
          background: '#0F172A',
          borderRadius: 12,
          border: '1px solid #334155',
          padding: 16,
          color: '#F8FAFC',
        }}
      >
        <h3 style={{ fontSize: 16, fontWeight: 800, color: '#F8FAFC', margin: '0 0 12px' }}>
          Active Tables ({games.length})
        </h3>

        {loading ? (
          <div style={{ padding: 28, textAlign: 'center', color: '#94A3B8', fontSize: 13 }}>
            Loading Live Tables...
          </div>
        ) : games.length === 0 ? (
          <div style={{ padding: 28, textAlign: 'center', background: '#1E293B', borderRadius: 10, border: '1px solid #334155' }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: '#F8FAFC', marginBottom: 4 }}>
              No Cash Tables Running Right Now
            </div>
            <div style={{ fontSize: 13, color: '#94A3B8', marginBottom: hasVenue ? 12 : 0 }}>
              {waitlists.length > 0
                ? 'Players Are Forming Lists Below - Add Your Name To Help Start The Next Game!'
                : 'Check back soon or put your name on an interest list.'}
            </div>
            {hasVenue && onOpenWaitlistModal && (
              <button
                type="button"
                onClick={() => onOpenWaitlistModal(null)}
                style={{
                  padding: '8px 16px',
                  borderRadius: 8,
                  border: 'none',
                  background: '#1877F2',
                  color: '#FFFFFF',
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Put Name On List
              </button>
            )}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {games.map((g) => {
              const maxSeats = Number(g.max_seats || g.max_players || 9);
              const seatedCount = Number(g.seated_count ?? g.current_players ?? 0);
              const openCount = Math.max(0, maxSeats - seatedCount);
              const isCommander = g.source === 'commander';
              const isSocial = g.source === 'social';
              const isArena = g.source === 'club_arena';

              return (
                <div
                  key={g.id}
                  style={{
                    background: '#1E293B',
                    borderRadius: 12,
                    border: '1px solid #334155',
                    overflow: 'hidden',
                  }}
                >
                  {/* Table Top Bar */}
                  <div
                    style={{
                      padding: '12px 14px',
                      background: 'linear-gradient(135deg, #0D2922 0%, #102A3A 100%)',
                      borderBottom: '1px solid #334155',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: 8,
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 16, fontWeight: 800, color: '#F8FAFC' }}>
                          {g.game_name || `${g.game_type || 'NLH'} ${g.stakes || ''}`}
                        </span>
                        {g.table_number && (
                          <span
                            style={{
                              padding: '2px 8px',
                              borderRadius: 6,
                              background: '#0F172A',
                              border: '1px solid #334155',
                              color: '#CBD5E1',
                              fontSize: 11,
                              fontWeight: 700,
                            }}
                          >
                            {g.table_number}
                          </span>
                        )}
                        {g.is_must_move && (
                          <span
                            style={{
                              padding: '2px 8px',
                              borderRadius: 999,
                              background: 'rgba(34, 211, 238, 0.18)',
                              border: '1px solid rgba(34, 211, 238, 0.5)',
                              color: '#22D3EE',
                              fontSize: 10,
                              fontWeight: 800,
                              textTransform: 'uppercase',
                            }}
                          >
                            Must-Move
                          </span>
                        )}
                        {Array.isArray(g.rule_tags) && g.rule_tags.slice(0, 4).map((tagLabel) => (
                          <span
                            key={tagLabel}
                            style={{
                              padding: '2px 8px',
                              borderRadius: 999,
                              background: 'rgba(16, 185, 129, 0.15)',
                              border: '1px solid rgba(16, 185, 129, 0.4)',
                              color: '#34D399',
                              fontSize: 10,
                              fontWeight: 700,
                            }}
                          >
                            {tagLabel}
                          </span>
                        ))}
                      </div>
                      <div style={{ fontSize: 12, color: '#CBD5E1', marginTop: 3, display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                        <span>
                          {seatedCount}/{maxSeats} Seated
                          {openCount > 0 && <strong style={{ color: '#34D399' }}> · {openCount} Open</strong>}
                        </span>
                        <span style={{ color: '#22D3EE', fontWeight: 700 }}>
                          {g.waitlist_count || 0} Waiting
                        </span>
                        <span>
                          Dealer: <strong style={{ color: '#F8FAFC' }}>{g.dealer_name || 'No Dealer'}</strong>
                        </span>
                      </div>
                    </div>

                    <span
                      style={{
                        padding: '4px 10px',
                        borderRadius: 999,
                        fontSize: 11,
                        fontWeight: 800,
                        textTransform: 'uppercase',
                        background: g.status === 'running' ? 'rgba(34, 197, 94, 0.2)' : 'rgba(56, 189, 248, 0.2)',
                        color: g.status === 'running' ? '#34D399' : '#38BDF8',
                      }}
                    >
                      {g.status === 'running' ? 'Running' : 'Open'}
                    </span>
                  </div>

                  {/* Live Look Black-Rail Poker Table Oval — Faces/Avatars, Zero Cash Timers */}
                  {(!isArena || (Array.isArray(g.seats) && g.seats.length > 0)) && (
                    <LivePokerTableOval
                      clubName={venueDisplayName}
                      clubLogoUrl={clubLogoUrl}
                      tableLabel={g.table_number || 'Table'}
                      gameLabel={g.game_type || g.game_name || 'NLH'}
                      stakesLabel={g.stakes || ''}
                      maxSeats={maxSeats}
                      seats={g.seats || []}
                      dealerName={g.dealer_name || null}
                      isTournament={false}
                    />
                  )}

                  {/* Per-Table Action Bar */}
                  <div
                    style={{
                      padding: '10px 14px',
                      background: '#0F172A',
                      borderTop: '1px solid #334155',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: 8,
                    }}
                  >
                    <div style={{ fontSize: 12, color: '#94A3B8', display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <Users size={13} />
                        {seatedCount}/{maxSeats} Seated
                      </span>
                      {g.waitlist_count > 0 && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#22D3EE', fontWeight: 700 }}>
                          <Clock size={13} />
                          {g.waitlist_count} On Waitlist
                        </span>
                      )}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                      {isCommander && user && (
                        <button
                          type="button"
                          disabled={seatChangeBusy}
                          onClick={() => handleRequestSeatChange(g)}
                          style={{
                            padding: '7px 12px',
                            borderRadius: 8,
                            border: '1px solid #475569',
                            background: '#1E293B',
                            color: '#38BDF8',
                            fontSize: 12,
                            fontWeight: 700,
                            cursor: seatChangeBusy ? 'default' : 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                          }}
                        >
                          <ArrowLeftRight size={13} />
                          Request Seat Change
                        </button>
                      )}
                      {isSocial && user && isFollowing && openCount > 0 && onTakeSocialSeat && (
                        <button
                          type="button"
                          disabled={Boolean(seatActionBusy)}
                          onClick={() => onTakeSocialSeat(g.id)}
                          style={{
                            padding: '7px 14px',
                            borderRadius: 8,
                            border: 'none',
                            background: '#16A34A',
                            color: '#FFFFFF',
                            fontSize: 12,
                            fontWeight: 700,
                            cursor: seatActionBusy ? 'default' : 'pointer',
                            opacity: seatActionBusy?.gameId === g.id ? 0.65 : 1,
                          }}
                        >
                          {seatActionBusy?.gameId === g.id ? 'Reserving...' : 'Take Open Seat'}
                        </button>
                      )}
                      {!isArena && onOpenWaitlistModal && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenWaitlistModal({
                              game_type: g.game_type,
                              stakes: g.stakes,
                              game_id: isSocial ? g.id : null,
                              source: isCommander ? 'commander' : 'social',
                            })
                          }
                          style={{
                            padding: '7px 14px',
                            borderRadius: 8,
                            border: 'none',
                            background: '#1877F2',
                            color: '#FFFFFF',
                            fontSize: 12,
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                          }}
                        >
                          <ListPlus size={13} />
                          Put Name On List
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Live Tournament Tables — Black-Rail Ovals + Player Faces/Avatars + Live Chip Stacks */}
      {activeTournaments.some((t) => (Array.isArray(t.live_tables) && t.live_tables.length > 0) || (Array.isArray(t.unassigned_players) && t.unassigned_players.length > 0)) && (
        <div
          data-live-tournament-tables="true"
          style={{
            background: '#0F172A',
            borderRadius: 12,
            border: '1px solid #334155',
            padding: 16,
            color: '#F8FAFC',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
            <Trophy size={16} color="#22D3EE" />
            <h3 style={{ fontSize: 16, fontWeight: 800, color: '#F8FAFC', margin: 0 }}>
              Live Tournament Tables
            </h3>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {activeTournaments
              .filter((t) => (Array.isArray(t.live_tables) && t.live_tables.length > 0) || (Array.isArray(t.unassigned_players) && t.unassigned_players.length > 0))
              .map((tr) => {
                const subParts = [
                  tr.buyin_amount ? `$${Number(tr.buyin_amount).toLocaleString()} Buy-In` : '',
                  tr.current_level ? `Level ${tr.current_level}` : '',
                  tr.players_remaining ? `${tr.players_remaining} Remaining` : '',
                  tr.current_entries ? `${tr.current_entries} Entries` : '',
                ].filter(Boolean);
                const liveTables = Array.isArray(tr.live_tables) ? tr.live_tables : [];
                const unassigned = Array.isArray(tr.unassigned_players) ? tr.unassigned_players : [];
                return (
                  <div key={tr.id} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: 8,
                        paddingBottom: 6,
                        borderBottom: '1px solid #334155',
                      }}
                    >
                      <div>
                        <div style={{ fontSize: 15, fontWeight: 800, color: '#F8FAFC' }}>{tr.name}</div>
                        {subParts.length > 0 && (
                          <div style={{ fontSize: 12, color: '#94A3B8', marginTop: 2 }}>{subParts.join(' · ')}</div>
                        )}
                      </div>
                      <span
                        style={{
                          padding: '3px 10px',
                          borderRadius: 999,
                          fontSize: 11,
                          fontWeight: 800,
                          textTransform: 'uppercase',
                          background: tr.status === 'running' ? 'rgba(34, 197, 94, 0.2)' : 'rgba(34, 211, 238, 0.16)',
                          color: tr.status === 'running' ? '#34D399' : '#22D3EE',
                        }}
                      >
                        {tr.status}
                      </span>
                    </div>

                    {liveTables.map((lt) => (
                      <div
                        key={lt.id}
                        style={{
                          background: '#1E293B',
                          borderRadius: 12,
                          border: '1px solid #334155',
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            padding: '10px 14px',
                            background: '#0B1324',
                            borderBottom: '1px solid #334155',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            flexWrap: 'wrap',
                            gap: 8,
                          }}
                        >
                          <div style={{ fontSize: 14, fontWeight: 800, color: '#F8FAFC' }}>
                            {lt.table_number} · {lt.seated_count}/{lt.max_seats} Seated
                          </div>
                          {lt.dealer_name && (
                            <div style={{ fontSize: 12, color: '#CBD5E1' }}>
                              Dealer: <strong style={{ color: '#F8FAFC' }}>{lt.dealer_name}</strong>
                            </div>
                          )}
                        </div>
                        <LivePokerTableOval
                          clubName={venueDisplayName}
                          clubLogoUrl={clubLogoUrl}
                          tableLabel={lt.table_number}
                          gameLabel={tr.name || 'Tournament'}
                          tournamentSublabel={[
                            tr.current_level ? `Level ${tr.current_level}` : '',
                            tr.players_remaining ? `${tr.players_remaining} Left` : '',
                          ].filter(Boolean).join(' · ')}
                          maxSeats={Number(lt.max_seats || 9)}
                          seats={lt.seats || []}
                          dealerName={lt.dealer_name || null}
                          isTournament={true}
                        />
                      </div>
                    ))}

                    {liveTables.length === 0 && unassigned.length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                        {unassigned.map((p, idx) => {
                          const seed = `${tr.id}-u${idx}-${p.player_name || ''}`;
                          const chips = formatChipStack(p.current_chips);
                          return (
                            <div
                              key={p.id || idx}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 8,
                                padding: '6px 10px',
                                borderRadius: 10,
                                background: '#1E293B',
                                border: '1px solid #334155',
                              }}
                            >
                              <img
                                src={resolveSocialPlayerAvatar(p.avatar_url, seed)}
                                alt={p.player_name}
                                onError={(e) => {
                                  const fb = fallbackSocialPlayerAvatar(seed);
                                  if (e.currentTarget && !e.currentTarget.src.endsWith(fb)) e.currentTarget.src = fb;
                                }}
                                style={{ width: 26, height: 26, borderRadius: '50%', objectFit: 'cover' }}
                              />
                              <div>
                                <div style={{ fontSize: 12, fontWeight: 700, color: '#F8FAFC' }}>{p.player_name}</div>
                                {chips && (
                                  <div style={{ fontSize: 11, fontWeight: 800, color: '#34D399' }}>{chips} Chips</div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* Full Waitlists Panel (Running + Forming Games) */}
      {waitlists.length > 0 && (
        <div
          style={{
            background: '#0F172A',
            borderRadius: 12,
            border: '1px solid #334155',
            padding: 16,
            color: '#F8FAFC',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
            <h3 style={{ fontSize: 16, fontWeight: 800, color: '#F8FAFC', margin: 0 }}>
              Live Waitlists ({totalWaiting} Waiting)
            </h3>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 10 }}>
            {waitlists.map((wl) => (
              <div
                key={wl.key}
                style={{
                  background: '#1E293B',
                  border: '1px solid #334155',
                  borderRadius: 10,
                  padding: 12,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 800, color: '#F8FAFC' }}>{wl.label}</div>
                    <div style={{ fontSize: 11, color: '#94A3B8' }}>
                      {wl.forming
                        ? 'Forming List (0 Tables Running)'
                        : `${wl.tables_running} Table${wl.tables_running === 1 ? '' : 's'} Running`}
                    </div>
                  </div>
                  <span
                    style={{
                      padding: '3px 8px',
                      borderRadius: 999,
                      fontSize: 11,
                      fontWeight: 800,
                      background: 'rgba(34, 211, 238, 0.16)',
                      color: '#22D3EE',
                    }}
                  >
                    {wl.count} Waiting
                    {(() => {
                      const eta = wl.estimated_wait_minutes ?? estimateWaitMinutes(wl.count, wl.tables_running);
                      return eta > 0 ? ` · Est. ${eta}m Wait` : '';
                    })()}
                  </span>
                </div>

                {/* Visible redacted "First L." queue chips */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {(wl.players || []).map((pl, idx) => (
                    <span
                      key={pl.id || `${wl.key}-${idx}`}
                      style={{
                        padding: '3px 8px',
                        borderRadius: 7,
                        fontSize: 12,
                        fontWeight: 600,
                        background: pl.status === 'called' ? 'rgba(16, 185, 129, 0.18)' : '#0F172A',
                        border: `1px solid ${pl.status === 'called' ? 'rgba(16, 185, 129, 0.45)' : '#334155'}`,
                        color: pl.status === 'called' ? '#34D399' : '#E2E8F0',
                      }}
                    >
                      #{idx + 1} {pl.player_name}
                      {pl.status === 'called' ? ' · CALLED' : ''}
                    </span>
                  ))}
                </div>

                {onOpenWaitlistModal && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenWaitlistModal({
                        game_type: wl.game_type,
                        stakes: wl.stakes,
                        game_id: wl.game_id || null,
                        source: wl.source || 'commander',
                      })
                    }
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      borderRadius: 8,
                      border: 'none',
                      background: '#1877F2',
                      color: '#FFFFFF',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 5,
                    }}
                  >
                    <ListPlus size={13} />
                    Put Name On List
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Opted-In Membership Plans & Earned Venue Rewards (Commander Public Offerings) */}
      {!compact && venueOfferings && resolvedVenueId && (() => {
        const publishedPlans = venueOfferings.membership_plans_published === true && Array.isArray(venueOfferings.membership_plans)
          ? venueOfferings.membership_plans
          : [];
        const publishedRewards = venueOfferings.earned_rewards_published === true && venueOfferings.earned_rewards && Array.isArray(venueOfferings.earned_rewards.tiers) && venueOfferings.earned_rewards.tiers.length > 0
          ? venueOfferings.earned_rewards
          : null;
        if (publishedPlans.length === 0 && !publishedRewards) return null;

        const formatPlanPrice = (plan) => {
          if (Number(plan?.price_monthly) > 0) return `$${Number(plan.price_monthly)} / Month`;
          if (Number(plan?.price_daily) > 0) return `$${Number(plan.price_daily)} / Day`;
          if (Number(plan?.price_weekly) > 0) return `$${Number(plan.price_weekly)} / Week`;
          if (Number(plan?.price_yearly) > 0) return `$${Number(plan.price_yearly)} / Year`;
          return 'Ask Desk';
        };
        const safeTierAccent = (raw) => {
          const s = String(raw || '').trim();
          return /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(s) ? s : '#1054AE';
        };
        const cadenceLabels = {
          never: 'Lifetime Status',
          monthly: 'Resets Monthly',
          quarterly: 'Resets Quarterly',
          yearly: 'Resets Yearly',
        };
        const rewardsHref = `/commander/rewards/${encodeURIComponent(String(resolvedVenueId))}`;

        return (
          <div
            data-testid="commander-venue-offerings-panel"
            style={{
              marginTop: 14,
              background: '#0F172A',
              border: '1px solid #334155',
              borderRadius: 12,
              padding: 14,
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Trophy size={16} color="#86DAFF" />
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: '#F8FAFC' }}>
                  Memberships &amp; Earned Rewards
                </h3>
              </div>
              <a
                href={rewardsHref}
                data-testid="check-my-rewards-cta"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '7px 12px',
                  borderRadius: 8,
                  background: '#1054AE',
                  border: '1px solid #1877F2',
                  color: '#FFFFFF',
                  fontSize: 12,
                  fontWeight: 700,
                  textDecoration: 'none',
                }}
              >
                <Wallet size={13} />
                Check My Rewards
              </a>
            </div>

            {publishedPlans.length > 0 && (
              <div data-testid="commander-venue-membership-plans">
                <div style={{ fontSize: 12, fontWeight: 700, color: '#CBD5E1', marginBottom: 8 }}>
                  Membership Plans
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 10 }}>
                  {publishedPlans.map((plan, idx) => {
                    const perks = [];
                    if (Number(plan.comp_multiplier) > 1) perks.push(`${Number(plan.comp_multiplier)}x Comps`);
                    if (Number(plan.seat_fee_discount_pct) > 0) perks.push(`${Number(plan.seat_fee_discount_pct)}% Off Seat Fees`);
                    if (Number(plan.tournament_discount_pct) > 0) perks.push(`${Number(plan.tournament_discount_pct)}% Off Tournaments`);
                    if (plan.priority_waitlist) perks.push('Priority Waitlist');
                    if (plan.free_parking) perks.push('Free Parking');
                    if (Number(plan.guest_passes_per_month) > 0) {
                      perks.push(`${Number(plan.guest_passes_per_month)} Guest Pass${Number(plan.guest_passes_per_month) === 1 ? '' : 'es'}/Mo`);
                    }
                    return (
                      <div
                        key={plan.tier || plan.name || idx}
                        style={{
                          background: '#1E293B',
                          border: '1px solid #334155',
                          borderRadius: 10,
                          padding: 12,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 6,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
                          <span style={{ fontSize: 14, fontWeight: 800, color: '#F8FAFC' }}>{plan.name || plan.tier}</span>
                          <span style={{ fontSize: 13, fontWeight: 700, color: '#86DAFF' }}>{formatPlanPrice(plan)}</span>
                        </div>
                        {plan.description ? (
                          <div style={{ fontSize: 12, color: '#94A3B8', lineHeight: 1.4 }}>{plan.description}</div>
                        ) : null}
                        {perks.length > 0 && (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 2 }}>
                            {perks.slice(0, 4).map((perk) => (
                              <span
                                key={perk}
                                style={{
                                  padding: '2px 7px',
                                  borderRadius: 6,
                                  fontSize: 11,
                                  fontWeight: 600,
                                  background: '#0F172A',
                                  border: '1px solid #334155',
                                  color: '#E2E8F0',
                                }}
                              >
                                {perk}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {publishedRewards && (
              <div data-testid="commander-venue-earned-rewards">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#CBD5E1' }}>
                    {publishedRewards.program_name || 'Earned Venue Rewards'}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, fontSize: 11, color: '#94A3B8' }}>
                    {Number(publishedRewards.points_per_hour) > 0 && (
                      <span>{Number(publishedRewards.points_per_hour)} Pts/Hr</span>
                    )}
                    {Number(publishedRewards.points_per_tournament) > 0 && (
                      <span>{Number(publishedRewards.points_per_tournament)} Pts/Tournament</span>
                    )}
                    {Number(publishedRewards.promo_multiplier) > 1 && (
                      <span style={{ color: '#86DAFF', fontWeight: 700 }}>
                        {Number(publishedRewards.promo_multiplier)}x {publishedRewards.promo_multiplier_label || 'Active Promo'}
                      </span>
                    )}
                    <span>{cadenceLabels[publishedRewards.reset_cadence] || 'Lifetime Status'}</span>
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 8 }}>
                  {publishedRewards.tiers.map((tier, idx) => (
                    <div
                      key={tier.tier || tier.label || idx}
                      style={{
                        background: '#1E293B',
                        border: `1px solid ${safeTierAccent(tier.color)}`,
                        borderRadius: 10,
                        padding: 10,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4,
                      }}
                    >
                      <div style={{ fontSize: 13, fontWeight: 800, color: '#F8FAFC' }}>{tier.label || tier.tier}</div>
                      <div style={{ fontSize: 11, fontWeight: 700, color: '#86DAFF' }}>
                        {Number(tier.points) > 0 ? `${Number(tier.points)} Points` : 'Starting Tier'}
                      </div>
                      {tier.perk ? (
                        <div style={{ fontSize: 11, color: '#CBD5E1', lineHeight: 1.35 }}>{tier.perk}</div>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })()}
    </div>
  );
}
