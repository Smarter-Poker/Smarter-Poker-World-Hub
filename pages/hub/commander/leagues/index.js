/**
 * Player Leagues Page
 * Browse and join poker leagues
 * UI: Dark industrial sci-fi gaming UI with metallic chrome frames
 * Per API_REFERENCE.md: /leagues endpoints
 */
import { useState, useEffect } from 'react';
import useSWR from 'swr';
import { PUBLIC_LEAGUES_URL } from '../../../../src/lib/commanderPublicReads';
import { useRouter } from 'next/router';
import SEOHead from '../../../../src/components/seo/SEOHead';
import HubPageSummary from '../../../../src/components/seo/HubPageSummary';
import { commanderBreadcrumbs } from '../../../../src/lib/seo/commanderBreadcrumbs';
import { Trophy, Users, Calendar, ChevronRight, Search, DollarSign } from 'lucide-react';
import SkeletonLoader from '../../../../src/components/ui/SkeletonLoader';
import { usePersistedState } from '../../../../src/hooks/usePersistedState';
import { getAccessToken } from '../../../../src/lib/authUtils';
import { supabase } from '../../../../src/lib/supabase';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';

function LeagueCard({ league, onView }) {
  const statusConfig = {
    upcoming: { className: 'cmd-badge cmd-badge-primary', label: 'upcoming' },
    active: { className: 'cmd-badge cmd-badge-live', label: 'active' },
    completed: { className: 'cmd-badge cmd-badge-chrome', label: 'completed' }
  };

  const badge = statusConfig[league.status] || statusConfig.upcoming;

  return (
    <button
      onClick={() => onView(league.id)}
      className="w-full cmd-panel cmd-corner-lights p-4 text-left hover:shadow-[0_0_30px_rgba(34,211,238,0.3)] transition-all group"
    >
      {/* Corner glow lights */}
      <span className="cmd-light cmd-light-tl" />
      <span className="cmd-light cmd-light-br" />

      {/* Rivets */}
      <div className="absolute top-3 left-3"><span className="cmd-rivet cmd-rivet-sm" /></div>
      <div className="absolute top-3 right-3"><span className="cmd-rivet cmd-rivet-sm" /></div>
      <div className="absolute bottom-3 left-3"><span className="cmd-rivet cmd-rivet-sm" /></div>
      <div className="absolute bottom-3 right-3"><span className="cmd-rivet cmd-rivet-sm" /></div>

      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-3">
          <div className="cmd-icon-box w-12 h-12">
            <Trophy className="w-6 h-6" />
          </div>
          <div>
            <h3 className="font-semibold text-white">{league.name}</h3>
            <p className="text-sm text-[#9FB3C8]">{league.organizer_name || 'League Organizer'}</p>
          </div>
        </div>
        <span className={`${badge.className} capitalize`}>
          {league.status}
        </span>
      </div>

      <p className="text-sm text-[#9FB3C8] mb-3 line-clamp-2">{league.description}</p>

      <div className="flex items-center gap-4 text-sm text-[#9FB3C8] mb-3">
        <span className="flex items-center gap-1">
          <Users className="w-4 h-4" />
          {league.player_count || 0} Players
        </span>
        <span className="flex items-center gap-1">
          <Calendar className="w-4 h-4" />
          {league.events_count || 0} Events
        </span>
        {league.prize_pool > 0 && (
          <span className="flex items-center gap-1 text-[#10B981]">
            <DollarSign className="w-4 h-4" />
            {league.prize_pool.toLocaleString()}
          </span>
        )}
      </div>

      <div className="flex items-center justify-between">
        <span className="text-sm text-[#9FB3C8]">
          {league.season_start ? new Date(league.season_start).toLocaleDateString() : 'TBD'} - {league.season_end ? new Date(league.season_end).toLocaleDateString() : 'TBD'}
        </span>
        <ChevronRight className="w-5 h-5 text-[#9FB3C8]" />
      </div>
    </button>
  );
}

function MyLeagueCard({ league, onView }) {
  return (
    <button
      onClick={() => onView(league.id)}
      className="w-full cmd-panel p-4 text-left text-white border-[#22D3EE]/30 shadow-[0_0_20px_rgba(34,211,238,0.15)]"
    >
      <div className="flex items-center justify-between mb-2">
        <h3 className="font-semibold">{league.name}</h3>
        <span className="px-2 py-1 bg-[#22D3EE]/20 rounded text-xs text-[#22D3EE]">
          Rank #{league.my_rank || '--'}
        </span>
      </div>
      <div className="flex items-center gap-4 text-sm text-[#CBD5E1]">
        <span>{league.my_points || 0} Pts</span>
        <span>{league.events_played || 0} Events Played</span>
      </div>
    </button>
  );
}

export default function LeaguesPage() {
  const router = useRouter();

  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = usePersistedState('sp-filters-commander-leagues', 'all');
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);

  // Gate SWR until mounted so swrLocalStorageProvider never hydrates ahead of SSR.
  const { data: swrData, isLoading: loading, mutate: refreshLeagues } = useSWR(mounted ? '/api/commander/leagues' : null, async () => {
    const token = getAccessToken();
    const [allRes, myRes] = await Promise.all([
      // Public league list (no auth). /api/commander/leagues is staff-only
      // and answered 401 to every player.
      fetch(PUBLIC_LEAGUES_URL).catch(() => null),
      token ? fetch('/api/commander/leagues/my', { headers: { Authorization: `Bearer ${token}` } }).catch(() => null)
        : Promise.resolve(null)
    ]);
    if (!allRes?.ok) throw new Error(`Request failed (${allRes?.status || 'network error'})`);
    const all = await allRes.json();
    // Safely parse /my - it may 500 if the Commander backend has an issue
    let my = { success: false };
    try { if (myRes?.ok) my = await myRes.json(); } catch (_) { /* show leagues without personal data */ }
    // 2026-07-25 audit fix: /leagues/my returns raw commander_league_standings
    // rows (points/rank + nested commander_leagues) - map them into the shape
    // MyLeagueCard renders (id/name/my_rank/my_points/events_played). Before,
    // league.name/my_rank/my_points were always undefined and the card click
    // navigated with the standings-row id instead of the league id.
    const myRows = my.success ? (my.data?.leagues || []) : [];
    const myLeaguesMapped = myRows.map(row => ({
      id: row.league_id || row.commander_leagues?.id,
      name: row.commander_leagues?.name || 'League',
      my_rank: row.rank ?? null,
      my_points: row.points ?? 0,
      events_played: row.events_played ?? 0
    })).filter(l => l.id);
    return {
      leagues: all.success ? (all.data?.leagues || []) : [],
      myLeagues: myLeaguesMapped
    };
  });
  const leagues = swrData?.leagues || [];
  const myLeagues = swrData?.myLeagues || [];

  // Realtime listener - live updates when leagues are created/updated
  useEffect(() => {
    const ch = supabase
      .channel(`leagues-list-${Date.now()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_leagues' }, () => { refreshLeagues(); })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [refreshLeagues]);

  function handleViewLeague(leagueId) {
    router.push(`/hub/commander/leagues/${leagueId}`);
  }

  const filteredLeagues = leagues
    .filter(l => {
      if (filter === 'active') return l.status === 'active';
      if (filter === 'upcoming') return l.status === 'upcoming';
      return true;
    })
    .filter(l =>
      l.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      l.description?.toLowerCase().includes(searchQuery.toLowerCase())
    );

  return (
    <CommanderPageShell>
    <>
      <SEOHead
        title="Poker Leagues"
        description="Season Long Poker Leagues At Club Commander Venues With Points Standings, Schedules And Leaderboards For Every Member."
        canonical="/hub/commander/leagues"
        jsonLd={commanderBreadcrumbs('Poker Leagues', '/hub/commander/leagues')}
      />

      <div className="cmd-page">
        {/* Header */}
        <header className="cmd-header-full">
          <div className="max-w-lg mx-auto px-4 py-6">
            <div className="flex items-center gap-4">
              <div className="cmd-icon-box cmd-icon-box-glow w-14 h-14">
                <Trophy className="w-7 h-7" />
              </div>
              <div>
                <h1 className="text-xl font-extrabold text-white tracking-wider cmd-text-glow">
                  POKER LEAGUES
                </h1>
              </div>
              {/* Rivets */}
              <div className="ml-auto flex gap-2">
                <span className="cmd-rivet" />
                <span className="cmd-rivet" />
                <span className="cmd-rivet" />
              </div>
            </div>
          </div>
        </header>

        <main className="max-w-lg mx-auto px-4 py-6 space-y-6">
          {/* My Leagues */}
          {myLeagues.length > 0 && (
            <section>
              <h2 className="font-semibold text-white mb-3">My Leagues</h2>
              <div className="space-y-3">
                {myLeagues.map(league => (
                  <MyLeagueCard
                    key={league.id}
                    league={league}
                    onView={handleViewLeague}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Search & Filter */}
          <div className="space-y-3">
            <div className="relative">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-[#9FB3C8]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search Leagues..."
                className="cmd-input pl-12"
              />
            </div>
            <div className="flex gap-2">
              {[
                { value: 'all', label: 'All' },
                { value: 'active', label: 'Active' },
                { value: 'upcoming', label: 'Upcoming' }
              ].map(f => (
                <button
                  key={f.value}
                  onClick={() => setFilter(f.value)}
                  className={`px-4 py-2 rounded-lg text-sm font-medium ${filter === f.value
                      ? 'cmd-tab cmd-tab--active'
                      : 'cmd-tab'
                    }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* Leagues List */}
          {(loading) ? (<div style={{ padding: 24 }}><SkeletonLoader variant="card" count={4} /></div>) : filteredLeagues.length > 0 ? (
            <section>
              <h2 className="font-semibold text-white mb-3">
                {filter === 'all' ? 'All Leagues' : filter === 'active' ? 'Active Leagues' : 'Upcoming Leagues'}
              </h2>
              <div className="space-y-3">
                {filteredLeagues.map(league => (
                  <LeagueCard
                    key={league.id}
                    league={league}
                    onView={handleViewLeague}
                  />
                ))}
              </div>
            </section>
          ) : (
            <div className="cmd-panel p-8 text-center">
              <div className="cmd-icon-box mx-auto mb-3">
                <Trophy className="w-7 h-7" />
              </div>
              <p className="text-[#9FB3C8]">No Leagues Found</p>
            </div>
          )}
        </main>
      </div>
      {/* Server rendered, outside every client-only wrapper: measured on
          production this page returned only navigation labels to a crawler
          (AEO phase 3, 2026-09-17). */}
      <HubPageSummary page="commander-leagues" />
    </>
    </CommanderPageShell>
  );
}

LeaguesPage.getLayout = commanderPageLayout;
