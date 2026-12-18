/**
 * Player-facing projections for Trivia API routes that read a database payload
 * and forward part of it to a browser (ledger 190).
 *
 * Each one is an allowlist: a field the database adds later is dropped, and
 * nothing that says which player is a horse (a participant kind, a horse flag,
 * a winner or loser kind, an include-horses switch) can reach a browser. They
 * live here, outside the route files, so the law test
 * `trivia-client-never-learns-who-is-a-horse.law.test.mjs` can run them.
 */
import { opponentDisplayName } from './opponentLabel.mjs';
import { isPvpOpponentKey, pvpAvatarUrl } from './pvpMatchmakingPolicy.mjs';

/** One rivalry card from trivia_pvp_rivalries_v2; the row's isHorse is never read. */
export function mapRpcRivalryCard(row) {
    if (!row || typeof row !== 'object') return null;
    if (!isPvpOpponentKey(row.opponentKey)) return null;
    const rawName = opponentDisplayName(row);
    const played = Math.max(0, Math.trunc(Number(row.matchesPlayed) || 0));
    const wins = Math.max(0, Math.trunc(Number(row.wins) || 0));
    const losses = Math.max(0, Math.trunc(Number(row.losses) || 0));
    const ties = Math.max(0, Math.trunc(Number(row.ties) || 0));
    const rawStake = Number(row.lastStakeAmount);
    const lastStakeAmount = Number.isInteger(rawStake) && rawStake > 0 ? rawStake : null;
    const lastMatchId = typeof row.lastMatchId === 'string' && row.lastMatchId.trim() ? row.lastMatchId.trim() : null;
    return {
        opponentKey: row.opponentKey,
        opponentName: rawName,
        displayName: rawName,
        avatarUrl: pvpAvatarUrl(row.avatarUrl),
        played,
        matchesPlayed: played,
        wins,
        losses,
        ties,
        netDiamonds: Math.trunc(Number(row.netDiamonds) || 0),
        lastStake: lastStakeAmount,
        lastStakeAmount,
        lastMatchId,
        lastPlayedAt: typeof row.lastPlayedAt === 'string' ? row.lastPlayedAt : null,
    };
}

/**
 * Allowlist projection of the standings payload (ledger 190). The database
 * still reports each row's participant kind and the include-horses switch it
 * was called with; neither reaches a browser.
 */
const STANDINGS_TOP_KEYS = ['success', 'month', 'timezone', 'pointsSchedule', 'settledTournaments', 'slot'];
const STANDINGS_ITEM_KEYS = ['rank', 'participantId', 'displayName', 'points', 'wins', 'cashes', 'entries',
    'totalPayout', 'bestRank', 'correctTotal', 'slotKey', 'matineeEvents', 'nightlyEvents'];

function pickKeys(value, keys) {
    const out = {};
    if (!value || typeof value !== 'object' || Array.isArray(value)) return out;
    for (const key of keys) {
        if (Object.prototype.hasOwnProperty.call(value, key)) out[key] = value[key];
    }
    return out;
}

export function toPublicStandings(payload) {
    const out = pickKeys(payload, STANDINGS_TOP_KEYS);
    out.items = (Array.isArray(payload?.items) ? payload.items : []).map((item) => pickKeys(item, STANDINGS_ITEM_KEYS));
    return out;
}

/**
 * Allowlist projection of trivia_championship_event_status_v1 (ledger 191).
 * Its `qualifiers` are the standings rows, which carry `participantKind`; they
 * go through the same row allowlist as the standings. Awards and the viewer's
 * own badges keep their fields, and nothing unknown passes.
 */
const EVENT_STATUS_KEYS = ['success', 'month', 'timezone', 'finalized', 'settledTournaments',
    'monthEndChampionshipAt', 'month_end_championship_at', 'eventLocalDate', 'event_local_date',
    'eventLocalTimeLabel', 'event_local_time_label', 'qualifierCutoff', 'qualifier_cutoff',
    'viewerQualified', 'viewer_qualified', 'viewerRank', 'viewer_rank'];
const AWARD_KEYS = ['id', 'seasonMonth', 'userId', 'displayName', 'rank', 'points', 'badgeCode', 'titleLabel', 'awardedAt'];

const listOf = (value, keys) => (Array.isArray(value) ? value : []).map((item) => pickKeys(item, keys));

export function toPublicEventStatus(eventStatus) {
    const out = pickKeys(eventStatus, EVENT_STATUS_KEYS);
    out.qualifiers = listOf(eventStatus?.qualifiers, STANDINGS_ITEM_KEYS);
    out.awards = listOf(eventStatus?.awards, AWARD_KEYS);
    const badges = listOf(eventStatus?.viewerBadges ?? eventStatus?.viewer_badges, AWARD_KEYS);
    out.viewerBadges = badges;
    out.viewer_badges = badges;
    return out;
}

// One naming rule for every entrant (ledger 190): the browser is never told
// which entrant is a horse, so the name rule cannot depend on it either.
function sanitizeHighlightName(rawName) {
    const clean = typeof rawName === 'string'
        ? rawName.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 48)
        : '';
    if (!clean || /horse|^house players?$/i.test(clean)) return 'Player';
    return clean;
}

const finiteOrNull = (value) => (Number.isFinite(Number(value)) && value !== null && value !== '' ? Number(value) : null);

// Allowlist projections: a kind or any other field the database adds later is dropped.
export function sanitizeFastestDraw(fastestDraw) {
    if (!fastestDraw || typeof fastestDraw !== 'object' || Array.isArray(fastestDraw)) return null;
    return {
        entrantId: typeof fastestDraw.entrantId === 'string' ? fastestDraw.entrantId : null,
        displayName: sanitizeHighlightName(fastestDraw.displayName),
        finalRank: finiteOrNull(fastestDraw.finalRank),
        matchesWon: finiteOrNull(fastestDraw.matchesWon),
        correctTotal: finiteOrNull(fastestDraw.correctTotal),
        tiebreakMsTotal: finiteOrNull(fastestDraw.tiebreakMsTotal),
        avgMsPerCorrect: finiteOrNull(fastestDraw.avgMsPerCorrect),
    };
}

export function sanitizeBiggestUpset(biggestUpset) {
    if (!biggestUpset || typeof biggestUpset !== 'object' || Array.isArray(biggestUpset)) return null;
    return {
        roundNumber: finiteOrNull(biggestUpset.roundNumber),
        winnerName: sanitizeHighlightName(biggestUpset.winnerName ?? biggestUpset.displayName),
        winnerSeed: finiteOrNull(biggestUpset.winnerSeed),
        loserName: sanitizeHighlightName(biggestUpset.loserName),
        loserSeed: finiteOrNull(biggestUpset.loserSeed),
        seedGap: finiteOrNull(biggestUpset.seedGap),
    };
}
