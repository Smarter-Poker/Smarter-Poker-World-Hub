/**
 * Title Case Utility for Trivia System
 * Capitalizes the first letter of every word while preserving poker acronyms
 */

// Poker/Gaming & Technical acronyms to preserve in UPPERCASE
const ACRONYMS = new Set([
    'TDA', 'WSOP', 'WPT', 'EPT', 'PCA', 'LAPT', 'NAPT',
    'GTO', 'ICM', 'EV', 'SPR', 'HUD', 'MTT', 'SNG',
    'PLO', 'PLO4', 'PLO5', 'PLO8', 'NLH', 'NLHE', 'LHE', 'PL', 'NL', 'FL',
    'BB', 'SB', 'BTN', 'CO', 'HJ', 'LJ', 'UTG', 'MP', 'LP', 'EP', 'IP', 'OOP',
    'VPIP', 'PFR', 'AF', '3BET', 'ATC',
    'LAG', 'TAG', 'ABC', 'AI', 'AKA', 'APT', 'BRM', 'DON', 'FPS',
    'HH', 'HSP', 'ITM', 'LATB', 'MDF', 'NFD', 'OESD', 'OMC', 'OTB', 'PAD',
    'POF', 'PIO', 'RIO', 'ROI', 'RNG', 'SRP', 'TNT', 'TOC', 'WA', 'WB',
    'API', 'URL', 'ID', 'UUID', 'CT', 'UTC', 'VIP', 'ELO', 'MFA', 'SMS', 'PWA',
    'USA', 'US', 'UK', 'TV', 'UIGEA', 'DOJ', 'IRS', 'LV', 'LA', 'NYC'
]);

// Canonical mixed-case poker brands & proper terms preserved regardless of input casing
export const POKER_BRAND_CASING = Object.freeze({
    pokerstars: 'PokerStars',
    ultimatebet: 'UltimateBet',
    partypoker: 'PartyPoker',
    ggpoker: 'GGPoker',
    fulltilt: 'FullTilt',
    fulltiltpoker: 'FullTiltPoker',
    '888poker': '888poker',
    pokergo: 'PokerGO',
    clubwpt: 'ClubWPT',
    'smarter.poker': 'Smarter.Poker',
    pokernews: 'PokerNews',
    betmgm: 'BetMGM',
    cbet: 'CBet',
});

function matchCanonicalPokerTerm(token) {
    if (!token) return null;
    const lower = token.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(POKER_BRAND_CASING, lower)) {
        return POKER_BRAND_CASING[lower];
    }
    const upper = token.toUpperCase();
    if (ACRONYMS.has(upper)) {
        return upper;
    }
    const possessive = token.match(/^(.+?)((?:['’]s))$/i);
    if (possessive) {
        const [, base, suffix] = possessive;
        const baseLower = base.toLowerCase();
        if (Object.prototype.hasOwnProperty.call(POKER_BRAND_CASING, baseLower)) {
            return POKER_BRAND_CASING[baseLower] + suffix.toLowerCase();
        }
        const baseUpper = base.toUpperCase();
        if (ACRONYMS.has(baseUpper)) {
            return baseUpper + suffix.toLowerCase();
        }
    }
    return null;
}

// ═══════════════════════════════════════════════════════════════════════════
// POKER CARD NOTATION DETECTION
// ═══════════════════════════════════════════════════════════════════════════
// The previous single pattern was case-INSENSITIVE and its rank/suit classes
// overlapped ordinary English letters, so plain words matched and were mangled
// on screen: 'that' -> 'ThAT', 'jack' -> 'JAcK', 'ask' -> 'AsK',
// 'task' -> 'TAsK', 'taco' -> 'TAco', 'at' -> 'AT', 'aha' -> 'AhA'.
// These strings appear constantly in question and option text (including the
// name "Jack" in poker-history questions), so answers rendered garbled.
//
// A token is only treated as card notation when it is UNAMBIGUOUS:
//   1. it contains an explicit suit glyph (♥ ♦ ♣ ♠), or
//   2. it is already written in canonical card casing in the SOURCE — i.e.
//      uppercase ranks with lowercase letter suits (Qh, AsKd, T9s) or a
//      pure rank pair with the s/o suffix (AKs, T9o, 72).
// A fully-lowercase alphabetic word can never match.

// Suited/offsuit shorthand: AK, AKs, T9o, 72o — ranks MUST be uppercase.
const CARD_SHORTHAND = /^[AKQJT2-9]{2,3}[so]?$/;

// Explicit cards with letter suits: Qh, AsKd, T9s2c — ranks uppercase,
// suits lowercase, and at least one rank+suit pair present.
const CARD_LETTER_SUITS = /^(?:[AKQJT2-9][hdcs]){1,5}$/;

// Anything containing a real suit glyph is unambiguous regardless of casing.
const SUIT_GLYPH = /[♥♦♣♠]/;
const CARD_GLYPH_NOTATION = /^(?:[AKQJTakqjt2-9][hdcsHDCS♥♦♣♠]?){1,5}[so]?$/;

/**
 * Is this token poker card notation (as opposed to an English word)?
 * Tested against the ORIGINAL token — casing is part of the signal.
 * @param {string} token
 * @returns {boolean}
 */
export function isCardNotation(token) {
    if (!token || typeof token !== 'string') return false;
    if (SUIT_GLYPH.test(token)) return CARD_GLYPH_NOTATION.test(token);
    if (CARD_LETTER_SUITS.test(token)) return true;
    // Pure-rank shorthand must contain at least one letter rank OR be a
    // two-digit hand like '72o'; bare numbers ('72', '2026') are not cards.
    if (CARD_SHORTHAND.test(token)) return /[AKQJT]/.test(token) || /[so]$/.test(token);
    return false;
}

/**
 * Convert text to Title Case (first letter of each word capitalized)
 * Preserves poker acronyms in uppercase
 * @param {string} text - The text to convert
 * @param {boolean} strict - If true, capitalizes EVERY word. If false, keeps small words lowercase (default: true for trivia)
 * @returns {string} - Title cased text with preserved acronyms
 */
export function toTitleCase(text, strict = true) {
    if (!text || typeof text !== 'string') return text || '';

    // Small words to keep lowercase (only used when strict = false)
    const smallWords = ['a', 'an', 'the', 'and', 'but', 'or', 'for', 'nor', 'on', 'at', 'to', 'by', 'of', 'in', 'is'];

    return text
        .split(/([\s/]+)/u)
        .map((word, index) => {
            if (!word || /^[\s/]+$/u.test(word)) return word;

            // Check canonical poker brands and acronyms first (e.g., PokerStars, UltimateBet, 888poker, Smarter.Poker, WSOP, GTO)
            const canonicalWord = matchCanonicalPokerTerm(word);
            if (canonicalWord) {
                return canonicalWord;
            }

            // Card notation is checked on the RAW token first. The
            // punctuation-stripping below treats a leading digit as
            // punctuation, which used to shred numeric-rank hands
            // ('9c9d' -> '9C9d', '72o' -> '72O').
            if (isCardNotation(word)) {
                return SUIT_GLYPH.test(word)
                    ? word.replace(/[akqjt]/g, m => m.toUpperCase())
                    : word;
            }

            // Handle words starting/ending with punctuation (like quotes or parens)
            // Keep digits inside coreWord so alphanumeric acronyms like PLO4, PLO5, PLO8, 3BET match.
            const leadingPunct = word.match(/^[^a-zA-Z0-9]*/)?.[0] || '';
            const trailingPunct = word.match(/[^a-zA-Z0-9]*$/)?.[0] || '';
            const coreWord = word.slice(leadingPunct.length, word.length - (trailingPunct.length || 0) || undefined);

            if (!coreWord) return word;

            // Check if core word is card notation (e.g., QhJh, AKs, T9s, A♠K♦)
            if (isCardNotation(coreWord)) {
                // Glyph notation may be typed lowercase ('a♠k♦') — normalise the
                // ranks. Letter-suit and shorthand forms already required
                // uppercase ranks to match, so they pass through untouched
                // (crucially, 'AKs' keeps its lowercase suited marker).
                const fixedCards = SUIT_GLYPH.test(coreWord)
                    ? coreWord.replace(/[akqjt]/g, m => m.toUpperCase())
                    : coreWord;
                return leadingPunct + fixedCards + trailingPunct;
            }

            // Check if core word is a canonical poker brand, acronym, or big-blind stack notation (e.g., 10BB, 30BB, 2.5BB)
            const canonicalCore = matchCanonicalPokerTerm(coreWord);
            if (canonicalCore) {
                return leadingPunct + canonicalCore + trailingPunct;
            }
            const upperCore = coreWord.toUpperCase();
            if (/^\d+(?:\.\d+)?BB$/i.test(coreWord)) {
                return leadingPunct + upperCore + trailingPunct;
            }

            // Preserve brands & acronyms inside hyphenated words (e.g., TDA-governed -> TDA-Governed, PokerStars-hosted -> PokerStars-Hosted)
            if (coreWord.includes('-')) {
                const formattedParts = coreWord.split('-').map((part, partIdx) => {
                    if (!part) return part;
                    const canonicalPart = matchCanonicalPokerTerm(part);
                    if (canonicalPart) return canonicalPart;
                    if (isCardNotation(part)) {
                        return SUIT_GLYPH.test(part)
                            ? part.replace(/[akqjt]/g, m => m.toUpperCase())
                            : part;
                    }
                    if (!strict && index > 0 && partIdx > 0 && smallWords.includes(part.toLowerCase())) {
                        return part.toLowerCase();
                    }
                    return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
                });
                return leadingPunct + formattedParts.join('-') + trailingPunct;
            }

            // In strict mode or for first word, always capitalize
            if (strict || index === 0) {
                const titleCased = coreWord.charAt(0).toUpperCase() + coreWord.slice(1).toLowerCase();
                return leadingPunct + titleCased + trailingPunct;
            }

            // Keep small words lowercase (non-strict mode)
            const lowerCore = coreWord.toLowerCase();
            if (smallWords.includes(lowerCore)) {
                return leadingPunct + lowerCore + trailingPunct;
            }

            const titleCased = coreWord.charAt(0).toUpperCase() + coreWord.slice(1).toLowerCase();
            return leadingPunct + titleCased + trailingPunct;
        })
        .join('');
}

/**
 * Title case an array of options (for trivia answers)
 * @param {string[]} options - Array of answer options
 * @returns {string[]} - Title cased options
 */
export function titleCaseOptions(options) {
    if (!Array.isArray(options)) return options;
    return options.map(opt => toTitleCase(opt));
}

export default { toTitleCase, titleCaseOptions };
