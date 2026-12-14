/**
 * Deterministic Distractor Coaching Builder
 *
 * Pure ESM module that produces concise, truthful, poker-accurate
 * "Why The Other Options Miss" coaching bullets for every non-correct option
 * strictly grounded in the verified explanation and option contrast.
 * Never fabricates external facts, numbers, or rulings.
 */

export const DISTRACTOR_COACHING_TITLE = 'Why The Other Options Miss';

const OPTION_LETTERS = Object.freeze(['A', 'B', 'C', 'D', 'E', 'F']);

const FACTUAL_CATEGORIES = new Set([
    'poker_history',
    'famous_hands',
    'player_profiles',
    'tournament_facts',
]);

const PASSIVE_ACTIONS = new Set(['fold', 'check', 'limp', 'call', 'flat', 'stand']);
const AGGRESSIVE_ACTIONS = new Set(['bet', 'raise', 'shove', 'jam', 'all-in', '3-bet', '4-bet', 'open', 'pot', 're-pot', 'reraise', 'complete']);

const STOPWORDS = new Set([
    'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'when', 'your',
    'they', 'their', 'only', 'more', 'less', 'than', 'have', 'been', 'will',
    'must', 'does', 'not', 'are', 'was', 'were', 'has', 'had', 'can', 'you',
    'all', 'any', 'but', 'out', 'off', 'one', 'two', 'per', 'use', 'using',
    'card', 'cards', 'hand', 'hands', 'pot', 'bet', 'bets', 'player', 'players',
]);

function sanitizeText(raw) {
    if (typeof raw !== 'string') return '';
    return raw
        .replace(/[\u2014\u2013]/g, '-')
        .replace(/\s+/g, ' ')
        .trim();
}

function splitSentences(text) {
    const clean = sanitizeText(text);
    if (!clean) return [];
    // Never split inside decimal numbers (0.5, 2.5bb), domain names (Smarter.Poker), or "vs."
    const parts = clean
        .split(/(?<!\bvs)(?<!\d)(?<=[.!?])\s+(?=[A-Z0-9"'(])/i)
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
    return parts.length > 0 ? parts : [clean];
}

function ensureSentenceEnding(text) {
    const clean = sanitizeText(text);
    if (!clean) return '';
    return /[.!?]$/.test(clean) ? clean : `${clean}.`;
}

function clipText(text, maxChars = 210) {
    const clean = sanitizeText(text);
    if (clean.length <= maxChars) return clean;
    const clipped = clean.slice(0, maxChars - 1).trim();
    const lastSpace = clipped.lastIndexOf(' ');
    const base = lastSpace > maxChars * 0.6 ? clipped.slice(0, lastSpace) : clipped;
    return `${base.replace(/[,;:\-]+$/, '')}.`;
}

function extractLeadingNumber(text) {
    const clean = sanitizeText(text);
    const match = clean.match(/(?:\$)?(\d+(?:,\d{3})*(?:\.\d+)?)\s*(%|bb|outs|million|m\b|k\b|chips|bracelets|cards|street)?/i);
    if (!match) return null;
    const rawNum = Number.parseFloat(match[1].replace(/,/g, ''));
    if (!Number.isFinite(rawNum)) return null;
    const unit = (match[2] || '').toLowerCase();
    let scaled = rawNum;
    if (unit === 'million' || unit === 'm') scaled = rawNum * 1_000_000;
    else if (unit === 'k') scaled = rawNum * 1_000;
    return { value: scaled, raw: match[1], unit };
}

function extractLeadingAction(text) {
    const clean = sanitizeText(text).toLowerCase();
    const multiMatch = clean.match(/^(all-in|3-bet|4-bet|re-pot|check-raise|check-call|stand\s+pat|open-shove|open-raise|min-raise|half-pot|pot-size)/);
    if (multiMatch) {
        const token = multiMatch[1];
        if (token === 'stand pat') return 'stand';
        if (token === 'check-raise' || token === 'open-shove' || token === 'open-raise' || token === 'min-raise') return 'raise';
        if (token === 'check-call') return 'call';
        if (token === 'half-pot' || token === 'pot-size') return 'bet';
        return token;
    }
    const firstWord = clean.split(/[\s,:/-]+/)[0] || '';
    if (PASSIVE_ACTIONS.has(firstWord) || AGGRESSIVE_ACTIONS.has(firstWord)) {
        return firstWord;
    }
    return null;
}

function extractDistinctiveTokens(optionText, correctText) {
    const correctTokens = new Set(
        sanitizeText(correctText)
            .toLowerCase()
            .replace(/[^a-z0-9\s]/g, ' ')
            .split(/\s+/)
            .filter((t) => t.length >= 4 && !STOPWORDS.has(t)),
    );
    return sanitizeText(optionText)
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((t) => t.length >= 4 && !STOPWORDS.has(t) && !correctTokens.has(t));
}

function findDirectRefutationSentence(sentences, optionText, correctText) {
    if (!sentences.length) return null;
    const distinctTokens = extractDistinctiveTokens(optionText, correctText);
    if (distinctTokens.length === 0) return null;
    for (const sentence of sentences) {
        const lower = sentence.toLowerCase();
        const hits = distinctTokens.filter((tok) => lower.includes(tok));
        if (hits.length > 0 && /\b(?:not|never|instead|rather|incorrect|wrong|loses|misses|fails|forfeits|cannot|can't|only|under|over|too|less|more)\b/i.test(lower)) {
            return ensureSentenceEnding(sentence);
        }
    }
    return null;
}

function pickGroundingSentence(sentences) {
    if (!sentences.length) return '';
    return ensureSentenceEnding(sentences[0]);
}

function buildSingleCoachingNote({
    optionText,
    correctText,
    sentences,
    category,
}) {
    const directRefutation = findDirectRefutationSentence(sentences, optionText, correctText);
    if (directRefutation) {
        return {
            reason: clipText(directRefutation),
            contrastType: 'direct_explanation',
        };
    }

    const grounding = pickGroundingSentence(sentences);
    const optNum = extractLeadingNumber(optionText);
    const corrNum = extractLeadingNumber(correctText);
    if (
        optNum &&
        corrNum &&
        optNum.unit === corrNum.unit &&
        optNum.value !== corrNum.value
    ) {
        const direction = optNum.value > corrNum.value ? 'Overstates' : 'Understates';
        const contrastType = optNum.value > corrNum.value ? 'numeric_high' : 'numeric_low';
        const lead = `${direction} the figure compared to ${correctText}.`;
        return {
            reason: clipText(grounding ? `${lead} ${grounding}` : lead),
            contrastType,
        };
    }

    const optAction = extractLeadingAction(optionText);
    const corrAction = extractLeadingAction(correctText);
    if (optAction && corrAction) {
        let lead = '';
        if (optAction === 'fold' && corrAction !== 'fold') {
            lead = `Too passive here - folding surrenders value or equity where ${correctText} is supported.`;
        } else if (PASSIVE_ACTIONS.has(optAction) && AGGRESSIVE_ACTIONS.has(corrAction)) {
            lead = `Too passive here - this line misses value or fold equity compared to ${correctText}.`;
        } else if (AGGRESSIVE_ACTIONS.has(optAction) && corrAction === 'fold') {
            lead = `Too aggressive here - committing chips runs into stronger holdings where ${correctText} is correct.`;
        } else if (AGGRESSIVE_ACTIONS.has(optAction) && PASSIVE_ACTIONS.has(corrAction)) {
            lead = `Overplays the spot - pressing chips narrows the opposing range where ${correctText} performs better.`;
        } else {
            lead = `Uses a weaker line or sizing than ${correctText}.`;
        }
        return {
            reason: clipText(grounding ? `${lead} ${grounding}` : lead),
            contrastType: 'action_contrast',
        };
    }

    if (category === 'rule_knowledge') {
        const lead = `Conflicts with the official ruling (${correctText}).`;
        return {
            reason: clipText(grounding ? `${lead} ${grounding}` : lead),
            contrastType: 'rule_contrast',
        };
    }

    if (FACTUAL_CATEGORIES.has(category)) {
        const lead = `Does not match the verified record (${correctText}).`;
        return {
            reason: clipText(grounding ? `${lead} ${grounding}` : lead),
            contrastType: 'factual_contrast',
        };
    }

    const lead = `Falls short of the supported poker play (${correctText}).`;
    return {
        reason: clipText(grounding ? `${lead} ${grounding}` : lead),
        contrastType: 'strategy_contrast',
    };
}

/**
 * Generate concise, truthful coaching bullets explaining why every non-correct
 * option misses for a verified trivia question.
 *
 * @param {object} params
 * @param {string} [params.question]
 * @param {string[]} params.options
 * @param {number} params.correctIndex
 * @param {string} [params.explanation]
 * @param {string} [params.category]
 * @param {string} [params.difficulty]
 * @returns {Array<{ index: number, optionLetter: string, label: string, heading: string, optionText: string, reason: string, contrastType: string }>}
 */
export function buildDistractorCoachingNotes({
    question = '',
    options = [],
    correctIndex = -1,
    explanation = '',
    category = '',
    difficulty = '',
} = {}) {
    if (!Array.isArray(options) || options.length < 2) {
        return [];
    }
    if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= options.length) {
        return [];
    }

    const correctText = sanitizeText(options[correctIndex]);
    if (!correctText) {
        return [];
    }

    const safeCategory = typeof category === 'string' ? category.trim().toLowerCase() : '';
    const sentences = splitSentences(explanation);
    // Keep unused parameters explicitly referenced for lint cleanliness while
    // ensuring zero hallucinated claims beyond verified inputs.
    void question;
    void difficulty;

    const notes = [];
    for (let idx = 0; idx < options.length; idx += 1) {
        if (idx === correctIndex) continue;
        const optText = sanitizeText(options[idx]);
        if (!optText) continue;

        const optionLetter = OPTION_LETTERS[idx] || String(idx + 1);
        const { reason, contrastType } = buildSingleCoachingNote({
            optionText: optText,
            correctText,
            sentences,
            category: safeCategory,
        });

        notes.push({
            index: idx,
            optionLetter,
            label: `Option ${optionLetter}`,
            heading: `Why Option ${optionLetter} Misses`,
            optionText: optText,
            reason,
            contrastType,
        });
    }

    return notes;
}

export default buildDistractorCoachingNotes;
