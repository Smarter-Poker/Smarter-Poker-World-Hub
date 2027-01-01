/**
 * LiveClubsFeedStrip - Real-time horizontal strip of live poker rooms & clubs
 * injected into the main Social Media Feed.
 *
 * - Fetches GET /api/social/live-clubs?limit=10 (private, no-store).
 * - Subscribes to Supabase Realtime (commander_tables, commander_table_sessions,
 *   commander_waitlist, club_live_games) with debounced refresh + 25s fallback poll.
 * - Each card displays live tables, open seats, seated count, waitlist count,
 *   game/stakes chips, "Live Look" link, and instant "Join Waitlist" modal CTA.
 */
import React, { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { Users, Clock, Eye, ListPlus, MapPin, ChevronRight } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import ClubWaitlistModal from './ClubWaitlistModal';
import LivePromoTickerBar from './LivePromoTickerBar';

const LIVE_CLUBS_REALTIME_THROTTLE_MS = 15000;

export default function LiveClubsFeedStrip() {
  const [clubs, setClubs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalClub, setModalClub] = useState(null);
  const [showOffline, setShowOffline] = useState(false);
  const mountedRef = useRef(true);
  const debounceRef = useRef(null);
  const lastFetchAtRef = useRef(0);

  const fetchLiveClubs = useCallback(async () => {
    lastFetchAtRef.current = Date.now();
    try {
      const res = await fetch('/api/social/live-clubs?limit=10', { cache: 'no-store' });
      if (!res.ok) return;
      const json = await res.json();
      if (json.success && mountedRef.current) {
        setClubs(json.clubs || []);
      }
    } catch {
      /* silent */
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    let dirtyWhileHidden = false;
    fetchLiveClubs();

    const poll = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        dirtyWhileHidden = true;
        return;
      }
      fetchLiveClubs();
    }, 25000);

    const scheduleRefresh = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        dirtyWhileHidden = true;
        if (debounceRef.current) {
          clearTimeout(debounceRef.current);
          debounceRef.current = null;
        }
        return;
      }
      if (debounceRef.current) return;
      const delay = Math.max(1200, LIVE_CLUBS_REALTIME_THROTTLE_MS - (Date.now() - lastFetchAtRef.current));
      debounceRef.current = setTimeout(() => {
        debounceRef.current = null;
        if (!mountedRef.current) return;
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
          dirtyWhileHidden = true;
          return;
        }
        fetchLiveClubs();
      }, delay);
    };

    let hiddenAt = 0;
    const onVisibilityChange = () => {
      if (typeof document === 'undefined') return;
      if (document.visibilityState === 'hidden') {
        if (!hiddenAt) hiddenAt = Date.now();
        return;
      }
      const wasAway = hiddenAt > 0 && Date.now() - hiddenAt >= 5000;
      hiddenAt = 0;
      if ((dirtyWhileHidden || wasAway) && mountedRef.current) {
        dirtyWhileHidden = false;
        if (debounceRef.current) {
          clearTimeout(debounceRef.current);
          debounceRef.current = null;
        }
        fetchLiveClubs();
      }
    };
    const onPageShow = (e) => {
      if (e?.persisted && mountedRef.current) {
        dirtyWhileHidden = false;
        hiddenAt = 0;
        if (debounceRef.current) {
          clearTimeout(debounceRef.current);
          debounceRef.current = null;
        }
        fetchLiveClubs();
      }
    };

    const channel = supabase
      .channel('live-clubs-feed-strip')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_tables' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_table_sessions' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_waitlist' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'club_live_games' }, scheduleRefresh)
      .subscribe();

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('pageshow', onPageShow);
    }

    return () => {
      mountedRef.current = false;
      clearInterval(poll);
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('pageshow', onPageShow);
      }
      supabase.removeChannel(channel);
    };
  }, [fetchLiveClubs]);

  if (loading || clubs.length === 0) return null;

  const activeClubs = clubs.filter((c) => {
    const ls = c?.live_summary || {};
    return Number(ls.tables_running || 0) > 0 || Number(ls.total_waiting || 0) > 0 || ls.room_open === true;
  });
  const offlineClubs = clubs.filter((c) => !activeClubs.includes(c));
  const visibleClubs = activeClubs.length > 0 && !showOffline ? activeClubs : clubs;

  return (
    <>
      <section
        aria-label="Live Poker Rooms and Clubs"
        style={{
          background: '#0F172A',
          borderRadius: 12,
          border: '1px solid #334155',
          padding: '14px 14px 12px',
          marginBottom: 10,
          color: '#F8FAFC',
        }}
      >
        {/* Strip Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 10,
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              style={{
                width: 9,
                height: 9,
                borderRadius: '50%',
                background: '#38BDF8',
                boxShadow: '0 0 8px rgba(56, 189, 248, 0.8)',
                display: 'inline-block',
                flexShrink: 0,
              }}
            />
            <span style={{ fontSize: 15, fontWeight: 800, color: '#F8FAFC' }}>
              Live Rooms &amp; Club Floors
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {activeClubs.length > 0 && offlineClubs.length > 0 && (
              <button
                type="button"
                onClick={() => setShowOffline((prev) => !prev)}
                style={{
                  padding: '4px 9px',
                  borderRadius: 999,
                  border: '1px solid #334155',
                  background: '#1E293B',
                  color: '#CBD5E1',
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {showOffline ? 'Hide Offline Clubs' : `Show Offline Clubs (${offlineClubs.length})`}
              </button>
            )}
            <Link
              href="/hub/social-pages"
              style={{
                fontSize: 12,
                fontWeight: 700,
                color: '#22D3EE',
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 2,
              }}
            >
              All Clubs
              <ChevronRight size={14} />
            </Link>
          </div>
        </div>

        {/* Horizontal Cards Rail */}
        <div
          style={{
            display: 'flex',
            gap: 10,
            overflowX: 'auto',
            paddingBottom: 4,
            WebkitOverflowScrolling: 'touch',
          }}
        >
          {visibleClubs.map((club) => {
            const live = club.live_summary || {};
            const tablesRunning = Number(live.tables_running || 0);
            const totalSeated = Number(live.total_seated || 0);
            const openSeats = Number(live.open_seats || 0);
            const totalWaiting = Number(live.total_waiting || 0);
            const gamesSummary = Array.isArray(live.games_summary) ? live.games_summary.slice(0, 3) : [];
            const pageHref = `/hub/social-pages/${club.slug || club.canonical_slug || club.id}`;
            const liveLookHref = `${pageHref}?tab=games`;

            return (
              <div
                key={club.id}
                style={{
                  flex: '0 0 264px',
                  background: '#1E293B',
                  border: tablesRunning > 0 ? '1px solid rgba(56, 189, 248, 0.45)' : '1px solid #334155',
                  borderRadius: 12,
                  padding: 12,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <div>
                  {/* Club Top Row */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                    <Link href={pageHref} style={{ textDecoration: 'none', flexShrink: 0 }}>
                      {club.avatar_url ? (
                        <img
                          src={club.avatar_url}
                          alt={club.name}
                          style={{
                            width: 38,
                            height: 38,
                            borderRadius: 10,
                            objectFit: 'cover',
                            border: '1px solid #475569',
                            display: 'block',
                          }}
                        />
                      ) : (
                        <div
                          style={{
                            width: 38,
                            height: 38,
                            borderRadius: 10,
                            background: '#1877F2',
                            color: '#FFFFFF',
                            fontWeight: 800,
                            fontSize: 15,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          {(club.name || 'C')[0].toUpperCase()}
                        </div>
                      )}
                    </Link>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <Link
                        href={pageHref}
                        style={{
                          fontSize: 13,
                          fontWeight: 800,
                          color: '#F8FAFC',
                          textDecoration: 'none',
                          display: 'block',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {club.name}
                      </Link>
                      {(club.location_city || club.location_state) && (
                        <div
                          style={{
                            fontSize: 11,
                            color: '#94A3B8',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 3,
                            marginTop: 1,
                          }}
                        >
                          <MapPin size={10} />
                          <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {[club.location_city, club.location_state].filter(Boolean).join(', ')}
                          </span>
                        </div>
                      )}
                    </div>
                    <span
                      style={{
                        padding: '3px 7px',
                        borderRadius: 999,
                        fontSize: 10,
                        fontWeight: 800,
                        whiteSpace: 'nowrap',
                        background: tablesRunning > 0 ? 'rgba(244, 248, 255, 0.18)' : totalWaiting > 0 ? 'rgba(34, 211, 238, 0.18)' : '#0F172A',
                        color: tablesRunning > 0 ? '#F4F8FF' : totalWaiting > 0 ? '#22D3EE' : '#94A3B8',
                      }}
                    >
                      {tablesRunning > 0
                        ? `${tablesRunning} LIVE`
                        : totalWaiting > 0
                          ? 'FORMING'
                          : `${club.follower_count || 0} FANS`}
                    </span>
                  </div>

                  {/* Live KPI Row */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(3, 1fr)',
                      gap: 6,
                      padding: '7px 8px',
                      borderRadius: 8,
                      background: '#0F172A',
                      border: '1px solid #334155',
                      marginBottom: 8,
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 10, color: '#94A3B8', fontWeight: 600 }}>Seated</div>
                      <div style={{ fontSize: 13, fontWeight: 800, color: '#F8FAFC', display: 'flex', alignItems: 'center', gap: 3 }}>
                        <Users size={11} color="#38BDF8" />
                        {totalSeated}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: 10, color: '#94A3B8', fontWeight: 600 }}>Open</div>
                      <div style={{ fontSize: 13, fontWeight: 800, color: openSeats > 0 ? '#5CC8FB' : '#CBD5E1' }}>
                        {openSeats}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: 10, color: '#94A3B8', fontWeight: 600 }}>Waiting</div>
                      <div style={{ fontSize: 13, fontWeight: 800, color: totalWaiting > 0 ? '#22D3EE' : '#CBD5E1', display: 'flex', alignItems: 'center', gap: 3 }}>
                        <Clock size={11} color="#22D3EE" />
                        {totalWaiting}
                      </div>
                    </div>
                  </div>

                  {/* Game/Stakes Chips */}
                  {gamesSummary.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                      {gamesSummary.map((gs) => (
                        <span
                          key={gs.key}
                          style={{
                            padding: '2px 7px',
                            borderRadius: 6,
                            fontSize: 11,
                            fontWeight: 700,
                            background: '#0F172A',
                            border: '1px solid #334155',
                            color: '#E2E8F0',
                          }}
                        >
                          {gs.label}
                          {gs.tables_running > 0 ? ` (${gs.tables_running})` : ' (List)'}
                        </span>
                      ))}
                    </div>
                  )}
                  <LivePromoTickerBar
                    highHandTicker={live.high_hand_ticker || null}
                    tournaments={live.max_tournament_overlay > 0 ? [{ name: 'Tournament', overlay_amount: live.max_tournament_overlay }] : []}
                    compact
                  />
                </div>

                {/* Actions */}
                <div style={{ display: 'flex', gap: 6 }}>
                  <Link
                    href={liveLookHref}
                    style={{
                      flex: 1,
                      padding: '7px 8px',
                      borderRadius: 8,
                      border: '1px solid #475569',
                      background: '#0F172A',
                      color: '#E2E8F0',
                      fontSize: 12,
                      fontWeight: 700,
                      textDecoration: 'none',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 5,
                    }}
                  >
                    <Eye size={13} />
                    Live Look
                  </Link>
                  <button
                    type="button"
                    onClick={() => setModalClub(club)}
                    style={{
                      flex: 1,
                      padding: '7px 8px',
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
                    Join List
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <ClubWaitlistModal
        isOpen={Boolean(modalClub)}
        onClose={() => setModalClub(null)}
        club={modalClub}
        onUpdated={fetchLiveClubs}
      />
    </>
  );
}
