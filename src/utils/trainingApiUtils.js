/**
 * Training API Shared Utilities
 * ═══════════════════════════════════════════════════════════════════════════
 * Common functions used across multiple training API routes.
 * Extracted to eliminate code duplication (DRY principle).
 * ═══════════════════════════════════════════════════════════════════════════
 */

// ── Standard 13×13 hand matrix ──────────────────────────────────────────
const RANKS = ['A', 'K', 'Q', 'J', 'T', '9', '8', '7', '6', '5', '4', '3', '2'];

/**
 * Generate all 169 unique hand notations (AA, AKs, AKo, etc.)
 * Used by browse-solutions, grade-range, preflop-ranges
 */
export function getAllHands() {
    const hands = [];
    for (let r = 0; r < 13; r++) {
        for (let c = 0; c < 13; c++) {
            if (r === c) hands.push(`${RANKS[r]}${RANKS[c]}`);
            else if (r < c) hands.push(`${RANKS[r]}${RANKS[c]}s`);
            else hands.push(`${RANKS[c]}${RANKS[r]}o`);
        }
    }
    return hands;
}

/**
 * Get the number of combos for a hand notation.
 * Pairs = 6, Suited = 4, Offsuit = 12
 * Used by grade-range, preflop-ranges
 */
export function getCombos(hand) {
    if (hand.length === 2) return 6;       // Pair
    if (hand.endsWith('s')) return 4;       // Suited
    return 12;                              // Offsuit
}

/**
 * Rank values for card comparison (2=2, A=14)
 * Used by aggregate-report flop texture classification
 */
export const RANK_VALUES = {
    '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8,
    '9': 9, 'T': 10, 'J': 11, 'Q': 12, 'K': 13, 'A': 14,
};

// ── Input validation constants ──────────────────────────────────────────

/** Valid poker positions for 6-max and heads-up */
export const VALID_POSITIONS = ['UTG', 'UTG+1', 'MP', 'MP+1', 'HJ', 'CO', 'BTN', 'SB', 'BB'];

/** Valid scenario types for range queries */
export const VALID_SCENARIOS = ['rfi', 'vs3bet', 'bb_defense', 'push_fold', '4bet', 'squeeze', 'cold_call'];

/** Valid game type prefixes */
export const VALID_GAME_TYPES = ['hu_cash', 'cash_6max', 'cash_9max', 'mtt', 'sng'];

/** Valid street names */
export const VALID_STREETS = ['preflop', 'flop', 'turn', 'river'];

/**
 * Sanitize a string query parameter — strips non-alphanumeric chars (except _ + - .)
 * Prevents injection via query params used in Supabase .ilike() or .eq() calls.
 */
export function sanitizeParam(value, maxLength = 200) {
    if (!value || typeof value !== 'string') return '';
    return value.replace(/[^a-zA-Z0-9_+\-.]/g, '').slice(0, maxLength);
}

/**
 * Sanitize structured identifiers (such as `v31:...` scenario hashes and composite question IDs)
 * preserving colons (`:`) in addition to `[a-zA-Z0-9_+\-.]`.
 */
export function sanitizeIdentifier(val, maxLen = 256) {
    if (!val || typeof val !== 'string') return '';
    return val.replace(/[^a-zA-Z0-9_+\-.:]/g, '').slice(0, maxLen);
}

// ── Pagination constants ────────────────────────────────────────────────
export const PAGINATION = {
    DEFAULT_LIMIT: 50,
    MAX_LIMIT: 100,
    DEFAULT_PAGE: 1,
};

/**
 * Clamp pagination parameters to safe bounds.
 * Prevents excessively large queries and invalid page numbers.
 *
 * @param {string|number} limit - Requested limit
 * @param {string|number} page - Requested page (1-indexed)
 * @returns {{ limit: number, page: number, offset: number }}
 */
export function clampPagination(limit, page) {
    const l = Math.min(PAGINATION.MAX_LIMIT, Math.max(1, parseInt(limit, 10) || PAGINATION.DEFAULT_LIMIT));
    const p = Math.max(1, parseInt(page, 10) || PAGINATION.DEFAULT_PAGE);
    return { limit: l, page: p, offset: (p - 1) * l };
}

// ── Response timing ─────────────────────────────────────────────────────
/**
 * Attach a high-resolution timer to the response.
 * Call at the very top of a handler — it hooks into `res.end()` to set
 * the `X-Response-Time` header automatically (no changes to response body).
 *
 * @param {object} res - Node.js HTTP response
 */
export function withTiming(res) {
    if (!res || typeof res !== 'object') return;
    const start = Date.now();
    let applied = false;
    const applyHeaders = () => {
        if (applied || res.headersSent || typeof res.setHeader !== 'function') return;
        applied = true;
        const ms = Math.max(0, Date.now() - start);
        res.setHeader('X-Response-Time', `${ms}ms`);
        res.setHeader('Server-Timing', `app;dur=${ms}`);
    };
    if (typeof res.json === 'function') {
        const originalJson = res.json.bind(res);
        res.json = function (...args) {
            applyHeaders();
            return originalJson(...args);
        };
    }
    if (typeof res.end === 'function') {
        const originalEnd = res.end.bind(res);
        res.end = function (...args) {
            applyHeaders();
            return originalEnd(...args);
        };
    }
}

export const DEFAULT_TRAINING_QUERY_TIMEOUT_MS = 6_500;

/**
 * Bound an async database query or RPC with a clean timeout that always clears
 * its timer and works safely in restricted VM test sandboxes.
 */
export async function withTrainingQueryTimeout(
    promise,
    timeoutMs = DEFAULT_TRAINING_QUERY_TIMEOUT_MS,
    code = 'TRAINING_QUERY_TIMEOUT',
) {
    if (typeof setTimeout !== 'function') return promise;
    const ms = Number.isFinite(Number(timeoutMs)) && Number(timeoutMs) > 0
        ? Number(timeoutMs)
        : DEFAULT_TRAINING_QUERY_TIMEOUT_MS;
    let timer = null;
    const timeoutPromise = new Promise((_, reject) => {
        timer = setTimeout(() => {
            const err = new Error(code);
            err.code = code;
            reject(err);
        }, ms);
    });
    try {
        return await Promise.race([promise, timeoutPromise]);
    } finally {
        if (timer && typeof clearTimeout === 'function') clearTimeout(timer);
    }
}

// ── Structured Logger ───────────────────────────────────────────────────
/**
 * Lightweight structured logger for training API endpoints.
 * Outputs JSON lines for Vercel log search and alerting.
 *
 * Usage:
 *   const log = apiLog('SaveSession');
 *   log.info('saved', { userId, gameId });
 *   log.warn('fallback used', { reason: 'table missing' });
 *   log.error('query failed', err, { userId });
 *
 * @param {string} endpoint - Short endpoint name (e.g. 'SaveSession', 'Streak')
 * @returns {{ info, warn, error }}
 */
export function apiLog(endpoint) {
    const _emit = (level, message, extra = {}) => {
        const entry = { ts: Date.now(), endpoint, level, message, ...extra };
        // Strip undefined values for cleaner output
        Object.keys(entry || {}).forEach(k => entry[k] === undefined && delete entry[k]);
        if (level === 'error') {
            console.warn(JSON.stringify(entry));
        } else if (level === 'warn') {
            console.warn(JSON.stringify(entry));
        } else {
            console.debug(JSON.stringify(entry));
        }
    };
    return {
        info: (msg, extra) => _emit('info', msg, extra),
        warn: (msg, extra) => _emit('warn', msg, extra),
        error: (msg, err, extra) => _emit('error', msg, {
            err: err?.message || String(err || ''),
            stack: err?.stack?.split('\n').slice(0, 3).join(' | ') || undefined,
            ...extra,
        }),
    };
}

/**
 * ANSWER-KEY RECONCILIATION (2026-07-19 training-engine audit)
 * ─────────────────────────────────────────────────────────────
 * Production `training_question_cache` rows were found internally
 * inconsistent: 1,572 / 21,700 rows have a `correctAnswer` code that is NOT
 * the highest-frequency action in the row's own solver `frequencies`, and
 * many rows carry a `correctAnswerText` label or `gtoFrequencies` bars that
 * contradict the answer code (e.g. AA on Qc3h5c: frequencies {c:0.49,b16:0.51},
 * correctAnswer 'c', correctAnswerText 'Bet 16% pot', gtoFrequencies {c:75,b16:25}).
 * A trainee could pick the objectively highest-frequency action and be marked
 * wrong, or be shown a label contradicting the grading key.
 *
 * This helper makes the served question self-consistent at read time:
 *   - correctAnswer      := argmax of solver `frequencies` (GTO Wizard rule)
 *   - correctAnswerText  := the matching option's display text
 *   - gtoFrequencies     := `frequencies` scaled to whole percentages
 * Rows without usable `frequencies`, or whose frequency keys don't map onto
 * the option ids, are returned untouched (never guess).
 */
export function reconcileAnswerKey(q) {
    // A card-count key is encoded as one-hot for grading only. Applying solver
    // reconciliation changes the reviewed packet and can invent GTO advice.
    if (q?.scenario?.isCatalogExercise === true && q.source === 'CURATED_SCENARIO'
        && q.scenario.isConceptQuestion === true) return q;
    if (q?.gameId === 'adv-002' && q.source === 'CURATED_SCENARIO'
        && q.scenario?.isSuitComparison === true && q.scenario.isConceptQuestion === true) return q;
    if (['adv-006', 'adv-013'].includes(q?.gameId) && q.source === 'CURATED_SCENARIO'
        && q.scenario?.isExactArithmetic === true && q.scenario.isConceptQuestion === true) return q;
    if (!q || typeof q !== 'object') return q;
    const freqs = q.frequencies;
    if (!freqs || typeof freqs !== 'object' || Array.isArray(freqs)) return q;

    const entries = Object.entries(freqs)
        .filter(([, v]) => typeof v === 'number' && isFinite(v) && v >= 0);
    if (entries.length < 2) return q; // Nothing to reconcile on 0/1-action rows

    // Frequencies must look like a sane 0-1 (or 0-100) distribution
    const total = entries.reduce((s, [, v]) => s + v, 0);
    if (total <= 0) return q;
    const scale = total > 1.5 && total <= 105 ? 100 : total <= 1.5 ? 1 : null;
    if (scale === null) return q; // Raw combo weights or corrupt — don't touch

    // Every frequency key must map onto a served option id
    const options = Array.isArray(q.options) ? q.options : [];
    const optionIds = new Set(options.map((o, i) => (o && o.id) || String.fromCharCode(97 + i)));
    if (entries.length !== optionIds.size || !entries.every(([k]) => optionIds.has(k))) return q;

    // The canonical grader breaks exact solver ties by action ID. JSONB key
    // order must never change a signed answer or replace the explanation.
    const exact = q.solverPolicy?.kind === 'exact';
    const best = entries.reduce((a, b) =>
        b[1] > a[1] || (exact && b[1] === a[1] && b[0].toUpperCase() < a[0].toUpperCase()) ? b : a);
    const bestId = best[0];
    const bestOption = options.find((o, i) => ((o && o.id) || String.fromCharCode(97 + i)) === bestId);

    const prevCorrectAnswer = q.correctAnswer;
    const prevBars = q.gtoFrequencies && typeof q.gtoFrequencies === 'object' ? q.gtoFrequencies : null;

    // Sealed mental-skill answers use a one-hot key for grading, not solver advice.
    // Preserve both generations of review evidence, including absence of the
    // reconciliation marker, when the persisted key and all four bars agree.
    if (q.source === 'PSYCHOLOGY_BANK' && q.scenario?.isPsychology === true
        && q.sourceClassification === 'CURATED' && q.solverPolicy?.kind === 'curated'
        && /^[a-f0-9]{64}$/.test(q.policyChecksum || '') && entries.length === 4
        && prevCorrectAnswer === bestId && q.correctAnswerText === bestOption?.text
        && entries.every(([id, value]) => value === Number(id === bestId)
            && q.solverPolicy.distribution?.[id] === value && prevBars?.[id] === 100 * value)) return q;

    // Preserve an already consistent exact packet byte for byte. The
    // review and policy gates separately validate its source and contents.
    if (exact && scale === 1 && prevCorrectAnswer === bestId && q.correctAnswerText === bestOption?.text
        && Math.abs(total - 1) <= 0.00001 && Object.keys(prevBars || {}).length === entries.length
        // Cache hydration normalizes the distribution again. Decimal weights
        // can shift by a few ULPs without changing any displayed frequency.
        && entries.every(([id, value]) => Number.isFinite(q.solverPolicy.distribution?.[id])
            && Math.abs(value - q.solverPolicy.distribution[id]) <= 4 * Number.EPSILON
            && prevBars[id] === Number((value * 100).toFixed(6)))) return q;

    q.correctAnswer = bestId;
    if (bestOption && bestOption.text) q.correctAnswerText = bestOption.text;

    // Rebuild the displayed frequency bars from the solver distribution.
    // Normalize by the summed mass so bars always total exactly 100.
    const pct = Object.fromEntries(entries.map(([id, value]) => [
        id, Number(((value / total) * 100).toFixed(6)),
    ]));
    q.gtoFrequencies = pct;

    // ═══ 2026-07-19 (E2E defect D8): if reconciliation materially changed the
    // answer key or the frequency mix, the row's pre-authored explanation may
    // still describe the OLD (wrong) strategy — e.g. bars showing Check 100%
    // next to prose claiming "the solver mixes Check 75% / Bet 25%". Replace
    // it with a deterministic explanation derived from the solver data itself.
    const keyChanged = prevCorrectAnswer !== undefined && prevCorrectAnswer !== bestId;
    // Normalize prev bars to the 0-100 scale before comparing (some legacy rows
    // stored 0-1 fractions — comparing raw values spuriously flagged changes)
    const prevVals = prevBars ? Object.values(prevBars).map(Number).filter(isFinite) : [];
    const prevScale = prevVals.length && Math.max(...prevVals) <= 1.5 ? 100 : 1;
    const barsChanged =
        prevBars &&
        Object.entries(pct).some(
            ([k, v]) => Math.abs((Number(prevBars[k]) || 0) * prevScale - v) > 10
        );
    if (keyChanged || barsChanged) {
        const label = (id) => {
            const opt = options.find(
                (o, i) => ((o && o.id) || String.fromCharCode(97 + i)) === id
            );
            return (opt && opt.text) || id;
        };
        const bestPct = pct[bestId] || 0;
        if (bestPct >= 95) {
            q.explanation = `According to GTO, this is a pure ${label(bestId)} (${bestPct}% frequency).`;
        } else {
            const mixText = Object.entries(pct)
                .filter(([, v]) => v > 0)
                .sort((a, b) => b[1] - a[1])
                .map(([k, v]) => `${label(k)} ${v}%`)
                .join(', ');
            q.explanation = `GTO mixes here: ${mixText}. The highest-frequency play is ${label(bestId)}.`;
        }
    }

    q.answerKeyReconciled = true;
    return q;
}

/**
 * Choose which solver actions to serve as answer options, and the frequency
 * bars that go with them.
 *
 * get-question.js used to do `readableActions.slice(0, 4)` while taking
 * correctAnswer from the argmax of the whole distribution. validActions keeps
 * the solver's own action order, so on any node with five or more actions
 * (f, c, b33, b75, b150, allin is routine) the highest-frequency action could
 * sit at index 4 or later — and then the correct answer was not one of the
 * four buttons on screen. The player could not pick it. Every attempt at that
 * question graded wrong, and the frequency bars referenced action ids that had
 * no button at all, so the visible frequencies did not add up to 100 either.
 *
 * Selection is by frequency, highest first, with the optimal action always
 * kept. Bars are renormalised over the served set so they total exactly 100.
 *
 * @param {Array<{id: string, text: string, frequency: number}>} readableActions
 * @param {string} optimalAction - the argmax action id, must survive selection
 * @param {number} [maxOptions]
 * @returns {{ options: Array, gtoFrequencies: Object<string, number> }}
 */
export function selectServedOptions(readableActions, optimalAction, maxOptions = 4) {
    const all = Array.isArray(readableActions) ? readableActions.filter(Boolean) : [];
    if (all.length === 0) return { options: [], gtoFrequencies: {} };

    const byFreq = [...all].sort((a, b) => (b.frequency || 0) - (a.frequency || 0));
    const served = byFreq.slice(0, Math.max(1, maxOptions));

    // The grading key is not optional. If frequency ordering somehow dropped it
    // (ties, a caller passing an optimalAction from a different pass), put it
    // back in place of the least-played served action.
    if (optimalAction && !served.some((a) => a.id === optimalAction)) {
        const optimal = all.find((a) => a.id === optimalAction);
        if (optimal) served[served.length - 1] = optimal;
    }

    const total = served.reduce((sum, a) => sum + (Number(a.frequency) || 0), 0);
    const gtoFrequencies = {};
    let acc = 0;
    served.forEach((a, i) => {
        if (i === served.length - 1) {
            gtoFrequencies[a.id] = Math.max(0, 100 - acc);
        } else {
            const pct = total > 0
                ? Math.max(0, Math.min(Math.round(((Number(a.frequency) || 0) / total) * 100), 100 - acc))
                : Math.round(100 / served.length);
            gtoFrequencies[a.id] = pct;
            acc += pct;
        }
    });

    return {
        options: served.map((a) => ({ id: a.id, text: a.text })),
        gtoFrequencies,
    };
}

export { resolveSyncedHandForTrainingDrill } from '../lib/training/syncedHandDrillResolver.js';
export {
    evaluateTrainingSpotWithHorseBrain,
    evaluateDoubleBoardBombPot,
    validateDealAndPotLimitBounds,
    normalizeVariant as normalizeHorseBrainVariant,
} from '../lib/training/horseBrainTrainingAdapter.js';
export {
    HOLE_CARD_COUNT_BY_VARIANT,
    TABLE_RULE_MODES,
    normalizeTrainingVariant,
    isHiLoVariant,
    isPotLimitVariant,
    normalizeBettingStructure,
    normalizeGameFormat,
    normalizeTableRule,
    computeTableRuleDeadMoney,
    computeLegalBettingBounds,
    computePotBreakdown,
    resolveNextActor,
    evaluateShowdownAndAllocatePots,
    evaluateRunItTwiceShowdown,
    rotateDealerButtonPosition,
    formatTrainingHandAsPokerStarsHistory,
    verifyTrainingPracticeIsolation,
} from '../lib/training/clubArenaTableParity.js';
export {
    analyzePlo8AndFixedLimitLeaks,
    analyzeDecisionPacingTelemetry,
} from '../lib/training/weaknessScannerEngine.js';
