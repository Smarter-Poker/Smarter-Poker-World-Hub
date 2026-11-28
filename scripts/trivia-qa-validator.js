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

// ═══════════════════════════════════════════════════════════════════════════
// CHECK 1: STRUCTURE VALIDATION
// ═══════════════════════════════════════════════════════════════════════════
function checkStructure(q) {
    const errors = [];

    if (!q.question || typeof q.question !== 'string' || q.question.trim().length < 20) {
        errors.push('STRUCT-01: Question text missing or too short (< 20 chars)');
    }

    if (!Array.isArray(q.options) || q.options.length !== 4) {
        errors.push(`STRUCT-02: Must have exactly 4 options (got ${q.options?.length || 0})`);
    } else {
        q.options.forEach((opt, i) => {
            if (!opt || typeof opt !== 'string' || opt.trim().length < 3) {
                errors.push(`STRUCT-03: Option ${i} is empty or too short`);
            }
        });

        // Check for duplicate options
        const normalized = q.options.map(o => o.toLowerCase().trim());
        const unique = new Set(normalized);
        if (unique.size !== 4) {
            errors.push('STRUCT-04: Duplicate options detected');
        }
    }

    if (typeof q.correct_index !== 'number' || q.correct_index < 0 || q.correct_index > 3) {
        errors.push(`STRUCT-05: Invalid correct_index: ${q.correct_index} (must be 0-3)`);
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
// CHECK 3: MATH VALIDATION — Pot Odds, Equity, Stack/Shove, Outs
// ═══════════════════════════════════════════════════════════════════════════
function checkMath(q) {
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
function checkLogic(q) {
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

    const duplicateCard = findDuplicateDealtCard(q.question);
    if (duplicateCard)
        errors.push(`LOGIC-08: Duplicate dealt card ${duplicateCard.toUpperCase()} appears in hero hand and/or board`);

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
        const allBarePctOptions = Array.isArray(q.options) && q.options.length === 4
            && q.options.every(opt => typeof opt === 'string' && /^\s*~?\d+(?:\.\d+)?\s*%\s*$/.test(opt));
        const hasVerifiedSolverData = Boolean(
            q.engine_metadata?.ev_data?.provenance
            || q.engine_metadata?.gto_frequencies
        );
        if (asksArbitraryFreq || (allBarePctOptions && !hasVerifiedSolverData && !isDeterministicMath)) {
            errors.push('LOGIC-15: Arbitrary exact solver frequency guesswork - strategy questions must test sound poker decisions, not unverified exact percentages');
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
    const allErrors = [
        ...checkStructure(q),
        ...checkSync(q),
        ...checkMath(q),
        ...checkLogic(q),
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
    STRATEGY_CATEGORIES,
};
