export default {
  'push-fold-calculator': {
    method: 'Small Blind Vs Big Blind Is The Heads-Up Push Or Fold Nash Equilibrium. Every Other Seat Is An Approximate Chart: The Equilibrium Of A Simplified Game In Which At Most One Player Behind Calls.',
    notModelled: 'Overcalls, Unequal Stacks, Limps And Small Raises, ICM And Pay Jumps, Bounties, And Stacks Above 20 Big Blinds. Seats Other Than The Small Blind Are Not A Multi-Player Nash Solve.',
  },
  'heads-up-push-fold-calculator': {
    method: 'Nash Equilibrium Of Heads-Up Push Or Fold (Chip EV), Computed By Fictitious Play Over Preflop All-In Equity Enumerated Exactly Across All 1,712,304 Boards For Every Pair Of Hands.',
    notModelled: 'Limps And Small Raises, ICM And Pay Jumps, Bounties, And Stacks Above 20 Big Blinds. The Few Hands That Mix At Equilibrium Are Rounded To Push Or Fold.',
  },
  'blind-vs-blind-calculator': {
    method: 'Big Blind Required Equity Is (Size - 1) / (2 x Size) And Minimum Defence Frequency Is 1.5 / (Size + 1), Both Exact With No Ante. The Hand Chart Is An Approximate Hand-Score Rule Of Thumb.',
    notModelled: 'Rake, Antes, Postflop Play, Mixed Frequencies, 3-Bet Sizing, And The Small Blind Response To A 3-Bet. The Hand Chart Is Not A Solver Output.',
  },
};
