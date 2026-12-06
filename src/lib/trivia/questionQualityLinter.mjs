/**
 * Pre-Publish Trivia Question Quality Linter.
 *
 * Catches structural, editorial, and psychometric defects BEFORE questions
 * enter the live Trivia pool:
 *   1. Mobile compact fit (question <= 220 chars, options <= 95 chars)
 *   2. "Longest-option-is-correct" length tell (>= 1.45x median distractor)
 *   3. Near-duplicate token overlap (Jaccard >= 0.72 against existing prompts)
 *   4. Missing/duplicate options, invalid correctIndex, thin explanation (<25 chars)
 *   5. Batch-level Option-A / slot skew and longest-answer frequency checks
 */

export const LINTER_LIMITS = Object.freeze({
    maxQuestionChars: 220,
    maxOptionChars: 95,
    minExplanationChars: 25,
    longestCorrectRatioThreshold: 1.45,
    nearDuplicateJaccardThreshold: 0.72,
    maxBatchLongestCorrectRate: 0.45,
    maxBatchSlotShare: 0.35,
});

function tokenizePrompt(text) {
    return new Set(
        String(text || '')
            .toLowerCase()
            .replace(/[^a-z0-9\s]/g, ' ')
            .split(/\s+/)
            .filter((t) => t.length >= 3),
    );
}

export function computePromptJaccard(a, b) {
    const setA = a instanceof Set ? a : tokenizePrompt(a);
    const setB = b instanceof Set ? b : tokenizePrompt(b);
    if (setA.size === 0 || setB.size === 0) return 0;
    let intersection = 0;
    for (const token of setA) {
        if (setB.has(token)) intersection += 1;
    }
    const union = setA.size + setB.size - intersection;
    return union > 0 ? intersection / union : 0;
}

function median(values) {
    if (!values.length) return 0;
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

/**
 * Lint a single Trivia question against structural, mobile, length-bias, and
 * duplicate rules.
 */
export function lintTriviaQuestion(item, existingPrompts = []) {
    const errors = [];
    const warnings = [];
    const question = String(item?.question || '').trim();
    const options = Array.isArray(item?.options) ? item.options.map((o) => String(o || '').trim()) : [];
    const correctIndex = Number.isInteger(item?.correct_index)
        ? item.correct_index
        : Number.isInteger(item?.correctIndex)
            ? item.correctIndex
            : -1;
    const explanation = String(item?.explanation || '').trim();

    if (question.length < 12) errors.push('question_too_short');
    if (question.length > LINTER_LIMITS.maxQuestionChars) warnings.push('mobile_question_overflow');
    if (options.length !== 4) errors.push('requires_four_options');
    if (options.some((o) => o.length === 0)) errors.push('empty_option');
    if (new Set(options.map((o) => o.toLowerCase())).size < options.length) {
        errors.push('duplicate_options');
    }
    if (correctIndex < 0 || correctIndex >= options.length) {
        errors.push('invalid_correct_index');
    }
    if (explanation.length < LINTER_LIMITS.minExplanationChars) {
        errors.push('explanation_too_short');
    }
    if (options.some((o) => o.length > LINTER_LIMITS.maxOptionChars)) {
        warnings.push('mobile_option_overflow');
    }
    if (/[—–]/.test(`${question} ${options.join(' ')} ${explanation}`)) {
        warnings.push('disallowed_dash_punctuation');
    }

    let isLongestCorrect = false;
    if (options.length === 4 && correctIndex >= 0 && correctIndex < 4) {
        const lengths = options.map((o) => o.length);
        const correctLen = lengths[correctIndex];
        const distractorLens = lengths.filter((_, idx) => idx !== correctIndex);
        const maxDistractor = Math.max(...distractorLens);
        const medDistractor = median(distractorLens);
        isLongestCorrect = correctLen > maxDistractor;
        if (medDistractor > 0 && correctLen / medDistractor >= LINTER_LIMITS.longestCorrectRatioThreshold && correctLen - medDistractor >= 16) {
            warnings.push('longest_option_is_correct_bias');
        }
    }

    let maxJaccard = 0;
    let duplicateOf = null;
    if (question.length >= 12 && Array.isArray(existingPrompts) && existingPrompts.length > 0) {
        const qTokens = tokenizePrompt(question);
        for (const existing of existingPrompts) {
            const promptText = typeof existing === 'string' ? existing : String(existing?.question || '');
            const existingId = typeof existing === 'string' ? null : (existing?.id || null);
            if (existingId && item?.id && existingId === item.id) continue;
            const score = computePromptJaccard(qTokens, promptText);
            if (score > maxJaccard) {
                maxJaccard = score;
                duplicateOf = existingId || promptText.slice(0, 60);
            }
        }
        if (maxJaccard >= LINTER_LIMITS.nearDuplicateJaccardThreshold) {
            warnings.push('near_duplicate_prompt');
        }
    }

    const score = Math.max(0, 100 - errors.length * 30 - warnings.length * 10);
    return {
        id: item?.id || null,
        valid: errors.length === 0,
        score,
        errors,
        warnings,
        isLongestCorrect,
        maxJaccard: Math.round(maxJaccard * 100) / 100,
        duplicateOf: maxJaccard >= LINTER_LIMITS.nearDuplicateJaccardThreshold ? duplicateOf : null,
    };
}

/**
 * Lint a batch of Trivia questions and also check batch-wide slot distribution
 * and longest-answer bias rate.
 */
export function lintTriviaQuestionBatch(questions = [], existingPrompts = []) {
    const list = Array.isArray(questions) ? questions : [];
    const results = list.map((q) => lintTriviaQuestion(q, existingPrompts));
    const slotCounts = [0, 0, 0, 0];
    let longestCorrectCount = 0;

    list.forEach((q, idx) => {
        const ci = Number.isInteger(q?.correct_index) ? q.correct_index : q?.correctIndex;
        if (ci >= 0 && ci <= 3) slotCounts[ci] += 1;
        if (results[idx]?.isLongestCorrect) longestCorrectCount += 1;
    });

    const batchWarnings = [];
    if (list.length >= 8) {
        const longestRate = longestCorrectCount / list.length;
        if (longestRate > LINTER_LIMITS.maxBatchLongestCorrectRate) {
            batchWarnings.push(`batch_longest_option_bias_${Math.round(longestRate * 100)}pct`);
        }
        const maxSlotShare = Math.max(...slotCounts) / list.length;
        if (maxSlotShare > LINTER_LIMITS.maxBatchSlotShare) {
            batchWarnings.push(`batch_slot_skew_${Math.round(maxSlotShare * 100)}pct`);
        }
    }

    return {
        total: list.length,
        validCount: results.filter((r) => r.valid).length,
        errorCount: results.filter((r) => !r.valid).length,
        warningCount: results.filter((r) => r.warnings.length > 0).length,
        slotCounts,
        longestCorrectRate: list.length > 0 ? Math.round((longestCorrectCount / list.length) * 100) / 100 : 0,
        batchWarnings,
        results,
    };
}

export default lintTriviaQuestion;
