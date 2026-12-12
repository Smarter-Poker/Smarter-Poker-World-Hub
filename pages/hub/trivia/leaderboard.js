import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import SEOHead from '../../../src/components/seo/SEOHead';
import HubPageSummary from '../../../src/components/seo/HubPageSummary';
import { HubPageSummarySchema } from '../../../src/components/seo/HubPageSummary';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import PageTransition from '../../../src/components/transitions/PageTransition';
import TriviaErrorBoundary from '../../../src/components/trivia/TriviaErrorBoundary';
import TriviaHelpButton from '../../../src/components/trivia/TriviaHelpButton';
import TriviaConsole from '../../../src/components/trivia/console/TriviaConsole';
import ResponsiveModeArt from '../../../src/components/trivia/console/ResponsiveModeArt';
import { TRIVIA_INTRO_ART } from '../../../src/config/triviaIntroArt.mjs';
import { supabase } from '../../../src/lib/supabase';
import { authedFetch } from '../../../src/lib/authUtils';
import { useAvatar } from '../../../src/contexts/AvatarContext';
import { usePersistedState } from '../../../src/hooks/usePersistedState';
import useHasMounted from '../../../src/hooks/useHasMounted';
import useOnlineStatus from '../../../src/hooks/useOnlineStatus';
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import { formatTriviaDisplayNumber } from '../../../src/lib/trivia/formatTriviaDisplayNumber';
import { getTodayCST } from '../../../src/lib/trivia/getTodayCST';
import { nightlyDisplayName } from '../../../src/lib/trivia/nightlyDisplayName.mjs';
import { ELO_TIER_THRESHOLDS, eloTierInk } from '../../../src/lib/trivia/integrityAndElo.mjs';
import {
    TRIVIA_PERIOD_FILTERS,
    TRIVIA_SCORE_MODES,
    filterTriviaScores,
    paginateRankedScores,
    rankComparableTriviaScores,
    triviaPeriodStart,
    triviaModeLabel,
} from '../../../src/lib/trivia/progressAccount.mjs';

const PAGE_SIZE = 20;
const SOLO_API_LIMIT = 100;
const SOLO_FALLBACK_LIMIT = 200;
const SOLO_BOARD = 'solo';
const TOURNAMENT_BOARD = 'tournament';
const SEASON_BOARD = 'nightly_season';
const PVP_ELO_BOARD = 'pvp_elo';
const EVENT_SLOT_FILTERS = [
    { id: 'all', label: 'All Events' },
    { id: 'matinee', label: '1 PM Matinee' },
    { id: 'nightly', label: '8 PM Nightly' },
];

function isMatineeScheduleEvent(event) {
    if (!event) return false;
    return event.localStartTime === '13:00'
        || String(event.scheduleKey || '').startsWith('matinee:')
        || /\bmatinee\b|1:00\s*pm|1\s*pm/i.test(String(event.name || ''));
}

function isDoubleHeaderEntry(entry, doubleHeaderNames) {
    if (!entry) return false;
    if (entry.doubleHeader === true || entry.isDoubleHeader === true || entry.double_header === true) return true;
    if (Number(entry.matineeEvents || entry.matinee_events || 0) > 0 && Number(entry.nightlyEvents || entry.nightly_events || 0) > 0) {
        return true;
    }
    if (Number(entry.slotsPlayed || entry.slots_played || 0) >= 2) return true;
    if (doubleHeaderNames && doubleHeaderNames.size > 0) {
        const key = String(entry.displayName || '').trim().toLowerCase();
        if (key && doubleHeaderNames.has(key)) return true;
    }
    return false;
}

function titleName(name) {
    return String(name || '').replace(/(^|[\s_.-])(\p{Ll})/gu, (match, lead, letter) => lead + letter.toUpperCase());
}

function rankLabel(rank) {
    if (rank === 1) return '1st';
    if (rank === 2) return '2nd';
    if (rank === 3) return '3rd';
    return `#${formatTriviaDisplayNumber(rank)}`;
}

function rankTier(rank) {
    if (rank === 1) return 'first';
    if (rank === 2) return 'second';
    if (rank === 3) return 'third';
    return 'ranked';
}

function normalizeSoloApiEntry(entry, index, offset = 0) {
    const userId = entry?.userId ?? entry?.user_id ?? null;
    const displayName = entry?.displayName || entry?.username || (userId ? `Player ${String(userId).slice(0, 6)}` : 'Anonymous Player');
    const totalQuestions = Math.max(0, Number(entry?.totalQuestions ?? entry?.total_questions) || 0);
    const correctCount = Math.max(0, Number(entry?.correctCount ?? entry?.correct_count) || 0);
    const rawAccuracy = entry?.accuracy ?? entry?.accuracyPct ?? entry?.accuracy_pct;
    const accuracy = rawAccuracy !== undefined && rawAccuracy !== null && Number.isFinite(Number(rawAccuracy))
        ? Math.round(Number(rawAccuracy))
        : (totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : null);
    const rawRank = Number(entry?.rank);
    return {
        ...entry,
        id: entry?.id || `${userId || displayName}-${offset + index}`,
        identity: entry?.identity || userId || `name:${displayName}`,
        user_id: userId,
        userId,
        displayName,
        username: entry?.username || displayName,
        score: Number(entry?.score) || 0,
        accuracy,
        rank: Number.isFinite(rawRank) && rawRank > 0 ? rawRank : offset + index + 1,
        play_date: entry?.playDate ?? entry?.play_date ?? null,
    };
}

function resolveSoloNextTier(viewerRank, viewerScore, rows) {
    if (!Number.isFinite(viewerRank) || viewerRank <= 1) return { pointsToNext: null, nextTierLabel: null };
    const list = Array.isArray(rows) ? rows : [];
    const above = list.find((row) => Number(row.rank) === viewerRank - 1)
        || [...list].reverse().find((row) => Number(row.rank) < viewerRank && Number(row.score) > viewerScore)
        || (list.length > 0 && viewerRank > Number(list[list.length - 1].rank) ? list[list.length - 1] : null);
    if (!above) return { pointsToNext: null, nextTierLabel: null };
    const delta = Math.max(1, Math.ceil(Number(above.score) - viewerScore));
    const targetRank = Number(above.rank);
    const tierLabel = targetRank <= 3
        ? `Top ${targetRank}`
        : targetRank <= 10
            ? 'Top 10'
            : targetRank <= 20
                ? 'Top 20'
                : targetRank <= 100
                    ? 'Top 100'
                    : rankLabel(targetRank);
    return { pointsToNext: delta, nextTierLabel: tierLabel };
}

function normalizeSoloViewer(rawViewer, rows, currentUserId) {
    const list = Array.isArray(rows) ? rows : [];
    if (rawViewer && typeof rawViewer === 'object') {
        const rank = Number(rawViewer.rank);
        const score = Number(rawViewer.score);
        if (Number.isFinite(rank) && rank > 0) {
            const safeScore = Number.isFinite(score) ? score : 0;
            const rawAccuracy = rawViewer.accuracy ?? rawViewer.accuracyPct ?? rawViewer.accuracy_pct;
            const totalQuestions = Math.max(0, Number(rawViewer.totalQuestions ?? rawViewer.total_questions) || 0);
            const correctCount = Math.max(0, Number(rawViewer.correctCount ?? rawViewer.correct_count) || 0);
            const accuracy = rawAccuracy !== undefined && rawAccuracy !== null && Number.isFinite(Number(rawAccuracy))
                ? Math.round(Number(rawAccuracy))
                : (totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : null);
            const apiPoints = Number(
                rawViewer.pointsToNextTier
                ?? rawViewer.pointsToNext
                ?? rawViewer.pointsToNextRank
                ?? rawViewer.deltaToNext
                ?? NaN,
            );
            const computed = resolveSoloNextTier(rank, safeScore, list);
            return {
                user_id: rawViewer.userId ?? rawViewer.user_id ?? currentUserId,
                displayName: rawViewer.displayName || rawViewer.username || 'You',
                rank,
                score: safeScore,
                accuracy,
                pointsToNext: Number.isFinite(apiPoints) && apiPoints > 0 ? Math.ceil(apiPoints) : computed.pointsToNext,
                nextTierLabel: rawViewer.nextTierLabel || rawViewer.nextTier || computed.nextTierLabel,
            };
        }
    }
    if (currentUserId) {
        const found = list.find((entry) => (entry.user_id || entry.userId) === currentUserId);
        if (found) {
            const computed = resolveSoloNextTier(found.rank, found.score, list);
            return {
                user_id: currentUserId,
                displayName: found.displayName,
                rank: found.rank,
                score: found.score,
                accuracy: found.accuracy,
                pointsToNext: computed.pointsToNext,
                nextTierLabel: computed.nextTierLabel,
            };
        }
    }
    return null;
}

function resolveNextEloTier(elo) {
    const rating = Number(elo);
    if (!Number.isFinite(rating)) return null;
    const ascending = [...ELO_TIER_THRESHOLDS].sort((a, b) => a.minElo - b.minElo);
    const nextTier = ascending.find((tier) => tier.minElo > rating);
    if (!nextTier) return null;
    return {
        tier: nextTier.tier,
        pointsNeeded: Math.max(1, Math.ceil(nextTier.minElo - rating)),
    };
}

async function fetchLeaderboardApiJson(url, signedIn) {
    const response = signedIn
        ? await authedFetch(url)
        : await fetch(url, { credentials: 'include', cache: 'no-store' });
    const body = await response.json().catch(() => null);
    if (!response.ok || !body || body.success === false) {
        const error = new Error(body?.error || `request_failed_${response.status}`);
        error.status = response.status;
        throw error;
    }
    return body;
}

function extractApiLeaderboardRows(payload, offset = 0) {
    const rawList = Array.isArray(payload?.items)
        ? payload.items
        : Array.isArray(payload?.leaderboard)
            ? payload.leaderboard
            : Array.isArray(payload?.entries)
                ? payload.entries
                : Array.isArray(payload?.rows)
                    ? payload.rows
                    : null;
    if (!rawList) return null;
    return rawList.map((entry, idx) => normalizeSoloApiEntry(entry, idx, offset));
}

async function fetchComparableScores(mode, period, today, { signedIn = false, currentUserId = null, page = 1, pageSize = PAGE_SIZE } = {}) {
    const isTodayDaily = mode === 'daily' && period === 'today';
    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.max(1, Number(pageSize) || PAGE_SIZE);
    const offset = (safePage - 1) * safeLimit;

    if (isTodayDaily) {
        try {
            const dailyUrl = `/api/trivia/daily-leaderboard?limit=${safeLimit}&offset=${offset}`;
            const dailyPayload = await fetchLeaderboardApiJson(dailyUrl, signedIn);
            const dailyRows = extractApiLeaderboardRows(dailyPayload, offset);
            if (dailyRows) {
                const viewer = normalizeSoloViewer(dailyPayload.viewer || dailyPayload.myRankEntry || null, dailyRows, currentUserId);
                return {
                    rows: dailyRows,
                    viewer,
                    total: Math.max(
                        offset + dailyRows.length,
                        Number(dailyPayload.totalFinishers ?? dailyPayload.totalPlayers ?? dailyPayload.total ?? dailyPayload.totalEntrants ?? (offset + dailyRows.length)) || 0,
                    ),
                    partial: false,
                    dailyDate: dailyPayload.date || dailyPayload.playDate || today,
                    source: 'daily_api',
                    serverPaged: true,
                };
            }
        } catch {
            // Fall through to unified /api/trivia/leaderboard endpoint.
        }
    }

    try {
        const apiUrl = `/api/trivia/leaderboard?mode=${encodeURIComponent(mode)}&period=${encodeURIComponent(period)}&limit=${safeLimit}&offset=${offset}`;
        const payload = await fetchLeaderboardApiJson(apiUrl, signedIn);
        const apiRows = extractApiLeaderboardRows(payload, offset);
        if (apiRows) {
            const viewer = normalizeSoloViewer(payload.viewer || payload.myRankEntry || null, apiRows, currentUserId);
            return {
                rows: apiRows,
                viewer,
                total: Math.max(
                    offset + apiRows.length,
                    Number(payload.totalPlayers ?? payload.total ?? payload.totalEntrants ?? (offset + apiRows.length)) || 0,
                ),
                partial: false,
                dailyDate: isTodayDaily ? (payload.date || today) : null,
                source: 'leaderboard_api',
                serverPaged: true,
            };
        }
    } catch {
        // Graceful single-page bounded fallback when API is temporarily unavailable.
    }

    let query = supabase
        .from('trivia_scores')
        .select('id, user_id, username, mode, score, correct_count, total_questions, play_date, server_verified')
        .eq('server_verified', true)
        .eq('mode', mode)
        .order('score', { ascending: false })
        .order('id', { ascending: true })
        .range(0, SOLO_FALLBACK_LIMIT - 1);
    const periodStart = triviaPeriodStart(period, today);
    if (periodStart) query = query.gte('play_date', periodStart);
    const { data, error } = await query;
    if (error) throw error;
    const filtered = filterTriviaScores(data || [], { mode, period, today });
    const ranked = rankComparableTriviaScores(filtered);
    return {
        rows: ranked,
        viewer: normalizeSoloViewer(null, ranked, currentUserId),
        total: ranked.length,
        partial: (data?.length || 0) >= SOLO_FALLBACK_LIMIT,
        dailyDate: isTodayDaily ? today : null,
        source: 'fallback',
        serverPaged: false,
    };
}

async function readJson(response) {
    const body = await response.json().catch(() => null);
    if (!response.ok || body?.success !== true) {
        const error = new Error(body?.error || `request_failed_${response.status}`);
        error.status = response.status;
        throw error;
    }
    return body;
}

function formatExactElo(value) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return '0';
    return Math.round(numeric).toLocaleString('en-US');
}

function eventStartMs(event) {
    const ms = Date.parse(event?.startsAt || event?.startTime || '');
    return Number.isFinite(ms) ? ms : 0;
}

function latestResultsEvent(instances) {
    const list = Array.isArray(instances) ? instances.filter(Boolean) : [];
    const byNewest = (left, right) => eventStartMs(right) - eventStartMs(left);
    const byNearest = (left, right) => eventStartMs(left) - eventStartMs(right);
    return [...list].filter((event) => event?.state === 'settled' || event?.settled === true).sort(byNewest)[0]
        || [...list].filter((event) => ['settling', 'live'].includes(event?.state)).sort(byNewest)[0]
        || [...list].sort(byNearest)[0]
        || null;
}

function formatEventDate(event) {
    if (event?.localDate) return event.localDate;
    const date = new Date(event?.startsAt || '');
    if (!Number.isFinite(date.getTime())) return 'Event Date Not Available';
    return new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/Chicago', month: 'short', day: 'numeric', year: 'numeric',
    }).format(date);
}

function tournamentPayoutLabel(entry, settled) {
    if (!settled) return 'Pending Settlement';
    if (entry?.payout === null || entry?.payout === undefined || !Number.isFinite(Number(entry.payout))) {
        return 'Not Available';
    }
    return `${formatTriviaDisplayNumber(Math.max(0, Number(entry.payout)))} Diamonds`;
}

function SoloRankDock({ currentUserId, ranked, viewer, partial, onSignIn }) {
    if (!currentUserId) {
        return (
            <aside className="trivia-progress-rank-dock" aria-labelledby="trivia-your-rank">
                <h2 id="trivia-your-rank" className="trivia-progress-heading">Your Rank</h2>
                <p>Sign In To Pin Your Verified Rank.</p>
                <button type="button" className="tc-word" onClick={onSignIn}>Sign In</button>
            </aside>
        );
    }
    const player = viewer || ranked.find((entry) => (entry.user_id || entry.userId) === currentUserId);
    return (
        <aside className="trivia-progress-rank-dock" aria-labelledby="trivia-your-rank">
            <h2 id="trivia-your-rank" className="trivia-progress-heading">Your Rank</h2>
            {player ? (
                <ul className="tc-rows" aria-label="Your Comparable Rank">
                    <li className="tc-row"><span className="tc-row__label">Rank</span><span className="tc-row__value tc-ink--blue">{rankLabel(player.rank)}</span></li>
                    <li className="tc-row"><span className="tc-row__label">Score</span><span className="tc-row__value">{formatTriviaDisplayNumber(player.score)}</span></li>
                    <li className="tc-row"><span className="tc-row__label">Accuracy</span><span className="tc-row__value">{player.accuracy === null || player.accuracy === undefined ? 'Not Available' : `${player.accuracy}%`}</span></li>
                    {player.pointsToNext ? (
                        <li className="tc-row"><span className="tc-row__label">Next Tier</span><span className="tc-row__value tc-ink--green">{`+${formatTriviaDisplayNumber(player.pointsToNext)} Pts${player.nextTierLabel ? ` To ${player.nextTierLabel}` : ''}`}</span></li>
                    ) : null}
                </ul>
            ) : (
                <p>{partial ? 'Your Rank Is Outside The Current Verified Read Window.' : 'No Verified Score In This Board Yet.'}</p>
            )}
        </aside>
    );
}

function StickyYourRankBar({ validBoard, currentUserId, pageRows, soloViewer, pvpViewer, seasonMeta, seasonRows }) {
    if (!currentUserId) return null;

    let rank = null;
    let primaryMetric = '';
    let nextTierHint = '';

    if (validBoard === SOLO_BOARD && soloViewer?.rank) {
        const visibleOnPage = pageRows.some((entry) => (entry.user_id || entry.userId) === currentUserId);
        if (visibleOnPage) return null;
        rank = soloViewer.rank;
        primaryMetric = `${formatTriviaDisplayNumber(soloViewer.score)} Pts`;
        nextTierHint = soloViewer.pointsToNext
            ? `+${formatTriviaDisplayNumber(soloViewer.pointsToNext)} Pts To ${soloViewer.nextTierLabel || 'Next Tier'}`
            : (rank === 1 ? 'Leading The Board' : 'Verified Rank');
    } else if (validBoard === PVP_ELO_BOARD && pvpViewer?.elo !== undefined && pvpViewer?.elo !== null) {
        const visibleOnPage = pageRows.some((entry) => entry.userId === currentUserId);
        if (visibleOnPage) return null;
        const viewerRankNum = Number(pvpViewer.rank);
        rank = Number.isFinite(viewerRankNum) && viewerRankNum > 0 ? viewerRankNum : null;
        primaryMetric = `${formatExactElo(pvpViewer.elo)} Elo (${pvpViewer.tier || 'Bronze'})`;
        const nextElo = resolveNextEloTier(pvpViewer.elo);
        nextTierHint = nextElo ? `+${formatExactElo(nextElo.pointsNeeded)} Elo To ${nextElo.tier}` : 'Top Tier Achieved';
    } else if (validBoard === SEASON_BOARD && seasonMeta?.viewerRank) {
        const visibleOnPage = pageRows.some((entry) => entry.participantId === currentUserId);
        if (visibleOnPage) return null;
        rank = Number(seasonMeta.viewerRank);
        const cutoff = Number(seasonMeta.qualifierCutoff) || 20;
        const viewerRow = Array.isArray(seasonRows) ? seasonRows.find((r) => r.participantId === currentUserId) : null;
        const cutoffRow = Array.isArray(seasonRows) ? seasonRows[cutoff - 1] : null;
        primaryMetric = viewerRow ? `${formatTriviaDisplayNumber(viewerRow.points)} Season Pts` : `Monthly Season`;
        if (seasonMeta.viewerQualified) {
            nextTierHint = `Top ${cutoff} Qualified`;
        } else if (viewerRow && cutoffRow && Number(cutoffRow.points) > Number(viewerRow.points)) {
            nextTierHint = `+${formatTriviaDisplayNumber(Math.ceil(Number(cutoffRow.points) - Number(viewerRow.points)))} Pts To Top ${cutoff}`;
        } else {
            nextTierHint = `Chase Top ${cutoff}`;
        }
    } else {
        return null;
    }

    return (
        <aside
            data-sticky-your-rank="true"
            aria-label="Your Rank Summary"
            style={{
                position: 'sticky',
                bottom: 12,
                zIndex: 20,
                marginTop: 14,
                padding: '12px 16px',
                borderRadius: 10,
                background: 'rgba(10, 24, 41, 0.96)',
                border: '1px solid #86daff',
                boxShadow: '0 10px 28px rgba(0, 0, 0, 0.55)',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
            }}
        >
            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: '#86daff', letterSpacing: '0.04em' }}>YOUR RANK</span>
                <strong style={{ fontSize: 16, color: '#f2f7ff', fontVariantNumeric: 'tabular-nums' }}>
                    {rank ? rankLabel(rank) : 'Ranked'}
                </strong>
                <span style={{ fontSize: 13, color: '#bdd0e2', fontVariantNumeric: 'tabular-nums' }}>{primaryMetric}</span>
            </div>
            <span style={{ fontSize: 13, fontWeight: 700, color: '#4ade80', fontVariantNumeric: 'tabular-nums' }}>
                {nextTierHint}
            </span>
        </aside>
    );
}

function PvpEloRankDock({ currentUserId, viewerRating, onSignIn }) {
    if (!currentUserId) {
        return (
            <aside className="trivia-progress-rank-dock" aria-labelledby="trivia-your-pvp-elo">
                <h2 id="trivia-your-pvp-elo" className="trivia-progress-heading">Your PvP Elo</h2>
                <p>Sign In To Track Your Ranked PvP Elo And Tier.</p>
                <button type="button" className="tc-word" onClick={onSignIn}>Sign In</button>
            </aside>
        );
    }
    const rawTierInk = eloTierInk(viewerRating?.tier || 'Bronze');
    const tierInk = rawTierInk === 'gold' ? 'blue' : rawTierInk;
    return (
        <aside className="trivia-progress-rank-dock" aria-labelledby="trivia-your-pvp-elo">
            <h2 id="trivia-your-pvp-elo" className="trivia-progress-heading">Your PvP Elo</h2>
            {viewerRating ? (
                <ul className="tc-rows" aria-label="Your Ranked PvP Rating">
                    <li className="tc-row"><span className="tc-row__label">Tier</span><span className={`tc-row__value tc-ink--${tierInk}`}>{viewerRating.tier}</span></li>
                    <li className="tc-row"><span className="tc-row__label">Elo</span><span className="tc-row__value tc-ink--blue">{formatExactElo(viewerRating.elo)}</span></li>
                    <li className="tc-row"><span className="tc-row__label">Peak</span><span className="tc-row__value">{formatExactElo(viewerRating.peakElo)}</span></li>
                    <li className="tc-row"><span className="tc-row__label">Record</span><span className="tc-row__value">{viewerRating.gamesPlayed > 0 ? `${formatTriviaDisplayNumber(viewerRating.wins)}W / ${formatTriviaDisplayNumber(viewerRating.losses)}L / ${formatTriviaDisplayNumber(viewerRating.ties)}T` : 'Unrated'}</span></li>
                </ul>
            ) : (
                <p>Complete A Settled Head To Head Match To Enter The Ranked Board.</p>
            )}
        </aside>
    );
}

function SeasonRankDock({ currentUserId, seasonMeta, onSignIn }) {
    if (!currentUserId) {
        return (
            <aside className="trivia-progress-rank-dock" aria-labelledby="trivia-your-season">
                <h2 id="trivia-your-season" className="trivia-progress-heading">Your Season Rank</h2>
                <p>Sign In To Track Your Monthly Nightly Championship Points And Top 20 Qualification.</p>
                <button type="button" className="tc-word" onClick={onSignIn}>Sign In</button>
            </aside>
        );
    }
    const cutoff = Number(seasonMeta?.qualifierCutoff) || 20;
    const rank = seasonMeta?.viewerRank ?? null;
    const qualified = seasonMeta?.viewerQualified === true;
    return (
        <aside className="trivia-progress-rank-dock" aria-labelledby="trivia-your-season">
            <h2 id="trivia-your-season" className="trivia-progress-heading">Your Season Rank</h2>
            <ul className="tc-rows" aria-label="Your Monthly Nightly Season Standing">
                <li className="tc-row"><span className="tc-row__label">Month</span><span className="tc-row__value tc-ink--blue">{seasonMeta?.month || 'Current'}</span></li>
                <li className="tc-row"><span className="tc-row__label">Status</span><span className={`tc-row__value ${qualified ? 'tc-ink--green' : 'tc-ink--blue'}`}>{qualified ? `Top ${cutoff} Qualified` : `Chase Top ${cutoff}`}</span></li>
                <li className="tc-row"><span className="tc-row__label">Rank</span><span className="tc-row__value">{rank ? rankLabel(rank) : 'Unranked'}</span></li>
                <li className="tc-row"><span className="tc-row__label">Settled Nightlies</span><span className="tc-row__value">{formatTriviaDisplayNumber(seasonMeta?.settledTournaments || 0)}</span></li>
            </ul>
        </aside>
    );
}

function Pager({ page, pageCount, total, label, onPage }) {
    return (
        <nav className="trivia-progress-pager" aria-label={label}>
            <button type="button" className="tc-word" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
            <span>Page {formatTriviaDisplayNumber(page)} Of {formatTriviaDisplayNumber(pageCount)} · {formatTriviaDisplayNumber(total)} Entrants</span>
            <button type="button" className="tc-word" disabled={page >= pageCount} onClick={() => onPage(page + 1)}>Next</button>
        </nav>
    );
}

export default function TriviaLeaderboard() {
    useTrainingBus('trivia-leaderboard');
    const router = useRouter();
    const hasMounted = useHasMounted();
    const online = useOnlineStatus();
    const { user, loading: authLoading } = useAvatar();
    const [board, setBoard] = usePersistedState('sp-filters-trivia-leaderboard-board', SOLO_BOARD);
    const [period, setPeriod] = usePersistedState('sp-filters-trivia-leaderboard-period', 'all');
    const [mode, setMode] = usePersistedState('sp-filters-trivia-leaderboard-mode-v2', 'daily');
    const [entrantScope, setEntrantScope] = usePersistedState('sp-filters-trivia-leaderboard-entrants-v2', 'all');
    const [eventSlot, setEventSlot] = usePersistedState('sp-filters-trivia-leaderboard-slot-v1', 'all');
    const [page, setPage] = useState(1);
    const [rows, setRows] = useState([]);
    const [doubleHeaderNames, setDoubleHeaderNames] = useState(() => new Set());
    const [soloViewer, setSoloViewer] = useState(null);
    const [soloTotal, setSoloTotal] = useState(0);
    const [soloServerPaged, setSoloServerPaged] = useState(false);
    const [dailyBoardDate, setDailyBoardDate] = useState(null);
    const [pvpViewer, setPvpViewer] = useState(null);
    const [pvpTotal, setPvpTotal] = useState(0);
    const [seasonMeta, setSeasonMeta] = useState(null);
    const [tournament, setTournament] = useState(null);
    const [tournamentSettled, setTournamentSettled] = useState(false);
    const [tournamentTotal, setTournamentTotal] = useState(0);
    const [partial, setPartial] = useState(false);
    const [isLoading, setIsLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [loadedAt, setLoadedAt] = useState(null);
    const [connectionState, setConnectionState] = useState('connecting');
    const [reloadKey, setReloadKey] = useState(0);
    const lastTournamentQuery = useRef('');

    const validBoard = board === TOURNAMENT_BOARD
        ? TOURNAMENT_BOARD
        : board === SEASON_BOARD
            ? SEASON_BOARD
            : board === PVP_ELO_BOARD
                ? PVP_ELO_BOARD
                : SOLO_BOARD;
    const validMode = TRIVIA_SCORE_MODES.some((option) => option.id === mode) ? mode : 'daily';
    const validPeriod = TRIVIA_PERIOD_FILTERS.some((option) => option.id === period) ? period : 'all';
    const validScope = entrantScope === 'human' ? 'human' : 'all';
    const validEventSlot = eventSlot === 'matinee' || eventSlot === 'nightly' ? eventSlot : 'all';
    const currentUserId = user?.id || null;
    const requestPage = validBoard === SEASON_BOARD ? 1 : page;

    useEffect(() => { setPage(1); }, [validBoard, validEventSlot, validMode, validPeriod, validScope]);

    useEffect(() => {
        let cancelled = false;
        let channel = null;
        const tournamentQuery = `${validScope}:${validEventSlot}:${requestPage}`;

        if (validBoard === TOURNAMENT_BOARD && !online) {
            setIsLoading(false);
            if (lastTournamentQuery.current === tournamentQuery) setLoadError('');
            else setLoadError('You Are Offline. Official Results Need A Live Server Read.');
            return () => { cancelled = true; };
        }

        async function loadSolo() {
            const today = getTodayCST();
            const result = await fetchComparableScores(validMode, validPeriod, today, {
                signedIn: Boolean(currentUserId),
                currentUserId,
                page: requestPage,
                pageSize: PAGE_SIZE,
            });
            if (cancelled) return;
            setRows(result.rows);
            setSoloViewer(result.viewer || null);
            setSoloTotal(Math.max(result.rows.length, Number(result.total) || 0));
            setSoloServerPaged(result.serverPaged === true);
            setDailyBoardDate(result.dailyDate || null);
            setPvpViewer(null);
            setPvpTotal(0);
            setPartial(result.partial);
            setTournament(null);
            setTournamentSettled(false);
            setTournamentTotal(0);
            setLoadedAt(new Date());
        }

        async function loadTournament() {
            if (!online) throw new Error('offline');
            const schedule = await readJson(await authedFetch('/api/trivia/nightly/schedule?days=14'));
            const allInstances = Array.isArray(schedule.instances) ? schedule.instances : [];
            const slotFilteredInstances = validEventSlot === 'matinee'
                ? allInstances.filter((item) => isMatineeScheduleEvent(item))
                : validEventSlot === 'nightly'
                    ? allInstances.filter((item) => !isMatineeScheduleEvent(item))
                    : allInstances;
            const event = latestResultsEvent(slotFilteredInstances);
            if (!event?.tournamentId) {
                if (!cancelled) {
                    setRows([]);
                    setDoubleHeaderNames(new Set());
                    setTournament(null);
                    setTournamentSettled(false);
                    setTournamentTotal(0);
                    setLoadedAt(new Date());
                }
                return;
            }
            const offset = (requestPage - 1) * PAGE_SIZE;
            const kind = validScope === 'human' ? '&kind=human' : '';
            const url = `/api/trivia/nightly/results?tournamentId=${encodeURIComponent(event.tournamentId)}&offset=${offset}&limit=${PAGE_SIZE}${kind}`;
            const results = await readJson(await authedFetch(url));
            if (cancelled) return;
            const items = Array.isArray(results.items) ? results.items : [];
            setRows(items);
            setTournament(event);
            setTournamentSettled(results.settled === true);
            setTournamentTotal(Math.max(0, Number(results.total) || 0));
            setPartial(false);
            setLoadedAt(new Date());
            lastTournamentQuery.current = tournamentQuery;

            // Detect same-day Double-Header players when companion slot is also settled.
            const companion = event.localDate
                ? allInstances.find((other) => (
                    other?.tournamentId
                    && other.tournamentId !== event.tournamentId
                    && other.localDate === event.localDate
                    && (other.state === 'settled' || other.settled === true)
                ))
                : null;
            if (companion?.tournamentId && items.length > 0) {
                try {
                    const compUrl = `/api/trivia/nightly/results?tournamentId=${encodeURIComponent(companion.tournamentId)}&offset=0&limit=100&kind=human`;
                    const compResults = await readJson(await authedFetch(compUrl));
                    if (!cancelled && Array.isArray(compResults?.items)) {
                        const companionSet = new Set(
                            compResults.items
                                .map((row) => String(row?.displayName || '').trim().toLowerCase())
                                .filter(Boolean),
                        );
                        const overlap = new Set();
                        for (const row of items) {
                            const key = String(row?.displayName || '').trim().toLowerCase();
                            if (key && companionSet.has(key)) overlap.add(key);
                        }
                        setDoubleHeaderNames(overlap);
                    }
                } catch {
                    if (!cancelled) setDoubleHeaderNames(new Set());
                }
            } else {
                setDoubleHeaderNames(new Set());
            }
        }

        async function loadPvpElo() {
            if (!online) throw new Error('offline');
            const offset = Math.max(0, (requestPage - 1) * PAGE_SIZE);
            const ratingsUrl = `/api/trivia/pvp/ratings?limit=${PAGE_SIZE}&offset=${offset}`;
            const response = currentUserId
                ? await authedFetch(ratingsUrl)
                : await fetch(ratingsUrl, { credentials: 'include', cache: 'no-store' });
            const payload = await readJson(response);
            if (cancelled) return;
            const leaderboardRows = Array.isArray(payload.leaderboard) ? payload.leaderboard : [];
            setRows(leaderboardRows);
            setSoloViewer(null);
            setSoloTotal(0);
            setSoloServerPaged(false);
            setDailyBoardDate(null);
            setPvpViewer(payload.viewer || null);
            setPvpTotal(Math.max(
                offset + leaderboardRows.length,
                Number(payload.total ?? payload.totalPlayers ?? payload.totalCount ?? (offset + leaderboardRows.length)) || 0,
            ));
            setTournament(null);
            setTournamentSettled(false);
            setTournamentTotal(0);
            setPartial(false);
            setLoadedAt(new Date());
        }

        async function loadSeason() {
            if (!online) throw new Error('offline');
            const includeHorses = validScope === 'human' ? 'false' : 'true';
            const slotQuery = `&slot=${encodeURIComponent(validEventSlot)}`;
            const url = `/api/trivia/championship?includeHorses=${includeHorses}&limit=100${slotQuery}`;
            const response = currentUserId
                ? await authedFetch(url)
                : await fetch(url, { credentials: 'include', cache: 'no-store' });
            const payload = await readJson(response);
            if (cancelled) return;
            const eventStatus = payload.eventStatus || {};
            const rawItems = Array.isArray(payload.items) ? payload.items : [];
            const serverFilteredSlot = typeof payload.slot === 'string' && payload.slot.toLowerCase() === validEventSlot;
            const filteredItems = serverFilteredSlot || validEventSlot === 'all'
                ? rawItems
                : validEventSlot === 'matinee'
                    ? rawItems.filter((item) => item?.slotKey === 'matinee' || Number(item?.matineeEvents || 0) > 0)
                    : rawItems.filter((item) => item?.slotKey === 'nightly' || Number(item?.nightlyEvents || 0) > 0);
            setRows(filteredItems);
            setDoubleHeaderNames(new Set());
            setSoloViewer(null);
            setSoloTotal(0);
            setSoloServerPaged(false);
            setDailyBoardDate(null);
            setPvpViewer(null);
            setPvpTotal(0);
            setSeasonMeta({
                month: payload.month || null,
                settledTournaments: Number(payload.settledTournaments) || 0,
                qualifierCutoff: Number(eventStatus.qualifierCutoff ?? eventStatus.qualifier_cutoff ?? 20),
                viewerQualified: eventStatus.viewerQualified === true || eventStatus.viewer_qualified === true,
                viewerRank: eventStatus.viewerRank ?? eventStatus.viewer_rank ?? null,
            });
            setTournament(null);
            setTournamentSettled(false);
            setTournamentTotal(0);
            setPartial(false);
            setLoadedAt(new Date());
        }

        async function load() {
            setIsLoading(true);
            setLoadError('');
            try {
                if (validBoard === SOLO_BOARD) await loadSolo();
                else if (validBoard === PVP_ELO_BOARD) await loadPvpElo();
                else if (validBoard === SEASON_BOARD) await loadSeason();
                else await loadTournament();
            } catch (error) {
                console.warn('[TriviaLeaderboard] Load failed:', error?.message || error);
                if (!cancelled) {
                    if (validBoard === PVP_ELO_BOARD) setPvpViewer(null);
                    if (validBoard === SEASON_BOARD) setSeasonMeta(null);
                    if (error?.message === 'offline') setLoadError('You Are Offline. Official Results Need A Live Server Read.');
                    else if (error?.status === 503) {
                        setLoadError(validBoard === PVP_ELO_BOARD
                            ? 'Ranked PvP Elo Ratings Are Not Available Right Now.'
                            : validBoard === SEASON_BOARD
                                ? 'Monthly Nightly Championship Standings Are Not Available Right Now.'
                                : 'Official Nightly Results Are Not Available Right Now.');
                    }
                    else setLoadError('We Could Not Load This Leaderboard Right Now. Please Try Again.');
                }
            } finally {
                if (!cancelled) setIsLoading(false);
            }
        }

        let debounceTimer = null;
        const scheduleReload = () => {
            if (cancelled || debounceTimer) return;
            debounceTimer = window.setTimeout(() => {
                debounceTimer = null;
                if (!cancelled) void load();
            }, 2500);
        };

        load();
        if (validBoard === SOLO_BOARD) {
            channel = supabase
                .channel(`trivia-leaderboard:${validMode}:${validPeriod}`)
                .on(
                    'postgres_changes',
                    { event: 'INSERT', schema: 'public', table: 'trivia_scores', filter: `mode=eq.${validMode}` },
                    scheduleReload,
                )
                .subscribe((status) => {
                    if (cancelled) return;
                    if (status === 'SUBSCRIBED') setConnectionState('live');
                    else if (['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(status)) setConnectionState('stale');
                    else setConnectionState('connecting');
                });
        }
        return () => {
            cancelled = true;
            if (debounceTimer) window.clearTimeout(debounceTimer);
            if (channel) supabase.removeChannel(channel);
        };
    }, [currentUserId, online, reloadKey, requestPage, validBoard, validEventSlot, validMode, validPeriod, validScope]);

    const isServerPaged = validBoard === TOURNAMENT_BOARD
        || validBoard === PVP_ELO_BOARD
        || (validBoard === SOLO_BOARD && soloServerPaged);
    const soloPage = useMemo(
        () => paginateRankedScores(
            !isServerPaged ? rows : [],
            page,
            PAGE_SIZE,
        ),
        [isServerPaged, page, rows],
    );
    const total = validBoard === TOURNAMENT_BOARD
        ? tournamentTotal
        : validBoard === PVP_ELO_BOARD
            ? pvpTotal
            : validBoard === SOLO_BOARD && soloServerPaged
                ? soloTotal
                : soloPage.total;
    const pageRows = isServerPaged ? rows : soloPage.items;
    const pageCount = isServerPaged ? Math.max(1, Math.ceil(total / PAGE_SIZE)) : soloPage.pageCount;
    const isTodaysDailyActive = validBoard === SOLO_BOARD && validMode === 'daily' && validPeriod === 'today';
    const stale = !loadError && (!online || (validBoard === SOLO_BOARD && connectionState === 'stale'));
    const periodLabel = TRIVIA_PERIOD_FILTERS.find((option) => option.id === validPeriod)?.label || 'All Time';

    const retry = () => {
        setIsLoading(true);
        setReloadKey((key) => key + 1);
    };

    const handleSignIn = () => {
        const target = typeof router.asPath === 'string' && router.asPath.startsWith('/hub/trivia/leaderboard')
            ? router.asPath
            : '/hub/trivia/leaderboard';
        void router.push(`/auth/login?redirect=${encodeURIComponent(target)}`);
    };

    return (
        <TriviaErrorBoundary pageName="Leaderboard">
            <>
                <SEOHead
                    title="Trivia Leaderboard - Comparable Rankings"
                    description="Compare Verified Poker Trivia Scores By Mode, Follow Your Rank, Or Review Official Nightly Tournament Results Across Comparable Boards."
                    canonical="/hub/trivia/leaderboard"
                    ogImage="https://smarter.poker/api/og/tool-card?tool=trivia&badge=LEADERBOARD&title=Poker+Trivia+Leaderboard&subtitle=Verified+Solo+Rankings+%7C+1v1+Elo+%7C+Monthly+Championship"
                />
                <HubPageSummarySchema page="trivia-leaderboard" />
                <PageTransition>
                    <div className="smarterdesign trivia-progress-page trivia-progress-page--leaderboard" data-trivia-family="progress" data-trivia-surface="leaderboard">
                        <UniversalHeader pageDepth={2} />
                        <main className="trivia-progress-shell" aria-labelledby="trivia-leaderboard-title">
                            <TriviaConsole
                                as="section"
                                eyebrow="Player Progress"
                                title="Trivia Leaderboard"
                                titleAs="h1"
                                titleId="trivia-leaderboard-title"
                                subtitle={validBoard === SOLO_BOARD
                                    ? `${triviaModeLabel(validMode)} · ${periodLabel}`
                                    : validBoard === PVP_ELO_BOARD
                                        ? 'Ranked Head To Head Elo'
                                        : validBoard === SEASON_BOARD
                                            ? `Monthly Nightly Season${seasonMeta?.month ? ` · ${seasonMeta.month} CT` : ''}`
                                            : 'Official Nightly Results'}
                                pill={isLoading ? 'Loading' : loadError ? 'Error' : `${formatTriviaDisplayNumber(total)} Entrants`}
                                pillInk={loadError ? 'red' : total > 0 ? 'green' : 'blue'}
                                headerAction={(
                                    <TriviaHelpButton
                                        ariaLabel="Trivia Leaderboard Help"
                                        eyebrow="Player Progress"
                                        title="About Trivia Leaderboard"
                                        subtitle="Verified Rankings And Official Results"
                                    >
                                        <HubPageSummary page="trivia-leaderboard" />
                                    </TriviaHelpButton>
                                )}
                                className="trivia-progress-console"
                                secondaryAction={{ label: 'Back To Trivia', onClick: () => router.push('/hub/trivia') }}
                                primaryAction={!isLoading && loadError ? { label: 'Retry', onClick: retry } : undefined}
                            >
                                <ResponsiveModeArt art={TRIVIA_INTRO_ART.leaderboard} priority />
                                <div className="trivia-progress-content trivia-progress-content--leaderboard">
                                    <fieldset className="trivia-progress-filter trivia-progress-filter--board">
                                        <legend className="tc-label">Leaderboard</legend>
                                        <div className="trivia-progress-filter__options">
                                            <button type="button" className="tc-word trivia-progress-filter__option" aria-pressed={validBoard === SOLO_BOARD} onClick={() => setBoard(SOLO_BOARD)}>Solo Scores</button>
                                            <button type="button" className="tc-word trivia-progress-filter__option" aria-pressed={validBoard === PVP_ELO_BOARD} onClick={() => setBoard(PVP_ELO_BOARD)}>PvP Elo Ratings</button>
                                            <button type="button" className="tc-word trivia-progress-filter__option" aria-pressed={validBoard === TOURNAMENT_BOARD} onClick={() => setBoard(TOURNAMENT_BOARD)}>Nightly Results</button>
                                            <button type="button" className="tc-word trivia-progress-filter__option" data-nightly-season-board="true" aria-pressed={validBoard === SEASON_BOARD} onClick={() => setBoard(SEASON_BOARD)}>Nightly Season</button>
                                        </div>
                                    </fieldset>

                                    {validBoard === SOLO_BOARD ? (
                                        <div className="trivia-progress-filter-bank">
                                            <fieldset className="trivia-progress-filter trivia-progress-filter--period">
                                                <legend className="tc-label">Ranking Period</legend>
                                                <div className="trivia-progress-filter__options">
                                                    <button
                                                        type="button"
                                                        className="tc-word trivia-progress-filter__option"
                                                        data-todays-daily-filter="true"
                                                        aria-pressed={isTodaysDailyActive}
                                                        onClick={() => {
                                                            setBoard(SOLO_BOARD);
                                                            setMode('daily');
                                                            setPeriod('today');
                                                        }}
                                                    >
                                                        {"Today's Daily"}
                                                    </button>
                                                    {TRIVIA_PERIOD_FILTERS.map((option) => (
                                                        <button
                                                            type="button"
                                                            className="tc-word trivia-progress-filter__option"
                                                            key={option.id}
                                                            aria-pressed={validPeriod === option.id && !(isTodaysDailyActive && option.id === 'today')}
                                                            onClick={() => setPeriod(option.id)}
                                                        >
                                                            {option.label}
                                                        </button>
                                                    ))}
                                                </div>
                                            </fieldset>
                                            <fieldset className="trivia-progress-filter trivia-progress-filter--mode">
                                                <legend className="tc-label">Comparable Game Mode</legend>
                                                <div className="trivia-progress-filter__options">
                                                    {TRIVIA_SCORE_MODES.map((option) => <button type="button" className="tc-word trivia-progress-filter__option" key={option.id} aria-pressed={validMode === option.id} onClick={() => setMode(option.id)}>{option.label}</button>)}
                                                </div>
                                            </fieldset>
                                        </div>
                                    ) : validBoard === TOURNAMENT_BOARD || validBoard === SEASON_BOARD ? (
                                        <div className="trivia-progress-filter-bank">
                                            <fieldset className="trivia-progress-filter trivia-progress-filter--entrants">
                                                <legend className="tc-label">Entrants</legend>
                                                <div className="trivia-progress-filter__options">
                                                    <button type="button" className="tc-word trivia-progress-filter__option" aria-pressed={validScope === 'human'} onClick={() => setEntrantScope('human')}>Humans</button>
                                                    <button type="button" className="tc-word trivia-progress-filter__option" aria-pressed={validScope === 'all'} onClick={() => setEntrantScope('all')}>All Entrants</button>
                                                </div>
                                            </fieldset>
                                            <fieldset className="trivia-progress-filter trivia-progress-filter--slot" data-leaderboard-slot-filter="true">
                                                <legend className="tc-label">Event Slot</legend>
                                                <div className="trivia-progress-filter__options">
                                                    {EVENT_SLOT_FILTERS.map((option) => (
                                                        <button
                                                            key={option.id}
                                                            type="button"
                                                            className="tc-word trivia-progress-filter__option"
                                                            data-slot-filter-option={option.id}
                                                            aria-pressed={validEventSlot === option.id}
                                                            onClick={() => setEventSlot(option.id)}
                                                        >
                                                            {option.label}
                                                        </button>
                                                    ))}
                                                </div>
                                            </fieldset>
                                        </div>
                                    ) : null}

                                    {stale ? <section className="trivia-progress-notice trivia-progress-notice--warning" role="status"><p>{online ? 'Live Updates Paused. The Last Verified Board Remains Visible.' : 'Offline. The Last Verified Board Remains Visible.'}</p></section> : null}
                                    {partial ? <section className="trivia-progress-notice trivia-progress-notice--warning" role="status"><p>Partial Board: Some Verified Runs Are Outside The Current Read Window.</p></section> : null}
                                    {isTodaysDailyActive ? (
                                        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                                            <span
                                                data-todays-daily-badge="true"
                                                style={{
                                                    display: 'inline-flex',
                                                    alignItems: 'center',
                                                    padding: '4px 10px',
                                                    borderRadius: 999,
                                                    border: '1px solid #4ade80',
                                                    background: 'rgba(74, 222, 128, 0.14)',
                                                    color: '#4ade80',
                                                    fontSize: 12,
                                                    fontWeight: 700,
                                                }}
                                            >
                                                {`Today's Daily Live${dailyBoardDate ? ` · ${dailyBoardDate} CT` : ''}`}
                                            </span>
                                        </div>
                                    ) : null}
                                    {validBoard === SOLO_BOARD ? <p className="trivia-progress-intro">One Best Verified {triviaModeLabel(validMode)} Run Per Entrant. Equal Scores Share A Rank, And The Next Rank Skips.</p> : null}
                                    {validBoard === PVP_ELO_BOARD ? <p className="trivia-progress-intro">Ranked Head To Head Elo Ratings For Humans And House Players. Tiers Span Bronze Through Master Based On Settled Match Results.</p> : null}
                                    {validBoard === SEASON_BOARD ? <p className="trivia-progress-intro">Monthly Nightly Championship Standings. Top {formatTriviaDisplayNumber(seasonMeta?.qualifierCutoff || 20)} Qualify For The End-Of-Month Finale And Permanent Season Badges.</p> : null}
                                    {validBoard === TOURNAMENT_BOARD && tournament ? <p className="trivia-progress-intro">{nightlyDisplayName(tournament.name)} · {formatEventDate(tournament)} · {validScope === 'human' ? 'Humans Only' : 'All Players'}</p> : null}

                                    <div className="trivia-progress-leaderboard-grid">
                                        {validBoard === SOLO_BOARD ? <SoloRankDock currentUserId={currentUserId} ranked={rows} viewer={soloViewer} partial={partial} onSignIn={handleSignIn} /> : null}
                                        {validBoard === PVP_ELO_BOARD ? <PvpEloRankDock currentUserId={currentUserId} viewerRating={pvpViewer} onSignIn={handleSignIn} /> : null}
                                        {validBoard === SEASON_BOARD ? <SeasonRankDock currentUserId={currentUserId} seasonMeta={seasonMeta} onSignIn={handleSignIn} /> : null}
                                        <section className="trivia-progress-board" aria-labelledby="trivia-board-heading">
                                            <h2 id="trivia-board-heading" className="trivia-progress-heading">{validBoard === SOLO_BOARD ? 'Verified Rankings' : validBoard === PVP_ELO_BOARD ? 'PvP Elo Ratings' : validBoard === SEASON_BOARD ? 'Nightly Season Standings' : 'Official Results'}</h2>
                                            {!hasMounted || authLoading || isLoading ? (
                                                <p className="trivia-progress-state trivia-progress-state--loading" role="status">Loading Leaderboard</p>
                                            ) : loadError ? (
                                                <section className="trivia-progress-state trivia-progress-state--error" role="alert"><p>{loadError}</p></section>
                                            ) : pageRows.length === 0 ? (
                                                <section className="trivia-progress-state trivia-progress-state--empty" data-leaderboard-empty-cta="true">
                                                    <p>{validBoard === SOLO_BOARD ? `No Verified ${triviaModeLabel(validMode)} Scores Match This Period Yet.` : validBoard === PVP_ELO_BOARD ? 'No Ranked PvP Elo Ratings Have Posted Yet.' : validBoard === SEASON_BOARD ? 'No Settled Public Nightly Tournaments Have Posted Points For This Month Yet.' : tournament ? (tournamentSettled && validScope === 'human' ? 'No Human Entrants Finished In This Settled Event.' : 'Official Results Have Not Posted For This Event Yet.') : 'No Nightly Event Is Available In The Official Schedule Window.'}</p>
                                                    <div style={{ marginTop: 10, display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: 8 }}>
                                                        <button
                                                            type="button"
                                                            className="tc-word tc-ink--blue"
                                                            onClick={() => router.push(
                                                                validBoard === PVP_ELO_BOARD
                                                                    ? '/hub/trivia/pvp'
                                                                    : validBoard === SEASON_BOARD || validBoard === TOURNAMENT_BOARD
                                                                        ? '/hub/trivia/tournaments'
                                                                        : '/hub/trivia/daily',
                                                            )}
                                                        >
                                                            {validBoard === PVP_ELO_BOARD
                                                                ? 'Play 1v1 PvP Match'
                                                                : validBoard === SEASON_BOARD || validBoard === TOURNAMENT_BOARD
                                                                    ? (validEventSlot === 'matinee'
                                                                        ? 'Enter 1 PM CT Matinee'
                                                                        : validEventSlot === 'nightly'
                                                                            ? 'Enter 8 PM CT Nightly'
                                                                            : 'Enter 1 PM Matinee Or 8 PM Nightly')
                                                                    : 'Play Daily Trivia'}
                                                        </button>
                                                    </div>
                                                </section>
                                            ) : (
                                                <>
                                                    <div className="trivia-progress-table-wrap" tabIndex="0" role="region" aria-label="Paged Trivia Leaderboard">
                                                        {validBoard === PVP_ELO_BOARD ? (
                                                            <table className="trivia-progress-table trivia-progress-table--board">
                                                                <caption>Ranked Head To Head PvP Elo Ratings</caption>
                                                                <thead><tr><th scope="col">Rank</th><th scope="col">Player</th><th scope="col">Tier</th><th scope="col" className="trivia-progress-table__num">Elo</th><th scope="col" className="trivia-progress-table__num">Record</th></tr></thead>
                                                                <tbody>
                                                                    {pageRows.map((entry, index) => {
                                                                        const isCurrent = entry.userId === currentUserId;
                                                                        return (
                                                                            <tr key={`${entry.userId || entry.displayName}-${entry.rank}-${index}`} data-rank-tier={rankTier(entry.rank)} data-current-player={isCurrent ? 'true' : 'false'}>
                                                                                <td className="trivia-progress-table__rank" data-label="Rank">{rankLabel(entry.rank)}</td>
                                                                                <th className="trivia-progress-table__player" scope="row" data-label="Player"><span>{titleName(entry.displayName)}{isCurrent ? <span className="trivia-progress-table__you">You</span> : null}</span></th>
                                                                                <td className={`trivia-progress-table__entrant tc-ink--${eloTierInk(entry.tier) === 'gold' ? 'blue' : eloTierInk(entry.tier)}`} data-label="Tier">{entry.tier}</td>
                                                                                <td className="trivia-progress-table__score trivia-progress-table__num" data-label="Elo">{formatExactElo(entry.elo)}</td>
                                                                                <td className="trivia-progress-table__accuracy trivia-progress-table__num" data-label="Record">{`${formatTriviaDisplayNumber(entry.wins)}W / ${formatTriviaDisplayNumber(entry.losses)}L / ${formatTriviaDisplayNumber(entry.ties)}T`}</td>
                                                                            </tr>
                                                                        );
                                                                    })}
                                                                </tbody>
                                                            </table>
                                                        ) : validBoard === SEASON_BOARD ? (
                                                            <table className="trivia-progress-table trivia-progress-table--board" data-nightly-season-table="true">
                                                                <caption>Monthly Nightly Championship Standings</caption>
                                                                <thead><tr><th scope="col">Rank</th><th scope="col">Player</th><th scope="col">Entrant</th><th scope="col" className="trivia-progress-table__num">Points</th><th scope="col" className="trivia-progress-table__num">Wins / Payout</th></tr></thead>
                                                                <tbody>
                                                                    {pageRows.map((entry, index) => {
                                                                        const isCurrent = entry.participantId === currentUserId;
                                                                        const showDoubleHeader = isDoubleHeaderEntry(entry, doubleHeaderNames);
                                                                        return (
                                                                            <tr key={`${entry.participantId || entry.displayName}-${entry.rank}-${index}`} data-rank-tier={rankTier(entry.rank)} data-current-player={isCurrent ? 'true' : 'false'}>
                                                                                <td className="trivia-progress-table__rank" data-label="Rank">{rankLabel(entry.rank)}</td>
                                                                                <th className="trivia-progress-table__player" scope="row" data-label="Player">
                                                                                    <span>
                                                                                        {titleName(entry.displayName)}
                                                                                        {isCurrent ? <span className="trivia-progress-table__you">You</span> : null}
                                                                                        {showDoubleHeader ? <span className="trivia-progress-table__you" data-double-header-badge="true">Double-Header</span> : null}
                                                                                    </span>
                                                                                </th>
                                                                                <td className="trivia-progress-table__entrant" data-label="Entrant">{entry.participantKind === 'horse' ? 'House Player' : 'Human'}</td>
                                                                                <td className="trivia-progress-table__score trivia-progress-table__num" data-label="Points">{formatTriviaDisplayNumber(entry.points)} Pts</td>
                                                                                <td className="trivia-progress-table__accuracy trivia-progress-table__num" data-label="Wins / Payout">{`${formatTriviaDisplayNumber(entry.wins || 0)}W · ${formatTriviaDisplayNumber(entry.totalPayout || 0)} Diamonds`}</td>
                                                                            </tr>
                                                                        );
                                                                    })}
                                                                </tbody>
                                                            </table>
                                                        ) : (
                                                            <table className="trivia-progress-table trivia-progress-table--board">
                                                                <caption>{validBoard === SOLO_BOARD ? `${triviaModeLabel(validMode)} Verified Rankings` : 'Official Nightly Tournament Results'}</caption>
                                                                <thead><tr><th scope="col">Rank</th><th scope="col">Player</th>{validBoard === TOURNAMENT_BOARD ? <th scope="col">Entrant</th> : null}<th scope="col" className="trivia-progress-table__num">Score</th><th scope="col" className="trivia-progress-table__num">{validBoard === SOLO_BOARD ? 'Accuracy' : 'Payout'}</th></tr></thead>
                                                                <tbody>
                                                                    {pageRows.map((entry, index) => {
                                                                        const isCurrent = validBoard === SOLO_BOARD && entry.user_id === currentUserId;
                                                                        const showDoubleHeader = validBoard === TOURNAMENT_BOARD && isDoubleHeaderEntry(entry, doubleHeaderNames);
                                                                        return (
                                                                            <tr key={`${entry.identity || entry.displayName}-${entry.rank}-${index}`} data-rank-tier={rankTier(entry.rank)} data-current-player={isCurrent ? 'true' : 'false'}>
                                                                                <td className="trivia-progress-table__rank" data-label="Rank">{rankLabel(entry.rank)}</td>
                                                                                <th className="trivia-progress-table__player" scope="row" data-label="Player">
                                                                                    <span>
                                                                                        {titleName(entry.displayName)}
                                                                                        {isCurrent ? <span className="trivia-progress-table__you">You</span> : null}
                                                                                        {showDoubleHeader ? <span className="trivia-progress-table__you" data-double-header-badge="true">Double-Header</span> : null}
                                                                                    </span>
                                                                                </th>
                                                                                {validBoard === TOURNAMENT_BOARD ? <td className="trivia-progress-table__entrant" data-label="Entrant">{entry.participantKind === 'horse' ? 'House Player' : 'Human'}</td> : null}
                                                                                <td className="trivia-progress-table__score trivia-progress-table__num" data-label="Score">{formatTriviaDisplayNumber(entry.score)}</td>
                                                                                <td className="trivia-progress-table__accuracy trivia-progress-table__num" data-label={validBoard === SOLO_BOARD ? 'Accuracy' : 'Payout'}>{validBoard === SOLO_BOARD ? (entry.accuracy === null ? 'Not Available' : `${entry.accuracy}%`) : tournamentPayoutLabel(entry, tournamentSettled)}</td>
                                                                            </tr>
                                                                        );
                                                                    })}
                                                                </tbody>
                                                            </table>
                                                        )}
                                                    </div>
                                                    <Pager page={isServerPaged ? page : soloPage.page} pageCount={pageCount} total={total} label={validBoard === SOLO_BOARD ? 'Verified Ranking Pages' : validBoard === PVP_ELO_BOARD ? 'PvP Elo Ranking Pages' : validBoard === SEASON_BOARD ? 'Nightly Season Ranking Pages' : 'Official Result Pages'} onPage={setPage} />
                                                    <StickyYourRankBar
                                                        validBoard={validBoard}
                                                        currentUserId={currentUserId}
                                                        pageRows={pageRows}
                                                        soloViewer={soloViewer}
                                                        pvpViewer={pvpViewer}
                                                        seasonMeta={seasonMeta}
                                                        seasonRows={rows}
                                                    />
                                                </>
                                            )}
                                        </section>
                                    </div>
                                    {loadedAt ? <p className="trivia-progress-read-time">Last Server Read {loadedAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</p> : null}
                                </div>
                            </TriviaConsole>
                        </main>
                    </div>
                </PageTransition>
            </>
        </TriviaErrorBoundary>
    );
}
