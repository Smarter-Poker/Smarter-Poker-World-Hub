/**
 * Player Commander Hub - Browse venues and manage waitlists
 * UI: Dark industrial sci-fi gaming UI with metallic chrome frames
 */
import { useState, useEffect, useRef } from 'react';
import useSWR from 'swr';
import LocationEnableModal from '../../../src/components/ui/LocationEnableModal';
import SEOHead from '../../../src/components/seo/SEOHead';
import HubPageSummary from '../../../src/components/seo/HubPageSummary';
import Link from 'next/link';
import { MapPin, Search, RefreshCw, AlertCircle, Trophy, FileText, Shield, Zap, Radio, Users, Clock, CreditCard, Globe, Utensils, Gift, Receipt, Home } from 'lucide-react';
import VenueCard from '../../../src/components/commander/player/VenueCard';
import VenueLiveSnapshotBadges from '../../../src/components/commander/player/VenueLiveSnapshotBadges';
import WaitlistCard from '../../../src/components/commander/player/WaitlistCard';
import FreerollQualificationCard from '../../../src/components/commander/player/FreerollQualificationCard';
import PlayerLocaleSwitcher from '../../../src/components/commander/player/PlayerLocaleSwitcher';
import { usePlayerLocale } from '../../../src/lib/commander/usePlayerLocale';
import CommanderPageShell, { commanderPageLayout } from '../../../src/components/commander/CommanderPageShell';
import { supabase } from '../../../src/lib/supabase';
import { getAuthUser, getAccessToken, getFreshAccessToken } from '../../../src/lib/authUtils';
import { mapMyLeagueRows, formatMyLeagueRank, safeText } from '../../../src/lib/commanderLeagueDisplay';
import { CLUB_COMMANDER_LISTINGS } from '../../../src/lib/seo/listingProfiles.mjs';
// NOTE: PushNotificationProvider removed - _app.js OneSignalProvider covers all pages globally

export default function CommanderHub() {
  const { t } = usePlayerLocale();
  const [venues, setVenues] = useState([]);
  const [confirmLeaveId, setConfirmLeaveId] = useState(null);
  const [myWaitlists, setMyWaitlists] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [userLocation, setUserLocation] = useState(null);
  const [showLocationModal, setShowLocationModal] = useState(false);
  const [locationLoading, setLocationLoading] = useState(false);
  const [liveGames, setLiveGames] = useState([]);
  const [hasClubPage, setHasClubPage] = useState(null); // null=loading, false=no page, string=page id
  const [mounted, setMounted] = useState(false);
  const [signedInUserId, setSignedInUserId] = useState(null);

  useEffect(() => {
    setMounted(true);
    const authUser = getAuthUser();
    if (authUser?.id) setSignedInUserId(authUser.id);
  }, []);

  const { data: myActiveLeagues = [] } = useSWR(mounted && signedInUserId ? '/api/commander/leagues/my' : null, async (url) => {
    const token = await getFreshAccessToken();
    if (!token) return [];
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } }).catch(() => null);
    if (!res?.ok) return [];
    try {
      const json = await res.json();
      const rawRows = json?.data?.leagues || json?.leagues || [];
      return mapMyLeagueRows(rawRows).filter((l) => l.status === 'active').slice(0, 3);
    } catch (_) {
      return [];
    }
  }, { refreshInterval: 60000, revalidateOnFocus: false });

  async function fetchVenues() {
    try {
      let url = '/api/commander/venues?limit=30';
      if (userLocation) {
        url += `&lat=${userLocation.lat}&lng=${userLocation.lng}&radius=100`;
      }
      const token = getAccessToken();
      const headers = token ? { 'Authorization': `Bearer ${token}` } : {};
      const res = await fetch(url, { headers });
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const data = await res.json();
      if (data.success) {
        setVenues(data.data.venues || []);
      }
    } catch (err) {
      console.warn('Failed to fetch venues:', err);
      setError('Failed To Load Venues');
    } finally {
      setLoading(false);
    }
  }

  async function fetchMyWaitlists() {
    try {
      const token = getAccessToken();
      // A signed-out visitor has no lists: asking anyway was a 401 on every visit.
      if (!token) { setMyWaitlists([]); return; }
      const headers = { 'Authorization': `Bearer ${token}` };
      const res = await fetch('/api/commander/waitlist/my', { headers });
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const data = await res.json();
      if (data.success) {
        setMyWaitlists(data.data.entries || []);
      }
    } catch (err) {
      console.warn('Failed to fetch waitlists:', err);
    }
  }

  async function fetchLiveGames() {
    try {
      const token = getAccessToken();
      const headers = token ? { 'Authorization': `Bearer ${token}` } : {};
      const res = await fetch('/api/commander/games/live?limit=10', { headers });
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const data = await res.json();
      if (data.success) {
        setLiveGames(data.data?.games || []);
      }
    } catch (err) {
      console.warn('Failed to fetch live games:', err);
    }
  }

  function getUserLocation() {
    if (!navigator.geolocation) { setShowLocationModal(true); return; }
    setLocationLoading(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setUserLocation({ lat: position.coords.latitude, lng: position.coords.longitude });
        setLocationLoading(false);
      },
      (err) => { setLocationLoading(false); if (err.code === 1) setShowLocationModal(true); }
    );
  }

  useEffect(() => {
    const _ctrl = new AbortController();
    fetchVenues();
    fetchMyWaitlists();
    fetchLiveGames();
    // Check if user has a club page
    (async () => {
      try {
        const token = getAccessToken();
        if (!token) return;
        const user = getAuthUser();
        if (user) {
          const res = await fetch(`/api/social/pages?owner_id=${user.id}`, { headers: { 'Authorization': `Bearer ${token}` } });
          if (!res.ok) throw new Error(`Request failed (${res.status})`);
          const json = await res.json();
          // 2026-07-25 audit fix: /api/social/pages may return {data:{pages:[...]}}
          // or {data:[...]} - normalize both shapes (venues/[id].js handles both too).
          const pages = Array.isArray(json.data) ? json.data : (json.data?.pages || []);
          if (json.success && pages.length > 0) {
            setHasClubPage(pages[0].id);
          } else {
            setHasClubPage(false);
          }
        }
      } catch (e) { setHasClubPage(false); }
    setLocationLoading(false);
    })();
    return () => _ctrl.abort();
  }, [userLocation]);
  // Realtime listener - live updates for index.js
  // NOTE: user object not available here - use a stable channel name
  useEffect(() => {
    const user = getAuthUser();
    if (!user?.id) return;

    // PERF 2026-08-24: the commander_games UPDATE subscription below carries NO
    // filter - it cannot, since this page shows venues near the viewer rather
    // than one venue - so EVERY dealer action at EVERY venue on the platform
    // used to fire fetchVenues() + fetchLiveGames() for EVERY player sitting on
    // this page. During a busy evening that is a refetch storm proportional to
    // (platform-wide game updates) x (players viewing), which is exactly the
    // shape that saturates the database.
    //
    // Coalesce instead: a burst of updates schedules ONE refetch. Live game
    // counts are a glanceable number, so settling ~1.5s after the last change
    // is indistinguishable to the viewer and bounds the work to at most one
    // refetch per interval no matter how loud the platform gets.
    let gamesTimer = null;
    const coalescedGamesRefetch = () => {
      if (gamesTimer) clearTimeout(gamesTimer);
      gamesTimer = setTimeout(() => {
        gamesTimer = null;
        fetchVenues();
        fetchLiveGames();
      }, 1500);
    };

    const ch = supabase
      // Stable channel name. It used to embed Date.now(), so every re-run
      // produced a brand-new channel identity for the same logical subscription.
      .channel(`cmd-home-live-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_waitlist', filter: `player_id=eq.${user.id}` }, () => { fetchVenues(); fetchMyWaitlists(); })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'commander_games' }, coalescedGamesRefetch)
      .subscribe();
    return () => {
      if (gamesTimer) clearTimeout(gamesTimer);
      supabase.removeChannel(ch);
    };
  }, [userLocation]);

  const isLeavingRef = useRef(false);

  async function handleLeaveWaitlist(entryId) {
    if (confirmLeaveId !== entryId) {
      setConfirmLeaveId(entryId);
      setTimeout(() => setConfirmLeaveId(null), 4000);
      return;
    }
    
    if (isLeavingRef.current) return;
    isLeavingRef.current = true;
    
    setConfirmLeaveId(null);
    try {
      const token = getAccessToken();
      const headers = token ? { 'Authorization': `Bearer ${token}` } : {};
      const res = await fetch(`/api/commander/waitlist/${entryId}`, { method: 'DELETE', headers });
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const data = await res.json();
      if (data.success) fetchMyWaitlists();
    } catch (err) {
      console.warn('Failed to leave waitlist:', err);
    } finally {
      isLeavingRef.current = false;
    }
  }

  const filteredVenues = venues.filter(venue =>
    venue.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    venue.city?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <>
      {/* DISCOVERABILITY 2026-09-16: every /hub/commander page shipped
          `noindex` with the placeholder site description, so Club Commander
          did not exist to Google. The player-facing pages that need no
          session (this hub, venues, tournaments, home games, leagues, the
          FAQ, responsible gaming) are now indexable with their own
          description, canonical and schema. Pages that show one player's
          own data (rewards, services, profile, history...) stay noindex. */}
      <SEOHead
        title="Poker Waitlists And Tournaments Near You"
        description="Find Live Poker Rooms Near You, Join Waitlists Remotely, Register For Tournaments And Home Games, Track Leagues And Earn Rewards At Venues Running Club Commander On Smarter.Poker."
        canonical="/hub/commander"
        jsonLd={[
          {
            '@type': 'SoftwareApplication',
            '@id': 'https://smarter.poker/hub/commander#app',
            name: 'Club Commander',
            sameAs: [...CLUB_COMMANDER_LISTINGS],
            url: 'https://smarter.poker/hub/commander',
            applicationCategory: 'BusinessApplication',
            applicationSubCategory: 'Poker Room Management',
            operatingSystem: 'Web, iOS, Android',
            isAccessibleForFree: true,
            offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
            publisher: { '@type': 'Organization', name: 'Smarter.Poker', url: 'https://smarter.poker' },
            description:
              'Live poker room management for venues and players: remote waitlists, table and seat management, tournament registration and clocks, home games, leagues, dealer rotation, cashier and player rewards.',
            featureList: [
              'Remote Waitlists',
              'Live Game Boards',
              'Tournament Registration And Clock',
              'Home Games',
              'Poker Leagues',
              'Player Rewards And Comps',
              'Responsible Gaming Tools',
            ],
          },
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: 'https://smarter.poker' },
              { '@type': 'ListItem', position: 2, name: 'Club Commander', item: 'https://smarter.poker/hub/commander' },
            ],
          },
        ]}
      />

      <CommanderPageShell>
      <div className="cmd-page">
        {/* #SMARTERDESIGN page image header (scene, hamburger and painted help from CommanderPageShell) */}
        <header className="cmd-header-full sticky top-0 z-50">
          <div className="max-w-3xl mx-auto px-4 py-5">
            <div className="flex items-center gap-4">
              <div className="cmd-icon-box cmd-icon-box-glow w-14 h-14">
                <Zap className="w-7 h-7" />
              </div>
              <div>
                <h1 className="text-2xl font-extrabold text-white tracking-wider cmd-text-glow">{t('hub_title')}</h1>
              </div>
            </div>
          </div>
        </header>

        <main className="max-w-3xl mx-auto px-4 py-8 space-y-8">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <Link
              href={hasClubPage ? `/hub/social-media?viewPage=${hasClubPage}` : '/hub/social-media?createPage=true'}
              className="min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#0A192F] hover:bg-[#1054AE]/25 border border-[#445E77] hover:border-[#86DAFF] text-xs font-bold text-[#D7E5F8] transition-colors"
            >
              <Globe className="w-4 h-4 text-[#86DAFF]" aria-hidden="true" />
              <span>{hasClubPage ? 'Manage Club Page' : 'Create Club Page'}</span>
            </Link>
            <PlayerLocaleSwitcher />
          </div>

          {/* 12-Tile #SMARTERDESIGN Club Commander Player Launcher Grid */}
          <section data-testid="commander-hub-12-tile-launcher" className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
            {[
              { href: '/hub/commander/player-card', icon: CreditCard, label: t('hub_my_card'), sub: 'Check In' },
              { href: '/hub/commander/venues', icon: MapPin, label: t('hub_venues'), sub: 'Live Waitlists' },
              { href: '/hub/commander/tournaments', icon: Trophy, label: t('hub_tournaments'), sub: 'Clocks & Seats' },
              { href: '/hub/commander/services', icon: Utensils, label: t('hub_services'), sub: 'Menu & Comps' },
              { href: '/hub/commander/rewards', icon: Gift, label: t('hub_rewards'), sub: 'Redeem Points' },
              { href: '/hub/commander/history', icon: Clock, label: t('hub_history'), sub: 'Bankroll Sync' },
              { href: '/hub/commander/hand-history', icon: FileText, label: t('hub_hand_history'), sub: 'GTO Review' },
              { href: '/hub/commander/tax-center', icon: Receipt, label: t('hub_tax_center'), sub: 'W-2G & Seats' },
              { href: '/hub/commander/leagues', icon: Trophy, label: t('hub_leagues'), sub: 'Standings' },
              { href: '/hub/commander/squads', icon: Users, label: t('hub_squads'), sub: 'Group Queue' },
              { href: '/hub/commander/home-games', icon: Home, label: t('hub_home_games'), sub: 'Private Clubs' },
              { href: '/hub/commander/responsible-gaming', icon: Shield, label: t('hub_rg_faq'), sub: 'Safety & Help' },
            ].map(({ href, icon: Icon, label, sub }) => (
              <Link
                key={href}
                href={href}
                className="min-h-[112px] cmd-panel p-4 hover:border-[#86DAFF] transition-all group text-center flex flex-col items-center justify-center"
              >
                <div className="cmd-icon-box w-12 h-12 mx-auto mb-3">
                  <Icon className="w-6 h-6 text-[#86DAFF]" aria-hidden="true" />
                </div>
                <p className="font-bold text-[#F2F7FF] text-sm group-hover:text-[#86DAFF] transition-colors leading-snug">{label}</p>
                <p className="text-xs text-[#D7E5F8]/75 font-semibold mt-1">{sub}</p>
              </Link>
            ))}
          </section>

          {/* Live Freeroll Qualification Progress Tracker */}
          <FreerollQualificationCard />

          {/* My Active Leagues */}
          {Array.isArray(myActiveLeagues) && myActiveLeagues.length > 0 && (
            <section
              data-testid="hub-home-my-active-leagues"
              aria-label="My Active Leagues"
              className="cmd-panel p-4 space-y-3 border-[#22D3EE]/35"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Trophy className="w-5 h-5 text-[#22D3EE]" aria-hidden="true" />
                  <h2 className="text-base font-bold text-white">My Active Leagues</h2>
                </div>
                <Link
                  href="/hub/commander/leagues"
                  className="text-xs font-semibold text-[#86DAFF] hover:underline"
                >
                  All Leagues
                </Link>
              </div>
              <div className="divide-y divide-[#445E77]/60">
                {myActiveLeagues.slice(0, 3).map((league) => (
                  <div key={league.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <p className="font-semibold text-white truncate">
                        {safeText(league.name, 'Poker League')}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        <span className="px-2 py-0.5 rounded text-xs font-semibold bg-[#0D192E] text-[#22D3EE] border border-[#22D3EE]/40">
                          {formatMyLeagueRank(league.rank, league.total_players)}
                        </span>
                        {league.clinched ? (
                          <span className="px-2 py-0.5 rounded text-xs font-semibold bg-[#5B9DFF]/20 text-[#5B9DFF] border border-[#5B9DFF]/40">
                            Clinched
                          </span>
                        ) : league.qualified ? (
                          <span className="px-2 py-0.5 rounded text-xs font-semibold bg-[#22D3EE]/15 text-[#22D3EE] border border-[#22D3EE]/40">
                            Qualified
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded text-xs font-semibold bg-[#1054AE]/25 text-[#86DAFF] border border-[#1981EC]/50">
                            In Contention
                          </span>
                        )}
                      </div>
                    </div>
                    <Link
                      href={`/hub/commander/leagues/${league.id}`}
                      className="cmd-btn cmd-btn-secondary px-3 py-2 text-xs font-semibold shrink-0 whitespace-nowrap"
                    >
                      View My Season
                    </Link>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* My Waitlists */}
          {myWaitlists.length > 0 && (
            <section>
              <div className="flex items-center gap-3 mb-4">
                <div className="cmd-badge cmd-badge-live">
                  <span className="cmd-live-dot" style={{ width: 8, height: 8 }} />
                  MY WAITLISTS
                </div>
              </div>
              <div className="space-y-4">
                {myWaitlists.map((entry) => (
                  <WaitlistCard
                    key={entry.waitlist_entry.id}
                    entry={entry}
                    onLeave={() => handleLeaveWaitlist(entry.waitlist_entry.id)}
                    confirmingLeave={confirmLeaveId === entry.waitlist_entry.id}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Live Games */}
          {liveGames.length > 0 && (
            <section>
              <div className="flex items-center gap-3 mb-4">
                <div className="cmd-badge cmd-badge-live">
                  <span className="cmd-live-dot" style={{ width: 8, height: 8 }} />
                  LIVE GAMES NOW
                </div>
              </div>
              <div className="space-y-3">
                {liveGames.slice(0, 5).map((game) => (
                  <div key={game.id} className="cmd-panel p-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-semibold text-white">
                          {game.stakes} {game.game_type?.toUpperCase() || 'NLHE'}
                        </p>
                        <p className="text-sm text-[#9FB3C8]">
                          {game.poker_venues?.name || 'Unknown Venue'}
                          {game.poker_venues?.city && ` - ${game.poker_venues.city}, ${game.poker_venues.state}`}
                        </p>
                        <div className="flex items-center gap-3 text-sm text-[#9FB3C8] mt-1">
                          <span className="flex items-center gap-1">
                            <Users className="w-3 h-3" />
                            {game.player_count || 0}/{game.max_players || 9}
                          </span>
                          {game.waitlist_count > 0 && (
                            <span className="text-[#22D3EE] flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {game.waitlist_count} Waiting
                            </span>
                          )}
                          <span className={`text-xs font-medium ${game.status === 'running' ? 'text-[#F4F8FF]' : 'text-[#22D3EE]'}`}>
                            {game.status === 'running' ? 'Running' : 'Starting'}
                          </span>
                        </div>
                      </div>
                      {game.poker_venues?.id && (
                        <Link
                          href={`/hub/commander/venues/${game.poker_venues.id}`}
                          className="cmd-btn cmd-btn-secondary px-3 py-2 text-sm"
                        >
                          View
                        </Link>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Search */}
          <section>
            <div className="flex gap-4">
              <div className="flex-1 relative">
                <Search className="absolute left-5 top-1/2 transform -translate-y-1/2 w-5 h-5 text-[#9FB3C8]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  onKeyDown={(e) => { if (e.key === 'Escape' && (searchQuery)) { e.preventDefault(); e.stopPropagation(); setSearchQuery(''); } }}
                  placeholder="Search Venues..."
                  className="cmd-input pl-14"
                />
              </div>
              <button
                onClick={getUserLocation}
                disabled={locationLoading}
                className="cmd-btn cmd-btn-secondary"
                title="Use My Location"
              >
                {locationLoading ? (
                  <RefreshCw className="w-5 h-5 animate-spin" />
                ) : (
                  <MapPin className="w-5 h-5" />
                )}
              </button>
            </div>
            {userLocation && (
              <div className="mt-4">
                <span className="cmd-badge cmd-badge-live">
                  <MapPin className="w-4 h-4" />
                  NEAR YOU
                </span>
              </div>
            )}
          </section>

          {/* Glow strip separator */}
          <div className="cmd-glow-strip" />

          {/* Venues */}
          <section>
            <div className="flex items-center gap-3 mb-5">
              <div className="cmd-header-bar">
                <Radio className="w-5 h-5 text-[#22D3EE]" />
                <span className="cmd-header-bar-text">VENUES WITH LIVE GAMES</span>
              </div>
            </div>

            {loading ? (
              <div className="space-y-4">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="cmd-panel p-6 animate-pulse">
                    <div className="flex items-center gap-4">
                      <div className="w-14 h-14 rounded-full bg-[#1A2E4A]" />
                      <div className="flex-1">
                        <div className="h-6 bg-[#1A2E4A] rounded w-1/3 mb-3" />
                        <div className="h-4 bg-[#1A2E4A] rounded w-1/4" />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : error ? (
              <div className="cmd-panel cmd-corner-lights p-10 text-center">
                <span className="cmd-light cmd-light-tl" />
                <span className="cmd-light cmd-light-tr" />
                <span className="cmd-light cmd-light-bl" />
                <span className="cmd-light cmd-light-br" />
                <div className="cmd-icon-box mx-auto mb-5" style={{ borderColor: '#EF4444', color: '#EF4444' }}>
                  <AlertCircle className="w-7 h-7" />
                </div>
                <p className="text-[#CBD5E1] font-semibold text-lg">{error}</p>
                <button onClick={fetchVenues} className="cmd-btn cmd-btn-primary mt-6">
                  RETRY CONNECTION
                </button>
              </div>
            ) : filteredVenues.length === 0 ? (
              <div className="cmd-panel cmd-corner-lights p-10 text-center">
                <span className="cmd-light cmd-light-tl" />
                <span className="cmd-light cmd-light-tr" />
                <span className="cmd-light cmd-light-bl" />
                <span className="cmd-light cmd-light-br" />
                <div className="cmd-icon-box mx-auto mb-5">
                  <MapPin className="w-7 h-7" />
                </div>
                <p className="text-[#CBD5E1] font-semibold text-lg">
                  {searchQuery ? 'No Venues Match Your Search' : 'No Poker Venues Found'}
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {filteredVenues.map((venue) => {
                  const venueGames = liveGames.filter(g =>
                    g.venue_id === venue.id || g.poker_venues?.id === venue.id
                  );
                  const waitlistCounts = {};
                  venueGames.forEach(g => {
                    const key = `${g.game_type}-${g.stakes}`;
                    if (g.waitlist_count) waitlistCounts[key] = g.waitlist_count;
                  });
                  return (
                    <div key={venue.id} className="space-y-2">
                      <VenueCard venue={venue} games={venueGames} waitlistCounts={waitlistCounts} />
                      <VenueLiveSnapshotBadges venueId={venue.id} compact />
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Divider */}
          <div className="cmd-divider" />

          {/* Footer */}
          <div className="text-center pb-8">
            <p className="text-xs text-[#9FB3C8] uppercase tracking-[0.3em] mb-2">Powered By</p>
            <p className="text-xl font-extrabold cmd-text-chrome tracking-wider">CLUB COMMANDER</p>
          </div>
        </main>

        {showLocationModal && (
          <LocationEnableModal
            onClose={() => setShowLocationModal(false)}
            onRetry={() => { setShowLocationModal(false); getUserLocation(); }}
            onManualEntry={() => setShowLocationModal(false)}
          />
        )}
      </div>
      </CommanderPageShell>
      {/* Server rendered, outside every client-only wrapper: measured on
          production this page returned only navigation labels to a crawler
          (AEO phase 3, 2026-09-17). */}
      <HubPageSummary page="commander" />
    </>
  );
}

CommanderHub.getLayout = commanderPageLayout;
