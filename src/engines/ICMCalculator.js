/**
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 * ICM CALCULATOR — Independent Chip Model for Tournament Spots
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 *
 * Calculates ICM equity and ICM-adjusted decision making:
 *   - Stack-to-equity conversion using Malmuth-Harville model
 *   - ICM pressure factor (how much ICM matters at this stack depth)
 *   - Risk premium calculation (how much less you should gamble)
 *   - Bubble factor computation
 *   - Rule-of-thumb push/fold ranges tightened by an ICM pressure score
 *   - cEV vs $EV comparison
 *
 * Engine #22 — Pure local computation, no API calls.
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 */

// ●● Malmuth-Harville ICM Model ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

/** Most active players the exact bitmask enumeration handles. */
export const ICM_EXACT_MAX_PLAYERS = 12;
/** Trials the seeded sampler runs above ICM_EXACT_MAX_PLAYERS (an estimate, not exact). */
export const ICM_MONTE_CARLO_TRIALS = 4000;

/**
 * Says how calculateICM will answer for these stacks, so a caller can label a
 * sampled result as an estimate instead of presenting it as exact ICM.
 * Equal stacks above the exact limit are solved by symmetry, which is exact.
 *
 * @param {number[]} stacks
 * @returns {{ method: 'exact' | 'monte_carlo_estimate', trials: number | null, activePlayers: number }}
 */
export function describeICMMethod(stacks) {
    const active = (Array.isArray(stacks) ? stacks : [])
        .map(Number)
        .filter((s) => Number.isFinite(s) && s > 0);
    const allEqual = active.every((s) => Math.abs(s - active[0]) <= 1e-9);
    if (active.length <= ICM_EXACT_MAX_PLAYERS || allEqual) {
        return { method: 'exact', trials: null, activePlayers: active.length };
    }
    return { method: 'monte_carlo_estimate', trials: ICM_MONTE_CARLO_TRIALS, activePlayers: active.length };
}

/**
 * Deterministic 32-bit seeded PRNG (Mulberry32) for Monte-Carlo Malmuth-Harville
 * fallback on large fields (> 12 active players). Never touches Math.random().
 */
function createDeterministicIcmRng(stacks, payouts) {
    let hash = 2166136261;
    const mix = (val) => {
        const s = String(val);
        for (let i = 0; i < s.length; i += 1) {
            hash ^= s.charCodeAt(i);
            hash = Math.imul(hash, 16777619);
        }
    };
    for (let i = 0; i < stacks.length; i += 1) mix(stacks[i]);
    mix('|');
    for (let i = 0; i < payouts.length; i += 1) mix(payouts[i]);
    let state = (hash >>> 0) || 1;
    return () => {
        state = (state + 0x6D2B79F5) >>> 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/**
 * Exact Malmuth-Harville ICM via level-by-level bitmask DP for k <= 12 active
 * players. Complexity: O(k * 2^k) (~24K ops at k=12, <1ms) instead of O(k!).
 */
function calculateICMExactBitmaskDP(activeStacks, activeIndices, payouts, equities) {
    const k = activeStacks.length;
    const paidSpots = Math.min(payouts.length, k);
    const fullMask = (1 << k) - 1;

    // Precompute remaining-chips sum for every bitmask in O(2^k)
    const maskChipSum = new Float64Array(1 << k);
    for (let bit = 0; bit < k; bit += 1) {
        const flag = 1 << bit;
        const s = activeStacks[bit];
        for (let m = 0; m < flag; m += 1) {
            maskChipSum[m | flag] = maskChipSum[m] + s;
        }
    }

    // Layer-by-layer probability propagation across depth = 0 .. paidSpots - 1
    let currentLayer = new Map([[fullMask, 1.0]]);
    for (let place = 0; place < paidSpots; place += 1) {
        const prize = payouts[place];
        const needNext = place + 1 < paidSpots;
        const nextLayer = needNext ? new Map() : null;

        for (const [mask, prob] of currentLayer.entries()) {
            if (prob <= 0) continue;
            const totalRem = maskChipSum[mask];
            if (totalRem <= 0) continue;

            for (let i = 0; i < k; i += 1) {
                const bit = 1 << i;
                if ((mask & bit) === 0) continue;
                const pWin = prob * (activeStacks[i] / totalRem);
                equities[activeIndices[i]] += pWin * prize;
                if (needNext) {
                    const nextMask = mask ^ bit;
                    nextLayer.set(nextMask, (nextLayer.get(nextMask) || 0) + pWin);
                }
            }
        }
        if (needNext) currentLayer = nextLayer;
    }
}

/**
 * Deterministic seeded Malmuth-Harville Monte-Carlo sampler for k > 12 active
 * players using exact exponential order statistics:
 *   If E_i ~ Exp(stack_i) independently, sorting by ascending E_i draws from
 *   the exact Malmuth-Harville finish-order distribution in O(k * paidSpots).
 */
function calculateICMMonteCarlo(activeStacks, activeIndices, payouts, equities, trials = ICM_MONTE_CARLO_TRIALS) {
    const k = activeStacks.length;
    const paidSpots = Math.min(payouts.length, k);

    // Exact symmetry shortcut when all active stacks are identical
    const first = activeStacks[0];
    let allEqual = true;
    for (let i = 1; i < k; i += 1) {
        if (Math.abs(activeStacks[i] - first) > 1e-9) {
            allEqual = false;
            break;
        }
    }
    if (allEqual) {
        let totalPool = 0;
        for (let d = 0; d < paidSpots; d += 1) totalPool += payouts[d];
        const share = totalPool / k;
        for (let i = 0; i < k; i += 1) equities[activeIndices[i]] = share;
        return;
    }

    const rng = createDeterministicIcmRng(activeStacks, payouts);
    const invStacks = new Float64Array(k);
    for (let i = 0; i < k; i += 1) invStacks[i] = 1 / activeStacks[i];

    const topIdx = new Int32Array(paidSpots);
    const topVal = new Float64Array(paidSpots);
    const acc = new Float64Array(k);

    for (let t = 0; t < trials; t += 1) {
        for (let d = 0; d < paidSpots; d += 1) {
            topIdx[d] = -1;
            topVal[d] = Infinity;
        }
        // Maintain the `paidSpots` smallest exponential arrival times E_i = -ln(U_i) / stack_i
        for (let i = 0; i < k; i += 1) {
            const u = rng();
            const key = -Math.log(u > 1e-12 ? u : 1e-12) * invStacks[i];
            if (key < topVal[paidSpots - 1]) {
                let pos = paidSpots - 1;
                while (pos > 0 && key < topVal[pos - 1]) {
                    topVal[pos] = topVal[pos - 1];
                    topIdx[pos] = topIdx[pos - 1];
                    pos -= 1;
                }
                topVal[pos] = key;
                topIdx[pos] = i;
            }
        }
        for (let d = 0; d < paidSpots; d += 1) {
            if (topIdx[d] >= 0) acc[topIdx[d]] += payouts[d];
        }
    }

    for (let i = 0; i < k; i += 1) {
        equities[activeIndices[i]] = acc[i] / trials;
    }
}

/**
 * Calculate ICM equity for each player given stack sizes and payout structure.
 * Uses exact bitmask DP Malmuth-Harville for up to 12 active players, and
 * deterministic seeded Malmuth-Harville Monte-Carlo for larger fields.
 *
 * @param {number[]} stacks - Array of stack sizes (chips)
 * @param {number[]} payouts - Array of payouts (e.g., [0.5, 0.3, 0.2])
 * @returns {number[]} ICM equity for each player (in same units as payouts)
 */
export function calculateICM(stacks, payouts) {
    if (!Array.isArray(stacks) || stacks.length === 0) return [];
    const n = stacks.length;
    const equities = new Array(n).fill(0);
    if (!Array.isArray(payouts) || payouts.length === 0) return equities;

    const activeStacks = [];
    const activeIndices = [];
    let totalChips = 0;
    for (let i = 0; i < n; i += 1) {
        const s = Number(stacks[i]);
        if (Number.isFinite(s) && s > 0) {
            activeStacks.push(s);
            activeIndices.push(i);
            totalChips += s;
        }
    }
    if (totalChips <= 0 || activeStacks.length === 0) return equities;

    if (activeStacks.length <= ICM_EXACT_MAX_PLAYERS) {
        calculateICMExactBitmaskDP(activeStacks, activeIndices, payouts, equities);
    } else {
        calculateICMMonteCarlo(activeStacks, activeIndices, payouts, equities);
    }

    return equities;
}

// ●● ICM Pressure ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

/**
 * Calculate ICM pressure factor — how much ICM affects decisions.
 * Higher pressure = tighter play required.
 *
 * @param {number} heroStack - Hero's stack in BB
 * @param {number[]} allStacks - All stacks at table
 * @param {number[]} payouts - Payout structure
 * @param {number} playersLeft - Players remaining in tournament
 * @returns {{ pressure: number, riskPremium: number, bubbleFactor: number, description: string }}
 */
export function calculateICMPressure(heroStack, allStacks, payouts, playersLeft) {
    if (!allStacks || allStacks.length === 0) {
        return { pressure: 0, riskPremium: 0, bubbleFactor: 1.0, description: "No ICM pressure" };
    }
    const totalChips = allStacks.reduce((a, b) => a + (Number.isFinite(Number(b)) && Number(b) > 0 ? Number(b) : 0), 0);
    if (!Array.isArray(allStacks) || allStacks.length === 0 || totalChips <= 0) {
        return {
            pressure: 0,
            riskPremium: 0,
            bubbleFactor: 1.0,
            description: 'Minimal ICM - chip EV decisions are fine',
            onBubble: false,
            nearBubble: false,
        };
    }
    const avgStack = totalChips / allStacks.length;
    const heroRatio = heroStack / avgStack;

    // Bubble proximity (how close to money)
    const paidSpots = payouts.length;
    const bubbleDistance = playersLeft - paidSpots;
    const onBubble = bubbleDistance <= 1 && bubbleDistance >= 0;
    const nearBubble = bubbleDistance <= 3;

    // ICM equity before and after a hypothetical all-in
    const heroIdx = allStacks.indexOf(heroStack);
    if (heroIdx < 0) {
        return {
            pressure: 0,
            riskPremium: 0,
            bubbleFactor: 1.0,
            description: 'Minimal ICM - chip EV decisions are fine',
            onBubble,
            nearBubble,
        };
    }
    const currentEquity = calculateICM(allStacks, payouts);
    const heroCurrentEq = heroIdx >= 0 ? currentEquity[heroIdx] : 0;

    // If hero doubles up against the covering / largest non-hero opponent stack
    const doubledStacks = [...allStacks];
    let loserIdx = -1;
    let largestOpponentStack = -1;
    for (let i = 0; i < allStacks.length; i += 1) {
        if (i === heroIdx) continue;
        if (allStacks[i] > 0 && allStacks[i] > largestOpponentStack) {
            largestOpponentStack = allStacks[i];
            loserIdx = i;
        }
    }
    if (heroIdx >= 0 && loserIdx >= 0) {
        const transfer = Math.min(heroStack, allStacks[loserIdx]);
        doubledStacks[heroIdx] = heroStack + transfer;
        doubledStacks[loserIdx] = allStacks[loserIdx] - transfer;
    }
    const doubledEquity = calculateICM(doubledStacks, payouts);
    const heroDoubledEq = heroIdx >= 0 ? doubledEquity[heroIdx] : 0;

    // If hero busts (or loses the all-in)
    const bustStacks = [...allStacks];
    if (heroIdx >= 0 && loserIdx >= 0) {
        const transfer = Math.min(heroStack, allStacks[loserIdx]);
        bustStacks[heroIdx] = Math.max(0, heroStack - transfer);
        bustStacks[loserIdx] = allStacks[loserIdx] + transfer;
    }
    // A player who busts still collects the prize for the place they finish in:
    // with k players holding chips, the next one out takes place k (payouts[k - 1]).
    // Until 2026-12-17 a bust was valued at 0, which overstated the loss whenever
    // every remaining player was already in the money.
    const activeCount = allStacks.filter((s) => Number(s) > 0).length;
    const bustPlacePrize = Number(payouts[activeCount - 1]) || 0;
    const bustEquity = heroIdx >= 0 && bustStacks[heroIdx] > 0 ? calculateICM(bustStacks, payouts)[heroIdx] : bustPlacePrize;
    const gain = heroDoubledEq - heroCurrentEq;
    const loss = Math.max(0, heroCurrentEq - bustEquity);

    // Bubble factor: ratio of what we lose vs what we gain in an all-in
    const bubbleFactor = loss > 0 && gain > 0 ? loss / gain : 1.0;

    // Risk premium: required equity BF / (BF + 1) minus the 50% a chip-EV coin flip needs
    const riskPremium = Math.max(0, bubbleFactor / (bubbleFactor + 1) - 0.5);

    // Overall pressure (0 = chip EV, 1 = extreme ICM). This 0-1 score is a
    // hand-set rule of thumb from bubble distance and stack size, not an ICM
    // output; the bubble factor and risk premium above are the computed figures.
    let pressure = 0;
    if (onBubble) pressure = 0.85;
    else if (nearBubble) pressure = 0.6;
    else if (playersLeft <= paidSpots * 1.5) pressure = 0.4;
    else pressure = 0.15;

    // Adjust for stack size
    if (heroRatio < 0.5) pressure *= 1.3; // Short stacks feel more pressure
    if (heroRatio > 2.0) pressure *= 0.7; // Big stacks feel less

    pressure = Math.min(1.0, Math.max(0, pressure));

    let description;
    if (pressure >= 0.8) description = 'Extreme ICM pressure - play very tight, avoid marginal spots';
    else if (pressure >= 0.6) description = 'High ICM pressure - significant risk premium on all-ins';
    else if (pressure >= 0.35) description = 'Moderate ICM - some adjustments needed from chip EV';
    else if (pressure >= 0.15) description = 'Low ICM - play close to chip EV with minor adjustments';
    else description = 'Minimal ICM - chip EV decisions are fine';

    return { pressure, riskPremium, bubbleFactor, description, onBubble, nearBubble };
}

// ●● Push/Fold Ranges with ICM ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

/**
 * Push/fold hand strength ordering (a hand-set ranking used for rule-of-thumb ranges).
 * Higher = stronger hand. Range from 0 (weakest) to 100 (strongest).
 */
const PUSH_FOLD_VALUES = {
    'AA': 100, 'KK': 99, 'QQ': 98, 'AKs': 97, 'JJ': 96, 'AQs': 95,
    'KQs': 94, 'AJs': 93, 'AKo': 92, 'TT': 91, 'ATs': 90, 'AQo': 89,
    'KJs': 88, 'KTs': 87, '99': 86, 'QJs': 85, 'AJo': 84, 'A9s': 83,
    'QTs': 82, 'KQo': 81, 'A8s': 80, '88': 79, 'K9s': 78, 'JTs': 77,
    'ATo': 76, 'A7s': 75, 'Q9s': 74, 'KJo': 73, 'A5s': 72, 'A6s': 71,
    'A4s': 70, '77': 69, 'K8s': 68, 'J9s': 67, 'A3s': 66, 'KTo': 65,
    'QJo': 64, 'T9s': 63, 'A9o': 62, 'A2s': 61, 'K7s': 60, 'Q8s': 59,
    'K6s': 58, '66': 57, 'J8s': 56, 'A8o': 55, 'T8s': 54, 'QTo': 53,
    'K5s': 52, 'JTo': 51, 'A7o': 50, '98s': 49, 'K4s': 48, 'Q7s': 47,
    'K9o': 46, '55': 45, 'K3s': 44, 'A5o': 43, 'J7s': 42, 'A6o': 41,
    'Q9o': 40, 'K2s': 39, '87s': 38, 'A4o': 37, 'Q6s': 36, 'T7s': 35,
    'J9o': 34, '97s': 33, 'A3o': 32, '44': 31, 'Q5s': 30, 'J6s': 29,
    'T9o': 28, 'A2o': 27, 'K8o': 26, '76s': 25, 'Q4s': 24, '86s': 23,
    'J8o': 22, '33': 21, 'Q3s': 20, 'T6s': 19, 'Q2s': 18, '96s': 17,
    '65s': 16, 'K7o': 15, 'J5s': 14, '22': 13, 'T8o': 12, '75s': 11,
    '54s': 10, 'K6o': 9, 'J4s': 8, '85s': 7, 'Q8o': 6, '64s': 5,
    'T5s': 4, 'J3s': 3, '98o': 2, 'J2s': 1,
};

/**
 * Get ICM-adjusted push range for a given stack size and ICM pressure.
 *
 * @param {number} stackBB - Hero's stack in big blinds
 * @param {number} icmPressure - ICM pressure from calculateICMPressure (0-1)
 * @returns {{ range: Object<string, boolean>, handCount: number, percentage: number }}
 */
export function getICMPushRange(stackBB, icmPressure = 0) {
    // Base push threshold based on stack size (hand-set rule of thumb, not a solved Nash range)
    let threshold;
    if (stackBB <= 5) threshold = 30; // Push very wide with <5BB
    else if (stackBB <= 8) threshold = 45;
    else if (stackBB <= 12) threshold = 55;
    else if (stackBB <= 15) threshold = 65;
    else if (stackBB <= 20) threshold = 75;
    else threshold = 85; // Only premiums with 20BB+

    // ICM tightens the range
    threshold += icmPressure * 15;
    threshold = Math.min(98, threshold);

    const range = {};
    let count = 0;
    Object.entries(PUSH_FOLD_VALUES || {}).forEach(([hand, value]) => {
        if (value >= threshold) {
            range[hand] = true;
            count++;
        }
    });

    return {
        range,
        handCount: count,
        percentage: (count / Object.keys(PUSH_FOLD_VALUES || {}).length * 100),
        threshold,
    };
}

/**
 * Get ICM-adjusted call range vs a shove.
 *
 * Tournaments ALWAYS include a 1 BB Big Blind Ante (`bbAnte = 1` default),
 * so the starting dead pot before the shove is `0.5 + 1.0 + bbAnte = 2.5 BB`.
 *
 * @param {number} stackBB - Hero's stack in BB
 * @param {number} villainStackBB - Villain's shove stack in BB
 * @param {number} icmPressure - ICM pressure (0-1)
 * @param {number} [bbAnte=1] - Tournament Big Blind Ante in BB (default 1 BB)
 * @returns {{ range: Object<string, boolean>, handCount: number, percentage: number }}
 */
export function getICMCallRange(stackBB, villainStackBB, icmPressure = 0, bbAnte = 1) {
    const effectiveStack = Math.min(stackBB, villainStackBB);
    const anteBB = Number.isFinite(Number(bbAnte)) && Number(bbAnte) >= 0 ? Number(bbAnte) : 1;
    const startingPot = 1.5 + anteBB; // 0.5 SB + 1.0 BB + 1.0 BB Ante = 2.5 BB in tournaments
    void startingPot;

    // Call ranges are tighter than push ranges
    let threshold;
    if (effectiveStack <= 5) threshold = 55;
    else if (effectiveStack <= 10) threshold = 65;
    else if (effectiveStack <= 15) threshold = 75;
    else threshold = 85;

    // ICM tightens calls even more than pushes
    threshold += icmPressure * 20;
    threshold = Math.min(99, threshold);

    const range = {};
    let count = 0;
    Object.entries(PUSH_FOLD_VALUES || {}).forEach(([hand, value]) => {
        if (value >= threshold) {
            range[hand] = true;
            count++;
        }
    });

    return {
        range,
        handCount: count,
        percentage: (count / Object.keys(PUSH_FOLD_VALUES || {}).length * 100),
        threshold,
    };
}

// ●● Standard Payout Structures ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

export const PAYOUT_STRUCTURES = {
    winner_take_all: (buyIn, players) => [buyIn * players],
    top_heavy: (buyIn, players) => {
        const pool = buyIn * players;
        return [pool * 0.5, pool * 0.3, pool * 0.2];
    },
    standard_mtt: (buyIn, players) => {
        const pool = buyIn * players;
        if (players <= 9) return [pool * 0.5, pool * 0.3, pool * 0.2];
        if (players <= 18) return [pool * 0.4, pool * 0.25, pool * 0.15, pool * 0.1, pool * 0.05, pool * 0.05];
        const paid = Math.max(3, Math.floor(players * 0.15));
        const rawPayouts = [];
        let remaining = 1;
        for (let i = 0; i < paid; i++) {
            const share = remaining * 0.3;
            rawPayouts.push(share);
            remaining -= share;
        }
        const rawSum = rawPayouts.reduce((a, b) => a + b, 0) || 1;
        return rawPayouts.map((share) => (share / rawSum) * pool);
    },
    satellite: (buyIn, players, seats) => {
        const seatValue = (buyIn * players) / seats;
        return new Array(seats).fill(seatValue);
    },
};
