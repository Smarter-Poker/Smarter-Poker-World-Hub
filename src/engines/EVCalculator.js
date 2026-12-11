/**
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 * LOCAL EV ESTIMATOR — Illustrative Per-Move Comparison
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 *
 * Calculates the expected value (in BB) of each action at a decision node:
 *   - EV of check/bet/call/raise/fold for a given hand on a given board
 *   - Illustrative gap between the local model's best estimate and an action
 *   - Supports preflop and postflop decisions
 *   - Mixed estimate weighted by illustrative local weights
 *
 * Values are expressed in big blinds (BB), but they are estimates rather than
 * solved-node EVs and must never be used as authoritative Training grades.
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 */

import { classifyMadeHand, classifyDraws } from './HandStrengthEngine.js';
import { getPostflopStrategy } from './PostflopStrategyEngine.js';

export const LOCAL_EV_ESTIMATE_PROVENANCE = Object.freeze({
    authority: 'illustrative_local_estimate',
    authoritative: false,
    solverVerified: false,
    exactEVAvailable: false,
    evLossMeasured: false,
    practiceOnly: true,
});

// ●● EV Estimation Models ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

/**
 * Estimate the EV of each possible action at a postflop decision node.
 * Uses a simplified local model. It is not calibrated or verified against the
 * exact solved node represented by the caller's hand.
 *
 * @param {Object} params
 * @param {string[]} params.holeCards - Hero's 2 cards
 * @param {string[]} params.board - Board cards (3-5)
 * @param {number} params.potSize - Current pot in BB
 * @param {number} params.effectiveStack - Effective stack in BB
 * @param {string} params.street - 'flop', 'turn', 'river'
 * @param {string} params.position - 'IP' or 'OOP'
 * @param {boolean} [params.isPFR] - Was hero the PFR?
 * @param {number} [params.currentBet] - Bet hero faces (0 if none)
 * @returns {{ actions: Object<string, { ev: number, frequency: number }>, bestAction: string, bestEV: number }}
 */
export function calculateActionEVs(params) {
    const {
        holeCards, board, potSize, effectiveStack, street,
        position, isPFR, currentBet = 0
    } = params;

    const madeHand = classifyMadeHand(holeCards, board);
    const draws = street !== 'river' ? classifyDraws(holeCards, board) : { outs: 0, equity: 0 };

    // Combined equity estimate (made hand strength + draw equity)
    const equity = Math.min(0.95, Math.max(0.05,
        madeHand.strength * 0.7 + (draws.equity || 0) * 0.3
    ));

    const facingBet = currentBet > 0;
    const actions = {};

    if (facingBet) {
        const callAmount = currentBet;
        const potAfterCall = potSize + callAmount;

        // EV of fold = 0 (we lose nothing more)
        actions.fold = {
            ev: 0,
            frequency: 0,
        };

        // EV of call = equity * (pot + call) - (1 - equity) * call
        actions.call = {
            ev: equity * potAfterCall - (1 - equity) * callAmount,
            frequency: 0,
        };

        // EV of raise (simplified: assume opponent folds X% and calls Y%)
        const raiseAmount = Math.min(currentBet * 3, effectiveStack);
        const foldEquity = estimateFoldEquity(madeHand, street, raiseAmount, potSize);
        const potIfCalled = potSize + raiseAmount + raiseAmount;
        actions.raise = {
            ev: foldEquity * potSize + (1 - foldEquity) * (equity * potIfCalled - (1 - equity) * raiseAmount),
            frequency: 0,
        };
    } else {
        // Not facing a bet
        // EV of check. Checking does not build the pot, so hero's share of it is
        // worth less than his raw equity -- but 0.6 was far too harsh a haircut
        // and it was applied identically in and out of position, which is the
        // part that actually distorted the model.
        //
        // Checking IN position closes the action and buys a free card with the
        // last word still to come; checking OUT of position invites a bet hero
        // must then answer with no information. The same hand, the same board,
        // the same equity is simply worth more IP. Collapsing that to one number
        // made every OOP check look better than it is and every IP check worse,
        // and because EV loss is scored against the best action, it mis-graded
        // both directions at once.
        //
        // Calibration: IP 0.85, OOP 0.72 (mean 0.785, the single-number 0.78 the
        // model would use if position were unavailable).
        const checkDiscount = position === 'IP' ? 0.85 : 0.72;
        actions.check = {
            ev: equity * potSize * checkDiscount,
            frequency: 0,
        };

        // EV of bet at various sizings
        const sizings = [
            { key: 'bet_small', fraction: 0.33 },
            { key: 'bet_medium', fraction: 0.67 },
            { key: 'bet_large', fraction: 1.0 },
        ];

        for (const { key, fraction } of sizings) {
            const betAmount = potSize * fraction;
            if (betAmount > effectiveStack) continue;

            const foldEquity = estimateFoldEquity(madeHand, street, betAmount, potSize);
            const potIfCalled = potSize + betAmount * 2;

            actions[key] = {
                ev: foldEquity * potSize + (1 - foldEquity) * (equity * potIfCalled - (1 - equity) * betAmount),
                frequency: 0,
                sizing: fraction,
                amount: betAmount,
            };
        }
    }

    // Find best action
    let bestAction = null;
    let bestEV = -Infinity;
    for (const [action, data] of Object.entries(actions || {})) {
        if (data.ev > bestEV) {
            bestEV = data.ev;
            bestAction = action;
        }
    }

    // Attach illustrative local action weights. The compatibility field remains
    // named `frequency` for older visualizers, but provenance below prevents it
    // from being presented as a solved frequency.
    const localStrategy = getPostflopStrategy({
        holeCards, board, position, street,
        isPFR: isPFR ?? true,
        facingBet,
        betSize: currentBet,
        potSize,
    });

    if (localStrategy && !localStrategy.error) {
        const preferredAction = localStrategy.action || (localStrategy.shouldBet ? 'bet' : 'check');
        const illustrativeWeight = Math.max(0, Math.min(1, Number(localStrategy.frequency) || 0.5));
        const actionKeys = Object.keys(actions || {});
        const matchingPreferred = actionKeys.filter(
            (key) => key === preferredAction || key.startsWith(preferredAction),
        );
        const perMatchWeight = matchingPreferred.length > 0
            ? illustrativeWeight / matchingPreferred.length
            : 0;

        // Map the local model's preference to the compatibility action keys so
        // total weights sum cleanly to 1.0 across preferred + complementary check/fold.
        const residualKeys = actionKeys.filter((key) => !matchingPreferred.includes(key));
        const checkOrFoldKey = residualKeys.find((k) => k === 'check')
            || residualKeys.find((k) => k === 'fold')
            || residualKeys[0];

        for (const key of actionKeys) {
            if (matchingPreferred.includes(key)) {
                actions[key].frequency = perMatchWeight;
            } else if (key === checkOrFoldKey) {
                actions[key].frequency = 1 - illustrativeWeight;
            } else {
                actions[key].frequency = 0;
            }
        }
    }

    return {
        ...LOCAL_EV_ESTIMATE_PROVENANCE,
        resultLabel: 'Illustrative Local EV Estimate',
        actions,
        bestAction,
        bestEV: Math.round(bestEV * 100) / 100,
        equity: Math.round(equity * 100) / 100,
        handStrength: madeHand.strength,
    };
}

/**
 * Estimate fold equity from the price the bet offers and the street.
 *
 * Exported because it is the calibrated quantity in this module and the only
 * way to observe it from outside was to invert it back out of a bet's EV. That
 * inversion divides by `potSize - calledEV`, which amplifies the rounding in
 * the `equity` this module returns for display, so two hands with genuinely
 * identical fold equity read several points apart. A calibration assertion
 * that cannot measure its own subject to better than the effect it is testing
 * for is not an assertion. Pure function, no state, no side effects.
 */
export function estimateFoldEquity(_madeHand, street, betAmount, potSize) {
    // Anchored on MINIMUM DEFENCE FREQUENCY rather than a per-street constant
    // scaled by bet size. MDF says a defender facing a bet of B into a pot of P
    // must continue with P/(P+B) of his range to stop a pure bluff profiting,
    // so the fold share is B/(P+B). That is not a tuning parameter -- it falls
    // out of the bet's own price, which is exactly the quantity the old
    // `baseFold * (betAmount / potSize)` was trying to approximate and got
    // wrong at both ends: a 33% bet returned 0.45 * 0.33 = 0.15 against an MDF
    // fold share of 0.25, and a pot-sized bet hit the 1.5 cap and overshot.
    //
    // Street enters as a tilt on the anchor, not as the anchor itself. Ranges
    // are widest on the flop and fold a little more than the price demands;
    // by the river they are condensed and defend a little tighter than it.
    const mdfFold = betAmount / (potSize + betAmount);
    const streetTilt = street === 'flop' ? 1.10
        : street === 'turn' ? 1.00
        : 0.90; // river

    // `strengthAdjust` is deliberately gone. It moved fold equity by hero's OWN
    // hand strength, which the opponent cannot see -- a model that folds the
    // villain more often because hero happens to hold a good hand is not
    // estimating fold equity, it is leaking hero's cards into the villain's
    // decision. Its only real effect was to inflate value bets and deflate
    // bluffs, the two cases the metric exists to separate.

    return Math.max(0.05, Math.min(0.75, mdfFold * streetTilt));
}

// ●● EV Loss Calculation ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

/**
 * Calculate an illustrative EV gap for local practice. Authoritative consumers
 * must reject this result because `evLossMeasured` and `solverVerified` are false.
 *
 * @param {Object} params - Same as calculateActionEVs
 * @param {string} playerAction - The action the player took ('fold', 'call', 'bet_small', etc.)
 * @returns {{ evLoss: number, gtoAction: string, gtoEV: number, playerEV: number, classification: string }}
 */
export function calculateEVLoss(params, playerAction) {
    const evs = calculateActionEVs(params);

    // The action set depends on the node: facing a bet it is fold/call/raise,
    // otherwise it is check/bet_small/bet_medium/bet_large. An action outside
    // that set is not a zero-EV action, it is an action we cannot price.
    //
    // This used to read `evs.actions[playerAction]?.ev ?? 0`, and 0 is also
    // exactly the EV of folding. So a hero RAISE facing a bet — which the
    // caller mapped to the key 'bet_medium', absent from that branch — was
    // priced as a fold and reported as "you lost 2.32 BB, mistake" on a raise
    // that was in fact the highest-EV action available. Say so instead.
    if (!Object.prototype.hasOwnProperty.call(evs.actions, playerAction)) {
        return {
            ...LOCAL_EV_ESTIMATE_PROVENANCE,
            resultLabel: 'Illustrative Local EV Estimate',
            evLoss: 0,
            gtoAction: evs.bestAction,
            gtoEV: Math.round(evs.bestEV * 100) / 100,
            playerEV: null,
            classification: 'unpriced',
            actionUnavailable: true,
            allActionEVs: evs.actions,
        };
    }

    const playerEV = evs.actions[playerAction].ev;
    const gtoEV = evs.bestEV;
    const evLoss = Math.max(0, gtoEV - playerEV);

    // Classify the move
    let classification;
    if (evLoss < 0.25) classification = 'correct';      // < 0.25BB = negligible
    else if (evLoss < 1.0) classification = 'inaccuracy'; // 0.25-1BB = small mistake
    else if (evLoss < 3.0) classification = 'mistake';    // 1-3BB = significant
    else classification = 'blunder';                       // > 3BB = major error

    return {
        ...LOCAL_EV_ESTIMATE_PROVENANCE,
        resultLabel: 'Illustrative Local EV Estimate',
        evLoss: Math.round(evLoss * 100) / 100,
        gtoAction: evs.bestAction,
        gtoEV: Math.round(gtoEV * 100) / 100,
        playerEV: Math.round(playerEV * 100) / 100,
        classification,
        allActionEVs: evs.actions,
    };
}

// ●● Mixed Strategy EV ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

/**
 * Calculate the local model's illustrative mixed estimate.
 *
 * @param {Object} actionEVs - Output from calculateActionEVs
 * @returns {{ mixedEV: number, description: string }}
 */
export function calculateMixedStrategyEV(actionEVs) {
    let totalEV = 0;
    let totalFreq = 0;

    for (const [action, data] of Object.entries(actionEVs.actions || {})) {
        if (data.frequency > 0) {
            totalEV += data.ev * data.frequency;
            totalFreq += data.frequency;
        }
    }

    // Normalize
    const mixedEV = totalFreq > 0 ? totalEV / totalFreq : actionEVs.bestEV;

    return {
        ...LOCAL_EV_ESTIMATE_PROVENANCE,
        resultLabel: 'Illustrative Local EV Estimate',
        mixedEV: Math.round(mixedEV * 100) / 100,
        description: `Illustrative mixed estimate: ${mixedEV.toFixed(2)}BB (local pure-action estimate: ${actionEVs.bestEV.toFixed(2)}BB)`,
    };
}

// ●● Preflop EV ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

/**
 * Simple preflop EV estimate for raise/call/fold decisions.
 * Based on hand equity vs random range and pot odds.
 *
 * @param {string} hand - Hand notation (e.g., "AKs")
 * @param {string} action - 'raise', 'call', 'fold'
 * @param {number} potSize - Current pot in BB
 * @param {number} callAmount - Amount to call in BB
 * @returns {{ ev: number }}
 */
export function calculatePreflopEV(hand, action, potSize, callAmount) {
    // Rough hand equity vs random range
    const equityMap = {
        'AA': 0.85, 'KK': 0.82, 'QQ': 0.80, 'JJ': 0.77, 'TT': 0.75,
        '99': 0.72, '88': 0.69, '77': 0.66, '66': 0.63, '55': 0.60,
        '44': 0.57, '33': 0.54, '22': 0.51,
        'AKs': 0.67, 'AKo': 0.65, 'AQs': 0.66, 'AQo': 0.64,
        'AJs': 0.65, 'ATs': 0.64, 'A5s': 0.60, 'A4s': 0.59,
        'KQs': 0.63, 'KJs': 0.62, 'KQo': 0.61, 'QJs': 0.60,
        'JTs': 0.57, 'T9s': 0.54, '98s': 0.52, '87s': 0.50,
        '76s': 0.48, '65s': 0.47, '54s': 0.46,
    };

    const equity = equityMap[hand] || 0.45;

    if (action === 'fold') return { ev: 0 };

    if (action === 'call') {
        return { ev: Math.round((equity * (potSize + callAmount) - (1 - equity) * callAmount) * 100) / 100 };
    }

    if (action === 'raise') {
        const raiseSize = Math.max(callAmount * 3, 2.5);
        const foldEquity = 0.35;
        const potIfCalled = potSize + raiseSize * 2;
        return {
            ev: Math.round((foldEquity * potSize + (1 - foldEquity) * (equity * potIfCalled - (1 - equity) * raiseSize)) * 100) / 100,
        };
    }

    return { ev: 0 };
}

export default {
    calculateActionEVs,
    calculateEVLoss,
    calculateMixedStrategyEV,
    calculatePreflopEV,
};
