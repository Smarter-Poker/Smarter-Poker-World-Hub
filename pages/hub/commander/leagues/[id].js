/**
 * League Detail Page
 * View league standings, events, awards, teams, scoring rules, and join
 * UI: Dark industrial sci-fi gaming theme, no emojis, Inter font
 * Per API_REFERENCE.md: GET /leagues/:id, GET /leagues/:id/public-standings
 */
import React, { useState, useEffect } from 'react';
import useSWR from 'swr';
import Link from 'next/link';
import { useRouter } from 'next/router';
import SEOHead from '../../../../src/components/seo/SEOHead';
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
} from 'lucide-react';
import { getAuthUser, getFreshAccessToken } from '../../../../src/lib/authUtils';
import { usePersistedState } from '../../../../src/hooks/usePersistedState';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';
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
} from '../../../../src/lib/commanderLeagueDisplay';

const VALID_TABS = new Set(['mine', 'standings', 'events', 'awards', 'scoring']);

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
      <text x={chart.width - 14} y="10" textAnchor="end" fontSize="9" fill="#8FA6BE">#{chart.bestRank}</text>
      {chart.worstRank !== chart.bestRank && (
        <text x={chart.width - 14} y={chart.height - 2} textAnchor="end" fontSize="9" fill="#8FA6BE">#{chart.worstRank}</text>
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
      <p className="text-[11px] text-[#9FB3C8]">{label}</p>
      <p className="text-xl font-bold text-[#22D3EE] mt-0.5">{formatChancePercent(value)}</p>
    </div>
  );
}

function QuestionMyPoints({ leagueId, disputes, hasOpen, onSent, events = [] }) {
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
                <span className={`px-1.5 py-0.5 rounded text-[11px] font-semibold shrink-0 ${d.status === 'resolved'
                  ? 'bg-[#445E77]/20 text-[#9FB3C8] border border-[#445E77]'
                  : 'bg-[#22D3EE]/15 text-[#22D3EE] border border-[#22D3EE]/40'
                  }`}>
                  {d.status === 'resolved' ? 'Answered' : 'Open'}
                </span>
              </div>
              <p className="text-[11px] text-[#8FA6BE]">Asked {formatShortDate(d.opened_at)}</p>
              {d.status === 'resolved' && d.resolution && (
                <div className="pl-2.5 border-l-2 border-[#22D3EE]/60">
                  <p className="text-sm text-[#CBD5E1] break-words">{d.resolution}</p>
                  <p className="text-[11px] text-[#8FA6BE] mt-0.5">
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

function MySeasonPanel({ season, leagueId, disputes, hasOpenDispute, onDisputeSent, disputeEvents, t = (s) => s }) {
  const { me, history, needed, rivals, projection, badges, alerts, titles } = season;
  const recentFirst = [...history].reverse();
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
            <p className="text-[11px] text-[#9FB3C8]">{t('Rank')}</p>
            <p className={me.rank ? 'text-base font-bold text-white' : 'text-sm font-semibold text-[#9FB3C8] leading-6'}>
              {me.rank ? `#${me.rank}` : t('Not Yet Ranked')}
            </p>
          </div>
          <div className="cmd-panel p-3 text-center">
            <p className="text-[11px] text-[#9FB3C8]">{t('Events')}</p>
            <p className="text-base font-bold text-white">{me.events_played.toLocaleString()}</p>
          </div>
          <div className="cmd-panel p-3 text-center">
            <p className="text-[11px] text-[#9FB3C8]">{t('Wins')}</p>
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
            <p className="text-[11px] text-[#8FA6BE] text-center">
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

      {(badges.length > 0 || titles > 0) && (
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
          {badges.length > 0 && (
            <div className="grid grid-cols-2 gap-2">
              {badges.map(b => (
                <div key={b.id} className="p-2.5 rounded-lg bg-[#0D192E] border border-[#445E77]/60">
                  <p className="text-sm font-semibold text-white">{b.label}</p>
                  {b.description && <p className="text-[11px] text-[#9FB3C8] mt-0.5">{b.description}</p>}
                  {b.earned_at && <p className="text-[11px] text-[#8FA6BE] mt-0.5">{formatShortDate(b.earned_at)}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <QuestionMyPoints
        leagueId={leagueId}
        disputes={disputes}
        hasOpen={hasOpenDispute}
        onSent={onDisputeSent}
        events={disputeEvents}
      />
    </section>
  );
}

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
              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] font-semibold bg-[#22D3EE]/15 text-[#86DAFF] border border-[#22D3EE]/40">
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
    <SEOHead
      title={title}
      description={description}
      canonical={canonical}
      ogImage={ogImage}
      noindex={noindex}
      jsonLd={schemas}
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
  const [lang, setLang] = usePersistedState('sp-commander-league-lang', 'en');
  const [persistedTab, setPersistedTab] = usePersistedState('sp-filters-commander-league-detail', 'standings');
  const [pickedThisVisit, setPickedThisVisit] = useState(false);
  const setActiveTab = (tab) => { setPickedThisVisit(true); setPersistedTab(tab); };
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
  const swrKey = mounted && id ? `/api/commander/leagues/${id}` : null;
  const { data: swrData, error: leagueError, isLoading: loading, mutate: refreshLeague } = useSWR(swrKey, async () => {
    const token = await getFreshAccessToken();
    const headers = token ? { Authorization: `Bearer ${token}` } : {};

    const [leagueRes, standingsRes] = await Promise.all([
      fetch(`/api/commander/leagues/${id}`, { headers }).catch(() => ({ ok: false, status: 0 })),
      fetch(`/api/commander/leagues/${id}/public-standings`, { headers }).catch(() => ({ ok: false, status: 0 }))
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
              <h1 className="text-lg font-bold text-white">{t('League Details')}</h1>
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
                <h1 className="text-xl font-bold truncate">{safeText(league.name, 'Poker League')}</h1>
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
                    <span className={myEntry.clinched ? 'text-[#10B981] font-semibold' : myEntry.qualified ? 'text-[#22D3EE] font-medium' : 'text-[#CBD5E1]'}>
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
          {/* 1-Click Share Standings & Bilingual EN / ES Toggle Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              data-testid="share-league-standings-btn"
              onClick={handleShareStandings}
              className="cmd-btn h-11 px-4 text-sm font-semibold inline-flex items-center gap-2"
            >
              <Share2 className="w-4 h-4 text-[#86DAFF]" aria-hidden="true" />
              <span>{shareCopied ? t('Link Copied') : t('Share Standings')}</span>
            </button>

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
            <p className="flex items-center justify-center gap-1.5 text-sm text-[#10B981]" role="status">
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
              disputes={disputes}
              hasOpenDispute={hasOpenDispute}
              onDisputeSent={() => { refreshDisputes(); }}
              disputeEvents={completedEvents.filter(ev => ev.tournament_id)}
              t={t}
            />
          )}

          {/* Standings Tab */}
          {activeTab === 'standings' && (
            <section className="space-y-3">
              {standings.length > 0 && (
                <div className="grid grid-cols-3 gap-2">
                  <div className="cmd-panel p-3 text-center">
                    <p className="text-[11px] text-[#9FB3C8]">{t('Players')}</p>
                    <p className="text-base font-bold text-white">{totalPlayers.toLocaleString()}</p>
                  </div>
                  <div className="cmd-panel p-3 text-center">
                    <p className="text-[11px] text-[#9FB3C8]">{t('Qualified')}</p>
                    <p className="text-base font-bold text-[#22D3EE]">
                      {(summary?.qualified_count ?? standings.filter(s => s.qualified || s.clinched).length).toLocaleString()}
                    </p>
                  </div>
                  <div className="cmd-panel p-3 text-center">
                    <p className="text-[11px] text-[#9FB3C8]">{t('Cut Line')}</p>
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
                ) : standings.length > 0 ? (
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
                    {t('No Standings Yet')}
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
                              <p className="text-xs text-[#10B981]">{formatCurrency(champ.prize)}</p>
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
