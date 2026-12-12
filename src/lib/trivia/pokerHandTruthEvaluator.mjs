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

export const STRATEGY_CATEGORIES = Object.freeze([
    'cash_game_situations',
    'gto_scenarios',
    'gto_theory',
    'icm_chip_ev',
    'mtt_situations',
]);

const STRATEGY_CATEGORY_SET = new Set(STRATEGY_CATEGORIES);

export const RANKS = Object.freeze(['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A']);
export const SUITS = Object.freeze(['s', 'h', 'd', 'c']);

export const RANK_VALUE = Object.freeze({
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

export const ALL_52_CARDS = Object.freeze(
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
export function parseCardToken(token) {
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
export function extractHeroHand(text) {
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

    // 1. Two explicit cards right after hero-context verbs / explicit hero-card anchor clauses
    // Prioritize explicit hero anchors ("holding", "you hold", "hero holds", "dealt", "with hand",
    // "picked up") over weak prepositions ("with") and unanchored board sequences so
    // "On a 9♥ 8♦ 7♣ 2♠ 2♥ board, holding J♦ T♦..." ALWAYS extracts J♦ T♦ instead of 2♠ 2♥.
    const twoExactVerbRe = new RegExp(
        `(?:\\b((?:(?:[Yy]ou(?:'re|\\s+are)?|[Hh]ero(?:'s|\\s+is)?)\\s+)?(?:[Hh]old(?:s|ing)?|[Hh]eld|[Dd]ealt|[Pp]icked\\s+up|[Ww]ith\\s+(?:(?:the|your|hero'?s)\\s+)?hand(?:\\s+of|\\s*:)?|[Yy]our\\s+hand(?:\\s+is|\\s*:)?|[Hh]ero'?s\\s+hand(?:\\s+is|\\s*:)?|[Ww]ith|[Hh]ave|[Hh]as))\\s+)(${EXACT_CARD_SRC})(?:\\s*[,\\-\\/]?\\s*)(${EXACT_CARD_SRC})(?![a-zA-Z0-9♠♣♥♦])`,
        'g'
    );
    const explicitAnchorRe = /^(?:(?:you(?:'re|\s+are)?|hero(?:'s|\s+is)?)\s+)?(?:hold(?:s|ing)?|held|dealt|picked\s+up|with\s+(?:(?:the|your|hero'?s)\s+)?hand|your\s+hand|hero'?s\s+hand|you\s+have|hero\s+has)\b/i;
    const exactCandidates = [];
    let m;
    while ((m = twoExactVerbRe.exec(raw)) !== null) {
        const anchorPhrase = m[1] || '';
        const isExplicitAnchor = explicitAnchorRe.test(anchorPhrase.trim());
        const before = raw.slice(0, m.index);
        if (isVillainPrefix(before)) continue;
        // Skip 4-card Omaha hands (2 more exact cards immediately following)
        const after = raw.slice(m.index + m[0].length);
        if (new RegExp(`^\\s*[,\\-]?\\s*${EXACT_CARD_SRC}`).test(after)) continue;
        // Only apply board-proximity exclusion to weak generic verbs ("with", "have", "has")
        // within the same clause (no comma/sentence break), NEVER to explicit hero-card anchor
        // clauses ("holding", "you hold", "hero holds", "dealt", "with hand").
        if (!isExplicitAnchor && /\b(?:flop|board|turn|river)\b[^.,;?!]{0,25}$/i.test(before)) continue;
        const c1 = parseCardToken(m[2]);
        const c2 = parseCardToken(m[3]);
        if (c1 && c2) {
            exactCandidates.push({
                cards: [c1, c2],
                isPocketPair: c1.value === c2.value,
                isSuited: c1.suit === c2.suit,
                hasExactSuits: true,
                raw: `${m[2]} ${m[3]}`,
                isExplicitAnchor,
                index: m.index,
                context: raw.slice(Math.max(0, m.index - 60), m.index + m[0].length),
            });
        }
    }
    if (exactCandidates.length === 1) {
        const { index: _i, context: _c, isExplicitAnchor: _e, ...hand } = exactCandidates[0];
        return hand;
    }
    if (exactCandidates.length > 1) {
        const explicitOnly = exactCandidates.filter((cand) => cand.isExplicitAnchor);
        const pool = explicitOnly.length > 0 ? explicitOnly : exactCandidates;
        // Prefer the candidate explicitly belonging to "you" / "hero", or to the seat named in the final question
        const finalQ = raw.slice(Math.max(0, raw.lastIndexOf('.') + 1));
        const askedSeatMatch = finalQ.match(/\b(?:for\s+the\s+|should\s+the\s+|is\s+the\s+)?(UTG|MP|LJ|HJ|CO|BTN|SB|BB|Button|Cutoff|Hijack|Small\s+Blind|Big\s+Blind)\b/i);
        if (askedSeatMatch) {
            const seatRe = new RegExp(`\\b${escapeRegex(askedSeatMatch[1])}\\b`, 'i');
            const matching = pool.find((cand) => seatRe.test(cand.context));
            if (matching) {
                const { index: _i, context: _c, isExplicitAnchor: _e, ...hand } = matching;
                return hand;
            }
        }
        const heroCand = pool.find((cand) => /\b(?:you(?:'re|\s+are)?|hero)\b/i.test(cand.context));
        const chosen = heroCand || pool[0];
        const { index: _i, context: _c, isExplicitAnchor: _e, ...hand } = chosen;
        return hand;
    }

    // 2. Two explicit Unicode cards in standalone hero reference
    const twoUnicodeHeroRe = new RegExp(
        `(${EXACT_CARD_UNICODE_SRC})\\s*(${EXACT_CARD_UNICODE_SRC})(?!\\s*${EXACT_CARD_UNICODE_SRC})`,
        'g'
    );
    const precededByCardRe = new RegExp(`${EXACT_CARD_SRC}\\s*[,\\-\\/]?\\s*$`);
    while ((m = twoUnicodeHeroRe.exec(raw)) !== null) {
        const before = raw.slice(0, m.index);
        if (isVillainPrefix(before)) continue;
        // Never slice the trailing two cards off a 3-to-5 card board sequence
        if (precededByCardRe.test(before)) continue;
        if (/\b(?:flop|board|runout|ran\s+out|comes|falls|turn|river)\b[^.,;?!]{0,30}$/i.test(before)) continue;
        const after = raw.slice(m.index + m[0].length);
        if (new RegExp(`^\\s*[,\\-]?\\s*${EXACT_CARD_SRC}`).test(after)) continue;
        if (/^\s*(?:board|flop|runout|texture)\b/i.test(after)) continue;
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
    const shorthandRe = /\b(?:[Hh]old|[Hh]olds|[Hh]eld|[Hh]olding|[Dd]ealt|[Ww]ith(?:\s+hand)?|[Hh]ave|[Hh]as)\s+(10|[AKQJT2-9])(10|[AKQJT2-9])([so])\b/g;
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
    const pairRe = /\b(?:[Hh]old|[Hh]olds|[Hh]eld|[Hh]olding|[Dd]ealt|[Ww]ith(?:\s+hand)?|[Hh]ave|[Hh]as)\s+(AA|KK|QQ|JJ|TT|99|88|77|66|55|44|33|22)\b/g;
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
    const spelledPairRe = /\b(?:hold|holds|held|holding|dealt|with(?:\s+hand)?|have|has)\s+pocket\s+(aces|kings|queens|jacks|tens|nines|eights|sevens|sixes|fives|fours|threes|treys|twos|deuces|10s|[2-9]s)\b/gi;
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
    const bareBroadwaysRe = /\b(?:[Hh]old|[Hh]olds|[Hh]eld|[Hh]olding|[Dd]ealt|[Ww]ith(?:\s+hand)?|[Hh]ave|[Hh]as)\s+(AK|AQ|AJ|AT|KQ|KJ|KT|QJ|QT|JT)\b/g;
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
export function extractBoardCards(text) {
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
export function findDuplicateDealtCards(heroCards = [], boardCards = []) {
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
export function highestFiveCardStraight(cards) {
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

export function hasFiveCardStraight(cards) {
    return highestFiveCardStraight(cards) > 0;
}

/**
 * Compute exact unseen straight-completing outs on flop or turn.
 * Only counts outs where hero contributes to the straight (either the board
 * alone does not make a straight with that card, or hero makes a strictly
 * higher straight than the board alone).
 */
export function computeStraightOuts(heroCards, boardCards) {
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
export function computeFlushDrawState(heroHand, boardInfo) {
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
export function computeCombinedDrawOuts(heroHand, boardInfo) {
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
export function classifyBoardTexture(boardInfo) {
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
export function evaluateHandTruth(heroHand, boardInfo) {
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
    const heroStraightHigh = highestFiveCardStraight([...heroCards, ...boardCards]);
    const boardStraightHigh = highestFiveCardStraight(boardCards);
    const hasMadeStraight = heroStraightHigh > 0;
    const heroContributesToStraight = heroStraightHigh > boardStraightHigh;
    const flushState = computeFlushDrawState(heroHand, boardInfo);
    const straightDraw = computeStraightOuts(heroCards, boardCards);
    const drawOuts = computeCombinedDrawOuts(heroHand, boardInfo);

    // Exact quads & full house detection (also checking whether Hero contributes)
    const quadRanks = [];
    const tripRanks = [];
    const pairRanks = [];
    for (const [val, cnt] of allRankCounts.entries()) {
        if (cnt >= 4) quadRanks.push(val);
        else if (cnt === 3) tripRanks.push(val);
        else if (cnt === 2) pairRanks.push(val);
    }
    const boardTripRanks = [];
    const boardPairRanks = [];
    for (const [val, cnt] of boardRankCounts.entries()) {
        if (cnt === 3) boardTripRanks.push(val);
        else if (cnt === 2) boardPairRanks.push(val);
    }
    const hasMadeQuads = quadRanks.length > 0;
    const heroContributesToQuads = quadRanks.some((r) => (boardRankCounts.get(r) || 0) < 4);
    const hasMadeFullHouse = !hasMadeQuads && (tripRanks.length >= 2 || (tripRanks.length >= 1 && pairRanks.length >= 1));
    const boardAloneHasFullHouse = boardTripRanks.length >= 1 && boardPairRanks.length >= 1;
    let heroContributesToFullHouse = false;
    if (hasMadeFullHouse) {
        if (!boardAloneHasFullHouse) {
            heroContributesToFullHouse = true;
        } else {
            const bestHeroTrips = Math.max(...tripRanks);
            const bestBoardTrips = Math.max(...boardTripRanks);
            const heroPairPool = [...tripRanks.filter((r) => r !== bestHeroTrips), ...pairRanks];
            const bestHeroBoatPair = heroPairPool.length > 0 ? Math.max(...heroPairPool) : 0;
            const bestBoardBoatPair = Math.max(...boardPairRanks);
            heroContributesToFullHouse =
                bestHeroTrips > bestBoardTrips ||
                (bestHeroTrips === bestBoardTrips && bestHeroBoatPair > bestBoardBoatPair);
        }
    }

    let madeMonsterHand = null;
    if (hasMadeQuads && heroContributesToQuads) madeMonsterHand = 'quads';
    else if (hasMadeFullHouse && heroContributesToFullHouse) madeMonsterHand = 'full house';
    else if (flushState.hasMadeFlush) madeMonsterHand = 'flush';
    else if (hasMadeStraight && heroContributesToStraight) madeMonsterHand = 'straight';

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
        hasMadeFullHouse,
        hasMadeQuads,
        madeMonsterHand,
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
 * Detect when a question/explanation mislabels Hero's strong made hand
 * (made straight, flush, full house, or quads) as a bluff candidate,
 * river bluff-catcher or bluff, missed draw, or air.
 */
function findHeroMadeHandCalledBluff(text, heroHand) {
    if (!text) return null;
    const bluffTermRe =
        /\b(?:(?:river\s+|turn\s+|flop\s+)?(?:good\s+|strong\s+|prime\s+|ideal\s+|natural\s+)?bluff\s+candidates?|(?:river\s+)?bluff[- ]?catcher\s+or\s+(?:a\s+)?bluff(?:\s+candidate)?|(?:pure\s+|total\s+|complete\s+)?missed\s+(?:straight\s+|flush\s+|combo\s+)?draws?|(?:pure\s+|total\s+|complete\s+)?air)\b/gi;
    const nonHeroBluffPrefixRe =
        /\b(?:not|never|no\s+longer|far\s+from|isn't|is\s+not|aren't|instead\s+of|rather\s+than|vs\.?|against|from|beats?|beating|crush(?:es|ing)?|dominates?|ahead\s+of|induce(?:s|d|ing)?|fold(?:s|ing)?\s+out|charge(?:s|ing)?|unblock(?:s|ing)?|block(?:s|ing)?|villain'?s?|opponent'?s?|their|his|her|ranges?|all\s+of)\b[^.!?;:|]{0,45}$/i;
    const heroBluffSubjectRe =
        /(?:\b(?:you(?:'ve|'re|\s+have|\s+hold|\s+are)?|your(?:\s+hand)?|hero(?:'s|\s+has|\s+holds?)?|this\s+hand|our\s+hand|holding|it|plays?\s+as|serves?\s+as|works?\s+as|acts?\s+as|is\s+(?:a|an|now|just|only|merely)|as\s+(?:a|an))\b[^.!?;:|]{0,55}$)/i;

    let m;
    while ((m = bluffTermRe.exec(text)) !== null) {
        const matched = m[0];
        const before = text.slice(Math.max(0, m.index - 80), m.index);
        const after = text.slice(m.index + matched.length, m.index + matched.length + 45);
        if (before.endsWith('-') || after.startsWith('-')) continue;
        if (VILLAIN_OR_HYPOTHETICAL_PREFIX_RE.test(before)) continue;
        if (nonHeroBluffPrefixRe.test(before)) continue;
        if (POSSESSIVE_PROPER_NAME_RE.test(before)) continue;

        // Skip generic plural range references ("missed draws", "bluff candidates") unless explicitly owned by Hero
        if (/s$/i.test(matched) && !/\b(?:your|hero'?s)\s*$/i.test(before)) continue;

        // Allow truthful contrast clauses like "even though you missed your flush draw, you still have a made straight"
        const sentenceStart = Math.max(0, Math.max(text.lastIndexOf('.', m.index), text.lastIndexOf('|', m.index), text.lastIndexOf('?', m.index)) + 1);
        const sentenceEndCandidates = [text.indexOf('.', m.index), text.indexOf('|', m.index), text.indexOf('?', m.index)].filter((idx) => idx !== -1);
        const sentenceEnd = sentenceEndCandidates.length > 0 ? Math.min(...sentenceEndCandidates) : text.length;
        const sentence = text.slice(sentenceStart, sentenceEnd);
        if (
            /\bmissed\s+(?:flush|straight)\s+draw\b/i.test(matched) &&
            /\b(?:even\s+though|despite|although|still\s+(?:have|hold|made))\b/i.test(sentence) &&
            /\b(?:straight|flush|full\s+house|boat|quads)\b/i.test(sentence)
        ) {
            continue;
        }

        const hasHeroCardInBefore = Boolean(heroHand?.raw) && before.includes(heroHand.raw);
        if (HERO_OWNERSHIP_PREFIX_RE.test(before) || heroBluffSubjectRe.test(before) || hasHeroCardInBefore) {
            return matched;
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

    // Made monster hand (straight, flush, full house, quads) mislabeled as bluff / missed draw / air
    if (handTruth.madeMonsterHand) {
        const bluffLabel = findHeroMadeHandCalledBluff(claimText, heroHand);
        if (bluffLabel) {
            defects.push(
                `MADE_HAND_CALLED_BLUFF: Calls Hero's made ${handTruth.madeMonsterHand} (${heroHand.raw} on ${boardLabel}) "${bluffLabel}"`
            );
        }
    }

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

// Option-count range the whole trivia pipeline accepts. It is the range the
// database's own trivia_question_structure_ok_v1 accepts and serving handles:
// most questions have four options, the chart-verified push/fold questions
// have exactly two.
const MIN_OPTION_COUNT = 2;
const MAX_OPTION_COUNT = 6;
function optionCountInRange(options) {
    return Array.isArray(options) && options.length >= MIN_OPTION_COUNT && options.length <= MAX_OPTION_COUNT;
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
export function checkBlockerNotOnBoard(q, boardInfo) {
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
export function checkArbitraryMixedFreqOptions(q, heroHand, boardInfo, handTruth) {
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
            /\b(?:MDF|minimum\s+defen[cs]e\s+frequency|pot\s+odds|required\s+equity|minimum\s+equity|break[\s-]?even|alpha)\b/i.test(qText) &&
            !/\b(?:mixed\s+defen[cs]e|mixed\s+strategy|mixed\s+betting|exploitative|exploit|overfolds?|under-?folds?|under-?bluffs?|indifferent)\b/i.test(qText);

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
export function analyzeAnswerLengthGiveaway(q) {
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
export function hasSevereLengthGiveaway(q) {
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
export function evaluatePokerQuestionTruth(q) {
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
