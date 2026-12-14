/**
 * Pure ESM Progressive Adaptive Difficulty Tier Helper for Endless, Survival,
 * Mixed, and Arcade Trivia modes.
 *
 * Computes the live difficulty tier from streak or question progress:
 * - Warm-Up (0-4)
 * - Grinder (5-11)
 * - High Roller (12+)
 */

export const ADAPTIVE_DIFFICULTY_TIERS = Object.freeze([
    Object.freeze({
        id: 'warmup',
        label: 'Warm-Up',
        minIndex: 0,
        maxIndex: 4,
        nextAt: 5,
        nextLabel: 'Grinder',
        ink: 'cyan',
        consoleInk: 'cyan',
        subtitle: 'Building Table Rhythm',
        level: 1,
    }),
    Object.freeze({
        id: 'grinder',
        label: 'Grinder',
        minIndex: 5,
        maxIndex: 11,
        nextAt: 12,
        nextLabel: 'High Roller',
        ink: 'blue',
        consoleInk: 'blue',
        subtitle: 'Mid-Stakes Pressure Rising',
        level: 2,
    }),
    Object.freeze({
        id: 'high_roller',
        label: 'High Roller',
        minIndex: 12,
        maxIndex: Infinity,
        nextAt: null,
        nextLabel: null,
        ink: 'gold',
        consoleInk: 'green',
        subtitle: 'Nosebleed Solver Territory',
        level: 3,
    }),
]);

function normalizeNonNegativeInt(value) {
    const num = Number(value);
    if (!Number.isFinite(num) || num <= 0) return 0;
    return Math.floor(num);
}

const SHORT_SESSION_TIERS = Object.freeze([
    Object.freeze({
        ...ADAPTIVE_DIFFICULTY_TIERS[0],
        minIndex: 0,
        maxIndex: 2,
        nextAt: 3,
    }),
    Object.freeze({
        ...ADAPTIVE_DIFFICULTY_TIERS[1],
        minIndex: 3,
        maxIndex: 6,
        nextAt: 7,
    }),
    Object.freeze({
        ...ADAPTIVE_DIFFICULTY_TIERS[2],
        minIndex: 7,
        maxIndex: Infinity,
        nextAt: null,
    }),
]);

/**
 * Compute progressive difficulty tier metadata from either an options object
 * `{ streak, questionIndex, totalQuestions }` or a single numeric progress/streak
 * count (optionally with a second `{ totalQuestions }` options object).
 *
 * When `totalQuestions` is a short-run session (<= 12, e.g. 10-question Mixed /
 * Arcade / Time Attack), thresholds scale to Warm-Up (0-2) -> Grinder (3-6) ->
 * High Roller (7+). Endless/Survival and unspecified runs keep 0-4 / 5-11 / 12+.
 */
export function getAdaptiveDifficultyTier(input = 0, options = {}) {
    let metric = 0;
    let rawTotalQuestions = options?.totalQuestions;
    if (typeof input === 'number') {
        metric = normalizeNonNegativeInt(input);
    } else if (input && typeof input === 'object') {
        const streakVal = normalizeNonNegativeInt(input.streak);
        const indexVal = normalizeNonNegativeInt(input.questionIndex);
        metric = Math.max(streakVal, indexVal);
        if (rawTotalQuestions === undefined && input.totalQuestions !== undefined) {
            rawTotalQuestions = input.totalQuestions;
        }
    }

    const totalQ = Number(rawTotalQuestions);
    const useShortThresholds = Number.isFinite(totalQ) && totalQ > 0 && totalQ <= 12;
    const tiers = useShortThresholds ? SHORT_SESSION_TIERS : ADAPTIVE_DIFFICULTY_TIERS;
    const grinderAt = tiers[1].minIndex;
    const highRollerAt = tiers[2].minIndex;

    const tier = metric >= highRollerAt
        ? tiers[2]
        : metric >= grinderAt
            ? tiers[1]
            : tiers[0];

    const remainingToNext = tier.nextAt === null
        ? 0
        : Math.max(0, tier.nextAt - metric);

    let progressPct = 100;
    if (tier.nextAt !== null) {
        const span = Math.max(1, tier.nextAt - tier.minIndex);
        const within = Math.max(0, Math.min(span, metric - tier.minIndex));
        progressPct = Math.round((within / span) * 100);
    }

    return {
        id: tier.id,
        label: tier.label,
        ink: tier.ink,
        consoleInk: tier.consoleInk,
        subtitle: tier.subtitle,
        level: tier.level,
        metric,
        nextTierLabel: tier.nextLabel,
        nextTierAt: tier.nextAt,
        remainingToNext,
        progressPct,
    };
}

export const resolveAdaptiveDifficultyTier = getAdaptiveDifficultyTier;
