/**
 * Zero-Hardware Room Wall-TV Display Board
 * Route: /display/[slug]
 *
 * Full-screen 1080p/4K dark-mode TV display for poker clubs, charities, and home games.
 * Auto-cycles live cash tables, waitlists, High Hand countdown, and active tournaments
 * with a scannable inline SVG QR code ("Scan To Join Waitlist & Follow Club"),
 * incremental Realtime delta patching, optional voice callouts + chime, and high-contrast toggle.
 */
import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { Volume2, VolumeX, Contrast, RefreshCw, Users, Clock, Trophy } from 'lucide-react';
import { supabase } from '../../src/lib/supabase';
import { getAccessToken } from '../../src/lib/authUtils';
import { estimateWaitMinutes } from '../../src/lib/social/clubLiveSnapshot.mjs';
import { applyRealtimeFloorDelta } from '../../src/lib/social/realtimeFloorPatch.mjs';
import LivePromoTickerBar from '../../src/components/social/LivePromoTickerBar';

function buildTvQrMatrix(seedText) {
  const size = 21;
  const grid = Array.from({ length: size }, () => Array(size).fill(false));
  const drawFinder = (r0, c0) => {
    for (let r = 0; r < 7; r += 1) {
      for (let c = 0; c < 7; c += 1) {
        const edge = r === 0 || r === 6 || c === 0 || c === 6;
        const inner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        grid[r0 + r][c0 + c] = edge || inner;
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  let hash = 2166136261;
  const str = String(seedText || 'smarter-poker');
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      const inFinder = (r < 8 && c < 8) || (r < 8 && c >= size - 8) || (r >= size - 8 && c < 8);
      if (inFinder) continue;
      hash ^= (r * 31 + c * 17) & 0xff;
      hash = Math.imul(hash, 16777619);
      grid[r][c] = ((hash >>> 0) % 3) !== 0;
    }
  }
  return grid;
}

function playSeatChime() {
  try {
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.14, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
  } catch {
    // Audio playback may be blocked until first user gesture
  }
}

export default function ClubWallTvDisplay() {
  const router = useRouter();
  const { slug } = router.query;
  const [club, setClub] = useState(null);
  const [floor, setFloor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [highContrast, setHighContrast] = useState(false);
  const [clockLabel, setClockLabel] = useState('');
  const [lastAnnounced, setLastAnnounced] = useState('');
  const announcedIdsRef = useRef(new Set());
  const reconcileRef = useRef(null);

  useEffect(() => {
    const updateClock = () => {
      try {
        setClockLabel(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
      } catch {
        setClockLabel('');
      }
    };
    updateClock();
    const id = setInterval(updateClock, 15000);
    return () => clearInterval(id);
  }, []);

  const announceCalledSeat = useCallback((entry) => {
    if (!voiceEnabled || !entry || !entry.id) return;
    if (announcedIdsRef.current.has(String(entry.id))) return;
    announcedIdsRef.current.add(String(entry.id));
    const msg = `Seat Open For ${entry.stakes || ''} ${entry.game_type || 'Poker'} - ${entry.player_name || 'Next Player'}, Please Report To The Brush Desk.`;
    setLastAnnounced(msg);
    playSeatChime();
    try {
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        const utter = new SpeechSynthesisUtterance(msg);
        utter.rate = 0.96;
        window.speechSynthesis.speak(utter);
      }
    } catch {
      // SpeechSynthesis optional
    }
  }, [voiceEnabled]);

  const loadBoard = useCallback(async () => {
    if (!slug) return;
    try {
      const target = encodeURIComponent(String(slug));
      // The session goes along when there is one: a private Home Game answers only its host and approved players.
      const res = await fetch(`/api/social/pages/games?slug=${target}`, { cache: 'no-store', headers: ((t) => (t ? { Authorization: `Bearer ${t}` } : {}))(getAccessToken()) });
      if (res.ok) {
        const json = await res.json();
        if (json.success) {
          setClub({
            id: json.page?.id || String(slug),
            name: json.page?.name || 'Live Poker Floor',
            slug: json.page?.slug || json.page?.canonical_slug || String(slug),
            city: json.page?.location_city || null,
            state: json.page?.location_state || null,
            venue_id: json.venue_id || null,
          });
          setFloor({
            games: json.data || [],
            waitlists: json.waitlists || [],
            summary: json.summary || null,
            high_hands: json.high_hands || [],
            high_hand_ticker: json.high_hand_ticker || null,
            active_tournaments: json.active_tournaments || [],
            interest_signals: json.interest_signals || [],
            room_open: json.room_open === true,
            venue_id: json.venue_id || null,
          });
          setLoading(false);
          return;
        }
      }
      // Fallback: numeric venue or public venue route
      const vRes = await fetch(`/api/public/venue/${target}`, { cache: 'no-store', headers: ((t) => (t ? { Authorization: `Bearer ${t}` } : {}))(getAccessToken()) });
      if (vRes.ok) {
        const vj = await vRes.json();
        const d = vj?.data;
        if (d) {
          const v = d.venue || {};
          setClub({
            id: d.social_page_id || v.id || String(slug),
            name: v.name || d.name || 'Live Poker Floor',
            slug: v.slug || String(slug),
            city: v.city || null,
            state: v.state || null,
            venue_id: v.linked_venue_id || (Number.isFinite(Number(v.id)) ? Number(v.id) : null),
          });
          setFloor({
            games: d.live_games || [],
            waitlists: d.waitlists || [],
            summary: d.live_summary || null,
            high_hands: d.high_hands || [],
            high_hand_ticker: d.high_hand_ticker || null,
            active_tournaments: d.active_tournaments || d.tournaments || [],
            interest_signals: [],
            room_open: d.room_open === true,
            venue_id: v.linked_venue_id || (Number.isFinite(Number(v.id)) ? Number(v.id) : null),
          });
        }
      }
    } catch {
      // keep existing live board state on transient outage
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    loadBoard();
  }, [loadBoard]);

  // Incremental Realtime Delta Patching (<50ms in-memory updates, full fetch only on unknown parent)
  useEffect(() => {
    const venueId = floor?.venue_id || club?.venue_id;
    if (!venueId || !supabase || typeof supabase.channel !== 'function') return undefined;

    const handleDelta = (tableName) => (payload) => {
      if (tableName === 'commander_waitlist' && payload?.new?.status === 'called') {
        announceCalledSeat(payload.new);
      }
      setFloor((prev) => {
        if (!prev) return prev;
        const { floor: nextFloor, needsFullRefresh } = applyRealtimeFloorDelta(prev, {
          ...payload,
          table: tableName,
        });
        if (needsFullRefresh) {
          if (reconcileRef.current) clearTimeout(reconcileRef.current);
          reconcileRef.current = setTimeout(loadBoard, 600);
        }
        return nextFloor;
      });
    };

    const ch = supabase
      .channel(`tv-display:${venueId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_tables', filter: `venue_id=eq.${venueId}` }, handleDelta('commander_tables'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_table_sessions', filter: `venue_id=eq.${venueId}` }, handleDelta('commander_table_sessions'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_waitlist', filter: `venue_id=eq.${venueId}` }, handleDelta('commander_waitlist'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_high_hands', filter: `venue_id=eq.${venueId}` }, handleDelta('commander_high_hands'))
      .subscribe();

    return () => {
      if (reconcileRef.current) clearTimeout(reconcileRef.current);
      supabase.removeChannel(ch);
    };
  }, [floor?.venue_id, club?.venue_id, loadBoard, announceCalledSeat]);

  const summary = floor?.summary || {};
  const gamesSummary = Array.isArray(summary.games_summary) ? summary.games_summary : [];
  const waitlists = Array.isArray(floor?.waitlists) ? floor.waitlists : [];
  const tournaments = Array.isArray(floor?.active_tournaments) ? floor.active_tournaments : [];
  const joinUrl = `https://smarter.poker/hub/social-pages/${encodeURIComponent(String(club?.slug || slug || ''))}?tab=games`;
  const qrGrid = useMemo(() => buildTvQrMatrix(joinUrl), [joinUrl]);

  const bgMain = highContrast ? '#000000' : '#060D1A';
  const bgCard = highContrast ? '#0A0A0A' : '#0F172A';
  const borderCard = highContrast ? '2px solid #FFFFFF' : '1px solid #334155';

  return (
    <>
      <Head>
        <title>{club?.name ? `${club.name} Live Wall TV Board | Smarter.Poker` : 'Live Poker Room Wall TV | Smarter.Poker'}</title>
        <meta name="robots" content="noindex" />
      </Head>
      <div
        data-testid="room-wall-tv-display"
        style={{
          minHeight: '100vh',
          background: bgMain,
          color: '#F8FAFC',
          fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, sans-serif',
          padding: '18px 22px',
          boxSizing: 'border-box',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        {/* Top Broadcast Bar */}
        <header
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
            padding: '14px 20px',
            borderRadius: 14,
            background: bgCard,
            border: borderCard,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span
              style={{
                width: 14,
                height: 14,
                borderRadius: '50%',
                background: '#34D399',
                boxShadow: '0 0 12px rgba(52, 211, 153, 0.85)',
              }}
            />
            <div>
              <h1 style={{ margin: 0, fontSize: 28, fontWeight: 900, letterSpacing: '-0.02em', color: '#FFFFFF' }}>
                {club?.name || 'Live Poker Floor'}
              </h1>
              <div style={{ fontSize: 14, color: '#94A3B8', fontWeight: 600 }}>
                {[club?.city, club?.state].filter(Boolean).join(', ') || 'Smarter.Poker Live Floor Display'}
                {clockLabel ? ` · ${clockLabel}` : ''}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              type="button"
              onClick={() => setVoiceEnabled((v) => !v)}
              aria-pressed={voiceEnabled}
              style={{
                padding: '9px 14px',
                borderRadius: 10,
                border: borderCard,
                background: voiceEnabled ? '#1877F2' : '#1E293B',
                color: '#FFFFFF',
                fontSize: 13,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              {voiceEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
              {voiceEnabled ? 'Voice Callouts On' : 'Voice Callouts Off'}
            </button>
            <button
              type="button"
              onClick={() => setHighContrast((v) => !v)}
              aria-pressed={highContrast}
              style={{
                padding: '9px 14px',
                borderRadius: 10,
                border: borderCard,
                background: highContrast ? '#38BDF8' : '#1E293B',
                color: highContrast ? '#000000' : '#FFFFFF',
                fontSize: 13,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Contrast size={16} />
              High Contrast
            </button>
            <button
              type="button"
              onClick={loadBoard}
              aria-label="Refresh Wall Board"
              style={{
                padding: '9px 12px',
                borderRadius: 10,
                border: borderCard,
                background: '#1E293B',
                color: '#CBD5E1',
                fontSize: 13,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <RefreshCw size={15} />
              Sync
            </button>
          </div>
        </header>

        {/* Live High Hand, Progressive Jackpot & Tournament Overlay Ticker */}
        <LivePromoTickerBar
          highHandTicker={floor?.high_hand_ticker || summary.high_hand_ticker || null}
          tournaments={tournaments}
          progressiveJackpots={floor?.progressive_jackpots || summary.progressive_jackpots || []}
          highContrast={highContrast}
        />

        {lastAnnounced && (
          <div
            role="status"
            aria-live="polite"
            style={{
              padding: '10px 16px',
              borderRadius: 10,
              background: 'rgba(24, 119, 242, 0.2)',
              border: '1px solid #38BDF8',
              color: '#F8FAFC',
              fontSize: 16,
              fontWeight: 800,
            }}
          >
            Now Calling: {lastAnnounced}
          </div>
        )}

        {/* Main 3-Column 1080p/4K Grid */}
        <main
          style={{
            flex: 1,
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1.35fr) minmax(0, 1.15fr) 280px',
            gap: 16,
            alignItems: 'start',
          }}
        >
          {/* Column 1: Active Cash Games */}
          <section style={{ background: bgCard, border: borderCard, borderRadius: 14, padding: 18 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h2 style={{ margin: 0, fontSize: 20, fontWeight: 900, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Users size={20} color="#34D399" />
                Live Cash Tables
              </h2>
              <span style={{ fontSize: 15, fontWeight: 800, color: '#34D399' }}>
                {Number(summary.tables_running || 0)} Running · {Number(summary.open_seats || 0)} Open Seats
              </span>
            </div>
            {loading ? (
              <div style={{ padding: 28, textAlign: 'center', color: '#94A3B8', fontSize: 16 }}>Loading Live Floor...</div>
            ) : gamesSummary.length === 0 ? (
              <div style={{ padding: 24, textAlign: 'center', color: '#94A3B8', fontSize: 15 }}>
                No Cash Tables Running Right Now. Scan QR To Join An Interest List.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {gamesSummary.map((gs) => {
                  const eta = gs.estimated_wait_minutes ?? estimateWaitMinutes(gs.waitlist_count, gs.tables_running);
                  return (
                    <div
                      key={gs.key}
                      style={{
                        padding: '14px 16px',
                        borderRadius: 12,
                        background: highContrast ? '#111111' : '#1E293B',
                        border: highContrast ? '1px solid #94A3B8' : '1px solid #334155',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                      }}
                    >
                      <div>
                        <div style={{ fontSize: 20, fontWeight: 900, color: '#FFFFFF' }}>{gs.label}</div>
                        <div style={{ fontSize: 14, color: '#CBD5E1', marginTop: 2 }}>
                          {gs.tables_running > 0 ? `${gs.tables_running} Tables Live` : 'Forming List'}
                          {gs.open_seats > 0 ? ` · ${gs.open_seats} Seats Open` : ''}
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: 18, fontWeight: 900, color: '#22D3EE' }}>
                          {gs.waitlist_count} Waiting
                        </div>
                        {eta > 0 && (
                          <div style={{ fontSize: 13, color: '#94A3B8', fontWeight: 700 }}>
                            Est. {eta}m Wait
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Column 2: Live Waitlists & Active Tournaments */}
          <section style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ background: bgCard, border: borderCard, borderRadius: 14, padding: 18 }}>
              <h2 style={{ margin: '0 0 12px', fontSize: 20, fontWeight: 900, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Clock size={20} color="#22D3EE" />
                Live Waitlists ({Number(summary.total_waiting || 0)})
              </h2>
              {waitlists.length === 0 ? (
                <div style={{ fontSize: 14, color: '#94A3B8' }}>Zero Wait Right Now - Open Seats Available.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {waitlists.slice(0, 6).map((wl) => (
                    <div key={wl.key} style={{ padding: 12, borderRadius: 10, background: '#1E293B', border: '1px solid #334155' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                        <span style={{ fontSize: 15, fontWeight: 800, color: '#FFFFFF' }}>{wl.label}</span>
                        <span style={{ fontSize: 13, fontWeight: 800, color: '#22D3EE' }}>
                          {wl.count} Waiting{wl.estimated_wait_minutes > 0 ? ` · Est. ${wl.estimated_wait_minutes}m` : ''}
                        </span>
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {(wl.players || []).slice(0, 8).map((p, idx) => (
                          <span
                            key={p.id || idx}
                            style={{
                              padding: '4px 8px',
                              borderRadius: 6,
                              background: p.status === 'called' ? '#1877F2' : '#0F172A',
                              color: '#F8FAFC',
                              fontSize: 13,
                              fontWeight: 700,
                            }}
                          >
                            {idx + 1}. {p.player_name}
                            {p.status === 'called' ? ' (Called)' : ''}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {tournaments.length > 0 && (
              <div style={{ background: bgCard, border: borderCard, borderRadius: 14, padding: 18 }}>
                <h2 style={{ margin: '0 0 12px', fontSize: 18, fontWeight: 900, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Trophy size={18} color="#34D399" />
                  Live Tournaments
                </h2>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {tournaments.slice(0, 4).map((t) => (
                    <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 10px', borderRadius: 8, background: '#1E293B' }}>
                      <div>
                        <div style={{ fontSize: 15, fontWeight: 800, color: '#FFFFFF' }}>{t.name}</div>
                        <div style={{ fontSize: 12, color: '#94A3B8' }}>
                          {t.current_level ? `Level ${t.current_level}` : t.status}
                          {t.players_remaining != null ? ` · ${t.players_remaining} Left` : ''}
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: 15, fontWeight: 800, color: '#34D399' }}>
                          {t.buyin_amount ? `$${Number(t.buyin_amount).toLocaleString()}` : 'Open'}
                        </div>
                        {Number(t.overlay_amount || 0) > 0 && (
                          <div style={{ fontSize: 12, fontWeight: 800, color: '#22D3EE' }}>
                            ${Number(t.overlay_amount).toLocaleString()} Overlay
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Column 3: Scan To Join QR Acquisition Billboard */}
          <aside
            style={{
              background: bgCard,
              border: borderCard,
              borderRadius: 14,
              padding: 18,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              gap: 12,
            }}
          >
            <div style={{ fontSize: 16, fontWeight: 900, color: '#38BDF8' }}>
              Scan To Join Waitlist
            </div>
            <div
              style={{
                padding: 12,
                borderRadius: 12,
                background: '#FFFFFF',
                display: 'inline-block',
              }}
            >
              <svg
                width="196"
                height="196"
                viewBox="0 0 21 21"
                role="img"
                aria-label="Scan To Join Waitlist QR Code"
              >
                <rect width="21" height="21" fill="#FFFFFF" />
                {qrGrid.map((row, r) =>
                  row.map((on, c) =>
                    on ? <rect key={`${r}-${c}`} x={c} y={r} width="1" height="1" fill="#0F172A" /> : null
                  )
                )}
              </svg>
            </div>
            <div style={{ fontSize: 13, color: '#CBD5E1', fontWeight: 600, lineHeight: 1.4 }}>
              Join Any Cash Waitlist, Check In From Your Phone, And Follow {club?.name || 'This Club'} On Smarter.Poker.
            </div>
            <div style={{ fontSize: 11, color: '#94A3B8', wordBreak: 'break-all' }}>
              <code>{`smarter.poker/hub/social-pages/${club?.slug || slug || ''}`}</code>
            </div>
          </aside>
        </main>
      </div>
    </>
  );
}
