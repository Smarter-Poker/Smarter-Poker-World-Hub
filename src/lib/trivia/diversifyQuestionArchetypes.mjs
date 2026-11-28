/**
 * TRIVIA ARCHETYPE DIVERSIFIER — Session Seat / Street / Category Balancing
 * =========================================================================
 * Pure ESM, zero external dependencies, deterministic & non-mutating.
 *
 * Classifies each poker trivia question by `{ heroSeat, street, category }`
 * and greedily orders a candidate pool so a dealt session never clusters
 * back-to-back identical `(heroSeat, street)` spots (for example repeated
 * Button vs Big Blind river scenarios) when diverse seats or streets exist.
 */

const CANONICAL_SEAT_MAP = Object.freeze({
    UTG: 'UTG',
    'UTG+1': 'UTG',
    'UTG+2': 'UTG',
    EP: 'UTG',
    'UNDER THE GUN': 'UTG',
    'UNDER-THE-GUN': 'UTG',
    'EARLY POSITION': 'UTG',
    MP: 'MP',
    'MP+1': 'MP',
    LJ: 'MP',
    LOJACK: 'MP',
    'LO-JACK': 'MP',
    'MIDDLE POSITION': 'MP',
    HJ: 'HJ',
    HIJACK: 'HJ',
    'HI-JACK': 'HJ',
    CO: 'CO',
    CUTOFF: 'CO',
    'CUT-OFF': 'CO',
    'CUT OFF': 'CO',
    BTN: 'BTN',
    BUTTON: 'BTN',
    'DEALER BUTTON': 'BTN',
    SB: 'SB',
    'SMALL BLIND': 'SB',
    BB: 'BB',
    'BIG BLIND': 'BB',
});

const CANONICAL_STREETS = new Set(['preflop', 'flop', 'turn', 'river']);

// Case-sensitive abbreviations + case-insensitive spelled-out poker seat names.
const SEAT_ABBREV_SRC = 'UTG\\+2|UTG\\+1|UTG|EP|MP\\+1|MP|LJ|HJ|CO|BTN|SB|BB';
const SEAT_SPELLED_SRC =
    'under[-\\s]the[-\\s]gun|early\\s+position|middle\\s+position|lo-?jack|hi-?jack|cut-?off|cut\\s+off|cutoff|dealer\\s+button|button|small\\s+blind|big\\s+blind';
const SEAT_ANY_SRC = `${SEAT_ABBREV_SRC}|${SEAT_SPELLED_SRC}`;

function normalizeSeat(raw) {
    if (typeof raw !== 'string') return null;
    const cleaned = raw.trim().replace(/\s+/g, ' ').toUpperCase();
    return CANONICAL_SEAT_MAP[cleaned] || null;
}

function normalizeStreet(raw) {
    if (typeof raw !== 'string') return null;
    const cleaned = raw.trim().toLowerCase().replace(/[\s_-]+/g, '');
    if (CANONICAL_STREETS.has(cleaned)) return cleaned;
    return null;
}

function readMetadataField(question, keys) {
    if (!question || typeof question !== 'object') return null;
    const sources = [
        question.strategyContext,
        question.strategy_context,
        question.engine_metadata?.scenario,
        question.engine_metadata?.context,
        question.engine_metadata,
        question,
    ];
    for (const src of sources) {
        if (!src || typeof src !== 'object') continue;
        for (const key of keys) {
            if (typeof src[key] === 'string' && src[key].trim()) {
                return src[key];
            }
        }
    }
    return null;
}

function extractHeroSeatFromText(text) {
    if (!text) return 'general';

    // 1. Direct "you / hero ... in/on/from/as <SEAT>" phrasing in the same sentence.
    const heroAfterRe = new RegExp(
        `\\b(?:you(?:'re|\\s+are)?|hero)\\b[^.?!]{0,65}?\\b(?:in|on|from|at|defending|sitting\\s+in|playing\\s+(?:in|from)|as)\\s+(?:the\\s+|your\\s+)?(${SEAT_ANY_SRC})\\b`,
        'i'
    );
    const heroAfterMatch = text.match(heroAfterRe);
    if (heroAfterMatch) {
        const seat = normalizeSeat(heroAfterMatch[1]);
        if (seat) return seat;
    }

    // 2. Direct "you / hero <SEAT>" compact phrasing (e.g. "You are UTG", "Hero CO holds...").
    const heroDirectRe = new RegExp(
        `\\b(?:you(?:'re|\\s+are)?|hero)\\s+(?:the\\s+)?(${SEAT_ANY_SRC})\\b`,
        'i'
    );
    const heroDirectMatch = text.match(heroDirectRe);
    if (heroDirectMatch) {
        const seat = normalizeSeat(heroDirectMatch[1]);
        if (seat) return seat;
    }

    // 3. Leading seat clause: "On the Button, you open..." / "In the BB, hero holds..." / "From CO you raise..."
    const seatBeforeHeroRe = new RegExp(
        `\\b(?:in|on|from|as)\\s+(?:the\\s+)?(${SEAT_ANY_SRC})\\b[^.?!]{0,35}?\\b(?:you(?:'re|\\s+are)?|hero)\\b`,
        'i'
    );
    const seatBeforeHeroMatch = text.match(seatBeforeHeroRe);
    if (seatBeforeHeroMatch) {
        const seat = normalizeSeat(seatBeforeHeroMatch[1]);
        if (seat) return seat;
    }

    // 4. Final question prompt explicitly naming the acting seat: "What should BTN do?" / "Best play for the BB?"
    const lastBreak = Math.max(text.lastIndexOf('.'), text.lastIndexOf('\n'));
    const finalSentence = text.slice(lastBreak + 1);
    const askedSeatRe = new RegExp(
        `\\b(?:should|for|as)\\s+(?:the\\s+)?(${SEAT_ANY_SRC})\\b`,
        'i'
    );
    const askedSeatMatch = finalSentence.match(askedSeatRe);
    if (askedSeatMatch) {
        const seat = normalizeSeat(askedSeatMatch[1]);
        if (seat) return seat;
    }

    // 5. Matchup header convention: "BTN vs BB" -> BTN, "BB vs BTN" -> BB.
    const matchupRe = new RegExp(
        `\\b(${SEAT_ANY_SRC})\\s+(?:vs\\.?|versus)\\s+(?:the\\s+)?(${SEAT_ANY_SRC})\\b`,
        'i'
    );
    const matchupMatch = text.match(matchupRe);
    if (matchupMatch) {
        const seat = normalizeSeat(matchupMatch[1]);
        if (seat) return seat;
    }

    // 6. Fallback: first case-sensitive seat abbreviation or spelled-out poker seat in prose.
    const abbrevFallback = text.match(new RegExp(`\\b(${SEAT_ABBREV_SRC})\\b`));
    if (abbrevFallback) {
        const seat = normalizeSeat(abbrevFallback[1]);
        if (seat) return seat;
    }
    const spelledFallback = text.match(
        /\b(under[-\s]the[-\s]gun|early\s+position|middle\s+position|lo-?jack|hi-?jack|cut-?off|cut\s+off|cutoff|on\s+the\s+button|dealer\s+button|small\s+blind|big\s+blind)\b/i
    );
    if (spelledFallback) {
        const raw = spelledFallback[1].replace(/^on\s+the\s+/i, '');
        const seat = normalizeSeat(raw);
        if (seat) return seat;
    }

    return 'general';
}

function extractStreetFromText(text, heroSeat) {
    if (!text) return 'general';

    // Explicit 5-card / 4-card / 3-card board runout check.
    const cardToken = '(?:10|[AKQJT2-9])[shdc♠♣♥♦]';
    const boardSeqRe = new RegExp(
        `\\b(?:flop|board|runout)\\b[^.?!]{0,25}?((?:${cardToken})(?:[\\s,\\-\\/]+(?:${cardToken})){2,4})`,
        'i'
    );
    const boardMatch = text.match(boardSeqRe);
    const boardCardCount = boardMatch
        ? (boardMatch[1].match(new RegExp(cardToken, 'g')) || []).length
        : 0;

    // Strip non-current-street future references like "by the river", "turn and river", "see a flop".
    const sanitized = text
        .replace(/\b(?:by|before|until)\s+the\s+river\b/gi, ' ')
        .replace(/\bturn\s+and\s+river\b/gi, ' ')
        .replace(/\b(?:see|seeing|saw)\s+(?:a|the)\s+flop\b/gi, ' ')
        .replace(/\bbefore\s+the\s+flop\b/gi, ' ')
        .replace(/\b(?:your|in|out\s+of)\s+turn\b/gi, ' ')
        .replace(/\bturn\s+(?:your|his|her|their|this|it|into|over)\b/gi, ' ');

    const isRiver =
        boardCardCount >= 5
        || /\b(?:on\s+the\s+river|river\s+(?:is|was|comes?|came|brings?|brought|falls?|fell|card|spot|decision|bet|shove|jam|check|board|call|raise|overbet|bluff|value|action|:)|5th\s+street|final\s+board|complete\s+board)\b/i.test(sanitized)
        || (/\briver\b/i.test(sanitized) && !/\b(?:on\s+the\s+flop|on\s+the\s+turn)\b/i.test(sanitized));
    if (isRiver) return 'river';

    const isTurn =
        boardCardCount === 4
        || /\b(?:on\s+the\s+turn|turn\s+(?:is|was|comes?|came|brings?|brought|falls?|fell|card|spot|decision|bet|shove|jam|check|board|barrel|probe|action|:)|4th\s+street)\b/i.test(sanitized)
        || (/\bturn\b/i.test(sanitized) && !/\bon\s+the\s+flop\b/i.test(sanitized));
    if (isTurn) return 'turn';

    const isFlop =
        boardCardCount === 3
        || /\b(?:on\s+the\s+flop|flop\s+(?:is|was|comes?|came|brings?|brought|falls?|fell|cards?|texture|spot|decision|bet|c-?bet|check|board|action|:)|(?:dry|wet|paired|monotone|rainbow|two-?tone)\s+(?:flop|board)|board\s*:)\b/i.test(sanitized)
        || /\bflop\b/i.test(sanitized);
    if (isFlop) return 'flop';

    const isPreflop =
        /\b(?:pre-?flop|open-?raises?|open-?shoves?|3-?bets?|4-?bets?|5-?bets?|cold-?calls?|squeezes?|limps?|push[-/]fold|steal(?:ing)?\s+(?:the\s+)?blinds|defend(?:ing)?\s+(?:the\s+|your\s+)?(?:BB|big\s+blind)|folds?\s+to\s+(?:you|hero))\b/i.test(sanitized)
        || heroSeat !== 'general';
    if (isPreflop) return 'preflop';

    return 'general';
}

/**
 * Classify a trivia question by its poker archetype `{ heroSeat, street, category }`.
 *
 * @param {object|string} question - question row or raw text
 * @returns {{ heroSeat: string, street: string, category: string }}
 */
export function classifyQuestionArchetype(question) {
    const qText = typeof question === 'string'
        ? question
        : (typeof question?.question === 'string' ? question.question : '');

    const category = typeof question?.category === 'string' && question.category.trim()
        ? question.category.trim().toLowerCase()
        : 'general';

    const metaSeat = normalizeSeat(
        readMetadataField(question, ['heroPosition', 'hero_position', 'position'])
    );
    const heroSeat = metaSeat || extractHeroSeatFromText(qText);

    const metaStreet = normalizeStreet(readMetadataField(question, ['street']));
    const street = metaStreet || extractStreetFromText(qText, heroSeat);

    return { heroSeat, street, category };
}

/**
 * Greedily select `count` questions from a candidate pool while penalizing
 * consecutive identical `(heroSeat, street)` archetypes and consecutive
 * identical `heroSeat` spots (plus street/category clustering and session-wide
 * frequency skew).
 *
 * Preserves exact question object references untouched, never mutates the input
 * array, and never returns fewer than `Math.min(count, questions.length)` items.
 *
 * @param {object[]} questions - shuffled candidate pool
 * @param {number} [count=questions.length] - number of questions to select
 * @returns {object[]} diversified selection preserving exact question objects
 */
export function diversifyQuestionArchetypes(questions, count) {
    if (!Array.isArray(questions) || questions.length === 0) return [];

    const targetCount = count === undefined || count === null
        ? questions.length
        : Math.min(Math.max(0, Math.floor(Number(count) || 0)), questions.length);
    if (targetCount === 0) return [];

    const candidates = questions.map((item, idx) => {
        const arch = classifyQuestionArchetype(item);
        const isSpecific = arch.heroSeat !== 'general' || arch.street !== 'general';
        return {
            item,
            idx,
            heroSeat: arch.heroSeat,
            street: arch.street,
            category: arch.category,
            pairKey: `${arch.heroSeat}|${arch.street}`,
            isSpecific,
            used: false,
        };
    });

    const selected = [];
    const selectedEntries = [];
    const pairCounts = new Map();
    const seatCounts = new Map();
    const streetCounts = new Map();
    const categoryCounts = new Map();
    const remainingPairCounts = new Map();
    const remainingSeatCounts = new Map();
    const remainingStreetCounts = new Map();

    for (const c of candidates) {
        if (c.isSpecific) {
            remainingPairCounts.set(c.pairKey, (remainingPairCounts.get(c.pairKey) || 0) + 1);
        }
        if (c.heroSeat !== 'general') {
            remainingSeatCounts.set(c.heroSeat, (remainingSeatCounts.get(c.heroSeat) || 0) + 1);
        }
        if (c.street !== 'general') {
            remainingStreetCounts.set(c.street, (remainingStreetCounts.get(c.street) || 0) + 1);
        }
    }

    // Bound per-step greedy lookahead for very large pools while always
    // scanning the full pool for typical deck sizes (<= 300).
    const maxGreedySteps = Math.min(targetCount, 300);

    for (let step = 0; step < maxGreedySteps; step++) {
        const prev = step > 0 ? selectedEntries[step - 1] : null;
        const prev2 = step > 1 ? selectedEntries[step - 2] : null;
        const remainingTotal = candidates.length - step;
        const remainingSlots = targetCount - step;

        let bestCandidate = null;
        let bestPenalty = Number.POSITIVE_INFINITY;

        for (let i = 0; i < candidates.length; i++) {
            const c = candidates[i];
            if (c.used) continue;

            let penalty = 0;
            const repeatsPair = Boolean(prev && c.isSpecific && prev.pairKey === c.pairKey);
            const repeatsSeat = Boolean(prev && c.heroSeat !== 'general' && prev.heroSeat === c.heroSeat);
            const repeatsStreet = Boolean(prev && c.street !== 'general' && prev.street === c.street);

            if (prev) {
                if (repeatsPair) {
                    penalty += 1000;
                }
                if (repeatsSeat) {
                    penalty += 400;
                }
                if (repeatsStreet) {
                    penalty += 120;
                }
                if (c.category !== 'general' && prev.category === c.category) {
                    penalty += 60;
                }
            }

            // Prevent tail-clustering: whenever an archetype must still fill at
            // least half of the remaining slots, prioritize scheduling it as
            // soon as it does not repeat prev (guarantees 0 consecutive repeats
            // whenever maxFreq <= Math.ceil(targetCount / 2)).
            if (c.isSpecific && !repeatsPair) {
                const remPair = remainingPairCounts.get(c.pairKey) || 0;
                const mustPlacePair = Math.max(0, remainingSlots - (remainingTotal - remPair));
                if (mustPlacePair > 0) {
                    if (2 * mustPlacePair - 1 >= remainingSlots) {
                        penalty -= 100000;
                    } else if (2 * mustPlacePair >= remainingSlots) {
                        penalty -= 5000;
                    }
                }
            }

            if (c.heroSeat !== 'general' && !repeatsSeat) {
                const remSeat = remainingSeatCounts.get(c.heroSeat) || 0;
                const mustPlaceSeat = Math.max(0, remainingSlots - (remainingTotal - remSeat));
                if (mustPlaceSeat > 0) {
                    if (2 * mustPlaceSeat - 1 >= remainingSlots) {
                        penalty -= 80000;
                    } else if (2 * mustPlaceSeat >= remainingSlots) {
                        penalty -= 4000;
                    }
                }
            }

            if (c.street !== 'general' && !repeatsStreet && !repeatsSeat && !repeatsPair) {
                const remStreet = remainingStreetCounts.get(c.street) || 0;
                const mustPlaceStreet = Math.max(0, remainingSlots - (remainingTotal - remStreet));
                if (mustPlaceStreet > 0) {
                    if (2 * mustPlaceStreet - 1 >= remainingSlots) {
                        penalty -= 2000;
                    } else if (2 * mustPlaceStreet >= remainingSlots) {
                        penalty -= 300;
                    }
                }
            }

            if (prev2) {
                if (c.isSpecific && prev2.pairKey === c.pairKey) {
                    penalty += 40;
                }
                if (c.heroSeat !== 'general' && prev2.heroSeat === c.heroSeat) {
                    penalty += 15;
                }
                if (c.street !== 'general' && prev2.street === c.street) {
                    penalty += 8;
                }
            }

            if (c.isSpecific) {
                penalty += (pairCounts.get(c.pairKey) || 0) * 35;
            }
            if (c.heroSeat !== 'general') {
                penalty += (seatCounts.get(c.heroSeat) || 0) * 20;
            }
            if (c.street !== 'general') {
                penalty += (streetCounts.get(c.street) || 0) * 10;
            }
            if (c.category !== 'general') {
                penalty += (categoryCounts.get(c.category) || 0) * 5;
            }

            if (penalty < bestPenalty) {
                bestPenalty = penalty;
                bestCandidate = c;
            }
        }

        if (!bestCandidate) break;

        bestCandidate.used = true;
        selected.push(bestCandidate.item);
        selectedEntries.push(bestCandidate);

        if (bestCandidate.isSpecific) {
            pairCounts.set(bestCandidate.pairKey, (pairCounts.get(bestCandidate.pairKey) || 0) + 1);
            remainingPairCounts.set(
                bestCandidate.pairKey,
                Math.max(0, (remainingPairCounts.get(bestCandidate.pairKey) || 0) - 1)
            );
        }
        if (bestCandidate.heroSeat !== 'general') {
            seatCounts.set(bestCandidate.heroSeat, (seatCounts.get(bestCandidate.heroSeat) || 0) + 1);
            remainingSeatCounts.set(
                bestCandidate.heroSeat,
                Math.max(0, (remainingSeatCounts.get(bestCandidate.heroSeat) || 0) - 1)
            );
        }
        if (bestCandidate.street !== 'general') {
            streetCounts.set(bestCandidate.street, (streetCounts.get(bestCandidate.street) || 0) + 1);
            remainingStreetCounts.set(
                bestCandidate.street,
                Math.max(0, (remainingStreetCounts.get(bestCandidate.street) || 0) - 1)
            );
        }
        if (bestCandidate.category !== 'general') {
            categoryCounts.set(bestCandidate.category, (categoryCounts.get(bestCandidate.category) || 0) + 1);
        }
    }

    // If caller requested more than maxGreedySteps from a massive pool, append remaining in order.
    if (selected.length < targetCount) {
        for (let i = 0; i < candidates.length && selected.length < targetCount; i++) {
            if (!candidates[i].used) {
                candidates[i].used = true;
                selected.push(candidates[i].item);
            }
        }
    }

    return selected;
}
