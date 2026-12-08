import { getTrainingSpotForCategory, TRAINING_SPOT_MAP } from '../../../lib/trivia/trainingSpotMap.mjs';
import { NO_REPEAT_WINDOW_DAYS } from '../../../lib/trivia/noRepeatPolicy.mjs';
import { opponentDisplayName } from '../../../lib/trivia/opponentLabel.mjs';

const ACTIVE_PVP_STATES = new Set(['searching', 'dealing', 'playing', 'waiting', 'settling']);
const POLLED_PVP_STATES = new Set(['searching', 'dealing', 'playing', 'waiting', 'settling']);
const PVP_QUESTION_STATES = new Set(['unanswered', 'answered', 'timeout', 'locked']);
const PVP_CONSUMED_QUESTION_STATES = new Set(['answered', 'timeout']);

const isIntegerAtLeast = (value, minimum = 0) => Number.isInteger(value) && value >= minimum;

export function createPvpClientNonce() {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
    const bytes = new Uint8Array(16);
    if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
    else for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Fail closed when the pre-commit quote is incomplete. The browser never
 * fills in missing economics because the active rules version owns them.
 */
export function isAuthoritativePvpQuote(value) {
    if (!value || value.success !== true || value.engine !== 'pvp-v2') return false;
    if (!Number.isFinite(Date.parse(value.serverNow))) return false;
    if (!isIntegerAtLeast(value.balance)) return false;
    if (typeof value.rulesVersion !== 'string'
        || !/^pvp\.standard@[1-9][0-9]*$/.test(value.rulesVersion)) return false;
    if (typeof value.joinsEnabled !== 'boolean'
        || typeof value.horseFallbackEnabled !== 'boolean') return false;
    if (!isIntegerAtLeast(value.questionCount, 1)) return false;
    if (value.humanFirst !== true || !['House Player', 'Smarter Horse'].includes(value.horseLabel)) return false;
    if (value.cancellation !== 'search_only_before_match' || value.tie !== 'stake_refund') return false;
    if (!isIntegerAtLeast(value.horseWaitSeconds?.min, 1)
        || !isIntegerAtLeast(value.horseWaitSeconds?.max, value.horseWaitSeconds.min)) return false;
    if (!Array.isArray(value.stakes) || value.stakes.length === 0) return false;
    const seen = new Set();
    for (const quote of value.stakes) {
        if (!isIntegerAtLeast(quote?.stake, 1)
            || !isIntegerAtLeast(quote?.pot, 0)
            || !isIntegerAtLeast(quote?.rake, 0)
            || !isIntegerAtLeast(quote?.possibleReturn, 0)
            || !Number.isInteger(quote?.netWin)
            || seen.has(quote.stake)) return false;
        seen.add(quote.stake);
    }
    return true;
}

export function defaultPvpStake(quote) {
    if (!isAuthoritativePvpQuote(quote)) return null;
    return (quote.stakes.find((entry) => entry.stake <= quote.balance) || quote.stakes[0]).stake;
}

/**
 * Owns quote-response ordering independently from match/status DTO ordering.
 * Multiple legitimate callers can request fresh entry terms at once (boot,
 * terminal-state recovery, or a stale-rules recovery). Only the newest quote
 * request may adopt success, failure, or loading completion.
 */
export function createPvpQuoteAuthority() {
    let sequence = 0;
    return Object.freeze({
        begin() {
            sequence += 1;
            return sequence;
        },
        isCurrent(requestSequence) {
            return Number.isInteger(requestSequence) && requestSequence === sequence;
        },
        invalidate() {
            sequence += 1;
        },
    });
}

export function pvpStakeKeyboardTarget(stakes, balance, currentStake, key) {
    const affordable = (Array.isArray(stakes) ? stakes : [])
        .filter((entry) => isIntegerAtLeast(entry?.stake, 1) && entry.stake <= balance);
    if (affordable.length === 0) return null;

    const currentIndex = affordable.findIndex((entry) => entry.stake === currentStake);
    const safeIndex = currentIndex >= 0 ? currentIndex : 0;
    let nextIndex = safeIndex;
    if (key === 'Home') nextIndex = 0;
    else if (key === 'End') nextIndex = affordable.length - 1;
    else if (key === 'ArrowRight' || key === 'ArrowDown') nextIndex = (safeIndex + 1) % affordable.length;
    else if (key === 'ArrowLeft' || key === 'ArrowUp') nextIndex = (safeIndex - 1 + affordable.length) % affordable.length;
    else return null;
    return affordable[nextIndex].stake;
}

/**
 * Owns the client-side ordering boundary for authoritative PvP DTOs. A write
 * begins a new generation and aborts any read it supersedes. Reads are also
 * sequenced against each other, so a transport that ignores abort still
 * cannot commit an older response. reset() is the account-remount boundary.
 */
export function createPvpDtoAuthority() {
    let generation = 0;
    let readSequence = 0;
    let activeActionGeneration = null;
    let activeRead = null;

    const abortActiveRead = () => {
        if (!activeRead) return;
        activeRead.detach();
        activeRead.controller.abort();
        activeRead = null;
    };

    const reset = () => {
        generation += 1;
        activeActionGeneration = null;
        abortActiveRead();
        return generation;
    };

    const beginAction = () => {
        generation += 1;
        activeActionGeneration = generation;
        abortActiveRead();
        return generation;
    };

    const isActionCurrent = (actionGeneration) => (
        Number.isInteger(actionGeneration)
        && generation === actionGeneration
        && activeActionGeneration === actionGeneration
    );

    const finishAction = (actionGeneration) => {
        if (!isActionCurrent(actionGeneration)) return false;
        activeActionGeneration = null;
        return true;
    };

    const beginRead = ({ actionGeneration = null, signal = null } = {}) => {
        if (actionGeneration == null) {
            if (activeActionGeneration != null) return null;
        } else if (!isActionCurrent(actionGeneration)) {
            return null;
        }

        abortActiveRead();
        readSequence += 1;
        const controller = new AbortController();
        const abortFromParent = () => controller.abort();
        if (signal?.aborted) controller.abort();
        else signal?.addEventListener?.('abort', abortFromParent, { once: true });

        const lease = {
            generation,
            sequence: readSequence,
            actionGeneration,
            controller,
            signal: controller.signal,
            detach: () => signal?.removeEventListener?.('abort', abortFromParent),
        };
        activeRead = lease;
        return lease;
    };

    const canAdoptRead = (lease) => (
        Boolean(lease)
        && activeRead === lease
        && !lease.signal.aborted
        && generation === lease.generation
        && readSequence === lease.sequence
        && (lease.actionGeneration == null
            ? activeActionGeneration == null
            : isActionCurrent(lease.actionGeneration))
    );

    const finishRead = (lease) => {
        if (!lease) return;
        lease.detach();
        if (activeRead === lease) activeRead = null;
    };

    return {
        reset,
        beginAction,
        isActionCurrent,
        finishAction,
        beginRead,
        canAdoptRead,
        finishRead,
    };
}

export function pvpServerAnchor(serverNow, receivedAt = Date.now()) {
    const serverNowMs = Date.parse(serverNow);
    if (!Number.isFinite(serverNowMs) || !Number.isFinite(receivedAt)) return null;
    return { serverNowMs, receivedAt };
}

export function estimatedPvpServerNow(anchor, clientNow = Date.now()) {
    if (!anchor || !Number.isFinite(anchor.serverNowMs) || !Number.isFinite(anchor.receivedAt)) return null;
    return anchor.serverNowMs + Math.max(0, clientNow - anchor.receivedAt);
}

export function pvpSecondsUntil(isoTime, anchor, clientNow = Date.now()) {
    const target = Date.parse(isoTime);
    const now = estimatedPvpServerNow(anchor, clientNow);
    if (!Number.isFinite(target) || !Number.isFinite(now)) return null;
    return Math.max(0, Math.ceil((target - now) / 1000));
}

export function formatPvpDuration(totalSeconds) {
    if (!Number.isFinite(totalSeconds)) return 'Awaiting Server Time';
    const safe = Math.max(0, Math.floor(totalSeconds));
    const minutes = Math.floor(safe / 60);
    const seconds = safe % 60;
    return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function pvpPollDelay(dto) {
    if (!dto || !POLLED_PVP_STATES.has(dto.state)) return null;
    const requested = Number(dto.pollAfterMs);
    if (Number.isFinite(requested)) return Math.max(500, Math.min(10_000, Math.floor(requested)));
    const heartbeatMs = Number(dto.heartbeatSeconds) * 1000;
    if (Number.isFinite(heartbeatMs) && heartbeatMs > 0) {
        return Math.max(500, Math.min(10_000, Math.floor(heartbeatMs)));
    }
    return 2_000;
}

/**
 * Effective client poll interval for PvP matchmaking and active matches.
 *
 * Critical invariant: while `state === 'searching'`, House Player fallback at
 * `horseEligibleAt` (15..30s) is triggered by the client's heartbeat poll and
 * keeps the server presence lease alive. Realtime must NEVER throttle searching
 * polls, and when `horseEligibleAt` is approaching we aim directly at it so a
 * solo human matches a House Player on-time (<= 30s) without overshooting.
 */
export function effectivePvpPollDelay(dto, {
    realtimeConnected = false,
    realtimePollMs = null,
    serverClockAnchor = null,
    nowMs = Date.now(),
} = {}) {
    const baseDelay = pvpPollDelay(dto);
    if (baseDelay == null) return null;

    if (dto.state === 'searching') {
        const heartbeatMs = Number(dto.heartbeatSeconds) * 1000;
        const safeCap = Number.isFinite(heartbeatMs) && heartbeatMs > 0
            ? Math.min(baseDelay, Math.max(500, Math.floor(heartbeatMs)))
            : baseDelay;

        if (dto.ticket?.horseFallbackEnabled === true && dto.ticket?.horseEligibleAt) {
            const eligibleMs = Date.parse(dto.ticket.horseEligibleAt);
            const serverNow = estimatedPvpServerNow(serverClockAnchor, nowMs);
            const currentMs = Number.isFinite(serverNow) ? serverNow : nowMs;
            if (Number.isFinite(eligibleMs) && Number.isFinite(currentMs)) {
                const untilEligible = eligibleMs - currentMs;
                if (untilEligible <= 0) return 250;
                if (untilEligible < safeCap) {
                    return Math.max(250, Math.min(safeCap, Math.ceil(untilEligible) + 50));
                }
            }
        }
        return safeCap;
    }

    if (realtimeConnected && Number.isFinite(realtimePollMs) && realtimePollMs >= baseDelay) {
        return Math.min(10_000, Math.floor(realtimePollMs));
    }
    return baseDelay;
}

export function isActivePvpState(state) {
    return ACTIVE_PVP_STATES.has(state);
}

function invalidPvpSessionProgress(error, questions = []) {
    return {
        valid: false,
        error,
        questions,
        completedCount: 0,
        currentIndex: -1,
        currentPosition: null,
        complete: false,
        blocked: false,
    };
}

/**
 * Resume from the question rows owned by the grading session, never from the
 * matchmaking summary's eventually consistent answered count. Position is the
 * stable ordering key and state determines which question may be shown next.
 */
export function derivePvpSessionProgress(value) {
    if (!Array.isArray(value) || value.length === 0) {
        return invalidPvpSessionProgress('session_questions_invalid');
    }

    const ordered = [];
    const positions = new Set();
    for (const raw of value) {
        if (!raw || typeof raw !== 'object') {
            return invalidPvpSessionProgress('session_questions_invalid');
        }
        const position = Number(raw.position);
        if (!isIntegerAtLeast(position, 1) || positions.has(position)) {
            return invalidPvpSessionProgress('session_question_position_invalid');
        }
        if (typeof raw.state !== 'string' || !PVP_QUESTION_STATES.has(raw.state)) {
            return invalidPvpSessionProgress('session_question_state_invalid');
        }
        const state = raw.state;
        if (state !== 'locked'
            && (typeof raw.id !== 'string' || !Array.isArray(raw.options) || raw.options.length < 2)) {
            return invalidPvpSessionProgress('session_questions_invalid');
        }
        positions.add(position);
        ordered.push({ ...raw, position, state });
    }

    ordered.sort((left, right) => left.position - right.position);
    if (ordered.some((question, index) => question.position !== index + 1)) {
        return invalidPvpSessionProgress('session_question_position_invalid', ordered);
    }

    const completedCount = ordered.reduce(
        (count, question) => count + (PVP_CONSUMED_QUESTION_STATES.has(question.state) ? 1 : 0),
        0,
    );
    const nextIndex = ordered.findIndex((question) => !PVP_CONSUMED_QUESTION_STATES.has(question.state));
    const complete = nextIndex === -1;
    const blocked = !complete && ordered[nextIndex].state !== 'unanswered';

    return {
        valid: true,
        error: null,
        questions: ordered,
        completedCount,
        currentIndex: blocked || complete ? -1 : nextIndex,
        currentPosition: complete ? null : ordered[nextIndex].position,
        complete,
        blocked,
    };
}

/**
 * Apply the answer the server says is stored. A repeated request can return a
 * different storedDisplayIndex than the option just tapped because the first
 * answer wins. Painting the attempted option would misrepresent durable state.
 */
export function applyPvpAnswerReceipt(questions, questionId, receipt) {
    const progress = derivePvpSessionProgress(questions);
    if (!progress.valid) return { ok: false, error: progress.error };

    const questionIndex = progress.questions.findIndex((question) => question.id === questionId);
    const question = progress.questions[questionIndex];
    const storedDisplayIndex = Number(receipt?.storedDisplayIndex);
    if (!question
        || receipt?.success !== true
        || receipt?.recorded !== true
        || typeof receipt?.fresh !== 'boolean'
        || receipt?.questionId !== questionId
        || !Number.isInteger(storedDisplayIndex)
        || storedDisplayIndex < 0
        || storedDisplayIndex >= question.options.length) {
        return { ok: false, error: 'session_answer_receipt_invalid' };
    }
    if (receipt.position != null && Number(receipt.position) !== question.position) {
        return { ok: false, error: 'session_answer_receipt_invalid' };
    }

    const updated = progress.questions.map((entry, index) => (
        index === questionIndex
            ? { ...entry, state: 'answered', storedDisplayIndex }
            : entry
    ));
    const next = derivePvpSessionProgress(updated);
    if (!next.valid) return { ok: false, error: next.error };

    return {
        ok: true,
        fresh: receipt.fresh,
        storedDisplayIndex,
        ...next,
    };
}

/**
 * session-start refuses a match with no_questions_available when it cannot
 * build or serve a full shared roster of questions the players have not seen
 * inside the no-repeat window. It is not a connection problem.
 */
export const PVP_NO_QUESTIONS_MESSAGE =
    `There Are Not Enough Fresh Questions For This Match Right Now. Questions Never Repeat Within ${NO_REPEAT_WINDOW_DAYS} Days. Try Again Shortly While New Questions Are Added.`;

export function pvpErrorCopy(error) {
    const code = error?.payload?.error || error?.message || 'pvp_unavailable';
    switch (code) {
        case 'authentication_required':
            return 'Your Sign In Expired. Sign In Again Before Continuing.';
        case 'insufficient_diamonds':
            return 'Your Current Diamond Balance Cannot Cover This Stake.';
        case 'no_questions_available':
            return PVP_NO_QUESTIONS_MESSAGE;
        case 'pvp_joins_paused':
            return 'New Head To Head Entries Are Paused. An Existing Match Can Still Be Resumed.';
        case 'rules_unavailable':
            return 'The Current Server Rules Could Not Be Verified. No Entry Was Created.';
        case 'legacy_ticket_present':
            return 'An Older Search Is Still Open. The Server Refused A Second Entry.';
        case 'ticket_not_found':
            return 'That Search Is No Longer Active. Restore Your Latest Server State.';
        case 'match_not_found':
        case 'not_your_match':
            return 'The Server Could Not Restore This Match For Your Account.';
        case 'session_expired':
        case 'answer_late':
            return 'The Match Deadline Has Passed. The Server Is Confirming The Result.';
        case 'contract_mismatch':
            return 'The Match Contract Changed Or Could Not Be Verified. Your Stored Match State Was Not Replaced.';
        case 'position_out_of_order':
        case 'question_not_open':
            return 'That Answer Position Is Already Closed. Restore The Latest Match Position.';
        case 'session_questions_invalid':
        case 'session_question_position_invalid':
        case 'session_question_state_invalid':
            return 'The Server Returned An Invalid Question Position. No Answer Was Changed.';
        case 'session_answer_receipt_invalid':
            return 'The Server Did Not Confirm Which Answer Was Stored. Restore The Latest Match Position.';
        case 'pvp_temporarily_unavailable':
            return 'Head To Head Is Temporarily Unavailable. No New Entry Was Created.';
        case 'invalid_pvp_quote':
            return 'The Server Did Not Return A Complete Entry Quote. Joining Is Disabled.';
        default:
            return 'The Live Match Service Could Not Confirm This Request. Your Last Confirmed Server State Is Still Shown.';
    }
}

export function pvpOutcomeLabel(result) {
    switch (result?.outcome) {
        case 'win': return 'Victory';
        case 'loss': return 'Defeat';
        case 'tie': return 'Tie';
        case 'refund': return 'Stake Refunded';
        case 'void': return 'Match Voided';
        default: return 'Result Recorded';
    }
}

export function pvpOutcomeInk(result) {
    switch (result?.outcome) {
        case 'win': return 'green';
        case 'loss': return 'red';
        case 'tie': case 'refund': case 'void': return 'blue';
        default: return 'silver';
    }
}

export function pvpDecisionSummary(result) {
    if (!result || typeof result !== 'object') {
        return 'The Server Recorded The Final Match Decision.';
    }
    if (result.forfeit) {
        if (result.outcome === 'win') {
            return 'Opponent Forfeited Before Finishing. The Server Awarded The Match.';
        }
        if (result.outcome === 'loss') {
            return 'Match Closed By Forfeit After The Server Deadline.';
        }
        return 'Match Closed By Forfeit.';
    }
    switch (result.outcome) {
        case 'win':
            return 'You Outscored Your Opponent. The Server Awarded The Pot.';
        case 'loss':
            return 'Your Opponent Finished Ahead On The Server Scorecard.';
        case 'tie':
            return 'Scores Tied On The Server Scorecard. Both Stakes Were Refunded.';
        case 'refund':
            return 'Match Closed Without A Result. Your Stake Was Refunded.';
        case 'void':
            return 'This Match Was Voided By The Server. Your Stake Was Returned.';
        default:
            return 'The Server Recorded The Final Match Decision.';
    }
}

export function formatPvpTimestamp(isoValue) {
    if (typeof isoValue !== 'string' || !isoValue.trim()) return 'Unavailable';
    const parsed = new Date(isoValue);
    if (Number.isNaN(parsed.getTime())) return 'Unavailable';
    return parsed.toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        timeZoneName: 'short',
    });
}

function formatCategoryFallbackLabel(category) {
    if (typeof category !== 'string' || !category.trim()) return 'Poker Trivia';
    return category
        .trim()
        .replace(/[_-]+/g, ' ')
        .replace(/\s+/g, ' ')
        .split(' ')
        .map((word) => (word ? `${word[0].toUpperCase()}${word.slice(1).toLowerCase()}` : ''))
        .join(' ');
}

export function isPvpHorseOpponent(opponentOrRow) {
    if (!opponentOrRow || typeof opponentOrRow !== 'object') return false;
    const opponent = opponentOrRow.opponent && typeof opponentOrRow.opponent === 'object'
        ? opponentOrRow.opponent
        : opponentOrRow;
    const matchType = String(
        opponentOrRow.match_type ?? opponentOrRow.matchType ?? opponentOrRow.kind ?? '',
    ).trim().toLowerCase();
    const displayName = String(
        opponent?.displayName ?? opponent?.display_name ?? opponent?.label ?? '',
    ).trim().toLowerCase();
    return Boolean(
        opponent?.isHorse === true
        || opponent?.is_horse === true
        || opponent?.kind === 'horse'
        || matchType === 'human_horse'
        || matchType === 'horse'
        || displayName === 'smarter horse',
    );
}

export function resolvePvpOpponentKey(opponentOrRow) {
    if (!opponentOrRow || typeof opponentOrRow !== 'object') return null;
    if (isPvpHorseOpponent(opponentOrRow)) return null;
    const opponent = opponentOrRow.opponent && typeof opponentOrRow.opponent === 'object'
        ? opponentOrRow.opponent
        : opponentOrRow;
    const idCandidates = [
        opponent?.id,
        opponent?.userId,
        opponent?.user_id,
        opponentOrRow.opponentId,
        opponentOrRow.opponent_id,
    ];
    for (const candidate of idCandidates) {
        if (typeof candidate === 'string' && candidate.trim().length > 0) {
            return candidate.trim();
        }
    }
    const name = String(
        opponent?.displayName ?? opponent?.display_name ?? opponentOrRow.opponentName ?? opponentOrRow.opponent_name ?? '',
    ).trim();
    if (!name) return null;
    const lower = name.toLowerCase();
    if (lower === 'player' || lower === 'smarter horse') return null;
    return name;
}

/**
 * Computes the head-to-head series record against a single human opponent from
 * authoritative /api/trivia/pvp/history rows. House Player matches and rows
 * with missing/anonymous opponent identity are always excluded.
 */
export function computeHeadToHeadSeries(historyRows, opponentId) {
    const empty = {
        played: 0,
        wins: 0,
        losses: 0,
        ties: 0,
        netDiamonds: 0,
        opponentName: null,
    };
    if (!Array.isArray(historyRows) || typeof opponentId !== 'string') return empty;
    const target = opponentId.trim();
    if (!target) return empty;
    const targetLower = target.toLowerCase();
    if (targetLower === 'smarter horse' || targetLower === 'player') return empty;

    let played = 0;
    let wins = 0;
    let losses = 0;
    let ties = 0;
    let netDiamonds = 0;
    let opponentName = null;

    for (const row of historyRows) {
        if (!row || typeof row !== 'object') continue;
        if (isPvpHorseOpponent(row)) continue;

        const opponent = row.opponent && typeof row.opponent === 'object' ? row.opponent : null;
        const idCandidates = [
            opponent?.id,
            opponent?.userId,
            opponent?.user_id,
            row.opponentId,
            row.opponent_id,
        ]
            .filter((value) => typeof value === 'string' && value.trim().length > 0)
            .map((value) => value.trim());

        const rawName = String(
            opponent?.displayName
            ?? opponent?.display_name
            ?? row.opponentName
            ?? row.opponent_name
            ?? '',
        ).trim();

        let matched = false;
        if (idCandidates.length > 0) {
            matched = idCandidates.some((candidate) => candidate.toLowerCase() === targetLower);
        } else if (rawName && rawName.toLowerCase() !== 'player' && rawName.toLowerCase() !== 'smarter horse') {
            matched = rawName.toLowerCase() === targetLower;
        }
        if (!matched) continue;

        played += 1;
        const outcome = String(row.outcome || '').trim().toLowerCase();
        if (outcome === 'win') wins += 1;
        else if (outcome === 'loss') losses += 1;
        else if (outcome === 'tie') ties += 1;

        const rawNet = row.net ?? row.netDiamonds ?? row.net_diamonds;
        if (rawNet !== null && rawNet !== undefined && rawNet !== '' && Number.isFinite(Number(rawNet))) {
            netDiamonds += Math.trunc(Number(rawNet));
        }

        if (!opponentName && rawName && rawName.toLowerCase() !== 'player') {
            opponentName = rawName;
        }
    }

    return {
        played,
        wins,
        losses,
        ties,
        netDiamonds,
        opponentName: played > 0 ? (opponentName || target) : null,
    };
}

/**
 * Aggregates post-settlement question review items by category and maps every
 * category to its verified Training Spot destination via trainingSpotMap.mjs.
 * Sorted weakest accuracy first so the player's biggest leak surfaces at the top.
 */
export function buildPvpCategoryBreakdown(reviewItems) {
    if (!Array.isArray(reviewItems) || reviewItems.length === 0) return [];

    const buckets = new Map();
    for (const item of reviewItems) {
        if (!item || typeof item !== 'object') continue;
        const rawCategory = typeof item.category === 'string' && item.category.trim()
            ? item.category.trim()
            : 'general';
        const correct = Boolean(item.wasCorrect ?? item.isCorrect ?? item.correct);
        const existing = buckets.get(rawCategory);
        if (existing) {
            existing.total += 1;
            if (correct) existing.correct += 1;
        } else {
            buckets.set(rawCategory, {
                category: rawCategory,
                correct: correct ? 1 : 0,
                total: 1,
            });
        }
    }

    const breakdown = [];
    for (const bucket of buckets.values()) {
        const spot = getTrainingSpotForCategory(bucket.category);
        const knownCategory = Object.prototype.hasOwnProperty.call(TRAINING_SPOT_MAP, bucket.category);
        const accuracyPct = bucket.total > 0 ? Math.round((bucket.correct / bucket.total) * 100) : 0;
        breakdown.push({
            category: bucket.category,
            label: knownCategory ? spot.categoryLabel : formatCategoryFallbackLabel(bucket.category),
            correct: bucket.correct,
            total: bucket.total,
            accuracyPct,
            trainingHref: spot.href,
            trainingLabel: spot.label,
        });
    }

    breakdown.sort((left, right) => {
        if (left.accuracyPct !== right.accuracyPct) return left.accuracyPct - right.accuracyPct;
        const leftMissed = left.total - left.correct;
        const rightMissed = right.total - right.correct;
        if (leftMissed !== rightMissed) return rightMissed - leftMissed;
        if (left.total !== right.total) return right.total - left.total;
        return left.category.localeCompare(right.category);
    });

    return breakdown;
}

/**
 * Aggregates human-only head-to-head rivalry summaries from authoritative
 * /api/trivia/pvp/history rows, strictly excluding House Players and
 * anonymous/missing opponent identities.
 */
export function buildPvpRivalryCards(historyRows, { maxCards = 4 } = {}) {
    if (!Array.isArray(historyRows) || historyRows.length === 0) return [];
    const safeLimit = Number.isInteger(maxCards) && maxCards > 0 ? maxCards : 4;

    const byKey = new Map();
    for (const row of historyRows) {
        if (!row || typeof row !== 'object') continue;
        if (isPvpHorseOpponent(row)) continue;

        const key = resolvePvpOpponentKey(row);
        if (!key) continue;
        const normKey = key.toLowerCase();

        const opponent = row.opponent && typeof row.opponent === 'object' ? row.opponent : null;
        const rawId = [opponent?.id, opponent?.userId, opponent?.user_id, row.opponentId, row.opponent_id]
            .find((val) => typeof val === 'string' && val.trim().length > 0);
        const rawName = String(
            opponent?.displayName
            ?? opponent?.display_name
            ?? row.opponentName
            ?? row.opponent_name
            ?? key,
        ).trim();
        if (!rawName || rawName.toLowerCase() === 'player' || rawName.toLowerCase() === 'smarter horse') {
            continue;
        }

        const outcome = String(row.outcome || '').trim().toLowerCase();
        const rawNet = row.net ?? row.netDiamonds ?? row.net_diamonds;
        const netValue = rawNet !== null && rawNet !== undefined && rawNet !== '' && Number.isFinite(Number(rawNet))
            ? Math.trunc(Number(rawNet))
            : 0;
        const rawStake = Number(row.stake);
        const stakeValue = Number.isInteger(rawStake) && rawStake > 0 ? rawStake : null;
        const settledAt = typeof row.settledAt === 'string' && row.settledAt.trim() ? row.settledAt.trim() : null;
        const settledMs = settledAt ? Date.parse(settledAt) : NaN;

        const existing = byKey.get(normKey);
        if (!existing) {
            byKey.set(normKey, {
                opponentKey: key,
                opponentId: rawId ? rawId.trim() : null,
                opponentName: rawName,
                played: 1,
                wins: outcome === 'win' ? 1 : 0,
                losses: outcome === 'loss' ? 1 : 0,
                ties: outcome === 'tie' ? 1 : 0,
                netDiamonds: netValue,
                lastStake: stakeValue,
                lastOutcome: outcome || 'resolved',
                lastPlayedAt: settledAt,
                _lastPlayedMs: Number.isFinite(settledMs) ? settledMs : 0,
            });
            continue;
        }

        existing.played += 1;
        if (outcome === 'win') existing.wins += 1;
        else if (outcome === 'loss') existing.losses += 1;
        else if (outcome === 'tie') existing.ties += 1;
        existing.netDiamonds += netValue;
        if (!existing.opponentId && rawId) existing.opponentId = rawId.trim();

        const candidateMs = Number.isFinite(settledMs) ? settledMs : 0;
        if (candidateMs > existing._lastPlayedMs) {
            existing._lastPlayedMs = candidateMs;
            existing.lastPlayedAt = settledAt;
            if (stakeValue) existing.lastStake = stakeValue;
            if (outcome) existing.lastOutcome = outcome;
        } else if (!existing.lastStake && stakeValue) {
            existing.lastStake = stakeValue;
        }
    }

    return Array.from(byKey.values())
        .sort((left, right) => (
            (right.played - left.played)
            || (right._lastPlayedMs - left._lastPlayedMs)
            || (Math.abs(right.netDiamonds) - Math.abs(left.netDiamonds))
            || left.opponentName.localeCompare(right.opponentName)
        ))
        .slice(0, safeLimit)
        .map(({ _lastPlayedMs, ...card }) => card);
}

/**
 * Computes an authoritative PvP Elo breakdown for a settled match result.
 * Never fabricates Elo math: returns a numeric `delta` ONLY when backed by
 * explicit server result fields or a verified pre- vs post-match rating
 * transition (gamesPlayed incremented or Elo changed).
 */
export function computePvpEloDelta({ preMatchRating = null, postMatchRating = null, result = null } = {}) {
    const numOrNull = (value) => (
        value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value))
            ? Math.round(Number(value))
            : null
    );

    const serverDelta = numOrNull(result?.eloDelta ?? result?.elo_delta);
    const serverBefore = numOrNull(result?.eloBefore ?? result?.elo_before);
    const serverAfter = numOrNull(result?.eloAfter ?? result?.elo_after);
    const postElo = numOrNull(postMatchRating?.elo);
    const preElo = numOrNull(preMatchRating?.elo);
    const postGames = numOrNull(postMatchRating?.gamesPlayed);
    const preGames = numOrNull(preMatchRating?.gamesPlayed);
    const tierBefore = typeof preMatchRating?.tier === 'string' && preMatchRating.tier.trim()
        ? preMatchRating.tier.trim()
        : null;
    const tierAfter = typeof postMatchRating?.tier === 'string' && postMatchRating.tier.trim()
        ? postMatchRating.tier.trim()
        : (typeof result?.eloTier === 'string' && result.eloTier.trim() ? result.eloTier.trim() : null);

    if (serverDelta !== null) {
        const afterElo = serverAfter ?? postElo;
        const beforeElo = serverBefore ?? (afterElo !== null ? afterElo - serverDelta : preElo);
        return {
            beforeElo,
            afterElo,
            delta: serverDelta,
            tierBefore,
            tierAfter,
            tierChanged: Boolean(tierBefore && tierAfter && tierBefore !== tierAfter),
            gamesPlayedAfter: postGames,
        };
    }

    if (preElo !== null && postElo !== null) {
        const progressed = (postGames !== null && preGames !== null && postGames > preGames)
            || postElo !== preElo;
        if (progressed) {
            return {
                beforeElo: preElo,
                afterElo: postElo,
                delta: postElo - preElo,
                tierBefore,
                tierAfter,
                tierChanged: Boolean(tierBefore && tierAfter && tierBefore !== tierAfter),
                gamesPlayedAfter: postGames,
            };
        }
    }

    if (postElo !== null) {
        return {
            beforeElo: null,
            afterElo: postElo,
            delta: null,
            tierBefore: null,
            tierAfter,
            tierChanged: false,
            gamesPlayedAfter: postGames,
        };
    }

    return null;
}

/**
 * Formats a clean, one-tap copyable plain-text support receipt summary for a
 * settled 1v1 PvP match (zero secrets or tokens).
 */
export function formatPvpSupportReceipt({ match = null, result = null } = {}) {
    if (!result || typeof result !== 'object') return '';
    const opponent = match?.opponent || result?.opponent || null;
    const opponentLabel = isPvpHorseOpponent({ opponent })
        ? 'House Player'
        : opponentDisplayName(opponent, 'Player');
    const lines = [
        'Smarter.Poker 1v1 Trivia Receipt',
        `Outcome: ${pvpOutcomeLabel(result)} Vs ${opponentLabel}`,
        match?.id || result?.matchId ? `Match ID: ${match?.id || result?.matchId}` : null,
        Number.isInteger(result.myCorrect) && Number.isInteger(result.opponentCorrect)
            ? `Score: ${result.myCorrect} To ${result.opponentCorrect}`
            : null,
        Number.isInteger(result.stake) ? `Stake: ${result.stake.toLocaleString('en-US')} Diamonds` : null,
        Number.isInteger(result.payout) ? `Payout: ${result.payout.toLocaleString('en-US')} Diamonds` : null,
        Number.isInteger(result.net) ? `Net: ${result.net > 0 ? '+' : ''}${result.net.toLocaleString('en-US')} Diamonds` : null,
        result.stakeReference ? `Stake Reference: ${result.stakeReference}` : null,
        result.settlementReference ? `Settlement Reference: ${result.settlementReference}` : null,
        result.settledAt ? `Settled At: ${result.settledAt}` : null,
        result.rulesVersion ? `Rules Version: ${result.rulesVersion}` : null,
    ].filter(Boolean);
    return lines.join('\n');
}
