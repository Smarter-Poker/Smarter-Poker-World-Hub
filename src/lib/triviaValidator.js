/**
 * TRIVIA QA VALIDATION — canonical 5-layer validator
 * ═══════════════════════════════════════════════════════════════════════════
 * SINGLE SOURCE OF TRUTH for question quality rules. Every server-side
 * generation path (pages/api/admin/trivia-bootstrap*.js, the archived cron)
 * imports this module.
 *
 * This file had silently drifted from scripts/trivia-qa-validator.js — it was
 * missing MATH-03, MATH-05, LOGIC-03..LOGIC-06, QUAL-05, SYNC-04, STRUCT-07
 * and the filler patterns, so API-side generation was validated strictly more
 * weakly than script-side generation. All of those are ported below.
 *
 * Integration pass: the last two divergences are now closed too —
 *   - QUAL-03 used a case-insensitive inline regex that matched "th" in "the",
 *     so it never rejected a question. It now uses hasHoleCards().
 *   - LOGIC-07 (BB ante) was applied to every category and to historical
 *     questions. It is now scoped to STRATEGY_CATEGORIES and skipped for
 *     pre-2018-dated text, matching the script.
 *
 * CROSS-FILE REQUEST: scripts/trivia-qa-validator.js should re-export
 * validateQuestion/validateBatch from here instead of keeping a hand-synced
 * copy (that file is outside this fixer's ownership).
 *
 * Import: import { validateBatch, validateQuestion } from '../../src/lib/triviaValidator';
 */

import {
    evaluatePokerQuestionTruth,
    hasSevereLengthGiveaway,
    analyzeAnswerLengthGiveaway,
} from './trivia/pokerHandTruthEvaluator.mjs';

const VALID_POSITIONS = ['UTG', 'UTG+1', 'UTG+2', 'MP', 'MP+1', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB', 'EP', 'LP'];
const MATH_06_DEFECT_RE = /^(?:MADE_HAND_|DRAW_|TEXTURE_)/;
const LOGIC_16_DEFECT_RE = /^(?:GTO_DRY_DONK_BET|GTO_IMPOSSIBLE_DONK)\b/;
const LOGIC_17_DEFECT_RE = /^BLOCKER_NOT_ON_BOARD\b/;
const LOGIC_18_DEFECT_RE = /^ARBITRARY_MIXED_FREQ_OPTIONS\b/;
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
const STRATEGY_CATEGORIES = ['mtt_situations', 'cash_game_situations', 'icm_chip_ev', 'gto_scenarios', 'gto_theory'];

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

function escapeRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * HOLE-CARD DETECTION (ported from scripts/trivia-qa-validator.js)
 * ═══════════════════════════════════════════════════════════════════════════
 * The old inline QUAL-03 test was:
 *     /[AKQJT2-9][♠♣♥♦hdcs]/i.test(q.question) || /pocket\s*[2-9AKQJT]/i
 * The `/i` flag made the rank class match lowercase letters, so the "th" in
 * "the" (t + h) satisfied it — i.e. essentially every English sentence passed
 * and the check was dead. A strategy question with no hole cards at all
 * ("You are on the BTN with 25BB. Villain shoves...") validated clean.
 *
 * The replacement is case-SENSITIVE on the rank (poker notation is uppercase)
 * and word-boundary anchored, and additionally accepts the shorthand forms
 * real poker writing uses.
 */
const HOLE_CARD_PATTERNS = [
    // Two explicit cards with letter suits: "As Kd", "Th9h". Requiring BOTH
    // cards is what kills the "As the flop..." false positive that a single
    // rank+suit pattern would still allow.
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

/**
 * True when the text names specific hole cards.
 * @param {string} text
 * @returns {boolean}
 */
export function hasHoleCards(text) {
    if (!text || typeof text !== 'string') return false;
    // Strip stack sizes first so "22 BB effective" is not read as pocket deuces.
    const stripped = text.replace(/\b\d+[\d,]*\s*(?:BB|bb|big\s+blinds?|chips?)\b/g, ' ');
    return HOLE_CARD_PATTERNS.some(p => p.test(stripped));
}

const CARD_SUIT_TO_ASCII = Object.freeze({
    s: 's', S: 's', '♠': 's',
    h: 'h', H: 'h', '♥': 'h',
    d: 'd', D: 'd', '♦': 'd',
    c: 'c', C: 'c', '♣': 'c',
});
const CARD_TOKEN_SRC = '(?:10|[AKQJT2-9])[shdc♠♣♥♦]';

function normalizeCardToken(raw) {
    const m = String(raw || '').trim().match(/^(10|[AKQJT2-9])([shdc♠♣♥♦])$/);
    if (!m) return null;
    const rank = m[1] === '10' ? 't' : m[1].toLowerCase();
    const suit = CARD_SUIT_TO_ASCII[m[2]];
    return suit ? `${rank}${suit}` : null;
}

/** Extract explicit rank+suit cards (ASCII `shdc` and Unicode `♠♥♦♣`) from a labelled Hold'em board. */
function extractBoardCards(text) {
    const q = String(text || '');
    const cards = [];
    const boardIntroRe = new RegExp(
        `(?:[Ff]lop(?:\\s+(?:is|comes?|came|falls?|fell|:))?|[Bb]oard(?:\\s*(?:is|runs?\\s+out|:))?)\\s*(?:an?\\s+|the\\s+)?((?:${CARD_TOKEN_SRC})(?:[\\s,\\-\\/]+(?:${CARD_TOKEN_SRC})){2,4})(?![a-zA-Z0-9♠♣♥♦])`
    );
    const preBoardRe = new RegExp(
        `\\b[Oo]n\\s+(?:an?\\s+|the\\s+)?((?:${CARD_TOKEN_SRC})(?:[\\s,\\-\\/]+(?:${CARD_TOKEN_SRC})){2,4})\\s+(?:[Ff]lop|[Bb]oard)\\b`
    );
    const seqMatch = q.match(boardIntroRe) || q.match(preBoardRe);
    if (seqMatch) {
        const tokens = seqMatch[1].match(new RegExp(CARD_TOKEN_SRC, 'g')) || [];
        for (const tok of tokens) {
            const norm = normalizeCardToken(tok);
            if (norm) cards.push(norm);
        }
    }
    if (cards.length < 4) {
        const turnMatch = q.match(new RegExp(`\\b[Tt]urn(?:\\s+(?:card|is|was|comes?|brings?|:))?\\s*(?:the\\s+|an?\\s+)?(${CARD_TOKEN_SRC})(?![a-zA-Z0-9♠♣♥♦])`));
        if (turnMatch) {
            const norm = normalizeCardToken(turnMatch[1]);
            if (norm) cards.push(norm);
        }
    }
    if (cards.length < 5) {
        const riverMatch = q.match(new RegExp(`\\b[Rr]iver(?:\\s+(?:card|is|was|comes?|brings?|:))?\\s*(?:the\\s+|an?\\s+)?(${CARD_TOKEN_SRC})(?![a-zA-Z0-9♠♣♥♦])`));
        if (riverMatch) {
            const norm = normalizeCardToken(riverMatch[1]);
            if (norm) cards.push(norm);
        }
    }
    return cards;
}

/** Extract two explicit hero cards (ASCII `shdc` and Unicode `♠♥♦♣`) without mistaking shorthand such as AJs. */
function extractHeroCards(text) {
    const m = String(text || '').match(
        new RegExp(`\\b(?:[Hh]old|[Hh]olds|[Hh]eld|[Hh]olding|[Dd]ealt|[Ww]ith(?:\\s+hand)?)\\s+(${CARD_TOKEN_SRC})\\s*(${CARD_TOKEN_SRC})(?![a-zA-Z0-9♠♣♥♦])`)
    );
    if (!m) return [];
    const c1 = normalizeCardToken(m[1]);
    const c2 = normalizeCardToken(m[2]);
    return c1 && c2 ? [c1, c2] : [];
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
const SPELLED_OR_ABBREV_POS_TOKEN = `${POS_TOKEN}|Small\\s+Blind|Big\\s+Blind|Button|Cutoff|Cut-?off|Hijack|Hi-?jack|Lojack|Lo-?jack|Under\\s+the\\s+Gun`;

function normalizePreflopSeat(raw) {
    const s = String(raw || '').trim().toUpperCase().replace(/\s+/g, ' ');
    if (PREFLOP_ORDER[s] !== undefined) return s;
    if (s === 'BUTTON') return 'BTN';
    if (s === 'CUTOFF' || s === 'CUT-OFF') return 'CO';
    if (s === 'HIJACK' || s === 'HI-JACK') return 'HJ';
    if (s === 'LOJACK' || s === 'LO-JACK') return 'LJ';
    if (s === 'SMALL BLIND') return 'SB';
    if (s === 'BIG BLIND') return 'BB';
    if (s === 'UNDER THE GUN') return 'UTG';
    return null;
}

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
        [/(?:you(?:'re|\s+are)?|hero)[^.?!]{0,50}?\bin\s+the\s+small\s+blind\b/i, 'SB'],
    ];
    for (const [re, pos] of spelled) {
        if (re.test(q)) return pos;
    }
    return null;
}

const PREFLOP_OPEN_VERB_SRC = '(?:open-?raises?|opens|open-?shoves?|open-?jams?|shoves?|jams?|moves?\\s+all[- ]?in|goes?\\s+all[- ]?in)';

/** Catch impossible preflop seat-order violations (Hero vs opener/shover and explicit opener/shover vs caller). */
function impossibleLaterPositionOpen(text) {
    const q = String(text || '');
    const streetBoundaryIdx = q.search(/\b(?:flop|turn|river)\b/i);
    const preflopText = streetBoundaryIdx !== -1 ? q.slice(0, streetBoundaryIdx) : q;

    // (1) Hero seated earlier than an explicit preflop opener or open-shover.
    const heroPos = detectHeroPreflopSeat(q);
    const openerReSingle = new RegExp(`\\b(${SPELLED_OR_ABBREV_POS_TOKEN})\\s+${PREFLOP_OPEN_VERB_SRC}\\b`, 'gi');
    if (heroPos) {
        let opener;
        while ((opener = openerReSingle.exec(preflopText)) !== null) {
            const openerPos = normalizePreflopSeat(opener[1]);
            if (!openerPos || PREFLOP_ORDER[openerPos] <= PREFLOP_ORDER[heroPos]) continue;
            const beforeOpener = preflopText.slice(0, opener.index);
            const isExplicitOpen = /\bopen(?:s|-?raises?|-?shoves?|-?jams?)\b/i.test(opener[0]);
            // A later position can act after hero only when the text says hero had
            // already entered the pot (e.g. opened/limped/called) and is now facing a 3-bet/shove.
            const heroAlreadyActedBefore =
                /\b(?:hero|you)\s+(?:opens?|opened|open-?raises?|raises?|raised|limps?|limped|calls?|called|flats?|flatted|3-?bets?|4-?bets?)\b/i.test(beforeOpener)
                || new RegExp(`\\b${escapeRegex(heroPos)}\\s+(?:opens?|opened|open-?raises?|raises?|raised|limps?|limped|calls?|called|flats?|flatted)\\b`, 'i').test(beforeOpener);
            const heroFacingThreeBet = /(?:hero|you)\s+(?:opens?|raises?|limps?|calls?).*?\b(?:3-?bets?|squeezes?)\b/i.test(preflopText);
            if (isExplicitOpen) {
                if (!heroFacingThreeBet) {
                    return `${openerPos} cannot open before ${heroPos} acts`;
                }
            } else if (!heroAlreadyActedBefore && !heroFacingThreeBet) {
                return `${openerPos} cannot open-shove before ${heroPos} acts`;
            }
        }
    }

    // (2) Explicit opener/shover-vs-caller seat-order violation even without Hero named:
    // e.g. "BTN opens ... CO calls", "CO opens ... HJ calls", "SB shoves ... BTN calls".
    const openerRe = new RegExp(`\\b(${SPELLED_OR_ABBREV_POS_TOKEN})\\s+${PREFLOP_OPEN_VERB_SRC}\\b`, 'gi');
    const callerRe = new RegExp(`\\b(${SPELLED_OR_ABBREV_POS_TOKEN})\\s+(?:calls?|flats?|cold-?calls?)\\b`, 'gi');
    let openMatch;
    while ((openMatch = openerRe.exec(preflopText)) !== null) {
        const openerPos = normalizePreflopSeat(openMatch[1]);
        const openerRank = openerPos ? PREFLOP_ORDER[openerPos] : undefined;
        if (openerRank === undefined) continue;
        const beforeOpener = preflopText.slice(0, openMatch.index);
        const isExplicitOpen = /\bopen(?:s|-?raises?|-?shoves?|-?jams?)\b/i.test(openMatch[0]);
        const tail = preflopText.slice(openMatch.index + openMatch[0].length, openMatch.index + openMatch[0].length + 180);
        callerRe.lastIndex = 0;
        let callMatch;
        while ((callMatch = callerRe.exec(tail)) !== null) {
            const callerPos = normalizePreflopSeat(callMatch[1]);
            const callerRank = callerPos ? PREFLOP_ORDER[callerPos] : undefined;
            if (callerRank !== undefined && callerRank < openerRank) {
                // If callerPos already opened/limped before a non-open shove (e.g. "BTN opens, SB shoves, BTN calls"), it's a valid 3-bet shove call.
                const callerActedBefore = !isExplicitOpen
                    && new RegExp(`\\b${escapeRegex(callerPos)}\\s+(?:opens?|opened|open-?raises?|raises?|raised|limps?|limped|calls?|called|flats?|flatted)\\b`, 'i').test(beforeOpener);
                if (!callerActedBefore) {
                    return `${callerPos} cannot call after ${openerPos} opens`;
                }
            }
        }
    }

    return null;
}

const SMALL_NUMBER_WORDS = Object.freeze({
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
    eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
    thirty: 30, forty: 40, fifty: 50,
});
const SMALL_NUM_SRC = '(?:\\d+|(?:twenty|thirty|forty)[-\\s](?:one|two|three|four|five|six|seven|eight|nine)|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty)';

function parseSmallCount(raw) {
    if (!raw) return null;
    const cleaned = String(raw).trim().toLowerCase();
    if (/^\d+$/.test(cleaned)) {
        const n = Number.parseInt(cleaned, 10);
        return Number.isFinite(n) && n > 0 ? n : null;
    }
    if (SMALL_NUMBER_WORDS[cleaned] !== undefined) return SMALL_NUMBER_WORDS[cleaned];
    const parts = cleaned.split(/[-\s]+/);
    if (parts.length === 2 && SMALL_NUMBER_WORDS[parts[0]] && SMALL_NUMBER_WORDS[parts[1]]) {
        return SMALL_NUMBER_WORDS[parts[0]] + SMALL_NUMBER_WORDS[parts[1]];
    }
    return null;
}

function findSatelliteImpossibleSeatCount(text) {
    const q = String(text || '');
    if (!/\bsatellite\b/i.test(q)) return null;
    const remMatch = q.match(new RegExp(`\\b(${SMALL_NUM_SRC})\\s+players?\\s+(?:remain(?:ing)?|left)\\b`, 'i'))
        || q.match(new RegExp(`\\b(${SMALL_NUM_SRC})\\s+(?:remain(?:ing)?|left)\\s+in\\s+(?:a|the|this)\\s+satellite\\b`, 'i'))
        || q.match(new RegExp(`\\b(?:down\\s+to|only)\\s+(${SMALL_NUM_SRC})\\s+players?\\b`, 'i'));
    const seatsMatch = q.match(new RegExp(`\\b(?:awarding|awards?|paying|pays?|giving|for)\\s+(?:the\\s+top\\s+)?(${SMALL_NUM_SRC})\\s+(?:identical\\s+|equal\\s+|main\\s+event\\s+|WSOP\\s+|tournament\\s+|entry\\s+|guaranteed\\s+)?(?:seats?|tickets?|packages?|entries|spots?)\\b`, 'i'))
        || q.match(new RegExp(`\\b(${SMALL_NUM_SRC})\\s+(?:identical\\s+|equal\\s+)?(?:seats?|tickets?|packages?)\\s+(?:awarded|paid|up\\s+for\\s+grabs|available|guaranteed)\\b`, 'i'))
        || q.match(new RegExp(`\\btop\\s+(${SMALL_NUM_SRC})\\s+(?:win|get|receive|earn)\\s+(?:a\\s+|an\\s+|identical\\s+)?(?:seat|ticket|package|entry)\\b`, 'i'));
    if (!remMatch || !seatsMatch) return null;
    const remainingPlayers = parseSmallCount(remMatch[1]);
    const seatsAwarded = parseSmallCount(seatsMatch[1]);
    if (remainingPlayers && seatsAwarded && remainingPlayers <= seatsAwarded) {
        return { remainingPlayers, seatsAwarded };
    }
    return null;
}

/** Detect impossible postflop seat-order sequences (SB acting after BTN checks; BB leading before SB acts without SB checking). */
function findImpossiblePostflopSeatOrder(text) {
    const q = String(text || '');
    const streetMarkerRe = /\b(?:flop|turn|river)\b/gi;
    const markers = [];
    let sm;
    while ((sm = streetMarkerRe.exec(q)) !== null) {
        markers.push({ street: sm[0].toLowerCase(), index: sm.index });
    }
    if (markers.length === 0) return null;

    // 1. SB acting after BTN checks on the same postflop street (e.g. "BTN checks river and SB bets")
    const postflopSlice = q.slice(markers[0].index);
    const btnCheckRe = /\b(?:BTN|Button)\s+checks?(?:\s+(?:back|behind|the\s+(?:flop|turn|river)|flop|turn|river))?\b/gi;
    let bm;
    while ((bm = btnCheckRe.exec(postflopSlice)) !== null) {
        const beforeCheck = postflopSlice.slice(Math.max(0, bm.index - 25), bm.index);
        if (/\bchecks?\s+to\s+(?:the\s+)?$/i.test(beforeCheck)) continue;
        let afterCheck = postflopSlice.slice(bm.index + bm[0].length, bm.index + bm[0].length + 140);
        // Stop at the start of the next street so "BTN checks turn. River 9d, SB bets" is valid.
        const nextStreetIdx = afterCheck.search(/\b(?:flop|turn|river)\b/i);
        if (nextStreetIdx !== -1) afterCheck = afterCheck.slice(0, nextStreetIdx);
        if (/\b(?:SB|Small\s+Blind)\s+(?:bets?|leads?|donks?|donk-?bets?|checks?|shoves?|jams?|raises?|fires?|barrels?|probes?|overbets?|moves?\s+all[- ]?in|goes?\s+all[- ]?in)\b/i.test(afterCheck)) {
            return 'SB acts first postflop and cannot act after BTN checks on the same street';
        }
    }

    // 2. BB leads/bets before SB acts on flop/turn/river without SB checking first (non-heads-up only; in HU BB acts first postflop)
    const isHeadsUp = /\b(?:heads[- ]?up|2[- ]?handed|two[- ]?handed|HU)\b/i.test(q);
    if (!isHeadsUp) {
        const preflopPart = q.slice(0, markers[0].index);
        const sbFoldedPreflop = /\b(?:SB|Small\s+Blind)\s+folds?\b/i.test(preflopPart);
        const sbEnteredPreflop = !sbFoldedPreflop && (
            /\b(?:SB|Small\s+Blind)\s+(?:opens?|open-?raises?|raises?|limps?|completes?|calls?|flats?|3-?bets?|4-?bets?|defends?|holds?)\b/i.test(preflopPart)
            || /\b(?:you(?:'re|\s+are)?|hero)\b[^.?!]{0,40}?\bin\s+(?:the\s+)?(?:SB|Small\s+Blind)\b/i.test(preflopPart)
        );
        const bbLeadRe = /\b(?:BB|Big\s+Blind)\s+(?:leads?(?:\s+out)?|bets?|donks?|donk-?bets?|c-?bets?|probes?|fires?|barrels?|overbets?|shoves?|jams?)\b/i;
        const sbActedBeforeRe = /\b(?:SB|Small\s+Blind)\s+(?:checks?|checked|bets?|bet|leads?|led|donks?|shoves?|jams?|acts?|folds?|folded)\b|\bchecks?\s+(?:around\s+)?to\s+(?:the\s+)?(?:BB|Big\s+Blind)\b|\baction\s+checks?\s+to\s+(?:the\s+)?(?:BB|Big\s+Blind)\b/i;

        for (let i = 0; i < markers.length; i += 1) {
            const start = markers[i].index;
            const end = i + 1 < markers.length ? markers[i + 1].index : q.length;
            const seg = q.slice(start, end);
            const bbLeadMatch = bbLeadRe.exec(seg);
            if (!bbLeadMatch) continue;
            const beforeBbLead = seg.slice(0, bbLeadMatch.index);
            if (sbActedBeforeRe.test(beforeBbLead)) continue;
            const afterBbLead = seg.slice(bbLeadMatch.index + bbLeadMatch[0].length);
            const sbActsOnStreetAfter = /\b(?:SB|Small\s+Blind)\s+(?:calls?|folds?|raises?|shoves?|jams?|faces?|is\s+to\s+act|acts?)\b|\b(?:on\s+(?:you|hero)\s+in\s+(?:the\s+)?(?:SB|Small\s+Blind)|into\s+(?:the\s+)?(?:SB|Small\s+Blind)|facing\s+BB)\b/i.test(afterBbLead)
                || /\b(?:SB|Small\s+Blind)\b/i.test(afterBbLead);
            if (sbActsOnStreetAfter || sbEnteredPreflop) {
                return `BB cannot lead/bet on the ${markers[i].street} before SB acts without SB checking first`;
            }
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

// CHECK 1: STRUCTURE
function checkStructure(q) {
    const errors = [];
    if (!q.question || typeof q.question !== 'string' || q.question.trim().length < 20)
        errors.push('STRUCT-01: Question text missing or too short');
    const optionCountOk = optionCountInRange(q.options);
    if (!optionCountOk)
        errors.push(`STRUCT-02: Must have ${MIN_OPTION_COUNT} to ${MAX_OPTION_COUNT} options (got ${q.options?.length || 0})`);
    else {
        q.options.forEach((opt, i) => {
            if (!opt || typeof opt !== 'string' || opt.trim().length < 3)
                errors.push(`STRUCT-03: Option ${i} is empty or too short`);
        });
        const normalized = q.options.map(o => o.toLowerCase().trim());
        if (new Set(normalized).size !== normalized.length)
            errors.push('STRUCT-04: Duplicate options detected');
    }
    const maxIndex = optionCountOk ? q.options.length - 1 : MAX_OPTION_COUNT - 1;
    if (typeof q.correct_index !== 'number' || !Number.isInteger(q.correct_index) || q.correct_index < 0 || q.correct_index > maxIndex)
        errors.push(`STRUCT-05: Invalid correct_index: ${q.correct_index} (must be 0-${maxIndex})`);
    if (!q.explanation || typeof q.explanation !== 'string' || q.explanation.trim().length < 30)
        errors.push('STRUCT-06: Explanation missing or too short');
    if (!q.category || typeof q.category !== 'string')
        errors.push('STRUCT-07: Category missing');
    return errors;
}

// CHECK 2: SYNC CHECK — Answer ↔ Explanation alignment
function checkSync(q) {
    const errors = [];
    if (!q.options || !q.explanation || typeof q.correct_index !== 'number') return errors;
    const correctOption = q.options[q.correct_index];
    if (!correctOption) return ['SYNC-01: correct_index points to non-existent option'];
    const explanation = q.explanation.toLowerCase();
    const correctAction = correctOption.toLowerCase().split(/[\s,--]+/)[0];
    const actionWords = ['fold', 'call', 'raise', 'shove', 'check', 'bet', 'limp', 'yes', 'no'];
    if (actionWords.includes(correctAction)) {
        const wrongOptions = q.options.filter((_, i) => i !== q.correct_index);
        for (const wrongOpt of wrongOptions) {
            const wrongAction = wrongOpt.toLowerCase().split(/[\s,--]+/)[0];
            if (actionWords.includes(wrongAction) && wrongAction !== correctAction) {
                const correctCount = (explanation.match(new RegExp(`\\b${escapeRegex(correctAction)}\\b`, 'gi')) || []).length;
                const wrongCount = (explanation.match(new RegExp(`\\b${escapeRegex(wrongAction)}\\b`, 'gi')) || []).length;
                if (wrongCount > correctCount + 2)
                    errors.push(`SYNC-02: Explanation mentions wrong action "${wrongAction}" (${wrongCount}x) more than correct "${correctAction}" (${correctCount}x)`);
            }
        }
    }
    const optionLetters = ['a', 'b', 'c', 'd'];
    const explicitMatch = explanation.match(/correct\s*(?:answer|option|play|choice)?\s*is\s*(?:option\s*)?([a-d])/i);
    if (explicitMatch) {
        const idx = optionLetters.indexOf(explicitMatch[1].toLowerCase());
        if (idx !== -1 && idx !== q.correct_index)
            errors.push(`SYNC-03: Explanation says correct answer is ${explicitMatch[1].toUpperCase()} but correct_index=${q.correct_index}`);
    }
    // SYNC-04 — "Option X is correct" phrasing (was missing from this copy).
    const optionIsCorrect = explanation.match(/option\s*([a-d])\s*(?:is\s*(?:the\s*)?correct|is\s*right)/i);
    if (optionIsCorrect) {
        const idx = optionLetters.indexOf(optionIsCorrect[1].toLowerCase());
        if (idx !== -1 && idx !== q.correct_index)
            errors.push(`SYNC-04: Explanation states "Option ${optionIsCorrect[1].toUpperCase()} is correct" but correct_index=${q.correct_index}`);
    }
    return errors;
}

// CHECK 3: MATH — Outs, pot odds, MDF, equity, deterministic hand-truth
export function checkMath(q, truthResult = null) {
    const errors = [];
    const fullText = `${q.question} ${q.explanation || ''}`;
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
            if (claimed !== pattern.expected)
                errors.push(`MATH-01: ${pattern.name} claimed ${claimed} outs but should be ${pattern.expected}`);
        }
    }
    const stackShoveMatch = fullText.match(/(\d+)\s*BB\s*effective.*?shoves?\s*(?:for\s*)?(\d+)\s*BB/i);
    if (stackShoveMatch) {
        const effective = parseInt(stackShoveMatch[1]);
        const shoveSize = parseInt(stackShoveMatch[2]);
        if (shoveSize > effective)
            errors.push(`MATH-02: Shove size (${shoveSize}BB) exceeds effective stack (${effective}BB)`);
    }
    // MATH-03: pot odds sanity (ported — was missing from this copy).
    const potOddsMatch = fullText.match(/getting\s*(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)\s*(?:pot\s*)?odds/i);
    if (potOddsMatch && stackShoveMatch) {
        const denom = parseFloat(potOddsMatch[2]);
        if (denom > 0) {
            const claimedRatio = parseFloat(potOddsMatch[1]) / denom;
            const shoveAmt = parseInt(stackShoveMatch[2]);
            const pot = shoveAmt + 1;              // shove + our blind
            const callAmt = Math.max(1, shoveAmt - 1);
            const actualRatio = pot / callAmt;
            if (actualRatio > 0 && Math.abs(claimedRatio - actualRatio) / actualRatio > 0.3)
                errors.push(`MATH-03: Claimed ${potOddsMatch[1]}:${potOddsMatch[2]} odds (${claimedRatio.toFixed(1)}:1) but scenario gives ~${actualRatio.toFixed(1)}:1`);
        }
    }

    // MATH-04: MDF vs bet size.
    // Only cross-check when the text contains exactly ONE distinct bet-size
    // percentage. A question that walks through several streets ("bet 50% pot
    // on the flop, 75% pot on the turn... MDF is 57%") used to be validated
    // against whichever size appeared first, rejecting correct questions and
    // passing wrong ones.
    const mdfMatch = fullText.match(/MDF.*?(\d+)%/i);
    if (mdfMatch) {
        const claimedMdf = parseInt(mdfMatch[1]);
        const potPctMatches = fullText.match(/(\d+)\s*%\s*(?:of\s*(?:the\s*)?)?pot/gi) || [];
        const distinctSizes = new Set(
            potPctMatches
                .map(m => parseInt(m.match(/(\d+)/)?.[1] || '', 10))
                .filter(n => Number.isFinite(n))
        );
        const potSizedBet = /pot[- ]?size[d]?\s*bet/i.test(fullText);
        if (potSizedBet) distinctSizes.add(100);

        if (distinctSizes.size === 1) {
            const betPct = [...distinctSizes][0];
            const expectedMdf = Math.round((1 / (1 + betPct / 100)) * 100);
            if (Math.abs(claimedMdf - expectedMdf) > 5)
                errors.push(`MATH-04: MDF claimed ${claimedMdf}% but for ${betPct}% pot bet, MDF should be ~${expectedMdf}%`);
        }
    }

    // MATH-05: impossible equity percentages (ported).
    const equityMatches = fullText.match(/(\d+(?:\.\d+)?)\s*%\s*equity/gi) || [];
    for (const m of equityMatches) {
        const pct = parseFloat(m);
        if (Number.isFinite(pct) && (pct > 100 || pct < 0))
            errors.push(`MATH-05: Impossible equity percentage: ${pct}%`);
    }

    // MATH-06: Deterministic hand-strength, draw/outs, and board-texture verification
    const handTruthResult = truthResult || evaluatePokerQuestionTruth(q);
    for (const defect of handTruthResult.defects) {
        if (MATH_06_DEFECT_RE.test(defect)) {
            errors.push(`MATH-06: ${defect}`);
        }
    }

    return errors;
}

// CHECK 4: LOGIC — Impossible options
export function checkLogic(q, truthResult = null) {
    const errors = [];
    const isAllInSituation = /\b(shoves?\s*(all[- ]?in)?|all[- ]?in|jams?)\b/i.test(q.question);
    if (isAllInSituation) {
        const hasEqualEffective = /(\d+)\s*BB\s*effective/i.test(q.question);
        const hasRaiseOption = q.options?.some(o => /^raise/i.test(o.trim()));
        if (hasRaiseOption && hasEqualEffective) {
            const stackMentions = q.question.match(/(\d+)\s*BB/gi) || [];
            const uniqueStacks = new Set(stackMentions.map(s => parseInt(s)));
            if (uniqueStacks.size <= 2)
                errors.push('LOGIC-01: "Raise" option when facing all-in with equal effective stacks');
        }
    }
    const isRiver = /river|final\s*board|complete\s*board|5th\s*street/i.test(q.question);
    if (isRiver) {
        const hasDrawImproveOption = q.options?.some(o =>
            /\b(draw\s*to|need.*outs|improve.*hand|chase|still\s*draw)\b/i.test(o)
        );
        if (hasDrawImproveOption)
            errors.push('LOGIC-02: Drawing/improving mentioned on the river - no more cards to come');
    }

    const fullText = `${q.question} ${q.explanation || ''}`;
    const correctOption = (q.options?.[q.correct_index] || '').toLowerCase();

    // LOGIC-03: folding while the text says the odds are favorable (ported).
    if (correctOption.startsWith('fold') && /getting.*?odds.*?favorable/i.test(fullText))
        errors.push('LOGIC-03: Correct answer is Fold but question states odds are favorable');

    // LOGIC-04: MP does not exist 5-handed (ported).
    if (/5[- ]?handed/i.test(q.question) && /\bMP\b/.test(q.question))
        errors.push('LOGIC-04: MP position referenced in 5-handed game (positions are UTG/CO/BTN/SB/BB)');

    // LOGIC-05: open-shove recommended at a deep stack (ported).
    const stackMatch = fullText.match(/(\d+)\s*BB\s*(?:effective|stack)/i);
    if (stackMatch) {
        const stack = parseInt(stackMatch[1]);
        if (stack > 30 && correctOption.includes('shove') && /open/i.test(correctOption))
            errors.push(`LOGIC-05: Open-shoving recommended at ${stack}BB - too deep for open-shove (typically <20BB)`);
    }

    // LOGIC-06: satellite survival beats chip accumulation + impossible remaining <= seats sanity check
    if (/satellite/i.test(q.question)) {
        const badSatCount = findSatelliteImpossibleSeatCount(q.question);
        if (badSatCount) {
            errors.push(
                `LOGIC-06: Impossible satellite scenario - ${badSatCount.remainingPlayers} players remain for ${badSatCount.seatsAwarded} seats (all remaining players already won a seat)`
            );
        }
        if (correctOption.includes('shove') || correctOption.includes('all-in')) {
            const shortStacksPresent = /short\s*stack|(\d)\s*BB.*?blind/i.test(q.question);
            const playerIsSafe = /safe|covered|3rd|2nd|chip\s*lead/i.test(q.question);
            if (shortStacksPresent && playerIsSafe)
                errors.push('LOGIC-06: Aggressive play recommended in satellite when player is safe and short stacks present - survival > chip accumulation');
        }
    }

    // --- LOGIC-07 — BB ANTE RULE: Tournament antes must equal 1BB ---
    //
    // SCOPE (ported from scripts/trivia-qa-validator.js — this copy applied the
    // rule to EVERY category). The big-blind ante is a modern STRATEGY
    // convention; it only became standard around 2018. Applied to fact
    // categories the rule rejected historically ACCURATE questions — "at the
    // 2006 WSOP Main Event with blinds 2,000/4,000 and a 500 ante" is correct
    // for its era, and the generator prompts explicitly ask
    // famous_hands/tournament_facts for event+year specificity. It now runs
    // only for strategy categories, and is skipped entirely when the text is
    // anchored to a pre-2018 year.
    //
    // ANCHORING: the blinds pattern is anchored to the word "blinds". The old
    // bare /(\d[\d,]*)\/(\d[\d,]*)/ matched any fraction in the text — "1/2 of
    // the pot", "finished 2/3" — and paired it with an unrelated ante figure.
    if (STRATEGY_CATEGORIES.includes(q.category) && !/\b(19\d\d|200\d|201[0-7])\b/.test(fullText)) {
        const BLINDS_RE = /blinds?\s*(?:are|of|at|:)?\s*(\d[\d,]*)\s*\/\s*(\d[\d,]*)/i;
        const blindsAnteMatch = fullText.match(
            /blinds?\s*(?:are|of|at|:)?\s*(\d[\d,]*)\s*\/\s*(\d[\d,]*)[^.]{0,80}?(\d[\d,]*)\s*ante/i
        );
        if (blindsAnteMatch) {
            const bb = parseInt(blindsAnteMatch[2].replace(/,/g, ''));
            const ante = parseInt(blindsAnteMatch[3].replace(/,/g, ''));
            if (ante > 0 && bb > 0 && ante !== bb) {
                errors.push(`LOGIC-07: Non-BB ante (blinds ${blindsAnteMatch[1]}/${blindsAnteMatch[2]}, ante ${ante}). Must use BB ante (ante = ${bb})`);
            }
        } else {
            const blindsOnly = fullText.match(BLINDS_RE);
            const anteOnly = fullText.match(/(\d[\d,]*)\s*ante\b/i) || fullText.match(/\bante\s+(?:of\s+)?(\d[\d,]*)/i);
            if (blindsOnly && anteOnly) {
                const bb2 = parseInt(blindsOnly[2].replace(/,/g, ''));
                const ante2 = parseInt(anteOnly[1].replace(/,/g, ''));
                if (ante2 > 0 && bb2 > 0 && ante2 !== bb2) {
                    errors.push(`LOGIC-07: Non-BB ante (BB=${bb2}, ante=${ante2}). Must use BB ante`);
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
    {
        const postflopSeatOrderError = findImpossiblePostflopSeatOrder(qText);
        if (postflopSeatOrderError) {
            errors.push(`LOGIC-12: Impossible postflop action - ${postflopSeatOrderError}`);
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
        const isDeterministicMath = /\b(?:mdf|minimum\s+defen[cs]e\s+frequency|pot\s+odds|break[\s-]?even|equity\s+(?:needed|required|to\s+call)|required\s+equity|fold\s+equity\s+needed|alpha|outs)\b/i.test(qText);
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

// CHECK 5: QUALITY — Scenario depth
function checkQuality(q) {
    const errors = [];
    if (STRATEGY_CATEGORIES.includes(q.category)) {
        if (!/\d+\s*BB/i.test(q.question))
            errors.push('QUAL-01: Strategy question missing stack size (BB)');
        const qLower = q.question.toLowerCase();
        const hasAbbrev = VALID_POSITIONS.some(pos => new RegExp(`\\b${pos}\\b`, 'i').test(q.question));
        const hasSpelled = SPELLED_OUT_POSITIONS.some(pos => qLower.includes(pos));
        if (!hasAbbrev && !hasSpelled && !/position/i.test(q.question))
            errors.push('QUAL-02: Strategy question missing position context');
        // Must name specific hole cards. See hasHoleCards() — the old inline
        // regex was case-insensitive and matched "th" in "the", so this rule
        // never rejected anything.
        if (!hasHoleCards(q.question))
            errors.push('QUAL-03: Strategy question missing specific hole cards');

        // QUAL-07: Closing question mark & proper poker grammar ("on the Button", never "in BTN")
        if (typeof q.question === 'string' && !q.question.includes('?'))
            errors.push('QUAL-07: Strategy question missing closing question mark (?)');
        if (/\bin\s+(?:the\s+)?BTN\b/i.test(`${q.question || ''} ${q.explanation || ''}`))
            errors.push('QUAL-07: Bad poker grammar "in BTN" / "in the BTN" - must use "on the Button"');
    }
    if (q.explanation && q.explanation.length < 80)
        errors.push('QUAL-04: Explanation too brief');

    // QUAL-05: definition-only questions must be scenario-based (ported).
    if (q.question && /^what\s+(is|does|are)\s+/i.test(q.question)
        && !/scenario|situation|hand|board|stack/i.test(q.question))
        errors.push('QUAL-05: Definition-only question detected - must be scenario-based');

    if (q.options) {
        const fillerPatterns = [
            /doesn't matter/i,
            /it'?s just luck/i,
            // Word-boundary form of the script's /random/i so legitimate GTO
            // language ("randomize between call and fold", "played randomly")
            // is not rejected as filler.
            /\brandom\b/i,
            /who cares/i,
            /always fold/i,
            /none of the above/i,
        ];
        q.options.forEach((opt, i) => {
            for (const p of fillerPatterns)
                if (p.test(opt)) errors.push(`QUAL-06: Option ${i} looks like filler: "${String(opt).substring(0, 40)}"`);
        });
    }

    // QUAL-08: Severe answer-length giveaway — invoke hasSevereLengthGiveaway
    // and reject extreme length tells where the correct option is both flagged
    // (> 55 chars & > 2.0x avg distractor) AND clearly stands apart from all
    // distractors (ratio >= 2.25x avg OR >= 2.0x the longest distractor).
    if (hasSevereLengthGiveaway(q)) {
        const giveaway = analyzeAnswerLengthGiveaway(q);
        const trimmedOpts = q.options.map((o) => String(o || '').trim());
        const distractorLens = trimmedOpts.filter((_, i) => i !== q.correct_index).map((o) => o.length);
        const maxDistractorLen = distractorLens.length > 0 ? Math.max(...distractorLens) : 0;
        if (giveaway.ratio >= 2.25 || (maxDistractorLen > 0 && giveaway.correctLength >= 2.0 * maxDistractorLen)) {
            errors.push(
                `QUAL-08: Severe answer-length giveaway (correct option ${giveaway.correctLength} chars is ${giveaway.ratio.toFixed(2)}x avg distractor ${giveaway.avgDistractorLength.toFixed(1)} chars)`
            );
        }
    }
    return errors;
}

/**
 * Normalized question text for cross-batch duplicate detection.
 * Lowercase, punctuation stripped, whitespace collapsed.
 * @param {string} text
 * @returns {string}
 */
export function normalizeQuestionText(text) {
    if (!text || typeof text !== 'string') return '';
    return text
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

// MASTER VALIDATOR
export function validateQuestion(q) {
    const truthResult = evaluatePokerQuestionTruth(q);
    const allErrors = [
        ...checkStructure(q),
        ...checkSync(q),
        ...checkMath(q, truthResult),
        ...checkLogic(q, truthResult),
        ...checkQuality(q),
    ];
    return { valid: allErrors.length === 0, errors: allErrors, question: q };
}

export {
    evaluatePokerQuestionTruth,
    hasSevereLengthGiveaway,
    analyzeAnswerLengthGiveaway,
};

/**
 * Validate a batch, additionally rejecting duplicates.
 *
 * @param {object[]} questions
 * @param {object} [opts]
 * @param {Set<string>} [opts.existingTexts] - normalized texts already in the
 *        pool. Pass this from generation endpoints so re-runs stop inflating
 *        a category with paraphrased near-duplicates that still count toward
 *        the depth target the 60-day guarantee depends on.
 * @returns {{valid: object[], rejected: Array<{valid:boolean,errors:string[],question:object}>}}
 */
export function validateBatch(questions, opts = {}) {
    const valid = [];
    const rejected = [];
    const existing = opts.existingTexts instanceof Set ? opts.existingTexts : null;
    const seenInBatch = new Set();

    for (const q of Array.isArray(questions) ? questions : []) {
        const result = validateQuestion(q);
        if (!result.valid) { rejected.push(result); continue; }

        const norm = normalizeQuestionText(q?.question);
        if (norm && seenInBatch.has(norm)) {
            rejected.push({ valid: false, errors: ['DUP-01: Duplicate question inside this batch'], question: q });
            continue;
        }
        if (norm && existing?.has(norm)) {
            rejected.push({ valid: false, errors: ['DUP-02: Question already exists in the pool'], question: q });
            continue;
        }
        if (norm) seenInBatch.add(norm);
        valid.push(q);
    }
    return { valid, rejected };
}
