/**
 * Shared Daily Trivia Leaderboard & Percentile helpers.
 *
 * Security / Privacy invariants:
 * - NEVER selects `full_name` on `profiles` (strictly `id, display_name, username, avatar_url, status`).
 * - Ranks every player alike (CLAUDE.md 10.5); only listed accounts qualify.
 * - Names a player by screen name first, then handle, as a match does.
 * - Deduplicates per `user_id` keeping the player's best run (score DESC,
 *   correct_count DESC, time_spent ASC).
 */

const PROFILE_CHUNK_SIZE = 50;
const DAILY_SCORE_FETCH_LIMIT = 500;
const DAILY_TOP_ENTRIES_LIMIT = 50;
const MAX_DAILY_OFFSET = 5000;

function isMissingRpcError(err) {
    if (!err) return false;
    const code = String(err.code || '').toUpperCase();
    const msg = String(err.message || err || '');
    return code === '42883'
        || code === 'PGRST202'
        || /Could not find the function|Unexpected rpc|does not exist/i.test(msg);
}

function clampDailyLimit(limit) {
    const num = Math.trunc(Number(limit));
    if (!Number.isFinite(num) || num < 1) return DAILY_TOP_ENTRIES_LIMIT;
    return Math.min(100, num);
}

function clampDailyOffset(offset) {
    const num = Math.trunc(Number(offset));
    if (!Number.isFinite(num) || num < 0) return 0;
    return Math.min(MAX_DAILY_OFFSET, num);
}

function isBetterDailyRun(candidate, current) {
    if (!current) return true;
    const cScore = Number(candidate?.score) || 0;
    const curScore = Number(current?.score) || 0;
    if (cScore !== curScore) return cScore > curScore;

    const cCorrect = Number(candidate?.correct_count) || 0;
    const curCorrect = Number(current?.correct_count) || 0;
    if (cCorrect !== curCorrect) return cCorrect > curCorrect;

    const cTime = Number.isFinite(Number(candidate?.time_spent)) ? Number(candidate.time_spent) : Number.MAX_SAFE_INTEGER;
    const curTime = Number.isFinite(Number(current?.time_spent)) ? Number(current.time_spent) : Number.MAX_SAFE_INTEGER;
    if (cTime !== curTime) return cTime < curTime;

    return String(candidate?.id || '') < String(current?.id || '');
}

export function sanitizeUsername(profile, fallbackName, userId) {
    for (const name of [profile?.display_name, profile?.username]) {
        if (typeof name === 'string' && name.trim()) return name.trim().slice(0, 48);
    }
    const scoreName = typeof fallbackName === 'string' ? fallbackName.trim() : '';
    if (scoreName) return scoreName.slice(0, 48);
    if (typeof userId === 'string' && userId.length >= 6) {
        return `Player ${userId.slice(0, 6)}`;
    }
    return 'Player';
}

export async function fetchPublicProfilesBatched(sb, userIds) {
    const profileMap = new Map();
    const uniqueIds = Array.from(
        new Set(
            (Array.isArray(userIds) ? userIds : [])
                .filter((id) => typeof id === 'string' && id.trim().length > 0)
                .map((id) => id.trim()),
        ),
    );
    if (uniqueIds.length === 0) return { profileMap, error: null };

    const chunks = [];
    for (let offset = 0; offset < uniqueIds.length; offset += PROFILE_CHUNK_SIZE) {
        chunks.push(uniqueIds.slice(offset, offset + PROFILE_CHUNK_SIZE));
    }

    const results = await Promise.all(
        chunks.map((chunk) => sb
            .from('hub_listed_profiles')
            .select('id, display_name, username, avatar_url, status')
            .in('id', chunk)),
    );

    for (const res of results) {
        if (res.error) return { profileMap, error: res.error };
        for (const profile of Array.isArray(res.data) ? res.data : []) {
            if (profile?.id) profileMap.set(profile.id, profile);
        }
    }
    return { profileMap, error: null };
}

export function isExcludedLeaderboardProfile(profile) {
    if (!profile) return true;
    if (String(profile.status || '').toLowerCase() === 'deleted') return true;
    if (/^deleted-/i.test(String(profile.username || ''))) return true;
    return false;
}

export function computePercentileStats(rank, totalFinishers) {
    const total = Math.max(0, Math.trunc(Number(totalFinishers) || 0));
    const safeRank = Math.max(1, Math.trunc(Number(rank) || 1));
    if (total === 0) {
        return { rank: null, totalFinishers: 0, topPct: null, percentile: null };
    }
    const topPct = Math.max(1, Math.min(100, Math.ceil((safeRank / total) * 100)));
    const percentile = total <= 1
        ? 100
        : Math.max(0, Math.min(100, Math.round(((total - safeRank) / total) * 100)));
    return {
        rank: safeRank,
        totalFinishers: total,
        topPct,
        percentile,
    };
}

/**
 * Pure computation of daily leaderboard entries, aggregates, and viewer rank.
 */
export function buildDailyLeaderboardSnapshot(
    scoreRows,
    profileMap,
    viewerId = null,
    topLimit = DAILY_TOP_ENTRIES_LIMIT,
    offset = 0,
) {
    const safeLimit = clampDailyLimit(topLimit);
    const safeOffset = clampDailyOffset(offset);
    const bestByUser = new Map();
    for (const row of Array.isArray(scoreRows) ? scoreRows : []) {
        if (!row?.user_id) continue;
        const profile = profileMap.get(row.user_id) || null;
        if (isExcludedLeaderboardProfile(profile)) continue;
        const current = bestByUser.get(row.user_id);
        if (isBetterDailyRun(row, current)) {
            bestByUser.set(row.user_id, row);
        }
    }

    const deduped = Array.from(bestByUser.values()).sort((left, right) => {
        const scoreDiff = (Number(right.score) || 0) - (Number(left.score) || 0);
        if (scoreDiff !== 0) return scoreDiff;
        const correctDiff = (Number(right.correct_count) || 0) - (Number(left.correct_count) || 0);
        if (correctDiff !== 0) return correctDiff;
        const leftRawTime = Number(left.time_spent);
        const rightRawTime = Number(right.time_spent);
        const leftTime = Number.isFinite(leftRawTime) && leftRawTime > 0 ? Math.trunc(leftRawTime) : 999999;
        const rightTime = Number.isFinite(rightRawTime) && rightRawTime > 0 ? Math.trunc(rightRawTime) : 999999;
        if (leftTime !== rightTime) return leftTime - rightTime;
        return String(left.user_id).localeCompare(String(right.user_id));
    });

    const ranked = [];
    let prevScore = null;
    let prevCorrect = null;
    let prevEffTime = null;
    let currentRank = 0;

    for (let i = 0; i < deduped.length; i += 1) {
        const row = deduped[i];
        const score = Math.max(0, Math.trunc(Number(row.score) || 0));
        const correctCount = Math.max(0, Math.trunc(Number(row.correct_count) || 0));
        const totalQuestions = Math.max(0, Math.trunc(Number(row.total_questions) || 0));
        const timeSpent = Math.max(0, Math.trunc(Number(row.time_spent) || 0));
        const effTime = timeSpent > 0 ? timeSpent : 999999;
        const accuracyPct = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;

        if (prevScore === null || score !== prevScore || correctCount !== prevCorrect || effTime !== prevEffTime) {
            currentRank = i + 1;
            prevScore = score;
            prevCorrect = correctCount;
            prevEffTime = effTime;
        }

        const profile = profileMap.get(row.user_id) || null;
        ranked.push({
            rank: currentRank,
            userId: row.user_id,
            username: sanitizeUsername(profile, row.username, row.user_id),
            avatarUrl: typeof profile?.avatar_url === 'string' && profile.avatar_url.trim() ? profile.avatar_url.trim() : null,
            score,
            correctCount,
            totalQuestions,
            accuracyPct,
            timeSpent,
            playDate: row.play_date || null,
            isViewer: Boolean(viewerId && row.user_id === viewerId),
        });
    }

    const totalFinishers = ranked.length;
    let medianScore = 0;
    let meanAccuracyPct = 0;

    if (totalFinishers > 0) {
        const scoresAsc = ranked.map((r) => r.score).sort((a, b) => a - b);
        const mid = Math.floor(scoresAsc.length / 2);
        medianScore = scoresAsc.length % 2 === 1
            ? scoresAsc[mid]
            : Math.round((scoresAsc[mid - 1] + scoresAsc[mid]) / 2);
        const accSum = ranked.reduce((sum, r) => sum + r.accuracyPct, 0);
        meanAccuracyPct = Math.round((accSum / totalFinishers) * 10) / 10;
    }

    let viewer = null;
    if (viewerId) {
        const found = ranked.find((entry) => entry.userId === viewerId);
        if (found) {
            const pct = computePercentileStats(found.rank, totalFinishers);
            viewer = {
                rank: pct.rank,
                totalFinishers: pct.totalFinishers,
                topPct: pct.topPct,
                topPercent: pct.topPct,
                percentile: pct.percentile,
                score: found.score,
                correctCount: found.correctCount,
                totalQuestions: found.totalQuestions,
                timeSpent: found.timeSpent,
            };
        }
    }

    return {
        totalFinishers,
        medianScore,
        meanAccuracyPct,
        entries: ranked.slice(safeOffset, safeOffset + safeLimit),
        viewer,
    };
}

function normalizeRpcDailySnapshot(rpcData, playDate) {
    const rawEntries = Array.isArray(rpcData?.entries) ? rpcData.entries : [];
    const entries = rawEntries.map((row) => {
        const score = Math.max(0, Math.trunc(Number(row?.score) || 0));
        const correctCount = Math.max(0, Math.trunc(Number(row?.correctCount) || 0));
        const totalQuestions = Math.max(0, Math.trunc(Number(row?.totalQuestions) || 0));
        const timeSpent = Math.max(0, Math.trunc(Number(row?.timeSpent) || 0));
        const accuracyPct = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;
        return {
            rank: Math.max(1, Math.trunc(Number(row?.rank) || 1)),
            userId: row?.userId || null,
            username: typeof row?.username === 'string' && row.username.trim()
                ? row.username.trim().slice(0, 48)
                : 'Player',
            avatarUrl: typeof row?.avatarUrl === 'string' && row.avatarUrl.trim()
                ? row.avatarUrl.trim()
                : null,
            score,
            correctCount,
            totalQuestions,
            accuracyPct,
            timeSpent,
            diamondsEarned: Math.max(0, Math.trunc(Number(row?.diamondsEarned) || 0)),
            playDate: rpcData?.playDate || playDate || null,
            isViewer: row?.isViewer === true,
        };
    });

    const totalFinishers = Math.max(0, Math.trunc(Number(rpcData?.totalFinishers) || 0));
    let medianScore = 0;
    let meanAccuracyPct = 0;
    if (entries.length > 0) {
        const scoresAsc = entries.map((r) => r.score).sort((a, b) => a - b);
        const mid = Math.floor(scoresAsc.length / 2);
        medianScore = scoresAsc.length % 2 === 1
            ? scoresAsc[mid]
            : Math.round((scoresAsc[mid - 1] + scoresAsc[mid]) / 2);
        const accSum = entries.reduce((sum, r) => sum + r.accuracyPct, 0);
        meanAccuracyPct = Math.round((accSum / entries.length) * 10) / 10;
    }

    let viewer = null;
    if (rpcData?.viewer && typeof rpcData.viewer === 'object') {
        const vr = rpcData.viewer;
        const pct = computePercentileStats(vr.rank, vr.totalFinishers ?? totalFinishers);
        const resolvedTopPct = Number.isFinite(Number(vr.topPercent))
            ? Math.max(1, Math.min(100, Math.trunc(Number(vr.topPercent))))
            : pct.topPct;
        const resolvedPercentile = Number.isFinite(Number(vr.percentile))
            ? Math.max(0, Math.min(100, Math.trunc(Number(vr.percentile))))
            : pct.percentile;
        viewer = {
            rank: pct.rank,
            totalFinishers: pct.totalFinishers,
            topPct: resolvedTopPct,
            topPercent: resolvedTopPct,
            percentile: resolvedPercentile,
            score: Math.max(0, Math.trunc(Number(vr.score) || 0)),
            correctCount: Math.max(0, Math.trunc(Number(vr.correctCount) || 0)),
            totalQuestions: Math.max(0, Math.trunc(Number(vr.totalQuestions) || 0)),
            timeSpent: Math.max(0, Math.trunc(Number(vr.timeSpent) || 0)),
        };
    }

    return {
        totalFinishers,
        medianScore,
        meanAccuracyPct,
        entries,
        viewer,
    };
}

/**
 * Fetch and compute the authoritative Daily Leaderboard snapshot for a date.
 */
export async function loadDailyLeaderboard(
    sb,
    playDate,
    viewerId = null,
    topLimit = DAILY_TOP_ENTRIES_LIMIT,
    offset = 0,
) {
    const safeLimit = clampDailyLimit(topLimit);
    const safeOffset = clampDailyOffset(offset);

    if (sb && typeof sb.rpc === 'function') {
        try {
            const { data: rpcData, error: rpcErr } = await sb.rpc('trivia_daily_leaderboard_v1', {
                p_play_date: playDate,
                p_limit: safeLimit,
                p_offset: safeOffset,
                p_viewer_id: viewerId || null,
            });
            if (!rpcErr && rpcData && typeof rpcData === 'object') {
                return {
                    ok: true,
                    error: null,
                    snapshot: normalizeRpcDailySnapshot(rpcData, playDate),
                };
            }
            if (rpcErr && !isMissingRpcError(rpcErr)) {
                return { ok: false, error: rpcErr, snapshot: null };
            }
        } catch (err) {
            if (!isMissingRpcError(err)) {
                return { ok: false, error: err, snapshot: null };
            }
        }
    }

    const { data: scoreRows, error: scoresErr } = await sb
        .from('hub_listed_trivia_scores')
        .select('id, user_id, username, score, correct_count, total_questions, time_spent, play_date')
        .eq('mode', 'daily')
        .eq('play_date', playDate)
        .eq('server_verified', true)
        .order('score', { ascending: false })
        .order('correct_count', { ascending: false })
        .order('time_spent', { ascending: true })
        .limit(DAILY_SCORE_FETCH_LIMIT);

    if (scoresErr) {
        return { ok: false, error: scoresErr, snapshot: null };
    }

    const safeRows = Array.isArray(scoreRows) ? scoreRows : [];
    const userIds = safeRows.map((row) => row.user_id).filter(Boolean);
    const { profileMap, error: profErr } = await fetchPublicProfilesBatched(sb, userIds);
    if (profErr) {
        return { ok: false, error: profErr, snapshot: null };
    }

    return {
        ok: true,
        error: null,
        snapshot: buildDailyLeaderboardSnapshot(safeRows, profileMap, viewerId, safeLimit, safeOffset),
    };
}

/**
 * Best-effort daily percentile lookup for `session-submit.js` when `mode === 'daily'`.
 * Never throws; returns `{ rank, totalFinishers, topPct, percentile }` or `null`.
 */
export async function fetchDailyPercentileForUser(sb, userId, playDate) {
    if (!sb || !userId || !playDate) return null;
    try {
        const res = await loadDailyLeaderboard(sb, playDate, userId, 1);
        if (!res.ok || !res.snapshot?.viewer) return null;
        const { rank, totalFinishers, topPct, percentile } = res.snapshot.viewer;
        return { rank, totalFinishers, topPct, percentile };
    } catch {
        return null;
    }
}
