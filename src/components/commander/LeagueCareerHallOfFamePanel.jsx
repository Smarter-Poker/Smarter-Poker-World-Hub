/**
 * All-Time League Career & Hall Of Fame Panel (`P6-14`)
 *
 * Reusable Cobalt/Satin `#SMARTERDESIGN` panel fetching
 * `/api/commander/public/league-career?venue_id=<id>&limit=<n>` and presenting:
 *   - All-Time Points Leaders
 *   - Titles & Championships
 *   - Career Earnings
 *   - Final Tables
 *   - Season Hall Of Fame (archived champions & podiums)
 *
 * Zero new `pages/` routes, `>= 44px` touch targets, House Title Case, zero
 * prohibited yellow/purple/pink/baby-blue hues, and zero en/em-dashes.
 */
import { useState } from 'react';
import useSWR from 'swr';
import {
  Crown,
  Trophy,
  Award,
  DollarSign,
  Layers,
  ChevronDown,
  RefreshCw,
  AlertCircle,
} from 'lucide-react';
import { usePlayerLocale } from '../../lib/commander/usePlayerLocale';

function sanitizeAsciiText(val, fallback = '') {
  if (val === null || val === undefined) return fallback;
  return String(val).replace(/[\u2010\u2011\u2012\u2013\u2014\u2015]/g, '-').trim() || fallback;
}

function toSafeNum(val, fallback = 0) {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

export function buildCareerHallOfFameUrl(venueId, limit = 50) {
  const cleanId = sanitizeAsciiText(venueId);
  if (!cleanId) return '';
  const safeLimit = Math.max(5, Math.min(100, Math.trunc(toSafeNum(limit, 50)) || 50));
  return `/api/commander/public/league-career?venue_id=${encodeURIComponent(cleanId)}&limit=${encodeURIComponent(safeLimit)}`;
}

export function normalizeLeagueCareerHallOfFame(rawPayload) {
  const root = rawPayload && typeof rawPayload === 'object' && !Array.isArray(rawPayload)
    ? (rawPayload.data && typeof rawPayload.data === 'object' && !Array.isArray(rawPayload.data)
      ? rawPayload.data
      : rawPayload)
    : {};

  const rawLeaders = Array.isArray(rawPayload)
    ? rawPayload
    : Array.isArray(root.career_leaders)
      ? root.career_leaders
      : Array.isArray(root.leaders)
        ? root.leaders
        : Array.isArray(root.leaderboard)
          ? root.leaderboard
          : [];

  const leaders = [];
  for (let i = 0; i < rawLeaders.length; i += 1) {
    const row = rawLeaders[i];
    if (!row || typeof row !== 'object') continue;
    const playerName = sanitizeAsciiText(row.player_name ?? row.name);
    if (!playerName) continue;
    const rankNum = Math.trunc(toSafeNum(row.rank, 0));
    leaders.push({
      rank: rankNum > 0 ? rankNum : leaders.length + 1,
      player_name: playerName,
      lifetime_points: Math.max(0, Math.round(toSafeNum(row.lifetime_points ?? row.career_points ?? row.points, 0))),
      best_season_points: Math.max(0, Math.round(toSafeNum(row.best_season_points, 0))),
      titles: Math.max(0, Math.trunc(toSafeNum(row.titles ?? row.championship_titles, 0))),
      career_wins: Math.max(0, Math.trunc(toSafeNum(row.career_wins ?? row.wins, 0))),
      cashes: Math.max(0, Math.trunc(toSafeNum(row.cashes, 0))),
      career_earnings: Math.max(0, Math.round(toSafeNum(row.career_earnings ?? row.earnings, 0) * 100) / 100),
      career_final_tables: Math.max(0, Math.trunc(toSafeNum(row.career_final_tables ?? row.final_tables, 0))),
      events_played: Math.max(0, Math.trunc(toSafeNum(row.events_played, 0))),
      seasons_played: Math.max(0, Math.trunc(toSafeNum(row.seasons_played, 0))),
    });
  }

  const rawHof = Array.isArray(root.hall_of_fame) ? root.hall_of_fame : [];
  const hallOfFame = rawHof
    .filter((item) => item && typeof item === 'object')
    .map((item, idx) => {
      const podium = Array.isArray(item.podium)
        ? item.podium
            .filter((p) => p && typeof p === 'object')
            .slice(0, 3)
            .map((p, pIdx) => ({
              place: Math.max(1, Math.trunc(toSafeNum(p.place, pIdx + 1))),
              player_name: sanitizeAsciiText(p.player_name ?? p.name, 'Player'),
              points: Math.max(0, Math.round(toSafeNum(p.points, 0))),
              prize: Math.max(0, Math.round(toSafeNum(p.prize ?? p.amount, 0))),
            }))
        : [];
      return {
        id: sanitizeAsciiText(item.id, `hof-${idx + 1}`),
        league_id: sanitizeAsciiText(item.league_id),
        league_name: sanitizeAsciiText(item.league_name, 'Poker League'),
        season_label: sanitizeAsciiText(item.season_label ?? item.season),
        champion_name: sanitizeAsciiText(item.champion_name, 'Season Champion'),
        points: Math.max(0, Math.round(toSafeNum(item.points, 0))),
        prize_won: Math.max(0, Math.round(toSafeNum(item.prize_won, 0))),
        podium,
        archived_at: item.archived_at || null,
      };
    });

  const rawSeasons = Array.isArray(root.seasons) ? root.seasons : [];
  const seasons = rawSeasons
    .filter((s) => s && typeof s === 'object')
    .map((s, idx) => ({
      id: sanitizeAsciiText(s.id, `season-${idx + 1}`),
      name: sanitizeAsciiText(s.name, 'Poker League'),
      season: sanitizeAsciiText(s.season),
      status: sanitizeAsciiText(s.status, 'active').toLowerCase(),
    }));

  return {
    seasons_counted: Math.max(0, Math.trunc(toSafeNum(root.seasons_counted, seasons.length))),
    total_champions: Math.max(0, Math.trunc(toSafeNum(root.total_champions, hallOfFame.length))),
    leaders,
    hall_of_fame: hallOfFame,
    seasons,
  };
}

export function sortCareerLeadersByTab(leaders = [], tab = 'points') {
  const copy = Array.isArray(leaders) ? [...leaders] : [];
  if (tab === 'titles') {
    return copy.sort(
      (a, b) => b.titles - a.titles || b.lifetime_points - a.lifetime_points || a.rank - b.rank
    );
  }
  if (tab === 'earnings') {
    return copy.sort(
      (a, b) => b.career_earnings - a.career_earnings || b.lifetime_points - a.lifetime_points || a.rank - b.rank
    );
  }
  if (tab === 'final_tables') {
    return copy.sort(
      (a, b) => b.career_final_tables - a.career_final_tables || b.lifetime_points - a.lifetime_points || a.rank - b.rank
    );
  }
  return copy.sort(
    (a, b) => b.lifetime_points - a.lifetime_points || b.titles - a.titles || a.rank - b.rank
  );
}

function formatMoneyCompact(val) {
  const num = toSafeNum(val, 0);
  if (num <= 0) return '$0';
  const whole = Math.abs(num - Math.round(num)) < 0.005;
  return `$${num.toLocaleString('en-US', {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  })}`;
}

async function fetchCareerHallOfFame(url) {
  const res = await fetch(url, { cache: 'no-store' }).catch(() => null);
  if (!res || !res.ok) {
    const err = new Error('All-Time Career Leaderboard Could Not Load');
    err.status = res?.status || 0;
    throw err;
  }
  const body = await res.json();
  if (body?.success === false) {
    throw new Error(body?.error?.message || 'All-Time Career Leaderboard Unavailable');
  }
  return normalizeLeagueCareerHallOfFame(body);
}

const CAREER_TABS = [
  { id: 'points', labelKey: 'career_tab_points', label: 'Points Leaders', icon: Trophy },
  { id: 'titles', labelKey: 'career_tab_titles', label: 'Titles & Championships', icon: Crown },
  { id: 'earnings', labelKey: 'career_tab_earnings', label: 'Career Earnings', icon: DollarSign },
  { id: 'final_tables', labelKey: 'career_tab_final_tables', label: 'Final Tables', icon: Layers },
  { id: 'hall_of_fame', labelKey: 'career_tab_hof', label: 'Season Hall Of Fame', icon: Award },
];

export default function LeagueCareerHallOfFamePanel({
  venueId = '',
  venueName = '',
  venues = [],
  selectedVenueId = '',
  onSelectVenue = null,
  mounted = true,
  defaultOpen = true,
  collapsible = false,
  limit = 25,
}) {
  const { t } = usePlayerLocale();
  const tr = (key, fallback) => {
    const res = typeof t === 'function' ? t(key) : '';
    return res && res !== key ? res : fallback;
  };
  const [open, setOpen] = useState(defaultOpen);
  const [activeTab, setActiveTab] = useState('points');

  const resolvedVenueId = String(
    venueId || selectedVenueId || (Array.isArray(venues) && venues[0]?.id) || ''
  ).trim();

  const shouldFetch = Boolean(mounted && (!collapsible || open) && resolvedVenueId);
  const {
    data: careerData,
    error: careerError,
    isLoading: careerLoading,
    mutate: retryCareer,
  } = useSWR(
    shouldFetch ? buildCareerHallOfFameUrl(resolvedVenueId, limit) : null,
    fetchCareerHallOfFame
  );

  if (!resolvedVenueId) return null;

  const leaders = careerData?.leaders || [];
  const hallOfFame = careerData?.hall_of_fame || [];
  const seasonsCounted = careerData?.seasons_counted || 0;
  const totalChampions = careerData?.total_champions || hallOfFame.length;
  const sortedLeaders = sortCareerLeadersByTab(leaders, activeTab);

  const cleanVenueLabel = sanitizeAsciiText(venueName);

  const renderPrimaryMetric = (leader) => {
    if (activeTab === 'titles') {
      return `${leader.titles} ${leader.titles === 1 ? 'Title' : 'Titles'}`;
    }
    if (activeTab === 'earnings') {
      return formatMoneyCompact(leader.career_earnings);
    }
    if (activeTab === 'final_tables') {
      return `${leader.career_final_tables} ${leader.career_final_tables === 1 ? 'FT' : 'FTs'}`;
    }
    return `${leader.lifetime_points.toLocaleString('en-US')} Pts`;
  };

  const bodyContent = (
    <div className={collapsible ? 'pt-3 border-t border-[#445E77]/60 space-y-3.5' : 'space-y-3.5'}>
      {Array.isArray(venues) && venues.length > 1 && typeof onSelectVenue === 'function' && (
        <div>
          <label htmlFor="venue-career-select" className="block text-xs font-semibold text-[#BDD0E2] mb-1">
            Select Venue
          </label>
          <select
            id="venue-career-select"
            value={resolvedVenueId}
            onChange={(e) => onSelectVenue(e.target.value)}
            className="w-full min-h-[44px] rounded-xl bg-[#0A192F] border border-[#445E77] px-3 text-sm text-[#F2F7FF] focus:outline-none focus:border-[#1054AE]"
          >
            {venues.map((v) => (
              <option key={v.id} value={v.id}>
                {sanitizeAsciiText(v.name, `Venue #${v.id}`)}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Summary Stats Bar */}
      {(seasonsCounted > 0 || totalChampions > 0) && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#BDD0E2]">
          {seasonsCounted > 0 && (
            <span className="px-2.5 py-1 rounded-full bg-[#0A192F] border border-[#445E77]">
              {`${seasonsCounted.toLocaleString('en-US')} ${seasonsCounted === 1 ? 'Season' : 'Seasons'} Tracked`}
            </span>
          )}
          {totalChampions > 0 && (
            <span className="px-2.5 py-1 rounded-full bg-[#1054AE]/25 border border-[#1054AE] text-[#F2F7FF] font-semibold">
              {`${totalChampions.toLocaleString('en-US')} ${totalChampions === 1 ? 'Hall Of Fame Champion' : 'Hall Of Fame Champions'}`}
            </span>
          )}
        </div>
      )}

      {/* Metric & Hall of Fame View Tabs */}
      <div
        role="tablist"
        aria-label="All-Time Career And Hall Of Fame Views"
        className="flex gap-2 overflow-x-auto pb-1"
      >
        {CAREER_TABS.map((tab) => {
          const Icon = tab.icon;
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              data-testid={`career-hof-tab-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition-colors border ${
                isSelected
                  ? 'bg-[#1054AE] border-[#F2F7FF]/40 text-[#F2F7FF]'
                  : 'bg-[#0A192F] border-[#445E77] text-[#BDD0E2] hover:border-[#1054AE]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{tr(tab.labelKey, tab.label)}</span>
            </button>
          );
        })}
      </div>

      {/* Loading / Error / Empty / Data Views */}
      {careerLoading ? (
        <div className="rounded-xl bg-[#0A192F] border border-[#445E77] p-5 text-center text-sm text-[#BDD0E2]">
          Loading All-Time Career &amp; Hall Of Fame...
        </div>
      ) : careerError ? (
        <div
          role="alert"
          className="rounded-xl bg-[#0A192F] border border-[#EF4444]/40 p-4 flex items-center justify-between gap-3 flex-wrap"
        >
          <div className="flex items-center gap-2 text-sm text-[#F2F7FF]">
            <AlertCircle className="w-4 h-4 text-[#EF4444] shrink-0" aria-hidden="true" />
            <span>Career &amp; Hall Of Fame Could Not Load</span>
          </div>
          <button
            type="button"
            data-testid="all-time-venue-leaders-retry"
            onClick={() => retryCareer()}
            className="min-h-[44px] px-4 rounded-xl bg-[#1054AE] border border-[#F2F7FF]/30 text-xs font-bold text-[#F2F7FF] inline-flex items-center gap-1.5 shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{tr('career_retry', 'Retry')}</span>
          </button>
        </div>
      ) : activeTab === 'hall_of_fame' ? (
        hallOfFame.length === 0 ? (
          <div
            data-testid="career-hof-empty-seasons"
            className="rounded-xl bg-[#0A192F] border border-[#445E77] p-6 text-center space-y-1"
          >
            <p className="text-sm font-semibold text-[#F2F7FF]">
              {tr('career_empty_seasons', 'No Archived Season Champions Yet')}
            </p>
            <p className="text-xs text-[#9FB3C8]">
              Completed League Seasons Appear Here Permanently Once Finalized By The Tournament Director.
            </p>
          </div>
        ) : (
          <div data-testid="career-hof-seasons-list" className="space-y-3">
            {hallOfFame.map((season) => (
              <div
                key={season.id}
                className="rounded-xl bg-[#0A192F] border border-[#445E77] p-4 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div>
                    <p className="text-sm font-bold text-[#F2F7FF]">{season.league_name}</p>
                    {season.season_label && (
                      <p className="text-xs text-[#9FB3C8] mt-0.5">{season.season_label}</p>
                    )}
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-[#5B9DFF]/15 border border-[#5B9DFF]/40 text-xs font-bold text-[#5B9DFF] inline-flex items-center gap-1">
                    <Crown className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{`Champion: ${season.champion_name}`}</span>
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs text-[#BDD0E2]">
                  {season.points > 0 && (
                    <span>{`${season.points.toLocaleString('en-US')} Season Pts`}</span>
                  )}
                  {season.prize_won > 0 && (
                    <span className="font-bold text-[#5B9DFF]">
                      {`${formatMoneyCompact(season.prize_won)} Championship Prize`}
                    </span>
                  )}
                </div>

                {season.podium.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                    {season.podium.map((pod) => (
                      <div
                        key={`${season.id}-place-${pod.place}`}
                        className="rounded-lg bg-[#040D18] border border-[#445E77]/70 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="font-semibold text-[#F2F7FF] truncate">
                          {`#${pod.place} ${pod.player_name}`}
                        </span>
                        <span className="text-[#BDD0E2] shrink-0 tabular-nums">
                          {pod.prize > 0 ? formatMoneyCompact(pod.prize) : `${pod.points.toLocaleString('en-US')} Pts`}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )
      ) : sortedLeaders.length === 0 ? (
        <div
          data-testid="career-hof-empty-leaders"
          className="rounded-xl bg-[#0A192F] border border-[#445E77] p-6 text-center space-y-1"
        >
          <p className="text-sm font-semibold text-[#F2F7FF]">
            {tr('career_empty_leaders', 'No Career Leaders Recorded Yet')}
          </p>
          <p className="text-xs text-[#9FB3C8]">
            All-Time League Points, Titles, Earnings, And Final Tables Populate Automatically As Events Complete.
          </p>
        </div>
      ) : (
        <ol
          data-testid={`career-hof-leaders-${activeTab}`}
          className="divide-y divide-[#445E77]/60 rounded-xl bg-[#0A192F] border border-[#445E77] overflow-hidden"
        >
          {sortedLeaders.map((leader, idx) => {
            const displayRank = idx + 1;
            return (
              <li
                key={`${leader.player_name}-${idx}`}
                className="flex items-center justify-between gap-3 px-4 py-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-extrabold shrink-0 ${
                      displayRank === 1
                        ? 'bg-[#1054AE] text-[#F2F7FF] border border-[#F2F7FF]/40'
                        : 'bg-[#040D18] text-[#BDD0E2] border border-[#445E77]'
                    }`}
                  >
                    {displayRank}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#F2F7FF] truncate">{leader.player_name}</p>
                    <p className="text-xs text-[#9FB3C8] truncate">
                      {[
                        `${leader.titles} ${leader.titles === 1 ? 'Title' : 'Titles'}`,
                        `${leader.career_wins} ${leader.career_wins === 1 ? 'Win' : 'Wins'}`,
                        `${leader.career_final_tables} ${leader.career_final_tables === 1 ? 'Final Table' : 'Final Tables'}`,
                        leader.career_earnings > 0 ? `${formatMoneyCompact(leader.career_earnings)} Earned` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                </div>
                <p className="text-sm font-extrabold text-[#F2F7FF] shrink-0 tabular-nums">
                  {renderPrimaryMetric(leader)}
                </p>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );

  return (
    <section
      aria-label="All-Time Career & Hall Of Fame"
      data-testid="all-time-venue-leaders"
      className="cmd-panel p-4 space-y-3"
    >
      {collapsible ? (
        <button
          type="button"
          data-testid="all-time-venue-leaders-toggle"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="w-full min-h-[44px] flex items-center justify-between gap-2 text-left"
        >
          <span className="flex items-center gap-2.5 font-bold text-[#F2F7FF]">
            <Crown className="w-5 h-5 text-[#F2F7FF]" aria-hidden="true" />
            <span>
              {cleanVenueLabel
                ? `${tr('career_hof_title', 'All-Time Career & Hall Of Fame')} (${cleanVenueLabel})`
                : tr('career_hof_title', 'All-Time Career & Hall Of Fame')}
            </span>
          </span>
          <ChevronDown
            className={`w-4 h-4 text-[#9FB3C8] transition-transform ${open ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>
      ) : (
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-bold text-[#F2F7FF] flex items-center gap-2">
            <Crown className="w-5 h-5 text-[#F2F7FF]" aria-hidden="true" />
            <span>{tr('career_hof_title', 'All-Time Career & Hall Of Fame')}</span>
          </h2>
          {cleanVenueLabel && (
            <span className="text-xs text-[#9FB3C8] truncate max-w-[180px]">{cleanVenueLabel}</span>
          )}
        </div>
      )}

      {(!collapsible || open) && bodyContent}
    </section>
  );
}
