/**
 * Player Venue Discovery Page
 * Find and view poker rooms using Club Commander
 * UI: Dark industrial sci-fi gaming theme, no emojis, Inter font
 */
import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/router';
import SEOHead from '../../../../src/components/seo/SEOHead';
import HubPageSummary from '../../../../src/components/seo/HubPageSummary';
import { commanderBreadcrumbs } from '../../../../src/lib/seo/commanderBreadcrumbs';
import { fetchVenueList } from '../../../../src/lib/commander/venueSeo';
import Link from 'next/link';
import LocationEnableModal from '../../../../src/components/ui/LocationEnableModal';
import { usePersistedState } from '../../../../src/hooks/usePersistedState';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';
import PlayerLocaleSwitcher from '../../../../src/components/commander/player/PlayerLocaleSwitcher';
import VenueLiveSnapshotBadges from '../../../../src/components/commander/player/VenueLiveSnapshotBadges';
import { usePlayerLocale } from '../../../../src/lib/commander/usePlayerLocale';
import {
  MapPin,
  Search,
  Users,
  Clock,
  ChevronRight,
  Star,
  Loader2,
  Navigation
} from 'lucide-react';

function VenueCard({ venue, onQuickCheckIn }) {
  const hasActiveGames = (venue.active_games || 0) > 0;
  const locationLabel = [venue?.city, venue?.state].filter(Boolean).join(', ') || 'Live Poker Venue';

  return (
    <div className="w-full cmd-panel p-4 text-left hover:border-[#22D3EE]/30 transition-shadow">
      <Link
        href={`/hub/commander/venues/${venue.id}`}
        className="block w-full text-left"
      >
        <div className="flex items-start justify-between mb-3">
          <div className="flex-1">
            <h3 className="font-semibold text-white">{venue.name}</h3>
            <p className="text-sm text-[#9FB3C8] flex items-center gap-1">
              <MapPin className="w-4 h-4" />
              {locationLabel}
            </p>
          </div>
          {hasActiveGames && (
            <span className="cmd-badge cmd-badge-live">
              LIVE
            </span>
          )}
        </div>

        <div className="flex items-center gap-4 text-sm text-[#9FB3C8] mb-3">
          <span className="flex items-center gap-1">
            <Users className="w-4 h-4" />
            {venue.active_games || 0} Games
          </span>
          <span className="flex items-center gap-1">
            <Clock className="w-4 h-4" />
            {venue.waitlist_count || 0} Waiting
          </span>
          {venue.distance_mi && (
            <span className="flex items-center gap-1">
              <Navigation className="w-4 h-4" />
              {venue.distance_mi} Mi
            </span>
          )}
        </div>

        {venue.stakes_spread && (
          <div className="flex gap-2 mb-3">
            {venue.stakes_spread.slice(0, 3).map((stake, i) => (
              <span key={i} className="px-2 py-1 bg-[#0D192E] text-white text-xs font-medium rounded">
                {stake}
              </span>
            ))}
            {venue.stakes_spread.length > 3 && (
              <span className="px-2 py-1 bg-[#0D192E] text-[#9FB3C8] text-xs rounded">
                +{venue.stakes_spread.length - 3} More
              </span>
            )}
          </div>
        )}
      </Link>

      <div className="mb-3">
        <VenueLiveSnapshotBadges venueId={venue.id} compact />
      </div>

      <div className="flex items-center justify-between pt-3 border-t border-[#445E77] gap-3">
        <div className="flex items-center gap-2">
          {venue.rating && (
            <div className="flex items-center gap-1">
              <Star className="w-4 h-4 text-[#22D3EE] fill-[#22D3EE]" />
              <span className="text-sm font-medium text-white">{Number(venue.rating).toFixed(1)}</span>
            </div>
          )}
          <Link
            href={`/hub/commander/venues/${venue.id}`}
            className="text-xs font-semibold text-[#86DAFF] hover:underline inline-flex items-center gap-1"
          >
            View Room
            <ChevronRight className="w-4 h-4" />
          </Link>
        </div>
        <button
          type="button"
          onClick={() => onQuickCheckIn?.(venue)}
          className="cmd-btn cmd-btn-secondary px-3 py-1.5 text-xs font-semibold"
        >
          Quick Check-In
        </button>
      </div>
    </div>
  );
}

/**
 * The first fifty venues are rendered on the server (discoverability phase
 * 4, 2026-09-17): before this the server HTML was a header and a spinner, so
 * every crawler saw an empty directory. The browser still refetches for the
 * Live and Nearby filters exactly as before.
 */
export async function getServerSideProps({ res }) {
  const { venues: initialVenues, status } = await fetchVenueList(50);
  if (status === 'unavailable') {
    // The API did not answer: the browser fetches as before, and a crawler
    // is told to come back later rather than to index an empty directory.
    res.statusCode = 503;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Retry-After', '120');
  } else {
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
  }
  return { props: { initialVenues } };
}

/** Breadcrumbs plus an ItemList of the server-rendered venues, each pointing at its own page. */
function venuesJsonLd(initialVenues) {
  const crumbs = commanderBreadcrumbs('Live Poker Rooms And Venues', '/hub/commander/venues');
  if (!initialVenues.length) return crumbs;
  return [
    crumbs,
    {
      '@type': 'ItemList',
      name: 'Live Poker Rooms And Venues On Club Commander',
      numberOfItems: initialVenues.length,
      itemListElement: initialVenues.map((v, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: v.name,
        url: `https://smarter.poker/hub/commander/venues/${v.id}`,
      })),
    },
  ];
}

export default function VenueDiscoveryPage({ initialVenues = [] }) {
  const router = useRouter();
  const { t } = usePlayerLocale();

  const [loading, setLoading] = useState(initialVenues.length === 0);
  const [venues, setVenues] = useState(initialVenues);
  const serverListIsCurrent = useRef(initialVenues.length > 0);
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = usePersistedState('sp-filters-commander-venues', 'all');
  const [userLocation, setUserLocation] = useState(null);
  const [showLocationModal, setShowLocationModal] = useState(false);

  useEffect(() => {    const _c = new AbortController();

    if (filter === 'nearby' && !userLocation) {
      if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (pos) => setUserLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
          (err) => { if (err.code === 1) setShowLocationModal(true); fetchVenues(null); }
        );
        return;
      } else {
        setShowLocationModal(true);
      }
    }
    // The server already rendered the "all" list; do not replace it with a
    // spinner on mount. Any filter or location change refetches as before.
    if (serverListIsCurrent.current && filter === 'all' && !userLocation) {
      serverListIsCurrent.current = false;
      return () => _c.abort();
    }
    serverListIsCurrent.current = false;
    fetchVenues(userLocation);
    return () => _c.abort();
  }, [filter, userLocation]);

  async function fetchVenues(location) {
    setLoading(true);
    try {
      let url = `/api/commander/venues?filter=${filter}&limit=50`;
      if (location) {
        url += `&lat=${location.lat}&lng=${location.lng}&radius=100`;
      }
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const data = await res.json();

      if (data.success) {
        setVenues(data.data?.venues || []);
      }
    } catch (err) {
      console.warn('Fetch venues failed:', err);
      setVenues([]);
    } finally {
      setLoading(false);
    }
  }

  function handleVenueSelect(venue) {
    router.push(`/hub/commander/check-in/${venue.id}`);
  }

  const filteredVenues = venues.filter(v => {
    if (!searchQuery) return true;
    const query = searchQuery.toLowerCase();
    return (
      (v.name || '').toLowerCase().includes(query) ||
      (v.city || '').toLowerCase().includes(query) ||
      (v.state || '').toLowerCase().includes(query)
    );
  });

  return (
    <CommanderPageShell>
    <>
      <SEOHead
        title="Live Poker Rooms And Venues"
        description="Browse Live Poker Rooms Running Club Commander, See Which Games Are Running And How Long The Wait Is, And Join A Waitlist Before You Leave The House."
        canonical="/hub/commander/venues"
        jsonLd={venuesJsonLd(initialVenues)}
      />

      <div className="cmd-page">
        {/* Header */}
        <header className="cmd-header-full text-white">
          <div className="max-w-lg mx-auto px-4 py-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="cmd-icon-box cmd-icon-box-glow">
                <MapPin className="w-8 h-8" />
              </div>
              <h1 className="text-2xl font-bold">{t('venues_directory_title')}</h1>
            </div>

            {/* Search */}
            <div className="relative">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-[#9FB3C8]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                onKeyDown={(e) => { if (e.key === 'Escape' && (searchQuery)) { e.preventDefault(); e.stopPropagation(); setSearchQuery(''); } }}
                placeholder="Search By Name Or City..."
                className="w-full h-12 pl-12 pr-4 cmd-input"
              />
            </div>
          </div>
        </header>

        <main className="max-w-lg mx-auto px-4 py-6 space-y-4">
          <div className="flex justify-end">
            <PlayerLocaleSwitcher />
          </div>

          {/* Filters */}
          <div className="flex gap-2 overflow-x-auto pb-2">
            {[
              { value: 'all', label: 'All Venues' },
              { value: 'live', label: 'Live Games' },
              { value: 'nearby', label: 'Nearby' }
            ].map(({ value, label }) => (
              <button
                key={value}
                onClick={() => setFilter(value)}
                className={`px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${
                  filter === value
                    ? 'cmd-tab cmd-tab--active'
                    : 'cmd-tab'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Venues List */}
          {loading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="w-8 h-8 animate-spin text-[#22D3EE]" />
            </div>
          ) : filteredVenues.length === 0 ? (
            <div className="cmd-panel p-8 text-center">
              <MapPin className="w-12 h-12 text-[#8FA6BE] mx-auto mb-3" />
              <p className="text-[#9FB3C8]">No Venues Found</p>
              <p className="text-sm text-[#8FA6BE] mt-1">
                Try Adjusting Your Search Or Filters
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredVenues.map((venue) => (
                <VenueCard
                  key={venue.id}
                  venue={venue}
                  onQuickCheckIn={handleVenueSelect}
                />
              ))}
            </div>
          )}

          {/* Info */}
          <div className="text-center text-sm text-[#9FB3C8] pt-4">
            <p>Select A Venue For Live Games Or Use Quick Check-In</p>
          </div>
        </main>

        {showLocationModal && (
          <LocationEnableModal
            onClose={() => setShowLocationModal(false)}
            onRetry={() => { setShowLocationModal(false); setFilter('nearby'); }}
            onManualEntry={() => { setShowLocationModal(false); setFilter('all'); }}
          />
        )}
      </div>
      {/* Server rendered, outside every client-only wrapper: measured on
          production this page returned only navigation labels to a crawler
          (AEO phase 3, 2026-09-17). */}
      <HubPageSummary page="commander-venues" />
    </>
    </CommanderPageShell>
  );
}

VenueDiscoveryPage.getLayout = commanderPageLayout;
