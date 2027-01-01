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
import CommanderDiscoverySeoHead from '../../../../src/components/commander/CommanderDiscoverySeoHead';
import HubPageSummary from '../../../../src/components/seo/HubPageSummary';
import { commanderBreadcrumbs } from '../../../../src/lib/seo/commanderBreadcrumbs';
import { Trophy, Users, Calendar, CalendarPlus, ChevronRight, ChevronDown, Search, DollarSign, Award, Layers, AlertCircle, RefreshCw, Crown } from 'lucide-react';
import SkeletonLoader from '../../../../src/components/ui/SkeletonLoader';
import { usePersistedState } from '../../../../src/hooks/usePersistedState';
import { getFreshAccessToken } from '../../../../src/lib/authUtils';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';
import LeagueCareerHallOfFamePanel from '../../../../src/components/commander/LeagueCareerHallOfFamePanel';
import CalendarSubscribeButton from '../../../../src/components/commander/CalendarSubscribeButton';
import PlayerLocaleSwitcher from '../../../../src/components/commander/player/PlayerLocaleSwitcher';
import { usePlayerLocale } from '../../../../src/lib/commander/usePlayerLocale';
import {
  parseScoringConfig,
  getScoringLabel,
  formatShortDate,
  formatPrizePoolSummary,
  safeText,
  formatOrdinal,
  mapMyLeagueRows,
  formatMyLeagueRank,
  normalizeLeagueRankings,
  buildLeaguesDirectorySchemas,
  buildLeagueCalendarUrl,
  formatDivisionLabel,
  buildVenueCareerLeaderboardUrl,
  normalizeCareerLeaders,
  resolveLeagueVenueId,
  LeagueLoadError,
} from '../../../../src/lib/commanderLeagueDisplay';

const LEAGUE_RANKINGS_URL = '/api/commander/public/league-rankings?limit=50';
const RANKINGS_SHOWN = 25;

// Public, no auth: the Smarter.Poker Rankings across every league.
async function fetchLeagueRankings(url) {
  const res = await fetch(url).catch(() => null);
  if (!res?.ok) throw new LeagueLoadError(res?.status || 0);
  const body = await res.json();
  return normalizeLeagueRankings(body?.success === false ? {} : (body?.data ?? body), RANKINGS_SHOWN);
}

// Public, no auth: All-Time Venue Career Leaders for a specific venue.
async function fetchVenueCareerLeaders(url) {
  const res = await fetch(url).catch(() => null);
  if (!res?.ok) throw new LeagueLoadError(res?.status || 0);
  const body = await res.json();
  return normalizeCareerLeaders(body?.success === false ? {} : (body?.data ?? body));
}

function AllTimeVenueLeadersSection({ venues, selectedVenueId, onSelectVenue, mounted }) {
  const [open, setOpen] = useState(false);
  const activeVenueId = selectedVenueId || venues[0]?.id || '';
  const { data: careerData, error: careerError, isLoading: careerLoading, mutate: retryCareerLeaders } = useSWR(mounted && open && activeVenueId ? buildVenueCareerLeaderboardUrl(activeVenueId, 15) : null, fetchVenueCareerLeaders);

  if (!activeVenueId) return null;
  const leaders = careerData?.leaders || [];
  const seasonsCounted = careerData?.seasons_counted || 0;

  return (
    <section aria-label="All-Time Venue Leaders" data-testid="all-time-venue-leaders" className="cmd-panel p-4 space-y-3">
      <button
        type="button"
        data-testid="all-time-venue-leaders-toggle"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-2 text-left"
      >
        <span className="flex items-center gap-2 font-semibold text-white">
          <Crown className="w-5 h-5 text-[#22D3EE]" aria-hidden="true" />
          <span>All-Time Venue Leaders</span>
        </span>
        <ChevronDown className={`w-4 h-4 text-[#9FB3C8] transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>

      {open && (
        <div className="pt-2 border-t border-[#445E77]/60 space-y-3">
          {venues.length > 1 && (
            <div>
              <label htmlFor="venue-career-select" className="block text-xs text-[#9FB3C8] mb-1">
                Select Venue
              </label>
              <select
                id="venue-career-select"
                value={activeVenueId}
                onChange={(e) => onSelectVenue(e.target.value)}
                className="w-full h-11 rounded-lg bg-[#0D192E] border border-[#445E77] px-3 text-sm text-white focus:outline-none focus:border-[#22D3EE]"
              >
                {venues.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {seasonsCounted > 0 && (
            <p className="text-xs text-[#9FB3C8]">
              Across {seasonsCounted.toLocaleString()} {seasonsCounted === 1 ? 'Season' : 'Seasons'}
            </p>
          )}

          {careerLoading ? (
            <p className="text-sm text-[#9FB3C8]">Loading Venue Leaders...</p>
          ) : careerError ? (
            <div className="flex items-center justify-between gap-3" role="alert">
              <p className="text-sm text-[#9FB3C8]">Venue Leaders Could Not Load</p>
              <button
                type="button"
                data-testid="all-time-venue-leaders-retry"
                onClick={() => retryCareerLeaders()}
                className="cmd-btn cmd-btn-secondary h-9 px-3 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                Retry
              </button>
            </div>
          ) : leaders.length === 0 ? (
            <p className="text-sm text-[#9FB3C8]">No Career Leaders Recorded Yet</p>
          ) : (
            <ol className="divide-y divide-[#445E77]/60">
              {leaders.map((leader, idx) => (
                <li key={`${leader.rank}-${leader.player_name}-${idx}`} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${leader.rank === 1
                      ? 'bg-[#22D3EE] text-[#040D18]'
                      : 'bg-[#0D192E] text-[#9FB3C8] border border-[#445E77]'
                      }`}>
                      {leader.rank}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">{leader.player_name}</p>
                      <p className="text-xs text-[#9FB3C8] truncate">
                        {leader.titles} {leader.titles === 1 ? 'Title' : 'Titles'} · {leader.career_wins} {leader.career_wins === 1 ? 'Win' : 'Wins'}
                      </p>
                    </div>
                  </div>
                  <p className="text-sm font-bold text-[#22D3EE] shrink-0">
                    {leader.lifetime_points.toLocaleString()} Pts
                  </p>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </section>
  );
}

function ErrorPanel({ message, onRetry }) {
  return (
    <div className="cmd-panel p-6 text-center space-y-3" role="alert">
      <div className="cmd-icon-box mx-auto">
        <AlertCircle className="w-7 h-7" aria-hidden="true" />
      </div>
      <p className="text-white font-medium">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="cmd-btn cmd-btn-primary h-11 px-5 font-semibold inline-flex items-center justify-center gap-2"
      >
        <RefreshCw className="w-4 h-4" aria-hidden="true" />
        Retry
      </button>
    </div>
  );
}

function LeagueRankingsSection({ data, error, loading, onRetry }) {
  if (loading && !data) return null;
  if (error && !data) {
    return (
      <section aria-label="Smarter.Poker Rankings">
        <h2 className="font-semibold text-white mb-3">Smarter.Poker Rankings</h2>
        <ErrorPanel message="Rankings Could Not Load" onRetry={onRetry} />
      </section>
    );
  }
  const rankings = data?.rankings || [];
  if (rankings.length === 0) return null;
  return (
    <section aria-label="Smarter.Poker Rankings">
      <div className="flex items-baseline justify-between gap-2 mb-3">
        <h2 className="font-semibold text-white">Smarter.Poker Rankings</h2>
        {data.players_ranked > 0 && (
          <span className="text-xs text-[#9FB3C8]">
            {data.players_ranked.toLocaleString()} Players / {data.leagues_counted.toLocaleString()} Leagues
          </span>
        )}
      </div>
      <div className="cmd-panel overflow-hidden p-0">
        <ol className="divide-y divide-[#445E77]/60">
          {rankings.map(r => (
            <li key={`${r.rank}-${r.name}`} className="flex items-center justify-between gap-3 p-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold shrink-0 ${r.rank === 1
                  ? 'bg-[#22D3EE] text-[#040D18]'
                  : 'bg-[#0D192E] text-[#9FB3C8] border border-[#445E77]/60'
                  }`}>
                  {r.rank}
                </span>
                <div className="min-w-0">
                  <p className="font-medium text-white truncate">{r.name}</p>
                  <p className="text-xs text-[#9FB3C8] truncate">
                    {r.leagues} {r.leagues === 1 ? 'League' : 'Leagues'} · {r.events} Events · {r.wins} Wins
                    {r.league_leads > 0 ? ` · Leads ${r.league_leads}` : ''}
                  </p>
                  {r.best_finish && (
                    <p className="text-xs text-[#8FA6BE] truncate">
                      Best: {formatOrdinal(r.best_finish.rank)}{r.best_finish.field ? ` Of ${r.best_finish.field}` : ''}
                      {r.best_finish.league ? ` In ${r.best_finish.league}` : ''}
                    </p>
                  )}
                </div>
              </div>
              <p className="font-bold text-[#22D3EE] shrink-0">
                {r.rating.toLocaleString(undefined, { maximumFractionDigits: 1 })}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function LeagueCard({ league, onView }) {
  const statusConfig = {
    upcoming: { className: 'cmd-badge cmd-badge-primary', label: 'Upcoming' },
    active: { className: 'cmd-badge cmd-badge-live', label: 'Active' },
    completed: { className: 'cmd-badge cmd-badge-chrome', label: 'Completed' }
  };

  const badge = statusConfig[league.status] || statusConfig.upcoming;
  const cfg = parseScoringConfig(league.scoring_system);
  const scoringLabel = getScoringLabel(league.scoring_system);
  // The public list sends prize_pool only (no accrued pool, organizer or venue).
  const prize = formatPrizePoolSummary({ prize_pool: league.prize_pool });
  const seasonLabel = safeText(league.season, '').trim();
  const championName = safeText(league.champion_name, '').trim();
  const divisionBadge = formatDivisionLabel(league.division || (cfg.wildcard_enabled ? 'wildcard' : (cfg.divisions_enabled ? 'championship' : '')), 'en');
  const calendarUrl = buildLeagueCalendarUrl(league.id);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onView(league.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onView(league.id);
        }
      }}
      className="w-full cmd-panel cmd-corner-lights p-4 text-left hover:shadow-[0_0_30px_rgba(34,211,238,0.3)] transition-all group cursor-pointer"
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
            {seasonLabel && (
              <p className="text-sm text-[#9FB3C8] truncate">{seasonLabel}</p>
            )}
          </div>
        </div>
        <span className={`${badge.className} capitalize shrink-0`}>
          {badge.label}
        </span>
      </div>

      {/* Season, Scoring Formula & Championship Badges */}
      <div className="flex flex-wrap items-center gap-2 mb-3">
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
        {divisionBadge && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-[#1054AE]/25 text-[#86DAFF] border border-[#1981EC]/50">
            {divisionBadge}
          </span>
        )}
        {championName && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-[#38BDF8]/15 text-[#38BDF8] border border-[#38BDF8]/40">
            <Crown className="w-3 h-3" aria-hidden="true" />
            {league.status === 'completed' ? 'Champion' : 'Reigning Champion'}: {championName}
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
          <span className="flex items-center gap-1 text-[#38BDF8] font-medium">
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
        <div className="flex items-center gap-2">
          {calendarUrl && league.status !== 'completed' && (
            <a
              href={calendarUrl}
              download
              onClick={(e) => e.stopPropagation()}
              aria-label={`Add ${safeText(league.name, 'League')} Schedule To Calendar`}
              title="Add To Calendar"
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium bg-[#0D192E] text-[#86DAFF] border border-[#445E77] hover:border-[#22D3EE]"
            >
              <CalendarPlus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Calendar</span>
            </a>
          )}
          <ChevronRight className="w-5 h-5 text-[#9FB3C8] group-hover:text-[#22D3EE] transition-colors" />
        </div>
      </div>
    </div>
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
            <span className="px-2 py-0.5 bg-[#F4F8FF]/20 border border-[#F4F8FF]/40 rounded text-xs font-medium text-[#F4F8FF]">
              Clinched
            </span>
          ) : league.qualified ? (
            <span className="px-2 py-0.5 bg-[#22D3EE]/20 border border-[#22D3EE]/40 rounded text-xs font-medium text-[#22D3EE]">
              Qualified
            </span>
          ) : null}
          <span className="px-2 py-1 bg-[#22D3EE]/20 rounded text-xs text-[#22D3EE] font-semibold">
            {formatMyLeagueRank(league.rank, league.total_players)}
          </span>
        </div>
      </div>
      <div className="flex items-center gap-4 text-sm text-[#CBD5E1]">
        <span>{league.points.toLocaleString()} Pts</span>
        <span>{league.events_played} Events Played</span>
      </div>
    </button>
  );
}

export default function LeaguesPage() {
  const router = useRouter();
  const { t } = usePlayerLocale();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCareerVenueId, setSelectedCareerVenueId] = useState('');
  const [filter, setFilter] = usePersistedState('sp-filters-commander-leagues', 'all');
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);

  // Gate SWR until mounted so swrLocalStorageProvider never hydrates ahead of SSR.
  const { data: swrData, error: leaguesError, isLoading: loading, mutate: refreshLeagues } = useSWR(mounted ? '/api/commander/leagues' : null, async () => {
    // getFreshAccessToken refreshes an expired session through the Supabase SDK
    // instead of sending a dead token from storage (which silently 401'd).
    const token = await getFreshAccessToken();
    const [allRes, myRes] = await Promise.all([
      // Public league list (no auth). /api/commander/leagues is staff-only
      // and answered 401 to every player.
      fetch(PUBLIC_LEAGUES_URL).catch(() => null),
      token ? fetch('/api/commander/leagues/my', { headers: { Authorization: `Bearer ${token}` } }).catch(() => null)
        : Promise.resolve(null)
    ]);
    if (!allRes?.ok) throw new LeagueLoadError(allRes?.status || 0);
    const all = await allRes.json();
    // /my failing must not hide the public list; it only hides My Leagues.
    let my = { success: false };
    try { if (myRes?.ok) my = await myRes.json(); } catch (_) { /* show leagues without personal data */ }
    return {
      leagues: all.success ? (all.data?.leagues || []) : [],
      myLeagues: my.success ? mapMyLeagueRows(my.data?.leagues) : [],
    };
  }, { refreshInterval: 60000, revalidateOnFocus: true });
  const leagues = swrData?.leagues || [];
  const myLeagues = swrData?.myLeagues || [];

  const venueOptions = [];
  const seenVenueIds = new Set();
  const orderedForVenues = [
    ...leagues.filter((l) => l.status === 'active'),
    ...leagues.filter((l) => l.status !== 'active'),
  ];
  for (const l of orderedForVenues) {
    const vid = resolveLeagueVenueId(l);
    if (!vid || seenVenueIds.has(vid)) continue;
    seenVenueIds.add(vid);
    venueOptions.push({
      id: vid,
      name: safeText(l?.venue_name, '').trim() || `Venue #${vid}`,
    });
  }

  const {
    data: rankingsData,
    error: rankingsError,
    isLoading: rankingsLoading,
    mutate: refreshRankings,
  } = useSWR(mounted ? LEAGUE_RANKINGS_URL : null, fetchLeagueRankings);

  // Live updates come from polling the API routes (refreshInterval above).
  // The raw commander_leagues table is not publicly readable, so there is no
  // realtime subscription here.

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

  const directoryJsonLd = [
    ...buildLeaguesDirectorySchemas(leagues),
    commanderBreadcrumbs('Poker Leagues', '/hub/commander/leagues'),
  ];

  return (
    <CommanderPageShell>
    <>
      <SEOHead
        title="Poker Leagues"
        description="Season Long Poker Leagues At Club Commander Venues With Points Standings, Schedules And Leaderboards For Every Member."
        canonical="/hub/commander/leagues"
        jsonLd={directoryJsonLd}
      />
      <CommanderDiscoverySeoHead
        omitTitle={true}
        schemaType="collection"
        title="Poker Leagues"
        description="Season Long Poker Leagues At Club Commander Venues With Points Standings, Schedules And Leaderboards For Every Member."
        canonical="/hub/commander/leagues"
        fallbackPath="/hub/commander/leagues"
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
                  {t('leagues_title')}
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
          <div className="flex justify-end">
            <PlayerLocaleSwitcher />
          </div>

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
                autoComplete="off"
                spellCheck={false}
                onKeyDown={(e) => { if (e.key === 'Escape' && (searchQuery)) { e.preventDefault(); e.stopPropagation(); setSearchQuery(''); } }}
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
          {(loading) ? (<div style={{ padding: 24 }}><SkeletonLoader variant="card" count={4} /></div>) : (leaguesError && !swrData) ? (
            <ErrorPanel message="Leagues Could Not Load" onRetry={() => refreshLeagues()} />
          ) : filteredLeagues.length > 0 ? (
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

          <LeagueCareerHallOfFamePanel
            venues={venueOptions}
            selectedVenueId={selectedCareerVenueId}
            onSelectVenue={setSelectedCareerVenueId}
            mounted={mounted}
            collapsible={true}
            defaultOpen={false}
          />

          {(filteredLeagues[0]?.id || selectedCareerVenueId || venueOptions[0]?.id) && (
            <CalendarSubscribeButton
              leagueId={filteredLeagues[0]?.id || null}
              venueId={!filteredLeagues[0]?.id ? (selectedCareerVenueId || venueOptions[0]?.id || null) : null}
              label="Subscribe League Schedule (.ICS)"
            />
          )}

          <LeagueRankingsSection
            data={rankingsData}
            error={rankingsError}
            loading={rankingsLoading}
            onRetry={() => refreshRankings()}
          />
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
