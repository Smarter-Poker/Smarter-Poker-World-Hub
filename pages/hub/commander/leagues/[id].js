/**
 * League Detail Page
 * View league standings, events, awards, teams, scoring rules, and join
 * UI: Dark industrial sci-fi gaming theme, no emojis, Inter font
 * Per API_REFERENCE.md: GET /leagues/:id, GET /leagues/:id/public-standings
 */
import React, { useState, useEffect } from 'react';
import useSWR from 'swr';
import { useRouter } from 'next/router';
import SEOHead from '../../../../src/components/seo/SEOHead';
import SkeletonLoader from '../../../../src/components/ui/SkeletonLoader';
import {
  Trophy,
  Users,
  Calendar,
  ChevronLeft,
  Loader2,
  DollarSign,
  Clock,
  ArrowUp,
  ArrowDown,
  Minus,
  Award,
  Shield,
  Crosshair,
  TrendingUp,
  Layers,
  CheckCircle2,
  Zap,
  Crown,
} from 'lucide-react';
import { getAuthUser, getAccessToken, getFreshAccessToken } from '../../../../src/lib/authUtils';
import { usePersistedState } from '../../../../src/hooks/usePersistedState';
import { supabase } from '../../../../src/lib/supabase';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';
import {
  parseScoringConfig,
  getScoringLabel,
  formatCurrency,
  formatShortDate,
  formatEventTime,
  formatPrizePoolSummary,
  formatQualificationRule,
  formatStackConversionRule,
  formatFundingRule,
  getDealChopLabel,
  getReentryLabel,
  computeProjectedChampionshipStack,
  resolveRankDelta,
  findCutLineIndex,
  normalizeSecondaryAward,
  safeText,
} from '../../../../src/lib/commanderLeagueDisplay';

const VALID_TABS = new Set(['standings', 'events', 'awards', 'scoring']);

function RankDeltaBadge({ delta }) {
  if (delta === null || delta === undefined) return null;
  if (delta > 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#10B981]">
        <ArrowUp className="w-3 h-3" aria-hidden="true" />
        {delta}
      </span>
    );
  }
  if (delta < 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#EF4444]">
        <ArrowDown className="w-3 h-3" aria-hidden="true" />
        {Math.abs(delta)}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center text-xs text-[#8FA6BE]">
      <Minus className="w-3 h-3" aria-hidden="true" />
    </span>
  );
}

function QualificationBadge({ qualified, clinched }) {
  if (clinched) {
    return (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-semibold bg-[#10B981]/20 text-[#10B981] border border-[#10B981]/40">
        <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
        Clinched
      </span>
    );
  }
  if (qualified) {
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-semibold bg-[#22D3EE]/15 text-[#22D3EE] border border-[#22D3EE]/40">
        Qualified
      </span>
    );
  }
  return null;
}

function StandingRow({ entry, rank, isCurrentUser, cfg }) {
  const effectiveRank = Number(entry.rank) > 0 ? Number(entry.rank) : rank;
  const delta = resolveRankDelta(entry, effectiveRank);
  const points = Number(entry.points) || 0;
  const eventsPlayed = Number(entry.events_played) || 0;
  const wins = Number(entry.wins) || 0;
  const cashes = Number(entry.cashes) || 0;
  const knockouts = Number(entry.knockouts) || 0;
  const finalTables = Number(entry.final_tables) || 0;
  const earnings = Number(entry.earnings) || 0;
  const teamName = safeText(entry.team_name, '').trim();

  const champChips = Number(entry.championship_chips) > 0
    ? Number(entry.championship_chips)
    : (cfg.championship_enabled ? computeProjectedChampionshipStack(points, cfg) : null);

  return (
    <div className={`flex items-center justify-between gap-2 p-3 ${isCurrentUser ? 'bg-[#22D3EE]/10' : ''}`}>
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex flex-col items-center shrink-0 w-9">
          <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold ${effectiveRank === 1 ? 'bg-[#22D3EE] text-[#040D18]' :
            effectiveRank === 2 ? 'bg-[#9CA3AF] text-[#040D18]' :
              effectiveRank === 3 ? 'bg-[#3A8FC0] text-white' :
                'bg-[#0D192E] text-[#9FB3C8] border border-[#445E77]/60'
            }`}>
            {effectiveRank}
          </div>
          <div className="mt-0.5 h-4 flex items-center justify-center">
            <RankDeltaBadge delta={delta} />
          </div>
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className={`font-medium truncate ${isCurrentUser ? 'text-[#22D3EE]' : 'text-white'}`}>
              {safeText(entry.player_name, 'Player')}
              {isCurrentUser && <span className="text-xs ml-1">(You)</span>}
            </p>
            <QualificationBadge qualified={Boolean(entry.qualified)} clinched={Boolean(entry.clinched)} />
          </div>
          {teamName && (
            <p className="text-[11px] text-[#86DAFF] truncate mt-0.5">
              Team: {teamName}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-[#9FB3C8] mt-0.5">
            <span>{eventsPlayed} Events</span>
            {wins > 0 && <span className="text-[#86DAFF]">{wins} Wins</span>}
            {cashes > 0 && <span>{cashes} Cashes</span>}
            {knockouts > 0 && <span>{knockouts} KOs</span>}
            {finalTables > 0 && <span>{finalTables} FTs</span>}
          </div>
        </div>
      </div>
      <div className="text-right shrink-0">
        <p className="font-bold text-white">{points.toLocaleString()} Pts</p>
        {champChips !== null && champChips > 0 ? (
          <p className="text-xs text-[#86DAFF]">{champChips.toLocaleString()} Chips</p>
        ) : earnings > 0 ? (
          <p className="text-xs text-[#10B981]">{formatCurrency(earnings)}</p>
        ) : null}
      </div>
    </div>
  );
}

function CutLineDivider({ cutLinePoints }) {
  return (
    <div
      className="flex items-center gap-2 px-3 py-2 bg-[#0A1829] border-y border-dashed border-[#22D3EE]/70"
      role="separator"
      aria-label="Championship Cut Line"
    >
      <span className="h-px flex-1 bg-[#22D3EE]/40" />
      <span className="text-[11px] font-semibold tracking-wide text-[#22D3EE] whitespace-nowrap">
        Championship Cut Line
        {Number.isFinite(Number(cutLinePoints)) && Number(cutLinePoints) > 0
          ? ` - ${Number(cutLinePoints).toLocaleString()} Pts`
          : ''}
      </span>
      <span className="h-px flex-1 bg-[#22D3EE]/40" />
    </div>
  );
}

function isEventCompleted(event) {
  const status = String(event?.status || '').toLowerCase();
  if (status === 'completed' || status === 'finished') return true;
  if (status === 'running' || status === 'live' || status === 'active' || status === 'registering' || status === 'scheduled' || status === 'upcoming') {
    return false;
  }
  const rawDate = event?.scheduled_start || event?.date;
  if (!rawDate) return false;
  const dt = new Date(rawDate);
  return !Number.isNaN(dt.getTime()) && dt.getTime() < Date.now();
}

function EventCard({ event }) {
  const status = String(event?.status || '').toLowerCase();
  const isLive = status === 'running' || status === 'live' || status === 'active';
  const isPast = isEventCompleted(event);
  const multiplier = Number(event?.points_multiplier) || 1;
  const isMajor = multiplier > 1;
  const fieldSize = Number(event?.field_size) || 0;
  const buyinAmount = Number(event?.buyin_amount);
  const buyinText = Number.isFinite(buyinAmount) && buyinAmount > 0
    ? formatCurrency(buyinAmount)
    : (typeof event?.buyin === 'number' && event.buyin > 0
      ? formatCurrency(event.buyin)
      : (safeText(event?.buyin, '').trim() || 'Free'));
  const dateSource = event?.scheduled_start || event?.date;

  return (
    <div className={`p-3 rounded-lg border ${isPast ? 'bg-[#0D192E] border-[#445E77]' : 'bg-[#132240] border-[#22D3EE]'}`}>
      <div className="flex items-start justify-between gap-2 mb-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className={`font-medium ${isPast ? 'text-[#CBD5E1]' : 'text-white'}`}>
              {safeText(event?.name, 'League Event')}
            </p>
            {isMajor && (
              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] font-semibold bg-[#22D3EE]/15 text-[#86DAFF] border border-[#22D3EE]/40">
                <Zap className="w-3 h-3" aria-hidden="true" />
                {multiplier}x Major
              </span>
            )}
          </div>
          {event?.venue_name && (
            <p className="text-sm text-[#9FB3C8] truncate">{safeText(event.venue_name)}</p>
          )}
        </div>
        <span className={`px-2 py-1 rounded text-xs font-medium shrink-0 ${isLive
          ? 'bg-[#10B981]/20 text-[#10B981]'
          : isPast
            ? 'bg-[#445E77]/20 text-[#9FB3C8]'
            : 'bg-[#22D3EE]/15 text-[#22D3EE]'
          }`}>
          {isLive ? 'Live' : isPast ? 'Completed' : 'Upcoming'}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-[#9FB3C8]">
        <span className="flex items-center gap-1">
          <Calendar className="w-4 h-4" aria-hidden="true" />
          {formatShortDate(dateSource)}
        </span>
        <span className="flex items-center gap-1">
          <Clock className="w-4 h-4" aria-hidden="true" />
          {formatEventTime(event)}
        </span>
        <span className="flex items-center gap-1">
          <DollarSign className="w-4 h-4" aria-hidden="true" />
          {buyinText}
        </span>
        {fieldSize > 0 && (
          <span className="flex items-center gap-1">
            <Users className="w-4 h-4" aria-hidden="true" />
            {fieldSize.toLocaleString()} Players
          </span>
        )}
      </div>
    </div>
  );
}

function SecondaryAwardCard({ title, icon: Icon, award }) {
  return (
    <div className="p-3 rounded-lg bg-[#0D192E] border border-[#445E77]">
      <div className="flex items-center gap-2 mb-1.5">
        <div className="w-7 h-7 rounded-md bg-[#132240] border border-[#445E77] flex items-center justify-center text-[#22D3EE] shrink-0">
          <Icon className="w-4 h-4" aria-hidden="true" />
        </div>
        <p className="text-xs font-semibold text-[#9FB3C8]">{title}</p>
      </div>
      <div className="flex items-baseline justify-between gap-2">
        <p className="font-semibold text-white truncate">{award.player_name}</p>
        <span className="text-sm font-bold text-[#22D3EE] shrink-0">{award.metricText}</span>
      </div>
      {award.subtitle && (
        <p className="text-xs text-[#8FA6BE] mt-0.5 truncate">{award.subtitle}</p>
      )}
    </div>
  );
}

function RuleRow({ label, value, accent = false }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2 border-b border-[#445E77]/50 last:border-0">
      <span className="text-sm text-[#9FB3C8]">{label}</span>
      <span className={`text-sm font-medium text-right ${accent ? 'text-[#22D3EE]' : 'text-white'}`}>
        {value}
      </span>
    </div>
  );
}

export default function LeagueDetailPage() {
  const router = useRouter();
  const { id } = router.query;

  const [isJoined, setIsJoined] = useState(false);
  const [joining, setJoining] = useState(false);
  const [persistedTab, setActiveTab] = usePersistedState('sp-filters-commander-league-detail', 'standings');
  const activeTab = VALID_TABS.has(persistedTab) ? persistedTab : 'standings';

  // Get current user ID from Supabase session (set by useEffect below)
  const [currentUserId, setCurrentUserId] = React.useState(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  React.useEffect(() => {
    if (!router.isReady) return;
    const authUser = getAuthUser();
    if (authUser?.id) setCurrentUserId(authUser.id);
  }, [router.isReady]);

  // SWR - parallel fetch of league details + public standings (with fallback to /standings if 404).
  // Gated until mounted so swrLocalStorageProvider never mismatches SSR on repeat visits.
  const swrKey = mounted && id ? `/api/commander/leagues/${id}` : null;
  const { data: swrData, isLoading: loading, mutate: refreshLeague } = useSWR(swrKey, async () => {
    const token = getAccessToken();
    const headers = token ? { Authorization: `Bearer ${token}` } : {};

    const [leagueRes, initialStandingsRes] = await Promise.all([
      fetch(`/api/commander/leagues/${id}`, { headers }).catch(() => ({ ok: false, status: 0 })),
      fetch(`/api/commander/leagues/${id}/public-standings`, { headers }).catch(() => ({ ok: false, status: 0 }))
    ]);

    if (!leagueRes.ok) throw new Error(`Request failed (${leagueRes.status})`);

    let standingsRes = initialStandingsRes;
    if (standingsRes.status === 404) {
      standingsRes = await fetch(`/api/commander/leagues/${id}/standings`, { headers })
        .catch(() => ({ ok: false, status: 0 }));
    }

    const leagueData = await leagueRes.json();
    let standingsData = { success: false, data: {} };
    if (standingsRes?.ok) {
      try {
        standingsData = await standingsRes.json();
      } catch (_) {
        standingsData = { success: false, data: {} };
      }
    }

    if (leagueData.success) setIsJoined(Boolean(leagueData.data?.is_joined));

    const leagueObj = leagueData.success ? (leagueData.data?.league || null) : null;
    const summaryObj = standingsData.success ? (standingsData.data?.summary || null) : null;
    const accruedPool = summaryObj?.accrued_prize_pool
      ?? leagueData.data?.accrued_prize_pool
      ?? leagueObj?.accrued_prize_pool
      ?? 0;

    return {
      league: leagueObj,
      events: (standingsData.success && Array.isArray(standingsData.data?.events) && standingsData.data.events.length)
        ? standingsData.data.events
        : (leagueData.success ? (leagueData.data?.events || []) : []),
      standings: standingsData.success ? (standingsData.data?.standings || []) : [],
      summary: summaryObj,
      secondaryAwards: standingsData.success ? (standingsData.data?.secondary_awards || null) : null,
      teamStandings: standingsData.success ? (standingsData.data?.team_standings || []) : [],
      hallOfFame: standingsData.success
        ? (standingsData.data?.hall_of_fame || leagueData.data?.hall_of_fame || [])
        : (leagueData.data?.hall_of_fame || []),
      accruedPrizePool: Number(accruedPool) || 0,
    };
  });

  const league = swrData?.league || null;
  const standings = swrData?.standings || [];
  const events = swrData?.events || [];
  const summary = swrData?.summary || null;
  const secondaryAwards = swrData?.secondaryAwards || null;
  const teamStandings = swrData?.teamStandings || [];
  const hallOfFame = swrData?.hallOfFame || [];
  const accruedPrizePool = swrData?.accruedPrizePool || 0;

  // Realtime listener - live updates for league detail & standings
  useEffect(() => {
    if (!id) return;
    const ch = supabase
      .channel(`league-detail:${id}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'commander_leagues', filter: `id=eq.${id}` }, () => { refreshLeague(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_league_standings', filter: `league_id=eq.${id}` }, () => { refreshLeague(); })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [id, refreshLeague]);

  async function handleJoinLeague() {
    setJoining(true);
    try {
      const token = await getFreshAccessToken();
      if (!token) {
        router.push(`/auth/login?redirect=/hub/commander/leagues/${id}`);
        return;
      }

      const res = await fetch(`/api/commander/leagues/${id}/join`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });

      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const data = await res.json();
      if (data.success) {
        setIsJoined(true);
        refreshLeague();
      }
    } catch (err) {
      console.warn('Join failed:', err);
    } finally {
      setJoining(false);
    }
  }

  if (!mounted || loading) return <div style={{ padding: 40 }}><SkeletonLoader variant="card" count={3} /></div>;

  if (!league) {
    return (
      <div className="cmd-page">
        <header className="cmd-header-bar">
          <div className="max-w-lg mx-auto px-4 py-3">
            <h1 className="text-lg font-bold text-white">League Details</h1>
          </div>
        </header>
        <main className="max-w-lg mx-auto px-4 py-12 text-center">
          <p className="text-[#9FB3C8]">League Not Found</p>
        </main>
      </div>
    );
  }

  const cfg = parseScoringConfig(league.scoring_system);
  const scoringLabel = safeText(summary?.scoring_label, '') || getScoringLabel(league.scoring_system);
  const prize = formatPrizePoolSummary(league, accruedPrizePool);
  const totalPlayers = Number(summary?.total_players ?? league.player_count) || standings.length || 0;
  const totalEvents = Number(summary?.total_events ?? league.events_count) || events.length || 0;
  const cutLinePoints = summary?.cut_line_points !== undefined && summary?.cut_line_points !== null
    ? Number(summary.cut_line_points)
    : null;
  const cutLineIndex = findCutLineIndex(standings, cfg);

  const myIndex = currentUserId ? standings.findIndex(s => s.player_id === currentUserId) : -1;
  const myEntry = myIndex >= 0 ? standings[myIndex] : null;
  const myRank = myEntry ? (Number(myEntry.rank) > 0 ? Number(myEntry.rank) : myIndex + 1) : 0;
  const myDelta = myEntry ? resolveRankDelta(myEntry, myRank) : null;
  const myPoints = Number(myEntry?.points) || 0;
  const myEventsPlayed = Number(myEntry?.events_played) || 0;
  const myProjectedChips = myEntry
    ? (Number(myEntry.championship_chips) > 0
      ? Number(myEntry.championship_chips)
      : (cfg.championship_enabled ? computeProjectedChampionshipStack(myPoints, cfg) : null))
    : null;

  let cutLineStatusText = '';
  if (myEntry) {
    if (myEntry.clinched) {
      cutLineStatusText = 'Clinched Championship Seat';
    } else if (myEntry.qualified) {
      if (cutLinePoints !== null && myPoints >= cutLinePoints) {
        const cushion = Math.round(myPoints - cutLinePoints);
        cutLineStatusText = cushion > 0
          ? `+${cushion.toLocaleString()} Pts Above Cut Line`
          : 'On Championship Cut Line';
      } else {
        cutLineStatusText = 'Inside Championship Cut Line';
      }
    } else {
      const explicitGap = Number(myEntry.points_to_cut_line);
      const computedGap = Number.isFinite(explicitGap) && explicitGap > 0
        ? Math.round(explicitGap)
        : (cutLinePoints !== null && cutLinePoints > myPoints ? Math.round(cutLinePoints - myPoints) : 0);
      if (computedGap > 0) {
        cutLineStatusText = `${computedGap.toLocaleString()} Pts To Cut Line`;
      } else if (cfg.min_events_to_qualify > 0 && myEventsPlayed < cfg.min_events_to_qualify) {
        const remaining = cfg.min_events_to_qualify - myEventsPlayed;
        cutLineStatusText = `${remaining} More Events To Qualify`;
      }
    }
  }

  // Separate upcoming/live vs completed events without mutating SWR data
  const upcomingEvents = [...events]
    .filter(ev => !isEventCompleted(ev))
    .sort((a, b) => new Date(a.scheduled_start || a.date || 0) - new Date(b.scheduled_start || b.date || 0));
  const completedEvents = [...events]
    .filter(ev => isEventCompleted(ev))
    .sort((a, b) => new Date(b.scheduled_start || b.date || 0) - new Date(a.scheduled_start || a.date || 0));

  // Normalize secondary awards cards
  const awardCards = [
    { key: 'monthly_leader', title: 'Monthly Mini-Race Leader', icon: Calendar, data: normalizeSecondaryAward(secondaryAwards?.monthly_leader, 'Pts') },
    { key: 'bounty_hunter', title: 'Bounty Hunter', icon: Crosshair, data: normalizeSecondaryAward(secondaryAwards?.bounty_hunter, 'KOs') },
    { key: 'iron_man', title: 'Iron Man', icon: Shield, data: normalizeSecondaryAward(secondaryAwards?.iron_man, 'Events') },
    { key: 'final_table_machine', title: 'Final Table Machine', icon: Award, data: normalizeSecondaryAward(secondaryAwards?.final_table_machine, 'FTs') },
    { key: 'biggest_climber', title: 'Biggest Climber', icon: TrendingUp, data: normalizeSecondaryAward(secondaryAwards?.biggest_climber, 'Spots') },
  ].filter(item => Boolean(item.data));

  const seasonChampion = league.status === 'completed' && standings.length > 0 ? standings[0] : null;
  const seasonLabel = safeText(league.season, '').trim();

  return (
    <CommanderPageShell>
    <>
      <SEOHead
        title="League Details"
        description="Smarter.Poker - The Future Of The Game."
        noindex={true}
      />

      <div className="cmd-page">
        {/* Header */}
        <div className="cmd-back-row">
          <button type="button" className="cmd-back-link"
            onClick={() => router.back()}
          >
            <ChevronLeft className="w-5 h-5" aria-hidden="true" />
            Back
          </button>
        </div>
        <header className="cmd-header-full text-white">
          <div className="max-w-lg mx-auto px-4 py-4">
            <div className="flex items-center gap-3 mb-3">
              <div className="cmd-icon-box cmd-icon-box-glow shrink-0">
                <Trophy className="w-7 h-7" />
              </div>
              <div className="min-w-0">
                <h1 className="text-xl font-bold truncate">{safeText(league.name, 'Poker League')}</h1>
                <p className="text-white/80 text-sm truncate">
                  {safeText(league.organizer_name || league.venue_name || seasonLabel, 'Poker League')}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-white/80">
              <span className="flex items-center gap-1">
                <Users className="w-4 h-4" aria-hidden="true" />
                {totalPlayers.toLocaleString()} Players
              </span>
              <span className="flex items-center gap-1">
                <Calendar className="w-4 h-4" aria-hidden="true" />
                {totalEvents.toLocaleString()} Events
              </span>
              {prize.primaryText && (
                <span className="flex items-center gap-1 text-[#10B981] font-medium">
                  <DollarSign className="w-4 h-4" aria-hidden="true" />
                  {prize.primaryText}
                  {prize.detailText ? ` / ${prize.detailText}` : ''}
                </span>
              )}
            </div>
          </div>
        </header>

        {/* My Position Card */}
        {myEntry && myRank > 0 && (
          <div className="max-w-lg mx-auto px-4 -mt-4">
            <div className="cmd-panel p-4 shadow-sm border-[#22D3EE]/40">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-[#9FB3C8]">Your Position</p>
                  <div className="flex items-center gap-2 mt-0.5">
                    <p className="text-2xl font-bold text-white">#{myRank}</p>
                    <RankDeltaBadge delta={myDelta} />
                    <QualificationBadge qualified={Boolean(myEntry.qualified)} clinched={Boolean(myEntry.clinched)} />
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-xs font-medium text-[#9FB3C8]">Points</p>
                  <p className="text-2xl font-bold text-[#22D3EE]">
                    {myPoints.toLocaleString()}
                  </p>
                </div>
              </div>
              {(cutLineStatusText || myProjectedChips !== null) && (
                <div className="mt-3 pt-3 border-t border-[#445E77]/60 flex flex-wrap items-center justify-between gap-2 text-xs">
                  {cutLineStatusText ? (
                    <span className={myEntry.clinched ? 'text-[#10B981] font-semibold' : myEntry.qualified ? 'text-[#22D3EE] font-medium' : 'text-[#CBD5E1]'}>
                      {cutLineStatusText}
                    </span>
                  ) : <span />}
                  {myProjectedChips !== null && (
                    <span className="text-[#86DAFF] font-semibold">
                      Projected Stack: {myProjectedChips.toLocaleString()} Chips
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        <main className="max-w-lg mx-auto px-4 py-6 space-y-6">
          {/* Overview & Metadata */}
          <section className="cmd-panel p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {seasonLabel && (
                <span className="px-2 py-0.5 rounded text-xs font-medium bg-[#0D192E] text-[#86DAFF] border border-[#445E77]">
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
                  {safeText(cfg.championship_name, 'Championship Final')}
                </span>
              )}
            </div>
            {league.description && (
              <p className="text-sm text-[#9FB3C8]">{safeText(league.description)}</p>
            )}
            <div className="flex items-center gap-2 text-sm text-[#8FA6BE]">
              <Calendar className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{formatShortDate(league.season_start)} - {formatShortDate(league.season_end)}</span>
            </div>
          </section>

          {/* Join Button */}
          {!isJoined && league.status !== 'completed' && (
            <button
              onClick={handleJoinLeague}
              disabled={joining}
              className="cmd-btn cmd-btn-primary w-full h-14 text-lg font-semibold disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {joining ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Join League'}
            </button>
          )}

          {/* Tabs */}
          <div className="grid grid-cols-4 border-b border-[#445E77]">
            {[
              { key: 'standings', label: 'Standings' },
              { key: 'events', label: 'Events' },
              { key: 'awards', label: 'Awards' },
              { key: 'scoring', label: 'Rules' }
            ].map(tab => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`py-3 text-sm font-medium border-b-2 transition-colors ${activeTab === tab.key
                  ? 'border-[#22D3EE] text-[#22D3EE]'
                  : 'border-transparent text-[#9FB3C8]'
                  }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Standings Tab */}
          {activeTab === 'standings' && (
            <section className="space-y-3">
              {standings.length > 0 && (
                <div className="grid grid-cols-3 gap-2">
                  <div className="cmd-panel p-3 text-center">
                    <p className="text-[11px] text-[#9FB3C8]">Players</p>
                    <p className="text-base font-bold text-white">{totalPlayers.toLocaleString()}</p>
                  </div>
                  <div className="cmd-panel p-3 text-center">
                    <p className="text-[11px] text-[#9FB3C8]">Qualified</p>
                    <p className="text-base font-bold text-[#22D3EE]">
                      {(summary?.qualified_count ?? standings.filter(s => s.qualified || s.clinched).length).toLocaleString()}
                    </p>
                  </div>
                  <div className="cmd-panel p-3 text-center">
                    <p className="text-[11px] text-[#9FB3C8]">Cut Line</p>
                    <p className="text-base font-bold text-[#86DAFF]">
                      {cutLinePoints !== null && cutLinePoints > 0 ? `${cutLinePoints.toLocaleString()} Pts` : '--'}
                    </p>
                  </div>
                </div>
              )}

              <div className="cmd-panel overflow-hidden p-0">
                {standings.length > 0 ? (
                  <div className="divide-y divide-[#445E77]/60">
                    {standings.map((entry, index) => (
                      <React.Fragment key={entry.player_id || entry.player_key || `${entry.player_name}-${index}`}>
                        <StandingRow
                          entry={entry}
                          rank={index + 1}
                          isCurrentUser={Boolean(currentUserId && entry.player_id === currentUserId)}
                          cfg={cfg}
                        />
                        {cutLineIndex === index && (
                          <CutLineDivider cutLinePoints={cutLinePoints} />
                        )}
                      </React.Fragment>
                    ))}
                  </div>
                ) : (
                  <div className="p-6 text-center text-[#9FB3C8]">
                    No Standings Yet
                  </div>
                )}
              </div>
            </section>
          )}

          {/* Events Tab */}
          {activeTab === 'events' && (
            <section className="space-y-5">
              {upcomingEvents.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold text-[#86DAFF]">Upcoming Events</h3>
                  {upcomingEvents.map(event => (
                    <EventCard key={event.id || `${event.name}-${event.scheduled_start || event.date}`} event={event} />
                  ))}
                </div>
              )}
              {completedEvents.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold text-[#9FB3C8]">Completed Events</h3>
                  {completedEvents.map(event => (
                    <EventCard key={event.id || `${event.name}-${event.scheduled_start || event.date}`} event={event} />
                  ))}
                </div>
              )}
              {upcomingEvents.length === 0 && completedEvents.length === 0 && (
                <div className="cmd-panel p-6 text-center text-[#9FB3C8]">
                  No Events Scheduled
                </div>
              )}
            </section>
          )}

          {/* Awards & Teams Tab */}
          {activeTab === 'awards' && (
            <section className="space-y-5">
              {/* Secondary Awards */}
              <div className="cmd-panel p-4 space-y-3">
                <h3 className="font-semibold text-white">Season Secondary Awards</h3>
                {awardCards.length > 0 ? (
                  <div className="space-y-2.5">
                    {awardCards.map(item => (
                      <SecondaryAwardCard
                        key={item.key}
                        title={item.title}
                        icon={item.icon}
                        award={item.data}
                      />
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-[#9FB3C8]">No Secondary Awards Yet</p>
                )}
              </div>

              {/* Team Standings */}
              {teamStandings.length > 0 && (
                <div className="cmd-panel p-4 space-y-3">
                  <h3 className="font-semibold text-white">Team Standings</h3>
                  <div className="divide-y divide-[#445E77]/60">
                    {teamStandings.map((team, idx) => (
                      <div key={team.team_name || idx} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${(team.rank || idx + 1) === 1
                            ? 'bg-[#22D3EE] text-[#040D18]'
                            : 'bg-[#0D192E] text-[#9FB3C8] border border-[#445E77]'
                            }`}>
                            {team.rank || idx + 1}
                          </div>
                          <div className="min-w-0">
                            <p className="font-medium text-white truncate">{safeText(team.team_name, 'Team')}</p>
                            <p className="text-xs text-[#9FB3C8]">
                              {Number(team.members) || 0} Members · {Number(team.wins) || 0} Wins · {Number(team.cashes) || 0} Cashes
                            </p>
                          </div>
                        </div>
                        <p className="font-bold text-[#22D3EE] shrink-0">
                          {(Number(team.points) || 0).toLocaleString()} Pts
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Hall Of Fame */}
              {(hallOfFame.length > 0 || seasonChampion) && (
                <div className="cmd-panel p-4 space-y-3">
                  <div className="flex items-center gap-2">
                    <Crown className="w-5 h-5 text-[#22D3EE]" aria-hidden="true" />
                    <h3 className="font-semibold text-white">Hall Of Fame</h3>
                  </div>
                  {seasonChampion && (
                    <div className="p-3 rounded-lg bg-[#0D192E] border border-[#22D3EE]/50">
                      <p className="text-xs font-semibold text-[#22D3EE]">
                        {seasonLabel ? `${seasonLabel} Champion` : 'Season Champion'}
                      </p>
                      <div className="flex items-baseline justify-between gap-2 mt-1">
                        <p className="font-bold text-white">{safeText(seasonChampion.player_name, 'Champion')}</p>
                        <p className="text-sm font-semibold text-[#86DAFF]">
                          {(Number(seasonChampion.points) || 0).toLocaleString()} Pts
                        </p>
                      </div>
                    </div>
                  )}
                  {hallOfFame.length > 0 && (
                    <div className="divide-y divide-[#445E77]/60">
                      {hallOfFame.map((champ, idx) => (
                        <div key={champ.id || `${champ.season}-${champ.player_name}-${idx}`} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                          <div className="min-w-0">
                            <p className="font-medium text-white truncate">
                              {safeText(champ.player_name || champ.champion_name, 'Champion')}
                            </p>
                            <p className="text-xs text-[#9FB3C8]">
                              {safeText(champ.season || champ.season_label, 'Past Season')}
                              {Number(champ.wins) > 0 ? ` · ${Number(champ.wins)} Wins` : ''}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            {Number(champ.points) > 0 && (
                              <p className="text-sm font-semibold text-[#22D3EE]">
                                {Number(champ.points).toLocaleString()} Pts
                              </p>
                            )}
                            {Number(champ.prize_won || champ.earnings) > 0 && (
                              <p className="text-xs text-[#10B981]">
                                {formatCurrency(champ.prize_won || champ.earnings)}
                              </p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* Scoring & Rules Tab */}
          {activeTab === 'scoring' && (
            <section className="space-y-4">
              {/* Formula Overview */}
              <div className="cmd-panel p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-semibold text-white">Scoring Formula</h3>
                  <span className="px-2 py-0.5 rounded text-xs font-medium bg-[#22D3EE]/15 text-[#22D3EE] border border-[#22D3EE]/40">
                    {cfg.formula.shortLabel}
                  </span>
                </div>
                <p className="text-sm font-medium text-[#86DAFF]">{cfg.formula.label}</p>
                <p className="text-sm text-[#9FB3C8]">{cfg.formula.description}</p>
                <div className="pt-1">
                  <RuleRow label="Game Variant" value={cfg.game_variant} />
                  <RuleRow label="Schedule Cadence" value={cfg.cadence_label} />
                  {cfg.formula_type === 'field_linear' && (
                    <RuleRow label="Linear Multiplier" value={`${cfg.linear_multiplier}x`} accent />
                  )}
                  {cfg.formula_type === 'logarithmic_gpi' && (
                    <RuleRow label="GPI Scale Factor" value={String(cfg.gpi_scale)} accent />
                  )}
                  {cfg.field_size_multiplier && (
                    <RuleRow label="Field-Size Scaling" value="Enabled" accent />
                  )}
                  {cfg.buyin_multiplier && (
                    <RuleRow label="Buy-In Weighting" value="Enabled" accent />
                  )}
                </div>
              </div>

              {/* Bonus Points */}
              <div className="cmd-panel p-4">
                <h3 className="font-semibold text-white mb-2">Bonus Points</h3>
                <RuleRow label="Attendance Points" value={`${cfg.participation} Pts`} />
                <RuleRow label="Knockout Bonus" value={cfg.per_knockout > 0 ? `+${cfg.per_knockout} Pts / KO` : 'None'} accent={cfg.per_knockout > 0} />
                <RuleRow label="Final Table Bonus" value={cfg.final_table_bonus > 0 ? `+${cfg.final_table_bonus} Pts` : 'None'} accent={cfg.final_table_bonus > 0} />
                <RuleRow label="In-The-Money Bonus" value={cfg.itm_bonus > 0 ? `+${cfg.itm_bonus} Pts` : 'None'} accent={cfg.itm_bonus > 0} />
                <RuleRow label="Early-Bird Bonus" value={cfg.early_bird_bonus > 0 ? `+${cfg.early_bird_bonus} Pts` : 'None'} accent={cfg.early_bird_bonus > 0} />
              </div>

              {/* Season Cap & Eligibility */}
              <div className="cmd-panel p-4">
                <h3 className="font-semibold text-white mb-2">Season Rules & Eligibility</h3>
                <RuleRow
                  label="Best-N Event Cap"
                  value={cfg.best_n_events > 0 ? `Best ${cfg.best_n_events} Events Count` : 'All Events Count'}
                />
                <RuleRow
                  label="Drop Lowest Weeks"
                  value={cfg.drop_lowest_n > 0 ? `Lowest ${cfg.drop_lowest_n} Dropped` : 'None'}
                />
                <RuleRow
                  label="Min Events To Qualify"
                  value={cfg.min_events_to_qualify > 0 ? `${cfg.min_events_to_qualify} Events` : 'No Minimum'}
                />
                {cfg.min_players_for_points > 0 && (
                  <RuleRow label="Min Field Size" value={`${cfg.min_players_for_points} Players`} />
                )}
                {cfg.min_buyin_amount > 0 && (
                  <RuleRow label="Min Qualifying Buy-In" value={formatCurrency(cfg.min_buyin_amount)} />
                )}
                <RuleRow label="Qualifying Events" value={cfg.event_filter_label} />
              </div>

              {/* Placement Points Table */}
              {cfg.points_by_place.length > 0 && (
                <div className="cmd-panel p-4">
                  <h3 className="font-semibold text-white mb-3">Placement Points Table</h3>
                  <div className="grid grid-cols-2 gap-2">
                    {cfg.points_by_place.slice(0, 10).map(row => (
                      <div
                        key={row.place}
                        className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#0D192E] border border-[#445E77]/60"
                      >
                        <span className="text-sm text-[#9FB3C8]">{row.label}</span>
                        <span className="text-sm font-semibold text-white">{row.points.toLocaleString()} Pts</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Tiebreaker Priority Order */}
              <div className="cmd-panel p-4">
                <h3 className="font-semibold text-white mb-2">Tiebreaker Priority Order</h3>
                <ol className="space-y-1.5">
                  {cfg.tiebreakers.map((tb, idx) => (
                    <li key={tb.key} className="flex items-center gap-2.5 text-sm text-[#CBD5E1]">
                      <span className="w-5 h-5 rounded-full bg-[#0D192E] border border-[#445E77] text-xs font-semibold text-[#22D3EE] flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <span>{tb.label}</span>
                    </li>
                  ))}
                </ol>
              </div>

              {/* Prize Pool Funding & Payout Ladder */}
              <div className="cmd-panel p-4 space-y-3">
                <h3 className="font-semibold text-white">Prize Pool & Payout Ladder</h3>
                <div>
                  <RuleRow label="Funding Source" value={formatFundingRule(cfg)} />
                  {prize.hasAccrued && (
                    <RuleRow label="Accrued Prize Pool" value={formatCurrency(prize.accrued)} accent />
                  )}
                  {prize.hasGuaranteed && (
                    <RuleRow label="Guaranteed Prize Pool" value={formatCurrency(prize.guaranteed)} />
                  )}
                </div>
                {cfg.payout_structure.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-[#445E77]/60">
                    {cfg.payout_structure.map(tier => {
                      const estPayout = prize.displayTotal > 0 ? Math.round((prize.displayTotal * tier.pct) / 100) : 0;
                      return (
                        <div key={`${tier.place}-${tier.label}`} className="flex items-center justify-between text-sm py-1">
                          <span className="text-[#CBD5E1]">{tier.label}</span>
                          <span className="font-semibold text-white">
                            {tier.pct}%
                            {estPayout > 0 && (
                              <span className="text-[#10B981] ml-1.5">({formatCurrency(estPayout)})</span>
                            )}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Championship Final Rules */}
              {cfg.championship_enabled && (
                <div className="cmd-panel p-4">
                  <h3 className="font-semibold text-white mb-2">Championship Final</h3>
                  <RuleRow label="Event Name" value={cfg.championship_name} accent />
                  <RuleRow label="Qualification Rule" value={formatQualificationRule(cfg)} />
                  <RuleRow label="Starting Stack Formula" value={formatStackConversionRule(cfg)} accent />
                </div>
              )}

              {/* Deal / Chop & Re-Entry Rules */}
              <div className="cmd-panel p-4">
                <h3 className="font-semibold text-white mb-2">Deal / Chop & Re-Entry Rules</h3>
                <RuleRow label="Deal / Chop Points" value={getDealChopLabel(cfg)} />
                <RuleRow label="Re-Entry Policy" value={getReentryLabel(cfg)} />
              </div>
            </section>
          )}
        </main>
      </div>
    </>
    </CommanderPageShell>
  );
}

LeagueDetailPage.getLayout = commanderPageLayout;
