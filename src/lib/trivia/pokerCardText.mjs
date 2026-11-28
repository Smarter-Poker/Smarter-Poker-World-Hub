/**
 * Pure poker card & hand tokenizer + structured 3-line scenario parser for
 * Smarter.Poker Trivia.
 *
 * Capabilities:
 *   1. Explicit single & glued cards: "Ah", "Kd", "7c", "10s", "AcKc", "8♠7♠", "Ah-Kd-7c".
 *   2. Suited / offsuit 2-card starting hands: "Q5s", "AKo", "QTs", "72s", "A7o".
 *      Expanded into two real cards whose suits NEVER collide with any card already
 *      appearing on the board (e.g. Q5s on 7c 2d 9d 5d 3h -> Q♠ 5♠).
 *   3. Pocket pairs in explicit hand context ("You hold JJ", "Hero holds 55"):
 *      Expanded into two distinct non-colliding suits (e.g. 55 on 5h 8c Qd Qc 6h -> 5♠ 5♦).
 *   4. Structured 3-line question splitting:
 *      - Line 1 (Setup + Hero Hand): "You Hold [Q♠][5♠] In BB Vs BTN On The River (10BB Effective, Pot 30BB)."
 *      - Line 2 (Board): "The Board Is" + large board cards [7♣][2♦][9♦][5♦][3♥]
 *      - Line 3 (Prompt): "What Is The GTO Play?"
 *
 * Conservative matching: ordinary English words ("As", "Ad", "Ah", "3d", "55%", "22BB")
 * are never falsely converted into cards.
 */

const SUIT_ORDER = ['s', 'h', 'd', 'c'];

const SUIT_META = Object.freeze({
    s: { code: 's', suit: 'spades', symbol: '♠', label: 'Spades' },
    h: { code: 'h', suit: 'hearts', symbol: '♥', label: 'Hearts' },
    d: { code: 'd', suit: 'diamonds', symbol: '♦', label: 'Diamonds' },
    c: { code: 'c', suit: 'clubs', symbol: '♣', label: 'Clubs' },
    '♠': { code: 's', suit: 'spades', symbol: '♠', label: 'Spades' },
    '♥': { code: 'h', suit: 'hearts', symbol: '♥', label: 'Hearts' },
    '♦': { code: 'd', suit: 'diamonds', symbol: '♦', label: 'Diamonds' },
    '♣': { code: 'c', suit: 'clubs', symbol: '♣', label: 'Clubs' },
});

// Single-card tokens that collide with common English words or abbreviations
// when appearing alone (without another adjacent card token).
const AMBIGUOUS_STANDALONE = new Set([
    'As', 'Ad', 'Ah', 'Ac',
    'Ks', 'Kd', 'Kh', 'Kc',
    'Qs', 'Qd', 'Qh', 'Qc',
    'Js', 'Jd', 'Jh', 'Jc',
    'Ts', 'Td', 'Th', 'Tc',
    '2d', '3d', '4d', '5d',
    '2s', '3s', '4s', '5s', '6s', '7s', '8s', '9s',
    '2c', '3c', '4c', '5c', '6c', '7c', '8c', '9c',
    '2h', '3h', '4h', '5h', '6h', '7h', '8h', '9h',
]);

// Matches a single explicit card token like "As", "10h", "K♦".
const SINGLE_CARD_RE = /^(10|[AKQJT2-9])([shdc♠♥♦♣])$/;

// Matches 2 to 5 glued card tokens with no separator, e.g. "AsKh", "AcKc", "10♠9♠", "9♦6♥2♣".
const GLUED_CARDS_RE = /^(?:(?:10|[AKQJT2-9])[shdc♠♥♦♣]){2,5}$/;

// Matches 2-card suited/offsuit starting hand shorthand like "Q5s", "AKo", "QTs", "72s".
const HAND_SHORTHAND_RE = /^([AKQJT2-9])([AKQJT2-9])([so])$/;

// Matches pocket pair shorthand like "AA", "JJ", "TT", "55" (only expanded in hand context).
const POCKET_PAIR_RE = /^([AKQJT2-9])\1$/;

// Context phrase immediately preceding a pocket pair token (e.g. "You hold JJ", "Hero holds 55").
const HAND_CONTEXT_BEFORE_RE = /\b(?:hold|holds|holding|have|having|with|dealt|pocket|hand)\s+$/i;

// Context phrase immediately preceding a single board card token (e.g. "Turn 2c", "River Qd").
const STREET_CARD_CONTEXT_BEFORE_RE = /\b(?:turn|river|flop|card|brings|peels|hits|pairs|comes)\s+(?:is\s+)?$/i;

// Splits on whitespace and common punctuation boundaries while preserving separators.
const SEGMENT_RE = /(\s+|[,.;:!?()[\]/"'-])/;

// Matches a dedicated board clause in poker scenario questions:
//   "You hold Q5s ... . Board: 7c 2d 9d 5d 3h. What is the GTO play?"
//   "You hold A7o on the flop. The board is Qh Qs Jd. What is the best play?"
const BOARD_CLAUSE_RE = /(?:^|(?<=[.!?]\s+|\s+))(?:the\s+)?board(?:\s+is)?\s*:?\s+((?:(?:10|[AKQJT2-9])[shdc♠♥♦♣](?:[\s,-]+)?){3,5})(?=[.!?;,]|\s|$)/i;

// Matches narrative multi-street cards when no explicit "Board:" clause exists:
//   "The flop is 9♦6♥2♣ ... The turn is 3♣ ... The river is T♠ ..."
//   "Flop 8h 4c 2s check-call 3.5BB; turn 3h check. River Ks, ..."
const NARRATIVE_FLOP_RE = /\b(?:the\s+)?flop(?:\s+is|\s+comes)?\s*:?\s+((?:(?:10|[AKQJT2-9])[shdc♠♥♦♣](?:[\s,-]+)?){3})(?=[.!?;,)]|\s|$)/i;
const NARRATIVE_TURN_RE = /\b(?:the\s+)?turn(?:\s+is|\s+comes)?\s*:?\s+((?:10|[AKQJT2-9])[shdc♠♥♦♣])(?=[.!?;,)]|\s|$)/i;
const NARRATIVE_RIVER_RE = /\b(?:the\s+)?river(?:\s+is|\s+comes)?\s*:?\s+((?:10|[AKQJT2-9])[shdc♠♥♦♣])(?=[.!?;,)]|\s|$)/i;

// Matches a clean closing question sentence at the end of a multi-sentence scenario.
const CLOSING_QUESTION_RE = /^([\s\S]+?[.!])\s+([^.!?]+\?)$/;

function canonicalRank(rank) {
    return rank === '10' ? 'T' : String(rank || '').toUpperCase();
}

function cardKey(rank, suitCode) {
    return `${canonicalRank(rank)}${suitCode}`;
}

export function cardImagePath(rank, suit) {
    const fileRank = (rank === 'T' || rank === '10') ? '10' : String(rank || '').toLowerCase();
    const suitName = SUIT_META[suit]?.suit || String(suit || 'spades').toLowerCase();
    return `/cards/optimized/${suitName}_${fileRank}.png`;
}

function makeCardToken(rank, suitCode, raw, isUnicodeSuit = false, group = null) {
    const meta = SUIT_META[suitCode] || SUIT_META.s;
    return {
        type: 'card',
        rank: rank === 'T' ? '10' : rank,
        rankCode: canonicalRank(rank),
        suit: meta.suit,
        suitCode: meta.code,
        symbol: meta.symbol,
        label: meta.label,
        raw,
        isUnicodeSuit,
        group,
    };
}

function parseSingleCard(token) {
    const match = SINGLE_CARD_RE.exec(token);
    if (!match) return null;
    const rank = match[1];
    const suitChar = match[2];
    const meta = SUIT_META[suitChar];
    if (!meta) return null;
    const isUnicodeSuit = suitChar === '♠' || suitChar === '♥' || suitChar === '♦' || suitChar === '♣';
    return makeCardToken(rank, meta.code, token, isUnicodeSuit);
}

function parseGluedCards(token) {
    if (!GLUED_CARDS_RE.test(token)) return null;
    const cards = [];
    const re = /(10|[AKQJT2-9])([shdc♠♥♦♣])/g;
    let match;
    while ((match = re.exec(token)) !== null) {
        const meta = SUIT_META[match[2]];
        const isUnicodeSuit = match[2] === '♠' || match[2] === '♥' || match[2] === '♦' || match[2] === '♣';
        cards.push(makeCardToken(match[1], meta.code, match[0], isUnicodeSuit));
    }
    return cards.length >= 2 ? cards : null;
}

function isSimpleCardSeparator(part) {
    return /^(\s+|[-/])$/.test(part);
}

/**
 * Collects all explicit card keys ("7c", "Td", "As") present in `text` so that
 * expanded hand shorthands (e.g. Q5s, 55) never duplicate a card on the board.
 */
export function collectExplicitCardKeys(text) {
    const used = new Set();
    if (typeof text !== 'string' || !text) return used;
    const rawParts = text.split(SEGMENT_RE).filter((part) => part.length > 0);
    for (const part of rawParts) {
        const single = parseSingleCard(part);
        if (single) {
            used.add(cardKey(single.rankCode, single.suitCode));
            continue;
        }
        const glued = parseGluedCards(part);
        if (glued) {
            for (const c of glued) used.add(cardKey(c.rankCode, c.suitCode));
        }
    }
    return used;
}

/**
 * Expands a 2-card poker hand shorthand ("Q5s", "AKo", "QTs", or pocket pair "JJ"/"55"
 * when `allowPair` is true) into two concrete card tokens whose suits do not collide
 * with `usedCards`.
 */
export function expandPokerHandShorthand(token, usedCards = new Set(), { allowPair = false } = {}) {
    if (typeof token !== 'string') return null;

    const suitedOrOffsuit = HAND_SHORTHAND_RE.exec(token);
    if (suitedOrOffsuit) {
        const [, r1, r2, kind] = suitedOrOffsuit;
        if (r1 === r2) return null; // "AAs" is not valid shorthand
        if (kind === 's') {
            let chosenSuit = SUIT_ORDER.find(
                (s) => !usedCards.has(cardKey(r1, s)) && !usedCards.has(cardKey(r2, s)),
            );
            if (!chosenSuit) chosenSuit = 's';
            usedCards.add(cardKey(r1, chosenSuit));
            usedCards.add(cardKey(r2, chosenSuit));
            return [
                makeCardToken(r1, chosenSuit, `${r1}${chosenSuit}`, false, 'hand'),
                makeCardToken(r2, chosenSuit, `${r2}${chosenSuit}`, false, 'hand'),
            ];
        }
        // Offsuit: two distinct suits avoiding board collisions.
        for (const s1 of SUIT_ORDER) {
            if (usedCards.has(cardKey(r1, s1))) continue;
            for (const s2 of SUIT_ORDER) {
                if (s2 === s1 || usedCards.has(cardKey(r2, s2))) continue;
                usedCards.add(cardKey(r1, s1));
                usedCards.add(cardKey(r2, s2));
                return [
                    makeCardToken(r1, s1, `${r1}${s1}`, false, 'hand'),
                    makeCardToken(r2, s2, `${r2}${s2}`, false, 'hand'),
                ];
            }
        }
        return [
            makeCardToken(r1, 's', `${r1}s`, false, 'hand'),
            makeCardToken(r2, 'h', `${r2}h`, false, 'hand'),
        ];
    }

    if (allowPair) {
        const pairMatch = POCKET_PAIR_RE.exec(token);
        if (pairMatch) {
            const [, r] = pairMatch;
            const available = SUIT_ORDER.filter((s) => !usedCards.has(cardKey(r, s)));
            const s1 = available[0] || 's';
            const s2 = available[1] || (s1 === 's' ? 'h' : 's');
            usedCards.add(cardKey(r, s1));
            usedCards.add(cardKey(r, s2));
            return [
                makeCardToken(r, s1, `${r}${s1}`, false, 'hand'),
                makeCardToken(r, s2, `${r}${s2}`, false, 'hand'),
            ];
        }
    }

    return null;
}

/**
 * Splits a trivia string into ordered `{ type: 'text', value }` and
 * `{ type: 'card', rank, suit, symbol, raw }` tokens.
 */
export function tokenizePokerCardText(text, { expandHands = true, usedCards = null } = {}) {
    if (typeof text !== 'string' || text.length === 0) return [];
    const used = new Set(usedCards ? Array.from(usedCards) : collectExplicitCardKeys(text));
    const rawParts = text.split(SEGMENT_RE).filter((part) => part.length > 0);

    // Pre-classify each raw segment.
    const classified = rawParts.map((part) => {
        const single = parseSingleCard(part);
        if (single) return { kind: 'single', part, card: single };
        const glued = parseGluedCards(part);
        if (glued) return { kind: 'glued', part, cards: glued };
        return { kind: 'other', part };
    });

    // Determine which single-card tokens sit adjacent to another card across a simple separator
    // (space, hyphen, or slash), forming a multi-card poker hand or board (e.g. "As Kh", "As-Kh-2d").
    const hasCardNeighbor = new Array(classified.length).fill(false);
    for (let i = 0; i < classified.length; i += 1) {
        if (classified[i].kind !== 'single') continue;
        if (i >= 2 && isSimpleCardSeparator(classified[i - 1].part)
            && (classified[i - 2].kind === 'single' || classified[i - 2].kind === 'glued')) {
            hasCardNeighbor[i] = true;
            continue;
        }
        if (i + 2 < classified.length && isSimpleCardSeparator(classified[i + 1].part)
            && (classified[i + 2].kind === 'single' || classified[i + 2].kind === 'glued')) {
            hasCardNeighbor[i] = true;
        }
    }

    const tokens = [];
    let recentText = '';
    const pushText = (value) => {
        if (!value) return;
        recentText = (recentText + value).slice(-48);
        const last = tokens[tokens.length - 1];
        if (last && last.type === 'text') {
            last.value += value;
        } else {
            tokens.push({ type: 'text', value });
        }
    };

    for (let i = 0; i < classified.length; i += 1) {
        const item = classified[i];
        if (item.kind === 'glued') {
            for (const card of item.cards) tokens.push(card);
            recentText = '';
        } else if (item.kind === 'single') {
            const safeStandalone = item.card.isUnicodeSuit
                || !AMBIGUOUS_STANDALONE.has(item.part)
                || STREET_CARD_CONTEXT_BEFORE_RE.test(recentText);
            if (hasCardNeighbor[i] || safeStandalone) {
                tokens.push(item.card);
                recentText = '';
            } else {
                pushText(item.part);
            }
        } else if (expandHands) {
            const allowPair = HAND_CONTEXT_BEFORE_RE.test(recentText);
            const expanded = expandPokerHandShorthand(item.part, used, { allowPair });
            if (expanded) {
                for (const card of expanded) tokens.push(card);
                recentText = '';
            } else {
                pushText(item.part);
            }
        } else {
            pushText(item.part);
        }
    }

    return tokens;
}

/**
 * Converts abbreviated seat labels to full natural poker names while preserving
 * `BB` for Big Blinds stack/pot figures (`80BB`, `2.2BB`, `15BB`) and
 * speaking directly to the player ("You") instead of third-person "Hero".
 */
export function expandPokerPositionsForDisplay(text) {
    if (typeof text !== 'string' || !text) return '';
    return text
        // Speak directly to the player
        .replace(/\bHero\s+holds\b/gi, 'You Hold')
        .replace(/\bHero\s+has\b/gi, 'You Have')
        .replace(/\bHero\s+calls\b/gi, 'You Call')
        .replace(/\bHero\s+checks\b/gi, 'You Check')
        .replace(/\bHero\s+bets\b/gi, 'You Bet')
        .replace(/\bHero\s+raises\b/gi, 'You Raise')
        .replace(/\bHero\s+folds\b/gi, 'You Fold')
        .replace(/\bHero\s+faces\b/gi, 'You Face')
        .replace(/\bHero\s+is\b/gi, 'You Are')
        .replace(/\bon\s+Hero\b/gi, 'On You')
        .replace(/\bHero's\b/gi, 'Your')
        // Strip redundant parenthetical abbreviations already spelled out (e.g. "Button (BTN)")
        .replace(/\b(Under[\s-]The[\s-]Gun|Middle\s+Position|Hijack|Cutoff|Button|Small\s+Blind|Big\s+Blind)\s*\((?:UTG|UTG\+[12]|MP|MP\+1|HJ|CO|BTN|SB|BB)\)/gi, '$1')
        // Proper poker preposition grammar: always "On The Button" (never "In BTN" / "In The BTN")
        .replace(/\bin\s+(?:the\s+)?BTN\b/gi, 'On The Button')
        // Spell out seat abbreviations (preserve numeric BB like 80BB, 2.2BB)
        .replace(/\bUTG\+2\b/gi, 'Under The Gun +2')
        .replace(/\bUTG\+1\b/gi, 'Under The Gun +1')
        .replace(/\bUTG\b/gi, 'Under The Gun')
        .replace(/\bMP\+1\b/gi, 'Middle Position +1')
        .replace(/\bMP\b/gi, 'Middle Position')
        .replace(/\bHJ\b/gi, 'Hijack')
        .replace(/\bCO\b/gi, 'Cutoff')
        .replace(/\bBTN\b/gi, 'Button')
        .replace(/\bSB\b/gi, 'Small Blind')
        // Spell out BB only when clearly used as a seat position, never after a number
        .replace(/\b(?:in\s+the\s+|in\s+|from\s+the\s+|from\s+|vs\.?\s+|the\s+)BB\b/gi, (m) =>
            m.replace(/BB$/i, 'Big Blind'),
        )
        .replace(/\bBB\s+(vs\.?|opens|calls|defends|checks|bets|raises|3-bets|4-bets|shoves|folds|holds|has)\b/gi, 'Big Blind $1')
        .replace(/(\d+(?:\.\d+)?)\s*bb\b/gi, '$1BB');
}

/**
 * Splits a multi-street poker narrative setup into clean, individual street
 * lines so Preflop, Flop, Turn, and River each sit on their own readable line.
 */
export function splitStreetActionLines(setupLine) {
    const raw = String(setupLine ?? '').trim();
    if (!raw) return [];

    // Split cleanly before Flop / Turn / River street transitions when present
    const parts = raw
        .split(/(?=[.;]\s+(?:The\s+)?(?:Flop|Turn|River)\b)/i)
        .map((segment) => segment.replace(/^[.;]\s*/, '').trim())
        .filter(Boolean);

    return parts.length > 1 ? parts : [raw];
}

/**
 * Parses a poker trivia question into a clean 3-line layout whenever a board
 * clause or multi-sentence scenario + closing question is present:
 *   Line 1 (`setupLine`): Situation & hero hand (e.g. "You hold Q5s ... (10BB effective, pot 30BB).")
 *   Line 2 (`boardCards`): Dedicated visual board row ("The Board Is" + large cards)
 *   Line 3 (`promptLine`): Clean closing question ("What is the GTO play?")
 */
export function parseStructuredTriviaQuestion(text) {
    const raw = String(text ?? '').trim();
    if (!raw) {
        return {
            structured: false,
            raw: '',
            setupLine: '',
            boardLabel: null,
            boardCards: [],
            promptLine: '',
            usedCards: new Set(),
        };
    }

    const usedCards = collectExplicitCardKeys(raw);
    const boardMatch = BOARD_CLAUSE_RE.exec(raw);

    if (boardMatch) {
        const boardRaw = boardMatch[1].trim();
        const boardTokens = tokenizePokerCardText(boardRaw, { expandHands: false, usedCards })
            .filter((t) => t.type === 'card')
            .map((c, idx) => ({
                ...c,
                street: idx < 3 ? 'flop' : idx === 3 ? 'turn' : 'river',
            }));

        if (boardTokens.length >= 3 && boardTokens.length <= 5) {
            const before = raw.slice(0, boardMatch.index).trim();
            const after = raw
                .slice(boardMatch.index + boardMatch[0].length)
                .replace(/^[.,;:\s]+/, '')
                .trim();

            return {
                structured: true,
                raw,
                setupLine: before,
                setupLines: splitStreetActionLines(before),
                boardLabel: 'The Board Is',
                boardCards: boardTokens,
                promptLine: after,
                usedCards,
            };
        }
    }

    // Narrative multi-street scenarios (e.g. "Flop is 8c 7d 3s ... Turn is 3c ... River is Ts ..."):
    // extract ordered Flop (+ optional Turn + optional River) cards into the same large board tray
    // while keeping the full action narrative on Line 1 and closing question on Line 3.
    const flopMatch = NARRATIVE_FLOP_RE.exec(raw);
    if (flopMatch) {
        const flopCards = tokenizePokerCardText(flopMatch[1].trim(), { expandHands: false, usedCards })
            .filter((t) => t.type === 'card')
            .map((c) => ({ ...c, street: 'flop' }));
        if (flopCards.length === 3) {
            const narrativeBoard = [...flopCards];
            const turnMatch = NARRATIVE_TURN_RE.exec(raw.slice(flopMatch.index + flopMatch[0].length));
            if (turnMatch) {
                const turnCard = parseSingleCard(turnMatch[1].trim());
                if (turnCard) narrativeBoard.push({ ...turnCard, street: 'turn' });
                const afterTurnIdx = flopMatch.index + flopMatch[0].length + turnMatch.index + turnMatch[0].length;
                const riverMatch = NARRATIVE_RIVER_RE.exec(raw.slice(afterTurnIdx));
                if (riverMatch) {
                    const riverCard = parseSingleCard(riverMatch[1].trim());
                    if (riverCard) narrativeBoard.push({ ...riverCard, street: 'river' });
                }
            } else {
                const riverMatch = NARRATIVE_RIVER_RE.exec(raw.slice(flopMatch.index + flopMatch[0].length));
                if (riverMatch) {
                    const riverCard = parseSingleCard(riverMatch[1].trim());
                    if (riverCard) narrativeBoard.push({ ...riverCard, street: 'river' });
                }
            }
            const closingMatch = CLOSING_QUESTION_RE.exec(raw);
            const narrativeSetup = closingMatch ? closingMatch[1].trim() : raw;
            return {
                structured: true,
                raw,
                setupLine: narrativeSetup,
                setupLines: splitStreetActionLines(narrativeSetup),
                boardLabel: 'The Board Is',
                boardCards: narrativeBoard,
                promptLine: closingMatch ? closingMatch[2].trim() : '',
                usedCards,
            };
        }
    }

    // Multi-sentence poker scenarios without an explicit "Board:" prefix:
    // cleanly separate the closing question onto its own bold prompt line so it
    // never runs together with the setup text.
    const closingMatch = CLOSING_QUESTION_RE.exec(raw);
    if (closingMatch && closingMatch[1].trim().length >= 24 && closingMatch[2].trim().length >= 8) {
        const scenarioSetup = closingMatch[1].trim();
        return {
            structured: true,
            raw,
            setupLine: scenarioSetup,
            setupLines: splitStreetActionLines(scenarioSetup),
            boardLabel: null,
            boardCards: [],
            promptLine: closingMatch[2].trim(),
            usedCards,
        };
    }

    return {
        structured: false,
        raw,
        setupLine: raw,
        setupLines: raw ? [raw] : [],
        boardLabel: null,
        boardCards: [],
        promptLine: '',
        usedCards,
    };
}

/**
 * Returns true when an answer option consists purely of 1-4 playing cards or
 * hand shorthand (e.g. "As 8d", "Kh 3h", "Q5s", "A♠ 8♦") with no surrounding
 * action sentence — so Trivia can render those cards at full board-card size
 * in Club Arena hole-card style.
 */
export function isCardOnlyHandOption(text) {
    const raw = String(text ?? '').trim();
    if (!raw || raw.length > 24) return false;
    const tokens = tokenizePokerCardText(raw, { expandHands: true });
    if (tokens.length === 0) return false;
    let cardCount = 0;
    for (const token of tokens) {
        if (token.type === 'card') {
            cardCount += 1;
        } else if (token.type === 'text' && /^[\s,/-]+$/.test(token.value)) {
            continue;
        } else {
            return false;
        }
    }
    return cardCount >= 1 && cardCount <= 4;
}

/**
 * Extracts all unique `/cards/optimized/*.png` asset paths referenced by a
 * Trivia question (hero hand + board + options) so the next question's cards
 * can be preloaded in the background for 0ms render latency.
 */
export function extractQuestionCardImagePaths(questionOrText) {
    const urls = new Set();
    const texts = [];
    if (typeof questionOrText === 'string') {
        texts.push(questionOrText);
    } else if (questionOrText && typeof questionOrText === 'object') {
        if (typeof questionOrText.question === 'string') texts.push(questionOrText.question);
        if (Array.isArray(questionOrText.options)) {
            for (const opt of questionOrText.options) {
                if (typeof opt === 'string') texts.push(opt);
            }
        }
    }

    for (const raw of texts) {
        const parsed = parseStructuredTriviaQuestion(raw);
        for (const c of parsed.boardCards) {
            urls.add(cardImagePath(c.rankCode || c.rank, c.suit));
        }
        const setupTokens = tokenizePokerCardText(parsed.setupLine || raw, {
            expandHands: true,
            usedCards: parsed.usedCards,
        });
        for (const t of setupTokens) {
            if (t.type === 'card') urls.add(cardImagePath(t.rankCode || t.rank, t.suit));
        }
        if (parsed.promptLine) {
            const promptTokens = tokenizePokerCardText(parsed.promptLine, {
                expandHands: true,
                usedCards: parsed.usedCards,
            });
            for (const t of promptTokens) {
                if (t.type === 'card') urls.add(cardImagePath(t.rankCode || t.rank, t.suit));
            }
        }
    }

    return Array.from(urls);
}
