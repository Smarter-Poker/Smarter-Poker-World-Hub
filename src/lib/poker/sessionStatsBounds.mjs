// SELF-REPORTED, SO BOUNDED (2026-12-10, W3-C; audit 2026-12-10-wh-w2d-final-routes
// "Confirmed, Not Fixed"). These figures come from the caller's own table
// client and land on the caller's own row only. Every count is a finite
// non-negative integer under a ceiling, money figures are finite and bounded,
// the P/L history and position maps are capped, so a scripted caller cannot
// store absurd or oversized values. Pinned by
// __tests__/session-stats-are-bounded.test.mjs.
const MAX_COUNT = 1_000_000;
const MAX_CHIPS = 1_000_000_000;
const MAX_HISTORY = 2_000;
const MAX_POSITIONS = 12;
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

function count(v) {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), MAX_COUNT) : 0;
}
function chips(v) {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(-MAX_CHIPS, Math.min(n, MAX_CHIPS)) : 0;
}
function positionMap(v) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
    const out = {};
    for (const [k, val] of Object.entries(v).slice(0, MAX_POSITIONS)) {
        if (/^[A-Za-z0-9+_-]{1,8}$/.test(k)) out[k] = count(val);
    }
    return out;
}
function startedAt(v) {
    const t = new Date(v).getTime();
    const now = Date.now();
    // A session starts in the past and lasted at most a week.
    return Number.isFinite(t) && t <= now && t >= now - 7 * 24 * 3600 * 1000
        ? new Date(t).toISOString() : new Date(now).toISOString();
}

export function sanitizeSessionStats(stats) {
    const s = stats && typeof stats === 'object' ? stats : {};
    return {
        hands_played: count(s.handsPlayed),
        hands_won: Math.min(count(s.handsWon), count(s.handsPlayed)),
        starting_stack: Math.max(0, chips(s.startingStack)),
        ending_stack: Math.max(0, chips(s.currentStack)),
        biggest_win: Math.max(0, chips(s.biggestWin)),
        biggest_loss: chips(s.biggestLoss),
        total_pots: count(s.totalPots),
        vpip_count: count(s.vpipCount),
        pfr_count: count(s.pfrCount),
        aggression_bets: count(s.aggressionBets),
        aggression_calls: count(s.aggressionCalls),
        pl_history: Array.isArray(s.plHistory) ? s.plHistory.slice(-MAX_HISTORY).map(chips) : [],
        position_wins: positionMap(s.positionWins),
        position_total: positionMap(s.positionTotal),
        session_start: startedAt(s.sessionStart),
    };
}

export function validSessionIds(tableId, clubId) {
    return ID_RE.test(String(tableId ?? '')) && (clubId == null || clubId === '' || ID_RE.test(String(clubId)));
}
