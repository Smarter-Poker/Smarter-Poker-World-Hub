/**
 * League Detail Page
 * View league standings, events, awards, teams, scoring rules, and join
 * UI: Dark industrial sci-fi gaming theme, no emojis, Inter font
 * Per API_REFERENCE.md: GET /leagues/:id, GET /leagues/:id/public-standings
 */
import React, { useState, useEffect, useRef } from 'react';
import useSWR from 'swr';
import Link from 'next/link';
import { useRouter } from 'next/router';
import CommanderDiscoverySeoHead from '../../../../src/components/commander/CommanderDiscoverySeoHead';
import { commanderBreadcrumbs } from '../../../../src/lib/seo/commanderBreadcrumbs';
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
  AlertCircle,
  Target,
  Swords,
  MessageSquare,
  RefreshCw,
  Lock,
  Share2,
  Globe,
  ExternalLink,
  Bell,
  CalendarPlus,
  Download,
  Search,
  ChevronRight,
  ChevronDown,
  UserPlus,
  Flame,
  Radio,
} from 'lucide-react';
import { getAuthUser, getFreshAccessToken } from '../../../../src/lib/authUtils';
import { usePersistedState } from '../../../../src/hooks/usePersistedState';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';
import PlayerLocaleSwitcher from '../../../../src/components/commander/player/PlayerLocaleSwitcher';
import { usePlayerLocale } from '../../../../src/lib/commander/usePlayerLocale';
import {
  parseScoringConfig,
  getScoringLabel,
  formatCurrency,
  formatShortDate,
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
  formatOrdinal,
  normalizeMySeason,
  buildRankChart,
  formatChancePercent,
  formatRivalRecord,
  validateDisputeMessage,
  normalizeDisputes,
  resolveLeagueTab,
  DISPUTE_MAX_LENGTH,
  classifyLeagueStatus,
  LeagueLoadError,
  leagueErrorKind,
  normalizeLeagueEvents,
  formatLeagueEventTime,
  showMakeFinalChance,
  formatSimulationsLine,
  formatFinalizationBanner,
  normalizeSponsor,
  resolveLeagueSponsor,
  buildCircuitAndAdvancedRules,
  buildLeagueDetailJsonLd,
  buildLeagueSharePayload,
  translateLeagueUi,
  normalizePayoutLadder,
  normalizeHallOfFame,
  formatHallOfFameSubtitle,
  joinErrorMessage,
  disputeErrorMessage,
  computePathToClinch,
  buildLeagueCalendarUrl,
  formatDivisionLabel,
  formatMilestoneBadges,
  formatDisputeStatus,
  buildLeagueCsvDownloadUrl,
  buildVenueCareerLeaderboardUrl,
  normalizeCareerLeaders,
  normalizeBubbleWatch,
  shortenPublicName,
  resolveLeagueVenueId,
} from '../../../../src/lib/commanderLeagueDisplay';

const VALID_TABS = new Set(['mine', 'standings', 'events', 'awards', 'scoring']);
const STANDINGS_PAGE_SIZE = 25;

function fireSponsorBeacon(leagueId, eventType) {
  if (!leagueId || typeof window === 'undefined') return;
  const payload = JSON.stringify({
    league_id: String(leagueId),
    event_type: eventType,
    surface: 'hub',
  });
  const endpoint = '/api/commander/public/league-sponsor-track';
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([payload], { type: 'application/json' });
      if (navigator.sendBeacon(endpoint, blob)) return;
    }
  } catch (_) {
    // Fall back to keepalive fetch
  }
  try {
    fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
    }).catch(() => {});
  } catch (_) {
    // Telemetry is best-effort
  }
}

// Reads one of the signed-in player's endpoints. 401/404 (signed out, or an
// older Commander deploy without the route) resolve to null so the section hides.
// getFreshAccessToken refreshes an expired session through the Supabase SDK
// rather than sending the stale token from storage.
async function fetchMyLeagueJson(url) {
  const token = await getFreshAccessToken();
  if (!token) return null;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
    .catch(() => ({ ok: false, status: 0 }));
  if (!res.ok) return null;
  try {
    const body = await res.json();
    return body && body.success !== false ? (body.data ?? null) : null;
  } catch (_) {
    return null;
  }
}

async function fetchCareerLeaders(url) {
  const res = await fetch(url).catch(() => null);
  if (!res?.ok) throw new LeagueLoadError(res?.status || 0);
  const body = await res.json();
  return normalizeCareerLeaders(body?.success === false ? {} : (body?.data ?? body));
}

function BubbleWatchStrip({ bubbleWatch, t }) {
  const topClimbers = bubbleWatch?.top_climbers || [];
  const bubblePlayers = bubbleWatch?.bubble_players || [];
  const newlyClinched = bubbleWatch?.newly_clinched || [];
  if (topClimbers.length === 0 && bubblePlayers.length === 0) return null;

  return (
    <div
      data-testid="bubble-watch-strip"
      className="cmd-panel p-3.5 border-[#22D3EE]/35 space-y-2.5"
      aria-label="Biggest Movers And Bubble Watch"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-[#22D3EE] shrink-0" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-white">{t('Biggest Movers & Bubble Watch')}</h3>
        </div>
        {newlyClinched.length > 0 && (
          <span className="px-2 py-0.5 rounded text-xs font-semibold bg-[#5B9DFF]/20 text-[#5B9DFF] border border-[#5B9DFF]/40 shrink-0">
            {newlyClinched.length} Newly Clinched
          </span>
        )}
      </div>

      {topClimbers.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-[#9FB3C8]">Top Climbers</p>
          <div className="flex flex-wrap gap-1.5">
            {topClimbers.slice(0, 3).map((c, idx) => (
              <span
                key={`${c.player_name}-${idx}`}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-[#0D192E] text-white border border-[#445E77]"
              >
                <span className="truncate max-w-[140px]">{c.player_name}</span>
                {c.rank_delta > 0 && (
                  <span className="inline-flex items-center font-semibold text-[#5B9DFF]">
                    <ArrowUp className="w-3 h-3" aria-hidden="true" />
                    {c.rank_delta}
                  </span>
                )}
              </span>
            ))}
          </div>
        </div>
      )}

      {bubblePlayers.length > 0 && (
        <div className="space-y-1.5 pt-1.5 border-t border-[#445E77]/50">
          <p className="text-xs font-semibold text-[#9FB3C8]">Bubble Watch</p>
          <div className="flex flex-wrap gap-1.5">
            {bubblePlayers.slice(0, 4).map((p, idx) => (
              <span
                key={`${p.player_name}-${idx}`}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-[#0D192E] text-[#CBD5E1] border border-[#22D3EE]/35"
              >
                {p.rank ? <span className="font-semibold text-[#22D3EE]">#{p.rank}</span> : null}
                <span className="truncate max-w-[120px] text-white">{p.player_name}</span>
                {p.points_from_cut !== null && p.points_from_cut !== undefined ? (
                  <span className="text-[#86DAFF]">
                    {p.points_from_cut === 0
                      ? 'On Cut'
                      : p.points_from_cut > 0
                        ? `${p.points_from_cut.toLocaleString()} Pts Back`
                        : `+${Math.abs(p.points_from_cut).toLocaleString()} Pts`}
                  </span>
                ) : (
                  <span className="text-[#86DAFF]">{p.points.toLocaleString()} Pts</span>
                )}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function AllTimeCareerLeadersSection({ venueId, mounted, t }) {
  const [open, setOpen] = useState(false);
  const { data: careerData, error: careerError, isLoading: careerLoading, mutate: retryCareerLeaders } = useSWR(mounted && open && venueId ? buildVenueCareerLeaderboardUrl(venueId, 20) : null, fetchCareerLeaders);

  if (!venueId) return null;
  const leaders = careerData?.leaders || [];
  const seasonsCounted = careerData?.seasons_counted || 0;

  return (
    <div className="cmd-panel p-4 space-y-3" data-testid="all-time-career-leaders">
      <button
        type="button"
        data-testid="all-time-career-leaders-toggle"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-2 text-left"
      >
        <span className="flex items-center gap-2 font-semibold text-white">
          <Crown className="w-5 h-5 text-[#22D3EE]" aria-hidden="true" />
          <span>{t('All-Time Career Leaders')}</span>
        </span>
        <ChevronDown className={`w-4 h-4 text-[#9FB3C8] transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>

      {open && (
        <div className="pt-2 border-t border-[#445E77]/60 space-y-2.5">
          {seasonsCounted > 0 && (
            <p className="text-xs text-[#9FB3C8]">
              Across {seasonsCounted.toLocaleString()} {seasonsCounted === 1 ? 'Season' : 'Seasons'}
            </p>
          )}
          {careerLoading ? (
            <p className="text-sm text-[#9FB3C8]">Loading Career Leaders...</p>
          ) : careerError ? (
            <div className="flex items-center justify-between gap-3" role="alert">
              <p className="text-sm text-[#9FB3C8]">Career Leaders Could Not Load</p>
              <button
                type="button"
                data-testid="all-time-career-leaders-retry"
                onClick={() => retryCareerLeaders()}
                className="cmd-btn cmd-btn-secondary h-9 px-3 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                {t('Retry')}
              </button>
            </div>
          ) : leaders.length === 0 ? (
            <p className="text-sm text-[#9FB3C8]">No Career Leaders Recorded Yet</p>
          ) : (
            <div className="divide-y divide-[#445E77]/60">
              {leaders.map((leader, idx) => (
                <div key={`${leader.rank}-${leader.player_name}-${idx}`} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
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
                        {leader.career_final_tables > 0 ? ` · ${leader.career_final_tables} FTs` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-bold text-[#22D3EE]">{leader.lifetime_points.toLocaleString()} Pts</p>
                    {leader.best_season_points > 0 && (
                      <p className="text-xs text-[#8FA6BE]">Best {leader.best_season_points.toLocaleString()}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function RankHistoryChart({ history }) {
  const chart = buildRankChart(history, { width: 320, height: 120, padding: 14 });
  if (!chart) return null;
  const last = chart.points[chart.points.length - 1];
  return (
    <svg
      viewBox={`0 0 ${chart.width} ${chart.height}`}
      className="w-full h-auto"
      role="img"
      aria-label={`Rank History: Best ${formatOrdinal(chart.bestRank)}, Now ${formatOrdinal(last.rank)}`}
    >
      <line x1="14" y1="14" x2={chart.width - 14} y2="14" stroke="#445E77" strokeOpacity="0.5" strokeDasharray="3 3" />
      <line x1="14" y1={chart.height - 14} x2={chart.width - 14} y2={chart.height - 14} stroke="#445E77" strokeOpacity="0.5" strokeDasharray="3 3" />
      <text x={chart.width - 14} y="12" textAnchor="end" fontSize="12" fill="#8FA6BE">#{chart.bestRank}</text>
      {chart.worstRank !== chart.bestRank && (
        <text x={chart.width - 14} y={chart.height - 2} textAnchor="end" fontSize="12" fill="#8FA6BE">#{chart.worstRank}</text>
      )}
      {chart.points.length > 1 && (
        <polyline points={chart.polyline} fill="none" stroke="#22D3EE" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      )}
      {chart.points.map((p, i) => (
        <circle
          key={`${p.x}-${i}`}
          cx={p.x}
          cy={p.y}
          r={i === chart.points.length - 1 ? 4 : 2.5}
          fill={i === chart.points.length - 1 ? '#22D3EE' : '#0D192E'}
          stroke="#22D3EE"
          strokeWidth="1.5"
        />
      ))}
    </svg>
  );
}

function ChanceTile({ label, value }) {
  return (
    <div className="cmd-panel p-3 text-center">
      <p className="text-xs text-[#9FB3C8]">{label}</p>
      <p className="text-xl font-bold text-[#22D3EE] mt-0.5">{formatChancePercent(value)}</p>
    </div>
  );
}

function QuestionMyPoints({ leagueId, disputes, hasOpen, onSent, events = [], lang = 'en' }) {
  const [message, setMessage] = useState('');
  const [tournamentId, setTournamentId] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    const check = validateDisputeMessage(message);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    setSending(true);
    try {
      const token = await getFreshAccessToken();
      if (!token) {
        setError('Sign In To Ask The Director');
        return;
      }
      const res = await fetch(`/api/commander/leagues/${leagueId}/dispute`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(tournamentId ? { message: check.text, tournament_id: tournamentId } : { message: check.text }),
      });
      let body = null;
      try { body = await res.json(); } catch (_) { body = null; }
      if (!res.ok) {
        setError(disputeErrorMessage(body?.error?.code || body?.code, res.status, safeText(body?.error?.message, '')));
        if (res.status === 409) onSent();
        return;
      }
      setMessage('');
      setTournamentId('');
      setSent(true);
      onSent();
    } catch (_) {
      setError('Could Not Send Your Question');
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="cmd-panel p-4 space-y-3">
      <div className="flex items-center gap-2">
        <MessageSquare className="w-5 h-5 text-[#22D3EE]" aria-hidden="true" />
        <h3 className="font-semibold text-white">Question My Points</h3>
      </div>
      {hasOpen ? (
        <p className="text-sm text-[#9FB3C8]">
          Your Question Is With The Director. You Can Ask Another Once It Is Answered.
        </p>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-2">
          <label htmlFor="league-dispute-message" className="block text-sm text-[#9FB3C8]">
            Think Your Points Are Wrong? Tell The Director What Looks Off.
          </label>
          {events.length > 0 && (
            <>
              <label htmlFor="league-dispute-event" className="block text-sm text-[#9FB3C8]">
                Which Event? (Optional)
              </label>
              <select
                id="league-dispute-event"
                value={tournamentId}
                onChange={e => { setTournamentId(e.target.value); setError(''); setSent(false); }}
                className="w-full h-12 rounded-lg bg-[#0D192E] border border-[#445E77] px-3 text-base text-white focus:outline-none focus:border-[#22D3EE]"
              >
                <option value="">Whole Season</option>
                {events.map(ev => (
                  <option key={ev.key} value={ev.tournament_id}>
                    {`${ev.name} - ${formatShortDate(ev.date)}`}
                  </option>
                ))}
              </select>
            </>
          )}
          <textarea
            id="league-dispute-message"
            value={message}
            onChange={e => { setMessage(e.target.value); setError(''); setSent(false); }}
            maxLength={DISPUTE_MAX_LENGTH}
            rows={3}
            className="w-full rounded-lg bg-[#0D192E] border border-[#445E77] p-3 text-base text-white placeholder-[#8FA6BE] focus:outline-none focus:border-[#22D3EE]"
            placeholder="Example: I Finished Third On Tuesday But Got Fourth Place Points"
          />
          {error && <p className="text-sm text-[#EF4444]" role="alert">{error}</p>}
          {sent && !error && <p className="text-sm text-[#22D3EE]">Question Sent To The Director</p>}
          <button
            type="submit"
            disabled={sending}
            className="cmd-btn cmd-btn-primary w-full h-12 font-semibold disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {sending ? <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" /> : 'Send Question'}
          </button>
        </form>
      )}
      {disputes.length > 0 && (
        <div className="pt-3 border-t border-[#445E77]/60 space-y-2.5">
          <p className="text-xs font-semibold text-[#9FB3C8]">Your Questions</p>
          {disputes.map(d => (
            <div key={d.id} className="p-3 rounded-lg bg-[#0D192E] border border-[#445E77]/60 space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm text-white break-words min-w-0">{d.message}</p>
                <span className={`px-2 py-0.5 rounded text-xs font-semibold shrink-0 ${d.status === 'resolved'
                  ? 'bg-[#5B9DFF]/20 text-[#5B9DFF] border border-[#5B9DFF]/40'
                  : d.status === 'dismissed'
                    ? 'bg-[#445E77]/20 text-[#9FB3C8] border border-[#445E77]'
                    : d.status === 'reviewing'
                      ? 'bg-[#1981EC]/20 text-[#86DAFF] border border-[#1981EC]/50'
                      : 'bg-[#22D3EE]/15 text-[#22D3EE] border border-[#22D3EE]/40'
                  }`}>
                  {formatDisputeStatus(d.status, lang)}
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-[#9FB3C8]" data-testid="dispute-status-trail" aria-label="Dispute Status Trail">
                {d.status === 'dismissed' ? (
                  <span className="text-[#9FB3C8] font-medium">
                    {formatDisputeStatus('open', lang)} {'->'} {formatDisputeStatus('dismissed', lang)}
                  </span>
                ) : (
                  ['open', 'reviewing', 'resolved'].map((step, stepIdx) => {
                    const order = { open: 0, reviewing: 1, resolved: 2 };
                    const activeRank = order[d.status] ?? 0;
                    const reached = stepIdx <= activeRank;
                    return (
                      <React.Fragment key={step}>
                        {stepIdx > 0 && <span className="text-[#445E77]" aria-hidden="true">{'->'}</span>}
                        <span className={reached ? 'text-[#22D3EE] font-semibold' : 'text-[#8FA6BE]'}>
                          {formatDisputeStatus(step, lang)}
                        </span>
                      </React.Fragment>
                    );
                  })
                )}
              </div>
              <p className="text-xs text-[#8FA6BE]">Asked {formatShortDate(d.opened_at)}</p>
              {(d.status === 'resolved' || d.status === 'dismissed') && d.resolution && (
                <div className="pl-2.5 border-l-2 border-[#22D3EE]/60">
                  <p className="text-sm text-[#CBD5E1] break-words">{d.resolution}</p>
                  <p className="text-xs text-[#8FA6BE] mt-0.5">
                    {d.resolved_by ? `${d.resolved_by} · ` : ''}{formatShortDate(d.resolved_at)}
                  </p>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function NotificationPrefsPanel({ leagueId, mounted, t }) {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [retryCount, setRetryCount] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedMsg, setSavedMsg] = useState('');
  const [reminders, setReminders] = useState(true);
  const [cutLineAlerts, setCutLineAlerts] = useState(true);
  const [disputeUpdates, setDisputeUpdates] = useState(true);
  const [quietStart, setQuietStart] = useState('22:00');
  const [quietEnd, setQuietEnd] = useState('08:00');

  useEffect(() => {
    if (!mounted || !open || loaded || !leagueId) return;
    let active = true;
    (async () => {
      setLoading(true);
      setLoadError('');
      setError('');
      try {
        const token = await getFreshAccessToken();
        if (!token) {
          if (active) setLoadError('Sign In To Manage Notification Preferences');
          return;
        }
        const res = await fetch(
          `/api/commander/leagues/notification-prefs?league_id=${encodeURIComponent(leagueId)}`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        if (!res.ok) {
          if (active) setLoadError('Could Not Load Notification Preferences');
          return;
        }
        const json = await res.json();
        const prefs = json?.data?.prefs || json?.data || {};
        if (active) {
          setReminders(Boolean(prefs.reminders_enabled ?? prefs.reminders ?? true));
          setCutLineAlerts(Boolean(prefs.cutline_alerts_enabled ?? prefs.cut_line_alerts ?? true));
          setDisputeUpdates(Boolean(prefs.dispute_updates_enabled ?? prefs.dispute_updates ?? true));
          if (typeof prefs.quiet_hours_start === 'string' && prefs.quiet_hours_start) setQuietStart(prefs.quiet_hours_start);
          if (typeof prefs.quiet_hours_end === 'string' && prefs.quiet_hours_end) setQuietEnd(prefs.quiet_hours_end);
          setLoaded(true);
        }
      } catch (_) {
        if (active) setLoadError('Could Not Load Notification Preferences');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [mounted, open, loaded, leagueId, retryCount]);

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSavedMsg('');
    try {
      const token = await getFreshAccessToken();
      if (!token) {
        setError('Sign In To Save Notification Preferences');
        return;
      }
      const res = await fetch('/api/commander/leagues/notification-prefs', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          league_id: leagueId,
          reminders_enabled: reminders,
          cutline_alerts_enabled: cutLineAlerts,
          dispute_updates_enabled: disputeUpdates,
          quiet_hours_start: quietStart,
          quiet_hours_end: quietEnd,
        }),
      });
      if (!res.ok) {
        setError('Could Not Save Notification Preferences');
        return;
      }
      setSavedMsg('Notification Preferences Saved');
    } catch (_) {
      setError('Could Not Save Notification Preferences');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="cmd-panel p-4 space-y-3" data-testid="notification-prefs-panel">
      <button
        type="button"
        data-testid="notification-prefs-toggle"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-2 text-left"
      >
        <span className="flex items-center gap-2 font-semibold text-white">
          <Bell className="w-5 h-5 text-[#22D3EE]" aria-hidden="true" />
          <span>{t('Notification Preferences')}</span>
        </span>
        <ChevronDown className={`w-4 h-4 text-[#9FB3C8] transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>

      {open && (
        <form onSubmit={handleSave} className="space-y-3 pt-2 border-t border-[#445E77]/60">
          {loading ? (
            <p className="text-sm text-[#9FB3C8]">Loading Preferences...</p>
          ) : loadError ? (
            <div className="flex items-center justify-between gap-3" role="alert">
              <p className="text-sm text-[#EF4444]">{loadError}</p>
              <button
                type="button"
                data-testid="notification-prefs-retry"
                onClick={() => setRetryCount((c) => c + 1)}
                className="cmd-btn cmd-btn-secondary h-9 px-3 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                {t('Retry')}
              </button>
            </div>
          ) : (
            <>
              <label className="flex items-center justify-between gap-3 text-sm text-white">
                <span>Reminders</span>
                <input
                  type="checkbox"
                  checked={reminders}
                  onChange={(e) => { setReminders(e.target.checked); setSavedMsg(''); }}
                  className="w-4 h-4 accent-[#22D3EE]"
                />
              </label>
              <label className="flex items-center justify-between gap-3 text-sm text-white">
                <span>Cut-Line Alerts</span>
                <input
                  type="checkbox"
                  checked={cutLineAlerts}
                  onChange={(e) => { setCutLineAlerts(e.target.checked); setSavedMsg(''); }}
                  className="w-4 h-4 accent-[#22D3EE]"
                />
              </label>
              <label className="flex items-center justify-between gap-3 text-sm text-white">
                <span>Dispute Updates</span>
                <input
                  type="checkbox"
                  checked={disputeUpdates}
                  onChange={(e) => { setDisputeUpdates(e.target.checked); setSavedMsg(''); }}
                  className="w-4 h-4 accent-[#22D3EE]"
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="league-quiet-start" className="block text-xs text-[#9FB3C8] mb-1">
                    Quiet Hours Start
                  </label>
                  <input
                    id="league-quiet-start"
                    type="time"
                    value={quietStart}
                    onChange={(e) => { setQuietStart(e.target.value); setSavedMsg(''); }}
                    className="w-full h-11 rounded-lg bg-[#0D192E] border border-[#445E77] px-3 text-sm text-white focus:outline-none focus:border-[#22D3EE]"
                  />
                </div>
                <div>
                  <label htmlFor="league-quiet-end" className="block text-xs text-[#9FB3C8] mb-1">
                    Quiet Hours End
                  </label>
                  <input
                    id="league-quiet-end"
                    type="time"
                    value={quietEnd}
                    onChange={(e) => { setQuietEnd(e.target.value); setSavedMsg(''); }}
                    className="w-full h-11 rounded-lg bg-[#0D192E] border border-[#445E77] px-3 text-sm text-white focus:outline-none focus:border-[#22D3EE]"
                  />
                </div>
              </div>
              {error && <p className="text-sm text-[#EF4444]" role="alert">{error}</p>}
              {savedMsg && !error && <p className="text-sm text-[#5B9DFF]" role="status">{savedMsg}</p>}
              <button
                type="submit"
                disabled={saving}
                className="cmd-btn cmd-btn-primary w-full h-11 text-sm font-semibold disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : 'Save Preferences'}
              </button>
            </>
          )}
        </form>
      )}
    </div>
  );
}

function TeamCaptainRosterRequestPanel({ leagueId, defaultTeamName = '', t }) {
  const [open, setOpen] = useState(false);
  const [teamName, setTeamName] = useState(defaultTeamName);
  const [requestType, setRequestType] = useState('add_player');
  const [targetPlayer, setTargetPlayer] = useState('');
  const [replacingPlayer, setReplacingPlayer] = useState('');
  const [notes, setNotes] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    if (defaultTeamName && !teamName) {
      setTeamName(defaultTeamName);
    }
  }, [defaultTeamName, teamName]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    const team = teamName.trim();
    const target = targetPlayer.trim();
    const replacing = replacingPlayer.trim();
    if (!team) {
      setError('Enter Team Name');
      return;
    }
    if (!target) {
      setError('Enter Target Player Name');
      return;
    }
    if (requestType === 'substitute_player' && !replacing) {
      setError('Enter Replacing Player Name');
      return;
    }
    setSending(true);
    try {
      const token = await getFreshAccessToken();
      if (!token) {
        setError('Sign In To Submit A Roster Request');
        return;
      }
      const res = await fetch('/api/commander/leagues/roster-request', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          league_id: leagueId,
          team_name: team,
          request_type: requestType,
          target_player_name: target,
          ...(requestType === 'substitute_player' ? { replacing_player_name: replacing } : {}),
          notes: notes.trim(),
        }),
      });
      let body = null;
      try { body = await res.json(); } catch (_) { body = null; }
      if (!res.ok) {
        setError(safeText(body?.error?.message || body?.error, 'Could Not Submit Roster Request'));
        return;
      }
      setTargetPlayer('');
      setReplacingPlayer('');
      setNotes('');
      setSuccess('Roster Request Sent To The Director');
    } catch (_) {
      setError('Could Not Submit Roster Request');
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="cmd-panel p-4 space-y-3" data-testid="team-roster-request-panel">
      <button
        type="button"
        data-testid="team-roster-request-toggle"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-2 text-left"
      >
        <span className="flex items-center gap-2 font-semibold text-white">
          <UserPlus className="w-5 h-5 text-[#22D3EE]" aria-hidden="true" />
          <span>{t('Team Captain Roster Request')}</span>
        </span>
        <ChevronDown className={`w-4 h-4 text-[#9FB3C8] transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>

      {open && (
        <form onSubmit={handleSubmit} className="space-y-3 pt-2 border-t border-[#445E77]/60">
          <div>
            <label htmlFor="roster-team-name" className="block text-xs text-[#9FB3C8] mb-1">
              Team Name
            </label>
            <input
              id="roster-team-name"
              type="text"
              required
              value={teamName}
              onChange={(e) => { setTeamName(e.target.value); setError(''); setSuccess(''); }}
              placeholder="Your Team Name"
              className="w-full h-11 rounded-lg bg-[#0D192E] border border-[#445E77] px-3 text-sm text-white placeholder-[#8FA6BE] focus:outline-none focus:border-[#22D3EE]"
            />
          </div>
          <div>
            <label htmlFor="roster-request-type" className="block text-xs text-[#9FB3C8] mb-1">
              Request Type
            </label>
            <select
              id="roster-request-type"
              value={requestType}
              onChange={(e) => { setRequestType(e.target.value); setError(''); setSuccess(''); }}
              className="w-full h-11 rounded-lg bg-[#0D192E] border border-[#445E77] px-3 text-sm text-white focus:outline-none focus:border-[#22D3EE]"
            >
              <option value="add_player">Add Player</option>
              <option value="substitute_player">Substitute Player</option>
              <option value="remove_player">Remove Player</option>
            </select>
          </div>
          <div>
            <label htmlFor="roster-target-player" className="block text-xs text-[#9FB3C8] mb-1">
              Target Player
            </label>
            <input
              id="roster-target-player"
              type="text"
              required
              value={targetPlayer}
              onChange={(e) => { setTargetPlayer(e.target.value); setError(''); setSuccess(''); }}
              placeholder="Player Display Name"
              className="w-full h-11 rounded-lg bg-[#0D192E] border border-[#445E77] px-3 text-sm text-white placeholder-[#8FA6BE] focus:outline-none focus:border-[#22D3EE]"
            />
          </div>
          {requestType === 'substitute_player' && (
            <div>
              <label htmlFor="roster-replacing-player" className="block text-xs text-[#9FB3C8] mb-1">
                Replacing Player
              </label>
              <input
                id="roster-replacing-player"
                type="text"
                value={replacingPlayer}
                onChange={(e) => { setReplacingPlayer(e.target.value); setError(''); setSuccess(''); }}
                placeholder="Player Being Replaced"
                className="w-full h-11 rounded-lg bg-[#0D192E] border border-[#445E77] px-3 text-sm text-white placeholder-[#8FA6BE] focus:outline-none focus:border-[#22D3EE]"
              />
            </div>
          )}
          <div>
            <label htmlFor="roster-request-notes" className="block text-xs text-[#9FB3C8] mb-1">
              Notes
            </label>
            <textarea
              id="roster-request-notes"
              rows={2}
              value={notes}
              onChange={(e) => { setNotes(e.target.value); setError(''); setSuccess(''); }}
              placeholder="Optional Notes For The League Director"
              className="w-full rounded-lg bg-[#0D192E] border border-[#445E77] p-3 text-sm text-white placeholder-[#8FA6BE] focus:outline-none focus:border-[#22D3EE]"
            />
          </div>
          {error && <p className="text-sm text-[#EF4444]" role="alert">{error}</p>}
          {success && !error && <p className="text-sm text-[#5B9DFF]" role="status">{success}</p>}
          <button
            type="submit"
            disabled={sending || !teamName.trim() || !targetPlayer.trim()}
            className="cmd-btn cmd-btn-primary w-full h-11 text-sm font-semibold disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {sending ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : 'Submit Roster Request'}
          </button>
        </form>
      )}
    </div>
  );
}

function MySeasonPanel({
  season,
  leagueId,
  league,
  cfg,
  clinchBoard,
  myStandingRow,
  disputes,
  hasOpenDispute,
  onDisputeSent,
  disputeEvents,
  mounted,
  lang = 'en',
  t = (s) => s,
}) {
  const { me, history, needed, rivals, projection, badges, alerts, titles } = season;
  const recentFirst = [...history].reverse();
  const [wrappedCopied, setWrappedCopied] = useState(false);

  const mergedMyRow = myStandingRow || me;
  const pathToClinch = computePathToClinch(clinchBoard, mergedMyRow, cfg);
  const playerNameForCard = shortenPublicName(mergedMyRow?.player_name || me?.player_name);
  const wrappedCardUrl = leagueId
    ? `/api/og/league-wrapped/${encodeURIComponent(leagueId)}${playerNameForCard ? `?player=${encodeURIComponent(playerNameForCard)}` : ''}`
    : '';
  const milestoneBadges = formatMilestoneBadges(mergedMyRow, lang);

  async function handleShareWrappedCard() {
    if (!wrappedCardUrl) return;
    const absoluteUrl = typeof window !== 'undefined'
      ? `${window.location.origin}${wrappedCardUrl}`
      : `https://smarter.poker${wrappedCardUrl}`;
    const shareTitle = `${safeText(league?.name, 'Poker League')} - Season Wrapped`;
    const shareText = playerNameForCard
      ? `${playerNameForCard} Season Wrapped For ${safeText(league?.name, 'Club Commander League')}`
      : `Season Wrapped For ${safeText(league?.name, 'Club Commander League')}`;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: shareTitle, text: shareText, url: absoluteUrl });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(absoluteUrl);
        setWrappedCopied(true);
        setTimeout(() => setWrappedCopied(false), 2500);
      }
    } catch (_) {
      // Clipboard unavailable
    }
  }

  return (
    <section className="space-y-4">
      {alerts.length > 0 && (
        <ul className="space-y-2" aria-label="Season Alerts">
          {alerts.map((a, idx) => (
            <li
              key={`${a.type}-${idx}`}
              className="flex items-start gap-2 p-3 rounded-lg bg-[#22D3EE]/10 border border-[#22D3EE]/40 text-sm text-white"
            >
              <AlertCircle className="w-4 h-4 text-[#22D3EE] shrink-0 mt-0.5" aria-hidden="true" />
              <span>{a.message}</span>
            </li>
          ))}
        </ul>
      )}

      {/* Interactive My Path To Clinch Card */}
      <div className="cmd-panel p-4 border-[#22D3EE]/45 space-y-2.5" data-testid="my-path-to-clinch-card">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Target className="w-5 h-5 text-[#22D3EE]" aria-hidden="true" />
            <h3 className="font-semibold text-white">{t('My Path To Clinch')}</h3>
          </div>
          <span className={`px-2 py-0.5 rounded text-xs font-semibold ${pathToClinch.status === 'clinched'
            ? 'bg-[#5B9DFF]/20 text-[#5B9DFF] border border-[#5B9DFF]/40'
            : pathToClinch.status === 'qualified'
              ? 'bg-[#22D3EE]/15 text-[#22D3EE] border border-[#22D3EE]/40'
              : 'bg-[#1054AE]/25 text-[#86DAFF] border border-[#1981EC]/50'
            }`}>
            {pathToClinch.status === 'clinched'
              ? 'Clinched'
              : pathToClinch.status === 'qualified'
                ? 'Qualified'
                : pathToClinch.status === 'chasing'
                  ? 'Chasing'
                  : 'Open Race'}
          </span>
        </div>
        <p className="text-sm font-medium text-[#F2F7FF]">{pathToClinch.summary}</p>
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#9FB3C8]">
          {pathToClinch.pointsGap > 0 && (
            <span className="px-2 py-0.5 rounded bg-[#0D192E] border border-[#445E77]">
              Gap: {pathToClinch.pointsGap.toLocaleString()} Pts
            </span>
          )}
          {pathToClinch.eventsRemaining > 0 && (
            <span className="px-2 py-0.5 rounded bg-[#0D192E] border border-[#445E77]">
              {pathToClinch.eventsRemaining} Remaining {pathToClinch.eventsRemaining === 1 ? 'Event' : 'Events'}
            </span>
          )}
        </div>
        {pathToClinch.scenarios.length > 0 && (
          <ul className="space-y-1 pt-1 border-t border-[#445E77]/50">
            {pathToClinch.scenarios.map((line, idx) => (
              <li key={idx} className="text-xs text-[#CBD5E1] flex items-start gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#22D3EE] shrink-0 mt-0.5" aria-hidden="true" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* 1-Tap Season Wrapped Card Share & Download */}
      {wrappedCardUrl && (
        <div className="cmd-panel p-4 border-[#1981EC]/50 space-y-2.5" data-testid="season-wrapped-card-panel">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Award className="w-5 h-5 text-[#86DAFF]" aria-hidden="true" />
              <h3 className="font-semibold text-white">{t('Season Wrapped Card')}</h3>
            </div>
            <span className="text-xs text-[#86DAFF] font-semibold">1200x630 PNG</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              data-testid="season-wrapped-share-btn"
              onClick={handleShareWrappedCard}
              className="cmd-btn cmd-btn-primary h-11 px-3 text-sm font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <Share2 className="w-4 h-4" aria-hidden="true" />
              <span>{wrappedCopied ? t('Link Copied') : 'Share Card'}</span>
            </button>
            <a
              href={wrappedCardUrl}
              target="_blank"
              rel="noopener noreferrer"
              download
              data-testid="season-wrapped-download-link"
              className="cmd-btn h-11 px-3 text-sm font-semibold inline-flex items-center justify-center gap-1.5 text-white"
            >
              <Download className="w-4 h-4 text-[#86DAFF]" aria-hidden="true" />
              <span>Download PNG</span>
            </a>
          </div>
        </div>
      )}

      {needed && (
        <div className="cmd-panel p-4 border-[#22D3EE]/40">
          <div className="flex items-center gap-2 mb-1.5">
            <Target className="w-5 h-5 text-[#22D3EE]" aria-hidden="true" />
            <h3 className="font-semibold text-white">{t('What You Need')}</h3>
          </div>
          <p className="text-sm text-[#CBD5E1]">{needed.message}</p>
        </div>
      )}

      {me && (
        <div className="grid grid-cols-3 gap-2">
          <div className="cmd-panel p-3 text-center">
            <p className="text-xs text-[#9FB3C8]">{t('Rank')}</p>
            <p className={me.rank ? 'text-base font-bold text-white' : 'text-sm font-semibold text-[#9FB3C8] leading-6'}>
              {me.rank ? `#${me.rank}` : t('Not Yet Ranked')}
            </p>
          </div>
          <div className="cmd-panel p-3 text-center">
            <p className="text-xs text-[#9FB3C8]">{t('Events')}</p>
            <p className="text-base font-bold text-white">{me.events_played.toLocaleString()}</p>
          </div>
          <div className="cmd-panel p-3 text-center">
            <p className="text-xs text-[#9FB3C8]">{t('Wins')}</p>
            <p className="text-base font-bold text-[#22D3EE]">{me.wins.toLocaleString()}</p>
          </div>
        </div>
      )}

      {projection && (
        <div className="space-y-1.5">
          {/* make_final_pct is null when the league has no cut: no tile at all. */}
          <div className={`grid ${showMakeFinalChance(projection) ? 'grid-cols-2' : 'grid-cols-1'} gap-2`}>
            {showMakeFinalChance(projection) && (
              <ChanceTile label={t('Chance To Make The Final')} value={projection.make_final_pct} />
            )}
            <ChanceTile label={t('Chance To Win The Season')} value={projection.win_season_pct} />
          </div>
          {formatSimulationsLine(projection) && (
            <p className="text-xs text-[#8FA6BE] text-center">
              {formatSimulationsLine(projection)}
            </p>
          )}
        </div>
      )}

      {history.length > 0 && (
        <div className="cmd-panel p-4 space-y-3">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-[#22D3EE]" aria-hidden="true" />
            <h3 className="font-semibold text-white">Rank History</h3>
          </div>
          <RankHistoryChart history={history} />
          <div className="divide-y divide-[#445E77]/60">
            {recentFirst.map((h, idx) => (
              <div key={`${h.event_date}-${h.tournament_name}-${idx}`} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <p className={`text-sm font-medium truncate ${h.played ? 'text-white' : 'text-[#9FB3C8]'}`}>
                    {h.played ? h.tournament_name : 'Did Not Play'}
                  </p>
                  <p className="text-xs text-[#9FB3C8]">
                    {formatShortDate(h.event_date)}
                    {h.played && h.finish_position ? ` · Finished ${formatOrdinal(h.finish_position)}` : ''}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  {h.played && (
                    <p className="text-sm font-semibold text-[#22D3EE]">+{h.points.toLocaleString()} Pts</p>
                  )}
                  {h.rank_after && <p className="text-xs text-[#9FB3C8]">Rank #{h.rank_after}</p>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {rivals.length > 0 && (
        <div className="cmd-panel p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Swords className="w-5 h-5 text-[#22D3EE]" aria-hidden="true" />
            <h3 className="font-semibold text-white">Rivals</h3>
          </div>
          <div className="divide-y divide-[#445E77]/60">
            {rivals.map((r, idx) => (
              <div key={`${r.player_name}-${idx}`} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white truncate">{r.player_name}</p>
                  <p className="text-xs text-[#9FB3C8]">
                    {r.rank ? `#${r.rank} · ` : ''}{r.points.toLocaleString()} Pts
                  </p>
                </div>
                <p className={`text-xs font-semibold shrink-0 ${r.ahead >= r.behind ? 'text-[#22D3EE]' : 'text-[#EF4444]'}`}>
                  {formatRivalRecord(r)}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {(badges.length > 0 || milestoneBadges.length > 0 || titles > 0) && (
        <div className="cmd-panel p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Award className="w-5 h-5 text-[#22D3EE]" aria-hidden="true" />
              <h3 className="font-semibold text-white">Badges</h3>
            </div>
            {titles > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold bg-[#22D3EE]/15 text-[#22D3EE] border border-[#22D3EE]/40">
                <Crown className="w-3 h-3" aria-hidden="true" />
                {titles} {titles === 1 ? 'Title' : 'Titles'}
              </span>
            )}
          </div>
          {milestoneBadges.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {milestoneBadges.map((label) => (
                <span key={label} className="px-2 py-0.5 rounded text-xs font-semibold bg-[#1054AE]/25 text-[#86DAFF] border border-[#1981EC]/50">
                  {label}
                </span>
              ))}
            </div>
          )}
          {badges.length > 0 && (
            <div className="grid grid-cols-2 gap-2">
              {badges.map(b => (
                <div key={b.id} className="p-2.5 rounded-lg bg-[#0D192E] border border-[#445E77]/60">
                  <p className="text-sm font-semibold text-white">{b.label}</p>
                  {b.description && <p className="text-xs text-[#9FB3C8] mt-0.5">{b.description}</p>}
                  {b.earned_at && <p className="text-xs text-[#8FA6BE] mt-0.5">{formatShortDate(b.earned_at)}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <NotificationPrefsPanel leagueId={leagueId} mounted={mounted} t={t} />

      {cfg?.teams_enabled && (
        <TeamCaptainRosterRequestPanel
          leagueId={leagueId}
          defaultTeamName={safeText(myStandingRow?.team_name, '').trim()}
          t={t}
        />
      )}

      <QuestionMyPoints
        leagueId={leagueId}
        disputes={disputes}
        hasOpen={hasOpenDispute}
        onSent={onDisputeSent}
        events={disputeEvents}
        lang={lang}
      />
    </section>
  );
}

function RankDeltaBadge({ delta }) {
  if (delta === null || delta === undefined) return null;
  if (delta > 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#F4F8FF]">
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
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-semibold bg-[#F4F8FF]/20 text-[#F4F8FF] border border-[#F4F8FF]/40">
        <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
        Clinched
      </span>
    );
  }
  if (qualified) {
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-semibold bg-[#22D3EE]/15 text-[#22D3EE] border border-[#22D3EE]/40">
        Qualified
      </span>
    );
  }
  return null;
}

function StandingRow({ entry, rank, isCurrentUser, cfg, lang = 'en' }) {
  const effectiveRank = Number(entry.rank) > 0 ? Number(entry.rank) : rank;
  const delta = resolveRankDelta(entry, effectiveRank);
  const points = Number(entry.points) || 0;
  const eventsPlayed = Number(entry.events_played) || 0;
  const wins = Number(entry.wins) || 0;
  const cashes = Number(entry.cashes) || 0;
  const knockouts = Number(entry.knockouts) || 0;
  const finalTables = Number(entry.final_tables) || 0;
  const earnings = Number(entry.earnings) || 0;
  const streakWeeks = Number(entry.streak_weeks) || 0;
  const divisionLabel = formatDivisionLabel((entry.wildcard_seat || entry.wildcard) ? 'wildcard' : entry.division, lang);
  const milestoneBadges = formatMilestoneBadges(entry, lang).slice(0, 2);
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
            {divisionLabel && (
              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-semibold bg-[#1054AE]/25 text-[#86DAFF] border border-[#1981EC]/50">
                {divisionLabel}
              </span>
            )}
            {streakWeeks >= 2 && (
              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-xs font-semibold bg-[#22D3EE]/15 text-[#22D3EE] border border-[#22D3EE]/40">
                <Flame className="w-3 h-3" aria-hidden="true" />
                {streakWeeks}w Streak
              </span>
            )}
            {milestoneBadges.map((badgeLabel) => (
              <span key={badgeLabel} className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium bg-[#0D192E] text-[#CBD5E1] border border-[#445E77]">
                {badgeLabel}
              </span>
            ))}
          </div>
          {teamName && (
            <p className="text-xs text-[#86DAFF] truncate mt-0.5">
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
          <p className="text-xs text-[#F4F8FF]">{formatCurrency(earnings)}</p>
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
      <span className="text-xs font-semibold tracking-wide text-[#22D3EE] whitespace-nowrap">
        Championship Cut Line
        {Number.isFinite(Number(cutLinePoints)) && Number(cutLinePoints) > 0
          ? ` - ${Number(cutLinePoints).toLocaleString()} Pts`
          : ''}
      </span>
      <span className="h-px flex-1 bg-[#22D3EE]/40" />
    </div>
  );
}

// `event` is one entry from normalizeLeagueEvents: scored events from
// public-standings (date only, players, winner) or upcoming scheduled events
// from /leagues/[id] (scheduled_start with a clock time).
function EventCard({ event }) {
  const isLive = event.is_live;
  const isPast = event.is_completed;
  const isMajor = event.multiplier > 1;
  const buyinText = event.buyin > 0 ? formatCurrency(event.buyin) : 'Free';
  const timeText = isPast ? '' : formatLeagueEventTime(event);

  return (
    <div className={`p-3 rounded-lg border ${isPast ? 'bg-[#0D192E] border-[#445E77]' : 'bg-[#132240] border-[#22D3EE]'}`}>
      <div className="flex items-start justify-between gap-2 mb-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className={`font-medium ${isPast ? 'text-[#CBD5E1]' : 'text-white'}`}>
              {event.name}
            </p>
            {isMajor && (
              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-xs font-semibold bg-[#22D3EE]/15 text-[#86DAFF] border border-[#22D3EE]/40">
                <Zap className="w-3 h-3" aria-hidden="true" />
                {event.multiplier}x Points
              </span>
            )}
          </div>
          {isPast && event.winner_name && (
            <p className="text-sm text-[#9FB3C8] truncate">Winner: {event.winner_name}</p>
          )}
        </div>
        <span className={`px-2 py-1 rounded text-xs font-medium shrink-0 ${isLive
          ? 'bg-[#F4F8FF]/20 text-[#F4F8FF]'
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
          {formatShortDate(isPast ? event.date : event.scheduled_start)}
        </span>
        {timeText && (
          <span className="flex items-center gap-1">
            <Clock className="w-4 h-4" aria-hidden="true" />
            {timeText}
          </span>
        )}
        <span className="flex items-center gap-1">
          <DollarSign className="w-4 h-4" aria-hidden="true" />
          {buyinText}
        </span>
        {event.players > 0 && (
          <span className="flex items-center gap-1">
            <Users className="w-4 h-4" aria-hidden="true" />
            {event.players.toLocaleString()} Players
          </span>
        )}
        {isPast && event.points_awarded > 0 && (
          <span className="flex items-center gap-1 text-[#86DAFF]">
            {Math.round(event.points_awarded).toLocaleString()} Pts Awarded
          </span>
        )}
      </div>
    </div>
  );
}

function StateMessage({ icon: Icon = AlertCircle, message, children }) {
  return (
    <div className="p-6 text-center space-y-3" role="status">
      <div className="cmd-icon-box mx-auto">
        <Icon className="w-6 h-6" aria-hidden="true" />
      </div>
      <p className="text-[#CBD5E1]">{message}</p>
      {children}
    </div>
  );
}

function RetryButton({ onRetry }) {
  return (
    <button
      type="button"
      onClick={onRetry}
      className="cmd-btn cmd-btn-primary h-11 px-5 font-semibold inline-flex items-center justify-center gap-2"
    >
      <RefreshCw className="w-4 h-4" aria-hidden="true" />
      Retry
    </button>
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

function LeagueSeoHead({ id, league, standings = [], events = [], sponsor = null, noindex = false }) {
  const safeId = typeof id === 'string' && /^[0-9a-zA-Z_-]{1,64}$/.test(id) ? id : '';
  const leagueName = safeText(league?.name, '').trim();
  const seasonText = safeText(league?.season, '').trim();
  const title = leagueName
    ? `${leagueName}${seasonText ? ` - ${seasonText}` : ''} | Club Commander`
    : 'Poker League Standings | Club Commander';
  const description = leagueName
    ? `Live Points Standings, Scoring Rules, Event Schedule, And Season Leaderboard For ${leagueName} On Club Commander.`
    : 'Live Poker League Standings, Points Leaderboards, And Event Schedules At Club Commander Venues.';
  const canonical = safeId ? `/hub/commander/leagues/${encodeURIComponent(safeId)}` : undefined;
  const ogImage = safeId ? `/api/og/league/${encodeURIComponent(safeId)}` : undefined;
  const schemas = safeId && league
    ? [
        ...buildLeagueDetailJsonLd({ id: safeId, league, standings, events, sponsor }),
        commanderBreadcrumbs(leagueName || 'Poker League', `/hub/commander/leagues/${encodeURIComponent(safeId)}`),
      ]
    : undefined;

  return (
    <CommanderDiscoverySeoHead
      schemaType="league"
      entity={league}
      title={title}
      description={description}
      canonical={canonical}
      fallbackPath="/hub/commander/leagues"
      ogImage={ogImage}
      noindex={noindex}
      extraSchemas={schemas}
    />
  );
}

export default function LeagueDetailPage({ initialId = null, initialSeoLeague = null }) {
  const router = useRouter();
  const id = router.query.id || initialId;

  const [justJoined, setJustJoined] = useState(false);
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState('');
  const [joinSuccess, setJoinSuccess] = useState('');
  const [shareCopied, setShareCopied] = useState(false);
  const [standingsSearchInput, setStandingsSearchInput] = useState('');
  const [standingsQuery, setStandingsQuery] = useState('');
  const [standingsPage, setStandingsPage] = useState(1);
  const sponsorImpressionSentRef = useRef(false);
  const [lang, setLang] = usePersistedState('sp-commander-league-lang', 'en');
  const { locale: playerLocale, t: tPlayerUi } = usePlayerLocale();
  useEffect(() => {
    setLang(playerLocale === 'es' ? 'es' : 'en');
  }, [playerLocale, setLang]);
  const [persistedTab, setPersistedTab] = usePersistedState('sp-filters-commander-league-detail', 'standings');
  const [pickedThisVisit, setPickedThisVisit] = useState(false);
  const setActiveTab = (tab) => {
    setPickedThisVisit(true);
    setPersistedTab(tab);
    setStandingsSearchInput('');
    setStandingsQuery('');
  };
  const t = (label) => translateLeagueUi(label, lang);

  // Get current user ID from Supabase session (set by useEffect below)
  const [currentUserId, setCurrentUserId] = React.useState(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  React.useEffect(() => {
    if (!router.isReady) return;
    const authUser = getAuthUser();
    if (authUser?.id) setCurrentUserId(authUser.id);
  }, [router.isReady]);

  // SWR - parallel fetch of league details + public standings. Players only
  // ever read public-standings: /leagues/[id]/standings is staff-only.
  // Gated until mounted so swrLocalStorageProvider never mismatches SSR on repeat visits.
  const standingsParams = new URLSearchParams();
  if (standingsPage > 1 || standingsQuery) {
    standingsParams.set('page', String(standingsPage));
    standingsParams.set('limit', String(STANDINGS_PAGE_SIZE));
    if (standingsQuery) standingsParams.set('q', standingsQuery);
  }
  const standingsQuerySuffix = standingsParams.toString() ? `?${standingsParams.toString()}` : '';
  const swrKey = mounted && id ? `/api/commander/leagues/${id}${standingsQuerySuffix}` : null;
  const { data: swrData, error: leagueError, isLoading: loading, mutate: refreshLeague } = useSWR(swrKey, async () => {
    const token = await getFreshAccessToken();
    const headers = token ? { Authorization: `Bearer ${token}` } : {};

    const [leagueRes, standingsRes] = await Promise.all([
      fetch(`/api/commander/leagues/${id}`, { headers }).catch(() => ({ ok: false, status: 0 })),
      fetch(`/api/commander/leagues/${id}/public-standings${standingsQuerySuffix}`, { headers }).catch(() => ({ ok: false, status: 0 }))
    ]);

    // 404 (missing or practice league) and 5xx/network are different screens.
    if (!leagueRes.ok) throw new LeagueLoadError(leagueRes.status);

    const leagueData = await leagueRes.json();
    if (!leagueData?.success || !leagueData.data?.league) throw new LeagueLoadError(404);

    // 401 = Public Standings off and nobody signed in; 404 = no standings for
    // this league. Neither is "empty standings".
    let standingsState = classifyLeagueStatus(standingsRes.status);
    let standingsData = { success: false, data: {} };
    if (standingsState === 'ok') {
      try {
        standingsData = await standingsRes.json();
        if (!standingsData?.success) standingsState = 'error';
      } catch (_) {
        standingsState = 'error';
      }
    }
    const sd = standingsState === 'ok' ? (standingsData.data || {}) : {};
    const summaryObj = sd.summary || null;

    return {
      league: leagueData.data.league,
      isJoined: Boolean(leagueData.data.is_joined),
      standingsState,
      events: normalizeLeagueEvents({ scored: sd.events, scheduled: leagueData.data.events }),
      standings: Array.isArray(sd.standings) ? sd.standings : [],
      summary: summaryObj,
      pagination: sd.pagination || null,
      liveProjected: sd.live_projected || null,
      bubbleWatch: normalizeBubbleWatch(sd.bubble_watch),
      secondaryAwards: sd.secondary_awards || null,
      teamStandings: Array.isArray(sd.team_standings) ? sd.team_standings : [],
      hallOfFame: normalizeHallOfFame(sd.hall_of_fame),
      payoutLadder: normalizePayoutLadder(sd.payout_ladder),
      sponsor: resolveLeagueSponsor(leagueData.data.league, sd) || normalizeSponsor(sd.league?.sponsor ?? sd.sponsor),
      accruedPrizePool: Number(summaryObj?.accrued_prize_pool) || 0,
    };
    // Live updates: poll the API routes. The raw league and standings tables
    // are not publicly readable, so there is no realtime subscription.
  }, { refreshInterval: 30000, revalidateOnFocus: true });

  // My Season - signed-in only; any 401/404 hides the tab quietly.
  const { data: mySeasonRaw, mutate: refreshMySeason } = useSWR(mounted && id && currentUserId ? `/api/commander/leagues/${id}/my-season` : null, fetchMyLeagueJson);
  const mySeason = normalizeMySeason(mySeasonRaw);
  const hasMySeason = Boolean(mySeason?.me);

  const { data: disputeRaw, mutate: refreshDisputes } = useSWR(mounted && id && hasMySeason ? `/api/commander/leagues/${id}/dispute` : null, fetchMyLeagueJson);
  const { disputes, hasOpen: hasOpenDispute } = normalizeDisputes(disputeRaw?.disputes);
  const activeTab = resolveLeagueTab({ persistedTab, pickedThisVisit, hasMySeason, validTabs: VALID_TABS });

  const league = swrData?.league || null;
  const isJoined = justJoined || Boolean(swrData?.isJoined) || hasMySeason;
  const standingsState = swrData?.standingsState || 'ok';
  const standings = swrData?.standings || [];
  const upcomingEvents = swrData?.events?.upcoming || [];
  const completedEvents = swrData?.events?.completed || [];
  const summary = swrData?.summary || null;
  const secondaryAwards = swrData?.secondaryAwards || null;
  const teamStandings = swrData?.teamStandings || [];
  const hallOfFame = swrData?.hallOfFame || [];
  const payoutLadder = swrData?.payoutLadder || [];
  const sponsor = swrData?.sponsor || (league ? resolveLeagueSponsor(league) : null);
  const accruedPrizePool = swrData?.accruedPrizePool || 0;
  const pagination = swrData?.pagination || null;
  const liveProjected = swrData?.liveProjected || null;
  const bubbleWatch = swrData?.bubbleWatch || normalizeBubbleWatch(null);
  const venueId = resolveLeagueVenueId(league, summary);
  const csvDownloadUrl = buildLeagueCsvDownloadUrl(id);

  // Privacy-safe sponsor impression beacon (fires once per mounted league view)
  useEffect(() => {
    if (!mounted || !id || !sponsor || sponsorImpressionSentRef.current) return;
    sponsorImpressionSentRef.current = true;
    fireSponsorBeacon(id, 'impression');
  }, [mounted, id, sponsor]);

  function goToSignIn() {
    router.push(`/auth/login?redirect=/hub/commander/leagues/${id}`);
  }

  async function handleShareStandings() {
    const sharePayload = buildLeagueSharePayload({ id, league, standings, lang });
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share(sharePayload);
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(sharePayload.url);
        setShareCopied(true);
        setTimeout(() => setShareCopied(false), 2500);
      }
    } catch (_) {
      // Clipboard unavailable in restricted WebView
    }
  }

  async function handleJoinLeague() {
    setJoining(true);
    setJoinError('');
    setJoinSuccess('');
    try {
      const token = await getFreshAccessToken();
      if (!token) {
        goToSignIn();
        return;
      }

      const res = await fetch(`/api/commander/leagues/${id}/join`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      let body = null;
      try { body = await res.json(); } catch (_) { body = null; }
      const code = body?.error?.code || body?.code || '';

      if (res.ok && body?.success !== false) {
        setJustJoined(true);
        setJoinSuccess('You Joined The League');
      } else if (code === 'ALREADY_JOINED') {
        setJustJoined(true);
        setJoinSuccess(joinErrorMessage(code, res.status));
      } else {
        setJoinError(joinErrorMessage(code, res.status));
        return;
      }
      refreshLeague();
      refreshMySeason();
    } catch (_) {
      setJoinError(joinErrorMessage('', 0));
    } finally {
      setJoining(false);
    }
  }

  if (!mounted || loading) {
    return (
      <CommanderPageShell>
        <LeagueSeoHead id={id} league={initialSeoLeague} noindex={!initialSeoLeague} />
        <div style={{ padding: 40 }}><SkeletonLoader variant="card" count={3} /></div>
      </CommanderPageShell>
    );
  }

  if (!league) {
    const failure = leagueErrorKind(leagueError) || 'not_found';
    return (
      <CommanderPageShell>
        <LeagueSeoHead id={id} league={null} noindex={true} />
        <div className="cmd-page">
          <header className="cmd-header-bar">
            <div className="max-w-lg mx-auto px-4 py-3">
              <h1 className="text-lg font-bold text-white">{tPlayerUi('league_detail_title')}</h1>
            </div>
          </header>
          <main className="max-w-lg mx-auto px-4 py-12">
            {failure === 'error' ? (
              <div className="cmd-panel" role="alert">
                <StateMessage message="This League Could Not Load. Check Your Connection And Try Again.">
                  <RetryButton onRetry={() => refreshLeague()} />
                </StateMessage>
              </div>
            ) : (
              <div className="cmd-panel">
                <StateMessage icon={Trophy} message={t('League Not Found')}>
                  <button type="button" className="cmd-btn h-11 px-5 font-semibold" onClick={() => router.push('/hub/commander/leagues')}>
                    {t('All Leagues')}
                  </button>
                </StateMessage>
              </div>
            )}
          </main>
        </div>
      </CommanderPageShell>
    );
  }

  const cfg = parseScoringConfig(league.scoring_system);
  const scoringLabel = safeText(summary?.scoring_label, '') || getScoringLabel(league.scoring_system);
  const prize = formatPrizePoolSummary(league, accruedPrizePool);
  const totalPlayers = Number(summary?.total_players ?? league.player_count) || standings.length || 0;
  const totalEvents = Number(summary?.total_events ?? league.events_count) || completedEvents.length || 0;
  const finalizationBanner = formatFinalizationBanner(summary);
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
      const explicitGap = Number(myEntry.points_from_cut);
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
  const circuitRules = buildCircuitAndAdvancedRules(cfg, league);
  const allLeagueEvents = [...upcomingEvents, ...completedEvents];
  const calendarUrl = buildLeagueCalendarUrl(id);
  const clinchBoard = { standings, summary, upcomingEvents, league };

  const serverTotalPages = Number(pagination?.total_pages) || 0;
  const isClientPaged = !pagination && standings.length > STANDINGS_PAGE_SIZE;
  const totalStandingsPages = serverTotalPages > 0
    ? serverTotalPages
    : Math.max(1, Math.ceil(standings.length / STANDINGS_PAGE_SIZE));
  const displayedStandings = isClientPaged
    ? standings.slice((standingsPage - 1) * STANDINGS_PAGE_SIZE, standingsPage * STANDINGS_PAGE_SIZE)
    : standings;
  const showStandingsSearchOrPaging = totalPlayers > STANDINGS_PAGE_SIZE || standings.length > STANDINGS_PAGE_SIZE || Boolean(standingsQuery) || totalStandingsPages > 1;

  return (
    <CommanderPageShell>
    <>
      <LeagueSeoHead
        id={id}
        league={league}
        standings={standings}
        events={allLeagueEvents}
        sponsor={sponsor}
        noindex={false}
      />

      <div className="cmd-page">
        {/* Header */}
        <div className="cmd-back-row">
          <button type="button" className="cmd-back-link"
            onClick={() => router.back()}
          >
            <ChevronLeft className="w-5 h-5" aria-hidden="true" />
            {t('Back')}
          </button>
        </div>
        <header className="cmd-header-full text-white">
          <div className="max-w-lg mx-auto px-4 py-4">
            <div className="flex items-center gap-3 mb-3">
              <div className="cmd-icon-box cmd-icon-box-glow shrink-0">
                <Trophy className="w-7 h-7" />
              </div>
              <div className="min-w-0">
                <h1 className="text-xl font-bold truncate">{safeText(league.name, tPlayerUi('league_detail_title'))}</h1>
                {seasonLabel && (
                  <p className="text-white/80 text-sm truncate">{seasonLabel}</p>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-white/80">
              <span className="flex items-center gap-1">
                <Users className="w-4 h-4" aria-hidden="true" />
                {totalPlayers.toLocaleString()} {t('Players')}
              </span>
              <span className="flex items-center gap-1">
                <Calendar className="w-4 h-4" aria-hidden="true" />
                {totalEvents.toLocaleString()} {t('Events')}
              </span>
              {prize.primaryText && (
                <span className="flex items-center gap-1 text-[#F4F8FF] font-medium">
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
                  <p className="text-xs font-medium text-[#9FB3C8]">{t('Your Position')}</p>
                  <div className="flex items-center gap-2 mt-0.5">
                    <p className="text-2xl font-bold text-white">#{myRank}</p>
                    <RankDeltaBadge delta={myDelta} />
                    <QualificationBadge qualified={Boolean(myEntry.qualified)} clinched={Boolean(myEntry.clinched)} />
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-xs font-medium text-[#9FB3C8]">{t('Points')}</p>
                  <p className="text-2xl font-bold text-[#22D3EE]">
                    {myPoints.toLocaleString()}
                  </p>
                </div>
              </div>
              {(cutLineStatusText || myProjectedChips !== null) && (
                <div className="mt-3 pt-3 border-t border-[#445E77]/60 flex flex-wrap items-center justify-between gap-2 text-xs">
                  {cutLineStatusText ? (
                    <span className={myEntry.clinched ? 'text-[#F4F8FF] font-semibold' : myEntry.qualified ? 'text-[#22D3EE] font-medium' : 'text-[#CBD5E1]'}>
                      {cutLineStatusText}
                    </span>
                  ) : <span />}
                  {myProjectedChips !== null && (
                    <span className="text-[#86DAFF] font-semibold">
                      {t('Projected Stack')}: {myProjectedChips.toLocaleString()} Chips
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        <main className="max-w-lg mx-auto px-4 py-6 space-y-6">
          <div className="flex justify-end">
            <PlayerLocaleSwitcher
              onChange={(nextLoc) => {
                if (nextLoc === 'es' || nextLoc === 'en') setLang(nextLoc);
              }}
            />
          </div>

          {/* 1-Click Share Standings, Calendar Subscribe & Bilingual EN / ES Toggle Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="share-league-standings-btn"
                onClick={handleShareStandings}
                className="cmd-btn h-11 px-4 text-sm font-semibold inline-flex items-center gap-2"
              >
                <Share2 className="w-4 h-4 text-[#86DAFF]" aria-hidden="true" />
                <span>{shareCopied ? t('Link Copied') : t('Share Standings')}</span>
              </button>
              {calendarUrl && (
                <a
                  href={calendarUrl}
                  download
                  data-testid="add-league-calendar-btn"
                  className="cmd-btn h-11 px-3 text-sm font-semibold inline-flex items-center gap-1.5 text-white"
                >
                  <CalendarPlus className="w-4 h-4 text-[#86DAFF]" aria-hidden="true" />
                  <span>{t('Add Schedule To Calendar')}</span>
                </a>
              )}
            </div>

            <div
              data-testid="league-lang-toggle"
              role="group"
              aria-label="Language Switcher"
              className="inline-flex items-center gap-1"
            >
              <button
                type="button"
                onClick={() => setLang('en')}
                aria-pressed={lang !== 'es'}
                className={`px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1 ${lang !== 'es' ? 'cmd-tab cmd-tab--active' : 'cmd-tab'}`}
              >
                <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                EN
              </button>
              <button
                type="button"
                onClick={() => setLang('es')}
                aria-pressed={lang === 'es'}
                className={`px-3 py-2 rounded-lg text-xs font-semibold ${lang === 'es' ? 'cmd-tab cmd-tab--active' : 'cmd-tab'}`}
              >
                ES
              </button>
            </div>
          </div>

          {finalizationBanner && (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-[#22D3EE]/10 border border-[#22D3EE]/40 text-sm text-white" role="status">
              <CheckCircle2 className="w-4 h-4 text-[#22D3EE] shrink-0 mt-0.5" aria-hidden="true" />
              <span>{finalizationBanner}</span>
            </div>
          )}

          {/* Sponsor Attribution Banner */}
          {sponsor && (
            <section
              data-testid="league-sponsor-banner"
              className="cmd-panel p-4 border-[#1054AE]/70 bg-[#0D192E]"
              aria-label="League Sponsor"
            >
              <div className="flex items-center gap-3">
                {sponsor.logo_url && (
                  <img
                    src={sponsor.logo_url}
                    alt={`${sponsor.name} Logo`}
                    className="w-11 h-11 rounded-lg object-contain bg-[#0A1628] border border-[#445E77]/60 p-1 shrink-0"
                    loading="lazy"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-[#CBD5E1]">
                    {t('Presented By')}{' '}
                    {sponsor.url ? (
                      <a
                        href={sponsor.url}
                        target="_blank"
                        rel="noopener noreferrer sponsored"
                        onClick={() => fireSponsorBeacon(id, 'click')}
                        className="font-semibold text-[#86DAFF] underline-offset-2 hover:underline inline-flex items-center gap-1"
                      >
                        <span>{sponsor.name}</span>
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      </a>
                    ) : (
                      <span className="font-semibold text-white">{sponsor.name}</span>
                    )}
                  </p>
                  {sponsor.tagline && (
                    <p className="text-xs text-[#9FB3C8] truncate mt-0.5">{sponsor.tagline}</p>
                  )}
                </div>
              </div>
            </section>
          )}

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

          {/* Multi-Stage Semi-Final / Regional Circuit Callout */}
          {circuitRules.hasAdvancedRules && (
            <section
              data-testid="league-circuit-summary"
              className="cmd-panel p-4 space-y-2.5 border-[#22D3EE]/35"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-white">
                  {t('Regional Circuit & Multi-Stage Rules')}
                </h2>
                {circuitRules.parentLeagueHref && (
                  <Link
                    href={circuitRules.parentLeagueHref}
                    className="text-xs font-semibold text-[#86DAFF] hover:underline inline-flex items-center gap-1"
                  >
                    <span>{t('View Regional Circuit')}</span>
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </Link>
                )}
              </div>
              <div className="divide-y divide-[#445E77]/50">
                {circuitRules.items.map((item) => (
                  <div key={item.key} className="flex items-start justify-between gap-3 py-1.5 first:pt-0 last:pb-0">
                    <span className="text-xs text-[#9FB3C8]">{t(item.label)}</span>
                    <span className="text-xs font-semibold text-[#86DAFF] text-right">{item.value}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Join Button */}
          {!isJoined && league.status !== 'completed' && (
            <button
              onClick={handleJoinLeague}
              disabled={joining}
              className="cmd-btn cmd-btn-primary w-full h-14 text-lg font-semibold disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {joining ? <Loader2 className="w-5 h-5 animate-spin" /> : t('Join League')}
            </button>
          )}
          {joinError && (
            <p className="text-sm text-[#EF4444] text-center" role="alert">{joinError}</p>
          )}
          {joinSuccess && !joinError && (
            <p className="flex items-center justify-center gap-1.5 text-sm text-[#F4F8FF]" role="status">
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              {joinSuccess}
            </p>
          )}

          {/* Tabs */}
          <div className={`grid ${hasMySeason ? 'grid-cols-5' : 'grid-cols-4'} border-b border-[#445E77]`}>
            {[
              ...(hasMySeason ? [{ key: 'mine', label: 'My Season' }] : []),
              { key: 'standings', label: 'Standings' },
              { key: 'events', label: 'Events' },
              { key: 'awards', label: 'Awards' },
              { key: 'scoring', label: 'Rules' }
            ].map(tab => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`py-3 ${hasMySeason ? 'text-xs sm:text-sm' : 'text-sm'} font-medium leading-tight border-b-2 transition-colors ${activeTab === tab.key
                  ? 'border-[#22D3EE] text-[#22D3EE]'
                  : 'border-transparent text-[#9FB3C8]'
                  }`}
              >
                {t(tab.label)}
              </button>
            ))}
          </div>

          {/* My Season Tab */}
          {activeTab === 'mine' && hasMySeason && (
            <MySeasonPanel
              season={mySeason}
              leagueId={id}
              league={league}
              cfg={cfg}
              clinchBoard={clinchBoard}
              myStandingRow={myEntry}
              disputes={disputes}
              hasOpenDispute={hasOpenDispute}
              onDisputeSent={() => { refreshDisputes(); }}
              disputeEvents={completedEvents.filter(ev => ev.tournament_id)}
              mounted={mounted}
              lang={lang}
              t={t}
            />
          )}

          {/* Standings Tab */}
          {activeTab === 'standings' && (
            <section className="space-y-3">
              {liveProjected?.active && (
                <div
                  data-testid="live-as-it-stands-badge"
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#22D3EE]/15 border border-[#22D3EE]/50 text-xs font-semibold text-[#22D3EE]"
                  role="status"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Radio className="w-4 h-4 animate-pulse" aria-hidden="true" />
                    <span>{t('Live As-It-Stands')}</span>
                  </span>
                  {safeText(liveProjected.event_name, '') && (
                    <span className="text-[#F2F7FF] truncate">{safeText(liveProjected.event_name, '')}</span>
                  )}
                </div>
              )}

              <BubbleWatchStrip bubbleWatch={bubbleWatch} t={t} />

              {csvDownloadUrl && (
                <div className="flex justify-end">
                  <a
                    href={csvDownloadUrl}
                    download
                    data-testid="download-standings-csv-btn"
                    className="cmd-btn h-11 px-3.5 text-sm font-semibold inline-flex items-center justify-center gap-1.5 text-white"
                  >
                    <Download className="w-4 h-4 text-[#86DAFF]" aria-hidden="true" />
                    <span>{t('Download Standings CSV')}</span>
                  </a>
                </div>
              )}

              {showStandingsSearchOrPaging && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    setStandingsPage(1);
                    setStandingsQuery(standingsSearchInput.trim());
                  }}
                  className="flex items-center gap-2"
                  data-testid="standings-search-form"
                >
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#9FB3C8]" aria-hidden="true" />
                    <input
                      type="text"
                      value={standingsSearchInput}
                      onChange={(e) => setStandingsSearchInput(e.target.value)}
                      autoComplete="off"
                      spellCheck={false}
                      onKeyDown={(e) => { if (e.key === 'Escape' && (standingsSearchInput)) { e.preventDefault(); e.stopPropagation(); setStandingsSearchInput(''); } }}
                      placeholder={`${t('Search Standings')}...`}
                      aria-label={t('Search Standings')}
                      className="w-full h-11 rounded-lg bg-[#0D192E] border border-[#445E77] pl-9 pr-3 text-base text-white placeholder-[#8FA6BE] focus:outline-none focus:border-[#22D3EE]"
                    />
                  </div>
                  <button
                    type="submit"
                    className="cmd-btn h-11 px-4 text-sm font-semibold shrink-0"
                  >
                    Search
                  </button>
                  {standingsQuery && (
                    <button
                      type="button"
                      onClick={() => { setStandingsSearchInput(''); setStandingsQuery(''); setStandingsPage(1); }}
                      className="cmd-btn h-11 px-3 text-xs font-semibold shrink-0"
                    >
                      Clear
                    </button>
                  )}
                </form>
              )}

              {standings.length > 0 && (
                <div className="grid grid-cols-3 gap-2">
                  <div className="cmd-panel p-3 text-center">
                    <p className="text-xs text-[#9FB3C8]">{t('Players')}</p>
                    <p className="text-base font-bold text-white">{totalPlayers.toLocaleString()}</p>
                  </div>
                  <div className="cmd-panel p-3 text-center">
                    <p className="text-xs text-[#9FB3C8]">{t('Qualified')}</p>
                    <p className="text-base font-bold text-[#22D3EE]">
                      {(summary?.qualified_count ?? standings.filter(s => s.qualified || s.clinched).length).toLocaleString()}
                    </p>
                  </div>
                  <div className="cmd-panel p-3 text-center">
                    <p className="text-xs text-[#9FB3C8]">{t('Cut Line')}</p>
                    <p className="text-base font-bold text-[#86DAFF]">
                      {cutLinePoints !== null && cutLinePoints > 0 ? `${cutLinePoints.toLocaleString()} Pts` : '--'}
                    </p>
                  </div>
                </div>
              )}

              <div className="cmd-panel overflow-hidden p-0">
                {standingsState === 'sign_in' ? (
                  <StateMessage icon={Lock} message={t('Sign In To See Standings')}>
                    <button type="button" className="cmd-btn cmd-btn-primary h-11 px-5 font-semibold" onClick={goToSignIn}>
                      {t('Sign In')}
                    </button>
                  </StateMessage>
                ) : standingsState === 'not_found' ? (
                  <StateMessage message={t('Standings Are Not Available For This League')} />
                ) : standingsState === 'error' ? (
                  <StateMessage message={t('Standings Could Not Load')}>
                    <RetryButton onRetry={() => refreshLeague()} />
                  </StateMessage>
                ) : displayedStandings.length > 0 ? (
                  <div className="divide-y divide-[#445E77]/60">
                    {displayedStandings.map((entry, index) => {
                      const absoluteIdx = isClientPaged ? (standingsPage - 1) * STANDINGS_PAGE_SIZE + index : index;
                      return (
                        <React.Fragment key={entry.player_id || entry.player_key || `${entry.player_name}-${absoluteIdx}`}>
                          <StandingRow
                            entry={entry}
                            rank={absoluteIdx + 1}
                            isCurrentUser={Boolean(currentUserId && entry.player_id === currentUserId)}
                            cfg={cfg}
                            lang={lang}
                          />
                          {!standingsQuery && cutLineIndex === absoluteIdx && (
                            <CutLineDivider cutLinePoints={cutLinePoints} />
                          )}
                        </React.Fragment>
                      );
                    })}
                  </div>
                ) : (
                  <div className="p-6 text-center text-[#9FB3C8]">
                    {t('No Standings Yet')}
                  </div>
                )}
              </div>

              {totalStandingsPages > 1 && (
                <div
                  className="flex items-center justify-between gap-2 pt-1"
                  data-testid="standings-pagination"
                  aria-label="Standings Pagination"
                >
                  <button
                    type="button"
                    disabled={standingsPage <= 1}
                    onClick={() => setStandingsPage((p) => Math.max(1, p - 1))}
                    className="cmd-btn h-11 px-3 text-sm font-semibold inline-flex items-center gap-1 disabled:opacity-40"
                  >
                    <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                    <span>{t('Previous')}</span>
                  </button>
                  <span className="text-xs font-semibold text-[#CBD5E1]">
                    Page {standingsPage} Of {totalStandingsPages}
                  </span>
                  <button
                    type="button"
                    disabled={standingsPage >= totalStandingsPages}
                    onClick={() => setStandingsPage((p) => Math.min(totalStandingsPages, p + 1))}
                    className="cmd-btn h-11 px-3 text-sm font-semibold inline-flex items-center gap-1 disabled:opacity-40"
                  >
                    <span>{t('Next')}</span>
                    <ChevronRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              )}

              <AllTimeCareerLeadersSection venueId={venueId} mounted={mounted} t={t} />
            </section>
          )}

          {/* Events Tab */}
          {activeTab === 'events' && (
            <section className="space-y-5">
              {upcomingEvents.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold text-[#86DAFF]">{t('Upcoming Events')}</h3>
                  {upcomingEvents.map(event => (
                    <EventCard key={event.key} event={event} />
                  ))}
                </div>
              )}
              {completedEvents.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold text-[#9FB3C8]">{t('Completed Events')}</h3>
                  {completedEvents.map(event => (
                    <EventCard key={event.key} event={event} />
                  ))}
                </div>
              )}
              {upcomingEvents.length === 0 && completedEvents.length === 0 && (
                <div className="cmd-panel p-6 text-center text-[#9FB3C8]">
                  {t('No Events Scheduled')}
                </div>
              )}
            </section>
          )}

          {/* Awards & Teams Tab */}
          {activeTab === 'awards' && (
            <section className="space-y-5">
              {/* Secondary Awards */}
              <div className="cmd-panel p-4 space-y-3">
                <h3 className="font-semibold text-white">{t('Season Secondary Awards')}</h3>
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
                  <p className="text-sm text-[#9FB3C8]">{t('No Secondary Awards Yet')}</p>
                )}
              </div>

              {/* Team Standings */}
              {teamStandings.length > 0 && (
                <div className="cmd-panel p-4 space-y-3">
                  <h3 className="font-semibold text-white">{t('Team Standings')}</h3>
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
                    <h3 className="font-semibold text-white">{t('Hall Of Fame')}</h3>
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
                      {hallOfFame.map(champ => (
                        <div key={champ.key} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                          <div className="min-w-0">
                            <p className="font-medium text-white truncate">{champ.champion_name}</p>
                            <p className="text-xs text-[#9FB3C8] truncate">{formatHallOfFameSubtitle(champ)}</p>
                          </div>
                          <div className="text-right shrink-0">
                            {champ.points > 0 && (
                              <p className="text-sm font-semibold text-[#22D3EE]">
                                {champ.points.toLocaleString()} Pts
                              </p>
                            )}
                            {champ.prize > 0 && (
                              <p className="text-xs text-[#F4F8FF]">{formatCurrency(champ.prize)}</p>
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
                  <h3 className="font-semibold text-white">{t('Scoring Formula')}</h3>
                  <span className="px-2 py-0.5 rounded text-xs font-medium bg-[#22D3EE]/15 text-[#22D3EE] border border-[#22D3EE]/40">
                    {cfg.formula.shortLabel}
                  </span>
                </div>
                <p className="text-sm font-medium text-[#86DAFF]">{cfg.formula.label}</p>
                <p className="text-sm text-[#9FB3C8]">{cfg.formula.description}</p>
                <div className="pt-1">
                  <RuleRow label={t('Game Variant')} value={cfg.game_variant} />
                  <RuleRow label={t('Schedule Cadence')} value={cfg.cadence_label} />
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
                <h3 className="font-semibold text-white mb-2">{t('Bonus Points')}</h3>
                <RuleRow label={t('Attendance Points')} value={`${cfg.participation} Pts`} />
                <RuleRow label={t('Knockout Bonus')} value={cfg.per_knockout > 0 ? `+${cfg.per_knockout} Pts / KO` : 'None'} accent={cfg.per_knockout > 0} />
                {cfg.leader_bounty_bonus > 0 && (
                  <RuleRow label={t('Points Leader Bounty')} value={`+${cfg.leader_bounty_bonus} Pts`} accent />
                )}
                <RuleRow label={t('Final Table Bonus')} value={cfg.final_table_bonus > 0 ? `+${cfg.final_table_bonus} Pts` : 'None'} accent={cfg.final_table_bonus > 0} />
                <RuleRow label={t('In-The-Money Bonus')} value={cfg.itm_bonus > 0 ? `+${cfg.itm_bonus} Pts` : 'None'} accent={cfg.itm_bonus > 0} />
                <RuleRow label={t('Early-Bird Bonus')} value={cfg.early_bird_bonus > 0 ? `+${cfg.early_bird_bonus} Pts` : 'None'} accent={cfg.early_bird_bonus > 0} />
              </div>

              {/* Multi-Stage Semi-Final & Regional Circuit Rules */}
              {circuitRules.hasAdvancedRules && (
                <div className="cmd-panel p-4">
                  <h3 className="font-semibold text-white mb-2">{t('Regional Circuit & Multi-Stage Rules')}</h3>
                  {circuitRules.items.map((item) => (
                    <RuleRow key={item.key} label={t(item.label)} value={item.value} accent />
                  ))}
                </div>
              )}

              {/* Season Cap & Eligibility */}
              <div className="cmd-panel p-4">
                <h3 className="font-semibold text-white mb-2">{t('Season Rules & Eligibility')}</h3>
                <RuleRow
                  label={t('Best-N Event Cap')}
                  value={cfg.best_n_events > 0 ? `Best ${cfg.best_n_events} Events Count` : 'All Events Count'}
                />
                <RuleRow
                  label={t('Drop Lowest Weeks')}
                  value={cfg.drop_lowest_n > 0 ? `Lowest ${cfg.drop_lowest_n} Dropped` : 'None'}
                />
                <RuleRow
                  label={t('Min Events To Qualify')}
                  value={cfg.min_events_to_qualify > 0 ? `${cfg.min_events_to_qualify} Events` : 'No Minimum'}
                />
                {cfg.min_players_for_points > 0 && (
                  <RuleRow label={t('Min Field Size')} value={`${cfg.min_players_for_points} Players`} />
                )}
                {cfg.min_buyin_amount > 0 && (
                  <RuleRow label={t('Min Qualifying Buy-In')} value={formatCurrency(cfg.min_buyin_amount)} />
                )}
                <RuleRow label={t('Qualifying Events')} value={cfg.event_filter_label} />
              </div>

              {/* Placement Points Table */}
              {cfg.points_by_place.length > 0 && (
                <div className="cmd-panel p-4">
                  <h3 className="font-semibold text-white mb-3">{t('Placement Points Table')}</h3>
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
                <h3 className="font-semibold text-white mb-2">{t('Tiebreaker Priority Order')}</h3>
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
                <h3 className="font-semibold text-white">{t('Prize Pool & Payout Ladder')}</h3>
                <div>
                  <RuleRow label={t('Funding Source')} value={formatFundingRule(cfg)} />
                  {prize.hasAccrued && (
                    <RuleRow label={t('Accrued Prize Pool')} value={formatCurrency(prize.accrued)} accent />
                  )}
                  {prize.hasGuaranteed && (
                    <RuleRow label={t('Guaranteed Prize Pool')} value={formatCurrency(prize.guaranteed)} />
                  )}
                </div>
                {payoutLadder.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-[#445E77]/60">
                    <p className="text-xs font-semibold text-[#9FB3C8]">{t('Projected Season Payouts')}</p>
                    {payoutLadder.map(row => (
                      <div key={row.place} className="flex items-center justify-between gap-3 text-sm py-1">
                        <span className="text-[#CBD5E1] min-w-0 truncate">
                          {formatOrdinal(row.place)}
                          {row.player_name ? <span className="text-[#9FB3C8]"> · {row.player_name}</span> : null}
                        </span>
                        <span className="font-semibold text-white shrink-0">
                          {row.amount > 0 ? formatCurrency(row.amount) : '--'}
                          {row.pct > 0 && <span className="text-[#9FB3C8] font-normal ml-1.5">({row.pct}%)</span>}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                {payoutLadder.length === 0 && cfg.payout_structure.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-[#445E77]/60">
                    {cfg.payout_structure.map(tier => {
                      const estPayout = prize.displayTotal > 0 ? Math.round((prize.displayTotal * tier.pct) / 100) : 0;
                      return (
                        <div key={`${tier.place}-${tier.label}`} className="flex items-center justify-between text-sm py-1">
                          <span className="text-[#CBD5E1]">{tier.label}</span>
                          <span className="font-semibold text-white">
                            {tier.pct}%
                            {estPayout > 0 && (
                              <span className="text-[#F4F8FF] ml-1.5">({formatCurrency(estPayout)})</span>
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
                  <h3 className="font-semibold text-white mb-2">{t('Championship Final')}</h3>
                  <RuleRow label={t('Event Name')} value={cfg.championship_name} accent />
                  <RuleRow label={t('Qualification Rule')} value={formatQualificationRule(cfg)} />
                  <RuleRow label={t('Starting Stack Formula')} value={formatStackConversionRule(cfg)} accent />
                </div>
              )}

              {/* Deal / Chop & Re-Entry Rules */}
              <div className="cmd-panel p-4">
                <h3 className="font-semibold text-white mb-2">{t('Deal / Chop & Re-Entry Rules')}</h3>
                <RuleRow label={t('Deal / Chop Points')} value={getDealChopLabel(cfg)} />
                <RuleRow label={t('Re-Entry Policy')} value={getReentryLabel(cfg)} />
              </div>
            </section>
          )}
        </main>
      </div>
    </>
    </CommanderPageShell>
  );
}

export async function getServerSideProps({ params }) {
  const rawId = typeof params?.id === 'string' ? params.id.trim() : '';
  const initialId = /^[0-9a-zA-Z_-]{1,64}$/.test(rawId) ? rawId : null;
  let initialSeoLeague = null;

  if (initialId && /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(initialId)) {
    const origin = process.env.COMMANDER_API_ORIGIN || 'https://commander.smarter.poker';
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2000);
    try {
      const res = await fetch(`${origin}/api/leagues/${encodeURIComponent(initialId)}`, {
        signal: ctrl.signal,
        headers: { accept: 'application/json' },
      });
      if (res.ok) {
        const json = await res.json();
        const l = json?.success ? json.data?.league : null;
        if (l && typeof l === 'object' && !l.is_practice) {
          initialSeoLeague = {
            id: initialId,
            name: safeText(l.name, 'Poker League'),
            season: safeText(l.season, ''),
            description: safeText(l.description, ''),
            season_start: safeText(l.season_start, '') || null,
            season_end: safeText(l.season_end, '') || null,
          };
        }
      }
    } catch (_) {
      // Client SWR loads full league state in browser when server preview times out
    } finally {
      clearTimeout(timer);
    }
  }

  return { props: { initialId, initialSeoLeague } };
}

LeagueDetailPage.getLayout = commanderPageLayout;
