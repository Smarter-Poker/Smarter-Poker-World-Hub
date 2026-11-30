#!/usr/bin/env node
/**
 * TRIVIA QA VALIDATION LAYER — Military-Grade Question Validator
 * ================================================================
 * AG-1 V12 Compliance Check — Zero Bad Questions Tolerated
 * 
 * Validates questions against:
 * 1. SYNC CHECK: correct_index matches explanation
 * 2. MATH CHECK: pot odds, equity, stack sizes, outs
 * 3. LOGIC CHECK: impossible options (raise vs all-in, etc)
 * 4. STRUCTURE CHECK: 4 options, valid index, non-empty fields
 * 5. QUALITY CHECK: scenario depth, explanation length
 * 
 * Usage:
 *   const { validateQuestion, validateBatch } = require('./trivia-qa-validator');
 *   const { valid, rejected, report } = validateBatch(questions);
 *   const { valid } = validateBatch(questions, { existingTexts: setOfNormalizedTexts });
 *
 * CROSS-FILE NOTE: src/lib/triviaValidator.js is the ESM twin of this file and
 * gates the API/cron paths. This copy stays CommonJS because bootstrap-trivia.js,
 * bootstrap-strategy-trivia.js and seed_missing_trivia.js `require()` it. The
 * two copies are kept rule-for-rule identical; when you change a rule here,
 * change it there.
 */

// ═══════════════════════════════════════════════════════════════════════════
// POKER CONSTANTS — Ground Truth
// ═══════════════════════════════════════════════════════════════════════════
const VALID_POSITIONS = ['UTG', 'UTG+1', 'UTG+2', 'MP', 'MP+1', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB', 'EP', 'LP'];
const SPELLED_OUT_POSITIONS = [
    'under the gun', 'under-the-gun',
    'middle position',
    'lojack', 'lo-jack',
    'hijack', 'hi-jack',
    'cutoff', 'cut-off', 'cut off',
    'button',
    'small blind', 'big blind',
    'early position', 'late position',
    'on the button', 'in the blinds',
    'in the sb', 'in the bb',
    'in the co', 'on the btn',
    'dealer', 'dealer button',
];
const RANKS = ['A', 'K', 'Q', 'J', 'T', '9', '8', '7', '6', '5', '4', '3', '2'];
const SUITS = ['♠', '♣', '♥', '♦', 's', 'c', 'h', 'd', '♤', '♧', '♡', '♢'];

// Categories that are strategy-based (need scenario validation)
const STRATEGY_CATEGORIES = ['mtt_situations', 'cash_game_situations', 'icm_chip_ev', 'gto_scenarios', 'gto_theory'];
const MATH_06_DEFECT_RE = /^(?:MADE_HAND_|DRAW_|TEXTURE_)/;
const LOGIC_16_DEFECT_RE = /^(?:GTO_DRY_DONK_BET|GTO_IMPOSSIBLE_DONK)\b/;
const LOGIC_17_DEFECT_RE = /^BLOCKER_NOT_ON_BOARD\b/;
const LOGIC_18_DEFECT_RE = /^ARBITRARY_MIXED_FREQ_OPTIONS\b/;

const STANDARD_BLIND_STRUCTURES = new Set([
    // Standard micro/small/mid/high cash game blinds
    '0.01/0.02', '0.02/0.05', '0.05/0.1', '0.1/0.25', '0.25/0.5', '0.5/1',
    '1/2', '1/3', '2/4', '2/5', '3/5', '3/6', '5/5', '5/10', '10/25',
    // Standard real tournament blind structures (WSOP/WPT/EPT/online/Club Arena)
    '10/20', '15/30', '20/40', '25/50', '30/60', '40/80', '50/100', '75/150',
    '100/200', '150/300', '200/400', '250/500', '300/600', '400/800', '500/1000',
    '600/1200', '800/1600',
    '1000/2000', '1200/2400', '1500/3000', '2000/4000', '2500/5000', '3000/6000',
    '4000/8000', '5000/10000', '6000/12000', '8000/16000',
    '10000/20000', '12000/24000', '15000/30000', '20000/40000', '25000/50000',
    '30000/60000', '40000/80000', '50000/100000',
    '60000/120000', '80000/160000',
    '100000/200000', '125000/250000', '150000/300000', '200000/400000',
    '250000/500000', '300000/600000', '400000/800000', '500000/1000000',
    '600000/1200000', '800000/1600000', '1000000/2000000',
]);

function findNonStandardBlinds(text) {
    const q = String(text || '');
    const re = /blinds?\s*(?:are|of|at|:)?\s*\$?(\d[\d,]*(?:\.\d+)?)(k?)\s*\/\s*\$?(\d[\d,]*(?:\.\d+)?)(k?)\b/gi;
    let m;
    while ((m = re.exec(q)) !== null) {
        const sb = parseFloat(m[1].replace(/,/g, '')) * (m[2] ? 1000 : 1);
        const bb = parseFloat(m[3].replace(/,/g, '')) * (m[4] ? 1000 : 1);
        if (!Number.isFinite(sb) || !Number.isFinite(bb) || sb <= 0 || bb <= 0) continue;
        const key = `${sb}/${bb}`;
        if (!STANDARD_BLIND_STRUCTURES.has(key)) {
            return `${m[1]}${m[2]}/${m[3]}${m[4]}`;
        }
    }
    return null;
}

// Option-count range the whole trivia pipeline accepts. It is the range the
// database's own trivia_question_structure_ok_v1 accepts and serving handles:
// most questions have four options, the chart-verified push/fold questions
// have exactly two.
const MIN_OPTION_COUNT = 2;
const MAX_OPTION_COUNT = 6;
function optionCountInRange(options) {
    return Array.isArray(options) && options.length >= MIN_OPTION_COUNT && options.length <= MAX_OPTION_COUNT;
}

// ═══════════════════════════════════════════════════════════════════════════
// DETERMINISTIC POKER HAND-TRUTH EVALUATOR (Synchronous CJS mirror of
// src/lib/trivia/pokerHandTruthEvaluator.mjs — 100% rule-for-rule identical)
// ═══════════════════════════════════════════════════════════════════════════
const {
    evaluatePokerQuestionTruth,
    checkBlockerNotOnBoard,
    checkArbitraryMixedFreqOptions,
    analyzeAnswerLengthGiveaway,
    hasSevereLengthGiveaway,
} = (() => {
/**
 * Deterministic Poker Hand-Truth & GTO Sanity Evaluator
 * ═══════════════════════════════════════════════════════════════════════════
 * Pure ESM, zero external dependencies, 100% deterministic & synchronous.
 *
 * Parses explicit Hero hole cards (ASCII `As Kh`, `10s 10h`, Unicode `A♠ K♥`,
 * `10♠ 10♥`, pocket pairs `TT`/`KK`/`AA`, suited/offsuit shorthands `Q5s`/`AJo`)
 * and Board cards (3–5 explicit cards or rank-only flops like `AT3 rainbow`),
 * then verifies every made-hand, draw/outs, board-texture, duplicate-card,
 * GTO dry-board OOP donk-bet, SYNC, and postflop-context claim against exact
 * 52-card Hold'em math.
 *
 * Exported API:
 *   evaluatePokerQuestionTruth(q) -> { valid: boolean, defects: string[], details: object }
 */

const STRATEGY_CATEGORIES = Object.freeze([
    'cash_game_situations',
    'gto_scenarios',
    'gto_theory',
    'icm_chip_ev',
    'mtt_situations',
]);

const STRATEGY_CATEGORY_SET = new Set(STRATEGY_CATEGORIES);

const RANKS = Object.freeze(['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A']);
const SUITS = Object.freeze(['s', 'h', 'd', 'c']);

const RANK_VALUE = Object.freeze({
    '2': 2,
    '3': 3,
    '4': 4,
    '5': 5,
    '6': 6,
    '7': 7,
    '8': 8,
    '9': 9,
    T: 10,
    J: 11,
    Q: 12,
    K: 13,
    A: 14,
});

const SUIT_NORMALIZE = Object.freeze({
    s: 's',
    S: 's',
    '♠': 's',
    h: 'h',
    H: 'h',
    '♥': 'h',
    d: 'd',
    D: 'd',
    '♦': 'd',
    c: 'c',
    C: 'c',
    '♣': 'c',
});

const SPELLED_RANK = Object.freeze({
    aces: 'A',
    ace: 'A',
    kings: 'K',
    king: 'K',
    queens: 'Q',
    queen: 'Q',
    jacks: 'J',
    jack: 'J',
    tens: 'T',
    ten: 'T',
    nines: '9',
    nine: '9',
    eights: '8',
    eight: '8',
    sevens: '7',
    seven: '7',
    sixes: '6',
    six: '6',
    fives: '5',
    five: '5',
    fours: '4',
    four: '4',
    threes: '3',
    three: '3',
    treys: '3',
    twos: '2',
    two: '2',
    deuces: '2',
    '10s': 'T',
    '9s': '9',
    '8s': '8',
    '7s': '7',
    '6s': '6',
    '5s': '5',
    '4s': '4',
    '3s': '3',
    '2s': '2',
});

const ALL_52_CARDS = Object.freeze(
    RANKS.flatMap((rank) =>
        SUITS.map((suit) =>
            Object.freeze({
                rank,
                value: RANK_VALUE[rank],
                suit,
                code: `${rank}${suit}`,
            })
        )
    )
);

function escapeRegex(str) {
    return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeRankChar(raw) {
    if (!raw) return null;
    const upper = String(raw).toUpperCase();
    if (upper === '10') return 'T';
    return Object.prototype.hasOwnProperty.call(RANK_VALUE, upper) ? upper : null;
}

/**
 * Parse a single card token such as `As`, `A♠`, `10♥`, `10h`, `Td`, `7♣`.
 * Returns null if not a valid exact card.
 */
function parseCardToken(token) {
    if (!token || typeof token !== 'string') return null;
    const m = token.trim().match(/^(10|[AKQJT2-9])([shdc♠♣♥♦])$/);
    if (!m) return null;
    const rank = normalizeRankChar(m[1]);
    const suit = SUIT_NORMALIZE[m[2]];
    if (!rank || !suit) return null;
    return {
        rank,
        value: RANK_VALUE[rank],
        suit,
        code: `${rank}${suit}`,
    };
}

function makeRankOnlyCard(rankChar) {
    const rank = normalizeRankChar(rankChar);
    if (!rank) return null;
    return {
        rank,
        value: RANK_VALUE[rank],
        suit: null,
        code: `${rank}?`,
    };
}

// Single exact card regex source (case-sensitive on rank so English words never match)
const EXACT_CARD_SRC = '(?:10|[AKQJT2-9])[shdc♠♣♥♦]';
const EXACT_CARD_UNICODE_SRC = '(?:10|[AKQJT2-9])[♠♣♥♦]';

/**
 * Strip numeric stack/pot/dollar/percentage tokens so `22BB` or `$55` is never
 * misread as pocket pairs.
 */
function stripNumericPokerUnits(text) {
    return String(text || '')
        .replace(/\$\s*\d[\d,]*(?:\.\d+)?/g, ' ')
        .replace(/\b\d[\d,]*(?:\.\d+)?\s*(?:BB|bb|big\s+blinds?|chips?|%|k)\b/g, ' ');
}

function isVillainPrefix(prefix) {
    if (!prefix) return false;
    const tail = prefix.slice(-45).toLowerCase();
    return /\b(?:villain|opponent|rival|caller|aggressor|player\s*[b2]|he|she|they)\s+(?:has|have|holds?|held|holding|shows?|reveals?|turns?\s+over|tables?|is\s+holding|calls?\s+with|called\s+with|with)?\s*$/.test(tail);
}

/**
 * Extract Hero's 2-card hand from scenario prose.
 * Supports:
 *  - Explicit suited cards: `A♠ K♥`, `10♠ 10♥`, `9h 8h`, `AsKh`, `7c 6c`
 *  - Pocket pairs: `TT`, `KK`, `AA`, `pocket tens`, `pocket 9s`
 *  - Suited/offsuit shorthands: `Q5s`, `AJo`, `KJs`, `98s`, `A10s`
 */
function extractHeroHand(text) {
    const raw = String(text || '');
    if (!raw) return null;

    // Skip Hold'em 2-card extraction for Pot-Limit Omaha (4+ hole cards)
    if (/\b(?:pot[- ]?limit\s+omaha|omaha\s+hi[- ]?lo|omaha|PLO[456]?)\b/i.test(raw)) {
        return null;
    }

    // Detect if the question asks for a specific named player/seat's decision when multiple hands appear
    // e.g. "What is Negreanu's best play if he holds K♣Q♦" or "What should the CO do"
    const ifHeHoldsMatch = raw.match(
        new RegExp(`\\bif\\s+(?:he|she|they|you|hero)\\s+(?:hold|holds|have|has)\\s+(${EXACT_CARD_SRC})(?:\\s*[,\\-\\/]?\\s*)(${EXACT_CARD_SRC})(?![a-zA-Z0-9♠♣♥♦])`, 'i')
    );
    if (ifHeHoldsMatch) {
        const c1 = parseCardToken(ifHeHoldsMatch[1]);
        const c2 = parseCardToken(ifHeHoldsMatch[2]);
        if (c1 && c2) {
            return {
                cards: [c1, c2],
                isPocketPair: c1.value === c2.value,
                isSuited: c1.suit === c2.suit,
                hasExactSuits: true,
                raw: `${ifHeHoldsMatch[1]} ${ifHeHoldsMatch[2]}`,
            };
        }
    }

    // 1. Two explicit cards right after hero-context verbs ("hold", "holds", "held", "holding", "with", "dealt", "have", "has")
    const twoExactVerbRe = new RegExp(
        `(?:\\b(?:hold|holds|held|holding|dealt|with|have|has|picked\\s+up)\\s+)(${EXACT_CARD_SRC})(?:\\s*[,\\-\\/]?\\s*)(${EXACT_CARD_SRC})(?![a-zA-Z0-9♠♣♥♦])`,
        'g'
    );
    const exactCandidates = [];
    let m;
    while ((m = twoExactVerbRe.exec(raw)) !== null) {
        const before = raw.slice(0, m.index);
        if (isVillainPrefix(before)) continue;
        // Skip 4-card Omaha hands (2 more exact cards immediately following)
        const after = raw.slice(m.index + m[0].length);
        if (new RegExp(`^\\s*[,\\-]?\\s*${EXACT_CARD_SRC}`).test(after)) continue;
        if (/\b(?:flop|board|turn|river)\b[^.?!]{0,25}$/i.test(before)) continue;
        const c1 = parseCardToken(m[1]);
        const c2 = parseCardToken(m[2]);
        if (c1 && c2) {
            exactCandidates.push({
                cards: [c1, c2],
                isPocketPair: c1.value === c2.value,
                isSuited: c1.suit === c2.suit,
                hasExactSuits: true,
                raw: `${m[1]} ${m[2]}`,
                index: m.index,
                context: raw.slice(Math.max(0, m.index - 60), m.index + m[0].length),
            });
        }
    }
    if (exactCandidates.length === 1) {
        const { index: _i, context: _c, ...hand } = exactCandidates[0];
        return hand;
    }
    if (exactCandidates.length > 1) {
        // Prefer the candidate explicitly belonging to "you" / "hero", or to the seat named in the final question
        const finalQ = raw.slice(Math.max(0, raw.lastIndexOf('.') + 1));
        const askedSeatMatch = finalQ.match(/\b(?:for\s+the\s+|should\s+the\s+|is\s+the\s+)?(UTG|MP|LJ|HJ|CO|BTN|SB|BB|Button|Cutoff|Hijack|Small\s+Blind|Big\s+Blind)\b/i);
        if (askedSeatMatch) {
            const seatRe = new RegExp(`\\b${escapeRegex(askedSeatMatch[1])}\\b`, 'i');
            const matching = exactCandidates.find((cand) => seatRe.test(cand.context));
            if (matching) {
                const { index: _i, context: _c, ...hand } = matching;
                return hand;
            }
        }
        const heroCand = exactCandidates.find((cand) => /\b(?:you(?:'re|\s+are)?|hero)\b/i.test(cand.context));
        const chosen = heroCand || exactCandidates[0];
        const { index: _i, context: _c, ...hand } = chosen;
        return hand;
    }

    // 2. Two explicit Unicode cards in standalone hero reference
    const twoUnicodeHeroRe = new RegExp(
        `(${EXACT_CARD_UNICODE_SRC})\\s*(${EXACT_CARD_UNICODE_SRC})(?!\\s*${EXACT_CARD_UNICODE_SRC})`,
        'g'
    );
    while ((m = twoUnicodeHeroRe.exec(raw)) !== null) {
        const before = raw.slice(0, m.index);
        if (isVillainPrefix(before)) continue;
        if (/\b(?:flop|board|runout|ran\s+out|comes|falls|turn|river)\b[^.?!]{0,30}$/i.test(before)) continue;
        const after = raw.slice(m.index + m[0].length);
        if (new RegExp(`^\\s*[,\\-]?\\s*${EXACT_CARD_SRC}`).test(after)) continue;
        const c1 = parseCardToken(m[1]);
        const c2 = parseCardToken(m[2]);
        if (c1 && c2) {
            return {
                cards: [c1, c2],
                isPocketPair: c1.value === c2.value,
                isSuited: c1.suit === c2.suit,
                hasExactSuits: true,
                raw: `${m[1]}${m[2]}`,
            };
        }
    }

    const stripped = stripNumericPokerUnits(raw);

    // 3. Suited/offsuit shorthand after hero verb ("holds KJs", "with Q5s", "holding AJo", "with A10s")
    const shorthandRe = /\b(?:hold|holds|held|holding|dealt|with|have|has)\s+(10|[AKQJT2-9])(10|[AKQJT2-9])([so])\b/g;
    while ((m = shorthandRe.exec(stripped)) !== null) {
        const before = stripped.slice(0, m.index);
        if (isVillainPrefix(before)) continue;
        const c1 = makeRankOnlyCard(m[1]);
        const c2 = makeRankOnlyCard(m[2]);
        if (c1 && c2 && c1.value !== c2.value) {
            return {
                cards: [c1, c2],
                isPocketPair: false,
                isSuited: m[3] === 's',
                hasExactSuits: false,
                raw: `${m[1]}${m[2]}${m[3]}`,
            };
        }
    }

    // 4. Pocket pair shorthand after hero verb ("with TT", "holding JJ", "holds 99")
    const pairRe = /\b(?:hold|holds|held|holding|dealt|with|have|has)\s+(AA|KK|QQ|JJ|TT|99|88|77|66|55|44|33|22)\b/g;
    while ((m = pairRe.exec(stripped)) !== null) {
        const before = stripped.slice(0, m.index);
        if (isVillainPrefix(before)) continue;
        const c1 = makeRankOnlyCard(m[1][0]);
        const c2 = makeRankOnlyCard(m[1][1]);
        if (c1 && c2) {
            return {
                cards: [c1, c2],
                isPocketPair: true,
                isSuited: false,
                hasExactSuits: false,
                raw: m[1],
            };
        }
    }

    // 5. Spelled-out pocket pair ("with pocket tens", "holding pocket kings", "dealt pocket 9s")
    const spelledPairRe = /\b(?:hold|holds|held|holding|dealt|with|have|has)\s+pocket\s+(aces|kings|queens|jacks|tens|nines|eights|sevens|sixes|fives|fours|threes|treys|twos|deuces|10s|[2-9]s)\b/gi;
    while ((m = spelledPairRe.exec(stripped)) !== null) {
        const before = stripped.slice(0, m.index);
        if (isVillainPrefix(before)) continue;
        const rank = SPELLED_RANK[m[1].toLowerCase()];
        if (rank) {
            return {
                cards: [makeRankOnlyCard(rank), makeRankOnlyCard(rank)],
                isPocketPair: true,
                isSuited: false,
                hasExactSuits: false,
                raw: `pocket ${m[1]}`,
            };
        }
    }

    // 6. Unsuited non-pair broadway shorthand ("with AK", "holds KQ")
    const bareBroadwaysRe = /\b(?:hold|holds|held|holding|dealt|with|have|has)\s+(AK|AQ|AJ|AT|KQ|KJ|KT|QJ|QT|JT)\b/g;
    while ((m = bareBroadwaysRe.exec(stripped)) !== null) {
        const before = stripped.slice(0, m.index);
        if (isVillainPrefix(before)) continue;
        const c1 = makeRankOnlyCard(m[1][0]);
        const c2 = makeRankOnlyCard(m[1][1]);
        if (c1 && c2) {
            return {
                cards: [c1, c2],
                isPocketPair: false,
                isSuited: null,
                hasExactSuits: false,
                raw: m[1],
            };
        }
    }

    return null;
}

/**
 * Extract 3–5 board cards (flop, turn, river) from scenario prose.
 * Case-sensitive on card ranks so English words never match, while allowing
 * capitalized or lowercase street words (`Flop`/`flop`, `Turn`/`turn`, `River`/`river`).
 */
function extractBoardCards(text) {
    const raw = String(text || '');
    if (!raw) {
        return {
            cards: [],
            flopCards: [],
            turnCard: null,
            riverCard: null,
            hasExactSuits: false,
            explicitTexture: null,
            street: 'preflop',
            turnOffset: -1,
            riverOffset: -1,
        };
    }

    let flopCards = [];
    let turnCard = null;
    let riverCard = null;
    let hasExactSuits = false;
    let explicitTexture = null;
    let turnOffset = -1;
    let riverOffset = -1;

    // Detect explicit texture word right next to flop/board
    const textureMatch = raw.match(/\b(?:flop|board)[^.?!]{0,45}?\b(rainbow|two[- ]?tone|monotone)\b/i);
    if (textureMatch) {
        const t = textureMatch[1].toLowerCase().replace(/\s+/g, '-');
        explicitTexture = t === 'twotone' ? 'two-tone' : t;
    }

    // 1. Explicit suited 3-to-5 card sequence introduced by Flop / Board / Runout
    const explicitBoardIntroRe = new RegExp(
        `\\b(?:[Ff]lop|[Bb]oard)(?:\\s+(?:on\\s+the\\s+(?:flop|turn|river)|cards?))?(?:\\s*(?:is|are|comes?|came|falls?|fell|runs?\\s+out|ran\\s+out|reads?|shows?|brings?|of|:))?\\s*(?:the\\s+|a\\s+)?((?:${EXACT_CARD_SRC})(?:[\\s,\\-\\/]*(?:${EXACT_CARD_SRC})){2,4})(?![a-zA-Z0-9♠♣♥♦])`
    );
    const preFlopBoardRe = new RegExp(
        `\\b[Oo]n\\s+(?:an?\\s+|the\\s+)?((?:${EXACT_CARD_SRC})(?:[\\s,\\-\\/]*(?:${EXACT_CARD_SRC})){2,4})\\s+(?:flop|board)\\b`
    );
    const boardSeqMatch = raw.match(explicitBoardIntroRe) || raw.match(preFlopBoardRe);

    if (boardSeqMatch) {
        const tokenRe = new RegExp(EXACT_CARD_SRC, 'g');
        const tokens = boardSeqMatch[1].match(tokenRe) || [];
        const parsed = tokens.map(parseCardToken).filter(Boolean);
        if (parsed.length >= 3) {
            hasExactSuits = true;
            flopCards = parsed.slice(0, 3);
            if (parsed.length >= 4) turnCard = parsed[3];
            if (parsed.length >= 5) riverCard = parsed[4];
        }
    }

    // 2. Fallback: rank-only flop like "Flop is Q83 rainbow", "Flop is AT3 two-tone", "Flop is K-7-2"
    if (flopCards.length === 0) {
        const rankOnlyFlopRe = /\b(?:[Ff]lop|[Bb]oard)(?:\s*(?:is|comes?|came|falls?|fell|of|:))?\s+(?:an?\s+)?(10|[AKQJT2-9])[\s\-]?(10|[AKQJT2-9])[\s\-]?(10|[AKQJT2-9])(?:\s+(rainbow|two[- ]?tone|monotone))?(?=\s|[.,;!?)]|$)/;
        const rm = raw.match(rankOnlyFlopRe);
        if (rm) {
            const c1 = makeRankOnlyCard(rm[1]);
            const c2 = makeRankOnlyCard(rm[2]);
            const c3 = makeRankOnlyCard(rm[3]);
            if (c1 && c2 && c3) {
                flopCards = [c1, c2, c3];
                if (rm[4]) {
                    const t = rm[4].toLowerCase().replace(/\s+/g, '-');
                    explicitTexture = t === 'twotone' ? 'two-tone' : t;
                }
            }
        }
    }

    // 3. Explicit Turn card (case-insensitive on "Turn"/"turn", case-SENSITIVE on rank!)
    if (!turnCard) {
        const turnAfterRe = new RegExp(
            `\\b[Tt]urn(?:\\s+card)?\\s*(?:is|was|comes?|came|brings?|brought|falls?|fell|like|:)?\\s*(?:the\\s+|a\\s+|an\\s+)?\\(?(${EXACT_CARD_SRC})\\)?(?![a-zA-Z0-9♠♣♥♦])`
        );
        const turnBeforeRe = new RegExp(
            `\\b(?:the\\s+)?(${EXACT_CARD_SRC})\\s+[Tt]urn\\b`
        );
        const tm = raw.match(turnAfterRe) || raw.match(turnBeforeRe);
        if (tm) {
            turnCard = parseCardToken(tm[1]);
            turnOffset = tm.index ?? -1;
        }
    }

    // 4. Explicit River card (case-insensitive on "River"/"river", case-SENSITIVE on rank!)
    if (!riverCard) {
        const riverAfterRe = new RegExp(
            `\\b[Rr]iver(?:\\s+card)?\\s*(?:is|was|comes?|came|brings?|brought|falls?|fell|like|:)?\\s*(?:the\\s+|a\\s+|an\\s+)?\\(?(${EXACT_CARD_SRC})\\)?(?![a-zA-Z0-9♠♣♥♦])`
        );
        const riverBeforeRe = new RegExp(
            `\\b(?:the\\s+)?(${EXACT_CARD_SRC})\\s+[Rr]iver\\b`
        );
        const rm = raw.match(riverAfterRe) || raw.match(riverBeforeRe);
        if (rm) {
            riverCard = parseCardToken(rm[1]);
            riverOffset = rm.index ?? -1;
        }
    }

    const cards = [...flopCards];
    if (turnCard) cards.push(turnCard);
    if (riverCard) cards.push(riverCard);

    if (cards.length > 0 && cards.every((c) => c.suit !== null)) {
        hasExactSuits = true;
    } else if (cards.some((c) => c.suit === null)) {
        hasExactSuits = false;
    }

    let street = 'preflop';
    if (cards.length >= 5) street = 'river';
    else if (cards.length === 4) street = 'turn';
    else if (cards.length === 3) street = 'flop';

    return {
        cards,
        flopCards,
        turnCard,
        riverCard,
        hasExactSuits,
        explicitTexture,
        street,
        turnOffset,
        riverOffset,
    };
}

/**
 * Find any duplicate exact rank+suit cards across hero + board (including duplicates
 * within hero's hand or within the board itself).
 */
function findDuplicateDealtCards(heroCards = [], boardCards = []) {
    const seen = new Set();
    const duplicates = [];
    const all = [...heroCards, ...boardCards];
    for (const card of all) {
        if (!card || !card.suit) continue;
        if (seen.has(card.code)) {
            if (!duplicates.includes(card.code)) duplicates.push(card.code);
        } else {
            seen.add(card.code);
        }
    }
    return duplicates;
}

/**
 * Returns the highest rank (5..14) of a 5-card straight among the given cards, or 0 if none.
 */
function highestFiveCardStraight(cards) {
    const vals = new Set();
    for (const c of cards) {
        if (!c) continue;
        vals.add(c.value);
        if (c.value === 14) vals.add(1); // Ace-low wheel
    }
    for (let high = 14; high >= 5; high -= 1) {
        if (
            vals.has(high) &&
            vals.has(high - 1) &&
            vals.has(high - 2) &&
            vals.has(high - 3) &&
            vals.has(high - 4)
        ) {
            return high;
        }
    }
    return 0;
}

function hasFiveCardStraight(cards) {
    return highestFiveCardStraight(cards) > 0;
}

/**
 * Compute exact unseen straight-completing outs on flop or turn.
 * Only counts outs where hero contributes to the straight (either the board
 * alone does not make a straight with that card, or hero makes a strictly
 * higher straight than the board alone).
 */
function computeStraightOuts(heroCards, boardCards) {
    if (!Array.isArray(heroCards) || heroCards.length !== 2) {
        return { outs: 0, outRanks: [], outCards: [], alreadyStraight: false };
    }
    if (!Array.isArray(boardCards) || (boardCards.length !== 3 && boardCards.length !== 4)) {
        return { outs: 0, outRanks: [], outCards: [], alreadyStraight: false };
    }

    const combined = [...heroCards, ...boardCards];
    if (hasFiveCardStraight(combined)) {
        return { outs: 0, outRanks: [], outCards: [], alreadyStraight: true };
    }

    const allHaveExactSuits = combined.every((c) => c && c.suit !== null);

    if (allHaveExactSuits) {
        const deadCodes = new Set(combined.map((c) => c.code));
        const outCards = [];
        const outRankSet = new Set();
        for (const candidate of ALL_52_CARDS) {
            if (deadCodes.has(candidate.code)) continue;
            const heroHigh = highestFiveCardStraight([...combined, candidate]);
            if (heroHigh > 0) {
                const boardHigh = highestFiveCardStraight([...boardCards, candidate]);
                if (heroHigh > boardHigh) {
                    outCards.push(candidate.code);
                    outRankSet.add(candidate.rank);
                }
            }
        }
        return {
            outs: outCards.length,
            outRanks: [...outRankSet],
            outCards,
            alreadyStraight: false,
        };
    }

    // Rank-only exact outs math
    const rankCounts = new Map();
    for (const c of combined) {
        rankCounts.set(c.rank, (rankCounts.get(c.rank) || 0) + 1);
    }
    let totalOuts = 0;
    const outRanks = [];
    for (const rank of RANKS) {
        const remaining = Math.max(0, 4 - (rankCounts.get(rank) || 0));
        if (remaining === 0) continue;
        const candidate = { rank, value: RANK_VALUE[rank], suit: null, code: `${rank}?` };
        const heroHigh = highestFiveCardStraight([...combined, candidate]);
        if (heroHigh > 0) {
            const boardHigh = highestFiveCardStraight([...boardCards, candidate]);
            if (heroHigh > boardHigh) {
                totalOuts += remaining;
                outRanks.push(rank);
            }
        }
    }
    return {
        outs: totalOuts,
        outRanks,
        outCards: [],
        alreadyStraight: false,
    };
}

/**
 * Compute exact flush and flush-draw state when suits (or explicit flop texture) are known.
 */
function computeFlushDrawState(heroHand, boardInfo) {
    const heroCards = heroHand?.cards || [];
    const boardCards = boardInfo?.cards || [];

    if (heroHand?.hasExactSuits && boardInfo?.hasExactSuits && heroCards.length === 2 && boardCards.length >= 3) {
        const totalBySuit = { s: 0, h: 0, d: 0, c: 0 };
        const heroBySuit = { s: [], h: [], d: [], c: [] };
        const boardBySuit = { s: [], h: [], d: [], c: [] };

        for (const c of heroCards) {
            totalBySuit[c.suit] += 1;
            heroBySuit[c.suit].push(c);
        }
        for (const c of boardCards) {
            totalBySuit[c.suit] += 1;
            boardBySuit[c.suit].push(c);
        }

        let madeFlushSuit = null;
        let drawSuit = null;
        for (const suit of SUITS) {
            if (totalBySuit[suit] >= 5 && heroBySuit[suit].length >= 1) {
                madeFlushSuit = suit;
            } else if (totalBySuit[suit] === 4 && heroBySuit[suit].length >= 1) {
                drawSuit = suit;
            }
        }

        let isNutFlushDraw = false;
        if (drawSuit && !madeFlushSuit) {
            const boardVals = new Set(boardBySuit[drawSuit].map((c) => c.value));
            const heroVals = new Set(heroBySuit[drawSuit].map((c) => c.value));
            for (let v = 14; v >= 2; v -= 1) {
                if (boardVals.has(v)) continue;
                isNutFlushDraw = heroVals.has(v);
                break;
            }
        }

        const canDraw = boardCards.length === 3 || boardCards.length === 4;
        const hasFlushDraw = canDraw && Boolean(drawSuit) && !madeFlushSuit;
        return {
            known: true,
            hasMadeFlush: Boolean(madeFlushSuit),
            madeFlushSuit,
            hasFlushDraw,
            flushDrawSuit: hasFlushDraw ? drawSuit : null,
            isNutFlushDraw: hasFlushDraw && isNutFlushDraw,
            flushOuts: hasFlushDraw ? 9 : 0,
            maxSuitCount: Math.max(...Object.values(totalBySuit)),
        };
    }

    if (boardCards.length === 3 && boardInfo?.explicitTexture === 'rainbow') {
        return {
            known: true,
            hasMadeFlush: false,
            madeFlushSuit: null,
            hasFlushDraw: false,
            flushDrawSuit: null,
            isNutFlushDraw: false,
            flushOuts: 0,
            maxSuitCount: heroHand?.isSuited ? 3 : 2,
        };
    }

    if (
        boardCards.length === 3 &&
        boardInfo?.explicitTexture === 'two-tone' &&
        heroHand &&
        heroHand.isSuited === false
    ) {
        return {
            known: true,
            hasMadeFlush: false,
            madeFlushSuit: null,
            hasFlushDraw: false,
            flushDrawSuit: null,
            isNutFlushDraw: false,
            flushOuts: 0,
            maxSuitCount: 3,
        };
    }

    return {
        known: false,
        hasMadeFlush: null,
        madeFlushSuit: null,
        hasFlushDraw: null,
        flushDrawSuit: null,
        isNutFlushDraw: null,
        flushOuts: null,
        maxSuitCount: null,
    };
}

/**
 * Compute exact deduplicated unseen cards that complete EITHER a flush draw OR a
 * hero-contributing straight draw on flop/turn.
 */
function computeCombinedDrawOuts(heroHand, boardInfo) {
    const heroCards = heroHand?.cards || [];
    const boardCards = boardInfo?.cards || [];
    const straight = computeStraightOuts(heroCards, boardCards);
    const flush = computeFlushDrawState(heroHand, boardInfo);

    if (
        heroHand?.hasExactSuits &&
        boardInfo?.hasExactSuits &&
        (boardCards.length === 3 || boardCards.length === 4)
    ) {
        const deadCodes = new Set([...heroCards, ...boardCards].map((c) => c.code));
        const combinedOuts = new Set(straight.outCards);
        if (flush.hasFlushDraw && flush.flushDrawSuit) {
            for (const c of ALL_52_CARDS) {
                if (c.suit === flush.flushDrawSuit && !deadCodes.has(c.code)) {
                    combinedOuts.add(c.code);
                }
            }
        }
        return {
            straightOuts: straight.outs,
            flushOuts: flush.flushOuts || 0,
            combinedOuts: combinedOuts.size,
            exact: true,
        };
    }

    return {
        straightOuts: straight.outs,
        flushOuts: flush.flushOuts ?? null,
        combinedOuts: flush.known ? straight.outs + (flush.flushOuts || 0) : null,
        exact: false,
    };
}

/**
 * Classify board texture deterministically from parsed board cards.
 */
function classifyBoardTexture(boardInfo) {
    const boardCards = boardInfo?.cards || [];
    const flopCards = boardInfo?.flopCards || boardCards.slice(0, 3);
    if (flopCards.length < 3) {
        return { known: false };
    }

    const flopValues = flopCards.map((c) => c.value);
    const boardValues = boardCards.map((c) => c.value);

    const maxFlop = Math.max(...flopValues);
    const minFlop = Math.min(...flopValues);
    const maxBoard = Math.max(...boardValues);
    const minBoard = Math.min(...boardValues);

    const flopRankSet = new Set(flopValues);
    const boardRankSet = new Set(boardValues);
    const isFlopPaired = flopRankSet.size < flopCards.length;
    const isBoardPaired = boardRankSet.size < boardCards.length;

    let flopDistinctSuits = null;
    if (flopCards.every((c) => c.suit !== null)) {
        flopDistinctSuits = new Set(flopCards.map((c) => c.suit)).size;
    } else if (boardInfo.explicitTexture === 'rainbow') {
        flopDistinctSuits = 3;
    } else if (boardInfo.explicitTexture === 'two-tone') {
        flopDistinctSuits = 2;
    } else if (boardInfo.explicitTexture === 'monotone') {
        flopDistinctSuits = 1;
    }

    const isRainbowFlop = flopDistinctSuits === 3;
    const isTwoToneFlop = flopDistinctSuits === 2;
    const isMonotoneFlop = flopDistinctSuits === 1;

    let isThreeConnectedFlop = false;
    let isConsecutiveThreeFlop = false;
    if (!isFlopPaired && flopCards.length === 3) {
        const sorted = [...flopValues].sort((a, b) => a - b);
        const span = sorted[2] - sorted[0];
        if (span <= 3) isThreeConnectedFlop = true;
        if (span === 2) isConsecutiveThreeFlop = true;
        if (sorted[2] === 14 && sorted[1] <= 5) {
            const wheelSpan = sorted[1] - 1;
            if (wheelSpan <= 3) isThreeConnectedFlop = true;
            if (sorted[0] === 2 && sorted[1] === 3) isConsecutiveThreeFlop = true;
        }
    }

    const isDryHighCardFlop =
        maxFlop >= 12 &&
        !isMonotoneFlop &&
        !isThreeConnectedFlop &&
        !isFlopPaired;

    return {
        known: true,
        maxFlop,
        minFlop,
        maxBoard,
        minBoard,
        isFlopPaired,
        isBoardPaired,
        flopDistinctSuits,
        isRainbowFlop,
        isTwoToneFlop,
        isMonotoneFlop,
        isThreeConnectedFlop,
        isConsecutiveThreeFlop,
        isDryHighCardFlop,
    };
}

/**
 * Compute deterministic made-hand & draw facts for Hero + Board.
 */
function evaluateHandTruth(heroHand, boardInfo) {
    const heroCards = heroHand?.cards || [];
    const boardCards = boardInfo?.cards || [];
    if (heroCards.length !== 2 || boardCards.length < 3) {
        return null;
    }

    const boardValues = boardCards.map((c) => c.value);
    const maxBoard = Math.max(...boardValues);
    const minBoard = Math.min(...boardValues);

    const boardRankCounts = new Map();
    for (const v of boardValues) {
        boardRankCounts.set(v, (boardRankCounts.get(v) || 0) + 1);
    }

    const allRankCounts = new Map(boardRankCounts);
    for (const c of heroCards) {
        allRankCounts.set(c.value, (allRankCounts.get(c.value) || 0) + 1);
    }

    const isPocketPair = heroCards[0].value === heroCards[1].value;
    const heroPairVal = isPocketPair ? heroCards[0].value : null;

    const isOverpair = isPocketPair && heroPairVal > maxBoard;
    const isUnderpairStrict = isPocketPair && heroPairVal < minBoard;
    const isUnderpairBelowTop = isPocketPair && heroPairVal < maxBoard && !boardRankCounts.has(heroPairVal);

    const isSet = isPocketPair && (boardRankCounts.get(heroPairVal) || 0) >= 1;
    const isTrips =
        !isPocketPair &&
        ((boardRankCounts.get(heroCards[0].value) || 0) >= 2 ||
            (boardRankCounts.get(heroCards[1].value) || 0) >= 2);

    const pairsMaxBoard =
        !isPocketPair &&
        (heroCards[0].value === maxBoard || heroCards[1].value === maxBoard);
    const isTopPair = pairsMaxBoard && !isSet;

    const pairOrBetterRanks = [];
    for (const [val, cnt] of allRankCounts.entries()) {
        if (cnt >= 2) pairOrBetterRanks.push(val);
    }
    const heroContributesToPair =
        isPocketPair ||
        boardRankCounts.has(heroCards[0].value) ||
        boardRankCounts.has(heroCards[1].value);
    const hasTwoPairOrFullHouse = pairOrBetterRanks.length >= 2 && heroContributesToPair;

    const hasTwoOvercards = heroCards[0].value > maxBoard && heroCards[1].value > maxBoard;
    const hasMadeStraight = hasFiveCardStraight([...heroCards, ...boardCards]);
    const flushState = computeFlushDrawState(heroHand, boardInfo);
    const straightDraw = computeStraightOuts(heroCards, boardCards);
    const drawOuts = computeCombinedDrawOuts(heroHand, boardInfo);

    return {
        isPocketPair,
        isOverpair,
        isUnderpairStrict,
        isUnderpairBelowTop,
        isTopPair,
        isSet,
        isTrips,
        hasTwoPairOrFullHouse,
        hasTwoOvercards,
        hasMadeStraight,
        hasMadeFlush: flushState.hasMadeFlush,
        flushState,
        straightDraw,
        drawOuts,
        maxBoard,
        minBoard,
    };
}

// ═══════════════════════════════════════════════════════════════════════════
// CLAIM ATTRIBUTION HELPERS (High Precision — Hero vs Villain/Range/Future)
// ═══════════════════════════════════════════════════════════════════════════

const VILLAIN_OR_HYPOTHETICAL_PREFIX_RE =
    /(?:\b(?:opponent(?:'s)?|villain(?:'s)?|defender(?:'s)?|caller(?:'s)?|raiser(?:'s)?|aggressor(?:'s)?|their|his|her|ranges?|against|vs\.?|versus|facing|beats?|beating|loses?\s+to|beaten\s+by|dominated\s+by|protect(?:s|ing)?\s+against|charge(?:s|ing)?|deny(?:ing)?|block(?:s|ing)?|unblock(?:s|ing)?|blockers?\s+to|lack(?:s|ing)?\s+(?:a\s+|any\s+)?blockers?\s+to|fear(?:s|ing)?|vulnerable\s+to|like|such\s+as|including|containing|represents?|representing|polarized|capped|possible|potential|could\s+have|might\s+have|may\s+have|who\s+(?:may|might|could|can|will)\s+(?:call|raise|shove|bet|have|hold)\s+with|if\s+(?:villain|opponent|he|she|they)|when\s+(?:villain|opponent|they)|not\s+an?|no|without\s+an?|misses?|missed|missing|avoid\s+overbetting|fold\s+out\s+better\s+hands?\s+like|value\s+hands?\s+like|value\s+from|strong(?:er)?\s+hands?\s+like|draw(?:s)?\s+like|board\s+with|(?<!calling\s+the\s+|betting\s+the\s+|raising\s+the\s+|checking\s+the\s+|floating\s+the\s+)flop\s+with|texture\s+with|dry\s+with|wet\s+with|called\s+by)\b[^.!?;:]{0,48}$)/i;

const FUTURE_OR_OUTS_PREFIX_RE =
    /(?:\b(?:to\s+(?:potentially\s+|possibly\s+|likely\s+)?(?:hit|make|complete|form|improve\s+to)|improve\s+to|improves?\s+to|outs?\s+(?:\([^)]+\)\s+)?(?:to|for)|draw(?:ing)?\s+to|chase|chasing|chance\s+to\s+(?:hit|make)|equity\s+to\s+(?:hit|make)|odds\s+to\s+(?:hit|make)|hoping\s+to\s+(?:hit|make)|need(?:s|ing)?\s+to\s+(?:hit|make)|could\s+(?:hit|make|improve\s+to)|can\s+(?:hit|make|improve\s+to)|if\s+(?:you|hero)\s+(?:hit|make)|when\s+(?:you|hero)\s+(?:hit|make)|for\s+(?:a\s+|the\s+)?(?:top\s+pair|set|straight|flush))\s*(?:a\s+|an\s+|the\s+|your\s+)?$)/i;

const INFINITIVE_VERB_PREFIX_RE = /\b(?:(?:to|would|could|can|will|might|may)\s+(?:potentially\s+|possibly\s+|likely\s+)?|(?:if|when|even\s+if)\s+(?:you|hero|they|he|she)\s+)$/i;

const POSSESSIVE_PROPER_NAME_RE = /\b[A-Z][a-z]+['’]s\s+(?:(?:10|[AKQJT2-9])[shdc♠♣♥♦]\s*(?:10|[AKQJT2-9])[shdc♠♣♥♦]\s+)?(?:makes?\s+)?$/;

const HERO_OWNERSHIP_PREFIX_RE =
    /(?:\b(?:your|you(?:'ve|\s+have|\s+hold|\s+flop(?:ped)?|\s+hit|\s+turn(?:ed)?|\s+river(?:ed)?|\s+make|\s+made|\s+get|\s+got|\s+retain(?:s)?|\s+still\s+have)?|hero(?:'s|\s+has|\s+holds?|\s+flops?|\s+flopped|\s+hits?|\s+retains?)?|giving\s+(?:you|hero|him|her|[A-Z][a-z]+)|with|holding|has|have|flop(?:ped|s)?|hit(?:s)?|retain(?:s|ing)?|protect(?:ing)?\s+your|value\s+with|control\s+the\s+pot\s+with|check(?:ing)?\s+back\s+your|semi-?bluff(?:ing)?\s+with|bet(?:ting)?\s+your|calling\s+with|raising\s+with|shoving\s+with|floating\s+with|called\s+with|won\s+with)\b[^.!?;:]{0,36}$)/i;

/**
 * Return true if `termRe` appears in `text` as an affirmative claim about Hero's
 * own current hand (and NOT about villain's range, negation, future outs, board texture potential, or backdoor draw).
 */
function hasHeroClaim(text, termRe, extraExcludePrefixRe = null) {
    if (!text) return false;
    const flags = termRe.flags.includes('g') ? termRe.flags : `${termRe.flags}g`;
    const globalRe = new RegExp(termRe.source, flags);
    let m;
    while ((m = globalRe.exec(text)) !== null) {
        const before = text.slice(Math.max(0, m.index - 75), m.index);
        const after = text.slice(m.index + m[0].length, m.index + m[0].length + 35);
        // Never match inside hyphenated compound words like "set-mining"
        if (before.endsWith('-') || after.startsWith('-')) continue;
        if (VILLAIN_OR_HYPOTHETICAL_PREFIX_RE.test(before)) continue;
        if (FUTURE_OR_OUTS_PREFIX_RE.test(before)) continue;
        if (POSSESSIVE_PROPER_NAME_RE.test(before)) continue;
        // Skip opponent hand answer formats like "9♠9♥ for a set" or "Q♣T♣ for top pair"
        if (/(?:10|[AKQJT2-9])[shdc♠♣♥♦]\s*(?:10|[AKQJT2-9])[shdc♠♣♥♦]\s+for\s+(?:a\s+)?$/i.test(before)) continue;
        // Skip infinitive/modal/conditional verb claims like "equity to hit the flush", "if you hit a straight"
        if (/^(?:hit|make|flop|turn|river)\b/i.test(m[0]) && INFINITIVE_VERB_PREFIX_RE.test(before)) continue;
        if (extraExcludePrefixRe && extraExcludePrefixRe.test(before)) continue;

        // Exclude board-potential phrasing right after the match ("flush draw potential", "flush draw possible")
        if (/^\s*(?:potential|possible|available|heavy|texture|board)\b/i.test(after)) continue;

        // Skip plural generic range mentions like "overpairs", "sets", "flush draws" unless explicitly "your ..."
        const matched = m[0];
        if (/s$/i.test(matched) && !/\b(?:your|hero's)\s*$/i.test(before) && !/two\s+overcards/i.test(matched)) {
            continue;
        }

        // For made-hand terms, skip "straight draw" / "flush draw" / "straight outs"
        if (!/draw|oesd|gutshot/i.test(matched) && /^\s*(?:draw|outs?|equity|cards?)\b/i.test(after)) {
            continue;
        }

        if (HERO_OWNERSHIP_PREFIX_RE.test(before) || /^(?:with|holding|your|an?|the)\b/i.test(matched)) {
            return true;
        }
        if (/\(\s*(?:an?\s+)?$/i.test(before)) {
            return true;
        }
    }
    return false;
}

/**
 * Detect whether a specific `N outs` claim for Hero's draw contradicts actual outs.
 */
function findOutsMismatch(text, handTruth, boardInfo) {
    if (!text || !handTruth || !boardInfo) return null;
    if (boardInfo.street !== 'flop' && boardInfo.street !== 'turn') return null;
    if (handTruth.hasMadeStraight || handTruth.hasMadeFlush) return null;

    const outsRe = /\b(\d{1,2})\s+(?:clean\s+|pure\s+|direct\s+)?outs?\b/gi;
    let m;
    while ((m = outsRe.exec(text)) !== null) {
        const claimed = parseInt(m[1], 10);
        if (!Number.isFinite(claimed) || claimed <= 0 || claimed > 25) continue;

        const before = text.slice(Math.max(0, m.index - 70), m.index);
        const after = text.slice(m.index + m[0].length, m.index + m[0].length + 60);
        const window = `${before} ${m[0]} ${after}`;

        if (VILLAIN_OR_HYPOTHETICAL_PREFIX_RE.test(before)) continue;
        if (/\b(?:rule\s+of\s+2|example|e\.g\.|for\s+instance|suppose|if\s+you\s+have)\b/i.test(window)) continue;

        const straightOuts = handTruth.straightDraw.outs;
        const flushOuts = handTruth.flushState.known ? handTruth.flushState.flushOuts : null;
        const combinedOuts = handTruth.drawOuts.exact ? handTruth.drawOuts.combinedOuts : null;

        if (/\b(?:open[- ]?ended\s+straight\s+draw|oesd)\b/i.test(window) && !/\b(?:flush|overcard|pair|combo)\b/i.test(window)) {
            if (claimed !== straightOuts) {
                return `claimed ${claimed} outs for OESD, actual straight outs = ${straightOuts}`;
            }
            continue;
        }
        if (/\bgutshot\b/i.test(window) && !/\b(?:flush|overcard|pair|combo)\b/i.test(window)) {
            if (claimed !== straightOuts) {
                return `claimed ${claimed} outs for gutshot, actual straight outs = ${straightOuts}`;
            }
            continue;
        }
        if (/\bflush\s+draw\b/i.test(window) && !/\b(?:straight|gutshot|oesd|open[- ]?ended|overcard|pair|combo)\b/i.test(window)) {
            if (flushOuts !== null && claimed !== flushOuts) {
                return `claimed ${claimed} outs for flush draw, actual flush outs = ${flushOuts}`;
            }
            continue;
        }
        if (/\bcombo\s+draw\b/i.test(window) && combinedOuts !== null && !/\b(?:overcard|pair)\b/i.test(window)) {
            if (Math.abs(claimed - combinedOuts) > 1) {
                return `claimed ${claimed} outs for combo draw, actual straight+flush outs = ${combinedOuts}`;
            }
            continue;
        }

        if (/\b(?:your|with)\s+\d{1,2}\s+(?:clean\s+)?outs?\b/i.test(window) && !/\b(?:overcard|pair|two\s+pair|trips|set|backdoor)\b/i.test(window)) {
            if (straightOuts === 8 && claimed === 4 && (!flushOuts || flushOuts === 0)) {
                return `claimed ${claimed} outs, but Hero holds an 8-out straight draw (${handTruth.straightDraw.outRanks.join('/')})`;
            }
            if (straightOuts === 4 && claimed === 8 && (!flushOuts || flushOuts === 0)) {
                return `claimed ${claimed} outs, but Hero only holds a 4-out gutshot (${handTruth.straightDraw.outRanks.join('/')})`;
            }
            if (straightOuts === 0 && flushOuts === 0 && !handTruth.hasTwoOvercards && claimed >= 8) {
                return `claimed ${claimed} outs, but Hero has 0 straight outs and 0 flush outs`;
            }
        }
    }
    return null;
}

/**
 * Evaluate made-hand and draw claims in a specific text slice against a specific
 * street's boardInfo + handTruth.
 */
function evaluateClaimsForStreet(claimText, heroHand, boardInfo, handTruth, defects) {
    if (!claimText || !handTruth || !boardInfo) return;
    const boardLabel = boardInfo.cards.map((c) => c.code).join(' ');

    // Overpair
    if (hasHeroClaim(claimText, /\boverpairs?\b/i) && !handTruth.isOverpair) {
        defects.push(
            `MADE_HAND_OVERPAIR: Claims Hero holds an overpair with ${heroHand.raw} on ${boardLabel} (max board rank value=${handTruth.maxBoard})`
        );
    }

    // Underpair
    if (hasHeroClaim(claimText, /\bunderpairs?\b/i)) {
        if (!handTruth.isPocketPair || !handTruth.isUnderpairBelowTop) {
            defects.push(
                `MADE_HAND_UNDERPAIR: Claims Hero holds an underpair with ${heroHand.raw} on ${boardLabel} (${handTruth.isSet ? 'Hero actually has a set' : handTruth.isOverpair ? 'Hero actually has an overpair' : 'Hero does not hold an underpair'})`
            );
        }
    }

    // Top pair
    if (
        hasHeroClaim(
            claimText,
            /\btop\s+pair\b/i,
            /\b(?:beats?|vs\.?|against|behind|below|worse\s+than|better\s+than|overpair\s+or|or\s+better)\s*$/i
        ) &&
        !handTruth.isTopPair &&
        !handTruth.isSet
    ) {
        defects.push(`MADE_HAND_TOP_PAIR: Claims Hero has top pair with ${heroHand.raw} on ${boardLabel}`);
    }

    // Set
    if (
        hasHeroClaim(
            claimText,
            /\b(?:top\s+|middle\s+|bottom\s+|flopped\s+|turned\s+|rivered\s+)?set\b(?!\s*(?:up|of\s+rules|the|by|at|in|to|aside|back|for|out|off|mining|mine|mines|mined|price|odds|pot|stack|trap|traps|range|ranges|frequency|frequencies))/i,
            /\b(?:set[- ]?mining|mining\s+for\s+a|flop(?:ping)?\s+a|hit(?:ting)?\s+a|make\s+a|draw(?:ing)?\s+to\s+a)\s*$/i
        ) &&
        !handTruth.isSet
    ) {
        defects.push(`MADE_HAND_SET: Claims Hero holds a set with ${heroHand.raw} on ${boardLabel}`);
    }

    // Two pair
    if (hasHeroClaim(claimText, /\btwo\s+pair\b/i) && !handTruth.hasTwoPairOrFullHouse) {
        defects.push(`MADE_HAND_TWO_PAIR: Claims Hero has two pair with ${heroHand.raw} on ${boardLabel}`);
    }

    // Two overcards
    if (hasHeroClaim(claimText, /\btwo\s+overcards\b/i) && !handTruth.hasTwoOvercards) {
        defects.push(
            `MADE_HAND_TWO_OVERCARDS: Claims Hero has two overcards with ${heroHand.raw} on ${boardLabel} (max board rank value=${handTruth.maxBoard})`
        );
    }

    // Made straight
    if (
        hasHeroClaim(
            claimText,
            /\b(?:made\s+straight|flopped\s+(?:a\s+|the\s+)?(?:nut\s+)?straight|hit\s+(?:a\s+|the\s+)?(?:nut\s+)?straight|turned\s+(?:a\s+|the\s+)?(?:nut\s+)?straight|rivered\s+(?:a\s+|the\s+)?(?:nut\s+)?straight)\b/i
        ) &&
        !handTruth.hasMadeStraight
    ) {
        defects.push(`MADE_HAND_STRAIGHT: Claims Hero has a made straight with ${heroHand.raw} on ${boardLabel}`);
    }

    // Made flush
    if (
        handTruth.flushState.known &&
        hasHeroClaim(
            claimText,
            /\b(?:made\s+flush|flopped\s+(?:a\s+|the\s+)?(?:nut\s+)?flush|hit\s+(?:a\s+|the\s+)?(?:nut\s+)?flush|turned\s+(?:a\s+|the\s+)?(?:nut\s+)?flush|rivered\s+(?:a\s+|the\s+)?(?:nut\s+)?flush)\b/i
        ) &&
        !handTruth.hasMadeFlush
    ) {
        defects.push(`MADE_HAND_FLUSH: Claims Hero has a made flush with ${heroHand.raw} on ${boardLabel}`);
    }

    // Draw & outs checks (flop/turn only)
    if (boardInfo.street === 'flop' || boardInfo.street === 'turn') {
        const backdoorPrefixRe = /\b(?:backdoor|runner[- ]?runner)\s*$/i;

        if (
            hasHeroClaim(claimText, /\bnut\s+flush\s+draw\b/i, backdoorPrefixRe) &&
            handTruth.flushState.known &&
            !handTruth.flushState.isNutFlushDraw
        ) {
            defects.push(
                `DRAW_NUT_FLUSH: Claims Hero has a nut flush draw with ${heroHand.raw} on ${boardLabel} (hasFlushDraw=${handTruth.flushState.hasFlushDraw}, isNut=${handTruth.flushState.isNutFlushDraw})`
            );
        }

        if (
            hasHeroClaim(claimText, /\bflush\s+draw\b/i, backdoorPrefixRe) &&
            handTruth.flushState.known &&
            !handTruth.flushState.hasFlushDraw
        ) {
            defects.push(
                `DRAW_FLUSH: Claims Hero has a flush draw with ${heroHand.raw} on ${boardLabel} (maxSuitCount=${handTruth.flushState.maxSuitCount}, hasMadeFlush=${handTruth.hasMadeFlush})`
            );
        }

        if (
            hasHeroClaim(claimText, /\b(?:open[- ]?ended\s+straight\s+draw|oesd)\b/i, backdoorPrefixRe) &&
            (handTruth.straightDraw.alreadyStraight || handTruth.straightDraw.outs !== 8)
        ) {
            defects.push(
                `DRAW_OESD: Claims Hero has an OESD with ${heroHand.raw} on ${boardLabel} (actual straight outs=${handTruth.straightDraw.outs}, alreadyStraight=${handTruth.straightDraw.alreadyStraight})`
            );
        }

        if (
            hasHeroClaim(claimText, /\bgutshot(?:\s+straight\s+draw)?\b/i, backdoorPrefixRe) &&
            (handTruth.straightDraw.alreadyStraight ||
                (handTruth.straightDraw.outs !== 4 && handTruth.straightDraw.outs !== 8))
        ) {
            defects.push(
                `DRAW_GUTSHOT: Claims Hero has a gutshot with ${heroHand.raw} on ${boardLabel} (actual straight outs=${handTruth.straightDraw.outs}, alreadyStraight=${handTruth.straightDraw.alreadyStraight})`
            );
        }

        if (hasHeroClaim(claimText, /\bcombo\s+draw\b/i, backdoorPrefixRe)) {
            const hasStraightDraw = !handTruth.straightDraw.alreadyStraight && handTruth.straightDraw.outs >= 4;
            const flushFailed = handTruth.flushState.known && !handTruth.flushState.hasFlushDraw;
            if (flushFailed || !hasStraightDraw) {
                defects.push(
                    `DRAW_COMBO: Claims Hero has a combo draw with ${heroHand.raw} on ${boardLabel} (flushDraw=${handTruth.flushState.hasFlushDraw}, straightOuts=${handTruth.straightDraw.outs})`
                );
            }
        }

        const outsMismatch = findOutsMismatch(claimText, handTruth, boardInfo);
        if (outsMismatch) {
            defects.push(`DRAW_OUTS_MISMATCH: ${outsMismatch} (${heroHand.raw} on ${boardLabel})`);
        }
    }
}

/**
 * Check if a strategy question recommends a GTO OOP dry-board donk bet
 * (e.g. SB/BB cold-caller donk-betting dry A/K/Q-high flop vs IP open-raiser).
 */
function checkDryBoardDonkBetHallucination(q, boardInfo, texture) {
    const qText = String(q?.question || '');
    const correctOpt = Array.isArray(q?.options) ? String(q.options[q.correct_index] || '') : '';
    if (!qText || !correctOpt) return null;

    // 1. Impossible donk-bet AFTER hero already checked and villain already bet!
    if (
        /\b(?:you|hero)\s+checks?(?:ed)?\b[^.?!]{0,50}\bbets?\b/i.test(qText) &&
        /\b(?:donk[- ]?bet|lead(?:ing)?\s+(?:the\s+flop\s+)?as\s+a\s+donk)\b/i.test(correctOpt) &&
        !/\b(?:don't|do\s+not|never|avoid|no,|not\s+donk)\b/i.test(correctOpt)
    ) {
        return 'GTO_IMPOSSIBLE_DONK: Correct answer recommends donk-betting after Hero already checked and Villain bet';
    }

    // 2. Does correct option actively recommend donk-betting / leading out as a donk?
    const recommendsDonk =
        (/\bdonk[- ]?(?:bet|lead)\b/i.test(correctOpt) || /\blead\s+out\b/i.test(correctOpt)) &&
        !/^(?:no\b|check\b|fold\b|call\b|never\b|avoid\b|don't\b|do\s+not\b)/i.test(correctOpt.trim()) &&
        !/\b(?:avoid\s+donk|never\s+donk|don't\s+donk|do\s+not\s+donk|instead\s+of\s+donk|suboptimal)\b/i.test(correctOpt);

    if (!recommendsDonk) return null;

    // 3. Is Hero OOP cold-caller in SB or BB vs IP preflop raiser?
    const heroIsBlind =
        /(?:you(?:'re|\s+are)?|hero)[^.?!]{0,50}?\b(?:in\s+the\s+)?(?:small\s+blind|big\s+blind|SB|BB)\b/i.test(qText) ||
        /\b(?:in\s+the\s+)?(?:small\s+blind|big\s+blind|SB|BB)\b[^.?!]{0,40}?\b(?:you|hero)\b/i.test(qText);
    const heroCalledRaise =
        /\b(?:you|hero)\s+(?:call|calls|called|defend|defends|defended|flat|flats|flatted)\b/i.test(qText) ||
        /\b(?:have\s+)?defended\s+against\s+a\b/i.test(qText);
    const ipRaiser =
        /\b(?:button|BTN|cutoff|CO|hijack|HJ|middle\s+position|MP|under\s+the\s+gun|UTG)\b[^.?!]{0,35}?\b(?:raises?|opens?|open-?raises?)\b/i.test(qText) ||
        /\bagainst\s+a\s+(?:button|BTN|cutoff|CO|hijack|HJ|MP|UTG)\s+(?:raise|open)\b/i.test(qText);

    if (!heroIsBlind || !heroCalledRaise || !ipRaiser) return null;

    // 4. Is the flop a dry high-card flop (A/K/Q high, non-monotone, non-3-connected, unpaired)?
    if (texture?.known && texture.isDryHighCardFlop) {
        const boardStr = boardInfo.flopCards.map((c) => c.code).join(' ');
        return `GTO_DRY_DONK_BET: Recommends OOP cold-caller donk-bet on dry high-card flop (${boardStr}) vs IP preflop raiser (near-0% GTO frequency)`;
    }

    return null;
}

/**
 * Structural & SYNC sanity check (broken correct_index, duplicate options,
 * answer vs explanation contradiction).
 */
function checkStructureAndSync(q) {
    const defects = [];
    if (!q || typeof q !== 'object') {
        return ['SYNC_ERROR: Question object is missing'];
    }
    if (!optionCountInRange(q.options)) {
        defects.push(`SYNC_ERROR: Expected ${MIN_OPTION_COUNT} to ${MAX_OPTION_COUNT} options, got ${Array.isArray(q.options) ? q.options.length : 0}`);
        return defects;
    }
    if (typeof q.correct_index !== 'number' || !Number.isInteger(q.correct_index) || q.correct_index < 0 || q.correct_index >= q.options.length) {
        defects.push(`SYNC_ERROR: Invalid correct_index (${q.correct_index})`);
        return defects;
    }

    const normalizedOpts = q.options.map((o) => String(o || '').trim().toLowerCase());
    if (normalizedOpts.some((o) => o.length === 0)) {
        defects.push('SYNC_ERROR: One or more options are empty');
    }
    if (new Set(normalizedOpts).size !== normalizedOpts.length) {
        defects.push('SYNC_ERROR: Duplicate answer options detected');
    }

    const correctOpt = String(q.options[q.correct_index] || '');
    const exp = String(q.explanation || '');
    if (exp) {
        const optionLetters = ['a', 'b', 'c', 'd'];
        const explicitMatch = exp.match(/correct\s*(?:answer|option|play|choice)?\s*is\s*(?:option\s*)?([a-d])\b/i);
        if (explicitMatch) {
            const idx = optionLetters.indexOf(explicitMatch[1].toLowerCase());
            if (idx !== -1 && idx !== q.correct_index) {
                defects.push(`SYNC_ERROR: Explanation says answer is ${explicitMatch[1].toUpperCase()} but correct_index=${q.correct_index}`);
            }
        }
        const optIsCorrect = exp.match(/\boption\s*([a-d])\s*(?:is\s*(?:the\s*)?correct|is\s*right)\b/i);
        if (optIsCorrect) {
            const idx = optionLetters.indexOf(optIsCorrect[1].toLowerCase());
            if (idx !== -1 && idx !== q.correct_index) {
                defects.push(`SYNC_ERROR: Explanation says "Option ${optIsCorrect[1].toUpperCase()} is correct" but correct_index=${q.correct_index}`);
            }
        }

        const actionWords = ['fold', 'call', 'raise', 'shove', 'check', 'bet', 'limp'];
        const correctAction = correctOpt.toLowerCase().trim().split(/[\s,–—-]+/)[0];
        if (actionWords.includes(correctAction)) {
            const expLower = exp.toLowerCase();
            const directRec = expLower.match(
                /\b(?:the\s+(?:best|optimal|correct|gto)\s+(?:play|action|move|decision|line)\s+is\s+(?:to\s+)?|you\s+should\s+|hero\s+should\s+)(fold|call|raise|shove|check|bet|limp)\b/
            );
            if (directRec && directRec[1] !== correctAction) {
                const recVerb = directRec[1];
                const compatible =
                    (correctAction === 'call' && recVerb === 'check' && /\bcheck-?call\b/i.test(expLower)) ||
                    (correctAction === 'check' && (recVerb === 'call' || recVerb === 'raise') && /\bcheck-?(?:call|raise)\b/i.test(correctOpt)) ||
                    (correctAction === 'shove' && recVerb === 'raise') ||
                    (correctAction === 'raise' && recVerb === 'shove') ||
                    (correctAction === 'bet' && recVerb === 'raise' && /\b(?:c-?bet|value\s+bet)\b/i.test(expLower));
                if (!compatible) {
                    const correctCount = (expLower.match(new RegExp(`\\b${escapeRegex(correctAction)}\\b`, 'g')) || []).length;
                    const recCount = (expLower.match(new RegExp(`\\b${escapeRegex(recVerb)}\\b`, 'g')) || []).length;
                    if (recCount > correctCount + 1) {
                        defects.push(`SYNC_ERROR: Correct option starts with "${correctAction}" but explanation recommends "${recVerb}" (${recCount}x vs ${correctCount}x)`);
                    }
                }
            }
        }
    }

    return defects;
}

/**
 * Check if the correct option or explanation claims a specific card (e.g. `Jh`,
 * `Th`, `As`, `6s`, `J♥`) blocks sets or two pair when that card's rank does NOT
 * actually appear on the dealt board.
 */
function checkBlockerNotOnBoard(q, boardInfo) {
    if (!boardInfo || !Array.isArray(boardInfo.cards) || boardInfo.cards.length < 3) {
        return [];
    }
    const defects = [];
    const boardRanks = new Set(boardInfo.cards.map((c) => c.rank));
    const boardLabel = boardInfo.cards.map((c) => c.code).join(' ');
    const correctOpt = Array.isArray(q?.options) ? String(q.options[q.correct_index] || '') : '';
    const expText = String(q?.explanation || '');
    const sources = [correctOpt, expText].filter(Boolean);

    const exactCardTokenRe = new RegExp(EXACT_CARD_SRC);
    const blockerRe = new RegExp(
        `(?<![A-Za-z0-9♠♣♥♦])(10|[AKQJT2-9])([shdc♠♣♥♦])(?![A-Za-z0-9♠♣♥♦])([^.!?;]{0,24}?)\\b[Bb]locks?\\b([^.!?;]{0,52}?)\\b(?:[Ss]ets?|[Tt]wo[- ]?[Pp]air)\\b`,
        'g'
    );

    for (const src of sources) {
        blockerRe.lastIndex = 0;
        let m;
        while ((m = blockerRe.exec(src)) !== null) {
            const rawRank = m[1];
            const rawSuit = m[2];
            const gapBeforeBlocks = m[3] || '';
            // If another exact card appears closer to "blocks", let that match speak for itself
            if (exactCardTokenRe.test(gapBeforeBlocks)) continue;
            // Skip negated claims ("does not block", "doesn't block", "never blocks", "unblocks")
            if (/\b(?:not|never|cannot|can't|doesn't|don't|fails?\s+to)\s*$/i.test(gapBeforeBlocks)) continue;
            if (/\bun$/i.test(gapBeforeBlocks)) continue;

            const rank = normalizeRankChar(rawRank);
            if (!rank) continue;
            if (!boardRanks.has(rank)) {
                const cardLabel = `${rawRank}${rawSuit}`;
                defects.push(
                    `BLOCKER_NOT_ON_BOARD: Claims ${cardLabel} blocks sets or two pair on ${boardLabel}, but rank ${rank} does not appear on the board`
                );
            }
        }
    }

    return defects;
}

/**
 * Check for arbitrary mixed-frequency percentage options in strategy categories
 * (e.g. >=3 options that are bare percentage-frequency variations of an action
 * like `Check-call 40% / 50% / 60% of the time`, or claiming Hero is indifferent
 * between check-calling and check-folding when holding an 8+ out OESD/flush draw).
 */
function checkArbitraryMixedFreqOptions(q, heroHand, boardInfo, handTruth) {
    const defects = [];
    const qText = String(q?.question || '');
    const opts = Array.isArray(q?.options) ? q.options.map((o) => String(o || '').trim()) : [];
    const correctOpt = Number.isInteger(q?.correct_index) ? String(opts[q.correct_index] || '') : '';

    // 1. Indifference hallucination with an 8+ out straight draw or flush draw
    if (
        handTruth &&
        boardInfo &&
        (boardInfo.street === 'flop' || boardInfo.street === 'turn')
    ) {
        const straightOuts = handTruth.straightDraw?.outs || 0;
        const flushOuts = handTruth.flushState?.flushOuts || 0;
        const combinedOuts = handTruth.drawOuts?.combinedOuts || 0;
        const bestDrawOuts = Math.max(straightOuts, flushOuts, combinedOuts);

        if (bestDrawOuts >= 8) {
            const indiffText = `${qText} ${correctOpt}`;
            if (/\bindifferent\s+between\s+(?:check-?)?(?:calling|folding)\s+and\s+(?:check-?)?(?:folding|calling)\b/i.test(indiffText)) {
                const boardLabel = boardInfo.cards.map((c) => c.code).join(' ');
                defects.push(
                    `ARBITRARY_MIXED_FREQ_OPTIONS: Claims Hero is indifferent between calling and folding while holding an ${bestDrawOuts}-out draw (${heroHand?.raw || 'draw'} on ${boardLabel})`
                );
            }
        }
    }

    // 2. >=3 options are bare percentage-frequency action variations (not pot sizing or pure MDF/pot-odds math)
    if (opts.length >= 3 && opts.length <= MAX_OPTION_COUNT) {
        const hasContext =
            Boolean(heroHand) ||
            (boardInfo && boardInfo.cards.length >= 3) ||
            /\b(?:flop|turn|river|c-?bet|check-?call|check-?raise|mixed\s+strategy|mixed\s+defense|mixed\s+betting)\b/i.test(qText);

        const asksPureMathFormula =
            /\b(?:MDF|minimum\s+defense\s+frequency|pot\s+odds|required\s+equity|minimum\s+equity|breakeven|break-?even|alpha)\b/i.test(qText) &&
            !/\b(?:mixed\s+defense|mixed\s+strategy|mixed\s+betting|exploitative|exploit|overfolds?|under-?folds?|under-?bluffs?|indifferent)\b/i.test(qText);

        if (hasContext && !asksPureMathFormula) {
            const actionFreqRe =
                /\b(?:check-?call|check-?raise|check-?fold|c-?bet|bet|barrel|call|fold|raise|shove|jam|defend|bluff|continue)\b[^.?!]{0,28}?\b\d+(?:\.\d+)?\s*(?:%|percent\b)/i;
            const bareRangeFreqRe =
                /^\s*\d+(?:\.\d+)?\s*(?:%|percent\b)\s*(?:of\s+(?:your\s+|the\s+)?(?:range|hands|time|continuing\s+range))?\s*$/i;
            const potSizingRe = /\b\d+(?:\.\d+)?\s*(?:%|percent\b)\s*(?:of\s+(?:the\s+)?)?pot\b/i;
            const pureMathOptRe = /\b(?:MDF\s+is|\d+(?:\.\d+)?\s*%\s+equity|pot\s+odds)\b/i;

            const freqOptions = opts.filter((opt) => {
                const pctMatch = opt.match(/\b(\d+(?:\.\d+)?)\s*(?:%|percent\b)/i);
                if (!pctMatch) return false;
                const pctVal = parseFloat(pctMatch[1]);
                if (!Number.isFinite(pctVal) || pctVal <= 0 || pctVal >= 100) return false;
                if (potSizingRe.test(opt)) return false;
                if (pureMathOptRe.test(opt)) return false;
                return actionFreqRe.test(opt) || bareRangeFreqRe.test(opt);
            });

            if (freqOptions.length >= 3) {
                defects.push(
                    `ARBITRARY_MIXED_FREQ_OPTIONS: ${freqOptions.length} options are arbitrary percentage-frequency action variations`
                );
            }
        }
    }

    return defects;
}

/**
 * Analyze whether a question exhibits a severe answer-length giveaway where the
 * correct option is both > 2.0x the average distractor length AND > 55 chars.
 * Works for any question with 3 to 6 options. A two-option question has a
 * single distractor, so there is no average to stand out from: never flagged.
 */
function analyzeAnswerLengthGiveaway(q) {
    if (!q || !optionCountInRange(q.options) || q.options.length < 3) {
        return {
            flagged: false,
            code: null,
            correctLength: 0,
            avgDistractorLength: 0,
            ratio: 0,
        };
    }
    const idx = q.correct_index;
    if (typeof idx !== 'number' || !Number.isInteger(idx) || idx < 0 || idx >= q.options.length) {
        return {
            flagged: false,
            code: null,
            correctLength: 0,
            avgDistractorLength: 0,
            ratio: 0,
        };
    }

    const trimmed = q.options.map((o) => String(o || '').trim());
    const correctLength = trimmed[idx].length;
    const distractorLengths = trimmed.filter((_, i) => i !== idx).map((o) => o.length);
    const avgDistractorLength =
        distractorLengths.reduce((sum, len) => sum + len, 0) / distractorLengths.length;
    const ratio = avgDistractorLength > 0 ? correctLength / avgDistractorLength : 0;
    const flagged = correctLength > 55 && avgDistractorLength > 0 && correctLength > 2.0 * avgDistractorLength;

    return {
        flagged,
        code: flagged ? 'SEVERE_ANSWER_LENGTH_GIVEAWAY' : null,
        correctLength,
        avgDistractorLength,
        ratio,
    };
}

/**
 * Advisory helper returning true when the correct option is a severe length
 * giveaway (> 2.0x average distractor length AND > 55 characters).
 */
function hasSevereLengthGiveaway(q) {
    return analyzeAnswerLengthGiveaway(q).flagged;
}

/**
 * Evaluate a Trivia question for deterministic poker hand-truth, draw/outs,
 * board-texture, duplicate-card, blocker-on-board, arbitrary mixed-frequency,
 * GTO donk-bet, SYNC, and postflop-context truth.
 *
 * @param {object} q - Question object `{ question, options, correct_index, explanation, category }`
 * @returns {{ valid: boolean, defects: string[], advisories: string[], details: object }}
 */
function evaluatePokerQuestionTruth(q) {
    const defects = [];
    const advisories = [];
    const qText = String(q?.question || '');
    const correctOpt = Array.isArray(q?.options) ? String(q.options[q.correct_index] || '') : '';
    const expText = String(q?.explanation || '');
    const category = String(q?.category || '');
    const isStrategy = !category || STRATEGY_CATEGORY_SET.has(category);

    // 0. Structure & SYNC checks (applies to ALL categories)
    defects.push(...checkStructureAndSync(q));

    // 0b. Advisory severe answer-length giveaway check (applies to ALL categories)
    const lengthGiveaway = analyzeAnswerLengthGiveaway(q);
    if (lengthGiveaway.flagged) {
        advisories.push(
            `SEVERE_ANSWER_LENGTH_GIVEAWAY: Correct option (${lengthGiveaway.correctLength} chars) is ${lengthGiveaway.ratio.toFixed(2)}x average distractor length (${lengthGiveaway.avgDistractorLength.toFixed(1)} chars)`
        );
    }

    // 1. Parse Hero hand & Board cards
    const heroHand = extractHeroHand(qText);
    const boardInfo = extractBoardCards(qText);
    const texture = classifyBoardTexture(boardInfo);
    const handTruth = evaluateHandTruth(heroHand, boardInfo);

    // 2. Duplicate Dealt Card Check (Hero + Board, ASCII & Unicode, including board self-duplicates)
    const duplicateCards = findDuplicateDealtCards(heroHand?.cards || [], boardInfo.cards);
    if (duplicateCards.length > 0) {
        defects.push(`DUP_CARD: Duplicate dealt card(s) detected: ${duplicateCards.join(', ')}`);
    }

    // 2b. Blocker-not-on-board check (specific card claimed to block sets/two-pair must appear on board)
    if (boardInfo.cards.length >= 3) {
        defects.push(...checkBlockerNotOnBoard(q, boardInfo));
    }

    // 3 & 4. Street-aware Deterministic Made-Hand & Draw Verification
    if (handTruth) {
        if (boardInfo.turnCard && boardInfo.turnOffset > 0 && boardInfo.flopCards.length === 3) {
            // Split question text into flop narrative vs post-turn narrative so a valid
            // "flop gave you a flush draw -> turn completed the flush" hand is evaluated
            // accurately on each street!
            const flopBoardInfo = {
                ...boardInfo,
                cards: boardInfo.flopCards,
                turnCard: null,
                riverCard: null,
                street: 'flop',
            };
            const flopTruth = evaluateHandTruth(heroHand, flopBoardInfo);
            const flopSlice = qText.slice(0, boardInfo.turnOffset);
            const postTurnSlice = qText.slice(boardInfo.turnOffset);

            evaluateClaimsForStreet(flopSlice, heroHand, flopBoardInfo, flopTruth, defects);
            evaluateClaimsForStreet([postTurnSlice, correctOpt, expText].filter(Boolean).join(' | '), heroHand, boardInfo, handTruth, defects);
        } else {
            const joinedClaims = [qText, correctOpt, expText].filter(Boolean).join(' | ');
            evaluateClaimsForStreet(joinedClaims, heroHand, boardInfo, handTruth, defects);
        }
    }

    // 5. Deterministic Board Texture Verification (requires >=3 board cards)
    if (texture.known) {
        const boardClaimText = `${qText} ${expText}`;

        if (
            texture.flopDistinctSuits !== null &&
            /\brainbow\b/i.test(boardClaimText) &&
            !/\b(?:not|non[- ]?)\s*rainbow\b/i.test(boardClaimText) &&
            !texture.isRainbowFlop
        ) {
            defects.push(
                `TEXTURE_RAINBOW: Claims rainbow flop but ${boardInfo.flopCards.map((c) => c.code).join(' ')} has ${texture.flopDistinctSuits} suit(s)`
            );
        }

        if (
            texture.flopDistinctSuits !== null &&
            /\bmonotone\b(?!\s+potential\b)/i.test(boardClaimText) &&
            !/\b(?:not|non[- ]?|turning|becomes?)\s+monotone\b/i.test(boardClaimText) &&
            !texture.isMonotoneFlop
        ) {
            defects.push(
                `TEXTURE_MONOTONE: Claims monotone flop but ${boardInfo.flopCards.map((c) => c.code).join(' ')} has ${texture.flopDistinctSuits} suit(s)`
            );
        }

        if (
            /\bpaired\s+(?:board|flop|texture)\b/i.test(boardClaimText) &&
            !/\b(?:unpaired|not\s+paired|non[- ]?paired|if\s+the\s+board\s+pairs|on\s+a\s+paired\s+board\s+in\s+general)\b/i.test(boardClaimText) &&
            !texture.isBoardPaired
        ) {
            defects.push(
                `TEXTURE_PAIRED: Claims paired board but ${boardInfo.cards.map((c) => c.code).join(' ')} has no paired rank`
            );
        }

        if (
            /\bdry\s+(?:board|flop)\b|\(\s*dry\b/i.test(boardClaimText) &&
            !/\b(?:not\s+(?:a\s+)?dry|less\s+dry|formerly\s+dry)\b/i.test(boardClaimText)
        ) {
            if (texture.isMonotoneFlop) {
                defects.push(
                    `TEXTURE_DRY_CONFLICT: Claims dry board on monotone flop ${boardInfo.flopCards.map((c) => c.code).join(' ')}`
                );
            } else if (texture.isThreeConnectedFlop && (texture.isTwoToneFlop || texture.isConsecutiveThreeFlop)) {
                defects.push(
                    `TEXTURE_DRY_CONFLICT: Claims dry board on 3-connected straight flop ${boardInfo.flopCards.map((c) => c.code).join(' ')}`
                );
            }
        }
    }

    // 6. GTO Strategy & Postflop Context Hallucination Checks
    if (isStrategy) {
        const donkDefect = checkDryBoardDonkBetHallucination(q, boardInfo, texture);
        if (donkDefect) defects.push(donkDefect);

        defects.push(...checkArbitraryMixedFreqOptions(q, heroHand, boardInfo, handTruth));

        // Missing critical context: currently facing an unsized postflop bet with neither bet size nor pot size
        const isPostflop = boardInfo.cards.length >= 3 || /\b(?:on\s+the\s+(?:flop|turn|river)|flop\s+(?:is|comes))\b/i.test(qText);
        if (isPostflop) {
            const facingUnresolvedBet =
                (/\b(?:villain|opponent|UTG|MP|LJ|HJ|CO|BTN|SB|BB|button|cutoff|hijack|small\s+blind|big\s+blind|raiser|aggressor|he|she)\s+(?:bets?|c-?bets?|barrels?|leads?|donk[- ]?bets?)\b/i.test(qText) ||
                    /\bfacing\s+a\s+(?:flop\s+|turn\s+|river\s+)?(?:c-?bet|bet|barrel|lead|donk[- ]?bet)\b/i.test(qText)) &&
                !/\b(?:c-?bets?|bets?),?\s+and\s+(?:you|hero)\s+(?:call|calls|called)\b/i.test(qText) &&
                !/\bwho\s+has\s+the\s+range\s+advantage\b/i.test(qText);
            if (facingUnresolvedBet) {
                const hasBetSize =
                    /\b(?:bets?|c-?bets?|barrels?|leads?|donk[- ]?bets?|facing\s+a)\s+(?:of\s+)?(?:about\s+|roughly\s+|around\s+|~)?(?:\$?\d+(?:\.\d+)?\s*(?:BB|bb|%|k|chips?)?|\d+\/\d+\s*pot|half[- ]?pot|third[- ]?pot|quarter[- ]?pot|pot[- ]?sized?|full[- ]?pot|pot\b|overbet|min[- ]?bet|small|large|big|all[- ]?in)/i.test(qText) ||
                    /\b(?:pot[- ]?sized?|half[- ]?pot|\d+%\s*(?:of\s+(?:the\s+)?)?pot|\d+\/\d+\s*pot)\s+(?:bet|c-?bet|barrel|lead)\b/i.test(qText);
                const hasPotSize =
                    /\bpot(?:\s+(?:is|of|:))?\s*\$?\d+(?:\.\d+)?/i.test(qText) ||
                    /\binto\s+(?:a\s+|the\s+)?\$?\d+(?:\.\d+)?\s*(?:BB|bb)?(?:\s+pot)?/i.test(qText) ||
                    /\b(?:3-?bet\s+pot|4-?bet\s+pot|single[- ]?raised\s+pot|SRP|limped\s+pot)\b/i.test(qText) ||
                    /\b(?:opens?|raises?|3-?bets?|4-?bets?)\s+to\s+\$?\d+(?:\.\d+)?/i.test(qText);
                if (!hasBetSize && !hasPotSize) {
                    defects.push('MISSING_POSTFLOP_CONTEXT: Postflop scenario facing a bet states neither bet size nor pot size');
                }
            }
        }
    }

    // Deduplicate identical defect strings
    const uniqueDefects = [...new Set(defects)];
    const uniqueAdvisories = [...new Set(advisories)];

    return {
        valid: uniqueDefects.length === 0,
        defects: uniqueDefects,
        advisories: uniqueAdvisories,
        details: {
            heroHand,
            board: boardInfo,
            texture,
            handTruth,
            duplicateCards,
            lengthGiveaway,
        },
    };
}
return {
    evaluatePokerQuestionTruth,
    checkBlockerNotOnBoard,
    checkArbitraryMixedFreqOptions,
    analyzeAnswerLengthGiveaway,
    hasSevereLengthGiveaway,
};
})();

// ═══════════════════════════════════════════════════════════════════════════
// CHECK 1: STRUCTURE VALIDATION
// ═══════════════════════════════════════════════════════════════════════════
function checkStructure(q) {
    const errors = [];

    if (!q.question || typeof q.question !== 'string' || q.question.trim().length < 20) {
        errors.push('STRUCT-01: Question text missing or too short (< 20 chars)');
    }

    const optionCountOk = optionCountInRange(q.options);
    if (!optionCountOk) {
        errors.push(`STRUCT-02: Must have ${MIN_OPTION_COUNT} to ${MAX_OPTION_COUNT} options (got ${q.options?.length || 0})`);
    } else {
        q.options.forEach((opt, i) => {
            if (!opt || typeof opt !== 'string' || opt.trim().length < 3) {
                errors.push(`STRUCT-03: Option ${i} is empty or too short`);
            }
        });

        // Check for duplicate options
        const normalized = q.options.map(o => o.toLowerCase().trim());
        const unique = new Set(normalized);
        if (unique.size !== normalized.length) {
            errors.push('STRUCT-04: Duplicate options detected');
        }
    }

    const maxIndex = optionCountOk ? q.options.length - 1 : MAX_OPTION_COUNT - 1;
    if (typeof q.correct_index !== 'number' || !Number.isInteger(q.correct_index) || q.correct_index < 0 || q.correct_index > maxIndex) {
        errors.push(`STRUCT-05: Invalid correct_index: ${q.correct_index} (must be 0-${maxIndex})`);
    }

    if (!q.explanation || typeof q.explanation !== 'string' || q.explanation.trim().length < 30) {
        errors.push('STRUCT-06: Explanation missing or too short (< 30 chars)');
    }

    if (!q.category || typeof q.category !== 'string') {
        errors.push('STRUCT-07: Category missing');
    }

    return errors;
}

// ═══════════════════════════════════════════════════════════════════════════
// CHECK 2: SYNC CHECK — Correct Answer ↔ Explanation Alignment
// ═══════════════════════════════════════════════════════════════════════════
function checkSync(q) {
    const errors = [];
    if (!q.options || !q.explanation || typeof q.correct_index !== 'number') return errors;

    const correctOption = q.options[q.correct_index];
    if (!correctOption) return ['SYNC-01: correct_index points to non-existent option'];

    const explanation = q.explanation.toLowerCase();
    const correctText = correctOption.toLowerCase();

    // Extract the first meaningful word/phrase from the correct option
    const correctAction = correctText.split(/[\s,—-]+/)[0]; // e.g., "call", "fold", "raise", "shove"
    const actionWords = ['fold', 'call', 'raise', 'shove', 'check', 'bet', 'limp', 'yes', 'no'];

    // For strategy questions, check if explanation supports the correct action
    if (actionWords.includes(correctAction)) {
        // Check if any OTHER option's action word appears more prominently in explanation
        const wrongOptions = q.options.filter((_, i) => i !== q.correct_index);
        for (const wrongOpt of wrongOptions) {
            const wrongAction = wrongOpt.toLowerCase().split(/[\s,—-]+/)[0];
            if (actionWords.includes(wrongAction) && wrongAction !== correctAction) {
                // Count how many times each action appears in explanation
                const correctCount = (explanation.match(new RegExp(`\\b${escapeRegex(correctAction)}\\b`, 'gi')) || []).length;
                const wrongCount = (explanation.match(new RegExp(`\\b${escapeRegex(wrongAction)}\\b`, 'gi')) || []).length;

                // If wrong action appears MORE than correct action in explanation, flag it
                if (wrongCount > correctCount + 2) {
                    errors.push(`SYNC-02: Explanation mentions wrong action "${wrongAction}" (${wrongCount}x) more than correct "${correctAction}" (${correctCount}x)`);
                }
            }
        }
    }

    // Check if explanation explicitly says "correct answer is Option X" and it matches
    const optionLetters = ['a', 'b', 'c', 'd'];
    const explicitMatch = explanation.match(/correct\s*(?:answer|option|play|choice)?\s*is\s*(?:option\s*)?([a-d])/i);
    if (explicitMatch) {
        const claimedIndex = optionLetters.indexOf(explicitMatch[1].toLowerCase());
        if (claimedIndex !== -1 && claimedIndex !== q.correct_index) {
            errors.push(`SYNC-03: Explanation says "correct answer is ${explicitMatch[1].toUpperCase()}" but correct_index points to ${optionLetters[q.correct_index].toUpperCase()}`);
        }
    }

    // Check for "Option X is correct" pattern
    const optionIsCorrect = explanation.match(/option\s*([a-d])\s*(?:is\s*(?:the\s*)?correct|is\s*right)/i);
    if (optionIsCorrect) {
        const claimedIndex = optionLetters.indexOf(optionIsCorrect[1].toLowerCase());
        if (claimedIndex !== -1 && claimedIndex !== q.correct_index) {
            errors.push(`SYNC-04: Explanation states "Option ${optionIsCorrect[1].toUpperCase()} is correct" but correct_index=${q.correct_index}`);
        }
    }

    return errors;
}

// ═══════════════════════════════════════════════════════════════════════════
// CHECK 3: MATH VALIDATION — Pot Odds, Equity, Stack/Shove, Outs, Hand-Truth
// ═══════════════════════════════════════════════════════════════════════════
function checkMath(q, truthResult = null) {
    const errors = [];
    const fullText = `${q.question} ${q.explanation || ''}`;

    // --- Outs check ---
    const outsPatterns = [
        { regex: /gutshot.*?(\d+)\s*outs/i, expected: 4, name: 'gutshot' },
        { regex: /(\d+)\s*outs.*?gutshot/i, expected: 4, name: 'gutshot' },
        { regex: /open.?ended\s*straight\s*draw.*?(\d+)\s*outs/i, expected: 8, name: 'OESD' },
        { regex: /OESD.*?(\d+)\s*outs/i, expected: 8, name: 'OESD' },
        { regex: /(\d+)\s*outs.*?OESD/i, expected: 8, name: 'OESD' },
        { regex: /flush\s*draw.*?(\d+)\s*outs/i, expected: 9, name: 'flush draw' },
        { regex: /(\d+)\s*outs.*?flush\s*draw/i, expected: 9, name: 'flush draw' },
    ];

    for (const pattern of outsPatterns) {
        const match = fullText.match(pattern.regex);
        if (match) {
            const claimed = parseInt(match[1]);
            if (claimed !== pattern.expected) {
                errors.push(`MATH-01: ${pattern.name} claimed ${claimed} outs but should be ${pattern.expected}`);
            }
        }
    }

    // --- Stack vs Shove check ---
    const stackShoveMatch = fullText.match(/(\d+)\s*BB\s*effective.*?shoves?\s*(?:for\s*)?(\d+)\s*BB/i);
    if (stackShoveMatch) {
        const effective = parseInt(stackShoveMatch[1]);
        const shoveSize = parseInt(stackShoveMatch[2]);
        if (shoveSize > effective) {
            errors.push(`MATH-02: Shove size (${shoveSize}BB) exceeds effective stack (${effective}BB)`);
        }
    }

    // --- Pot odds sanity check ---
    const potOddsMatch = fullText.match(/getting\s*(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)\s*(?:pot\s*)?odds/i);
    if (potOddsMatch && stackShoveMatch) {
        const claimedRatio = parseFloat(potOddsMatch[1]) / parseFloat(potOddsMatch[2]);
        const shoveAmt = parseInt(stackShoveMatch[2]);
        // Rough actual odds: pot = shoveAmt + 1BB (our blind), call = shoveAmt - 1BB
        const pot = shoveAmt + 1;
        const callAmt = Math.max(1, shoveAmt - 1);
        const actualRatio = pot / callAmt;

        // Allow 30% tolerance
        if (Math.abs(claimedRatio - actualRatio) / actualRatio > 0.3) {
            errors.push(`MATH-03: Claimed ${potOddsMatch[1]}:${potOddsMatch[2]} odds (${claimedRatio.toFixed(1)}:1) but scenario gives ~${actualRatio.toFixed(1)}:1`);
        }
    }

    // --- MDF check ---
    // Only cross-check when the text contains exactly ONE distinct bet-size
    // percentage. A multi-street question ("bet 50% pot on the flop, 75% pot on
    // the turn... MDF is 57%") used to be validated against whichever size
    // appeared FIRST, which both rejected correct questions and passed wrong
    // ones. Kept identical to src/lib/triviaValidator.js.
    const mdfMatch = fullText.match(/MDF.*?(\d+)%/i);
    if (mdfMatch) {
        const claimedMdf = parseInt(mdfMatch[1]);
        const potPctMatches = fullText.match(/(\d+)\s*%\s*(?:of\s*(?:the\s*)?)?pot/gi) || [];
        const distinctSizes = new Set(
            potPctMatches
                .map(m => parseInt(m.match(/(\d+)/)?.[1] || '', 10))
                .filter(n => Number.isFinite(n))
        );
        if (/pot[- ]?size[d]?\s*bet/i.test(fullText)) distinctSizes.add(100);

        if (distinctSizes.size === 1) {
            const betPct = [...distinctSizes][0];
            const expectedMdf = Math.round((1 / (1 + betPct / 100)) * 100);
            if (Math.abs(claimedMdf - expectedMdf) > 5) {
                errors.push(`MATH-04: MDF claimed ${claimedMdf}% but for ${betPct}% pot bet, MDF should be ~${expectedMdf}%`);
            }
        }
    }

    // --- Equity percentage sanity ---
    const equityMatch = fullText.match(/(\d+(?:\.\d+)?)\s*%\s*equity/gi);
    if (equityMatch) {
        for (const m of equityMatch) {
            const pct = parseFloat(m);
            if (pct > 100 || pct < 0) {
                errors.push(`MATH-05: Impossible equity percentage: ${pct}%`);
            }
        }
    }

    // --- MATH-06: Deterministic hand-strength, draw/outs, and board-texture verification ---
    const handTruthResult = truthResult || evaluatePokerQuestionTruth(q);
    for (const defect of handTruthResult.defects) {
        if (MATH_06_DEFECT_RE.test(defect)) {
            errors.push(`MATH-06: ${defect}`);
        }
    }

    return errors;
}

function extractBoardCards(text) {
    const q = String(text || '');
    const cards = [];
    const flop = q.match(/(?:flop(?:\s+is|\s+comes)?|board:)\s*([AKQJT2-9][shdc])(?:[, ]+)([AKQJT2-9][shdc])(?:[, ]+)([AKQJT2-9][shdc])/i);
    if (flop) cards.push(flop[1], flop[2], flop[3]);
    for (const street of ['turn', 'river']) {
        const m = q.match(new RegExp(`\\b${street}(?:\\s+is|:)?\\s*([AKQJT2-9][shdc])\\b`, 'i'));
        if (m) cards.push(m[1]);
    }
    return cards.map(card => card.toLowerCase());
}

function extractHeroCards(text) {
    const m = String(text || '').match(/(?:hold|holds|holding|with)\s+([AKQJT2-9][shdc])\s*([AKQJT2-9][shdc])\b/i);
    return m ? [m[1].toLowerCase(), m[2].toLowerCase()] : [];
}

function findDuplicateDealtCard(text) {
    const hero = extractHeroCards(text);
    const board = extractBoardCards(text);
    if (hero.length === 0 || board.length === 0) return null;
    const dealt = [...hero, ...board];
    return dealt.find((card, index) => dealt.indexOf(card) !== index) || null;
}

const PREFLOP_ORDER = {
    UTG: 0, EP: 0, 'UTG+1': 1, 'UTG+2': 2,
    MP: 3, 'MP+1': 3, LJ: 3,
    HJ: 4, CO: 5, BTN: 6, SB: 7, BB: 8,
};
const POS_TOKEN = 'UTG\\+2|UTG\\+1|UTG|EP|MP\\+1|MP|LJ|HJ|CO|BTN|SB|BB';

function detectHeroPreflopSeat(q) {
    const abbrev = q.match(new RegExp(`(?:you(?:'re|\\s+are)?|hero)(?:\\s+(?:in|on))?\\s+(?:the\\s+)?(${POS_TOKEN})\\b`, 'i'))
        || q.match(new RegExp(`\\b(?:hero|you)\\s+(?:hold|holds|holding|have|has|are|is|sit|sits|with)\\b[^.?!]{0,60}?\\b(?:in|on)\\s+(?:the\\s+)?(${POS_TOKEN})\\b`, 'i'))
        || q.match(new RegExp(`\\bhero\\b[^.?!]{0,80}?\\b(?:in|on)\\s+(?:the\\s+)?(${POS_TOKEN})\\b`, 'i'));
    if (abbrev) return abbrev[1].toUpperCase();
    const spelled = [
        [/(?:you(?:'re|\s+are)?|hero)[^.?!]{0,50}?\bon\s+the\s+button\b/i, 'BTN'],
        [/(?:you(?:'re|\s+are)?|hero)[^.?!]{0,50}?\bin\s+the\s+(?:cutoff|cut-?off)\b/i, 'CO'],
        [/(?:you(?:'re|\s+are)?|hero)[^.?!]{0,50}?\bin\s+the\s+(?:hijack|hi-?jack)\b/i, 'HJ'],
        [/(?:you(?:'re|\s+are)?|hero)[^.?!]{0,50}?\bin\s+the\s+(?:lojack|lo-?jack)\b/i, 'LJ'],
        [/(?:you(?:'re|\s+are)?|hero)[^.?!]{0,50}?\b(?:under\s+the\s+gun|under-the-gun)\b/i, 'UTG'],
        [/(?:you(?:'re|\s+are)?|hero)[^.?!]{0,50}?\bin\s+middle\s+position\b/i, 'MP'],
    ];
    for (const [re, pos] of spelled) {
        if (re.test(q)) return pos;
    }
    return null;
}

/** Catch impossible preflop seat-order violations (Hero vs opener and explicit opener vs caller). */
function impossibleLaterPositionOpen(text) {
    const q = String(text || '');

    // (1) Hero seated earlier than an explicit preflop opener.
    const heroPos = detectHeroPreflopSeat(q);
    const opener = q.match(new RegExp(`\\b(${POS_TOKEN})\\s+(?:open-?raises?|opens)\\b`, 'i'));
    if (heroPos && opener) {
        const openerPos = opener[1].toUpperCase();
        if (PREFLOP_ORDER[openerPos] > PREFLOP_ORDER[heroPos]) {
            if (!/(?:hero|you)\s+(?:opens?|raises?|limps?|calls?).*?\b(?:3-?bets?|squeezes?)\b/i.test(q)) {
                return `${openerPos} cannot open before ${heroPos} acts`;
            }
        }
    }

    // (2) Explicit opener-vs-caller seat-order violation even without Hero named:
    // e.g. "BTN opens ... CO calls", "CO opens ... HJ calls", "HJ opens ... UTG calls", "SB opens ... BTN calls".
    const openerRe = new RegExp(`\\b(${POS_TOKEN})\\s+(?:open-?raises?|opens)\\b`, 'gi');
    const callerRe = new RegExp(`\\b(${POS_TOKEN})\\s+(?:calls?|flats?|cold-?calls?)\\b`, 'gi');
    let openMatch;
    while ((openMatch = openerRe.exec(q)) !== null) {
        const openerPos = openMatch[1].toUpperCase();
        const openerRank = PREFLOP_ORDER[openerPos];
        if (openerRank === undefined) continue;
        let tail = q.slice(openMatch.index + openMatch[0].length, openMatch.index + openMatch[0].length + 180);
        const streetBoundary = tail.search(/\b(?:flop|turn|river)\b/i);
        if (streetBoundary !== -1) tail = tail.slice(0, streetBoundary);
        callerRe.lastIndex = 0;
        let callMatch;
        while ((callMatch = callerRe.exec(tail)) !== null) {
            const callerPos = callMatch[1].toUpperCase();
            const callerRank = PREFLOP_ORDER[callerPos];
            if (callerRank !== undefined && callerRank < openerRank) {
                return `${callerPos} cannot call after ${openerPos} opens`;
            }
        }
    }

    return null;
}

// ═══════════════════════════════════════════════════════════════════════════
// CHECK 4: LOGIC VALIDATION — Impossible Options, Action Consistency
// ═══════════════════════════════════════════════════════════════════════════
function checkLogic(q, truthResult = null) {
    const errors = [];
    const fullText = `${q.question} ${q.explanation || ''}`;
    const optionsText = (q.options || []).join(' ').toLowerCase();

    // --- Raise vs All-in check ---
    const isAllInSituation = /\b(shoves?\s*(all[- ]?in)?|all[- ]?in|jams?)\b/i.test(q.question);
    if (isAllInSituation) {
        // Check if effective stacks are mentioned (equal effective = can't raise)
        const hasEqualEffective = /(\d+)\s*BB\s*effective/i.test(q.question);
        const hasRaiseOption = q.options?.some(o => /^raise/i.test(o.trim()));

        if (hasRaiseOption && hasEqualEffective) {
            // Check if the question mentions multiple stack sizes (not equal effective)
            const stackMentions = q.question.match(/(\d+)\s*BB/gi) || [];
            const uniqueStacks = new Set(stackMentions.map(s => parseInt(s)));

            // If only one stack size (effective) and facing all-in, raising is impossible
            if (uniqueStacks.size <= 2) {
                errors.push('LOGIC-01: "Raise" option exists when facing all-in with roughly equal effective stacks — raising is impossible');
            }
        }
    }

    // --- Check after river action ---
    const isRiver = /river|final\s*board|complete\s*board|5th\s*street/i.test(q.question);
    if (isRiver) {
        // Only flag if options suggest IMPROVING hand or drawing to outs
        const hasDrawImproveOption = q.options?.some(o =>
            /\b(draw\s*to|need.*outs|improve.*hand|chase|still\s*draw)\b/i.test(o)
        );
        if (hasDrawImproveOption) {
            errors.push('LOGIC-02: Drawing/improving mentioned as option on the river — no more cards to come');
        }
    }

    // --- Fold option for getting correct odds ---
    const correctOption = q.options?.[q.correct_index]?.toLowerCase() || '';
    if (correctOption.startsWith('fold') && /getting.*?odds.*?favorable/i.test(fullText)) {
        errors.push('LOGIC-03: Correct answer is Fold but question states odds are favorable');
    }

    // --- Position check: MP in 5-handed ---
    if (/5[- ]?handed/i.test(q.question) && /\bMP\b/.test(q.question)) {
        errors.push('LOGIC-04: MP position referenced in 5-handed game (positions are UTG/CO/BTN/SB/BB)');
    }

    // --- Open-shove at deep stacks ---
    const stackMatch = fullText.match(/(\d+)\s*BB\s*(?:effective|stack)/i);
    if (stackMatch) {
        const stack = parseInt(stackMatch[1]);
        if (stack > 30 && correctOption.includes('shove') && /open/i.test(correctOption)) {
            errors.push(`LOGIC-05: Open-shoving recommended at ${stack}BB — too deep for open-shove (typically <20BB)`);
        }
    }

    // --- Satellite strategy check ---
    if (/satellite/i.test(q.question)) {
        if (correctOption.includes('shove') || correctOption.includes('all-in')) {
            // In satellites with short stacks present and player is safe, shoving premium is often wrong
            const shortStacksPresent = /short\s*stack|(\d)\s*BB.*?blind/i.test(q.question);
            const playerIsSafe = /safe|covered|3rd|2nd|chip\s*lead/i.test(q.question);
            if (shortStacksPresent && playerIsSafe) {
                errors.push('LOGIC-06: Aggressive play recommended in satellite when player is safe and short stacks present — survival > chip accumulation');
            }
        }
    }

    // --- BB ANTE RULE: modern tournament antes equal 1BB ---
    //
    // Two false-positive classes were removed here:
    //
    //  (a) SCOPE. The rule is a STRATEGY-content convention. Applied to fact
    //      categories it rejected historically ACCURATE questions, because the
    //      big-blind ante only became standard around 2018 — "at the 2006 WSOP
    //      Main Event with blinds 2,000/4,000 and a 500 ante" is correct for its
    //      era. The generator prompts explicitly ask famous_hands/tournament_facts
    //      for event+year specificity, so the check was fighting the content
    //      strategy. It now runs only for strategy categories, and is skipped
    //      entirely when the text is anchored to a pre-2018 year.
    //
    //  (b) ANCHORING. The fallback branch matched a bare /(\d+)\/(\d+)/ — any
    //      fraction at all ("1/2 of the pot", "finished 2/3") — and paired it
    //      with any "N ante" anywhere in question+explanation. A $2/$5 cash
    //      question whose explanation merely mentioned antes was rejected. Both
    //      patterns are now anchored to the word "blinds".
    if (STRATEGY_CATEGORIES.includes(q.category) && !/\b(19\d\d|200\d|201[0-7])\b/.test(fullText)) {
        const BLINDS_RE = /blinds?\s*(?:are|of|at|:)?\s*(\d[\d,]*)\s*\/\s*(\d[\d,]*)/i;
        const blindsAnteMatch = fullText.match(
            /blinds?\s*(?:are|of|at|:)?\s*(\d[\d,]*)\s*\/\s*(\d[\d,]*)[^.]{0,80}?(\d[\d,]*)\s*ante/i
        );
        if (blindsAnteMatch) {
            const bb = parseInt(blindsAnteMatch[2].replace(/,/g, ''));
            const ante = parseInt(blindsAnteMatch[3].replace(/,/g, ''));
            if (ante > 0 && bb > 0 && ante !== bb) {
                errors.push(`LOGIC-07: Non-BB ante detected (blinds ${blindsAnteMatch[1]}/${blindsAnteMatch[2]}, ante ${ante}). Tournaments use BB ante — ante must equal 1BB (${bb})`);
            }
        } else {
            const blindsOnly = fullText.match(BLINDS_RE);
            const anteOnly = fullText.match(/(\d[\d,]*)\s*ante\b/i) || fullText.match(/\bante\s+(?:of\s+)?(\d[\d,]*)/i);
            if (blindsOnly && anteOnly) {
                const bb2 = parseInt(blindsOnly[2].replace(/,/g, ''));
                const ante2 = parseInt(anteOnly[1].replace(/,/g, ''));
                if (ante2 > 0 && bb2 > 0 && ante2 !== bb2) {
                    errors.push(`LOGIC-07: Non-BB ante detected (BB=${bb2}, ante=${ante2}). Tournaments use BB ante — ante must equal 1BB`);
                }
            }
        }
    }

    const handTruthResult = truthResult || evaluatePokerQuestionTruth(q);
    const duplicateCards = handTruthResult.details?.duplicateCards || [];
    if (duplicateCards.length > 0) {
        for (const dup of duplicateCards) {
            errors.push(`LOGIC-08: Duplicate dealt card ${dup.toUpperCase()} appears in hero hand and/or board`);
        }
    } else {
        const duplicateCard = findDuplicateDealtCard(q.question);
        if (duplicateCard)
            errors.push(`LOGIC-08: Duplicate dealt card ${duplicateCard.toUpperCase()} appears in hero hand and/or board`);
    }

    const actionOrderError = impossibleLaterPositionOpen(q.question);
    if (actionOrderError)
        errors.push(`LOGIC-09: Impossible preflop action order (${actionOrderError})`);

    const qText = q.question || '';

    // LOGIC-10: Standard Tournament / Cash Blinds Only (modern strategy questions)
    if (STRATEGY_CATEGORIES.includes(q.category) && !/\b(19\d\d|200\d|201[0-7])\b/.test(fullText)) {
        const nonStandardBlind = findNonStandardBlinds(fullText);
        if (nonStandardBlind) {
            errors.push(`LOGIC-10: Non-standard blind structure (${nonStandardBlind}) - must use real tournament or cash blind levels`);
        }
    }

    // LOGIC-11: Hero Stack Required When Listing Table Stacks
    if (STRATEGY_CATEGORIES.includes(q.category) && /\bStacks\s*:[^\n?!]*?\d+(?:\.\d+)?\s*BB\b/i.test(qText)) {
        const hasHeroStack =
            /\b(?:hero|you)\s*(?:\(\s*\d+(?:\.\d+)?\s*BB\s*\)|(?:(?:has|have|hold|holds|sit|sits|with|at|:)\s*)?\d+(?:\.\d+)?\s*BB\b)/i.test(qText)
            || /\b(?:hero|you)\b[^.?!]{0,45}?\b(?:with|have|has|at)\s+\d+(?:\.\d+)?\s*BB\b/i.test(qText)
            || /\(\s*(?:hero|you)\s*\)\s*:?\s*\d+(?:\.\d+)?\s*BB\b/i.test(qText)
            || /\b\d+(?:\.\d+)?\s*BB\s*\(\s*(?:hero|you)\s*\)/i.test(qText)
            || /\b\d+(?:\.\d+)?\s*BB\s+effective\b/i.test(qText)
            || /\byour\s+stack\s*(?:is|of|:)?\s*\d+(?:\.\d+)?\s*BB\b/i.test(qText);
        if (!hasHeroStack) {
            errors.push('LOGIC-11: Table "Stacks:" listed without identifying Hero stack or effective stack');
        }
    }

    // LOGIC-12: Impossible Postflop Action (IP check-call, caller c-bet, bluff-raise after check)
    if (/\bBTN\s+(?:calls?|flats?|limps?|holds?)\b[\s\S]*?\bcheck-?call(?:s|ing)?\b/i.test(qText)) {
        const oopExplicitCheckCall = /\b(?:BB|SB|UTG|MP|HJ|CO|villain)\s+(?:decides\s+to\s+|can\s+|will\s+|should\s+)?check-?call(?:s|ing)?\b/i.test(qText);
        const heroIsOop = /(?:you(?:'re|\s+are)?|hero)[^.?!]{0,40}?\b(?:in|on)\s+(?:the\s+)?(?:BB|SB|UTG|MP|HJ|CO|Big\s+Blind|Small\s+Blind|Cutoff|Hijack)\b/i.test(qText);
        const btnDirectCheckCall = /\bBTN\b[^.?!]{0,50}?\bcheck-?call(?:s|ing)?\b/i.test(qText);
        if (btnDirectCheckCall || (!oopExplicitCheckCall && !heroIsOop)) {
            errors.push('LOGIC-12: Impossible postflop action - BTN is in position and cannot check-call');
        }
    }
    {
        const heroCalledPreflop = /\b(?:you|hero)\s+(?:calls?|flats?|cold-?calls?)\b/i.test(qText)
            && !/\b(?:you|hero)\s+(?:opens?|open-?raises?|3-?bets?|4-?bets?)\b/i.test(qText);
        const facingVillainCbet = /\b(?:facing|faces?|faced|vs\.?|against|respond(?:ing)?\s+to|defend(?:ing)?\s+against|after)\s+(?:a\s+|villain'?s?\s+|their\s+|the\s+|(?:UTG|MP|HJ|CO|BTN|SB|BB)'?s?\s+)?(?:\d+%?\s*(?:pot\s+)?)?(?:delayed\s+)?c-?bet/i.test(qText);
        const asksOwnCbet = /\b(?:should\s+(?:you|hero)|(?:you|hero)\b[^.?!]{0,30}?\b(?:delayed\s+)?c-?bet|your\s+(?:delayed\s+)?c-?bet|(?:optimal|best)\s+(?:delayed\s+)?c-?bet)\b/i.test(qText);
        let callerCbetViolation = heroCalledPreflop && asksOwnCbet && !facingVillainCbet;

        if (!callerCbetViolation) {
            const seatCallMatch = qText.match(/\band\s+(UTG|MP|HJ|CO|BTN|SB|BB)\s+(?:calls?|flats?)\b/i);
            if (seatCallMatch) {
                const callerPos = seatCallMatch[1];
                const seatCbets = new RegExp(`\\b${callerPos}\\s+(?:delayed\\s+)?c-?bets?\\b`, 'i').test(qText)
                    || new RegExp(`\\b(?:should|for)\\s+${callerPos}\\b[^.?!]{0,25}\\b(?:delayed\\s+)?c-?bet`, 'i').test(qText)
                    || new RegExp(`\\b(?:delayed\\s+)?c-?bet[^.?!]{0,25}\\bfor\\s+${callerPos}\\b`, 'i').test(qText);
                if (seatCbets) callerCbetViolation = true;
            }
        }
        if (callerCbetViolation) {
            errors.push('LOGIC-12: Impossible postflop action - preflop caller cannot c-bet or delayed c-bet');
        }
    }
    {
        const checkBluffRaise = qText.match(/\bchecks?(?:\s+to\s+(?:you|hero))?[,;.\s]([\s\S]{0,140}?)\bbluff-?rais(?:e|ing)\b/i);
        if (checkBluffRaise && !/\b(?:bets?|leads?|donks?|c-?bets?|raises?|shoves?|jams?|all-?in)\b/i.test(checkBluffRaise[1])) {
            errors.push('LOGIC-12: Impossible postflop action - cannot bluff-raise after villain checks');
        }
    }

    // LOGIC-13: Contradictory Hero Hand & River Outs Hallucination
    const hasConcreteHeroHand = /\b(?:[Hh]old|[Hh]olds|[Hh]olding|[Dd]ealt)\s+(?:[2-9TJQKA][shdc♠♣♥♦]\s?[2-9TJQKA][shdc♠♣♥♦]|(?:AA|KK|QQ|JJ|TT|99|88|77|66|55|44|33|22)|[2-9TJQKA]{2}[so])\b/.test(qText);
    if (hasConcreteHeroHand && /\bwhich\s+hand\s+is\b/i.test(qText)) {
        errors.push('LOGIC-13: Contradictory prompt - states concrete hero hand and then asks "Which hand is...?"');
    }
    const isOnRiver = /\b(?:on\s+the\s+river|river\s+(?:is|comes|brings|card|action|spot|decision|bet|shove|jam|check|board|:)|river\s+[2-9TJQKA][shdc♠♣♥♦]|5th\s+street)\b/i.test(qText)
        || (/\briver\b/i.test(qText) && !/\b(?:by\s+the\s+river|turn\s+and\s+river|before\s+the\s+river|on\s+the\s+flop|on\s+the\s+turn)\b/i.test(qText));
    if (isOnRiver && /\b[1-9]\d*\s+(?:clean\s+)?outs\b/i.test(q.explanation || '')) {
        errors.push('LOGIC-13: River outs hallucination - explanation claims remaining outs on the river');
    }

    // LOGIC-14: Impossible Pot-to-Stack Stub / Contextless River Stub
    if (!q.category || STRATEGY_CATEGORIES.includes(q.category)) {
        const effStackMatch = qText.match(/(\d+(?:\.\d+)?)\s*BB\s+effective\b/i);
        const potMatch = qText.match(/\bpot(?:\s+(?:is|of|:))?\s*(\d+(?:\.\d+)?)\s*BB\b/i);
        if (effStackMatch && potMatch) {
            const effStack = parseFloat(effStackMatch[1]);
            const potBb = parseFloat(potMatch[1]);
            const isMultiwayOrBehind = /\b(?:multiway|3-?way|4-?way|three-?way|four-?way|behind|remaining|left)\b/i.test(qText);
            if (!isMultiwayOrBehind && effStack > 0 && potBb > effStack * 2) {
                errors.push(`LOGIC-14: Impossible heads-up pot-to-stack ratio (pot ${potBb}BB > 2x effective stack ${effStack}BB)`);
            }
        }

        const isPostflopStreet = /\b(?:on\s+the\s+(?:flop|turn|river)|(?:flop|turn|river)\s+(?:is|comes|brings|:)|board\s*:)\b/i.test(qText);
        const hasStreetAction = /\b(?:opens?|opened|open-?raises?|raises?|raised|3-?bets?|4-?bets?|limps?|limped|calls?|called|flats?|flatted|defends?|defended|checks?|checked|bets?|betting|c-?bets?|barrels?|barreled|leads?|donks?|probes?|shoves?|shoved|jams?|jammed|all-?in|facing|faces?|faced|squeeze[ds]?|iso(?:-?raises?)?|single[- ]?raised|srp|3-?bet\s+pot|4-?bet\s+pot|limped\s+pot|aggressor|check-?raises?|check-?calls?)\b/i.test(qText);
        if (isPostflopStreet && !hasStreetAction) {
            errors.push('LOGIC-14: Contextless postflop stub - missing prior street action');
        } else if (isOnRiver && !/\b(?:checks?|checked|bets?|betting|c-?bets?|barrels?|barreled|leads?|donks?|probes?|shoves?|shoved|jams?|jammed|all-?in|facing|faces?|faced|check-?raises?|check-?calls?|overbets?)\b/i.test(qText)) {
            errors.push('LOGIC-14: Contextless river stub - missing postflop street action');
        }
    }

    // LOGIC-15: Arbitrary Exact Solver Frequency Guesswork
    if (STRATEGY_CATEGORIES.includes(q.category)) {
        const isDeterministicMath = /\b(?:mdf|minimum\s+defense\s+frequency|pot\s+odds|break-?even|equity\s+(?:needed|required|to\s+call)|required\s+equity|fold\s+equity\s+needed|alpha|outs)\b/i.test(qText);
        const asksArbitraryFreq = !isDeterministicMath && (
            /\bwhat\s+is\s+(?:the\s+)?(?:gto|solver(?:-optimal)?|optimal)\b[^?!]{0,60}?\bfrequency\b/i.test(qText)
            || /\bwhich\s+(?:mixed\s+|calling\s+|betting\s+|river\s+betting\s+|bluff(?:ing)?\s+|check-?raise\s+|c-?bet(?:ting)?\s+|3-?bet(?:ting)?\s+|folding\s+|checking\s+)?frequency\b/i.test(qText)
            || /\bsolver-?optimal\b[^?!]{0,50}?\bfrequency\b/i.test(qText)
        );
        const allBarePctOptions = optionCountInRange(q.options)
            && q.options.every(opt => typeof opt === 'string' && /^\s*~?\d+(?:\.\d+)?\s*%\s*$/.test(opt));
        const hasVerifiedSolverData = Boolean(
            q.engine_metadata?.ev_data?.provenance
            || q.engine_metadata?.gto_frequencies
        );
        if (asksArbitraryFreq || (allBarePctOptions && !hasVerifiedSolverData && !isDeterministicMath)) {
            errors.push('LOGIC-15: Arbitrary exact solver frequency guesswork - strategy questions must test sound poker decisions, not unverified exact percentages');
        }
    }

    // LOGIC-16: Dry-Board OOP Donk-Bet GTO Hallucination
    for (const defect of handTruthResult.defects) {
        if (LOGIC_16_DEFECT_RE.test(defect)) {
            errors.push(`LOGIC-16: ${defect}`);
        }
    }

    // LOGIC-17: Blocker-on-Board Impossibility
    for (const defect of handTruthResult.defects) {
        if (LOGIC_17_DEFECT_RE.test(defect)) {
            errors.push(`LOGIC-17: ${defect}`);
        }
    }

    // LOGIC-18: Arbitrary Mixed-Frequency Percentage Options
    for (const defect of handTruthResult.defects) {
        if (LOGIC_18_DEFECT_RE.test(defect)) {
            errors.push(`LOGIC-18: ${defect}`);
        }
    }

    return errors;
}

// ═══════════════════════════════════════════════════════════════════════════
// HOLE-CARD DETECTION (QUAL-03)
// ═══════════════════════════════════════════════════════════════════════════
//
// The original pattern was /[AKQJT2-9][♠♣♥♦hdcs]/i. With the /i flag it matched
// "th" inside "the"/"this" (t≈T rank + h suit) and "ac" inside "stack" (a≈A +
// c), so EVERY strategy question containing the word "the" satisfied the
// hole-cards requirement. Verified by execution: "You are in the CO with 25 BB.
// Villain shoves..." — no hole cards at all — passed with zero errors.
//
// The replacement is case-SENSITIVE on the rank (poker notation is uppercase)
// and word-boundary anchored, and it additionally accepts the shorthand forms
// real poker writing uses.
const HOLE_CARD_PATTERNS = [
    // Two explicit cards with letter suits: "As Kd", "Th9h".
    // Requiring BOTH cards is what kills the "As the flop..." false positive
    // that a single rank+suit pattern would still allow.
    /\b[AKQJT2-9][shdc]\s?[AKQJT2-9][shdc]\b/,
    // Suit glyphs never occur in prose, so one card is enough: "A♠".
    /[AKQJT2-9][♠♣♥♦]/,
    // Pocket pairs in shorthand: "AA", "77".
    /\b(?:AA|KK|QQ|JJ|TT|99|88|77|66|55|44|33|22)\b/,
    // Suited/offsuit shorthand: "AKo", "T9s".
    /\b[AKQJT2-9]{2}[so]\b/,
    // Spelled out: "pocket aces", "pocket 7s".
    /pocket\s*(?:[2-9AKQJT]|aces|kings|queens|jacks|tens|pair)/i,
];

function hasHoleCards(text) {
    if (!text || typeof text !== 'string') return false;
    // Strip stack sizes first so "22 BB effective" is not read as pocket deuces.
    const stripped = text.replace(/\b\d+[\d,]*\s*(?:BB|bb|big\s+blinds?|chips?)\b/g, ' ');
    return HOLE_CARD_PATTERNS.some(p => p.test(stripped));
}

// ═══════════════════════════════════════════════════════════════════════════
// CHECK 5: QUALITY VALIDATION — Depth, Specificity, Educational Value
// ═══════════════════════════════════════════════════════════════════════════
function checkQuality(q) {
    const errors = [];

    // Strategy categories need scenario depth
    if (STRATEGY_CATEGORIES.includes(q.category)) {
        // Must have specific stack sizes
        if (!/\d+\s*BB/i.test(q.question)) {
            errors.push('QUAL-01: Strategy question missing stack size (BB)');
        }

        // Must have position info — check both abbreviated and spelled-out
        const qLower = q.question.toLowerCase();
        const hasAbbrevPosition = VALID_POSITIONS.some(pos => {
            const regex = new RegExp(`\\b${pos}\\b`, 'i');
            return regex.test(q.question);
        });
        const hasSpelledPosition = SPELLED_OUT_POSITIONS.some(pos => qLower.includes(pos));
        if (!hasAbbrevPosition && !hasSpelledPosition && !/position/i.test(q.question)) {
            errors.push('QUAL-02: Strategy question missing position context');
        }

        // Must have specific hole cards (see hasHoleCards — the old inline
        // regex was case-insensitive and matched "th" in "the").
        if (!hasHoleCards(q.question)) {
            errors.push('QUAL-03: Strategy question missing specific hole cards');
        }

        // QUAL-07: Closing question mark & proper poker grammar ("on the Button", never "in BTN")
        if (typeof q.question === 'string' && !q.question.includes('?')) {
            errors.push('QUAL-07: Strategy question missing closing question mark (?)');
        }
        if (/\bin\s+(?:the\s+)?BTN\b/i.test(`${q.question || ''} ${q.explanation || ''}`)) {
            errors.push('QUAL-07: Bad poker grammar "in BTN" / "in the BTN" - must use "on the Button"');
        }
    }

    // Explanation must be educational (not just "this is correct")
    if (q.explanation && q.explanation.length < 80) {
        errors.push('QUAL-04: Explanation too brief (< 80 chars) — must be educational');
    }

    // No definition-only questions
    if (/^what\s+(is|does|are)\s+/i.test(q.question) && !/scenario|situation|hand|board|stack/i.test(q.question)) {
        errors.push('QUAL-05: Definition-only question detected — must be scenario-based');
    }

    // Check for joke/filler options
    if (q.options) {
        const fillerPatterns = [
            /doesn't matter/i,
            /it's just luck/i,
            // Word-boundary form: legitimate GTO language ("randomize between
            // call and fold") is not filler, but "play randomly" is.
            /\brandom\b/i,
            /who cares/i,
            /always fold/i,
            /none of the above/i,
        ];
        q.options.forEach((opt, i) => {
            for (const pattern of fillerPatterns) {
                if (pattern.test(opt)) {
                    errors.push(`QUAL-06: Option ${i} looks like a joke/filler: "${opt.substring(0, 40)}"`);
                }
            }
        });
    }

    return errors;
}

// ═══════════════════════════════════════════════════════════════════════════
// MASTER VALIDATOR
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Validate a single question. Returns { valid: boolean, errors: string[] }
 */
function validateQuestion(q) {
    const truthResult = evaluatePokerQuestionTruth(q);
    const allErrors = [
        ...checkStructure(q),
        ...checkSync(q),
        ...checkMath(q, truthResult),
        ...checkLogic(q, truthResult),
        ...checkQuality(q),
    ];

    return {
        valid: allErrors.length === 0,
        errors: allErrors,
        question: q
    };
}

/**
 * Normalized question text for duplicate detection. Lowercase, punctuation
 * stripped, whitespace collapsed. Identical to src/lib/triviaValidator.js so a
 * dedup Set built by one path is usable by the other.
 * @param {string} text
 * @returns {string}
 */
function normalizeQuestionText(text) {
    if (!text || typeof text !== 'string') return '';
    return text
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * Token-set Jaccard similarity over normalized text, ignoring stopwords.
 * Used for near-duplicate detection: an exact-prefix comparison lets every
 * reworded question through, which is how categories filled with paraphrases
 * that still counted toward the 60-day depth target.
 * @returns {number} 0..1
 */
const DEDUP_STOPWORDS = new Set([
    'a', 'an', 'the', 'is', 'are', 'was', 'were', 'in', 'on', 'at', 'of', 'to',
    'for', 'with', 'and', 'or', 'what', 'which', 'who', 'how', 'you', 'your',
    'does', 'do', 'did', 'be', 'this', 'that', 'it', 'its', 'has', 'have',
]);

function tokenSet(text) {
    return new Set(
        normalizeQuestionText(text)
            .split(' ')
            .filter(t => t.length > 2 && !DEDUP_STOPWORDS.has(t))
    );
}

function jaccardSimilarity(a, b) {
    const sa = a instanceof Set ? a : tokenSet(a);
    const sb = b instanceof Set ? b : tokenSet(b);
    if (sa.size === 0 || sb.size === 0) return 0;
    let inter = 0;
    for (const t of sa) if (sb.has(t)) inter++;
    return inter / (sa.size + sb.size - inter);
}

/**
 * Validate a batch of questions.
 *
 * @param {object[]} questions
 * @param {object} [opts]
 * @param {Set<string>} [opts.existingTexts] - normalized texts already in the
 *        pool. Pass it from every seeding path so re-runs stop re-inserting the
 *        same rows (bootstrap-strategy-trivia.js used to insert its 3 surviving
 *        starters again on every run) or inflating a category with paraphrases.
 * @returns {{valid: object[], rejected: object[], report: string}}
 */
function validateBatch(questions, opts = {}) {
    const valid = [];
    const rejected = [];
    const errorCounts = {};
    const existing = opts.existingTexts instanceof Set ? opts.existingTexts : null;
    const seenInBatch = new Set();

    const push = (result) => {
        rejected.push(result);
        result.errors.forEach(err => {
            const code = err.split(':')[0];
            errorCounts[code] = (errorCounts[code] || 0) + 1;
        });
    };

    for (const q of Array.isArray(questions) ? questions : []) {
        const result = validateQuestion(q);
        if (!result.valid) { push(result); continue; }

        const norm = normalizeQuestionText(q?.question);
        if (norm && seenInBatch.has(norm)) {
            push({ valid: false, errors: ['DUP-01: Duplicate question inside this batch'], question: q });
            continue;
        }
        if (norm && existing && existing.has(norm)) {
            push({ valid: false, errors: ['DUP-02: Question already exists in the pool'], question: q });
            continue;
        }
        if (norm) seenInBatch.add(norm);
        valid.push(q);
    }

    const report = [
        `\n📋 QA VALIDATION REPORT`,
        `========================`,
        `Total: ${questions.length} | ✅ Passed: ${valid.length} | ❌ Rejected: ${rejected.length}`,
        `Pass Rate: ${questions.length > 0 ? Math.round(valid.length / questions.length * 100) : 0}%`,
        '',
        'Error Breakdown:',
        ...Object.entries(errorCounts)
            .sort((a, b) => b[1] - a[1])
            .map(([code, count]) => `  ${code}: ${count} occurrences`),
    ].join('\n');

    return { valid, rejected, report };
}

/**
 * Validate questions already in DB. Returns counts and optionally removes failures.
 */
async function validateDatabase(supabase, categories, { removeInvalid = false, logDetails = true } = {}) {
    let totalValid = 0;
    let totalInvalid = 0;
    const allInvalidIds = [];

    for (const cat of categories) {
        const { data, error } = await supabase
            .from('trivia_questions')
            .select('*')
            .eq('category', cat);

        if (error || !data) {
            console.error(`Error fetching ${cat}:`, error?.message);
            continue;
        }

        const { valid, rejected, report } = validateBatch(data);
        totalValid += valid.length;
        totalInvalid += rejected.length;

        console.log(`\n📂 ${cat} (${data.length} total)`);
        console.log(`   ✅ Valid: ${valid.length} | ❌ Invalid: ${rejected.length}`);

        if (logDetails && rejected.length > 0) {
            rejected.slice(0, 5).forEach(r => {
                console.log(`   ❌ "${r.question.question?.substring(0, 60)}..."`);
                r.errors.forEach(e => console.log(`      → ${e}`));
            });
            if (rejected.length > 5) {
                console.log(`   ... and ${rejected.length - 5} more`);
            }
        }

        rejected.forEach(r => allInvalidIds.push(r.question.id));
    }

    if (removeInvalid && allInvalidIds.length > 0) {
        console.log(`\n🗑️  Removing ${allInvalidIds.length} invalid questions from daily rotation...`);

        // Remove from daily rotation but don't delete
        const { error: updateError } = await supabase
            .from('trivia_questions')
            .update({ daily_date: null })
            .in('id', allInvalidIds);

        if (updateError) {
            console.error('Error removing invalid questions:', updateError.message);
        } else {
            console.log('✅ Invalid questions removed from daily rotation');
        }
    }

    return { totalValid, totalInvalid, invalidIds: allInvalidIds };
}

// Helper
function escapeRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

module.exports = {
    validateQuestion,
    validateBatch,
    validateDatabase,
    checkStructure,
    checkSync,
    checkMath,
    checkLogic,
    checkQuality,
    hasHoleCards,
    normalizeQuestionText,
    tokenSet,
    jaccardSimilarity,
    evaluatePokerQuestionTruth,
    checkBlockerNotOnBoard,
    checkArbitraryMixedFreqOptions,
    analyzeAnswerLengthGiveaway,
    hasSevereLengthGiveaway,
    STRATEGY_CATEGORIES,
};
