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
import React from 'react';
import { Users, Clock, Eye, ListPlus, RefreshCw, Trophy, Flame, MapPin, UserCheck } from 'lucide-react';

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
  const games = Array.isArray(floorData?.games) ? floorData.games : [];
  const waitlists = Array.isArray(floorData?.waitlists) ? floorData.waitlists : [];
  const highHands = Array.isArray(floorData?.high_hands) ? floorData.high_hands : [];
  const activeTournaments = Array.isArray(floorData?.active_tournaments) ? floorData.active_tournaments : [];
  const summary = floorData?.summary || page?.live_summary || {};

  const tablesRunning = Number(summary.tables_running ?? games.filter((g) => g.status === 'running').length ?? 0);
  const totalSeated = Number(summary.total_seated ?? games.reduce((sum, g) => sum + Number(g.seated_count ?? g.current_players ?? 0), 0));
  const openSeats = Number(summary.open_seats ?? games.reduce((sum, g) => sum + Math.max(0, Number(g.max_seats || 9) - Number(g.seated_count ?? g.current_players ?? 0)), 0));
  const totalWaiting = Number(summary.total_waiting ?? waitlists.reduce((sum, w) => sum + Number(w.count || 0), 0));
  const checkins24h = Number(floorData?.checkins_24h ?? summary.checkins_24h ?? 0);
  const gamesSummary = Array.isArray(summary.games_summary) ? summary.games_summary : [];
  const roomOpen = floorData?.room_open === true || summary.room_open === true || tablesRunning > 0 || totalWaiting > 0;
  const hasVenue = Boolean(floorData?.venue_id || page?.linked_venue_id || summary.venue_id);
  const friendsList = Array.isArray(friendsHere?.friends) ? friendsHere.friends : [];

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

        {/* Game/Stakes Pills + Friends Here */}
        {(gamesSummary.length > 0 || friendsList.length > 0) && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10, alignItems: 'center' }}>
            {gamesSummary.slice(0, 6).map((gs) => (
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
              </button>
            ))}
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
                {friendsList.length} Friend{friendsList.length === 1 ? '' : 's'} Here:{' '}
                {friendsList.slice(0, 3).map((f) => f.full_name || f.username || f.user_name).join(', ')}
              </span>
            )}
          </div>
        )}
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

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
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
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                <Trophy size={15} color="#22D3EE" />
                <span style={{ fontSize: 14, fontWeight: 800, color: '#F8FAFC' }}>Active Tournaments</span>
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

                  {/* Live Look Felt Seat Grid — Visible "First L." player chips (mobile-friendly!) */}
                  {!isArena && (
                    <div
                      style={{
                        padding: 14,
                        background: 'radial-gradient(ellipse at center, #0E3B2C 0%, #0A241D 70%, #0F172A 100%)',
                      }}
                    >
                      <div style={{ fontSize: 11, fontWeight: 700, color: '#CBD5E1', textTransform: 'uppercase', letterSpacing: 0.7, marginBottom: 8 }}>
                        {"Who's Playing - Seat Map"}
                      </div>
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fill, minmax(128px, 1fr))',
                          gap: 8,
                        }}
                      >
                        {Array.from({ length: maxSeats }).map((_, idx) => {
                          const seatNum = idx + 1;
                          const seat = (g.seats || []).find((s) => Number(s.seat_number) === seatNum && s.status !== 'waitlist');
                          const isOccupied = Boolean(seat);
                          const isBreak = seat?.status === 'meal_break';

                          return (
                            <div
                              key={seatNum}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 8,
                                padding: '7px 9px',
                                borderRadius: 10,
                                background: isOccupied ? 'rgba(15, 23, 42, 0.92)' : 'rgba(15, 23, 42, 0.5)',
                                border: isOccupied
                                  ? '1px solid rgba(56, 189, 248, 0.5)'
                                  : '1px dashed rgba(52, 211, 153, 0.45)',
                              }}
                            >
                              <div
                                style={{
                                  width: 26,
                                  height: 26,
                                  borderRadius: '50%',
                                  background: seat?.avatar_url
                                    ? `url(${seat.avatar_url}) center/cover`
                                    : isOccupied
                                      ? '#1877F2'
                                      : 'rgba(52, 211, 153, 0.16)',
                                  color: isOccupied ? '#FFFFFF' : '#34D399',
                                  fontSize: 11,
                                  fontWeight: 800,
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  flexShrink: 0,
                                }}
                              >
                                {!seat?.avatar_url && seatNum}
                              </div>
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div
                                  style={{
                                    fontSize: 12,
                                    fontWeight: 700,
                                    color: isOccupied ? '#F8FAFC' : '#34D399',
                                    whiteSpace: 'nowrap',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                  }}
                                >
                                  {isOccupied ? (seat.player_name || 'Seated Player') : 'Open Seat'}
                                </div>
                                <div style={{ fontSize: 10, color: '#94A3B8' }}>
                                  Seat {seatNum}{isBreak ? ' · Break' : ''}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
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

                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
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
    </div>
  );
}
