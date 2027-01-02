/**
 * Venue Detail Page - View games and join waitlist
 * Reference: SCOPE_LOCK.md - Phase 1 UI Pages
 * UI: Dark industrial sci-fi gaming theme, no emojis, Inter font
 */
import { useState, useEffect, useCallback } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/router';
import CommanderDiscoverySeoHead from '../../../../src/components/commander/CommanderDiscoverySeoHead';
import Link from 'next/link';
import {
  ArrowLeft,
  MapPin,
  Phone,
  Globe,
  Users,
  Clock,
  Plus,
  RefreshCw
} from 'lucide-react';
import { useCommanderSync } from '../../../../src/lib/commander/useCommanderSync';
import { supabase } from '../../../../src/lib/supabase';
// 2026-07-25 audit fix: needed for the authenticated public-join call.
import { getAccessToken, getFreshAccessToken } from '../../../../src/lib/authUtils';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';
import PlayerLocaleSwitcher from '../../../../src/components/commander/player/PlayerLocaleSwitcher';
import VenueLiveSnapshotBadges from '../../../../src/components/commander/player/VenueLiveSnapshotBadges';
import CalendarSubscribeButton from '../../../../src/components/commander/CalendarSubscribeButton';
import LeagueCareerHallOfFamePanel from '../../../../src/components/commander/LeagueCareerHallOfFamePanel';
import { usePlayerLocale } from '../../../../src/lib/commander/usePlayerLocale';
import { safeExternalHttpUrl } from '../../../../src/lib/commander/safeExternalHttpUrl.mjs';

const ExpressDoorPassModal = dynamic(
  () => import('../../../../src/components/commander/ExpressDoorPassModal'),
  { ssr: false }
);

/**
 * Permanent 308 redirect from legacy singular `/hub/commander/venue/[id]`
 * to canonical `/hub/commander/venues/[id]` (H-26).
 */
export async function getServerSideProps({ params, query }) {
  const venueId = encodeURIComponent(String(params?.id || ''));
  const extra = new URLSearchParams();
  for (const [k, v] of Object.entries(query || {})) {
    if (k === 'id' || v == null) continue;
    if (Array.isArray(v)) v.forEach((item) => extra.append(k, String(item)));
    else extra.set(k, String(v));
  }
  const qs = extra.toString();
  return {
    redirect: {
      destination: `/hub/commander/venues/${venueId}${qs ? `?${qs}` : ''}`,
      statusCode: 308,
    },
  };
}

export default function VenueDetail() {
  const router = useRouter();
  const { id } = router.query;
  const { t } = usePlayerLocale();

  const [venue, setVenue] = useState(null);
  const [games, setGames] = useState([]);
  const [waitlists, setWaitlists] = useState([]);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(null);
  const [message, setMessage] = useState(null);

  // Fetch venue data
  const fetchData = useCallback(async (signal) => {

  if (!router.isReady) return null;

    if (!id) return;

    try {
      const fo = signal ? { signal, cache: 'no-store' } : { cache: 'no-store' };
      const [publicRes, waitlistRes] = await Promise.all([
        fetch(`/api/public/venue/${id}`, fo).catch(() => ({ ok: false })),
        fetch(`/api/commander/waitlist/venue/${id}`, fo).catch(() => ({ ok: false }))
      ]);

      const publicData = publicRes.ok ? await publicRes.json() : null;
      const waitlistData = waitlistRes.ok ? await waitlistRes.json() : null;

      if (publicData?.success && publicData.data) {
        if (publicData.data.venue) setVenue(publicData.data.venue);
        setGames(publicData.data.live_games || []);
        if (Array.isArray(publicData.data.waitlists) && publicData.data.waitlists.length > 0) {
          setWaitlists(publicData.data.waitlists.map((w) => ({
            ...w,
            estimated_wait: w.estimated_wait ?? Math.max(5, (w.count || 0) * 10),
          })));
        }
      }

      if (waitlistData?.success && Array.isArray(waitlistData.data?.waitlists) && waitlistData.data.waitlists.length > 0) {
        setWaitlists(waitlistData.data.waitlists);
      }
    } catch (error) {
      console.warn('Failed to fetch venue data:', error);
    } finally {
      setLoading(false);
    }
  }, [id, router.isReady]);

  // Commander Data Bus - instant sync when games/waitlist change
  useCommanderSync(id || '', fetchData, { entities: ['games', 'tables', 'waitlist'] });

  useEffect(() => {
    const _c = new AbortController();
    fetchData(_c.signal);
    // Auto-refresh every minute
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetchData(_c.signal);
    }, 60000);
    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && !document.hidden) fetchData(_c.signal);
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }
    return () => {
      _c.abort();
      clearInterval(interval);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [id]);
  // Realtime listener - live floor updates for venue/[id].js
  useEffect(() => {
    if (!id) return;
    const ch = supabase
      .channel(`venue-live:${id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_tables', filter: `venue_id=eq.${id}` }, () => { fetchData(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_table_sessions', filter: `venue_id=eq.${id}` }, () => { fetchData(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_waitlist', filter: `venue_id=eq.${id}` }, () => { fetchData(); })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [id, fetchData]);

  // Handle join waitlist
  async function handleJoinWaitlist(gameType, stakes) {
    // 2026-07-25 audit fix: /api/commander/waitlist POST is staff-only - players
    // must use /api/commander/waitlist/public-join with a Bearer token (same
    // endpoint + body shape as waitlist/[venueId].js).
    const token = await getFreshAccessToken();
    if (!token) {
      router.push(`/auth/login?redirect=/hub/commander/venue/${id}`);
      return;
    }

    setJoining(`${gameType}-${stakes}`);

    try {
      const res = await fetch('/api/commander/waitlist/public-join', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          venue_id: parseInt(id),
          game_type: gameType,
          stakes: stakes
        })
      });

      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const data = await res.json();

      if (data.success) {
        // 2026-07-25 audit fix: public-join may not return position/estimated_wait
        // - read them defensively instead of crashing the success path.
        setMessage({
          type: 'success',
          text: data.data?.position != null
            ? `Joined Waitlist! Position: ${data.data.position}, Est. Wait: ${data.data.estimated_wait} Minutes`
            : 'Joined Waitlist!'
        });
        fetchData();
      } else {
        setMessage({ type: 'error', text: data.error?.message || 'Failed To Join Waitlist' });
      }
    } catch (error) {
      console.warn('Failed to join waitlist:', error);
      setMessage({ type: 'error', text: 'Failed To Join Waitlist' });
    } finally {
      setTimeout(() => setMessage(null), 4000);
      setJoining(null);
    }
  }

  if (loading) {
    return (
      <div className="cmd-page flex items-center justify-center">
        <RefreshCw className="w-8 h-8 text-[#22D3EE] animate-spin" />
      </div>
    );
  }

  if (!venue) {
    return (
      <div className="cmd-page">
        <header className="cmd-header-full">
          <div className="max-w-lg mx-auto px-4 py-4">
            <h1 className="text-xl font-bold text-white">Venue Details</h1>
          </div>
        </header>
        <main className="max-w-lg mx-auto px-4 py-12">
          <div className="cmd-panel p-6 text-center">
            <p className="text-[#9FB3C8] mb-4">Venue Not Found</p>
            <Link
              href="/hub/commander"
              className="text-[#22D3EE] font-medium hover:underline"
            >
              Back To Venues
            </Link>
          </div>
        </main>
      </div>
    );
  }

  return (
    <CommanderPageShell>
    <>
      <CommanderDiscoverySeoHead
        schemaType="venue"
        entity={venue}
        title={venue?.name ? `${venue.name} Poker Room` : 'Venue Details'}
        description={
          venue?.name
            ? `Live Cash Games, Waitlists, And Tournaments At ${venue.name}${venue.city && venue.state ? ` In ${venue.city}, ${venue.state}` : ''} On Club Commander.`
            : 'Live Poker Room Games, Waitlists, And Tournaments On Club Commander.'
        }
        canonical={
          venue?.id
            ? `/hub/venues/${encodeURIComponent(String(venue.id))}`
            : id
              ? `/hub/commander/venues/${encodeURIComponent(String(id))}`
              : '/hub/commander/venues'
        }
        ogImage={venue?.cover_photo_url || venue?.logo_url}
      />

      <div className="cmd-page">
        {/* Notification Banner */}
        {message && (
          <div
            className={`fixed top-0 left-0 right-0 z-50 py-3 px-4 text-center text-white font-medium ${message.type === 'success'
                ? 'bg-[#0F172A] border-b border-[#38BDF8]/40 shadow-[0_0_15px_rgba(56,189,248,0.3)]'
                : 'bg-[#0F172A] border-b border-[#EF4444]/40 shadow-[0_0_15px_rgba(239,68,68,0.3)]'
              }`}
          >
            {message.text}
          </div>
        )}

        {/* Header */}
        <div className="cmd-back-row">
          <Link className="cmd-back-link"
            href="/hub/commander"
            >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Back
          </Link>
        </div>
        <header className="cmd-header-full">
          <div className="max-w-3xl mx-auto px-4 py-4">

            <h1 className="text-xl font-bold text-white">{venue.name}</h1>

            <div className="flex flex-wrap gap-4 mt-2 text-sm text-[#9FB3C8]">
              <span className="flex items-center gap-1">
                <MapPin className="w-4 h-4" />
                {venue.city}, {venue.state}
              </span>
              {venue.phone && (
                <a
                  href={`tel:${venue.phone}`}
                  className="flex items-center gap-1 text-[#22D3EE]"
                >
                  <Phone className="w-4 h-4" />
                  {venue.phone}
                </a>
              )}
              {safeExternalHttpUrl(venue.website) && (
                <a
                  href={safeExternalHttpUrl(venue.website)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1 text-[#22D3EE]"
                >
                  <Globe className="w-4 h-4" />
                  Website
                </a>
              )}
            </div>
          </div>
        </header>

        <main className="max-w-3xl mx-auto px-4 py-6 space-y-6">
          <div className="flex justify-end">
            <PlayerLocaleSwitcher />
          </div>

          <VenueLiveSnapshotBadges venueId={venue.id || id} />

          <ExpressDoorPassModal venueId={venue.id || id} venueName={venue.name} />

          <CalendarSubscribeButton
            venueId={venue.id || id}
            label="Venue Tournament Calendar (.ICS)"
          />

          {/* Live Games */}
          <section>
            <h2 className="text-lg font-semibold text-white mb-3">{t('hub_venues')}</h2>

            {games.length === 0 ? (
              <div className="cmd-panel p-6 text-center relative">
                <div className="cmd-rivets">
                  <div className="cmd-rivet cmd-rivet-tl" />
                  <div className="cmd-rivet cmd-rivet-tr" />
                  <div className="cmd-rivet cmd-rivet-bl" />
                  <div className="cmd-rivet cmd-rivet-br" />
                </div>
                <Users className="w-8 h-8 mx-auto mb-2 text-[#9FB3C8] opacity-50" />
                <p className="text-[#9FB3C8]">No Live Games Right Now</p>
              </div>
            ) : (
              <div className="space-y-3">
                {games.map((game) => {
                  const occupiedSeats = game.commander_seats?.filter(s => s.status === 'occupied').length || game.current_players || 0;
                  const waitlist = waitlists.find(w =>
                    w.game_type === game.game_type && w.stakes === game.stakes
                  );

                  return (
                    <div
                      key={game.id}
                      className="cmd-panel p-4 relative"
                    >
                      <div className="cmd-rivets">
                        <div className="cmd-rivet cmd-rivet-tl" />
                        <div className="cmd-rivet cmd-rivet-tr" />
                        <div className="cmd-rivet cmd-rivet-bl" />
                        <div className="cmd-rivet cmd-rivet-br" />
                      </div>
                      <div className="cmd-corner-lights">
                        <span className="cmd-light" />
                        <span className="cmd-light" />
                        <span className="cmd-light" />
                        <span className="cmd-light" />
                      </div>
                      <div className="flex items-start justify-between">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-white">
                              {game.game_type?.toUpperCase()} {game.stakes}
                            </span>
                            <span className={`cmd-badge ${game.status === 'running'
                                ? 'cmd-badge-live'
                                : 'cmd-badge-warning'
                              }`}>
                              {game.status === 'running' ? 'Running' : 'Waiting'}
                            </span>
                          </div>
                          {game.commander_tables && (
                            <p className="text-sm text-[#9FB3C8] mt-1">
                              Table {game.commander_tables.table_number}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-4 mt-3">
                        <div className="flex items-center gap-1 text-sm text-white">
                          <Users className="w-4 h-4" />
                          <span>{occupiedSeats}/{game.max_players || 9} Seated</span>
                        </div>
                        {waitlist && (
                          <div className="flex items-center gap-1 text-sm text-[#22D3EE]">
                            <Clock className="w-4 h-4" />
                            <span>{waitlist.count} Waiting</span>
                          </div>
                        )}
                      </div>

                      <button
                        onClick={() => handleJoinWaitlist(game.game_type, game.stakes)}
                        disabled={joining === `${game.game_type}-${game.stakes}`}
                        className="cmd-btn cmd-btn-primary mt-4 w-full py-3 flex items-center justify-center gap-2"
                      >
                        {joining === `${game.game_type}-${game.stakes}` ? (
                          <>
                            <RefreshCw className="w-4 h-4 animate-spin" />
                            Joining...
                          </>
                        ) : (
                          <>
                            <Plus className="w-4 h-4" />
                            Join Waitlist
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Waitlists Summary */}
          {waitlists.length > 0 && (
            <section>
              <h2 className="text-lg font-semibold text-white mb-3">Waitlists</h2>
              <div className="grid grid-cols-2 gap-3">
                {waitlists.map((wl) => (
                  <div
                    key={`${wl.game_type}-${wl.stakes}`}
                    className="cmd-panel p-4 relative"
                  >
                    <div className="cmd-rivets">
                      <div className="cmd-rivet cmd-rivet-tl" />
                      <div className="cmd-rivet cmd-rivet-tr" />
                      <div className="cmd-rivet cmd-rivet-bl" />
                      <div className="cmd-rivet cmd-rivet-br" />
                    </div>
                    <p className="font-medium text-white">
                      {wl.game_type?.toUpperCase()} {wl.stakes}
                    </p>
                    <div className="flex items-center gap-4 mt-2 text-sm text-[#9FB3C8]">
                      <span className="flex items-center gap-1">
                        <Users className="w-4 h-4" />
                        {wl.count}
                      </span>
                      <span className="flex items-center gap-1">
                        <Clock className="w-4 h-4" />
                        ~{wl.estimated_wait}m
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <LeagueCareerHallOfFamePanel
            venueId={venue.id || id}
            venueName={venue.name}
            mounted={true}
            collapsible={true}
            defaultOpen={true}
          />
        </main>
      </div>
    </>
    </CommanderPageShell>
  );
}

VenueDetail.getLayout = commanderPageLayout;
