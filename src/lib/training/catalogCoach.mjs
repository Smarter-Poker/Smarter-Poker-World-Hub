import { lessons } from './catalogLessons.mjs';

// Teaching cues only. The browser never imports the exercise generator or grades a choice.
// Each row gives the method and a common pitfall, without guessing the player's reasoning.
const call = ['Call ÷ Final Pot', 'Include the bet and your call in the final pot.'];
const callEV = ['Equity × Final Pot − Call', 'Turn the percentage into a fraction first. Folding costs zero more.'];
const bluff = ['Risk ÷ (Risk + Reward)', 'Your bet comes back when everyone folds. Only the existing pot is profit.'];
const match = ['Raise Total − Already Paid', 'Credit chips you have already put in on this street.'];
const matched = ['Dead Blinds + Two Final Bets', 'Each player’s final total already includes their earlier bets.'];
const chance = ['Your Chips ÷ All Chips', 'Under ICM, your chip share gives your chance of first place.'];
const tips = {
  first: chance,
  second: ['Add The Two Paths To Second', 'For each possible winner, remove their stack before calculating your share of the remaining chips.'],
  prize: ['Multiply Each Prize By Its Chance', 'Add the weighted payouts. Second place depends on who won first.'],
  headsUp: ['Guaranteed Prize + Share Of The Extra', 'Both players already have second prize locked up. Only the difference is at stake.'],
  risk: ['Loss ÷ (Loss + Gain)', 'Measure both changes from what folding would pay.'],
  premium: ['Payout Threshold − Chip Threshold', 'Subtract the two percentages directly to get percentage points.'],
  satellite: ['Players − Seats', 'Stop when everyone left has a seat.'],
  ladder: ['Last Guarantee − Current Guarantee', 'The middle payout is one step along the way. Count each jump once.'],
  bounty: ['Bounty × Unpaid Share', 'Subtract the immediate percentage from 100% first.'],
  knockout: ['Solo Rewards + Your Split', 'Divide only the shared bounty between the winners.'],
  cover: ['Your Stack − Matched Chips', 'The smaller stack limits how many chips can be matched.'],
  side: ['Extra Chips × Two Players', 'The part matched by all three players belongs to the main pot.'],
  ante: ['Small Blind + Big Blind + Ante', 'Your own raise comes back when everyone folds.'],
  orbit: ['Stack − Both Blinds − Ante', 'The big blind pays the single ante once each orbit.'],
  clock: ['Seconds Left ÷ Seconds Per Hand', 'Convert minutes to seconds. Count only full hands.'],
  levels: ['Stack ÷ New Big Blind', 'The stack stays the same when the blinds increase.'],
  entry: ['Guarantee − Player Contributions', 'Only the portion after fees enters the pool.'],
  fees: ['Entries × Fee', 'Use only the fee from each entry.'],
  jackpot: ['Entry × Multiplier × Winner’s Share', 'First calculate the whole prize pool, then take the winner’s percentage.'],
  depth: ['Smaller Stack ÷ Big Blind', 'Only chips both players can match count toward effective depth.'],
  deep: ['Chips Behind ÷ Flop Pot', 'Subtract the preflop investment from the starting stack first.'],
  short: ['Big Blinds × Blind Size − Payment', 'Use chips for both amounts before subtracting.'],
  spr: ['Smaller Remaining Stack ÷ Pot', 'Use one effective stack. Adding both stacks overstates the ratio.'],
  check: ['Remaining Stack ÷ Pot', 'When both players check, the pot and stacks stay the same.'],
  jam: call,
  jamEV: callEV,
  steal: bluff,
  resteal: ['Both Blinds + Opening Raise', 'The whole reraise comes back to you when everyone folds.'],
  squeeze: ['Both Blinds + Open + Call', 'Include the caller’s chips even though they folded to your squeeze.'],
  open: ['Small Blind + Two Matched Bets', 'The big blind is already part of the caller’s final total.'],
  threeBet: matched,
  fourBet: matched,
  blind: match,
  huLimp: match,
  topTwo: ['Chance Of First + Chance Of Second', 'Both places pay. These outcomes cannot happen together.'],
  limp: match,
  defend: ['Additional Call ÷ Final Pot', 'Subtract your posted blind from the raise. Count the folded small blind in the pot.'],
  call,
  lead: ['Starting Pot + Bet + Call', 'Both players put in the same amount on the flop.'],
  raise: ['Starting Pot + Two Raise Totals', 'The first bet is already included in the final matched amount.'],
  price: ['Additional Call ÷ Final Pot', 'Your earlier bet reduces the amount you still owe.'],
  ev: callEV,
  value: ['Bet × (Win Rate − Loss Rate)', 'Count only the new bets. When you win, your own bet comes back.'],
  called: ['Bet × Call Rate', 'The original pot is yours either way. Only a call adds value.'],
  catch: ['Call ÷ Final Pot', 'Here you win only against bluffs. The bluff share must cover the price of calling.'],
  bluff,
  probe: ['Probe ÷ Starting Pot', 'Measure the bet against the pot before the chips went in.'],
  size: ['Pot × Bet Percentage', 'Divide the percentage by 100 before multiplying.'],
  barrel: ['Double The Pot Three Times', 'Each matched half-pot bet doubles the current pot. Recalculate on each street.'],
  over: ['Bet ÷ Starting Pot', 'An overbet is larger than the original pot, so the percentage exceeds 100%.'],
  overCall: call,
  overFold: bluff,
  mdf: ['100% − Break-Even Fold Rate', 'The defense rate is the part left after removing folds.'],
  multi: ['Original Pot + Bet + Both Calls', 'Three players add chips on this street.'],
  plo: ['Call + Pot After Calling', 'Complete the call first. That larger pot sets the maximum raise.'],
  ploRaise: ['Starting Pot + Three Matched Bets', 'Your first bet already covers the call portion of the pot-sized raise.'],
  ploHands: ['Deals × Six Pairs', 'Pick any two of four hole cards. Reversing their order gives the same pair.'],
  rake: ['Smaller Of Percentage Fee And Cap', 'Calculate the fee first, then check whether the cap limits it.'],
  net: ['(Gross Profit − Rake) ÷ Hands', 'Subtract the full fee before dividing across hands.'],
  rakedCall: ['Call ÷ (Final Pot − Rake)', 'The fee reduces what you can win. Keep the call amount unchanged.'],
  straddle: ['Both Blinds + Straddle', 'Your own raise is returned when everyone folds.'],
  straddleDepth: ['Stack ÷ Straddle', 'Use the live straddle as your unit.'],
  straddleCall: match,
  outs: ['Clean Outs ÷ Unseen Cards', 'With one card to come, count each winning river once.'],
  denial: ['Pot × Equity Given Up', 'The expected share depends on the folding player’s equity.'],
  combos: ['Pairs × 6 + Suited Classes × 4', 'A pocket pair uses two different suits. A suited hand uses one matching suit.'],
  range: ['Remaining Combos ÷ Original Combos', 'Remove blocked holdings from the numerator only.'],
  nut: ['Nut Combos ÷ All Combos In That Range', 'Use only the holdings in the range being measured.'],
  mix: ['Trials × Bet Probability', 'Count both endpoints of the betting interval. The result is an average.'],
  sample: ['Raises ÷ Included Decisions', 'Remove excluded decisions from the total first.'],
  rate: ['Bets ÷ (Bets + Checks)', 'Include checks in the total opportunities to bet.'],
  gap: ['Higher Equity − Lower Equity', 'The absolute gap is measured in percentage points.'],
  weighted: ['Add Each Equity × Its Weight', 'A simple average works only for equally weighted groups.'],
  lock: ['New Count − Old Count', 'A decrease has a negative sign.'],
  bluffEV: ['Fold Rate × Pot − Call Rate × Bet', 'Use the chance of getting called for the loss and the chance of a fold for the win.'],
};

// Method and reminder only. No answer, option or grade is needed for review.
export function catalogCoachingCue(kind) {
  if (!Object.hasOwn(tips, kind)) return null;
  const [method, reminder] = tips[kind];
  return { method, reminder };
}

export function catalogCoach(gameId, question, selectedId) {
  if (!question?.scenario?.isCatalogExercise || !question.scenario.isConceptQuestion ||
      !Object.hasOwn(lessons, gameId) || (question.gameId && question.gameId !== gameId)) return null;
  const matchId = /^curated_(.+)_L1_exercise_([0-9]|[12][0-9])_v1$/.exec(question.id);
  if (!matchId || matchId[1] !== gameId || !question.correctAnswer || !Array.isArray(question.options)) return null;
  const answer = question.options.find(option => option.id === question.correctAnswer)?.text;
  if (!answer || !question.explanation?.endsWith?.(' Result = ' + answer + '.')) return null;
  const [, ...topics] = lessons[gameId];
  const topic = topics[Number(matchId[2]) % topics.length];
  const cue = catalogCoachingCue(topic);
  if (!cue) return null;
  const { method, reminder } = cue;
  const selected = question.options.find(option => option.id === selectedId)?.text;
  const percentages = [selected, answer].every(value => /^\d+(?:\.\d{1,2})?%$/.test(value));
  const comparison = percentages && selected !== answer
    ? [selected, answer].map(label => ({ label, value: Number.parseFloat(label) })) : null;
  // Some overbets exceed 100%. A bounded percent bar would falsely clip them.
  return { method, reminder, comparison: comparison?.every(item => item.value <= 100) ? comparison : null };
}
