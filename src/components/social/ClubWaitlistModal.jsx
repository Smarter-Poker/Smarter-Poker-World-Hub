/**
 * ClubWaitlistModal — Real-time live waitlist modal usable from any club card or club page.
 *
 * - Displays all running games AND forming waitlists with live counts and redacted "First L." queues.
 * - Executes REAL backend writes only (zero fake local success):
 *     * Commander venues: POST /api/commander/waitlist/public-join (Bearer JWT) & DELETE /api/commander/waitlist/[id]
 *     * Social-native clubs: POST /api/social/pages/games (action=join_waitlist / leave)
 * - Signed-out users see the full live queues + 1-click Sign In redirect back to the club page.
 * - Subscribes to Supabase Realtime while open so queue updates appear live.
 */
import React, { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { X, Users, Clock, CheckCircle2, AlertCircle, LogIn, ExternalLink, RefreshCw, Plus, Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { getAccessToken, getFreshAccessToken, useAuthUser } from '../../lib/authUtils';

function normalizeKey(gameType, stakes) {
  const g = String(gameType || 'NLH').trim().toUpperCase().replace(/^NLHE$/, 'NLH');
  const s = String(stakes || '').trim().replace(/^\$/, '').replace(/\s+/g, '');
  return `${g}::${s}`;
}

function formatStakesLabel(gameType, stakes) {
  const g = String(gameType || 'NLH').trim().toUpperCase();
  const s = String(stakes || '').trim();
  if (!s) return g;
  return `${g} ${s.startsWith('$') ? s : `$${s}`}`;
}

export default function ClubWaitlistModal({
  isOpen,
  onClose,
  club,
  initialGame = null,
  floorData = null,
  onUpdated = null,
}) {
  const router = useRouter();
  const { user } = useAuthUser();
  const [floor, setFloor] = useState(floorData || null);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState(null);
  const [feedback, setFeedback] = useState(null); // { type: 'success' | 'error', text: string }
  const [joinedEntries, setJoinedEntries] = useState({}); // key -> { entryId, position, source, gameId }
  const [customGameType, setCustomGameType] = useState('NLH');
  const [customStakes, setCustomStakes] = useState('1/3');
  const debounceRef = useRef(null);

  const pageId = club?.id || club?.page_id || null;
  const pageSlug = club?.slug || pageId;
  const venueId = club?.linked_venue_id || floor?.venue_id || club?.live_summary?.venue_id || null;
  const clubHref = pageSlug ? `/hub/social-pages/${pageSlug}?tab=games` : null;

  const fetchLiveFloor = useCallback(async () => {
    if (!pageId && !venueId) return;
    setLoading((prev) => (floor ? prev : true));
    try {
      const url = pageId
        ? `/api/social/pages/games?page_id=${encodeURIComponent(pageId)}`
        : `/api/public/venue/${encodeURIComponent(venueId)}`;
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) return;
      const json = await res.json();
      if (!json.success) return;
      if (pageId) {
        setFloor({
          games: json.data || [],
          waitlists: json.waitlists || [],
          summary: json.summary || null,
          source: json.source || null,
          venue_id: json.venue_id || venueId || null,
          room_open: json.room_open === true,
        });
      } else {
        const d = json.data || {};
        setFloor({
          games: d.live_games || [],
          waitlists: d.waitlists || [],
          summary: d.live_summary || null,
          source: d.venue?.commander_enabled ? 'commander' : null,
          venue_id: d.venue?.linked_venue_id || d.venue?.id || venueId,
          room_open: d.room_open === true,
        });
      }
    } catch (err) {
      console.warn('[ClubWaitlistModal] live floor fetch failed:', err?.message || err);
    } finally {
      setLoading(false);
    }
  }, [pageId, venueId]);

  useEffect(() => {
    if (floorData) setFloor(floorData);
  }, [floorData]);

  useEffect(() => {
    if (!isOpen) return;
    setFeedback(null);
    fetchLiveFloor();
  }, [isOpen, fetchLiveFloor]);

  // Escape key closes modal
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  // Supabase Realtime updates while modal is open
  useEffect(() => {
    if (!isOpen || (!pageId && !venueId)) return;
    const scheduleRefresh = () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        fetchLiveFloor();
      }, 600);
    };

    const channelName = `club-waitlist-modal:${pageId || venueId}`;
    let ch = supabase.channel(channelName);
    if (venueId) {
      ch = ch
        .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_waitlist', filter: `venue_id=eq.${venueId}` }, scheduleRefresh)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_tables', filter: `venue_id=eq.${venueId}` }, scheduleRefresh)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_table_sessions', filter: `venue_id=eq.${venueId}` }, scheduleRefresh);
    }
    if (pageId) {
      ch = ch
        .on('postgres_changes', { event: '*', schema: 'public', table: 'club_live_games', filter: `page_id=eq.${pageId}` }, scheduleRefresh)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'club_game_seats' }, scheduleRefresh);
    }
    ch.subscribe();

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      supabase.removeChannel(ch);
    };
  }, [isOpen, pageId, venueId, fetchLiveFloor]);

  if (!isOpen || !club) return null;

  // Build unified list of joinable games (running tables + standalone forming waitlists)
  const optionMap = new Map();

  for (const g of floor?.games || []) {
    if (g.source === 'club_arena') continue;
    const isSocial = g.source === 'social';
    const key = isSocial ? `social::${g.id}` : normalizeKey(g.game_type, g.stakes);
    if (!optionMap.has(key)) {
      optionMap.set(key, {
        key,
        source: isSocial ? 'social' : 'commander',
        game_id: isSocial ? g.id : null,
        game_type: String(g.game_type || 'NLH').toUpperCase(),
        stakes: String(g.stakes || ''),
        label: g.game_name || formatStakesLabel(g.game_type, g.stakes),
        tables_running: 0,
        seated_count: 0,
        max_seats: 0,
        open_seats: 0,
        waitlist_count: 0,
        players: [],
      });
    }
    const entry = optionMap.get(key);
    entry.tables_running += g.status === 'running' ? 1 : 0;
    entry.seated_count += Number(g.seated_count ?? g.current_players ?? 0);
    entry.max_seats += Number(g.max_seats ?? g.max_players ?? 9);
    entry.open_seats = Math.max(0, entry.max_seats - entry.seated_count);
    if (Array.isArray(g.waitlist_players) && g.waitlist_players.length > entry.players.length) {
      entry.players = g.waitlist_players;
      entry.waitlist_count = g.waitlist_players.length;
    } else if ((g.waitlist_count || 0) > entry.waitlist_count) {
      entry.waitlist_count = g.waitlist_count;
    }
  }

  for (const wl of floor?.waitlists || []) {
    const isSocial = wl.source === 'social';
    const key = isSocial && wl.game_id ? `social::${wl.game_id}` : normalizeKey(wl.game_type, wl.stakes);
    if (!optionMap.has(key)) {
      optionMap.set(key, {
        key,
        source: isSocial ? 'social' : 'commander',
        game_id: wl.game_id || null,
        game_type: String(wl.game_type || 'NLH').toUpperCase(),
        stakes: String(wl.stakes || ''),
        label: wl.label || formatStakesLabel(wl.game_type, wl.stakes),
        tables_running: Number(wl.tables_running || 0),
        seated_count: 0,
        max_seats: 0,
        open_seats: 0,
        waitlist_count: Number(wl.count || wl.players?.length || 0),
        players: wl.players || [],
      });
    } else {
      const entry = optionMap.get(key);
      if (Array.isArray(wl.players) && wl.players.length > 0) {
        entry.players = wl.players;
        entry.waitlist_count = wl.players.length;
      } else {
        entry.waitlist_count = Math.max(entry.waitlist_count, Number(wl.count || 0));
      }
    }
  }

  const initialKey = initialGame
    ? initialGame.source === 'social' && initialGame.game_id
      ? `social::${initialGame.game_id}`
      : normalizeKey(initialGame.game_type, initialGame.stakes)
    : null;

  const gameOptions = Array.from(optionMap.values()).sort((a, b) => {
    if (initialKey) {
      if (a.key === initialKey) return -1;
      if (b.key === initialKey) return 1;
    }
    if (b.tables_running !== a.tables_running) return b.tables_running - a.tables_running;
    if (b.waitlist_count !== a.waitlist_count) return b.waitlist_count - a.waitlist_count;
    return a.label.localeCompare(b.label);
  });

  const resolvedVenueId = venueId ? parseInt(String(venueId), 10) : null;
  const hasCommanderVenue = Number.isFinite(resolvedVenueId) && resolvedVenueId > 0;
  const redirectTarget = clubHref || (typeof window !== 'undefined' ? window.location.pathname + window.location.search : '/hub/social-media');

  const resolveBearerToken = async () => {
    try {
      const fresh = await getFreshAccessToken();
      if (fresh) return fresh;
    } catch {
      /* fallback */
    }
    return getAccessToken();
  };

  const handleJoinCommander = async (gameType, stakes, optionKey) => {
    const token = await resolveBearerToken();
    if (!token) {
      router.push(`/auth/login?redirect=${encodeURIComponent(redirectTarget)}`);
      return;
    }
    setBusyKey(optionKey);
    setFeedback(null);
    try {
      const res = await fetch('/api/commander/waitlist/public-join', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          venue_id: resolvedVenueId,
          game_type: gameType,
          stakes,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        const pos = json.data?.position;
        const entryId = json.data?.id || null;
        setJoinedEntries((prev) => ({
          ...prev,
          [optionKey]: { entryId, position: pos, source: 'commander' },
        }));
        setFeedback({
          type: 'success',
          text: pos != null
            ? `You are #${pos} on the ${formatStakesLabel(gameType, stakes)} waitlist.`
            : `Added to the ${formatStakesLabel(gameType, stakes)} waitlist.`,
        });
        await fetchLiveFloor();
        onUpdated?.();
      } else if (json?.error?.code === 'ALREADY_ON_WAITLIST') {
        setFeedback({
          type: 'error',
          text: `You are already on the ${formatStakesLabel(gameType, stakes)} waitlist.`,
        });
      } else {
        setFeedback({
          type: 'error',
          text: json?.error?.message || json?.error || `Could not join waitlist (${res.status}).`,
        });
      }
    } catch (err) {
      setFeedback({ type: 'error', text: 'Network error while joining waitlist. Please try again.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handleLeaveCommander = async (optionKey, entryId) => {
    if (!entryId) return;
    const token = await resolveBearerToken();
    if (!token) return;
    setBusyKey(optionKey);
    setFeedback(null);
    try {
      const res = await fetch(`/api/commander/waitlist/${encodeURIComponent(entryId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        setJoinedEntries((prev) => {
          const next = { ...prev };
          delete next[optionKey];
          return next;
        });
        setFeedback({ type: 'success', text: 'Removed from the waitlist.' });
        await fetchLiveFloor();
        onUpdated?.();
      } else {
        setFeedback({ type: 'error', text: json?.error?.message || json?.error || 'Could not leave waitlist.' });
      }
    } catch {
      setFeedback({ type: 'error', text: 'Network error while leaving waitlist.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handleJoinSocial = async (opt, autoFollowRetry = false) => {
    const token = await resolveBearerToken();
    if (!token) {
      router.push(`/auth/login?redirect=${encodeURIComponent(redirectTarget)}`);
      return;
    }
    setBusyKey(opt.key);
    setFeedback(null);
    const playerName =
      user?.user_metadata?.display_name ||
      user?.user_metadata?.username ||
      user?.user_metadata?.poker_alias ||
      user?.name ||
      'Player';

    try {
      const res = await fetch('/api/social/pages/games', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'join_waitlist',
          game_id: opt.game_id,
          player_name: playerName,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        setJoinedEntries((prev) => ({
          ...prev,
          [opt.key]: { entryId: json.data?.id || null, position: json.position, source: 'social', gameId: opt.game_id },
        }));
        setFeedback({
          type: 'success',
          text: json.position != null
            ? `You are #${json.position} on the ${opt.label} waitlist.`
            : `Added to the ${opt.label} waitlist.`,
        });
        await fetchLiveFloor();
        onUpdated?.();
      } else if (json.code === 'NOT_FOLLOWING' && !autoFollowRetry && pageId) {
        // Follow the club page first, then retry only if immediately approved
        const followRes = await fetch('/api/social/pages/follow', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ page_id: pageId, action: 'follow' }),
        });
        const followJson = await followRes.json().catch(() => ({}));
        if (followRes.ok && followJson.success && followJson.status !== 'pending') {
          setBusyKey(null);
          return handleJoinSocial(opt, true);
        }
        setFeedback({
          type: 'error',
          text: followJson.status === 'pending'
            ? 'Follow Request Sent - Once Approved By The Host, You Can Join The List.'
            : (followJson.error || 'Follow this club first to join its waitlist.'),
        });
      } else {
        setFeedback({ type: 'error', text: json.error || `Could not join waitlist (${res.status}).` });
      }
    } catch {
      setFeedback({ type: 'error', text: 'Network error while joining waitlist.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handleLeaveSocial = async (opt, entryId) => {
    const token = await resolveBearerToken();
    if (!token) return;
    setBusyKey(opt.key);
    setFeedback(null);
    try {
      const res = await fetch('/api/social/pages/games', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'leave',
          game_id: opt.game_id,
          seat_id: entryId || undefined,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        setJoinedEntries((prev) => {
          const next = { ...prev };
          delete next[opt.key];
          return next;
        });
        setFeedback({ type: 'success', text: 'Removed from the waitlist.' });
        await fetchLiveFloor();
        onUpdated?.();
      } else {
        setFeedback({ type: 'error', text: json.error || 'Could not leave waitlist.' });
      }
    } catch {
      setFeedback({ type: 'error', text: 'Network error while leaving waitlist.' });
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Waitlist for ${club.name || 'Club'}`}
      data-sp-skip-a11y="backdrop: click dismisses, Escape is the keyboard path"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(2, 6, 23, 0.82)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 540,
          maxHeight: '88vh',
          display: 'flex',
          flexDirection: 'column',
          background: '#0F172A',
          border: '1px solid #334155',
          borderRadius: 16,
          overflow: 'hidden',
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.65)',
          color: '#F8FAFC',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '14px 18px',
            background: 'linear-gradient(135deg, #0B1324 0%, #16233D 100%)',
            borderBottom: '1px solid #334155',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            {club.avatar_url ? (
              <img
                src={club.avatar_url}
                alt={club.name || 'Club'}
                style={{ width: 40, height: 40, borderRadius: 10, objectFit: 'cover', border: '1px solid #475569', flexShrink: 0 }}
              />
            ) : (
              <div
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 10,
                  background: '#1877F2',
                  color: '#FFFFFF',
                  fontWeight: 800,
                  fontSize: 16,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                {(club.name || 'C')[0].toUpperCase()}
              </div>
            )}
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 16, fontWeight: 800, color: '#F8FAFC', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {club.name || 'Poker Club'}
              </div>
              <div style={{ fontSize: 12, color: '#94A3B8', display: 'flex', alignItems: 'center', gap: 8 }}>
                <span>Live Waitlist</span>
                {(club.location_city || club.location_state) && (
                  <span>· {[club.location_city, club.location_state].filter(Boolean).join(', ')}</span>
                )}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
            <button
              type="button"
              onClick={fetchLiveFloor}
              aria-label="Refresh live waitlist"
              style={{
                width: 34,
                height: 34,
                borderRadius: 8,
                border: '1px solid #334155',
                background: '#1E293B',
                color: '#CBD5E1',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <RefreshCw size={15} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close waitlist modal"
              style={{
                width: 34,
                height: 34,
                borderRadius: 8,
                border: '1px solid #334155',
                background: '#1E293B',
                color: '#F8FAFC',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div style={{ padding: 16, overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: 12 }}>
          {/* Feedback banner */}
          {feedback && (
            <div
              role="status"
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 13,
                fontWeight: 600,
                background: feedback.type === 'success' ? 'rgba(16, 185, 129, 0.16)' : 'rgba(239, 68, 68, 0.16)',
                border: `1px solid ${feedback.type === 'success' ? 'rgba(16, 185, 129, 0.45)' : 'rgba(239, 68, 68, 0.45)'}`,
                color: feedback.type === 'success' ? '#34D399' : '#F87171',
              }}
            >
              {feedback.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
              <span>{feedback.text}</span>
            </div>
          )}

          {/* Signed-out notice (full live queues remain visible!) */}
          {!user && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                background: 'rgba(24, 119, 242, 0.14)',
                border: '1px solid rgba(56, 189, 248, 0.35)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <div style={{ fontSize: 12, color: '#CBD5E1' }}>
                Sign In To Add Your Name To The Live Waitlist With One Tap.
              </div>
              <Link
                href={`/auth/login?redirect=${encodeURIComponent(redirectTarget)}`}
                style={{
                  padding: '6px 12px',
                  borderRadius: 8,
                  background: '#1877F2',
                  color: '#FFFFFF',
                  fontSize: 12,
                  fontWeight: 700,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  whiteSpace: 'nowrap',
                }}
              >
                <LogIn size={13} />
                Sign In
              </Link>
            </div>
          )}

          {loading ? (
            <div style={{ textAlign: 'center', padding: '28px 0', color: '#94A3B8', fontSize: 13 }}>
              Loading Live Floor And Waitlists...
            </div>
          ) : gameOptions.length === 0 ? (
            <div
              style={{
                padding: 18,
                borderRadius: 12,
                background: '#1E293B',
                border: '1px solid #334155',
                textAlign: 'center',
              }}
            >
              <div style={{ fontSize: 14, fontWeight: 700, color: '#F8FAFC', marginBottom: 4 }}>
                No Active Cash Games Listed Yet
              </div>
              <div style={{ fontSize: 12, color: '#94A3B8', marginBottom: hasCommanderVenue ? 14 : 0 }}>
                {hasCommanderVenue
                  ? 'Start an interest list below to put your name on the board for this room.'
                  : 'Check back soon or follow this club for live game announcements.'}
              </div>

              {hasCommanderVenue && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center', alignItems: 'center' }}>
                  <select
                    aria-label="Select game type"
                    value={customGameType}
                    onChange={(e) => setCustomGameType(e.target.value)}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 8,
                      border: '1px solid #475569',
                      background: '#0F172A',
                      color: '#F8FAFC',
                      fontSize: 13,
                      fontWeight: 600,
                    }}
                  >
                    <option value="NLH">NLH</option>
                    <option value="PLO">PLO</option>
                    <option value="PLO5">PLO5</option>
                    <option value="MIX">Mixed</option>
                    <option value="LIMIT">Limit Holdem</option>
                  </select>
                  <select
                    aria-label="Select stakes"
                    value={customStakes}
                    onChange={(e) => setCustomStakes(e.target.value)}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 8,
                      border: '1px solid #475569',
                      background: '#0F172A',
                      color: '#F8FAFC',
                      fontSize: 13,
                      fontWeight: 600,
                    }}
                  >
                    <option value="1/2">$1/2</option>
                    <option value="1/3">$1/3</option>
                    <option value="2/5">$2/5</option>
                    <option value="5/10">$5/10</option>
                  </select>
                  <button
                    type="button"
                    disabled={busyKey === 'custom'}
                    onClick={() => handleJoinCommander(customGameType, customStakes, 'custom')}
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
                    <Plus size={14} />
                    {busyKey === 'custom' ? 'Joining...' : 'Put My Name On The List'}
                  </button>
                </div>
              )}
            </div>
          ) : (
            gameOptions.map((opt) => {
              const joined = joinedEntries[opt.key];
              const isBusy = busyKey === opt.key;
              const isHighlighted = initialKey && opt.key === initialKey;

              return (
                <div
                  key={opt.key}
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    background: '#1E293B',
                    border: isHighlighted ? '1px solid #22D3EE' : '1px solid #334155',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 15, fontWeight: 800, color: '#F8FAFC' }}>{opt.label}</span>
                        {opt.tables_running > 0 ? (
                          <span
                            style={{
                              padding: '2px 8px',
                              borderRadius: 999,
                              fontSize: 11,
                              fontWeight: 700,
                              background: 'rgba(16, 185, 129, 0.18)',
                              color: '#34D399',
                            }}
                          >
                            {opt.tables_running} {opt.tables_running === 1 ? 'Table' : 'Tables'} Live
                          </span>
                        ) : (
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
                            Forming List
                          </span>
                        )}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 4, fontSize: 12, color: '#94A3B8' }}>
                        {opt.max_seats > 0 && (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <Users size={13} />
                            {opt.seated_count}/{opt.max_seats} Seated
                            {opt.open_seats > 0 && <strong style={{ color: '#34D399' }}>({opt.open_seats} Open)</strong>}
                          </span>
                        )}
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: opt.waitlist_count > 0 ? '#22D3EE' : '#94A3B8' }}>
                          <Clock size={13} />
                          {opt.waitlist_count} Waiting
                        </span>
                      </div>
                    </div>

                    {joined ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                        <span
                          style={{
                            padding: '6px 10px',
                            borderRadius: 8,
                            background: 'rgba(16, 185, 129, 0.18)',
                            color: '#34D399',
                            fontSize: 12,
                            fontWeight: 700,
                          }}
                        >
                          {joined.position != null ? `On List #${joined.position}` : 'On List'}
                        </span>
                        {joined.entryId && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              joined.source === 'commander'
                                ? handleLeaveCommander(opt.key, joined.entryId)
                                : handleLeaveSocial(opt, joined.entryId)
                            }
                            aria-label={`Leave ${opt.label} waitlist`}
                            style={{
                              padding: '6px 10px',
                              borderRadius: 8,
                              border: '1px solid rgba(239, 68, 68, 0.45)',
                              background: 'rgba(239, 68, 68, 0.14)',
                              color: '#F87171',
                              fontSize: 12,
                              fontWeight: 700,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                            }}
                          >
                            <Trash2 size={13} />
                            Leave
                          </button>
                        )}
                      </div>
                    ) : !user ? (
                      <Link
                        href={`/auth/login?redirect=${encodeURIComponent(redirectTarget)}`}
                        style={{
                          padding: '8px 12px',
                          borderRadius: 8,
                          background: '#1877F2',
                          color: '#FFFFFF',
                          fontSize: 12,
                          fontWeight: 700,
                          textDecoration: 'none',
                          whiteSpace: 'nowrap',
                          flexShrink: 0,
                        }}
                      >
                        Sign In To Join
                      </Link>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy || (opt.source === 'commander' && !hasCommanderVenue)}
                        onClick={() =>
                          opt.source === 'commander'
                            ? handleJoinCommander(opt.game_type, opt.stakes, opt.key)
                            : handleJoinSocial(opt)
                        }
                        style={{
                          padding: '8px 12px',
                          borderRadius: 8,
                          border: 'none',
                          background: isBusy ? '#334155' : '#1877F2',
                          color: '#FFFFFF',
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: isBusy ? 'default' : 'pointer',
                          whiteSpace: 'nowrap',
                          flexShrink: 0,
                        }}
                      >
                        {isBusy ? 'Joining...' : 'Put My Name On The List'}
                      </button>
                    )}
                  </div>

                  {/* Visible redacted "First L." waitlist queue */}
                  {opt.players && opt.players.length > 0 && (
                    <div
                      style={{
                        marginTop: 10,
                        paddingTop: 10,
                        borderTop: '1px solid #334155',
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: 6,
                      }}
                    >
                      {opt.players.map((pl, idx) => (
                        <span
                          key={pl.id || `${opt.key}-${idx}`}
                          style={{
                            padding: '4px 8px',
                            borderRadius: 8,
                            fontSize: 12,
                            fontWeight: 600,
                            background: pl.status === 'called' ? 'rgba(16, 185, 129, 0.2)' : '#0F172A',
                            border: `1px solid ${pl.status === 'called' ? 'rgba(16, 185, 129, 0.5)' : '#334155'}`,
                            color: pl.status === 'called' ? '#34D399' : '#E2E8F0',
                          }}
                        >
                          #{idx + 1} {pl.player_name}
                          {pl.status === 'called' ? ' · CALLED' : ''}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '12px 18px',
            borderTop: '1px solid #334155',
            background: '#0B1324',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          {clubHref ? (
            <Link
              href={clubHref}
              onClick={() => onClose?.()}
              style={{
                fontSize: 12,
                fontWeight: 700,
                color: '#22D3EE',
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <ExternalLink size={13} />
              View Live Floor & Seat Map
            </Link>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: '7px 16px',
              borderRadius: 8,
              border: '1px solid #475569',
              background: '#1E293B',
              color: '#F8FAFC',
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
