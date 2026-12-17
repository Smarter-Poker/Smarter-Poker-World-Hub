/**
 * Pre-Publish Trivia Question Quality Linter.
 *
 * Catches structural, editorial, poker-truth, and psychometric defects BEFORE
 * questions enter the live Trivia pool:
 *   1. Mobile compact fit (question <= 220 chars, options <= 95 chars)
 *   2. "Longest-option-is-correct" length tell (>= 1.45x median distractor)
 *      & correct-option-only parenthetical leak detection
 *   3. Exact & near-duplicate token overlap (Jaccard >= 0.72 against existing
 *      prompts AND intra-batch by default)
 *   4. Option count (2–6 matching DB contract), empty/duplicate options,
 *      invalid correctIndex, thin explanation (<25 chars)
 *   5. Batch-level slot skew (including small-batch all-same-slot check) and
 *      longest-answer frequency checks
 *   6. Optional deterministic poker hand-truth verification (warnings when
 *      card notation is present; hard errors in strict mode)
 */

import { omahaDefects } from './omahaQuestionCheck.mjs';
import { evaluatePokerQuestionTruth } from './pokerHandTruthEvaluator.mjs';

export const LINTER_LIMITS = Object.freeze({
    minOptions: 2,
    maxOptions: 6,
    maxQuestionChars: 220,
    maxOptionChars: 95,
    minExplanationChars: 25,
    longestCorrectRatioThreshold: 1.45,
    parentheticalLeakMinInnerChars: 8,
    nearDuplicateJaccardThreshold: 0.72,
    maxBatchLongestCorrectRate: 0.45,
    maxBatchSlotShare: 0.35,
    minSmallBatchAllSameSlotSize: 3,
});

const STRUCTURAL_SYNC_DEFECT_RE = /^SYNC_ERROR:\s*(?:Question object|Expected \d|Invalid correct_index|One or more options|Duplicate answer options)/;
const CARD_NOTATION_RE = /(?:10|[AKQJT2-9])[♠♣♥♦]|\b(?:10|[AKQJT2-9])[shdc]\s*(?:10|[AKQJT2-9])[shdc]\b|\b(?:flop|board|turn|river)\b[^.?!]{0,40}\b(?:10|[AKQJT2-9])[shdc♠♣♥♦]/;

function normalizePromptText(text) {
    return String(text || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function hasLongParenthetical(text, minInnerChars = LINTER_LIMITS.parentheticalLeakMinInnerChars) {
    const str = String(text || '');
    let depth = 0;
    let start = -1;
    for (let i = 0; i < str.length; i += 1) {
        const ch = str[i];
        if (ch === '(') {
            if (depth === 0) start = i;
            depth += 1;
        } else if (ch === ')' && depth > 0) {
            depth -= 1;
            if (depth === 0 && start !== -1) {
                const inner = str.slice(start + 1, i).trim();
                if (inner.length >= minInnerChars) return true;
                start = -1;
            }
        }
    }
    return false;
}

function hasAnyParentheses(text) {
    return /\([^)]+\)/.test(String(text || ''));
}

function hasPokerCardNotation(text) {
    return CARD_NOTATION_RE.test(String(text || ''));
}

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
 * Lint a single Trivia question against structural, mobile, length-bias,
 * parenthetical-leak, duplicate, and optional poker-truth rules.
 *
 * @param {object} item
 * @param {Array<string|object>} [existingPrompts]
 * @param {object} [opts]
 * @param {boolean} [opts.checkPokerTruth] - true: enforce poker truth as hard errors;
 *   false: disable poker truth; undefined: surface poker truth issues as warnings when
 *   card notation is present.
 */
export function lintTriviaQuestion(item, existingPrompts = [], opts = {}) {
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
    if (options.length < LINTER_LIMITS.minOptions || options.length > LINTER_LIMITS.maxOptions) {
        errors.push('invalid_options_count');
    }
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
    if (
        options.length >= 3 &&
        options.length <= LINTER_LIMITS.maxOptions &&
        correctIndex >= 0 &&
        correctIndex < options.length
    ) {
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

    for (const issue of answerClues(question, options, correctIndex, explanation)) {
        if (issue === 'correct_option_parenthetical_leak') warnings.push(issue);
        else errors.push(issue);
    }

    let maxJaccard = 0;
    let duplicateOf = null;
    let isExactDuplicate = false;
    if (question.length >= 12 && Array.isArray(existingPrompts) && existingPrompts.length > 0) {
        const qNorm = normalizePromptText(question);
        const qTokens = tokenizePrompt(question);
        for (const existing of existingPrompts) {
            const promptText = typeof existing === 'string' ? existing : String(existing?.question || '');
            const existingId = typeof existing === 'string' ? null : (existing?.id || null);
            const skipSameId = typeof existing === 'object' && existing !== null && existing.__allowSameId !== true;
            if (skipSameId && existingId && item?.id && existingId === item.id) continue;
            const existingNorm = normalizePromptText(promptText);
            const exact = Boolean(qNorm && existingNorm && qNorm === existingNorm);
            const score = exact ? 1 : computePromptJaccard(qTokens, promptText);
            if (score > maxJaccard) {
                maxJaccard = score;
                duplicateOf = existingId || promptText.slice(0, 60);
            }
            if (exact) isExactDuplicate = true;
        }
        if (maxJaccard >= LINTER_LIMITS.nearDuplicateJaccardThreshold) {
            warnings.push('near_duplicate_prompt');
        }
        if (isExactDuplicate) {
            warnings.push('exact_duplicate_prompt');
        }
    }

    // Optional deterministic poker hand-truth check
    const pokerTruthDefects = [];
    const checkMode = opts?.checkPokerTruth;
    const shouldCheckTruth = checkMode === true || (checkMode !== false && hasPokerCardNotation(question));
    if (shouldCheckTruth && options.length >= LINTER_LIMITS.minOptions && correctIndex >= 0 && correctIndex < options.length) {
        const truth = evaluatePokerQuestionTruth({
            question,
            options,
            correct_index: correctIndex,
            explanation,
            category: item?.category || '',
        });
        for (const defect of truth.defects) {
            if (STRUCTURAL_SYNC_DEFECT_RE.test(defect)) continue;
            pokerTruthDefects.push(defect);
            if (checkMode === true) {
                errors.push(`poker_truth:${defect}`);
            } else {
                warnings.push(`poker_truth:${defect}`);
            }
        }
    }

    const score = Math.max(0, 100 - errors.length * 30 - warnings.length * 10);
    return {
        id: item?.id || null,
        valid: errors.length === 0,
        score,
        errors,
        warnings,
        pokerTruthDefects,
        isLongestCorrect,
        maxJaccard: Math.round(maxJaccard * 100) / 100,
        duplicateOf: maxJaccard >= LINTER_LIMITS.nearDuplicateJaccardThreshold ? duplicateOf : null,
    };
}

/**
 * Strict linter wrapper that promotes deterministic poker-truth defects to hard errors.
 */
export function lintTriviaQuestionStrict(item, existingPrompts = []) {
    return lintTriviaQuestion(item, existingPrompts, { checkPokerTruth: true });
}

// Check alternatives as well as the key. A dead card can eliminate a
// distractor even if the graded hand is completely legal.
function contextClues(question, options, index) {
    const issues = [];
    const cards = text => (text.match(/(?:10|[2-9TJQKA])[♠♣♥♦]/gi) || [])
        .map(card => card.toUpperCase().replace('10', 'T'));
    const exposed = new Set(cards(question));
    const hands = options.map(cards);
    if (exposed.size && hands.every(hand => hand.length >= 1)
        && hands.some(hand => hand.every(card => !exposed.has(card)))
        && hands.some(hand => hand.some(card => exposed.has(card)))) {
        issues.push('choice_reuses_exposed_card');
    }
    const polarity = options.map(s => s.trim().match(/^(yes|no)\b/i)?.[1].toLowerCase());
    if (options.length >= 4 && polarity.every(Boolean)
        && polarity.filter(value => value === polarity[index]).length === 1) {
        issues.push('unique_yes_no_key');
    }
    if (/hold['’]?em/i.test(question) && /\bboard\b/i.test(question)
        && /(?:\b(?:10|[2-9TJQKA])-){4}(?:10|[2-9TJQKA])\b/i.test(question)
        && /what is the result|who wins/i.test(question)
        && !/suit|flush|rainbow/i.test(question) && !exposed.size) {
        issues.push('missing_showdown_suits');
    }
    // With only an opener and BB caller, a maximum open is 3 BB + SB.
    // The folded SB stays in the pot. Do not assume a single-raised pot
    // when there are antes, dead money, extra callers or a re-raise.
    const pot = question.match(/\$(\d+)\/\$(\d+) pot-limit omaha.*?you (?:open|raise)\b.*?, BB (?:calls|defends),.*?flop.*?into an? \$(\d+) pot/i);
    if (pot && !/ante|straddle|dead money|limp|3-bet|multiway/i.test(question)
        && Number(pot[3]) > 6 * Number(pot[2]) + 3 * Number(pot[1])) {
        issues.push('impossible_single_raised_pot');
    }
    if (/\b(?:bounty|bounties)\b/i.test(question) && /\bICM\b/.test(question)
        && /risk premium for calling/i.test(options[index])
        && !/cover|eliminat|can win|eligible/i.test(question)) {
        issues.push('missing_bounty_eligibility');
    }
    if (/\b(?:what percentage of hands should you|when should you adjust to a .?push.fold|how long does the rebuy period|which full house is usually required)\b/i.test(question)
        && !/according to|under the rules of|specified|chart|schedule/i.test(question)) {
        issues.push('unspecified_strategy_or_house_rule');
    }
    return issues;
}

/**
 * Lint a batch of Trivia questions with intra-batch duplicate/near-duplicate
 * detection enabled by default, batch-wide slot distribution (including small
 * batch all-same-slot skew), and longest-answer bias rate.
 */
export function lintTriviaQuestionBatch(questions = [], existingPrompts = [], opts = {}) {
    const list = Array.isArray(questions) ? questions : [];
    const baseExisting = Array.isArray(existingPrompts) ? existingPrompts : [];
    const seenInBatch = [];
    const results = [];
    let intraBatchDuplicateCount = 0;

    for (let idx = 0; idx < list.length; idx += 1) {
        const q = list[idx];
        const combinedExisting = seenInBatch.length > 0 ? [...baseExisting, ...seenInBatch] : baseExisting;
        const result = lintTriviaQuestion(q, combinedExisting, opts);
        // Check specifically if this item duplicated an earlier item in the same batch
        if (seenInBatch.length > 0 && result.warnings.includes('near_duplicate_prompt')) {
            const qText = String(q?.question || '').trim();
            const qNorm = normalizePromptText(qText);
            const qTokens = tokenizePrompt(qText);
            const dupInBatch = seenInBatch.some((prev) => {
                const prevNorm = normalizePromptText(prev.question);
                return (qNorm && prevNorm && qNorm === prevNorm)
                    || computePromptJaccard(qTokens, prev.question) >= LINTER_LIMITS.nearDuplicateJaccardThreshold;
            });
            if (dupInBatch) {
                intraBatchDuplicateCount += 1;
                if (!result.warnings.includes('duplicate_in_batch')) {
                    result.warnings.push('duplicate_in_batch');
                }
            }
        }
        results.push(result);
        const promptText = String(q?.question || '').trim();
        if (promptText.length >= 12) {
            seenInBatch.push({
                id: q?.id || `batch[${idx}]`,
                question: promptText,
                __allowSameId: true,
            });
        }
    }

    const slotCounts = [0, 0, 0, 0];
    let validSlotCount = 0;
    let longestCorrectCount = 0;

    list.forEach((q, idx) => {
        const ci = Number.isInteger(q?.correct_index) ? q.correct_index : q?.correctIndex;
        const optLen = Array.isArray(q?.options) ? q.options.length : 0;
        if (Number.isInteger(ci) && ci >= 0 && ci < optLen) {
            while (slotCounts.length <= ci) slotCounts.push(0);
            slotCounts[ci] += 1;
            validSlotCount += 1;
        }
        if (results[idx]?.isLongestCorrect) longestCorrectCount += 1;
    });

    const batchWarnings = [];
    if (intraBatchDuplicateCount > 0) {
        batchWarnings.push(`batch_intra_duplicates_${intraBatchDuplicateCount}`);
    }
    if (
        list.length >= LINTER_LIMITS.minSmallBatchAllSameSlotSize &&
        validSlotCount >= LINTER_LIMITS.minSmallBatchAllSameSlotSize &&
        Math.max(...slotCounts) === validSlotCount
    ) {
        batchWarnings.push('batch_all_same_slot');
    }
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
        pokerTruthIssueCount: results.filter((r) => r.pokerTruthDefects.length > 0).length,
        intraBatchDuplicateCount,
        slotCounts,
        longestCorrectRate: list.length > 0 ? Math.round((longestCorrectCount / list.length) * 100) / 100 : 0,
        batchWarnings,
        results,
    };
}

export default lintTriviaQuestion;

// Numbering changed between editions. Verify explicit topic references
// against the cited edition, never infer a ruling from the selected option.
// https://alinenkarl.net/poker-tda-2024 and https://www.pokertda.com/view-poker-tda-rules/
function invalidTdaCitation(text) {
    if (!/\bTDA\b/i.test(text) || !/\brule\s*#?\d/i.test(text)) return false;
    const edition = /\b2024\b/.test(text) ? 2024 : 2026;
    const topics = [
        [/\bcards speak\b/i, 12, 13],
        [/\bchip race\b/i, 24, 26],
        [/\bdead button\b/i, 32, 34],
        [/\bmethods of raising\b/i, 42, 44],
        [/\braise amounts\b/i, 43, 45],
        [/\bstring bets?\b/i, 56, 58],
        [/\bverbal declarations? in turn are (?:strictly )?binding\b/i, 50, 52],
    ];
    // Multiple rules can be relevant to a hand. Check the named heading
    // in that case, without applying a single citation to the entire hand.
    const citations = [...text.matchAll(/\brule\s*#?(\d+)\b/gi)];
    const singleRule = new Set(citations.map(m => m[1])).size === 1;
    return citations.some(match => {
        const number = Number(match[1]);
        const context = singleRule ? text : text.slice(match.index + match[0].length).match(/^\s*[:(]\s*([^),.]+)/)?.[1] || '';
        if (/show one,? show all/i.test(context) && (number === 68 || number === 70)) return true;
        return topics.some(([topic, oldRule, currentRule]) =>
            topic.test(context) && number !== (edition === 2024 ? oldRule : currentRule));
    });
}

// Match a held card repeated in the dealt board, but allow a later reference
// to a blocker or the same card in two alternative starting hands.
export function answerClues(prompt, options, index, explanation = '') {
    if (!Number.isInteger(index) || !options[index] || options.length < 2) return [];
    const issues = choiceWarnings(options, index);
    if (invalidTdaCitation(`${prompt} ${explanation}`)) issues.push('incorrect_tda_citation');
    const question = String(prompt ?? '');
    const correct = options[index].trim();
    if (/why is (calling|raising|folding) mandatory/i.test(question)
        || (/at showdown/i.test(question) && /what must you do/i.test(question)
            && options.some(s => /can muck/i.test(s)) && !/to (win|claim)/i.test(question))) {
        issues.push('ambiguous_obligation');
    }
    // Heads-up the button is also the small blind. Three-handed the
    // button is UTG. Without the table size, several labels can fit.
    if (/\b(?:acts? first|first to act)\b/i.test(question)
        && /\b(?:pre[- ]?flop|before the flop)\b/i.test(question)
        && !/heads?[- ]up|handed|\b(?:players|seats|straddle)\b/i.test(question)
        && options.some(s => /under the gun|\bUTG\b/i.test(s))
        && options.some(s => /button|small blind/i.test(s))) {
        issues.push('unspecified_table_size');
    }
    if (/\b(?:best known for|most popular|most iconic)\b/i.test(question)
        && !/according to|as ranked by|by (?:entries|volume|attendance)/i.test(question)) {
        issues.push('unqualified_superlative');
    }
    if (/\bMDF\b/i.test(question) && /calls? down/i.test(question)
        && !/no rais|cannot raise|never rais|only calls?|call[- ]or[- ]fold/i.test(question)) {
        issues.push('defense_not_call_frequency');
    }
    // A unique unit or equation can identify the key without any poker reasoning.
    for (const pattern of [/\d\s*%/, /\b[a-z]\s*\/\s*\([a-z]\s*[+-]\s*\d/i]) {
        if (pattern.test(correct) && options.filter(o => pattern.test(o)).length === 1) {
            issues.push('unique_answer_notation');
            break;
        }
    }
    if (/multiple chips/i.test(question) && /50\s*%/.test(question)
        && !/denominations?|smallest chip|remov(?:e|ing)|chips? of|each worth|\d+\s*[x×]\s*\d+/i.test(question)) {
        issues.push('unspecified_chip_breakdown');
    }
    if (/what hands should you (?:typically )?open[- ]raise/i.test(question)
        && !/chart|range from|according to|solver/i.test(question)) {
        issues.push('unspecified_opening_model');
    }
    if (options.some(o => /award double chips for folding/i.test(o))) {
        issues.push('implausible_fold_reward');
    }
    issues.push(...contextClues(question, options, index));
    issues.push(...omahaDefects(question, correct, explanation));
    const others = options.filter((_, i) => i !== index);
    if (hasLongParenthetical(correct) && others.every(o => !hasAnyParentheses(o))) {
        issues.push('correct_option_parenthetical_leak');
    }
    if (/([2-9TJQKA][♥♦♣♠])(?:[2-9TJQKA][♥♦♣♠])? on (?:a |the )?(?:[2-9TJQKA][♥♦♣♠]){0,4}\1/i.test(question)) {
        issues.push('repeated_card_review');
    }
    const normalize = s => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}%]+/gu, ' ').trim();
    const text = ' ' + normalize(question) + ' ';
    const answer = normalize(correct);
    // Short numbers, action words and player labels can be necessary inputs.
    // Explicit solutions, distinctive phrases and named inductee years cannot.
    if (answer && (text.includes(' correct answer is ' + answer + ' ')
        || (/^\d{4}$/.test(answer) && text.includes(' ' + answer + ' inductee '))
        || (answer.split(' ').length >= 2 && /\p{L}{3}/u.test(answer)
            && !/^player [a-z]$/.test(answer) && text.includes(' ' + answer + ' ')
            && !others.some(o => text.includes(' ' + normalize(o) + ' '))))) {
        issues.push('answer_disclosed');
    }
    return issues;
}

function optionIdentity(value) {
    const key = value.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu, ' ')
        .replace(/[’‘]/gu, "'").replace(/[‐‑–−]/gu, '-').replace(/[.!?]+$/u, '')
        .replace(/(\d),(?=\d{3}(?:\D|$))/gu, '$1');
    const numeric = key.match(/^(\$?)([+-]?\d+(?:\.\d+)?)\s*(%|bb|big blinds?|chips?)?$/u);
    if (!numeric) return key;
    const [, currency, quantity, unit = ''] = numeric;
    return currency + Number(quantity) + unit.replace(/^big blinds?$/, 'bb').replace(/^chips$/, 'chip');
}

function choiceWarnings(options, index) {
    const issues = [];
    if (new Set(options.map(optionIdentity)).size < options.length) issues.push('equivalent_choices');
    if (options.some(s => /(?:^[✓✔]|^(?:correct|best|optimal|recommended|gto)\s*[-:—]|\((?:correct|best|optimal|recommended|gto)\)\s*$|[✓✔]\s*$)/iu.test(s.trim()))) issues.push('grading_label');
    if (options.some(s => /^(?:(?:all|none|both) of the above|(?:both|either) [a-f] (?:and|or) [a-f]|(?:option|choice|answer) [a-f0-9])\b/i.test(s.trim()))) issues.push('position_dependent_answer');
    // When all distractors use sweeping claims, a player can pick the
    // qualified statement without knowing the subject. Ignore 'all-in'.
    const absolute = /\b(always|never|must|every|only|impossible|automatically|guarantees?|any|all(?![- ]in\b)|forfeits?|prohibited|disallows?|cannot|immune|forced|forces|prevents?|illegal|unbeatable|ever|not permitted)\b/i;
    if (options.length >= 4 && options.every((s, i) => absolute.test(s) === (i !== index))) {
        issues.push('absolute_distractors');
    }
    if (options.length >= 3 && options[index]) {
        const other = options.filter((_, i) => i !== index).map(s => [...s.trim()].length);
        const length = [...options[index].trim()].length;
        const typical = median(other);
        if (length > Math.max(...other) && typical > 0 && length >= typical * LINTER_LIMITS.longestCorrectRatioThreshold && length - typical >= 16) {
            issues.push('length_giveaway');
        }
    }
    return issues;
}
