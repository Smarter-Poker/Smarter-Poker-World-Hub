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
import { Trophy, Users, Calendar, ChevronRight, Search, DollarSign, Award, Layers } from 'lucide-react';
import SkeletonLoader from '../../../../src/components/ui/SkeletonLoader';
import { usePersistedState } from '../../../../src/hooks/usePersistedState';
import { getAccessToken } from '../../../../src/lib/authUtils';
import { supabase } from '../../../../src/lib/supabase';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';
import {
  parseScoringConfig,
  getScoringLabel,
  formatShortDate,
  formatPrizePoolSummary,
  safeText,
} from '../../../../src/lib/commanderLeagueDisplay';

function LeagueCard({ league, onView }) {
  const statusConfig = {
    upcoming: { className: 'cmd-badge cmd-badge-primary', label: 'Upcoming' },
    active: { className: 'cmd-badge cmd-badge-live', label: 'Active' },
    completed: { className: 'cmd-badge cmd-badge-chrome', label: 'Completed' }
  };

  const badge = statusConfig[league.status] || statusConfig.upcoming;
  const cfg = parseScoringConfig(league.scoring_system);
  const scoringLabel = getScoringLabel(league.scoring_system);
  const prize = formatPrizePoolSummary(league);
  const seasonLabel = safeText(league.season, '').trim();
  const championName = safeText(league.champion_name, '').trim();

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

      <div className="flex items-start justify-between gap-2 mb-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="cmd-icon-box w-12 h-12 shrink-0">
            <Trophy className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h3 className="font-semibold text-white truncate">{safeText(league.name, 'Poker League')}</h3>
            <p className="text-sm text-[#9FB3C8] truncate">
              {safeText(league.organizer_name || league.venue_name, 'League Organizer')}
            </p>
          </div>
        </div>
        <span className={`${badge.className} capitalize shrink-0`}>
          {badge.label}
        </span>
      </div>

      {/* Season, Scoring Formula & Championship Badges */}
      <div className="flex flex-wrap items-center gap-2 mb-3">
        {seasonLabel && (
          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-[#0D192E] text-[#86DAFF] border border-[#445E77]">
            {seasonLabel}
          </span>
        )}
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-[#0D192E] text-[#CBD5E1] border border-[#445E77]">
          <Layers className="w-3 h-3 text-[#22D3EE]" aria-hidden="true" />
          {scoringLabel}
        </span>
        {cfg.championship_enabled && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-[#22D3EE]/15 text-[#22D3EE] border border-[#22D3EE]/40">
            <Award className="w-3 h-3" aria-hidden="true" />
            Championship Final
          </span>
        )}
        {championName && league.status === 'completed' && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/40">
            Champion: {championName}
          </span>
        )}
      </div>

      {league.description && (
        <p className="text-sm text-[#9FB3C8] mb-3 line-clamp-2">{safeText(league.description)}</p>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-[#9FB3C8] mb-3">
        <span className="flex items-center gap-1">
          <Users className="w-4 h-4" aria-hidden="true" />
          {(Number(league.player_count) || 0).toLocaleString()} Players
        </span>
        <span className="flex items-center gap-1">
          <Calendar className="w-4 h-4" aria-hidden="true" />
          {(Number(league.events_count) || 0).toLocaleString()} Events
        </span>
        {prize.primaryText && (
          <span className="flex items-center gap-1 text-[#10B981] font-medium">
            <DollarSign className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{prize.primaryText}</span>
            {prize.detailText && (
              <span className="text-xs text-[#9FB3C8] font-normal">/ {prize.detailText}</span>
            )}
          </span>
        )}
      </div>

      <div className="flex items-center justify-between pt-2 border-t border-[#445E77]/40">
        <span className="text-xs text-[#9FB3C8]">
          {formatShortDate(league.season_start)} - {formatShortDate(league.season_end)}
        </span>
        <ChevronRight className="w-5 h-5 text-[#9FB3C8] group-hover:text-[#22D3EE] transition-colors" />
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
      <div className="flex items-center justify-between gap-2 mb-2">
        <h3 className="font-semibold truncate">{safeText(league.name, 'League')}</h3>
        <div className="flex items-center gap-1.5 shrink-0">
          {league.clinched ? (
            <span className="px-2 py-0.5 bg-[#10B981]/20 border border-[#10B981]/40 rounded text-xs font-medium text-[#10B981]">
              Clinched
            </span>
          ) : league.qualified ? (
            <span className="px-2 py-0.5 bg-[#22D3EE]/20 border border-[#22D3EE]/40 rounded text-xs font-medium text-[#22D3EE]">
              Qualified
            </span>
          ) : null}
          <span className="px-2 py-1 bg-[#22D3EE]/20 rounded text-xs text-[#22D3EE] font-semibold">
            Rank #{league.my_rank || '--'}
          </span>
        </div>
      </div>
      <div className="flex items-center gap-4 text-sm text-[#CBD5E1]">
        <span>{(Number(league.my_points) || 0).toLocaleString()} Pts</span>
        <span>{Number(league.events_played) || 0} Events Played</span>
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
    // MyLeagueCard renders (id/name/my_rank/my_points/events_played).
    const myRows = my.success ? (my.data?.leagues || []) : [];
    const myLeaguesMapped = myRows.map(row => ({
      id: row.league_id || row.commander_leagues?.id,
      name: row.commander_leagues?.name || 'League',
      my_rank: row.rank ?? null,
      my_points: row.points ?? 0,
      events_played: row.events_played ?? 0,
      qualified: Boolean(row.qualified),
      clinched: Boolean(row.clinched),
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

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredLeagues = leagues
    .filter(l => {
      if (filter === 'active') return l.status === 'active';
      if (filter === 'upcoming') return l.status === 'upcoming';
      if (filter === 'completed') return l.status === 'completed';
      return true;
    })
    .filter(l => {
      if (!normalizedQuery) return true;
      const nameMatch = safeText(l.name).toLowerCase().includes(normalizedQuery);
      const descMatch = safeText(l.description).toLowerCase().includes(normalizedQuery);
      const seasonMatch = safeText(l.season).toLowerCase().includes(normalizedQuery);
      const formulaMatch = getScoringLabel(l.scoring_system).toLowerCase().includes(normalizedQuery);
      return nameMatch || descMatch || seasonMatch || formulaMatch;
    });

  const sectionHeading = filter === 'active'
    ? 'Active Leagues'
    : filter === 'upcoming'
      ? 'Upcoming Leagues'
      : filter === 'completed'
        ? 'Completed Leagues'
        : 'All Leagues';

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
            <div className="flex flex-wrap gap-2">
              {[
                { value: 'all', label: 'All' },
                { value: 'active', label: 'Active' },
                { value: 'upcoming', label: 'Upcoming' },
                { value: 'completed', label: 'Completed' }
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
                {sectionHeading}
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
