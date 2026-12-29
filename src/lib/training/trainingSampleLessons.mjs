// Public teaching examples. Keep them independent of the private grading bank,
// answer keys, session progress and awards. Each example teaches one small skill.
const clips = {
  call: 'price-a-draw',
  action: 'your-turn',
  pot: 'chips-and-side-pots',
  position: 'six-max-positions',
  raise: 'facing-raises-3bets-and-squeezes',
  stacks: 'tournament-stacks-and-push-fold',
  bubble: 'icm-money-bubble-and-final-tables',
  formats: 'poker-formats-and-goals',
  spr: 'stack-to-pot-ratio-commitment',
  value: 'value-betting-pot-control-and-raises',
  read: 'semi-bluffs-blockers-and-river-reads',
  range: 'starting-hand-chart-and-dominance',
  flop: 'flop-textures-and-range-advantage',
  bet: 'continuation-betting-and-multiway',
  live: 'etiquette-and-floor-safety',
  adjust: 'player-archetypes-and-exploits',
  budget: 'play-budget-variance-and-ev-review',
  reset: 'tilt-reset-and-session-ritual',
  notes: 'four-step-hand-checklist-and-logging',
};

// Each row supplies the games, a related Academy film, a principle, the
// situation shown on the table, the prompt, two choices and a worked answer.
const examples = [
  ['cash-001 spins-001', 'pot', 'Count each player’s total contribution once.', 'Small Blind 1 | Big Blind 2 | Button Raises To 6', 'The Small Blind Folds. Only The Big Blind Calls. Pot Before Rake?', '13', '15', 'The big blind adds 4 to reach 6. The pot is 1 + 6 + 6 = 13. Adding the blind again would count it twice.'],
  ['cash-003', 'call', 'Your break-even equity is the share of the final pot you pay to call.', 'Pot 100 | All-In Bet 50 | Call 50', 'Two Players, No Fees. What Share Do You Pay?', '25%', '33.3%', 'Your call makes the final pot 200. Divide 50 by 200. Using 150 leaves out your own call.'],
  ['mtt-001 mtt-019', 'stacks', 'When facing an all-in, divide your call by the final pot to find break-even chip equity.', 'Pot 60 | All-In 20 | You Cover', 'Heads Up Without Fees, What Equity Breaks Even In Chips?', '20%', '25%', 'The final pot is 60 + 20 + 20. Calling 20 to play for 100 requires 20% equity. Tournament payout pressure can change the decision.'],
  ['cash-004', 'value', 'Count the extra chips won when a worse hand calls.', 'River Bet 40 | Called Half The Time', 'You Always Win. Average Extra Chips Over Checking Back?', '20', '40', 'Half the time you win 40 extra. The rest of the time you win the same pot as a check.'],
  ['cash-005', 'pot', 'For a pot-sized raise, call first, then raise by the new pot.', 'Pot 60 | Bet 20 | Your Call 20', 'With Plenty Behind And Nothing In This Street, Raise To How Much In Total?', '120', '100', 'The call makes the pot 100. Add that raise to your own 20 call to reach 120.'],
  ['cash-007 cash-008 mtt-009 mtt-010', 'raise', 'Count each increase in the preflop price after the big blind.', 'Big Blind 2 | Open To 6 | Reraise To 18', 'What Is The Raise To 18 Called?', '3-Bet', '4-Bet', 'The big blind sets the first price. The open is the second and the reraise is the third.'],
  ['cash-009 adv-011 cash-024 mtt-007', 'spr', 'For stack-to-pot ratio, divide the smaller remaining stack by the pot.', 'Pot 20 | You 100 | Rival 60', 'Heads Up, What Is The Ratio?', '3', '5', 'Only 60 more can be matched by both players. Divide 60 by 20.'],
  ['cash-010 mtt-008 mtt-016', 'stacks', 'Measure a stack in big blinds by dividing by the big blind.', 'Stack 900 | Blinds 50 / 100', 'How Many Big Blinds?', '9', '18', 'Use the larger blind. 900 divided by 100 is 9.'],
  ['cash-011 cash-023 hand-lab', 'call', 'Count unseen cards once. Subtract your two cards and the four board cards.', 'Turn | 9 Clean Outs | One Card To Come', 'With No Other Known Cards In Hold’em, What Is The Chance Of Hitting?', '9 / 46', '9 / 47', 'There are 52 − 6 = 46 unseen cards on the turn. On the flop there were 47.'],
  ['cash-012 adv-006', 'budget', 'Call value is your share of the final pot minus the call.', 'Pot 100 | Bet 50 | Equity 30%', 'Heads Up On The River With No Rake, What Is Calling Worth Over Folding?', '+10', '−5', 'After your call there are 200 chips. Your share is 60 on average. Subtract 50 to get 10.'],
  ['cash-013 adv-014', 'bet', 'Compare the bet to the pot before the bet.', 'Turn Pot 80 | Bet 40', 'What Fraction Of The Pot Was Bet?', 'Half', 'One Third', '40 is half of 80. The 120 total includes the new bet.'],
  ['cash-014 mtt-021 spins-006', 'value', 'A raise to a number includes the amount needed to call.', 'Your Bet 20 | Raise To 60', 'How Many More Chips To Call?', '40', '60', 'You already put in 20 this street. Add 40 to match 60.'],
  ['cash-015', 'value', 'An overbet exceeds the pot before betting.', 'River Pot 80 | Bet 100', 'Is This An Overbet?', 'Yes', 'No', '100 divided by 80 is 1.25. The bet is 125% of the pot.'],
  ['cash-016 mtt-020', 'pot', 'Only chips matched by all three players go in the main pot.', 'All-In Totals | 10 | 30 | 30', 'With No Other Chips Or Rake, How Big Is The Main Pot?', '30', '70', 'Three players match 10 each. The two larger stacks play for a side pot of 40.'],
  ['cash-017 cash-020 quiz-gauntlet', 'pot', 'Deduct the table fee once from the gross pot.', 'Gross Pot 200 | Fee 5% | Cap 6', 'How Many Chips Remain?', '194', '190', 'Five percent of 200 is 10. The fee stops at 6, leaving 194.'],
  ['cash-018 mtt-017 spins-003', 'action', 'Credit chips already posted toward the amount to call.', 'Big Blind 2 | Raise To 7', 'How Many More Does The Big Blind Need To Call?', '5', '7', 'The 2 already posted counts toward 7. Only 5 more are needed.'],
  ['cash-019', 'live', 'A live straddle sets a new price before the cards are dealt.', 'Blinds 1 / 2 | Live Straddle 4', 'With Nothing Posted And No Raise, What Does It Cost To Call?', '4', '2', 'The live straddle has already increased the price to 4.'],
  ['cash-025', 'call', 'Use the final pot after the fee when pricing a call.', 'Pot 105 | Bet 50 | Fee 5', 'Heads Up On The River, What Equity Breaks Even On A Call?', '25%', '20%', 'The amount available is 105 + 50 + 50 − 5 = 200. Your call costs 50, one quarter.'],
  ['cash-002', 'bet', 'A continuation bet is a follow-up bet by the earlier aggressor.', 'Button Raises | Big Blind Calls | Flop Checks To Button', 'Whose Flop Bet Would Be A Continuation Bet?', 'Button', 'Big Blind', 'The button made the last raise before the flop. The big blind only called.'],
  ['cash-006', 'position', 'After the flop, the button acts last when still in the hand.', 'Flop | Big Blind Checks | Button To Act', 'What Ends This Betting Round Immediately?', 'Check Back', 'Bet', 'Checking back closes the round. A bet gives the blind another decision.'],
  ['cash-021 adv-005 adv-019 mixed-strategy-lab', 'bet', 'A mixed strategy divides actions across similar decisions.', 'Example Mix | Bet 30% | Check 70%', 'Across 20 Trials, How Many Bets Are Expected?', '6', '14', '20 × 0.30 = 6 expected bets. The actual count can vary.'],
  ['cash-022', 'flop', 'A paired board has two cards of one rank.', 'Ks | 8h | 8c', 'Which Rank Is Paired?', 'Eight', 'King', 'Two eights appear in different suits. There is only one king.'],
  ['adv-002', 'read', 'A card in your hand removes it from every opponent’s possible holdings.', 'You Hold As Kd', 'Can A Rival Hold As Qs?', 'No', 'Yes', 'There is only one ace of spades in the deck. Changing its suit changes which hands you block.'],
  ['adv-004 adv-013', 'range', 'Count each pair of remaining cards once, in either order.', 'Known Card Ac | Remaining As Ah Ad', 'How Many Pocket Ace Combinations Remain?', '3', '6', 'Spades with hearts, spades with diamonds, and hearts with diamonds. Reversing the order adds no hands.'],
  ['mtt-002 mtt-014', 'bubble', 'In the Independent Chip Model, first-place probability equals your chip share.', 'Your Stack 50 | Other Stacks 30 And 20', 'Chance Of First Place Under This Model?', '50%', '33.3%', 'You hold 50 of 100 chips. The model uses chip share, even with three players left.'],
  ['mtt-003 mtt-025', 'bubble', 'For a call with no ties, divide what you risk by the full payout swing.', 'Fold 40 | Win 60 | Lose 10', 'What Win Rate Breaks Even In Payout Units?', '60%', '40%', 'Folding keeps 40. You risk 30 to gain 20. Divide 30 by the full swing of 50.'],
  ['mtt-004 mtt-013 final-table-sim', 'bubble', 'Each payout replaces your previous guarantee.', 'Now 30 | Next 45 | Then 70', 'How Much More Do You Secure By Climbing Both Steps?', '40', '70', 'You already have 30 guaranteed. The two increases are 15 and 25.'],
  ['mtt-005', 'formats', 'A progressive bounty can split between immediate payment and a larger bounty on you.', 'Bounty 80 | Paid Now 25%', 'How Much Is Added To Your Bounty If The Rest Rolls Over?', '60', '20', 'One quarter of 80 is paid now. The other three quarters stay in play.'],
  ['mtt-006', 'bubble', 'A satellite awards identical seats to all remaining qualifiers.', 'Players 12 | Seats 9', 'With No New Entries, How Many More Players Must Bust?', '3', '4', 'At nine left everyone qualifies. Subtract 9 from 12.'],
  ['mtt-011', 'stacks', 'A single big blind ante is paid once per orbit along with the blinds.', 'Blinds 50 / 100 | Big Blind Ante 100', 'What Does One Orbit Cost If You Fold Every Hand At These Blinds?', '250', '150', 'Pay the small blind once, then the big blind and ante together. 50 + 100 + 100 = 250.'],
  ['mtt-012 spins-009', 'stacks', 'A stack covers another if it can match every chip in that stack.', 'You 40 | Left 30 | Right 65', 'Which Stack Do You Cover?', 'Left', 'Right', 'Your 40 can match 30. The player with 65 covers you.'],
  ['mtt-015 spins-004', 'bubble', 'Heads up, both players have secured second prize. Only the difference is left to contest.', 'First 90 | Second 50 | Equal Stacks', 'Under The Independent Chip Model, What Is Your Expected Prize?', '70', '45', 'Start with 50 guaranteed. Equal stacks give you half the extra 40 on average.'],
  ['mtt-018 spins-008 adv-007', 'read', 'If a bluff always loses when defended, divide risk by risk plus reward.', 'Pot 60 | Bluff 30', 'Ignoring Rake, How Often Must Everyone Fold To Break Even?', 'One Third', 'Half', 'One success wins 60. That offsets two losses of 30, so one success in three is enough.'],
  ['mtt-022', 'stacks', 'Use the same time unit for both the level and the hands.', '3 Minutes Left | 24 Seconds Per Hand', 'How Many Complete Hands Fit With No Pauses?', '7', '8', 'Three minutes is 180 seconds. Seven hands take 168 seconds. Eight need 192.'],
  ['mtt-023 tournament-prep', 'formats', 'Only the prize portion of each entry counts toward the guarantee.', 'Entry 11 | Fee Included 1 | Guarantee 100', 'With Eight Entries, What Amount Is Missing From The Pool?', '20', '12', 'Each entry contributes 10 after fees. Eight entries provide 80 of the guaranteed 100.'],
  ['mtt-024', 'value', 'A half-pot bet and matching call double the current pot.', 'Flop Pot 10 | Half Pot Each Street', 'Heads Up With No Rake, What Is The Pot After Three Called Bets?', '80', '40', 'After the flop you have 20. After the turn, 40. After the river, 80.'],
  ['spins-002 spins-010', 'formats', 'Apply the multiplier before the prize split.', 'Entry 10 | Multiplier 5 | First Gets 80%', 'What Does The Winner Receive?', '40', '50', 'The pool is 50. First gets four fifths of that pool, leaving 10 for the other prizes.'],
  ['spins-005', 'stacks', 'When the big blind doubles, the same stack buys half as many blinds.', 'Stack 800 | Big Blind 50 Then 100', 'How Many Big Blinds After The Increase?', '8', '16', '800 divided by the new big blind of 100 is 8. The previous depth was 16.'],
  ['spins-007', 'bubble', 'With equal prizes for the top two, add the chances of first and second.', 'First 30% | Second 25%', 'What Is The Chance Of A Prize?', '55%', '30%', 'You can finish in either paid place. These outcomes cannot happen together, so add both chances.'],
  ['adv-001 adv-015 study-group', 'adjust', 'Count only decisions where the action was available.', '10 Hands | 8 Chances To Raise | 4 Raises', 'What Was The Raise Rate When Possible?', '50%', '40%', 'Four of eight chances became raises. Including the other two hands would dilute the rate.'],
  ['adv-003 adv-016', 'adjust', 'Compare an adjusted model with the original using the same sample size.', 'Original Folds 40% | New Model 55%', 'Across 100 Decisions, How Many Extra Folds Are Expected?', '15', '55', 'The model increases expected folds from 40 to 55. The difference is 15.'],
  ['adv-008 adv-020', 'range', 'Weight each group by its share of the range.', '75% At 60% Equity | 25% At 20% Equity', 'What Is The Combined Equity?', '50%', '40%', 'Three quarters of 60 plus one quarter of 20 gives 45 + 5 = 50. Equal weights would give 40.'],
  ['adv-009 adv-017', 'flop', 'The nuts are the best possible hand. Count how often that hand appears in the range.', '20 Equally Likely Holdings | 2 Make The Nuts', 'How Often Does This Range Have The Nuts?', '10%', '20%', 'Two of twenty is one in ten, or 10%.'],
  ['adv-010', 'range', 'Remove holdings that contain a card already on the board.', 'Initial Holdings 20 | Blocked Holdings 5', 'What Percentage Remains?', '75%', '25%', '15 remain out of 20. The 25% represents the removed holdings.'],
  ['adv-012', 'read', 'If any defense beats a bluff, the defense rate and fold rate add to 100%.', 'Pot 100 | Bluff 50 | No Rake', 'How Often Must You Defend To Make This Bluff Break Even?', 'Two Thirds', 'One Third', 'One fold wins 100 for the bluffer. Two defenses cost the bluffer 50 each, balancing that win.'],
  ['adv-018 bluff-catcher', 'read', 'When you beat only bluffs, your equity is the bluff share among bets.', 'Pot 60 | River Bet 30 | No Ties', 'Heads Up With No Rake, What Bluff Share Makes A Call Break Even?', '25%', '33.3%', 'You pay 30 for a final pot of 120. Winning one time in four breaks even.'],
  ['psy-001', 'reset', 'Use the urge to chase losses as a signal to pause.', 'Lost A Pot | Urge To Win It Back', 'What Helps Stop A Chase?', 'Step Away', 'Play Faster', 'Stepping away breaks the rush. Speeding up leaves less room to reconsider.'],
  ['psy-002', 'reset', 'Use the same short review routine before committing chips.', 'Strong Hand | Tempted To Rush', 'What Keeps Timing Consistent?', 'Review As Usual', 'Act Instantly', 'A consistent check prevents hand strength alone from setting your pace.'],
  ['psy-003', 'budget', 'Evaluate the information you had before the last card.', 'Ahead On Turn | Lost On River', 'What Belongs In A Turn Review?', 'Odds Then', 'River Result', 'A later card changes the outcome. It was unknown when you acted.'],
  ['psy-004', 'notes', 'Return to facts when pressure builds.', 'Crowded Table | Clock Running', 'Which Detail Matters To A Call?', 'Bet Size', 'Crowd Noise', 'The price affects the decision. Noise adds stress without changing the price.'],
  ['psy-005', 'reset', 'Waiting a long time does not improve the next deal.', 'Several Folds | Another Weak Hand', 'What Should Guide You?', 'Current Spot', 'Time Waiting', 'Review the cards and position again. Earlier folds create no obligation to enter.'],
  ['psy-006', 'notes', 'Rebuild the betting sequence when attention slips.', 'Missed Action | Chips In Front', 'How Can You Confirm The Price?', 'Ask The Dealer', 'Guess', 'Confirm the current bet before acting. A guess can miss a raise.'],
  ['psy-007', 'budget', 'Review choices using evidence available at the time.', 'Poor Price | Lucky Win', 'Does Winning Alone Prove A Good Call?', 'No', 'Yes', 'A poor call can win. Review the price and chances as they stood then.'],
  ['psy-008', 'adjust', 'Confidence in a read grows with comparable observations.', 'One Raise | Unknown Opponent', 'Enough To Label This Player Aggressive?', 'No', 'Yes', 'One strong hand could explain that raise. Look for a pattern in similar situations.'],
  ['psy-009', 'reset', 'If the stakes cause distress, stepping away is always an option.', 'Racing Heart | Stakes Feel Too High', 'Which Action Reduces Exposure?', 'End Session', 'Keep Playing', 'Stopping protects your limits. Staying at uncomfortable stakes can add pressure.'],
  ['psy-010', 'reset', 'Separate facts from the urge to prove a point.', 'Opponent Taunts You | You Face A Bet', 'Which Is A Reason To Pause?', 'Feeling Insulted', 'Knowing The Pot', 'The insult can trigger a reaction. The pot is useful information about the hand.'],
  ['psy-011', 'reset', 'Repeated lapses can signal fatigue.', 'Missed A Raise | Misread The Board', 'What Comes First?', 'Take A Break', 'Speed Up', 'A break gives you room to assess fatigue. Faster decisions reduce checking time.'],
  ['psy-012', 'notes', 'A practiced read can be supported by specific observations.', 'Sudden Urge To Call', 'Which Supports A Read?', 'Repeated Pattern', 'Urgency Alone', 'A repeated pattern gives you something to evaluate. Urgency alone gives no evidence.'],
  ['psy-013', 'adjust', 'Compare a tell against that player’s usual behavior.', 'Rival Shakes | Always Shakes', 'Is Shaking New Evidence?', 'No', 'Yes', 'An unchanged habit gives no new information about this hand.'],
  ['psy-014', 'budget', 'Protect money needed for essentials.', 'Play Limit Reached | Bills Due', 'What Preserves Your Budget?', 'Stop', 'Borrow To Play', 'Stopping honors the limit. Borrowing puts more money at risk.'],
  ['psy-015', 'reset', 'A win does not cancel a limit.', 'Ahead Today | Planned Stop Time', 'Which Choice Follows Your Plan?', 'Stop On Time', 'Extend After Win', 'A scheduled stop still applies while ahead. A winning streak cannot predict the next hand.'],
  ['psy-016', 'budget', 'Results can swing across a short sample.', 'Three Losses | Same Decision', 'Do Three Losses Alone Prove A Flaw?', 'No', 'Yes', 'Check the decisions separately. Even sound choices can lose several times.'],
  ['psy-017', 'notes', 'Write down the decision and its context while you remember.', 'Hand Finished | Review Tomorrow', 'Which Note Helps Rebuild The Spot?', 'Stacks And Bets', 'Winner Only', 'Stacks and bets preserve the choices available. The winner alone tells you little.'],
  ['psy-018', 'adjust', 'Other players can see your actions but usually cannot see folded cards.', 'Three Raises | No Showdowns', 'What Did Observers Actually See?', 'Aggression', 'Three Aces', 'Observers saw three raises. They cannot know the cards behind them.'],
  ['psy-019', 'notes', 'Recheck the latest action even in familiar spots.', 'Usual Play Is Call | New Reraise', 'What Should You Check Again?', 'Current Price', 'Prior Result', 'The raise changes the cost. The previous hand cannot tell you the new price.'],
  ['psy-020', 'reset', 'Stop when several signals make calm decisions difficult.', 'Fatigue | Anger | Urge To Chase', 'Which Action Ends The Risk Now?', 'Leave The Game', 'Change Tables', 'A new table still exposes you to the same triggers. Leaving gives you time to recover.'],
];

const byGame = new Map();
for (const [ids, film, principle, scene, question, answer, alternative, why] of examples) {
  for (const id of ids.split(' ')) {
    if (byGame.has(id)) throw new Error('Duplicate Training sample ' + id);
    const choices = [answer, alternative];
    if (byGame.size % 2) choices.reverse();
    byGame.set(id, { clipSlug: clips[film], principle, facts: scene.split(' | '), question, answer, choices, why });
  }
}

export function trainingSampleLesson(gameId) {
  return byGame.get(gameId) || null;
}
