/**
 * PSYCHOLOGY QUESTION BANK
 * ===========================================================================
 * Deterministic question source for SCENARIO games (psy-001..psy-020 and
 * cash-020). These are authored concepts, not solver recommendations.
 * Bank membership is not individual approval: the trusted question-review
 * ledger must bind each exact served question before a player can see it.
 * Runtime selection is deterministic and does not generate new advice.
 *
 * Each raw question:
 *   q  - question text
 *   s  - scenario description (rendered above the question)
 *   o  - exactly 4 option strings, exactly one clearly best
 *   c  - index (0-3) of the correct option
 *   e  - 2-3 sentence explanation teaching the principle
 *   d  - difficulty 1-5
 *   m  - optional metadata { tiltLevel, emotionalState, triggerType }
 *        (PsychologyTiltControlUI renders a tilt meter when present)
 *
 * Bank contract:
 *   Every SCENARIO game bucket holds at least 30 distinct entries, because a
 *   Level 12 attempt requires 30 mastery hands (trainingMasteryMinimum) and
 *   the batch-preload route de-duplicates canonical question ids. The
 *   selector never pads a batch by repeating an entry: when a bucket is
 *   exhausted the caller receives fewer questions and must report the
 *   shortfall honestly rather than serve the same hand twice.
 *
 * Public API:
 *   getPsychologyQuestions(gameId, level, count, seenIds) -> formatted
 *   questions matching the training contract consumed by useGTOTrainer /
 *   GTOQuestionCard:
 *   { id, gameId, level, question, scenario: { isPsychology, description },
 *     options: [{ id, text }], correctAnswer, explanation,
 *     gtoFrequencies: { <optionId>: 0-100 }, difficulty, metadata? }
 * ===========================================================================
 */

const OPTION_IDS = ['a', 'b', 'c', 'd'];

// Data only. Keep the 21 scenario banks out of webpack's JavaScript parser.
// The JSON module ships in the same server bundle and keeps the original order.
import BANK from './psychologyQuestionBank.json' with { type: 'json' };

// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
// GENERAL POOL — fallback for unknown SCENARIO gameIds
// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
const GENERAL_POOL_KEYS = ['psy-001', 'psy-007', 'psy-014', 'psy-016'];

function buildGeneralPool() {
    const pool = [];
    for (const key of GENERAL_POOL_KEYS) {
        for (const raw of BANK[key]) pool.push(raw);
    }
    return pool;
}
const GENERAL_POOL = buildGeneralPool();

// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
// SELECTION + FORMATTING
// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

/** Map a training level (1-12) to an inclusive difficulty band. */
function difficultyBandForLevel(level) {
    const lvl = Math.min(12, Math.max(1, parseInt(level, 10) || 1));
    if (lvl <= 4) return [1, 2];
    if (lvl <= 8) return [2, 4];
    return [3, 5];
}

/** Format one raw bank entry into the standard training question contract. */
function stableGameSeed(gameId) {
    let hash = 2166136261;
    for (const char of String(gameId)) {
        hash ^= char.charCodeAt(0);
        hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
}

function formatQuestion(raw, idx, gameId, level) {
    // Put the correct answer in a stable, identity-derived slot. Raw BANK
    // order remains immutable, while every 30-question bank distributes its
    // correct slots 7/8 per a-d instead of teaching an answer-position tell.
    // Level, count, selection order and seenIds never affect this mapping.
    // These reviewed banks already have balanced, independently shuffled answer slots.
    // Preserve the authored order and keep legacy fingerprints unchanged elsewhere.
    const correctIndex = Object.hasOwn(BANK, gameId) && !['psy-001', 'psy-003', 'cash-020'].includes(gameId)
        ? raw.c : (idx + stableGameSeed(gameId)) % OPTION_IDS.length;
    const distractors = raw.o.filter((_, rawIndex) => rawIndex !== raw.c);
    const displayOptions = new Array(OPTION_IDS.length);
    displayOptions[correctIndex] = raw.o[raw.c];
    let distractorIndex = 0;
    for (let displayIndex = 0; displayIndex < displayOptions.length; displayIndex += 1) {
        if (displayIndex !== correctIndex) {
            displayOptions[displayIndex] = distractors[distractorIndex];
            distractorIndex += 1;
        }
    }
    const correctId = OPTION_IDS[correctIndex];
    const gtoFrequencies = {};
    OPTION_IDS.forEach((id) => { gtoFrequencies[id] = id === correctId ? 100 : 0; });

    const question = {
        id: `psych_${gameId}_${idx}`,
        gameId,
        level,
        question: raw.q,
        scenario: {
            isPsychology: true,
            description: raw.s,
        },
        options: displayOptions.map((text, i) => ({ id: OPTION_IDS[i], text })),
        correctAnswer: correctId,
        explanation: raw.e,
        gtoFrequencies,
        difficulty: raw.d,
        source: 'PSYCHOLOGY_BANK',
    };
    if (raw.m) question.metadata = raw.m;
    return question;
}

/**
 * Deterministically select psychology/scenario questions for a game.
 *
 * @param {string} gameId  - e.g. 'psy-001' or 'cash-020'
 * @param {number} level   - training level 1-12 (scales difficulty band)
 * @param {number} count   - how many questions to return
 * @param {string[]|Set<string>} seenIds - question ids to avoid when possible
 * @returns {Object[]} formatted questions; never more than the bucket holds
 *   (no entry is repeated to reach `count`)
 */
export function getPsychologyQuestions(gameId, level, count = 10, seenIds = []) {
    const bucket = BANK[gameId] || GENERAL_POOL;
    if (!bucket || bucket.length === 0) return [];

    const requested = Math.max(1, parseInt(count, 10) || 1);
    const [minDiff, maxDiff] = difficultyBandForLevel(level);
    const seen = seenIds instanceof Set ? seenIds : new Set(seenIds || []);

    // Index entries so ids stay stable regardless of filtering order
    const indexed = bucket.map((raw, idx) => ({ raw, idx }));

    // Prefer entries inside the level's difficulty band; widen if too few
    let eligible = indexed.filter((e) => e.raw.d >= minDiff && e.raw.d <= maxDiff);
    if (eligible.length < Math.min(requested, indexed.length)) eligible = indexed;

    // Deterministic rotation so different levels lead with different questions
    const lvl = Math.min(12, Math.max(1, parseInt(level, 10) || 1));
    const start = (lvl * 7) % eligible.length;
    const rotated = eligible.slice(start).concat(eligible.slice(0, start));

    // Unseen first, then seen again, never the same entry twice in one batch.
    // If the difficulty band leaves too few unseen questions, widen to unseen
    // questions from the whole bucket before returning anything already seen.
    const qid = (e) => `psych_${gameId}_${e.idx}`;
    const unseen = rotated.filter((e) => !seen.has(qid(e)));
    if (unseen.length < requested) {
        const included = new Set(unseen.map((e) => e.idx));
        for (const e of indexed) {
            if (!included.has(e.idx) && !seen.has(qid(e))) {
                unseen.push(e);
                included.add(e.idx);
            }
        }
    }
    const unseenIdx = new Set(unseen.map((e) => e.idx));
    const seenAgain = rotated.filter((e) => !unseenIdx.has(e.idx));
    const ordered = unseen.concat(seenAgain);

    return ordered.slice(0, requested).map((entry) => formatQuestion(entry.raw, entry.idx, gameId, lvl));
}

/** Number of distinct entries in a game's bucket (0 when the game has none). */
export function getPsychologyBankSize(gameId) {
    const bucket = BANK[gameId];
    return Array.isArray(bucket) ? bucket.length : 0;
}

/** List of gameIds with a dedicated bucket (useful for tests/tooling). */
export function getPsychologyGameIds() {
    return Object.keys(BANK);
}

export default { getPsychologyQuestions, getPsychologyGameIds, getPsychologyBankSize };
