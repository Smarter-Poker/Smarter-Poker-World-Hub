/**
 * Zero-Config Embeddable Live Board Widget
 * Route: /embed/club/[slug]
 *
 * Clean, standalone, dark-themed embeddable live floor board ready for iframes
 * on external club websites, Facebook tabs, and Linktree profiles.
 * Powered by /api/social/pages/games (or /api/public/venue/[id]) + Supabase Realtime.
 */
import React, { useState, useEffect, useCallback, useRef } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { Users, Clock, Trophy, ListPlus, RefreshCw, ExternalLink } from 'lucide-react';
import { supabase } from '../../../src/lib/supabase';
import { getAccessToken } from '../../../src/lib/authUtils';
import { estimateWaitMinutes } from '../../../src/lib/social/clubLiveSnapshot.mjs';
import LivePromoTickerBar from '../../../src/components/social/LivePromoTickerBar';
import { CLUB_FLOOR_REFRESH, pacedTimeout } from '../../../src/lib/requestPace/pacedRouteBudget.mjs';

export default function EmbedClubLiveBoard() {
  const router = useRouter();
  const { slug } = router.query;
  const [club, setClub] = useState(null);
  const [floor, setFloor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const debounceRef = useRef(null);

  const loadBoard = useCallback(async () => {
    if (!slug) return;
    try {
      const target = encodeURIComponent(String(slug));
      // The session goes along when there is one: a private Home Game answers only its host and approved players.
      const res = await fetch(`/api/public/venue/${target}`, { cache: 'no-store', headers: ((t) => (t ? { Authorization: `Bearer ${t}` } : {}))(getAccessToken()) });
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data) {
          const d = json.data;
          const v = d.venue || {};
          const pageId = d.social_page_id || v.social_page_id || null;
          setClub({
            id: pageId || v.id || slug,
            name: v.name || d.name || 'Live Poker Floor',
            city: v.city || null,
            state: v.state || null,
            venue_id: v.linked_venue_id || (Number.isFinite(Number(v.id)) ? Number(v.id) : null),
            slug: v.slug || slug,
          });
          // Prefer /api/social/pages/games when a social page ID is available for full parity
          if (pageId) {
            const gRes = await fetch(`/api/social/pages/games?page_id=${encodeURIComponent(pageId)}`, { cache: 'no-store', headers: ((t) => (t ? { Authorization: `Bearer ${t}` } : {}))(getAccessToken()) });
            if (gRes.ok) {
              const gJson = await gRes.json();
              if (gJson.success) {
                setFloor({
                  games: gJson.data || [],
                  waitlists: gJson.waitlists || [],
                  summary: gJson.summary || null,
                  high_hand_ticker: gJson.high_hand_ticker || null,
                  active_tournaments: gJson.active_tournaments || [],
                  room_open: gJson.room_open === true,
                  venue_id: gJson.venue_id || null,
                });
                setError(null);
                setLoading(false);
                return;
              }
            }
          }
          setFloor({
            games: d.live_games || [],
            waitlists: d.waitlists || [],
            summary: d.live_summary || null,
            high_hand_ticker: d.high_hand_ticker || (Array.isArray(d.high_hands) && d.high_hands[0] ? {
              hand_description: d.high_hands[0].hand_description || d.high_hands[0].hand_rank || 'High Hand',
              prize_amount: d.high_hands[0].prize_amount || null,
              table_number: d.high_hands[0].table_number || null,
            } : null),
            active_tournaments: d.active_tournaments || d.tournaments || [],
            room_open: d.room_open === true,
            venue_id: v.linked_venue_id || (Number.isFinite(Number(v.id)) ? Number(v.id) : null),
          });
          setError(null);
          setLoading(false);
          return;
        }
      }
      // Fallback: direct canonical slug or page_id lookup via /api/social/pages/games
      const gRes = await fetch(`/api/social/pages/games?slug=${target}`, { cache: 'no-store', headers: ((t) => (t ? { Authorization: `Bearer ${t}` } : {}))(getAccessToken()) });
      if (gRes.ok) {
        const gJson = await gRes.json();
        if (gJson.success) {
          setClub({
            id: gJson.page?.id || String(slug),
            name: gJson.page?.name || 'Live Poker Floor',
            slug: gJson.page?.slug || gJson.page?.canonical_slug || String(slug),
            city: gJson.page?.location_city || null,
            state: gJson.page?.location_state || null,
            venue_id: gJson.venue_id || null,
          });
          setFloor({
            games: gJson.data || [],
            waitlists: gJson.waitlists || [],
            summary: gJson.summary || null,
            high_hand_ticker: gJson.high_hand_ticker || null,
            active_tournaments: gJson.active_tournaments || [],
            room_open: gJson.room_open === true,
            venue_id: gJson.venue_id || null,
          });
          setError(null);
          setLoading(false);
          return;
        }
      }
      setError('Live Board Unavailable Right Now.');
    } catch {
      setError('Could Not Load Live Floor Board.');
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    loadBoard();
  }, [loadBoard]);

  // Realtime updates for embedded board
  useEffect(() => {
    const venueId = floor?.venue_id || club?.venue_id;
    const pageId = club?.id;
    if (!venueId && !pageId) return undefined;
    if (!supabase || typeof supabase.channel !== 'function') return undefined;

    const scheduleRefresh = () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = pacedTimeout(CLUB_FLOOR_REFRESH, loadBoard, 450);
    };

    let ch = supabase.channel(`embed-club-board:${venueId || pageId}`);
    if (venueId) {
      ch = ch
        .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_tables', filter: `venue_id=eq.${venueId}` }, scheduleRefresh)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_table_sessions', filter: `venue_id=eq.${venueId}` }, scheduleRefresh)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_waitlist', filter: `venue_id=eq.${venueId}` }, scheduleRefresh);
    }
    if (pageId && /^[0-9a-f-]{36}$/i.test(String(pageId))) {
      ch = ch.on('postgres_changes', { event: '*', schema: 'public', table: 'club_live_games', filter: `page_id=eq.${pageId}` }, scheduleRefresh);
    }
    ch.subscribe();

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      supabase.removeChannel(ch);
    };
  }, [floor?.venue_id, club?.venue_id, club?.id, loadBoard]);

  const summary = floor?.summary || {};
  const games = Array.isArray(floor?.games) ? floor.games : [];
  const waitlists = Array.isArray(floor?.waitlists) ? floor.waitlists : [];
  const tournaments = Array.isArray(floor?.active_tournaments) ? floor.active_tournaments : [];
  const tablesRunning = Number(summary.tables_running ?? games.length ?? 0);
  const openSeats = Number(summary.open_seats ?? 0);
  const totalWaiting = Number(summary.total_waiting ?? waitlists.reduce((s, w) => s + Number(w.count || 0), 0));
  const embedVenueId = floor?.venue_id || club?.venue_id || null;
  const embedRef = embedVenueId ? `embed_${encodeURIComponent(String(embedVenueId))}` : `embed_${encodeURIComponent(String(club?.slug || slug || 'club'))}`;
  const joinUrl = embedVenueId
    ? `https://smarter.poker/hub/commander/waitlist/${encodeURIComponent(String(embedVenueId))}?ref=${embedRef}`
    : `https://smarter.poker/hub/social-pages/${encodeURIComponent(String(club?.slug || slug || ''))}?tab=games&ref=${embedRef}`;

  return (
    <>
      <Head>
        <title>{club?.name ? `${club.name} Live Poker Board | Smarter.Poker` : 'Live Poker Floor Board | Smarter.Poker'}</title>
        <meta name="robots" content="noindex" />
      </Head>
      <div
        style={{
          minHeight: '100vh',
          background: '#0B1324',
          color: '#F8FAFC',
          fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, sans-serif',
          padding: 14,
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            maxWidth: 780,
            margin: '0 auto',
            background: '#0F172A',
            border: '1px solid #334155',
            borderRadius: 14,
            overflow: 'hidden',
          }}
        >
          {/* Header */}
          <div
            style={{
              padding: '14px 16px',
              background: 'linear-gradient(135deg, #0B1324 0%, #16233D 100%)',
              borderBottom: '1px solid #334155',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 10,
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: '50%',
                    background: tablesRunning > 0 || floor?.room_open ? '#38BDF8' : '#64748B',
                    boxShadow: tablesRunning > 0 ? '0 0 8px rgba(56, 189, 248, 0.85)' : 'none',
                  }}
                />
                <h1 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: '#F8FAFC' }}>
                  {club?.name || 'Live Poker Floor'}
                </h1>
              </div>
              {(club?.city || club?.state) && (
                <div style={{ fontSize: 12, color: '#94A3B8', marginTop: 2 }}>
                  {[club.city, club.state].filter(Boolean).join(', ')}
                </div>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                onClick={loadBoard}
                aria-label="Refresh Live Board"
                style={{
                  padding: '7px 10px',
                  borderRadius: 8,
                  border: '1px solid #334155',
                  background: '#1E293B',
                  color: '#CBD5E1',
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
              <a
                href={joinUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  padding: '7px 14px',
                  borderRadius: 8,
                  background: '#1877F2',
                  color: '#FFFFFF',
                  fontSize: 12,
                  fontWeight: 800,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <ListPlus size={14} />
                Join Waitlist
              </a>
            </div>
          </div>

          {/* KPI Summary Strip */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
              gap: 8,
              padding: 12,
              borderBottom: '1px solid #334155',
              background: '#0B1324',
            }}
          >
            <div style={{ padding: '8px 10px', borderRadius: 8, background: '#1E293B', border: '1px solid #334155' }}>
              <div style={{ fontSize: 10, color: '#94A3B8', fontWeight: 700 }}>Tables Live</div>
              <div style={{ fontSize: 18, fontWeight: 800, color: tablesRunning > 0 ? '#5CC8FB' : '#CBD5E1' }}>
                {loading ? '...' : tablesRunning}
              </div>
            </div>
            <div style={{ padding: '8px 10px', borderRadius: 8, background: '#1E293B', border: '1px solid #334155' }}>
              <div style={{ fontSize: 10, color: '#94A3B8', fontWeight: 700 }}>Open Seats</div>
              <div style={{ fontSize: 18, fontWeight: 800, color: openSeats > 0 ? '#5CC8FB' : '#CBD5E1' }}>
                {loading ? '...' : openSeats}
              </div>
            </div>
            <div style={{ padding: '8px 10px', borderRadius: 8, background: '#1E293B', border: '1px solid #334155' }}>
              <div style={{ fontSize: 10, color: '#94A3B8', fontWeight: 700 }}>On Waitlist</div>
              <div style={{ fontSize: 18, fontWeight: 800, color: totalWaiting > 0 ? '#22D3EE' : '#CBD5E1' }}>
                {loading ? '...' : totalWaiting}
              </div>
            </div>
          </div>

          {/* Live Games & Waitlists */}
          <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {loading ? (
              <div style={{ padding: 24, textAlign: 'center', color: '#94A3B8', fontSize: 13 }}>
                Loading Live Floor...
              </div>
            ) : error ? (
              <div style={{ padding: 20, textAlign: 'center', color: '#F87171', fontSize: 13 }}>{error}</div>
            ) : (
              <>
                <LivePromoTickerBar
                  highHandTicker={floor?.high_hand_ticker || summary.high_hand_ticker || null}
                  tournaments={tournaments}
                />
                {(summary.games_summary || []).length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {summary.games_summary.map((gs) => {
                      const eta = gs.estimated_wait_minutes ?? estimateWaitMinutes(gs.waitlist_count, gs.tables_running);
                      return (
                        <div
                          key={gs.key}
                          style={{
                            padding: '10px 12px',
                            borderRadius: 10,
                            background: '#1E293B',
                            border: '1px solid #334155',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            flexWrap: 'wrap',
                            gap: 8,
                          }}
                        >
                          <div>
                            <div style={{ fontSize: 14, fontWeight: 800, color: '#F8FAFC' }}>{gs.label}</div>
                            <div style={{ fontSize: 12, color: '#94A3B8', display: 'flex', gap: 10, marginTop: 2 }}>
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                <Users size={12} />
                                {gs.tables_running > 0 ? `${gs.tables_running} Running` : 'Forming'}
                                {gs.open_seats > 0 ? ` · ${gs.open_seats} Open` : ''}
                              </span>
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#22D3EE', fontWeight: 700 }}>
                                <Clock size={12} />
                                {gs.waitlist_count} Waiting{eta > 0 ? ` · Est. ${eta}m Wait` : ''}
                              </span>
                            </div>
                          </div>
                          <a
                            href={joinUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{
                              padding: '6px 12px',
                              borderRadius: 8,
                              background: '#1877F2',
                              color: '#FFFFFF',
                              fontSize: 12,
                              fontWeight: 700,
                              textDecoration: 'none',
                            }}
                          >
                            Join List
                          </a>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div style={{ padding: 18, textAlign: 'center', color: '#94A3B8', fontSize: 13, background: '#1E293B', borderRadius: 10 }}>
                    No Active Cash Tables Listed Right Now. Join An Interest List On Smarter.Poker.
                  </div>
                )}

                {tournaments.length > 0 && (
                  <div style={{ padding: 12, borderRadius: 10, background: '#1E293B', border: '1px solid #334155' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8, fontSize: 13, fontWeight: 800, color: '#F8FAFC' }}>
                      <Trophy size={14} color="#22D3EE" />
                      Upcoming And Running Tournaments
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {tournaments.slice(0, 4).map((t) => (
                        <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: 12, color: '#CBD5E1' }}>
                          <span style={{ fontWeight: 700 }}>
                            {t.name}
                            {Number(t.current_level) > 0 ? ` • Lvl ${t.current_level}` : ''}
                            {t.late_reg_open ? ' • Late Reg Open' : ''}
                          </span>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ color: '#5CC8FB', fontWeight: 700 }}>
                              {t.buyin_amount === 0 ? 'Freeroll' : t.buyin_amount ? `$${Number(t.buyin_amount).toLocaleString()}` : t.status}
                            </span>
                            {t.id && (
                              <a
                                href={`https://smarter.poker/hub/commander/tournament/${encodeURIComponent(String(t.id))}/register?ref=${embedRef}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{ color: '#38BDF8', fontWeight: 700, textDecoration: 'underline' }}
                              >
                                Pre-Register
                              </a>
                            )}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Footer Attribution */}
          <div
            style={{
              padding: '10px 14px',
              borderTop: '1px solid #334155',
              background: '#0B1324',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: 11,
              color: '#94A3B8',
            }}
          >
            <span>Powered By Smarter.Poker Club Commander</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <a
                href={`https://smarter.poker/display/${encodeURIComponent(String(club?.slug || slug || ''))}?ref=${embedRef}`}
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: '#5CC8FB', fontWeight: 700, textDecoration: 'none' }}
              >
                Wall TV Mode
              </a>
              <a
                href={joinUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: '#38BDF8', fontWeight: 700, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 4 }}
              >
                Open Full Floor
                <ExternalLink size={11} />
              </a>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
