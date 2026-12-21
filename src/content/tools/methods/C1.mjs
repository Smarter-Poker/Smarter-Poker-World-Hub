export default {
  'poker-odds-calculator': {
    method: 'Exact Enumeration Of Every Remaining Board For The Listed Cards; Hand Classes Are Averaged Over Every Suit Pairing. Omaha Against A Random Hand Is Sampled With 2,000,000 Seeded Deals.',
    notModelled: 'Ranges, Betting And Fold Equity. Every Figure Is Hand Against Hand Or Hand Against One Random Hand.',
  },
  'outs-calculator': {
    method: 'Exact Hypergeometric Draw From 47 Unseen Cards On The Flop And 46 On The Turn. A Normal Call Is Priced Against The Next Card; The Two-Card Figure Applies Only To An All-In Call.',
    notModelled: 'Outs That Hit And Still Lose, Redraws Against You, Known Dead Cards And Money Won On Later Streets.',
  },
  'plo-outs-calculator': {
    method: 'Hit Probability Is Exact Hypergeometric From 45 Unseen Cards On The Flop And 44 On The Turn. Example Out Counts And Equity Against Top Set Are Enumerated Card By Card.',
    notModelled: 'Redraws And Future Betting. Hit Probability Is Not Equity, And No Discount Is Applied To Non-Nut Outs.',
  },
  'who-wins-calculator': {
    method: 'Best Five Of Seven Cards Per Player Under Standard High-Hand Rankings. Suits Never Break Ties And Duplicate Cards Are Refused.',
    notModelled: 'Omaha, Short Deck, Hi-Lo Games And Side Pots.',
  },
  'multiway-all-in-calculator': {
    method: 'With Hole Cards, Every Remaining Board Is Dealt Once And Each Pot Goes To The Best Hand Among Only Its Eligible Players. Without Cards, You Type One Equity Set Per Pot.',
    notModelled: 'Fold Equity, Rake, Bounties And ICM. Net EV Is In Chips.',
  },
  'pot-odds-calculator': {
    method: 'Required Equity Is Bet / (Pot + 2 x Bet), MDF Is Pot / (Pot + Bet), Bluff Share Is Bet / (Pot + 2 x Bet), And Draw Odds Are Exact Hypergeometric.',
    notModelled: 'Implied Odds, Raises, Rake And Range Composition. MDF And Bluff Share Are Indifference Points, Not Solver Output.',
  },
  'bluff-catching-calculator': {
    method: 'Bluff Share Is Bluff Combos Over All Betting Combos After Blockers; Call EV Is Share x (Pot + Bet) Minus (1 - Share) x Bet. The Blocker Percent Removes Value Combos On Every Surface.',
    notModelled: 'Ties, Raises And Rake. Combo Counts And Blocker Percentages Are Your Own Estimates.',
  },
  'board-texture-analyzer': {
    method: 'Suit Texture, Pairing And Draw Density Are Exact Counts Over All 1,176 Unseen Two-Card Holdings. The C-Bet Mix Is An Approximate Rule Of Thumb By Board Class.',
    notModelled: 'Actual Ranges, Stack Depth, Turn And River. The C-Bet Mix Is Not Computed From Ranges And Is Not Solver Output.',
  },
};
