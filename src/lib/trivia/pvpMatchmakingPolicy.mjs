import { opponentDisplayName } from './opponentLabel.mjs';
/**
 * Trivia PvP v2 (Phase 5) transport policy.
 *
 * The database owns every PvP rule: the queue ticket, the stable 15-30 second
 * House Player deadline, human-first matching, escrow, sessions and
 * settlement all live in the trivia_pvp_*_v2/v3 service RPCs. This module only
 * validates transport shapes and re-sanitizes the database DTO through an
 * allowlist, so a column added later can never reach a browser by accident.
 * It never computes a winner, an amount or a deadline.
 */
export const PVP_V2_STAKES = Object.freeze([10, 25, 50, 100]);
export const PVP_HORSE_WAIT_MIN_SECONDS = 15;
export const PVP_HORSE_WAIT_MAX_SECONDS = 30;
/** A status poll this close to the stored horse deadline waits for it server-side. */
export const PVP_DEADLINE_ALIGN_MAX_MS = 6000;
export const PVP_STATES = Object.freeze([
    'idle', 'searching', 'dealing', 'playing', 'waiting', 'settling', 'result', 'search_ended',
]);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TICKET_REQUIRED_STATES = new Set(['searching', 'search_ended']);
const MATCH_REQUIRED_STATES = new Set(['dealing', 'playing', 'waiting', 'settling', 'result']);

export function isUuid(value) {
    return typeof value === 'string' && UUID_RE.test(value);
}

export function parseJoinBody(body) {
    const stake = Number(body?.stake);
    if (!Number.isInteger(stake) || !PVP_V2_STAKES.includes(stake)) {
        return { ok: false, error: 'invalid_stake' };
    }
    if (!isUuid(body?.clientNonce)) {
        return { ok: false, error: 'invalid_client_nonce' };
    }
    if (typeof body?.rulesVersion !== 'string'
        || !/^pvp\.standard@[1-9][0-9]*$/.test(body.rulesVersion)) {
        return { ok: false, error: 'invalid_rules_version' };
    }
    return {
        ok: true,
        stake,
        clientNonce: body.clientNonce.toLowerCase(),
        rulesVersion: body.rulesVersion,
    };
}

/** Optional ticket id: absent -> null, malformed -> undefined (reject). */
export function parseTicketId(value) {
    if (value === undefined || value === null || value === '') return null;
    return isUuid(value) ? value.toLowerCase() : undefined;
}

export function parsePvpHistoryQuery(value = {}) {
    const rawLimit = value?.limit === undefined || value?.limit === '' ? 10 : value.limit;
    const rawOffset = value?.offset === undefined || value?.offset === '' ? 0 : value.offset;
    if (Array.isArray(rawLimit) || Array.isArray(rawOffset)) {
        return { ok: false, error: 'invalid_pagination' };
    }
    const limit = Number(rawLimit);
    const offset = Number(rawOffset);
    if (!Number.isInteger(limit) || limit < 1 || limit > 20
        || !Number.isInteger(offset) || offset < 0 || offset > 2147483647) {
        return { ok: false, error: 'invalid_pagination' };
    }
    const q = value?.q ?? '';
    const key = value?.opponentKey ?? '';
    if (typeof q !== 'string' || q.length > 64 || /[\u0000-\u001f\u007f]/.test(q)
        || typeof key !== 'string' || (key && !isPvpOpponentKey(key))) {
        return { ok: false, error: 'invalid_search' };
    }
    return { ok: true, limit, offset, ...(q.trim() && { q: q.trim() }), ...(key && { opponentKey: key }) };
}

const str = (v) => (typeof v === 'string' && v.length <= 200 ? v : null);
const int = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Math.trunc(Number(v)) : null);
const bool = (v) => v === true;
const uuid = (v) => (isUuid(v) ? v : null);

export function isPvpOpponentKey(value) {
    return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
}

export function pvpAvatarUrl(value) {
    if (typeof value !== 'string' || value.length > 2048 || /[\\\s]/.test(value)) return null;
    if (/^\/(?!\/)/.test(value)) return value;
    try {
        return new URL(value).protocol === 'https:' ? value : null;
    } catch {
        return null;
    }
}

function answerStats(row) {
    const valid = (value) => Number.isSafeInteger(value) && value >= 0 ? value : null;
    return {
        myAnswerMs: valid(row.my_answer_ms),
        opponentAnswerMs: valid(row.opponent_answer_ms),
        myAnswerCount: valid(row.my_answer_count),
        opponentAnswerCount: valid(row.opponent_answer_count),
    };
}

function sanitizeTicket(t) {
    if (!t || typeof t !== 'object') return null;
    return {
        id: uuid(t.id),
        status: str(t.status),
        stake: int(t.stake),
        rulesVersion: str(t.rules_version_id),
        joinedAt: str(t.joined_at),
        // The search widening to the horse fleet (`horse_wait_seconds`,
        // `horse_eligible_at`, `seconds_until_horse_eligible`,
        // `horse_fallback_enabled`) never leaves the server (ledger 192): a
        // countdown that ends when a horse may be seated tells the player that
        // the opponent who appears then is a horse. Matchmaking stays on time
        // through `pvpSearchAlignDelayMs`, which reads the raw row server-side.
        leaseExpiresAt: str(t.lease_expires_at),
        presence: str(t.presence),
        searchExpiresAt: str(t.search_expires_at),
        endedAt: str(t.ended_at),
        endReason: str(t.end_reason),
        firstMatchFree: t.first_match_free === true,
    };
}

/**
 * Every opponent, horse or person, leaves here in one identical shape (ledger
 * 190). The database still sends `kind`, `is_horse` and a house `label`; none
 * of them is read, so nothing that names a horse can reach a browser.
 */
function sanitizeOpponent(o) {
    const displayName = opponentDisplayName({ display_name: str(o.display_name) });
    return {
        label: displayName,
        displayName,
        opponentKey: isPvpOpponentKey(o.opponent_key) ? o.opponent_key : null,
        avatarUrl: pvpAvatarUrl(o.avatar_url),
    };
}

function sanitizeMatch(m) {
    if (!m || typeof m !== 'object') return null;
    const o = m.opponent && typeof m.opponent === 'object' ? m.opponent : {};
    return {
        id: uuid(m.id),
        status: str(m.status),
        stake: int(m.stake),
        rulesVersion: str(m.rules_version_id),
        questionCount: int(m.question_count),
        createdAt: str(m.created_at),
        activatedAt: str(m.activated_at),
        deadlineAt: str(m.deadline_at),
        mySide: int(m.my_side),
        mySessionId: uuid(m.my_session_id),
        firstMatchFree: m.first_match_free === true,
        me: {
            answered: int(m.me?.answered) ?? 0,
            finished: bool(m.me?.finished),
            displayName: opponentDisplayName({ display_name: str(m.me?.display_name) }, 'You'),
            avatarUrl: pvpAvatarUrl(m.me?.avatar_url),
        },
        opponent: {
            ...sanitizeOpponent(o),
            answered: int(o.answered) ?? 0,
            finished: bool(o.finished),
        },
    };
}

function sanitizeResult(r) {
    if (!r || typeof r !== 'object') return null;
    return {
        ...answerStats(r),
        outcome: str(r.outcome),
        decision: str(r.decision),
        forfeit: bool(r.forfeit),
        myCorrect: int(r.my_correct),
        opponentCorrect: int(r.opponent_correct),
        stake: int(r.stake),
        pot: int(r.pot),
        rake: int(r.rake),
        rakeOnWin: int(r.rake_on_win),
        payout: int(r.payout),
        net: int(r.net),
        firstMatchFree: r.first_match_free === true,
        coveredStake: r.first_match_free === true ? int(r.covered_stake) : null,
        receipts: (Array.isArray(r.receipts) ? r.receipts : []).slice(0, 4).map((x) => ({
            reference: str(x?.reference),
            kind: str(x?.kind),
            amount: int(x?.amount),
        })),
        stakeReference: str(r.stake_reference),
        settlementReference: str(r.settlement_reference),
        settledAt: str(r.settled_at),
    };
}

function sanitizeHistoryItem(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const opponent = value.opponent && typeof value.opponent === 'object' ? value.opponent : {};
    return {
        matchId: uuid(value.match_id ?? value.matchId),
        mySessionId: uuid(value.my_session_id),
        ...answerStats(value),
        settledAt: str(value.settled_at),
        rulesVersion: str(value.rules_version_id),
        opponent: sanitizeOpponent(opponent),
        outcome: str(value.outcome),
        decision: str(value.decision),
        forfeit: bool(value.forfeit),
        myCorrect: int(value.my_correct),
        opponentCorrect: int(value.opponent_correct),
        stake: int(value.stake),
        pot: int(value.pot),
        rake: int(value.rake),
        payout: int(value.payout),
        net: int(value.net),
        firstMatchFree: value.first_match_free === true,
        receipts: (Array.isArray(value.receipts) ? value.receipts : []).slice(0, 4).map((receipt) => ({
            reference: str(receipt?.reference),
            kind: str(receipt?.kind),
            amount: int(receipt?.amount),
        })),
        stakeReference: str(value.stake_reference),
        settlementReference: str(value.settlement_reference),
    };
}

/** Allowlist projection of the database DTO; anything unknown is dropped. */
export function toPvpDto(raw) {
    const d = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    if (!PVP_STATES.includes(d.state)) {
        throw new Error('invalid_pvp_state');
    }
    const state = d.state;
    const ticket = sanitizeTicket(d.ticket);
    const match = sanitizeMatch(d.match);
    const result = state === 'result' ? sanitizeResult(d.result) : null;
    if (TICKET_REQUIRED_STATES.has(state) && !ticket?.id) {
        throw new Error('invalid_pvp_dto');
    }
    if (MATCH_REQUIRED_STATES.has(state) && !match?.id) {
        throw new Error('invalid_pvp_dto');
    }
    if (state === 'result' && (
        !Array.isArray(d.result?.receipts)
        || !result?.outcome
        || !result.decision
        || !result.stakeReference
        || !result.settlementReference
        || !result.settledAt
    )) {
        throw new Error('invalid_pvp_dto');
    }
    const heartbeatSeconds = int(d.heartbeat_seconds);
    const out = {
        success: true,
        engine: 'pvp-v2',
        serverNow: str(d.server_now),
        state,
        // A searching poll is the heartbeat for every searcher. The database
        // shortens it toward the horse instant; that shortening would date the
        // instant, so the browser always gets the plain heartbeat (ledger 192).
        pollAfterMs: state === 'searching' && heartbeatSeconds ? heartbeatSeconds * 1000 : int(d.poll_after_ms),
        heartbeatSeconds,
        ticket,
        match,
        result,
    };
    if (typeof d.join === 'string') out.join = str(d.join);
    if (d.stake_mismatch === true) out.stakeMismatch = true;
    if (typeof d.cancel === 'string') out.cancel = str(d.cancel);
    return out;
}

/** Allowlist projection for the pre-commit rules and balance quote. */
export function toPvpQuoteDto(raw) {
    const d = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    return {
        success: true,
        engine: 'pvp-v2',
        serverNow: str(d.serverNow),
        balance: int(d.balance) ?? 0,
        rulesVersion: str(d.rulesVersion),
        joinsEnabled: d.joinsEnabled === true,
        // No horse capability or horse wait window is quoted (ledger 192).
        stakes: (Array.isArray(d.stakes) ? d.stakes : []).slice(0, PVP_V2_STAKES.length).map((quote) => ({
            stake: int(quote?.stake),
            pot: int(quote?.pot),
            rake: int(quote?.rake),
            possibleReturn: int(quote?.possibleReturn),
            netWin: int(quote?.netWin),
        })).filter((quote) => PVP_V2_STAKES.includes(quote.stake)),
        questionCount: int(d.questionCount),
        cancellation: d.cancellation === 'search_only_before_match' ? d.cancellation : null,
        tie: d.tie === 'stake_refund' ? d.tie : null,
        // First Match Free: the server decides eligibility; the client only displays it.
        firstMatchFree: {
            eligible: d.firstMatchFree?.eligible === true && PVP_V2_STAKES.includes(int(d.firstMatchFree?.stake)),
            stake: PVP_V2_STAKES.includes(int(d.firstMatchFree?.stake)) ? int(d.firstMatchFree.stake) : null,
            // Why it is not offered, when the only missing step is a verified phone.
            reason: ['eligible', 'phone_required'].includes(d.firstMatchFree?.reason) ? d.firstMatchFree.reason : null,
        },
    };
}

/** Viewer-scoped, bounded settled history. Unknown and identity-bearing keys are dropped. */
export function toPvpHistoryDto(raw) {
    const d = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    return {
        success: true,
        engine: 'pvp-v2',
        serverNow: str(d.server_now),
        total: int(d.total) ?? 0,
        summary: d.summary && typeof d.summary === 'object' ? {
            played: int(d.summary.played),
            wins: int(d.summary.wins),
            losses: int(d.summary.losses),
            ties: int(d.summary.ties),
            netDiamonds: int(d.summary.netDiamonds),
        } : null,
        offset: int(d.offset) ?? 0,
        limit: int(d.limit) ?? 10,
        items: (Array.isArray(d.items) ? d.items : [])
            .slice(0, 20)
            .map(sanitizeHistoryItem)
            .filter(Boolean),
    };
}

/** HTTP status for a database refusal code. */
export function pvpErrorStatus(code) {
    switch (code) {
        case 'invalid_request': case 'invalid_stake': case 'invalid_client_nonce': case 'invalid_ticket_id':
        case 'invalid_rules_version': case 'invalid_pagination':
            return 400;
        case 'insufficient_diamonds': return 402;
        case 'not_your_match': return 403;
        case 'ticket_not_found': case 'match_not_found': case 'profile_not_found': return 404;
        case 'legacy_ticket_present': case 'rules_quote_stale': case 'match_quarantined': case 'match_not_due':
        case 'match_not_settleable': case 'ticket_not_eligible_for_horse': case 'tickets_not_claimable':
            return 409;
        case 'pvp_joins_paused': case 'pvp_configuration_unavailable': case 'rules_unavailable': case 'horse_capacity':
        case 'horse_contention': case 'no_eligible_horse': case 'treasury_unavailable':
        case 'match_create_failed': case 'settlement_failed': case 'gross_pool_mismatch':
            return 503;
        default: return 500;
    }
}

/**
 * Milliseconds a status poll should wait server-side so the horse claim
 * happens at the stored instant rather than at the next client poll. Reads
 * the raw database reply, because the browser DTO never carries the instant
 * (ledger 192). Only for a live searching ticket with horse fallback enabled
 * by both the database and the server release flag. The browser polls every
 * heartbeat (5 s), inside the 6 s window, so some poll always lands on it.
 */
export function pvpSearchAlignDelayMs(raw, { horsesAllowed = false, maxMs = PVP_DEADLINE_ALIGN_MAX_MS } = {}) {
    const t = raw?.ticket;
    if (horsesAllowed !== true || raw?.state !== 'searching' || !t || t.presence !== 'live'
        || t.horse_fallback_enabled !== true) return 0;
    const now = Date.parse(raw.server_now);
    const eligible = Date.parse(t.horse_eligible_at);
    if (!Number.isFinite(now) || !Number.isFinite(eligible)) return 0;
    const wait = eligible - now;
    return wait > 0 && wait <= maxMs ? wait + 25 : 0;
}
