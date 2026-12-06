/**
 * Deterministic Poker Math & Formula Breakdown extractor for Trivia reveal
 * explanations, Study review cards, and public SEO quizzes.
 *
 * Parses concrete numerical pot-odds, outs/equity, SPR, MDF, and bet-sizing
 * equations already stated in a question/explanation. Never fabricates numbers
 * when a spot is qualitative (rules, history, profiles).
 */

function round1(value) {
    return Math.round(value * 10) / 10;
}

function parseNumber(raw) {
    const cleaned = String(raw || '').replace(/[,$]/g, '').trim();
    const num = Number(cleaned);
    return Number.isFinite(num) && num > 0 ? num : null;
}

/**
 * Extract a concise, verified poker-math formula breakdown if the text contains
 * an explicit numerical pot-odds, outs, SPR, or MDF calculation.
 *
 * @param {{ question?: string, explanation?: string, category?: string }} input
 * @returns {{ kind: string, label: string, formula: string, takeaway: string } | null}
 */
export function extractPokerMathBreakdown({ question = '', explanation = '', category = '' } = {}) {
    const combined = `${String(question || '')} ${String(explanation || '')}`.replace(/\s+/g, ' ').trim();
    if (!combined) return null;

    // 1. Explicit call vs pot size: e.g., "call $50 into a $100 pot", "call 40 to win 120"
    const callIntoPot = combined.match(
        /(?:call|calling)\s+\$?([\d,]+(?:\.\d+)?)\s*(?:bb|chips?)?\s+(?:into|to win)\s+(?:a\s+)?(?:total\s+)?\$?([\d,]+(?:\.\d+)?)\s*(?:bb|chips?)?\s*(?:pot)?/i,
    );
    if (callIntoPot) {
        const callAmt = parseNumber(callIntoPot[1]);
        const potBefore = parseNumber(callIntoPot[2]);
        if (callAmt && potBefore) {
            const isTotalPot = /total/i.test(callIntoPot[0]);
            const finalPot = isTotalPot ? potBefore : potBefore + callAmt;
            if (finalPot > callAmt) {
                const reqEq = round1((callAmt / finalPot) * 100);
                return {
                    kind: 'pot_odds',
                    label: 'Pot Odds Formula',
                    formula: `${callAmt} / (${isTotalPot ? finalPot : `${potBefore} + ${callAmt}`}) = ${reqEq}% Min Equity`,
                    takeaway: `Break-even call requires at least ${reqEq}% equity against villain's range.`,
                };
            }
        }
    }

    // 2. Pot-size bet framing: e.g., "bet 50% pot", "half-pot bet", "full pot bet", "2/3 pot"
    const pctPot = combined.match(/(?:bets?|betting|sizing|faces?\s+a)\s+(?:(\d{2,3})%|(half|full|pot-sized|2\/3|two-thirds|1\/3|one-third|3\/4|three-quarters))\s*(?:pot)?/i);
    if (pctPot) {
        let ratio = null;
        if (pctPot[1]) {
            ratio = Number(pctPot[1]) / 100;
        } else if (pctPot[2]) {
            const word = pctPot[2].toLowerCase();
            if (word === 'half') ratio = 0.5;
            else if (word === 'full' || word === 'pot-sized') ratio = 1.0;
            else if (word === '2/3' || word === 'two-thirds') ratio = 2 / 3;
            else if (word === '1/3' || word === 'one-third') ratio = 1 / 3;
            else if (word === '3/4' || word === 'three-quarters') ratio = 0.75;
        }
        if (ratio && ratio >= 0.2 && ratio <= 3) {
            const callEq = round1((ratio / (1 + 2 * ratio)) * 100);
            const mdf = round1((1 / (1 + ratio)) * 100);
            const pctLabel = `${Math.round(ratio * 100)}% Pot`;
            return {
                kind: 'mdf_pot_odds',
                label: 'Pot Odds & MDF',
                formula: `${pctLabel} Bet -> ${callEq}% Call Equity | ${mdf}% MDF`,
                takeaway: `Against a ${pctLabel.toLowerCase()} bet, defender needs ${callEq}% equity to call and ${mdf}% MDF vs pure bluffs.`,
            };
        }
    }

    // 3. Outs -> Rule of 4 and 2 (e.g., "9 outs", "15 clean outs")
    const outsMatch = combined.match(/\b(\d{1,2})\s+(?:clean\s+)?outs\b/i);
    if (outsMatch) {
        const outs = Number.parseInt(outsMatch[1], 10);
        if (outs >= 2 && outs <= 21) {
            const turnPct = round1(Math.min(99, outs * 2));
            const flopToRiverPct = round1(Math.min(99, outs >= 9 ? outs * 4 - (outs - 8) : outs * 4));
            return {
                kind: 'outs_equity',
                label: 'Rule Of 4 And 2',
                formula: `${outs} Outs -> About ${turnPct}% One Card | About ${flopToRiverPct}% Two Cards`,
                takeaway: `Multiply clean outs by 2 for one street or by 4 (minus outs above 8) from flop to river.`,
            };
        }
    }

    // 4. Stack-to-Pot Ratio (SPR)
    const sprMatch = combined.match(/\b(?:spr|stack-to-pot ratio)\b[^.\n]{0,45}?\b(\d+(?:\.\d+)?)\b/i);
    if (sprMatch) {
        const spr = Number(sprMatch[1]);
        if (Number.isFinite(spr) && spr > 0 && spr <= 30) {
            const commitment = spr <= 3
                ? 'Low SPR: top pair+ plays for stacks cleanly'
                : spr <= 7
                    ? 'Medium SPR: balance one-pair bluff-catchers and draws'
                    : 'Deep SPR: nutted hands and implied odds dominate';
            return {
                kind: 'spr',
                label: 'SPR Commitment Guide',
                formula: `Effective Stack / Pot = SPR ${round1(spr)}`,
                takeaway: commitment,
            };
        }
    }

    // 5. ICM / Bubble factor mention in ICM categories
    if (
        (String(category || '').toLowerCase().includes('icm') || /\bicm\b|\bbubble factor\b|\brisk premium\b/i.test(combined))
        && /\b(bubble|final table|risk premium|payout jump|icm)\b/i.test(combined)
    ) {
        return {
            kind: 'icm_risk',
            label: 'ICM Risk Premium',
            formula: 'Calling Equity Needed > Chip-EV Pot Odds',
            takeaway: 'Chips lost cost more tournament equity than chips won; tighten calls and widen pressure when covering.',
        };
    }

    return null;
}

export default extractPokerMathBreakdown;
