/**
 * Deterministic Poker Mini-Table Felt Parser
 *
 * Extracts ONLY explicitly stated felt elements from a Trivia question stem:
 *   - heroCards (2 to 5 cards, anchored strictly after holding/with/have/dealt/hero)
 *   - boardCards (3 to 5 community cards, anchored after board/flop/turn/river/on)
 *   - street ('Preflop' | 'Flop' | 'Turn' | 'River' | null)
 *   - heroPosition ('UTG' | 'MP' | 'HJ' | 'CO' | 'BTN' | 'SB' | 'BB' | null)
 *   - villainPosition ('UTG' | 'MP' | 'HJ' | 'CO' | 'BTN' | 'SB' | 'BB' | null)
 *   - effectiveStackBb (e.g. '40BB', '100BB', or null)
 *   - potBb (e.g. '12BB', or null)
 *   - gameFormat ('PLO' | 'MTT' | 'ICM' | 'Cash' | 'Stud' | '2-7 TD' | "Hold'em")
 *
 * Returns null unless at least 2 concrete felt elements (including at least one
 * of heroCards, boardCards, potBb, or effectiveStackBb + heroPosition) are
 * explicitly present, so non-hand trivia never renders a spurious table.
 */

const SUIT_TO_GLYPH = Object.freeze({
    s: '♠', S: '♠', '♠': '♠',
    h: '♥', H: '♥', '♥': '♥',
    d: '♦', D: '♦', '♦': '♦',
    c: '♣', C: '♣', '♣': '♣',
});

const CARD_TOKEN_SRC = '(?:10|[AKQJT2-9])[shdc♠♣♥♦]';
const CARD_TOKEN_RE = new RegExp(CARD_TOKEN_SRC, 'g');

const POSITION_MAP = Object.freeze({
    UTG: 'UTG',
    'UTG+1': 'UTG',
    'UTG+2': 'UTG',
    EP: 'UTG',
    'UNDER THE GUN': 'UTG',
    'UNDER-THE-GUN': 'UTG',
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
    SB: 'SB',
    'SMALL BLIND': 'SB',
    BB: 'BB',
    'BIG BLIND': 'BB',
});

const POS_TOKEN_SRC = 'UTG\\+2|UTG\\+1|UTG|EP|MP\\+1|MP|LJ|HJ|CO|BTN|SB|BB|Under[-\\s]the[-\\s]Gun|Middle\\s+Position|Lo[-\\s]?jack|Hi[-\\s]?jack|Cut[-\\s]?off|Button|Small\\s+Blind|Big\\s+Blind';

const NON_HAND_CATEGORIES = new Set([
    'rule_knowledge',
    'poker_history',
    'player_profiles',
    'tournament_facts',
]);

function normalizeCard(raw) {
    const match = String(raw || '').trim().match(/^(10|[AKQJT2-9])([shdc♠♣♥♦])$/);
    if (!match) return null;
    const rank = match[1] === '10' ? 'T' : match[1];
    const glyph = SUIT_TO_GLYPH[match[2]];
    return glyph ? `${rank}${glyph}` : null;
}

function normalizePosition(raw) {
    if (!raw) return null;
    const key = String(raw).trim().toUpperCase().replace(/\s+/g, ' ');
    return POSITION_MAP[key] || null;
}

function dedupeCards(cards, maxLen = 5) {
    const seen = new Set();
    const out = [];
    for (const card of cards) {
        if (!card || seen.has(card)) continue;
        seen.add(card);
        out.push(card);
        if (out.length >= maxLen) break;
    }
    return out;
}

function extractBoardCards(text) {
    const q = String(text || '');
    const cards = [];

    // 3 to 5 explicit cards immediately following flop/board/runout
    const boardIntroRe = new RegExp(
        `\\b(?:flop|board|runout)(?:\\s+(?:is|comes?|came|falls?|fell|reads?|of|:))?\\s*(?:an?\\s+|the\\s+)?((?:${CARD_TOKEN_SRC})(?:[\\s,\\-\\/]*(?:${CARD_TOKEN_SRC})){2,4})(?![a-zA-Z0-9♠♣♥♦])`,
        'i',
    );
    // "on a Kh-9s-4d flop/board" or "on A♠ K♥ 2♣"
    const onBoardRe = new RegExp(
        `\\bon\\s+(?:an?\\s+|the\\s+)?((?:${CARD_TOKEN_SRC})(?:[\\s,\\-\\/]*(?:${CARD_TOKEN_SRC})){2,4})(?:\\s+(?:flop|board|turn|river))?(?![a-zA-Z0-9♠♣♥♦])`,
        'i',
    );

    const primaryMatch = q.match(boardIntroRe) || q.match(onBoardRe);
    if (primaryMatch) {
        const tokens = primaryMatch[1].match(CARD_TOKEN_RE) || [];
        for (const tok of tokens) {
            const norm = normalizeCard(tok);
            if (norm) cards.push(norm);
        }
    }

    // Separate turn card when flop was 3 cards
    if (cards.length < 4) {
        const turnMatch = q.match(
            new RegExp(`\\bturn(?:\\s+(?:card|is|was|comes?|brings?|peels?|:))?\\s*(?:the\\s+|an?\\s+)?(${CARD_TOKEN_SRC})(?![a-zA-Z0-9♠♣♥♦])`, 'i'),
        );
        if (turnMatch) {
            const norm = normalizeCard(turnMatch[1]);
            if (norm) cards.push(norm);
        }
    }

    // Separate river card when board has fewer than 5 cards
    if (cards.length < 5) {
        const riverMatch = q.match(
            new RegExp(`\\briver(?:\\s+(?:card|is|was|comes?|brings?|peels?|:))?\\s*(?:the\\s+|an?\\s+)?(${CARD_TOKEN_SRC})(?![a-zA-Z0-9♠♣♥♦])`, 'i'),
        );
        if (riverMatch) {
            const norm = normalizeCard(riverMatch[1]);
            if (norm) cards.push(norm);
        }
    }

    return dedupeCards(cards, 5);
}

function extractHeroCards(text, boardCards = []) {
    const q = String(text || '');
    const boardSet = new Set(boardCards);

    // Strictly anchored after holding/hold/holds/held/with/have/has/dealt/hero
    // Allow 2 to 5 explicit cards (Hold'em 2, PLO 4, PLO5 / 2-7 TD 5) with no
    // intervening board/flop/turn/river keywords so board cards are never captured.
    const heroAnchorRe = new RegExp(
        `\\b(?:holding|holds?|held|with(?:\\s+hand)?|have|has|dealt|hero(?:\\s+(?:holds?|has|with))?)\\s+(?:a\\s+pat\\s+)?((?:${CARD_TOKEN_SRC})(?:[\\s,\\-\\/]*(?:${CARD_TOKEN_SRC})){1,4})(?![a-zA-Z0-9♠♣♥♦])`,
        'gi',
    );

    let match;
    while ((match = heroAnchorRe.exec(q)) !== null) {
        const prefix = q.slice(Math.max(0, match.index - 24), match.index);
        // Never capture cards explicitly attributed to villain/opponent or board/flop/turn/river
        if (/\b(?:villain|opponent|board|flop|turn|river)\s*$/i.test(prefix)) {
            continue;
        }
        const tokens = match[1].match(CARD_TOKEN_RE) || [];
        const normalized = dedupeCards(tokens.map(normalizeCard).filter(Boolean), 5);
        // Reject if all parsed cards already belong to boardCards
        if (normalized.length >= 2 && !normalized.every((c) => boardSet.has(c))) {
            return normalized.filter((c) => !boardSet.has(c));
        }
    }

    return [];
}

function extractHeroPosition(text) {
    const q = String(text || '');
    const patterns = [
        new RegExp(`\\b(?:you(?:'re|\\s+are)?|hero)\\b[^.?!]{0,45}?\\b(?:in|on|from)\\s+(?:the\\s+)?(${POS_TOKEN_SRC})\\b`, 'i'),
        new RegExp(`\\b(?:you(?:'re|\\s+are)?|hero)\\s+(${POS_TOKEN_SRC})\\b`, 'i'),
        new RegExp(`\\b(?:in|on|from)\\s+(?:the\\s+)?(${POS_TOKEN_SRC})\\b[^.?!]{0,30}?\\b(?:you|hero)\\b`, 'i'),
        new RegExp(`^(?:in\\s+[^,]{0,40},\\s*)?(?:on\\s+the\\s+|in\\s+the\\s+|from\\s+)?(${POS_TOKEN_SRC})\\b`, 'i'),
    ];
    for (const re of patterns) {
        const match = q.match(re);
        if (match) {
            const pos = normalizePosition(match[1]);
            if (pos) return pos;
        }
    }
    return null;
}

function extractVillainPosition(text, heroPosition) {
    const q = String(text || '');
    const patterns = [
        new RegExp(`\\b(?:vs\\.?|versus|against)\\s+(?:an?\\s+|the\\s+)?(${POS_TOKEN_SRC})\\b`, 'i'),
        new RegExp(`\\bfacing\\s+(?:an?\\s+|the\\s+)?(${POS_TOKEN_SRC})(?:'s)?\\s+(?:open|raise|3-?bet|4-?bet|shove|jam|bet|c-?bet|check-?raise)\\b`, 'i'),
        new RegExp(`\\b(${POS_TOKEN_SRC})\\s+(?:opens?|open-?raises?|raises?|3-?bets?|4-?bets?|shoves?|jams?|bets?|c-?bets?)\\b`, 'i'),
    ];
    for (const re of patterns) {
        const match = q.match(re);
        if (match) {
            const pos = normalizePosition(match[1]);
            if (pos && pos !== heroPosition) return pos;
        }
    }
    return null;
}

function formatBbValue(numRaw) {
    const num = Number.parseFloat(numRaw);
    if (!Number.isFinite(num) || num <= 0) return null;
    return `${Number.isInteger(num) ? String(num) : String(num)}BB`;
}

function extractEffectiveStackBb(text) {
    const q = String(text || '');
    const patterns = [
        /\b(\d+(?:\.\d+)?)\s*BB\s*(?:effective|eff\.?|deep|stack)\b/i,
        /\b(?:effective\s+stacks?\s*(?:of|are|is|:)?|stacks?\s*(?:of|are|at|:)?)\s*(\d+(?:\.\d+)?)\s*BB\b/i,
        /\b(?:hero|you)\b[^.?!]{0,35}?\b(?:with|at|have|has|holding)\s+(\d+(?:\.\d+)?)\s*BB\b/i,
        /\b(?:in\s+(?:a|an)\s+)?(\d+(?:\.\d+)?)\s*BB\s+(?:PLO[458]?|Pot[- ]?Limit\s+Omaha|Omaha(?:\s+Hi[- ]?Lo)?|NLH|NLHE|No[- ]?Limit\s+Hold'?em|Hold'?em|MTT|cash|live|online|final\s+table|6-?max|9-?max|heads[- ]?up|tournament)\b/i,
    ];
    for (const re of patterns) {
        const match = q.match(re);
        if (match) {
            const formatted = formatBbValue(match[1]);
            if (formatted) return formatted;
        }
    }
    return null;
}

function extractPotBb(text) {
    const q = String(text || '');
    const patterns = [
        /\bpot(?:\s+(?:is|of|at|:))?\s*(\d+(?:\.\d+)?)\s*BB\b/i,
        /\b(?:into|with)\s+(?:a\s+|an\s+)?(\d+(?:\.\d+)?)\s*BB\s+pot\b/i,
        /\b(\d+(?:\.\d+)?)\s*BB\s+pot\b/i,
    ];
    for (const re of patterns) {
        const match = q.match(re);
        if (match) {
            const formatted = formatBbValue(match[1]);
            if (formatted) return formatted;
        }
    }
    return null;
}

function detectStreet(text, boardCards) {
    const q = String(text || '');
    if (boardCards.length >= 5) return 'River';
    if (/\b(?:on\s+the\s+river|river\s+(?:is|comes?|brings?|card|action|bet|shove|jam|decision|:)|5th\s+street)\b/i.test(q)) {
        return 'River';
    }
    if (boardCards.length === 4) return 'Turn';
    if (/\b(?:on\s+the\s+turn|turn\s+(?:is|comes?|brings?|card|action|bet|shove|jam|decision|:)|4th\s+street)\b/i.test(q)) {
        return 'Turn';
    }
    if (boardCards.length === 3) return 'Flop';
    if (/\b(?:on\s+the\s+flop|flop\s+(?:is|comes?|falls?|brings?|action|bet|c-?bet|:)|postflop)\b/i.test(q)) {
        return 'Flop';
    }
    if (/\b(?:preflop|pre-flop|open-?shove|open-?raise|3-?bet\s+preflop|4-?bet\s+preflop|folds?\s+to\s+(?:you|hero))\b/i.test(q)) {
        return 'Preflop';
    }
    return null;
}

function detectGameFormat(text, category, subcategory) {
    const q = String(text || '');
    const sub = typeof subcategory === 'string' ? subcategory.trim().toLowerCase() : '';
    const cat = typeof category === 'string' ? category.trim().toLowerCase() : '';

    if (sub === 'pot_limit_omaha' || sub === 'mixed_games_plo8' || /\b(?:pot[- ]?limit\s+omaha|omaha(?:\s+hi[- ]?lo)?|plo[458]?)\b/i.test(q)) {
        return 'PLO';
    }
    if (sub === 'mixed_games_stud' || /\b(?:7[- ]?card\s+stud|seven[- ]?card\s+stud|stud\s+hi|razz)\b/i.test(q)) {
        return 'Stud';
    }
    if (sub === 'mixed_games_27_td' || /\b(?:2-7\s+triple\s+draw|deuce[- ]?to[- ]?seven|2-7\s+td|triple\s+draw)\b/i.test(q)) {
        return '2-7 TD';
    }
    if (cat === 'icm_chip_ev' || /\b(?:icm\b|bubble\s+factor|money\s+bubble|pay\s+jump|satellite\s+bubble)\b/i.test(q)) {
        return 'ICM';
    }
    if (cat === 'mtt_situations' || /\b(?:mtt\b|tournament|final\s+table|bb\s+ante)\b/i.test(q)) {
        return 'MTT';
    }
    if (cat === 'cash_game_situations' || /\b(?:cash\s+game|6-max\s+cash|ring\s+game)\b/i.test(q)) {
        return 'Cash';
    }
    return "Hold'em";
}

/**
 * Deterministically parse explicit poker table facts from a question stem.
 * Returns null for non-hand trivia or when fewer than 2 concrete felt elements
 * (including a required anchor) are explicitly stated.
 *
 * @param {string} questionText
 * @param {{ category?: string, subcategory?: string }} [meta]
 * @returns {{
 *   heroCards: string[],
 *   boardCards: string[],
 *   street: 'Preflop'|'Flop'|'Turn'|'River'|null,
 *   heroPosition: 'UTG'|'MP'|'HJ'|'CO'|'BTN'|'SB'|'BB'|null,
 *   villainPosition: 'UTG'|'MP'|'HJ'|'CO'|'BTN'|'SB'|'BB'|null,
 *   effectiveStackBb: string|null,
 *   potBb: string|null,
 *   gameFormat: 'PLO'|'MTT'|'ICM'|'Cash'|'Stud'|'2-7 TD'|"Hold'em"
 * }|null}
 */
export function parsePokerMiniTable(questionText, { category = '', subcategory = '' } = {}) {
    if (typeof questionText !== 'string' || questionText.trim().length < 10) {
        return null;
    }

    const q = questionText.trim();
    const safeCategory = typeof category === 'string' ? category.trim().toLowerCase() : '';

    const boardCards = extractBoardCards(q);
    const heroCards = extractHeroCards(q, boardCards);

    // Non-hand trivia (rules, history, profiles, tournament facts) must never
    // render a spurious table unless explicit cards are stated in the stem.
    if (NON_HAND_CATEGORIES.has(safeCategory) && heroCards.length === 0 && boardCards.length === 0) {
        return null;
    }

    const heroPosition = extractHeroPosition(q);
    const villainPosition = extractVillainPosition(q, heroPosition);
    const effectiveStackBb = extractEffectiveStackBb(q);
    const potBb = extractPotBb(q);
    const street = detectStreet(q, boardCards);
    const gameFormat = detectGameFormat(q, safeCategory, subcategory);

    const concreteCount = [
        heroCards.length > 0,
        boardCards.length > 0,
        Boolean(potBb),
        Boolean(effectiveStackBb),
        Boolean(heroPosition),
        Boolean(villainPosition),
        Boolean(street),
    ].filter(Boolean).length;

    const hasPrimaryAnchor = (
        heroCards.length > 0 ||
        boardCards.length > 0 ||
        Boolean(potBb) ||
        (Boolean(effectiveStackBb) && Boolean(heroPosition))
    );

    if (concreteCount < 2 || !hasPrimaryAnchor) {
        return null;
    }

    return {
        heroCards,
        boardCards,
        street,
        heroPosition,
        villainPosition,
        effectiveStackBb,
        potBb,
        gameFormat,
    };
}

export default parsePokerMiniTable;
