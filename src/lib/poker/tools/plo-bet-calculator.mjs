/**
 * Pot-limit betting: the one place a maximum pot-limit raise is computed.
 *
 * Method (the standard pot-limit rule): the most a player may raise BY is the
 * size of the pot after that player has called. So
 *   call        = lastBet - heroAlreadyIn
 *   pot after   = previousPot + lastBet + trailCalls + heroAlreadyIn + call
 *   raise to    = lastBet + pot after
 *               = 3 x lastBet + trailCalls + previousPot
 * where the four inputs never overlap:
 *   previousPot    chips in the middle that are NOT the bet being faced, NOT
 *                  the calls of that bet and NOT the hero's own chips this
 *                  street. Preflop with nobody in yet that is the small blind
 *                  only (0.5 BB): the big blind IS the bet being faced.
 *   lastBet        the total the last bettor or raiser has in front this street
 *   trailCalls     the total chips of players who called that bet
 *   heroAlreadyIn  what the hero already has in front this street (a blind, or
 *                  an earlier bet that was re-raised)
 * The hero's own chips cancel out of the raise-to figure, which is why the
 * dealer shortcut has no hero term. The retired Markdown and MCP versions
 * subtracted 2 x heroAlreadyIn and understated every re-raise.
 *
 * What it leaves out: a stack too short to make the full raise (pass
 * `stackCap` to cap it), house rules that round the pot or treat the small
 * blind as a full big blind, and any strategy advice about whether to pot.
 */

/** Parse a number, keeping a legitimate 0 and falling back only when blank or not numeric. */
export function parseAmount(value, fallback = 0) {
  if (value === null || value === undefined || value === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

const nonNeg = (value, fallback = 0) => Math.max(0, parseAmount(value, fallback));

export const PLO_DEFAULT_SPOT = Object.freeze({ previousPot: 20, lastBet: 15, trailCalls: 0, heroAlreadyIn: 0 });

/**
 * Maximum pot-limit raise.
 * @param {{previousPot?:number,lastBet?:number,trailCalls?:number,heroAlreadyIn?:number,stackCap?:number}} input
 */
export function potLimitRaise(input = {}) {
  const previousPot = nonNeg(input.previousPot, 0);
  const lastBet = nonNeg(input.lastBet, 0);
  const trailCalls = nonNeg(input.trailCalls, 0);
  const heroAlreadyIn = Math.min(lastBet, nonNeg(input.heroAlreadyIn, 0));

  const callAmount = lastBet - heroAlreadyIn;
  const potBeforeCall = previousPot + lastBet + trailCalls + heroAlreadyIn;
  const potAfterCall = potBeforeCall + callAmount;
  const maxRaiseOnTop = potAfterCall;
  const maxRaiseTo = lastBet + maxRaiseOnTop;

  const cap = input.stackCap === undefined || input.stackCap === null ? null : nonNeg(input.stackCap, 0);
  const raiseTo = cap !== null ? Math.min(maxRaiseTo, cap) : maxRaiseTo;
  const cappedByStack = cap !== null && cap < maxRaiseTo;

  return {
    previousPot,
    lastBet,
    trailCalls,
    heroAlreadyIn,
    callAmount,
    potBeforeCall,
    potAfterCall,
    maxRaiseOnTop,
    maxRaiseTo,
    additionalChips: maxRaiseTo - heroAlreadyIn,
    // The last bettor calls the raise; trail callers fold.
    potIfLastBettorCalls: previousPot + trailCalls + 2 * maxRaiseTo,
    halfPotRaiseTo: lastBet + 0.5 * potAfterCall,
    twoThirdsPotRaiseTo: lastBet + (2 / 3) * potAfterCall,
    stackCap: cap,
    cappedByStack,
    raiseToAfterCap: raiseTo,
    potIfLastBettorCallsAfterCap: previousPot + trailCalls + 2 * raiseTo,
  };
}

/** Map the page's URL keys (pot, bet, calls, hero) and the long names onto module input. */
export function parsePloQuery(query = {}, defaults = PLO_DEFAULT_SPOT) {
  const pick = (...keys) => {
    for (const k of keys) {
      if (query[k] !== undefined && query[k] !== null && query[k] !== '') return query[k];
    }
    return undefined;
  };
  return {
    previousPot: nonNeg(pick('previousPot', 'pot', 'previous_pot'), defaults.previousPot),
    lastBet: nonNeg(pick('lastBet', 'bet', 'facing_bet', 'call'), defaults.lastBet),
    trailCalls: nonNeg(pick('trailCalls', 'calls', 'trail', 'trail_calls', 'dead'), defaults.trailCalls),
    heroAlreadyIn: nonNeg(pick('heroAlreadyIn', 'hero', 'hero_already_in'), defaults.heroAlreadyIn),
  };
}

/**
 * Calling a river bet in a double-board bomb pot (half the pot per board).
 *   final pot        = pool + 2 x bet
 *   required equity  = bet / final pot
 *   combined equity  = (board 1 equity + board 2 equity) / 2
 *   call EV          = combined equity x final pot - bet
 *   quartered result = 0.25 x final pot - bet
 */
export function bombPotCall(input = {}) {
  const pool = nonNeg(input.pool, 0);
  const bet = nonNeg(input.bet, 0);
  const eq1 = Math.min(100, nonNeg(input.board1EquityPct, 0)) / 100;
  const eq2 = Math.min(100, nonNeg(input.board2EquityPct, 0)) / 100;
  const combinedEquity = (eq1 + eq2) / 2;
  const finalPot = pool + 2 * bet;
  const requiredEquity = finalPot > 0 ? bet / finalPot : 0;
  const expectedReturn = combinedEquity * finalPot;
  return {
    pool,
    bet,
    combinedEquityPct: combinedEquity * 100,
    requiredEquityPct: requiredEquity * 100,
    finalPot,
    expectedReturn,
    callEv: expectedReturn - bet,
    quarteredResult: 0.25 * finalPot - bet,
  };
}

/**
 * Presets for the page. Preflop with blinds of 0.5 and 1: the big blind is the
 * bet being faced, so only the small blind is "previous pot". Once somebody
 * has raised, both blinds are dead money and previous pot is 1.5.
 */
export const PLO_PRESET_INPUTS = Object.freeze([
  Object.freeze({
    id: 'utg-open',
    label: 'Pre-Flop UTG Pot Open',
    situation: '0.5 / 1 Blinds Posted, UTG Opens For Full Pot',
    previousPot: 0.5,
    lastBet: 1,
    trailCalls: 0,
    heroAlreadyIn: 0,
  }),
  Object.freeze({
    id: 'pot-vs-caller',
    label: 'Pot Raise Vs 1 Caller',
    situation: '0.5 / 1 Blinds, 1 Limper (1 BB), Hero Isolates Full Pot',
    previousPot: 0.5,
    lastBet: 1,
    trailCalls: 1,
    heroAlreadyIn: 0,
  }),
  Object.freeze({
    id: '3bet-squeeze',
    label: '3-Bet Pot Vs Open + 2 Callers',
    situation: '1.5 BB Blinds, 3.5 BB Open, Two 3.5 BB Callers, Hero Squeezes Pot',
    previousPot: 1.5,
    lastBet: 3.5,
    trailCalls: 7,
    heroAlreadyIn: 0,
  }),
  Object.freeze({
    id: 'postflop-raise',
    label: 'Postflop Pot Raise After C-Bet',
    situation: '20 BB Flop Pot, Villain Bets 15 BB (75% Pot), Hero Raises Full Pot',
    previousPot: 20,
    lastBet: 15,
    trailCalls: 0,
    heroAlreadyIn: 0,
  }),
]);

const f1 = (n) => Number(n).toFixed(1);

/** Presets with the result written into the description by the module. */
export function ploPresets() {
  return PLO_PRESET_INPUTS.map((p) => ({
    ...p,
    description: `${p.situation} (${f1(potLimitRaise(p).maxRaiseTo)} BB)`,
  }));
}

/**
 * Inputs for the preflop progression table: blinds 0.5 / 1, 100 BB stacks.
 * Steps 3, 5 and 6 are the SAME two players re-raising each other heads up
 * (opener, 3-bettor, opener, 3-bettor) with both blinds folded. A third player
 * cold re-raising instead may raise more, because the earlier raiser's chips
 * count as trail money.
 */
export const PLO_PROGRESSION_INPUTS = Object.freeze([
  Object.freeze({ step: '1. UTG Pot-Sized Open (1st Action)', potNote: 'Small Blind', betNote: 'Big Blind', previousPot: 0.5, lastBet: 1, trailCalls: 0, heroAlreadyIn: 0, calledBy: 'Big Blind Calls' }),
  Object.freeze({ step: '2. Pot Open Over 1 Limper (Isolation)', potNote: 'Small Blind', betNote: 'Big Blind, 1 Limper Trailing', previousPot: 0.5, lastBet: 1, trailCalls: 1, heroAlreadyIn: 0, calledBy: 'Big Blind Calls, Limper Folds' }),
  Object.freeze({ step: '3. Heads-Up 3-Bet Vs 3.5 BB Pot Open', potNote: 'Both Blinds', betNote: 'Open', previousPot: 1.5, lastBet: 3.5, trailCalls: 0, heroAlreadyIn: 0, calledBy: 'Opener Calls' }),
  Object.freeze({ step: '4. Squeeze 3-Bet Vs 3.5 BB Open + 1 Caller', potNote: 'Both Blinds', betNote: 'Open, 1 Caller Trailing', previousPot: 1.5, lastBet: 3.5, trailCalls: 3.5, heroAlreadyIn: 0, calledBy: 'Opener Calls, Caller Folds' }),
  Object.freeze({ step: '5. Opener 4-Bets Vs 12.0 BB 3-Bet', potNote: 'Both Blinds', betNote: '3-Bet, Opener Has 3.5 In', previousPot: 1.5, lastBet: 12, trailCalls: 0, heroAlreadyIn: 3.5, calledBy: '3-Bettor Calls' }),
  Object.freeze({ step: '6. 3-Bettor 5-Bets Vs 37.5 BB 4-Bet', potNote: 'Both Blinds', betNote: '4-Bet, 3-Bettor Has 12.0 In', previousPot: 1.5, lastBet: 37.5, trailCalls: 0, heroAlreadyIn: 12, calledBy: 'Opener Calls' }),
]);

export const PLO_PROGRESSION_STACK_BB = 100;
export const PLO_PROGRESSION_NOTE =
  'Blinds 0.5 / 1, 100 BB Stacks. Steps 3, 5 And 6 Are The Same Two Players Re-Raising Heads-Up With Both Blinds Folded. A Third Player Cold Re-Raising May Raise More.';

/** Progression rows, each computed by potLimitRaise. */
export function ploProgressionRows(stackBb = PLO_PROGRESSION_STACK_BB) {
  return PLO_PROGRESSION_INPUTS.map((row) => {
    const r = potLimitRaise({ ...row, stackCap: stackBb });
    const behind = stackBb - r.raiseToAfterCap;
    const spr = r.potIfLastBettorCallsAfterCap > 0 ? behind / r.potIfLastBettorCallsAfterCap : 0;
    return {
      actionStep: row.step,
      potBefore: `${f1(row.previousPot)} BB (${row.potNote})`,
      lastBetToCall: `${f1(row.lastBet)} BB (${row.betNote})`,
      maxPotBet: r.cappedByStack
        ? `${f1(r.maxRaiseTo)} BB Total (All-In For ${f1(r.raiseToAfterCap)} BB)`
        : `${f1(r.maxRaiseTo)} BB Total`,
      resultingPotIfCalled: r.cappedByStack
        ? `${f1(r.potIfLastBettorCallsAfterCap)} BB All-In Pot (${row.calledBy})`
        : `${f1(r.potIfLastBettorCallsAfterCap)} BB, SPR ${spr.toFixed(2)} (${row.calledBy})`,
      shortcutMath: `3 x ${f1(r.lastBet)} + ${f1(r.trailCalls)} + ${f1(r.previousPot)} = ${f1(r.maxRaiseTo)} BB`,
      result: r,
      sprIfCalled: spr,
    };
  });
}

/** "3.5 BB -> 12.0 BB -> 37.5 BB -> 114.0 BB": the heads-up re-raise ladder from the rows above. */
export function ploHeadsUpLadder() {
  const rows = ploProgressionRows();
  return [rows[0], rows[2], rows[4], rows[5]].map((r) => r.result.maxRaiseTo);
}

export const PLO_METHOD_LINE =
  'Method: Standard Pot-Limit Rule, Raise To = Bet Faced + Pot After You Call = 3 x Last Bet + Trail Calls + Previous Pot. Not Modelled: Short Stacks, House Rounding Rules, Whether Potting Is A Good Play.';
