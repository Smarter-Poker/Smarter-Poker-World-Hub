// ICM equity and the Seat 1 against Seat 2 bubble factor come from the one
// shared module (src/lib/poker/tools/icm-calculator.mjs): exact
// Malmuth-Harville, a busted player is paid the next place.
import { icmEquities, pairwiseBubbleFactor } from './tools/icm-calculator.mjs';

function computeICM(stacks, prizes) {
    return icmEquities(stacks, (prizes || []).slice(0, stacks.length));
}

function bubbleFactor(stacks, prizes) {
    const cell = pairwiseBubbleFactor(stacks, prizes, 0, 1);
    return cell.bubbleFactor === null ? null : Math.round(100 * cell.bubbleFactor) / 100;
}

export function tournamentEquity({ stacks = [], prizes = [], prizePool = 0 }) {
    if (!Array.isArray(stacks) || stacks.length < 2 || stacks.length > 9) throw new RangeError('Enter 2-9 stacks');
    const parsedStacks = stacks.map(Number);
    if (parsedStacks.some(s => !Number.isSafeInteger(s) || s <= 0)) throw new RangeError('Every remaining player needs a positive stack');
    if (!Array.isArray(prizes) || !prizes.length || prizes.length > stacks.length) throw new RangeError('Enter one prize per paid place');
    const values = prizes.map(Number);
    if (values.some((n, i) => !Number.isFinite(n) || n < 0 || (i && n > values[i-1]))) throw new RangeError('Enter descending nonnegative prizes');
    const pool = Number(prizePool);
    const sum = values.reduce((a,b) => a+b, 0);
    if (!Number.isFinite(pool) || pool < 0 || sum <= 0 || (pool && Math.abs(sum - 100) > 0.001)) throw new RangeError('Payout percentages must total 100% when using a prize pool');
    const totalChips = parsedStacks.reduce((a,b) => a+b, 0);
    const effectivePrizes = values.map(n => pool ? n * pool / 100 : n);
    const totalPrize = pool || sum;
    const equities = computeICM(parsedStacks, effectivePrizes);
    const results = parsedStacks.map((chips, i) => {
        const chipPct = totalChips > 0 ? (chips / totalChips) * 100 : 0;
        const chipEV = totalPrize > 0 ? (chipPct / 100) * totalPrize : 0;
        const icmDollars = equities[i] || 0;
        const icmPct = totalPrize > 0 ? (icmDollars / totalPrize) * 100 : 0;
        const difference = icmDollars - chipEV;

        return {
            player: i + 1,
            chips,
            chipPct: Math.round(chipPct * 10) / 10,
            chipEV: Math.round(chipEV * 100) / 100,
            icmDollars: Math.round(icmDollars * 100) / 100,
            icmPct: Math.round(icmPct * 10) / 10,
            difference: Math.round(difference * 100) / 100,
        };
    });
    return { success: true, results, totalChips, totalPrizePool: totalPrize, bubbleFactor: bubbleFactor(parsedStacks, effectivePrizes) };
}
