import {
    eventClockLabel,
    eventDayWord,
    eventReminderClockLabel,
    eventShortClockLabel,
    eventSlotName,
    isNightlySlot,
} from './eventSlots.mjs';
import { getRulesVersion, tournamentPrizes } from '../../../lib/trivia/rules/index.mjs';
import { nightlyDisplayName } from '../../../lib/trivia/nightlyDisplayName.mjs';

export const TOURNAMENT_API_ACTIONS = Object.freeze([
    'schedule',
    'summary',
    'enter',
    'field',
    'bracket',
    'match',
    'my-run',
    'play',
    'results',
    'receipt',
    'history',
]);

export const TOURNAMENT_TABS = Object.freeze([
    { id: 'run', label: 'My Run' },
    { id: 'bracket', label: 'Bracket' },
    { id: 'field', label: 'Field' },
    { id: 'results', label: 'Results' },
    { id: 'championship', label: 'Championship' },
    { id: 'challenges', label: 'Duels' },
    { id: 'club-nights', label: 'Club Nights' },
    { id: 'receipt', label: 'Receipt' },
    { id: 'history', label: 'History' },
]);

const VALID_TOURNAMENT_TAB_IDS = new Set(TOURNAMENT_TABS.map(tab => tab.id));

export function resolveTournamentTabParam(rawTab) {
    const normalized = typeof rawTab === 'string' ? rawTab.trim().toLowerCase() : '';
    return VALID_TOURNAMENT_TAB_IDS.has(normalized) ? normalized : null;
}

const ACTIVE_STATES = new Set(['held', 'live', 'settling']);

/**
 * Keeps each independently rendered tournament lane latest-response-wins.
 * Aborting fetches is still useful for transport cleanup, but it is not an
 * authority boundary: a transport can resolve after abort or two callers can
 * legitimately overlap.  Only the newest lease for a lane may commit state.
 */
export function createTournamentRequestAuthority() {
    const generations = new Map();

    return Object.freeze({
        begin(lane) {
            const key = String(lane || '').trim();
            if (!key) throw new Error('tournament_request_lane_required');
            const generation = (generations.get(key) || 0) + 1;
            generations.set(key, generation);
            return Object.freeze({ lane: key, generation });
        },
        isCurrent(lease) {
            return Boolean(
                lease
                && typeof lease.lane === 'string'
                && Number.isInteger(lease.generation)
                && generations.get(lease.lane) === lease.generation,
            );
        },
        invalidate(lanes) {
            const keys = Array.isArray(lanes) ? lanes : [lanes];
            for (const lane of keys) {
                const key = String(lane || '').trim();
                if (key) generations.set(key, (generations.get(key) || 0) + 1);
            }
        },
        invalidateAll() {
            for (const key of generations.keys()) {
                generations.set(key, (generations.get(key) || 0) + 1);
            }
        },
    });
}

export function createTournamentActionLease(authority, tournamentId) {
    if (!authority || typeof authority.begin !== 'function' || !tournamentId) {
        throw new Error('tournament_action_context_required');
    }
    return Object.freeze({
        tournamentId,
        requestLease: authority.begin('action'),
    });
}

export function isTournamentActionCurrent(authority, actionLease, currentTournamentId) {
    return Boolean(
        authority
        && actionLease?.tournamentId
        && actionLease.tournamentId === currentTournamentId
        && authority.isCurrent(actionLease.requestLease),
    );
}

export function pendingAfterTournamentContextSupersession(pending) {
    return pending === 'history-receipt' ? '' : pending;
}

const ERROR_COPY = Object.freeze({
    authentication_required: 'Sign In To Open Your Tournament Run.',
    insufficient_diamonds: 'Your Wallet Does Not Have Enough Diamonds For This Entry.',
    vip_required: 'This Tournament Requires An Eligible VIP Account.',
    tournament_not_found: 'That Tournament Is No Longer Available.',
    matchup_not_found: 'That Matchup Is No Longer Available.',
    not_entered: 'You Have Not Entered This Tournament.',
    no_session: 'No Open Round Session Was Found.',
    no_live_seat: 'Your Next Tournament Seat Is Not Open Yet.',
    registration_closed: 'Registration Has Closed For This Tournament.',
    registration_not_open: 'Registration Is Not Open Yet.',
    tournament_full: 'The Field Is Full For This Tournament.',
    retryable_conflict: 'The Tournament Desk Was Busy. Try Again In A Moment.',
    settlement_not_open: 'Entry Is Not Open For This Tournament Right Now.',
    participant_already_entered: 'You Are Already Entered In This Tournament.',
    wallet_refused: 'Your Diamond Wallet Could Not Pay This Entry.',
    wallet_not_found: 'Your Diamond Wallet Could Not Be Found.',
    reference_already_used_outside_ledger: 'This Entry Request Was Already Used. Refresh And Try Again.',
    round_not_open: 'Your Round Is Not Open Yet.',
    round_deadline_passed: 'The Server Round Deadline Has Passed.',
    position_out_of_order: 'The Previous Question Must Close Before The Next One Opens.',
    question_not_open: 'That Question Is Not Open Yet.',
    answer_late: 'The Server Shot Clock Closed Before That Answer Arrived.',
    session_closed: 'This Round Session Is Closed.',
    session_expired: 'This Round Session Has Expired.',
    tournaments_temporarily_unavailable: 'Nightly Tournaments Are Not Available Yet.',
    first_nightly_free_not_eligible: 'Your Free First Nightly Was Already Used. Refresh To See Your Entry Price.',
    rate_limited: 'Too Many Requests Reached The Tournament Desk. Try Again Shortly.',
    offline: 'Your Device Is Offline. Reconnect To Resume From The Server.',
    internal_error: 'The Tournament Desk Could Not Complete That Request.',
});

function asTime(value) {
    const parsed = Date.parse(value || '');
    return Number.isFinite(parsed) ? parsed : null;
}

export function exactDiamonds(value) {
    const amount = Number(value);
    return Number.isFinite(amount) ? Math.trunc(amount).toLocaleString('en-US') : '0';
}

export function participantLabel(participant, fallback = 'Player') {
    if (!participant) return fallback;
    const name = String(participant.displayName || '').trim();
    // Dan, 2026-12-02: an opponent is never named or labelled "Horse". A house
    // player shows under its own display name like every other entrant.
    if (participant.participantKind === 'horse') {
        return name && !/horse/i.test(name) ? name : 'House Player';
    }
    return name && !/\bsmarter horse\b/i.test(name) ? name : fallback;
}

export function tournamentErrorMessage(code) {
    const key = String(code || 'internal_error').trim();
    return ERROR_COPY[key] || ERROR_COPY.internal_error;
}

const RETRYABLE_ENTRY_ERRORS = new Set([
    'internal_error',
    'retryable_conflict',
    'rate_limited',
    'offline',
    'ledger_refused',
    'tournaments_temporarily_unavailable',
]);

export function tournamentEntryDialogAction(code) {
    if (code === 'insufficient_diamonds') return 'diamonds';
    if (code === 'first_nightly_free_not_eligible') return 'refresh';
    return RETRYABLE_ENTRY_ERRORS.has(code) ? 'retry' : 'close';
}

export function serverNowMs(serverTime, receivedAtMs, clientNowMs = Date.now()) {
    const server = asTime(serverTime);
    if (server === null || !Number.isFinite(receivedAtMs)) return clientNowMs;
    return server + Math.max(0, clientNowMs - receivedAtMs);
}

export function secondsUntil(target, nowMs) {
    const targetMs = asTime(target);
    if (targetMs === null || !Number.isFinite(nowMs)) return null;
    return Math.max(0, Math.ceil((targetMs - nowMs) / 1000));
}

export function formatCountdown(seconds) {
    if (!Number.isFinite(seconds)) return 'Awaiting Server Time';
    const whole = Math.max(0, Math.trunc(seconds));
    const days = Math.floor(whole / 86400);
    const hours = Math.floor((whole % 86400) / 3600);
    const minutes = Math.floor((whole % 3600) / 60);
    const secs = whole % 60;
    if (days > 0) return `${days}d ${hours}h ${minutes}m`;
    if (hours > 0) return `${hours}h ${minutes}m ${secs}s`;
    return `${minutes}m ${String(secs).padStart(2, '0')}s`;
}

export function chooseTournamentInstance(instances, requestedId = null) {
    const list = Array.isArray(instances) ? instances.filter(Boolean) : [];
    if (requestedId) {
        const requested = list.find(item => item.tournamentId === requestedId);
        if (requested) return requested;
    }
    return list.find(item => item.viewer?.entered && ACTIVE_STATES.has(item.state))
        || list.find(item => item.viewer?.entered && item.state !== 'settled' && item.state !== 'cancelled')
        || list.find(item => ACTIVE_STATES.has(item.state))
        || list.find(item => item.state === 'registration')
        || list.find(item => item.state === 'scheduled')
        || list[0]
        || null;
}

export function tournamentViewState({ tournament, myRun, receipt, session, nowMs }) {
    if (!tournament) return 'no-event';
    if (tournament.state === 'cancelled') {
        if (receipt?.refund || myRun?.entrant?.entryState === 'refunded') return 'refunded';
        return tournament.viewer?.entered || myRun?.entered ? 'refund' : 'cancelled';
    }
    if (myRun?.entrant?.status === 'champion') return receipt?.payout ? 'paid' : 'champion';
    if (myRun?.entrant?.status === 'eliminated') return Number(receipt?.payout?.amount) > 0 ? 'paid' : 'eliminated';
    if (session?.status === 'open') return 'playing';
    if (myRun?.current?.phase === 'playing') return 'play';
    if (myRun?.current?.phase === 'countdown') return 'countdown';
    if (myRun?.current?.phase === 'waiting_for_opponent') return 'waiting';
    if (myRun?.current?.phase === 'deciding') return 'settling';
    if (myRun?.current?.phase === 'waiting_for_round') {
        const last = Array.isArray(myRun.history) ? myRun.history[myRun.history.length - 1] : null;
        return last?.result === 'won' || last?.result === 'bye' ? 'advance' : 'waiting';
    }
    if (tournament.state === 'settling') return 'settling';
    if (tournament.state === 'settled') return receipt?.payout ? 'paid' : 'settled';
    if (myRun?.entered || tournament.viewer?.entered) return 'entered';
    if (Number(tournament.humanSeatsRemaining) <= 0) return 'full';
    if (tournament.state === 'held') return 'countdown';
    if (tournament.state === 'live') return 'closed';
    if (tournament.state === 'registration') {
        const closesAt = asTime(tournament.registrationClosesAt);
        return closesAt !== null && Number.isFinite(nowMs) && nowMs >= closesAt ? 'closed' : 'open';
    }
    if (tournament.state === 'scheduled') {
        const opensAt = asTime(tournament.registrationOpensAt);
        return opensAt !== null && Number.isFinite(nowMs) && nowMs >= opensAt ? 'open' : 'not-open';
    }
    return tournament.state || 'scheduled';
}

export function firstOpenQuestion(session) {
    return (session?.questions || []).find(question => (
        question?.state === 'unanswered'
        && question?.id
        && typeof question?.question === 'string'
        && Array.isArray(question?.options)
    )) || null;
}

/**
 * True when the page should start the player's round questions by itself:
 * the server says the round is open for this seat, nothing is in flight, no
 * session is loaded yet and the player can see the page. Opening is the
 * server's idempotent 'open' action, so a repeat never charges or restarts.
 */
export function shouldAutoOpenRound({ current, session, pending, pageVisible = true } = {}) {
    if (!current?.matchupId || current.phase !== 'playing') return false;
    if (session || pending || !pageVisible) return false;
    const seatState = String(current?.seat?.state || '').toLowerCase();
    if (['finished', 'no_show', 'bye'].includes(seatState)) return false;
    return true;
}

/**
 * Milliseconds to wait before re-reading the run so play begins at the
 * server's round opening (plus a small margin), or null when there is
 * nothing to wait for. Capped so a wrong clock never parks the page.
 */
export function msUntilRoundOpens(opensAt, nowMs, { marginMs = 400, maxMs = 120_000 } = {}) {
    const target = asTime(opensAt);
    if (target === null || !Number.isFinite(nowMs)) return null;
    const wait = target - nowMs + marginMs;
    if (wait <= 0) return 0;
    return Math.min(wait, maxMs);
}

export function nextLockedPosition(session) {
    const question = (session?.questions || []).find(item => item?.state === 'locked');
    return Number.isInteger(question?.position) ? question.position : null;
}

export function mergeOpenedQuestion(session, question) {
    if (!session || !question) return session;
    return {
        ...session,
        questions: (session.questions || []).map(item => (
            item?.position === question.position ? { ...item, ...question } : item
        )),
    };
}

export function sessionProgress(session) {
    const questions = Array.isArray(session?.questions) ? session.questions : [];
    const complete = questions.filter(question => ['answered', 'timeout'].includes(question?.state)).length;
    return { complete, total: Number(session?.questionCount) || questions.length };
}

export function currentPathMatchupIds(myRun) {
    const ids = new Set();
    for (const row of myRun?.history || []) {
        if (row?.matchupId) ids.add(row.matchupId);
    }
    if (myRun?.current?.matchupId) ids.add(myRun.current.matchupId);
    return ids;
}

/** First Nightly free, or a Daily Trivia seat ticket (8+ of 10) pays the entry. */
export function viewerEntersFree(tournament) {
    return tournament?.viewer?.firstNightlyFree === true || tournament?.viewer?.seatTicket === true;
}

export function registrationAction(tournament, myRun, nowMs) {
    const state = tournamentViewState({ tournament, myRun, nowMs });
    if (['entered', 'play', 'playing', 'waiting', 'advance', 'countdown', 'settling', 'champion', 'eliminated', 'paid', 'refunded'].includes(state)) {
        return null;
    }
    if (state === 'open') {
        if (tournament?.viewer?.firstNightlyFree === true) {
            return { kind: 'enter', free: true, label: 'Enter Free: Your First Nightly Is Free' };
        }
        return tournament?.viewer?.seatTicket === true
            ? { kind: 'enter', free: true, seatTicket: true, label: 'Enter Free: Your Daily Seat Ticket' }
            : { kind: 'enter', label: `Enter For ${exactDiamonds(tournament.entryFee)} Diamonds` };
    }
    if (state === 'full') return { kind: 'none', label: 'Human Field Full' };
    if (state === 'not-open') return { kind: 'none', label: 'Registration Not Open' };
    return { kind: 'none', label: 'Registration Closed' };
}

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function spectatorEntityKey(entity) {
    if (!entity || typeof entity !== 'object') return '';
    const raw = entity.entrantId ?? entity.userId ?? entity.playerId ?? entity.id ?? entity.displayName ?? '';
    return String(raw).trim();
}

function spectatorEntityIsHorse(entity) {
    if (!entity || typeof entity !== 'object') return false;
    return entity.participantKind === 'horse' || entity.isHorse === true;
}

function resolveSpectatorRoundLabel(matchup, totalRounds, semiRound, finalRound) {
    const round = Number(matchup?.roundNumber || 0);
    const rawSlot = matchup?.slot;
    const slot = rawSlot !== null && rawSlot !== undefined && rawSlot !== '' && Number.isFinite(Number(rawSlot))
        ? Number(rawSlot) + 1
        : 1;
    if (totalRounds >= 1 && round === finalRound) return 'Championship Final';
    if (totalRounds >= 2 && round === semiRound) return `Semifinal ${slot}`;
    return `Round ${round || 1} Match ${slot}`;
}

function formatSpectatorScoreLabel(seat, fallbackScore = null) {
    if (seat?.state === 'bye') return 'Bye';
    if (seat && seat.correct !== null && seat.correct !== undefined) {
        const correct = exactDiamonds(seat.correct);
        if (seat.answered !== null && seat.answered !== undefined) {
            return `${correct} Correct | ${exactDiamonds(seat.answered)} Answered`;
        }
        return `${correct} Correct`;
    }
    if (seat && seat.answered !== null && seat.answered !== undefined) {
        return `${exactDiamonds(seat.answered)} Answered`;
    }
    if (fallbackScore !== null && fallbackScore !== undefined && Number.isFinite(Number(fallbackScore))) {
        return `${exactDiamonds(fallbackScore)} Correct`;
    }
    return 'Pending';
}

function normalizeSpectatorContext(spectatorData) {
    if (!spectatorData || typeof spectatorData !== 'object') {
        return {
            matchups: [],
            champion: null,
            standings: [],
            totalRounds: 0,
            currentRound: 1,
            semiRound: 1,
            finalRound: 1,
            tournamentState: '',
        };
    }

    const rawMatchups = Array.isArray(spectatorData)
        ? spectatorData
        : Array.isArray(spectatorData.featuredMatchups)
            ? spectatorData.featuredMatchups
            : Array.isArray(spectatorData.matchups)
                ? spectatorData.matchups
                : Array.isArray(spectatorData.bracket?.items)
                    ? spectatorData.bracket.items
                    : [];

    const matchups = rawMatchups.filter(Boolean);
    const champion = spectatorData.champion || spectatorData.summary?.result?.champion || null;
    const standings = Array.isArray(spectatorData.standings)
        ? spectatorData.standings.filter(Boolean)
        : Array.isArray(spectatorData.summary?.standings)
            ? spectatorData.summary.standings.filter(Boolean)
            : [];

    const maxMatchupRound = matchups.reduce((acc, m) => Math.max(acc, Number(m?.roundNumber || 0)), 0);
    const totalRounds = Number(
        spectatorData.totalRounds
        || spectatorData.summary?.field?.rounds
        || spectatorData.tournament?.format?.rounds
        || maxMatchupRound
        || 0,
    );
    const currentRound = Number(
        spectatorData.currentRound
        || spectatorData.summary?.currentRound
        || spectatorData.tournament?.currentRound
        || maxMatchupRound
        || 1,
    );
    const semiRound = Number(spectatorData.semiRound || (totalRounds >= 2 ? totalRounds - 1 : 1));
    const finalRound = Number(spectatorData.finalRound || (totalRounds >= 1 ? totalRounds : currentRound));
    const tournamentState = String(spectatorData.tournament?.state || spectatorData.state || '').trim().toLowerCase();

    return {
        matchups,
        champion,
        standings,
        totalRounds,
        currentRound,
        semiRound,
        finalRound,
        tournamentState,
    };
}

function deriveSeatStatus(seat, matchup, championKey, finalRound, totalRounds, tournamentState) {
    const key = spectatorEntityKey(seat);
    if (championKey && key && key === championKey) return 'champion';

    const matchStatus = String(matchup?.status || 'pending').trim().toLowerCase();
    const matchRound = Number(matchup?.roundNumber || 0);
    if (matchStatus === 'resolved') {
        const winnerKey = String(matchup?.winnerEntrantId || '').trim();
        if (winnerKey && key && winnerKey === key) {
            if (tournamentState === 'settled' && totalRounds >= 1 && matchRound === finalRound) {
                return 'champion';
            }
            return 'advanced';
        }
        if (winnerKey) return 'eliminated';
        return 'pending';
    }
    if (matchStatus === 'live' || matchStatus === 'playing' || matchStatus === 'ready') {
        return 'live';
    }
    return 'pending';
}

/**
 * Extracts unique selectable players from public spectator matchups, champion,
 * and standings without exposing any unreleased answer data.
 */
export function extractSpectatorFollowTargets(spectatorData) {
    const ctx = normalizeSpectatorContext(spectatorData);
    const championKey = spectatorEntityKey(ctx.champion);
    const byId = new Map();

    // Sort matchups ascending by round so later rounds overwrite earlier ones.
    const orderedMatchups = [...ctx.matchups].sort((a, b) => {
        const rDiff = Number(a?.roundNumber || 0) - Number(b?.roundNumber || 0);
        if (rDiff !== 0) return rDiff;
        return Number(a?.slot ?? 0) - Number(b?.slot ?? 0);
    });

    for (const matchup of orderedMatchups) {
        const seats = Array.isArray(matchup.seats) ? matchup.seats : [];
        const roundLabel = resolveSpectatorRoundLabel(matchup, ctx.totalRounds, ctx.semiRound, ctx.finalRound);
        const rawSlot = matchup?.slot;
        const matchupSlot = rawSlot !== null && rawSlot !== undefined && rawSlot !== '' && Number.isFinite(Number(rawSlot))
            ? Number(rawSlot)
            : null;

        for (const seat of seats) {
            if (!seat) continue;
            const id = spectatorEntityKey(seat);
            if (!id) continue;
            const status = deriveSeatStatus(
                seat,
                matchup,
                championKey,
                ctx.finalRound,
                ctx.totalRounds,
                ctx.tournamentState,
            );
            byId.set(id, {
                id,
                name: participantLabel(seat),
                isHorse: spectatorEntityIsHorse(seat),
                roundLabel,
                status,
                matchupSlot,
            });
        }
    }

    if (ctx.champion && championKey) {
        const existing = byId.get(championKey);
        byId.set(championKey, {
            id: championKey,
            name: participantLabel(ctx.champion),
            isHorse: spectatorEntityIsHorse(ctx.champion),
            roundLabel: existing?.roundLabel || 'Championship Final',
            status: 'champion',
            matchupSlot: existing?.matchupSlot ?? null,
        });
    }

    for (const row of ctx.standings) {
        const id = spectatorEntityKey(row);
        if (!id || byId.has(id)) continue;
        const rawStatus = String(row.status || '').trim().toLowerCase();
        const status = rawStatus === 'champion'
            ? 'champion'
            : rawStatus === 'eliminated'
                ? 'eliminated'
                : rawStatus === 'advanced'
                    ? 'advanced'
                    : rawStatus === 'live' || rawStatus === 'playing'
                        ? 'live'
                        : 'pending';
        byId.set(id, {
            id,
            name: participantLabel(row),
            isHorse: spectatorEntityIsHorse(row),
            roundLabel: row.roundLabel || (row.roundNumber ? `Round ${row.roundNumber}` : 'Bracket'),
            status,
            matchupSlot: null,
        });
    }

    return Array.from(byId.values());
}

/**
 * Resolves live/settled public status for a followed spectator player.
 * Never throws on null, empty, or partial payloads.
 */
export function resolveFollowedPlayerStatus(spectatorData, followKey) {
    const key = String(followKey || '').trim();
    if (!key) return null;

    const ctx = normalizeSpectatorContext(spectatorData);
    const championKey = spectatorEntityKey(ctx.champion);

    const orderedMatchups = [...ctx.matchups].sort((a, b) => {
        const rDiff = Number(b?.roundNumber || 0) - Number(a?.roundNumber || 0);
        if (rDiff !== 0) return rDiff;
        return Number(a?.slot ?? 0) - Number(b?.slot ?? 0);
    });

    for (const matchup of orderedMatchups) {
        const seats = Array.isArray(matchup.seats) ? matchup.seats : [];
        const seatIndex = seats.findIndex((seat) => seat && spectatorEntityKey(seat) === key);
        if (seatIndex === -1) continue;

        const seat = seats[seatIndex];
        const opponent = seats[seatIndex === 0 ? 1 : 0] || null;
        const roundLabel = resolveSpectatorRoundLabel(matchup, ctx.totalRounds, ctx.semiRound, ctx.finalRound);
        const status = deriveSeatStatus(
            seat,
            matchup,
            championKey,
            ctx.finalRound,
            ctx.totalRounds,
            ctx.tournamentState,
        );
        const opponentName = opponent
            ? participantLabel(opponent)
            : matchup.isBye
                ? 'Bye'
                : null;
        const fallbackScore = status === 'champion' ? ctx.champion?.score ?? null : null;

        return {
            key,
            name: participantLabel(seat),
            isHorse: spectatorEntityIsHorse(seat),
            roundLabel,
            status,
            opponentName,
            scoreLabel: formatSpectatorScoreLabel(seat, fallbackScore),
        };
    }

    if (ctx.champion && championKey === key) {
        return {
            key,
            name: participantLabel(ctx.champion),
            isHorse: spectatorEntityIsHorse(ctx.champion),
            roundLabel: 'Championship Final',
            status: 'champion',
            opponentName: null,
            scoreLabel: formatSpectatorScoreLabel(null, ctx.champion.score ?? null),
        };
    }

    for (const row of ctx.standings) {
        if (spectatorEntityKey(row) !== key) continue;
        const rawStatus = String(row.status || '').trim().toLowerCase();
        const status = ['live', 'advanced', 'champion', 'eliminated', 'pending'].includes(rawStatus)
            ? rawStatus
            : 'pending';
        return {
            key,
            name: participantLabel(row),
            isHorse: spectatorEntityIsHorse(row),
            roundLabel: row.roundLabel || (row.roundNumber ? `Round ${row.roundNumber}` : 'Bracket'),
            status,
            opponentName: null,
            scoreLabel: formatSpectatorScoreLabel(row, row.score ?? null),
        };
    }

    return {
        key,
        name: 'Contender',
        isHorse: false,
        roundLabel: 'Bracket',
        status: 'pending',
        opponentName: null,
        scoreLabel: 'Pending',
    };
}

/**
 * Aggregates deterministic all-time club trivia standings from completed/settled
 * club nights sorted by wins DESC, podiums DESC, eventsPlayed DESC, bestScore DESC.
 */
export function aggregateClubAllTimeStandings(clubNights) {
    const list = Array.isArray(clubNights) ? clubNights.filter(Boolean) : [];
    const byPlayer = new Map();

    const recordEntry = (rawPlayerId, rawDisplayName, { isWin, isPodium, score }) => {
        const displayName = String(rawDisplayName || '').trim() || 'Club Player';
        const playerId = String(rawPlayerId || '').trim() || displayName.toLowerCase();
        if (!playerId) return;

        const numericScore = Number(score);
        const safeScore = Number.isFinite(numericScore) ? numericScore : 0;

        const current = byPlayer.get(playerId) || {
            playerId,
            displayName,
            wins: 0,
            podiums: 0,
            eventsPlayed: 0,
            bestScore: 0,
        };

        if (displayName && displayName !== 'Club Player') {
            current.displayName = displayName;
        }
        current.eventsPlayed += 1;
        if (isWin) current.wins += 1;
        if (isPodium) current.podiums += 1;
        if (safeScore > current.bestScore) current.bestScore = safeScore;

        byPlayer.set(playerId, current);
    };

    for (const night of list) {
        const status = String(night.status || '').trim().toLowerCase();
        if (status !== 'settled' && status !== 'completed') continue;

        const rows = Array.isArray(night.standings) && night.standings.length > 0
            ? night.standings
            : Array.isArray(night.results) && night.results.length > 0
                ? night.results
                : null;

        if (rows) {
            const seenInNight = new Set();
            rows.forEach((row, index) => {
                if (!row || typeof row !== 'object') return;
                const rawName = row.displayName ?? row.name ?? '';
                const rawId = row.playerId ?? row.userId ?? row.id ?? '';
                const key = String(rawId || rawName || '').trim().toLowerCase();
                if (!key || seenInNight.has(key)) return;
                seenInNight.add(key);

                const rank = Number.isFinite(Number(row.rank)) ? Number(row.rank) : index + 1;
                const isWin = row.isChampion === true || rank === 1;
                const isPodium = isWin || (rank >= 1 && rank <= 3);
                const score = row.score ?? row.correctCount ?? 0;

                recordEntry(rawId, rawName, { isWin, isPodium, score });
            });
            continue;
        }

        const champObj = night.champion && typeof night.champion === 'object' ? night.champion : null;
        const champName = String(
            champObj?.displayName
            ?? champObj?.name
            ?? night.championDisplayName
            ?? night.winnerDisplayName
            ?? night.winnerName
            ?? '',
        ).trim();
        const champId = String(
            champObj?.playerId
            ?? champObj?.userId
            ?? champObj?.id
            ?? night.championUserId
            ?? night.winnerUserId
            ?? night.winnerId
            ?? '',
        ).trim();

        if (champName || champId) {
            const score = champObj?.score ?? night.championScore ?? night.winnerScore ?? 0;
            recordEntry(champId, champName, { isWin: true, isPodium: true, score });
        }
    }

    return Array.from(byPlayer.values()).sort((a, b) => (
        (b.wins - a.wins)
        || (b.podiums - a.podiums)
        || (b.eventsPlayed - a.eventsPlayed)
        || (b.bestScore - a.bestScore)
        || a.displayName.localeCompare(b.displayName)
        || a.playerId.localeCompare(b.playerId)
    ));
}

/**
 * Builds a next-week (+7 days) freeroll draft from an existing club night.
 * Club Trivia Nights are strictly freeroll-only: entryFee is ALWAYS 0.
 */
export function buildNextWeekFreerollDraft(night) {
    const rawTitle = String(night?.title || '').trim();
    const title = (rawTitle.length >= 3 ? rawTitle : 'Weekly Club Trivia Night').slice(0, 80);

    const baseMs = asTime(night?.scheduledStartAt || night?.scheduled_start_at || night?.startsAt);
    const nextStartMs = baseMs !== null ? baseMs + SEVEN_DAYS_MS : Date.now() + SEVEN_DAYS_MS;

    const rawQuestions = Number(night?.questionCount ?? night?.question_count);
    const questionCount = Number.isInteger(rawQuestions) && rawQuestions > 0 ? rawQuestions : 10;

    return {
        title,
        scheduledStartIso: new Date(nextStartMs).toISOString(),
        entryFee: 0,
        questionCount,
    };
}

const TOURNAMENT_IMMINENT_START_WINDOW_MS = 180_000;

/**
 * Base poll interval for the Nightly Trivia Tournament console.
 * Transitions to 3s polling during the final 3 minutes before 8 PM CT start
 * (and while waiting for the PostgreSQL scheduler to flip registration -> live)
 * so registered players enter Round 1 immediately at lock.
 */
export function tournamentPollDelay({
    state = null,
    activeRun = false,
    startsAt = null,
    nowMs = Date.now(),
} = {}) {
    if (activeRun) return 3_000;
    const normalized = String(state || '').toLowerCase();
    if (['held', 'live', 'settling'].includes(normalized)) return 5_000;
    if (normalized === 'registration' && startsAt) {
        const startMs = asTime(startsAt);
        if (startMs !== null && Number.isFinite(nowMs) && (startMs - nowMs) <= TOURNAMENT_IMMINENT_START_WINDOW_MS) {
            return 3_000;
        }
    }
    return 45_000;
}

/**
 * Safety-net poll interval when Supabase Realtime is connected.
 * Because tournament start and round transitions are executed inside PostgreSQL
 * by the fenced scheduler worker, polling must stay brisk near start time and
 * while rounds are live instead of backing off to 135 seconds.
 */
export function tournamentConnectedPollDelay({
    state = null,
    activeRun = false,
    startsAt = null,
    nowMs = Date.now(),
} = {}) {
    const base = tournamentPollDelay({ state, activeRun, startsAt, nowMs });
    if (activeRun) return 4_000;
    const normalized = String(state || '').toLowerCase();
    if (normalized === 'registration' && base <= 3_000) return 4_000;
    if (['held', 'live', 'settling'].includes(normalized)) return 8_000;
    return Math.max(base * 2, 15_000);
}

/**
 * Formats the house-player count in the Event Ledger.
 * Before start time, horses ramp toward `horseTarget` while leaving open seats
 * for humans (`entered / target`). Once full-bracket fill admits horses past
 * `horseTarget` (or once registration closes), displays the exact entered count
 * so the UI never prints an overflow ratio like `256 / 97`.
 */
export function formatTournamentHorseCount(tournament) {
    const entered = Math.max(0, Number(tournament?.horsesEntered) || 0);
    const target = Math.max(0, Number(tournament?.horseTarget) || 0);
    const state = String(tournament?.state || '').toLowerCase();
    const isPreStart = state === 'registration' || state === 'scheduled' || state === 'upcoming';
    if (isPreStart && target > 0 && entered <= target) {
        return `${exactDiamonds(entered)} / ${exactDiamonds(target)}`;
    }
    return exactDiamonds(entered);
}

/**
 * Prize pool rows for the Event Ledger. The server owns both numbers
 * (trivia_tournament_instance_dto): projectedPrizePool is the field the engine
 * fills at registration close (every seat up to capacity while house players
 * are on) times the entry less rake; estimatedPrizePool is the money actually
 * held now. Before the field locks the projection leads, labelled as such, and
 * the real amount is shown beside it once anyone has entered. After the field
 * locks only the real pool is shown. Nothing here is computed from the format.
 */
export function prizePoolRows(tournament) {
    if (!tournament) return [];
    const estimated = Number(tournament.estimatedPrizePool);
    const projected = Number(tournament.projectedPrizePool);
    const hasEstimate = Number.isFinite(estimated);
    const hasProjection = Number.isFinite(projected) && projected > 0;
    if (tournament.prizePoolBasis === 'projected' && hasProjection) {
        const rows = [{ key: 'projected', label: 'Projected Prize Pool', value: `${exactDiamonds(projected)} Diamonds`, ink: 'blue' }];
        if (hasEstimate && estimated > 0) {
            rows.push({ key: 'so-far', label: 'Prize Pool So Far', value: `${exactDiamonds(estimated)} Diamonds` });
        }
        return rows;
    }
    const label = tournament.prizePoolBasis === 'actual' ? 'Prize Pool' : 'Estimated Prize Pool';
    return [{ key: 'actual', label, value: `${exactDiamonds(hasEstimate ? estimated : 0)} Diamonds`, ink: 'blue' }];
}

function chicagoHourMinute(ms) {
    if (!Number.isFinite(ms)) return null;
    try {
        const parts = new Intl.DateTimeFormat('en-US', {
            timeZone: 'America/Chicago',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
        }).formatToParts(new Date(ms));
        const rawHour = Number(parts.find(part => part.type === 'hour')?.value);
        const minute = Number(parts.find(part => part.type === 'minute')?.value);
        if (!Number.isFinite(rawHour) || !Number.isFinite(minute)) return null;
        return { hour: rawHour % 24, minute };
    } catch {
        return null;
    }
}

function instanceWithInferredLocalTime(instance) {
    if (!instance || typeof instance !== 'object') return instance;
    if (/^\d{1,2}:\d{2}/.test(String(instance.localStartTime || '').trim())) return instance;
    const startMs = asTime(instance.startsAt);
    const hm = chicagoHourMinute(startMs);
    if (!hm) return instance;
    return {
        ...instance,
        localStartTime: `${String(hm.hour).padStart(2, '0')}:${String(hm.minute).padStart(2, '0')}`,
    };
}

/**
 * Daily results call to action for the next open daily tournament (null when
 * nothing is open). Pass `{ includeAllSlots: true }` to surface whichever
 * daily slot starts next (1 PM CT Matinee or 8 PM CT Nightly).
 */
export function nightlyInviteFromSchedule(schedule, nowMs = Date.now(), { includeAllSlots = false } = {}) {
    const list = Array.isArray(schedule?.instances) ? schedule.instances : [];
    const openSlots = list
        .filter(item => item && item.scheduleKind === 'public_nightly'
            && ['scheduled', 'registration'].includes(item.state)
            && Date.parse(item.registrationClosesAt || '') > nowMs)
        .sort((a, b) => Date.parse(a.startsAt || '') - Date.parse(b.startsAt || ''));
    const next = includeAllSlots
        ? openSlots[0]
        : (openSlots.find(item => String(item.localStartTime || '20:00') === '20:00') || openSlots[0]);
    if (!next) return null;
    const enriched = instanceWithInferredLocalTime(next);
    const isMatinee = !isNightlySlot(enriched);
    const startTimeLabel = eventShortClockLabel(enriched);
    const clockLabel = eventClockLabel(enriched);
    const slotName = eventSlotName(enriched);
    const dayWord = eventDayWord(enriched);
    const projected = Number(next.projectedPrizePool);
    return {
        tournamentId: next.tournamentId,
        href: `/hub/trivia/tournaments?tournamentId=${encodeURIComponent(next.tournamentId)}`,
        entered: next.viewer?.entered === true,
        firstNightlyFree: next.viewer?.firstNightlyFree === true,
        seatTicket: next.viewer?.seatTicket === true,
        projectedLine: Number.isFinite(projected) && projected > 0
            ? `Projected Prize Pool ${exactDiamonds(projected)} Diamonds` : null,
        localStartTime: enriched.localStartTime || (isMatinee ? '13:00' : '20:00'),
        startTimeLabel,
        clockLabel,
        slotName,
        dayWord,
        isMatinee,
        headline: isMatinee ? 'Today’s Trivia Matinee' : 'Tonight’s Nightly Trivia',
        ctaLabel: isMatinee ? 'Play Today’s Matinee' : 'Play Tonight’s Nightly',
        openLabel: isMatinee ? 'Open Today’s Matinee' : 'Open Tonight’s Nightly',
    };
}

/**
 * Computes career summary metrics for the Tournament History header strip
 * from the server's paged history response or array of history rows.
 */
export function buildTournamentHistoryStats(history) {
    const items = Array.isArray(history)
        ? history.filter(Boolean)
        : Array.isArray(history?.items)
            ? history.items.filter(Boolean)
            : [];
    if (items.length === 0) return null;

    let bestFinish = null;
    let totalDiamondsWon = 0;
    let cashes = 0;
    let roundsTotal = 0;
    let roundsCount = 0;

    for (const item of items) {
        const rank = Number(item.rank ?? item.finalRank);
        if (Number.isInteger(rank) && rank > 0) {
            bestFinish = bestFinish === null ? rank : Math.min(bestFinish, rank);
        }
        const payout = Math.max(0, Math.trunc(Number(item.payout) || 0));
        totalDiamondsWon += payout;
        if (payout > 0) cashes += 1;

        const rawRounds = item.roundsSurvived ?? item.roundsWon ?? item.roundsPlayed ?? item.roundReached;
        const parsedRounds = Number(rawRounds);
        if (rawRounds !== null && rawRounds !== undefined && rawRounds !== '' && Number.isFinite(parsedRounds) && parsedRounds >= 0) {
            roundsTotal += parsedRounds;
            roundsCount += 1;
        }
    }

    const tournamentsPlayed = items.length;
    const itmPct = tournamentsPlayed > 0 ? Math.round((cashes / tournamentsPlayed) * 100) : 0;
    const avgRoundsSurvived = roundsCount > 0 ? Number((roundsTotal / roundsCount).toFixed(1)) : null;

    return {
        tournamentsPlayed,
        bestFinish,
        totalDiamondsWon,
        cashes,
        itmPct,
        avgRoundsSurvived,
    };
}

const OPPONENT_PULSE_PHASES = new Set(['playing', 'waiting_for_opponent', 'deciding', 'countdown']);

/**
 * Derives a strictly answer-free live progress pulse for the player's current
 * Nightly Tournament opponent during active play or waiting phases.
 * Never reads or returns `correct`, `answerTimeMs`, or any grading verdict.
 */
export function deriveOpponentProgressPulse({ currentMatch, myRun, session, tournament } = {}) {
    const current = myRun?.current;
    if (!current || !OPPONENT_PULSE_PHASES.has(String(current.phase || '').toLowerCase())) {
        return null;
    }

    const myEntrantId = String(myRun?.entrant?.entrantId || '').trim();
    const matchup = currentMatch?.matchup;
    const matchesCurrent = Boolean(
        matchup
        && (!current.matchupId || !matchup.matchupId || matchup.matchupId === current.matchupId),
    );
    const matchupSeats = matchesCurrent && Array.isArray(matchup?.seats)
        ? matchup.seats.filter(Boolean)
        : [];
    const opponentFromMatchup = myEntrantId
        ? matchupSeats.find(seat => String(seat.entrantId || '').trim() && String(seat.entrantId).trim() !== myEntrantId)
        : null;
    const oppSeat = opponentFromMatchup || current.opponent || null;
    if (!oppSeat) return null;

    const seatState = String(oppSeat.state || 'pending').trim().toLowerCase();
    const rawCount = Number(session?.questionCount || tournament?.format?.questionsPerRound || 10);
    const questionCount = Number.isFinite(rawCount) && rawCount > 0 ? Math.trunc(rawCount) : 10;
    const rawAnswered = Number(oppSeat.answered);
    const answered = Number.isFinite(rawAnswered) && rawAnswered >= 0
        ? Math.min(questionCount, Math.trunc(rawAnswered))
        : 0;
    const progressPct = seatState === 'finished'
        ? 100
        : Math.min(100, Math.max(0, Math.round((answered / questionCount) * 100)));

    let statusLabel = 'Waiting To Start';
    let tone = 'muted';
    if (seatState === 'finished') {
        statusLabel = 'Finished Round';
        tone = 'green';
    } else if (seatState === 'bye') {
        statusLabel = 'Bye';
        tone = 'blue';
    } else if (seatState === 'no_show') {
        statusLabel = 'No Show';
        tone = 'red';
    } else if (answered > 0) {
        statusLabel = 'Answering Live';
        tone = 'blue';
    } else if (seatState === 'playing' || seatState === 'open' || current.phase === 'playing') {
        statusLabel = 'In Round';
        tone = 'blue';
    }

    return {
        opponentName: participantLabel(oppSeat, 'Opponent'),
        isHorse: oppSeat.participantKind === 'horse',
        answered,
        questionCount,
        progressPct,
        seatState,
        statusLabel,
        tone,
    };
}

/**
 * Builds a concise post-round recap from the player's latest resolved Nightly
 * Tournament round in `myRun.history` (only resolved history carries `correct`).
 */
export function buildPostRoundRecap({ myRun, summary, receipt } = {}) {
    const history = Array.isArray(myRun?.history) ? myRun.history.filter(Boolean) : [];
    if (history.length === 0) return null;

    const latest = history[history.length - 1];
    const roundNumber = Number(latest.roundNumber) || history.length;
    const rawResult = String(latest.result || '').trim().toLowerCase();
    const result = rawResult === 'won' || rawResult === 'lost' || rawResult === 'bye'
        ? rawResult
        : 'resolved';
    const resultLabel = result === 'won'
        ? 'Round Won'
        : result === 'lost'
            ? 'Eliminated'
            : result === 'bye'
                ? 'Advanced By Bye'
                : 'Round Complete';
    const resultInk = result === 'lost' ? 'red' : 'green';
    const roundsWon = history.filter(item => item?.result === 'won' || item?.result === 'bye').length;
    const totalRounds = Number(summary?.field?.rounds || 0);

    const safeCount = (val) => (
        val !== null && val !== undefined && val !== '' && Number.isFinite(Number(val))
            ? Math.max(0, Math.trunc(Number(val)))
            : null
    );
    const decidedReason = typeof latest.decidedReason === 'string' && latest.decidedReason.trim()
        ? latest.decidedReason.trim().replace(/_/g, ' ')
        : null;

    return {
        roundNumber,
        matchupId: latest.matchupId || null,
        result,
        resultLabel,
        resultInk,
        opponentName: participantLabel(latest.opponent, result === 'bye' ? 'Bye' : 'Opponent'),
        opponentIsHorse: latest.opponent?.participantKind === 'horse',
        myAnswered: safeCount(latest.mine?.answered),
        myCorrect: safeCount(latest.mine?.correct),
        opponentCorrect: safeCount(latest.opponent?.correct),
        decidedReason,
        sessionId: latest.sessionId || null,
        roundsWon,
        totalRounds,
        nextRoundNumber: Number(myRun?.current?.roundNumber) || null,
        nextPhase: myRun?.current?.phase || null,
        payout: Number(receipt?.payout?.amount) > 0 ? Math.trunc(Number(receipt.payout.amount)) : 0,
    };
}

/**
 * Resolves the best bracket round and matchup ID for instant "Jump To My Match"
 * focus in TournamentBracketViewport.
 */
export function findMyBracketFocus({ myRun } = {}) {
    const current = myRun?.current;
    if (current?.matchupId && Number(current?.roundNumber) > 0) {
        const roundNumber = Math.trunc(Number(current.roundNumber));
        return {
            roundNumber,
            matchupId: current.matchupId,
            label: `Jump To Round ${exactDiamonds(roundNumber)} Match`,
            isActive: true,
        };
    }
    const history = Array.isArray(myRun?.history) ? myRun.history.filter(Boolean) : [];
    for (let idx = history.length - 1; idx >= 0; idx -= 1) {
        const row = history[idx];
        if (row?.matchupId && Number(row?.roundNumber) > 0) {
            const roundNumber = Math.trunc(Number(row.roundNumber));
            return {
                roundNumber,
                matchupId: row.matchupId,
                label: `Jump To Round ${exactDiamonds(roundNumber)} Match`,
                isActive: false,
            };
        }
    }
    return null;
}

const TIE_BREAK_REASON_LABELS = Object.freeze({
    more_correct: { label: 'Decided By More Correct Answers', isTieBreak: false },
    higher_correct_answers: { label: 'Decided By More Correct Answers', isTieBreak: false },
    lower_total_answer_ms: { label: 'Tie-Break: Faster Total Answer Speed', isTieBreak: true },
    lower_answer_time: { label: 'Tie-Break: Faster Total Answer Speed', isTieBreak: true },
    faster_answer_time: { label: 'Tie-Break: Faster Total Answer Speed', isTieBreak: true },
    earlier_completion: { label: 'Tie-Break: Earlier Round Completion', isTieBreak: true },
    better_seed: { label: 'Tie-Break: Higher Tournament Seed', isTieBreak: true },
    opponent_no_show: { label: 'Advanced By Opponent No-Show', isTieBreak: false },
    no_show: { label: 'Decided By No-Show Rule', isTieBreak: false },
    double_no_show: { label: 'Tie-Break: Better Seed On Double No-Show', isTieBreak: true },
    bye: { label: 'Top Seed First-Round Bye', isTieBreak: false },
});

/**
 * Formats a server matchup decidedReason into player-readable copy and flags
 * whether the round was settled via a speed, completion, or seed tie-breaker.
 */
export function formatTieBreakReason(decidedReason) {
    const raw = typeof decidedReason === 'string' ? decidedReason.trim() : '';
    if (!raw) return null;
    const normalized = raw.toLowerCase().replace(/[\s-]+/g, '_');
    if (Object.prototype.hasOwnProperty.call(TIE_BREAK_REASON_LABELS, normalized)) {
        return TIE_BREAK_REASON_LABELS[normalized];
    }
    const readable = raw
        .replace(/[_-]+/g, ' ')
        .replace(/\s+/g, ' ')
        .split(' ')
        .map(word => (word ? `${word[0].toUpperCase()}${word.slice(1).toLowerCase()}` : ''))
        .join(' ');
    const isTieBreak = /time|speed|seed|earlier|completion|tie/i.test(normalized);
    return { label: readable, isTieBreak };
}

function tierPlaceLabel(finishTier, places) {
    if (finishTier === 1 && places === 1) return '1st Place';
    if (finishTier === 2 && places === 1) return '2nd Place';
    const endPlace = finishTier + Math.max(1, places) - 1;
    const ord = (n) => (n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`);
    return places > 1 ? `${ord(finishTier)} To ${ord(endPlace)}` : `${ord(finishTier)} Place`;
}

/**
 * Computes the exact Nightly Tournament payout ladder from the canonical
 * versioned rules registry (`src/lib/trivia/rules/index.mjs`), using the
 * same integer floor-split + remainder-to-champion algorithm as PostgreSQL.
 */
export function buildNightlyPayoutLadder(tournament) {
    if (!tournament || typeof tournament !== 'object') return null;
    const rulesVersion = getRulesVersion(tournament.rulesVersionId || 'tournament.nightly@2');
    const tiers = rulesVersion?.rules?.prizes?.tiers;
    if (!Array.isArray(tiers) || tiers.length === 0) return null;

    const basis = tournament.prizePoolBasis === 'projected' ? 'projected' : (tournament.prizePoolBasis || 'estimated');
    const rawPool = basis === 'projected' && Number(tournament.projectedPrizePool) > 0
        ? Number(tournament.projectedPrizePool)
        : Number(tournament.estimatedPrizePool);
    const pool = Number.isFinite(rawPool) && rawPool > 0 ? Math.floor(rawPool) : 0;
    if (pool <= 0) return null;

    const syntheticFinishers = [];
    for (const tier of tiers) {
        const count = Math.max(1, Number(tier.places) || 1);
        for (let idx = 0; idx < count; idx += 1) {
            syntheticFinishers.push({ userId: `tier_${tier.finish_tier}_${idx}`, finishTier: tier.finish_tier });
        }
    }
    const awards = tournamentPrizes(rulesVersion.rules, pool, syntheticFinishers);
    const amountByTier = new Map();
    for (const award of awards) {
        if (!amountByTier.has(award.finishTier)) {
            amountByTier.set(award.finishTier, award.amount);
        }
    }

    const paidPlaces = tiers.reduce((sum, tier) => sum + Math.max(1, Number(tier.places) || 1), 0);
    return {
        pool,
        basis,
        rulesVersionId: rulesVersion.id,
        paidPlaces,
        tiers: tiers.map((tier) => {
            const places = Math.max(1, Number(tier.places) || 1);
            const eachAmount = amountByTier.get(tier.finish_tier) || 0;
            const totalPct = Number(tier.bp || 0) / 100;
            const eachPct = totalPct / places;
            const pctLabel = Number.isInteger(eachPct) ? `${eachPct}%` : `${Number(eachPct.toFixed(2))}%`;
            return {
                finishTier: tier.finish_tier,
                label: tierPlaceLabel(tier.finish_tier, places),
                places,
                eachAmount,
                pctLabel,
            };
        }),
    };
}

/**
 * Computes a compact multi-round "Path To The Final" summary and active
 * remaining-field count for the player's current Nightly Tournament run.
 */
export function buildBracketPathSummary({ myRun, summary, tournament } = {}) {
    const totalRounds = Number(summary?.field?.rounds || tournament?.format?.rounds || 0);
    const bracketSize = Number(summary?.field?.bracketSize || tournament?.bracketCapacity || 0);
    const currentRound = Number(myRun?.current?.roundNumber || summary?.currentRound || 0);
    const history = Array.isArray(myRun?.history) ? myRun.history.filter(Boolean) : [];
    const inferredRounds = totalRounds > 0
        ? totalRounds
        : (bracketSize >= 2 ? Math.round(Math.log2(bracketSize)) : Math.max(currentRound, history.length));
    if (inferredRounds <= 0) return null;

    const historyByRound = new Map();
    for (const item of history) {
        const roundNo = Number(item.roundNumber);
        if (roundNo > 0) historyByRound.set(roundNo, item);
    }

    const rounds = [];
    for (let roundNo = 1; roundNo <= inferredRounds; roundNo += 1) {
        const hist = historyByRound.get(roundNo);
        let status = 'upcoming';
        if (hist) {
            status = hist.result === 'lost' ? 'lost' : hist.result === 'bye' ? 'bye' : 'won';
        } else if (myRun?.current && Number(myRun.current.roundNumber) === roundNo) {
            status = 'live';
        }
        rounds.push({ roundNumber: roundNo, label: `R${roundNo}`, status });
    }

    const state = String(tournament?.state || '').toLowerCase();
    let playersRemaining = null;
    if (state === 'settled') {
        playersRemaining = 1;
    } else if (bracketSize >= 2 && currentRound >= 1) {
        playersRemaining = Math.max(2, Math.round(bracketSize / (2 ** (currentRound - 1))));
    }

    return {
        totalRounds: inferredRounds,
        currentRound: currentRound || null,
        playersRemaining,
        rounds,
    };
}

/**
 * Formats a clean, one-tap copyable plain-text support receipt summary for a
 * settled Nightly Tournament (zero secrets or tokens).
 */
export function formatTournamentSupportReceipt({ tournament, receipt, myRun } = {}) {
    if (!receipt) return '';
    const lines = [
        'Smarter.Poker Nightly Trivia Receipt',
        `Event: ${tournament?.name || 'Nightly Trivia Tournament'} (${tournament?.localDate || 'Date Unavailable'})`,
        tournament?.tournamentId ? `Tournament ID: ${tournament.tournamentId}` : null,
        myRun?.entrant?.rank ? `Final Rank: #${exactDiamonds(myRun.entrant.rank)}` : null,
        receipt.entry ? `Entry: ${exactDiamonds(receipt.entry.amount)} Diamonds (${receipt.entry.fundingSource || 'standard'})` : null,
        receipt.entry?.reference ? `Entry Reference: ${receipt.entry.reference}` : null,
        receipt.entry?.journalId ? `Journal ID: ${receipt.entry.journalId}` : null,
        receipt.payout ? `Payout: ${exactDiamonds(receipt.payout.amount)} Diamonds (${receipt.payout.reference || 'ref pending'})` : null,
        receipt.refund ? `Refund: ${exactDiamonds(receipt.refund.amount)} Diamonds (${receipt.refund.reference || 'ref pending'})` : null,
        receipt.settlement?.state ? `Settlement Status: ${receipt.settlement.state}` : null,
        receipt.settlement?.settlementId ? `Settlement ID: ${receipt.settlement.settlementId}` : null,
        receipt.settlement?.idempotencyKey ? `Idempotency Key: ${receipt.settlement.idempotencyKey}` : null,
    ].filter(Boolean);
    return lines.join('\n');
}

/**
 * Splits a countdown into two-digit clock tiles for the live deck. Under one
 * hour the hours tile is dropped so the minutes and seconds stay large.
 */
export function clockParts(seconds) {
    if (!Number.isFinite(seconds)) {
        return {
            known: false,
            urgent: false,
            spoken: 'Awaiting Server Time',
            units: [
                { key: 'minutes', text: '--', caption: 'Min' },
                { key: 'seconds', text: '--', caption: 'Sec' },
            ],
        };
    }
    const whole = Math.max(0, Math.trunc(seconds));
    const days = Math.floor(whole / 86400);
    const hours = Math.floor((whole % 86400) / 3600);
    const minutes = Math.floor((whole % 3600) / 60);
    const secs = whole % 60;
    const two = (value) => String(value).padStart(2, '0');
    const units = [];
    if (days > 0) units.push({ key: 'days', text: two(days), caption: days === 1 ? 'Day' : 'Days' });
    if (days > 0 || hours > 0) units.push({ key: 'hours', text: two(hours), caption: 'Hr' });
    units.push({ key: 'minutes', text: two(minutes), caption: 'Min' });
    if (days === 0) units.push({ key: 'seconds', text: two(secs), caption: 'Sec' });
    return { known: true, urgent: whole <= 60, spoken: formatCountdown(whole), units };
}

/** Share of the server shot clock still remaining, clamped to 0..1. */
export function shotClockFraction(secondsLeft, totalSeconds) {
    const total = Number(totalSeconds);
    if (!Number.isFinite(secondsLeft) || !Number.isFinite(total) || total <= 0) return 1;
    return Math.min(1, Math.max(0, secondsLeft / total));
}

const DECK_STATUS = Object.freeze({
    'no-event': ['No Event', 'muted'],
    'not-open': ['Registration Opens Soon', 'blue'],
    open: ['Registration Open', 'green'],
    full: ['Field Full', 'blue'],
    closed: ['Registration Closed', 'blue'],
    entered: ['You Are Entered', 'green'],
    countdown: ['Round Countdown', 'blue'],
    play: ['Your Round Is Live', 'green'],
    playing: ['Playing', 'green'],
    waiting: ['Waiting On Result', 'blue'],
    advance: ['You Advanced', 'green'],
    eliminated: ['Eliminated', 'red'],
    champion: ['Champion', 'green'],
    cancelled: ['Cancelled', 'red'],
    refund: ['Refund Pending', 'red'],
    refunded: ['Refunded', 'green'],
    settling: ['Settling', 'blue'],
    settled: ['Complete', 'blue'],
    paid: ['Paid', 'green'],
});

/**
 * The bracket's own round clock for a viewer with no seat this round
 * (spectator, late arrival, eliminated player). The summary DTO carries
 * `currentRound` and `rounds[]` with each round's server `opensAt` and
 * `deadlineAt`; there is no top-level round deadline field.
 */
export function liveRoundClock(summary, nowMs) {
    const rounds = Array.isArray(summary?.rounds) ? summary.rounds : [];
    const number = Number(summary?.currentRound) || null;
    const round = rounds.find(r => Number(r?.roundNumber) === number && r?.status === 'open')
        || rounds.find(r => r?.status === 'open')
        || null;
    if (round) {
        const left = secondsUntil(round.deadlineAt, nowMs);
        if (left !== null && left > 0) {
            return { seconds: left, label: `Round ${exactDiamonds(round.roundNumber)} Closes In`, tone: 'blue' };
        }
    }
    const upcoming = rounds
        .filter(r => r?.status === 'pending' && secondsUntil(r.opensAt, nowMs) > 0)
        .sort((a, b) => Number(a.roundNumber) - Number(b.roundNumber))[0];
    if (upcoming) {
        return { seconds: secondsUntil(upcoming.opensAt, nowMs), label: `Round ${exactDiamonds(upcoming.roundNumber)} Starts In`, tone: 'blue' };
    }
    return null;
}

/**
 * The event's own date in Chicago, for a finished or cancelled event
 * ("Thu, Dec 3"). Never a raw ISO date.
 */
export function deckEventDate(tournament) {
    const at = asTime(tournament?.startsAt);
    if (at === null) return eventClockLabel(tournament);
    return new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/Chicago', weekday: 'short', month: 'short', day: 'numeric',
    }).format(new Date(at));
}

/**
 * One-screen summary of the event for the live deck: which clock is running,
 * the three figures that matter, and the single next action. Every value is
 * read from the server DTOs; nothing here decides a result or a price.
 */
export function buildLiveDeckModel({ tournament, summary = null, myRun = null, receipt = null, viewState, nowMs, signedIn = false } = {}) {
    if (!tournament) return null;
    const state = viewState || tournamentViewState({ tournament, myRun, receipt, nowMs });
    const [statusLabel, tone] = DECK_STATUS[state] || ['Scheduled', 'blue'];
    const current = myRun?.current || null;
    const roundNumber = Number(current?.roundNumber) || Number(summary?.currentRound) || null;
    const startsIn = secondsUntil(tournament.startsAt, nowMs);
    const preStart = ['scheduled', 'registration', 'held'].includes(tournament.state);
    const live = ['live', 'settling'].includes(tournament.state);

    let clock = null;
    if (current?.phase === 'playing' && current.deadlineAt) {
        const left = secondsUntil(current.deadlineAt, nowMs);
        clock = { seconds: left, label: `Round ${exactDiamonds(roundNumber || 1)} Closes In`, tone: left !== null && left <= 30 ? 'red' : 'green' };
    } else if (current?.phase === 'countdown' && current.opensAt) {
        clock = { seconds: secondsUntil(current.opensAt, nowMs), label: `Round ${exactDiamonds(roundNumber || 1)} Starts In`, tone: 'blue' };
    } else if (preStart && startsIn !== null && startsIn > 0) {
        clock = { seconds: startsIn, label: 'Starts In', tone: 'blue' };
    } else if (live) {
        clock = liveRoundClock(summary, nowMs);
    }

    const headline = state === 'champion' || state === 'paid'
        ? (Number(receipt?.payout?.amount) > 0 ? `${exactDiamonds(receipt.payout.amount)} Diamonds Won` : statusLabel)
        : live ? `Round ${exactDiamonds(roundNumber || 1)} In Progress` : statusLabel;

    const players = (Number(tournament.humansEntered) || 0) + (Number(tournament.horsesEntered) || 0);
    // A cancelled event never paid a pool and never seeded a bracket: show what
    // happened to the player's entry instead of figures that no longer apply.
    const cancelled = tournament.state === 'cancelled';
    const pool = cancelled ? null : prizePoolRows(tournament)[0];
    const viewerEntered = Boolean(myRun?.entered || tournament.viewer?.entered);
    const stats = [
        pool ? { label: pool.label, value: pool.value.replace(/ Diamonds$/, ''), ink: 'green' } : null,
        { label: 'Players', value: `${exactDiamonds(players)} / ${exactDiamonds(tournament.bracketCapacity)}` },
        cancelled
            ? { label: 'Your Entry', value: !viewerEntered ? 'None' : state === 'refunded' ? 'Refunded' : 'Refund Pending', ink: state === 'refunded' ? 'green' : viewerEntered ? 'red' : undefined }
            : myRun?.entered && myRun.entrant?.seed
                ? { label: 'Your Seed', value: `#${exactDiamonds(myRun.entrant.seed)}`, ink: 'blue' }
                : { label: 'Entry', value: viewerEntersFree(tournament) ? 'Free' : exactDiamonds(tournament.entryFee), ink: viewerEntersFree(tournament) ? 'green' : undefined },
    ].filter(Boolean);

    let cta = null;
    const action = registrationAction(tournament, myRun, nowMs);
    const slotDayWord = eventDayWord(instanceWithInferredLocalTime(tournament));
    if (current?.phase === 'playing') {
        cta = { kind: 'play', label: `Play Round ${exactDiamonds(roundNumber || 1)} Now`, busyLabel: 'Opening Your Questions' };
    } else if (action?.kind === 'enter') {
        cta = signedIn
            ? { kind: 'enter', label: action.free ? `Enter Free ${slotDayWord}` : `Enter For ${exactDiamonds(tournament.entryFee)} Diamonds`, busyLabel: 'Entering' }
            : { kind: 'sign-in', label: 'Sign In To Enter' };
    }

    const note = state === 'entered'
        ? `Stay On This Page. Round 1 Opens Automatically At ${eventClockLabel(tournament)}.`
        : state === 'advance'
            ? 'Your Next Round Opens Automatically On This Page.'
            : state === 'waiting'
                ? 'Your Answers Are In. Waiting For Your Opponent To Finish.'
                : state === 'open' && tournament.viewer?.firstNightlyFree === true
                    ? 'Your First Nightly Is Free. Any Prize You Win Is Yours.'
                    : state === 'open' && tournament.viewer?.seatTicket === true
                        ? 'Your Daily Score Earned You A Free Seat. Any Prize You Win Is Yours.'
                    : state === 'eliminated'
                        ? 'Your Run Is Over. Watch The Bracket Play Out Below.'
                        : null;

    return {
        state,
        statusLabel,
        tone,
        live,
        whenLabel: preStart ? eventClockLabel(tournament) : live ? 'Live Now' : deckEventDate(tournament),
        clock,
        headline,
        note,
        stats,
        cta,
    };
}

/**
 * End-of-round recap in the shape of a finished-session summary. `recap` is
 * the server-derived round result from buildPostRoundRecap; this only arranges
 * it for display and never grades anything.
 */
export function buildRoundRecapModel({ recap, myRun = null } = {}) {
    if (!recap) return null;
    const hasScores = recap.myCorrect !== null && recap.opponentCorrect !== null;
    const answered = recap.myAnswered ?? 0;
    const questionCount = Math.max(1, answered, recap.myCorrect ?? 0, recap.opponentCorrect ?? 0, 10);
    const myCorrect = recap.myCorrect ?? 0;
    const myMissed = Math.max(0, questionCount - myCorrect);
    const pips = recap.myCorrect === null || recap.result === 'bye'
        ? []
        : [
            ...Array.from({ length: Math.min(myCorrect, questionCount) }, () => 'correct'),
            ...Array.from({ length: myMissed }, () => 'missed'),
        ];
    const tieBreak = formatTieBreakReason(recap.decidedReason);
    const accuracy = recap.myCorrect === null ? null : Math.round((myCorrect / questionCount) * 100);
    const stats = [
        accuracy !== null && recap.result !== 'bye' ? { label: 'Accuracy', value: `${accuracy}%`, ink: accuracy >= 70 ? 'green' : undefined } : null,
        {
            label: 'Rounds Cleared',
            value: recap.totalRounds > 0 ? `${exactDiamonds(recap.roundsWon)} Of ${exactDiamonds(recap.totalRounds)}` : exactDiamonds(recap.roundsWon),
            ink: 'blue',
        },
        tieBreak && !tieBreak.isTieBreak ? { label: 'Decision', value: tieBreak.label.replace(/^Decided By /, '') } : null,
        recap.payout > 0 ? { label: 'Payout', value: `${exactDiamonds(recap.payout)} Diamonds`, ink: 'green' } : null,
    ].filter(Boolean);
    const won = recap.result === 'won' || recap.result === 'bye';
    const current = myRun?.current || null;
    const nextRoundNumber = won ? (Number(current?.roundNumber) || recap.nextRoundNumber || null) : null;
    const nextOpensAt = won && current?.phase === 'countdown' ? current.opensAt || null : null;
    const nextLabel = recap.result === 'lost'
        ? 'Your Run Ends Here. The Bracket Plays On.'
        : myRun?.entrant?.status === 'champion'
            ? 'You Won The Bracket.'
            : current?.phase === 'playing'
                ? `Round ${exactDiamonds(nextRoundNumber || recap.roundNumber + 1)} Is Live Now.`
                : 'Your Next Round Opens Automatically On This Page.';
    return {
        key: `${recap.matchupId || 'round'}:${recap.roundNumber}:${recap.result}`,
        roundNumber: recap.roundNumber,
        result: recap.result,
        resultLabel: recap.resultLabel,
        resultInk: recap.resultInk,
        badge: recap.result === 'lost' ? '✕' : '✓',
        opponentName: recap.opponentName,
        hasScores,
        myCorrect,
        myMissed,
        opponentCorrect: recap.opponentCorrect ?? 0,
        questionCount,
        pips,
        stats,
        tieBreakLabel: tieBreak?.isTieBreak ? tieBreak.label : null,
        nextRoundNumber,
        nextOpensAt,
        nextLabel,
        sessionId: recap.sessionId || null,
    };
}

/**
 * The next public nightly a late arrival can still enter: the earliest instance
 * that starts after the given one and is still scheduled or in registration.
 */
export function nextNightlyAfter(instances, { tournamentId = null, startsAt = null } = {}) {
    const after = asTime(startsAt);
    const next = (Array.isArray(instances) ? instances : [])
        .filter(item => item
            && item.scheduleKind === 'public_nightly'
            && item.tournamentId !== tournamentId
            && ['scheduled', 'registration'].includes(item.state)
            && asTime(item.startsAt) !== null
            && (after === null || asTime(item.startsAt) > after))
        .sort((a, b) => asTime(a.startsAt) - asTime(b.startsAt))[0];
    if (!next) return null;
    const date = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/Chicago', weekday: 'long', month: 'short', day: 'numeric',
    }).format(new Date(next.startsAt));
    const enriched = instanceWithInferredLocalTime(next);
    const clock = eventClockLabel(enriched);
    return {
        tournamentId: next.tournamentId,
        startsAt: next.startsAt,
        localStartTime: enriched.localStartTime || '20:00',
        slotName: eventSlotName(enriched),
        clockLabel: clock,
        reminderClockLabel: eventReminderClockLabel(enriched),
        state: next.state,
        registrationOpen: next.state === 'registration',
        label: `${date} At ${clock}`,
    };
}

/**
 * You-versus-opponent race for the question screen, by questions ANSWERED
 * only. A correct count never enters this while the round is open.
 */
export function buildRaceBarModel({ session, pulse } = {}) {
    if (!pulse) return null;
    const progress = sessionProgress(session);
    const total = Math.max(1, Number(pulse.questionCount) || progress.total || 10);
    const mine = Math.min(total, Math.max(0, Number(progress.complete) || 0));
    const theirs = Math.min(total, Math.max(0, Number(pulse.answered) || 0));
    const pct = (value) => Math.min(100, Math.round((value / total) * 100));
    const lead = mine > theirs ? 'you' : theirs > mine ? 'opponent' : 'level';
    const statusLabel = pulse.seatState === 'finished'
        ? 'Opponent Finished The Round'
        : pulse.seatState === 'no_show'
            ? 'Opponent Has Not Shown'
            : lead === 'you'
                ? `You Lead By ${exactDiamonds(mine - theirs)}`
                : lead === 'opponent'
                    ? `Opponent Leads By ${exactDiamonds(theirs - mine)}`
                    : 'Level On Questions Answered';
    return {
        total,
        lead,
        statusLabel,
        opponentState: pulse.seatState,
        lanes: [
            { key: 'you', name: 'You', answered: mine, pct: pct(mine) },
            { key: 'opponent', name: pulse.opponentName || 'Opponent', answered: theirs, pct: pct(theirs) },
        ],
    };
}

/**
 * Round-start splash from the server's own `opensAt`: 3, 2, 1 inside the last
 * three seconds of the countdown, then "Go" until the first question arrives
 * (at most four seconds). Purely a display of the existing countdown window.
 */
export function roundStartSplash({ current, nowMs, hasQuestion = false } = {}) {
    if (!current || hasQuestion || !Number.isFinite(nowMs)) return null;
    const opensMs = asTime(current.opensAt);
    if (opensMs === null) return null;
    const round = exactDiamonds(Number(current.roundNumber) || 1);
    const msLeft = opensMs - nowMs;
    if (current.phase === 'countdown' && msLeft > 0 && msLeft <= 3000) {
        return { kind: 'count', label: `Round ${round} Starts In`, big: String(Math.ceil(msLeft / 1000)) };
    }
    if ((current.phase === 'countdown' || current.phase === 'playing') && msLeft <= 0 && msLeft > -4000
        && !(Number(current.seat?.answered) > 0)) {
        return { kind: 'go', label: `Round ${round}`, big: 'Go' };
    }
    return null;
}

const PLACE_ORDINAL = (n) => (n % 100 >= 11 && n % 100 <= 13 ? `${n}th` : n % 10 === 1 ? `${n}st` : n % 10 === 2 ? `${n}nd` : n % 10 === 3 ? `${n}rd` : `${n}th`);

/**
 * Champion or paid-place finish. The diamond figure is the settlement receipt's
 * payout and nothing else; with no receipt a champion is still celebrated but
 * no amount is shown.
 */
export function buildCelebrationModel({ tournament, myRun, receipt, viewState } = {}) {
    if (!tournament || !myRun?.entered) return null;
    const champion = myRun.entrant?.status === 'champion' || viewState === 'champion';
    const amount = Number(receipt?.payout?.amount) > 0 ? Math.trunc(Number(receipt.payout.amount)) : 0;
    if (!champion && amount <= 0) return null;
    const rank = Number(receipt?.payout?.rank || myRun.entrant?.finalRank || myRun.entrant?.rank) || (champion ? 1 : null);
    const history = Array.isArray(myRun.history) ? myRun.history : [];
    const roundsWon = history.filter(row => row?.result === 'won' || row?.result === 'bye').length;
    return {
        kind: champion ? 'champion' : 'paid',
        key: `${tournament.tournamentId}:${champion ? 'champion' : 'paid'}`,
        eyebrow: nightlyDisplayName(tournament.name),
        title: champion ? 'Champion' : rank ? `${PLACE_ORDINAL(rank)} Place` : 'In The Money',
        amount,
        stats: [
            rank ? { label: 'Finish', value: PLACE_ORDINAL(rank), ink: 'green' } : null,
            { label: 'Rounds Won', value: exactDiamonds(roundsWon), ink: 'blue' },
            { label: 'Field', value: exactDiamonds((Number(tournament.humansEntered) || 0) + (Number(tournament.horsesEntered) || 0)) },
        ].filter(Boolean),
    };
}

const KNOCKED_OUT_VIEW_STATES = Object.freeze(['eliminated', 'paid', 'settled']);
// Never 'entered' or 'countdown': an entered player who leaves for a 1v1 while
// their round is about to open becomes a no-show (2026-12-06 audit).
const PVP_SHORTCUT_VIEW_STATES = Object.freeze(['not-open', 'open', 'full', 'closed']);

function chicagoDayIndex(ms) {
    if (!Number.isFinite(ms)) return null;
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(new Date(ms));
    const pick = (type) => Number(parts.find(part => part.type === type)?.value);
    const utc = Date.UTC(pick('year'), pick('month') - 1, pick('day'));
    return Number.isFinite(utc) ? Math.round(utc / 86_400_000) : null;
}

/**
 * "Tonight", "Tomorrow" or the weekday of the next event, measured on the
 * Chicago calendar from the server-anchored clock, so a player knocked out
 * at 8:40 PM CT is offered tomorrow and a player reading last night's
 * settled bracket at noon is offered tonight.
 */
export function nextNightlyDayWord(startsAt, nowMs) {
    const startMs = asTime(startsAt);
    const eventDay = chicagoDayIndex(startMs);
    const today = chicagoDayIndex(nowMs);
    if (eventDay === null || today === null) return null;
    const diff = eventDay - today;
    if (diff === 0) {
        const hm = chicagoHourMinute(startMs);
        return hm && hm.hour < 17 ? 'Today' : 'Tonight';
    }
    if (diff === 1) return 'Tomorrow';
    return new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', weekday: 'long' }).format(new Date(startMs));
}

/**
 * What an entrant whose run is over (knocked out, paid or settled) is offered
 * next. Null for anyone still in the bracket, anyone not entered, and anyone
 * signed out. The next event comes from the schedule the page already read;
 * nothing here creates or invents an event.
 */
export function knockedOutNextSteps({ viewState, myRun, tournament, instances, nowMs } = {}) {
    if (!myRun?.entered || !KNOCKED_OUT_VIEW_STATES.includes(viewState)) return null;
    const current = tournament?.tournamentId || null;
    const next = nextNightlyAfter(instances, { tournamentId: current, startsAt: tournament?.startsAt || null });
    const nextInstance = next
        ? (Array.isArray(instances) ? instances : []).find(item => item?.tournamentId === next.tournamentId) || null
        : null;
    const dayWord = next ? nextNightlyDayWord(next.startsAt, nowMs) : null;
    const remindLabel = dayWord ? `Remind Me ${dayWord}` : null;
    const following = ['live', 'settling'].includes(tournament?.state);
    return {
        eliminated: myRun?.entrant?.status === 'eliminated',
        next: next ? {
            tournamentId: next.tournamentId,
            startsAt: next.startsAt,
            label: next.label,
            dayWord,
            slotName: next.slotName,
            clockLabel: next.clockLabel,
            reminderClockLabel: next.reminderClockLabel,
            registrationOpen: nextInstance?.state === 'registration' || next.registrationOpen === true,
            entered: nextInstance?.viewer?.entered === true,
        } : null,
        remindLabel: remindLabel || 'Remind Me Next Nightly',
        remindOnLabel: dayWord ? `Reminder Set For ${dayWord}` : 'Reminder Set',
        followLabel: following ? 'Follow The Bracket Live' : 'View The Final Bracket',
        following,
    };
}

/** The "Play A 1v1 Now" shortcut shows only to a player with no entry waiting on or watching a Nightly. */
export function nightlyPvpShortcutVisible(viewState) {
    return PVP_SHORTCUT_VIEW_STATES.includes(viewState);
}
