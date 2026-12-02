/**
 * Pure aggregators for the self-service "My Trivia Ledger" and
 * Nightly Tournament Career Scorecard on /hub/trivia/stats.
 *
 * Strictly derived from authoritative server history payloads
 * (/api/trivia/nightly/history and /api/trivia/pvp/history). Zero client-side
 * balance math or unverified projections.
 */

function toInt(value, fallback = 0) {
    const n = Number(value);
    return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

function parseTimeMs(value) {
    if (!value || typeof value !== 'string') return 0;
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : 0;
}

/**
 * Summarizes a player's verified Nightly Tournament career from
 * /api/trivia/nightly/history items.
 */
export function buildNightlyCareerScorecard(nightlyItems) {
    const safe = Array.isArray(nightlyItems) ? nightlyItems : [];
    const settled = safe.filter((item) => item && typeof item === 'object' && String(item.state || '').toLowerCase() === 'settled');

    let titlesWon = 0;
    let finalTables = 0;
    let itmFinishes = 0;
    let totalPayout = 0;
    let bestRank = null;

    for (const item of settled) {
        const rank = Number.isInteger(Number(item.rank)) && Number(item.rank) > 0
            ? Math.trunc(Number(item.rank))
            : null;
        const payout = Math.max(0, toInt(item.payout, 0));
        totalPayout += payout;

        if (rank !== null) {
            if (bestRank === null || rank < bestRank) bestRank = rank;
            if (rank === 1) titlesWon += 1;
            if (rank <= 2) finalTables += 1;
            if (rank <= 8 || payout > 0) itmFinishes += 1;
        } else if (payout > 0) {
            itmFinishes += 1;
        }
    }

    const eventsPlayed = settled.length;
    const itmRatePct = eventsPlayed > 0 ? Math.round((itmFinishes / eventsPlayed) * 100) : 0;

    return {
        eventsPlayed,
        titlesWon,
        finalTables,
        itmFinishes,
        itmRatePct,
        totalPayout,
        bestRank,
    };
}

/**
 * Merges Nightly Tournament history items and 1v1 PvP history items into a
 * unified chronological self-service ledger with copyable receipt references.
 */
export function buildUnifiedTriviaLedger(nightlyItems, pvpItems, { limit = 25 } = {}) {
    const safeLimit = Number.isInteger(limit) && limit > 0 ? Math.min(100, limit) : 25;
    const rows = [];

    for (const item of Array.isArray(nightlyItems) ? nightlyItems : []) {
        if (!item || typeof item !== 'object') continue;
        const rank = Number.isInteger(Number(item.rank)) && Number(item.rank) > 0 ? Math.trunc(Number(item.rank)) : null;
        const payout = Math.max(0, toInt(item.payout, 0));
        const state = String(item.state || 'settled').toLowerCase();
        const dateLabel = item.localDate || item.local_date || '';
        rows.push({
            id: `nightly-${item.tournamentId || item.id || rows.length}`,
            kind: 'nightly',
            date: dateLabel,
            sortMs: parseTimeMs(dateLabel ? `${dateLabel}T20:00:00Z` : ''),
            title: item.name || 'Nightly Trivia Tournament',
            outcomeLabel: rank === 1
                ? 'Champion (1st)'
                : rank
                    ? `Finished #${rank}`
                    : state === 'cancelled'
                        ? 'Cancelled Refund'
                        : 'Entered',
            stake: null,
            payout,
            net: payout > 0 ? payout : null,
            receiptRef: item.tournamentId ? `TOURN-${String(item.tournamentId).slice(0, 8)}` : null,
        });
    }

    for (const item of Array.isArray(pvpItems) ? pvpItems : []) {
        if (!item || typeof item !== 'object') continue;
        const opponentName = item.opponent?.isHorse
            ? 'Smarter Horse'
            : (item.opponent?.displayName || item.opponent?.label || 'Opponent');
        const outcome = String(item.outcome || '').toLowerCase();
        const outcomeLabel = outcome === 'win'
            ? `Won Vs ${opponentName}`
            : outcome === 'loss'
                ? `Lost Vs ${opponentName}`
                : outcome === 'tie'
                    ? `Tied Vs ${opponentName}`
                    : outcome === 'refund'
                        ? 'Stake Refunded'
                        : 'Match Resolved';
        const stake = toInt(item.stake, 0);
        const payout = toInt(item.payout, 0);
        const net = toInt(item.net, payout - stake);
        const settledAt = typeof item.settledAt === 'string' ? item.settledAt : '';
        const ref = item.settlementReference || item.stakeReference || null;

        rows.push({
            id: `pvp-${ref || rows.length}`,
            kind: 'pvp',
            date: settledAt ? settledAt.slice(0, 10) : '',
            sortMs: parseTimeMs(settledAt),
            title: '1v1 PvP Match',
            outcomeLabel,
            stake,
            payout,
            net,
            receiptRef: ref ? String(ref).slice(0, 24) : null,
        });
    }

    rows.sort((a, b) => {
        if (b.sortMs !== a.sortMs) return b.sortMs - a.sortMs;
        return String(a.id).localeCompare(String(b.id));
    });

    return rows.slice(0, safeLimit).map(({ sortMs, ...entry }) => entry);
}

/**
 * Formats a secret-free plain-text support/audit summary of the player's
 * Trivia ledger for one-tap clipboard export.
 */
export function formatLedgerSummaryForCopy(entries, scorecard) {
    const lines = ['Smarter.Poker Trivia Ledger Summary'];
    if (scorecard && scorecard.eventsPlayed > 0) {
        lines.push(
            `Nightly Career: ${scorecard.eventsPlayed} Events | ${scorecard.titlesWon} Titles | ${scorecard.itmFinishes} Cashes (${scorecard.itmRatePct}% ITM) | ${scorecard.totalPayout} Diamonds Won`,
        );
    }
    const safeEntries = Array.isArray(entries) ? entries.slice(0, 10) : [];
    for (const row of safeEntries) {
        const netPart = Number.isInteger(row.net)
            ? `${row.net >= 0 ? '+' : ''}${row.net} Diamonds`
            : `${row.payout} Diamonds`;
        const refPart = row.receiptRef ? ` [${row.receiptRef}]` : '';
        lines.push(`- ${row.date || 'Recent'} | ${row.title} | ${row.outcomeLabel} | ${netPart}${refPart}`);
    }
    return lines.join('\n');
}
