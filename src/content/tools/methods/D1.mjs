export default {
  'side-pot-calculator': {
    method:
      'Standard Layered Side Pots: Every Contributor, Folded Or Not, Fills Each Layer Between Distinct Amounts; Only Players Still In The Hand Can Win A Layer; Only The Unmatched Excess Is Returned.',
    notModelled:
      'Who Wins Each Pot, Odd-Chip Rules For Split Pots, And Rake. A Dead Money Lump Is Treated As Antes And Blinds No Larger Than The Shortest All-In.',
  },
  'plo-bet-calculator': {
    method:
      'Standard Pot-Limit Rule: Raise To = Bet Faced + Pot After Calling = 3 x Last Bet + Trail Calls + Previous Pot. Bomb Pot Call EV = Average Board Equity x Final Pot - Bet.',
    notModelled:
      'Stacks Too Short For A Full Raise (Except In The Progression Table), House Rounding Rules, And Whether Potting Is A Good Play.',
  },
  'geometric-bet-calculator': {
    method:
      'Closed-Form Geometric Sizing G = (((P + 2S) / P)^(1/N) - 1) / 2, With MDF = 1 / (1 + G), Alpha = G / (1 + G) And Balanced Bluff Share = G / (1 + 2G).',
    notModelled:
      'Raises, Card Removal, Extra Early-Street Bluffs In A Multi-Street Plan, And Whether A Geometric Line Suits The Hand Or Board.',
  },
  'spr-calculator': {
    method:
      'SPR = Effective Stack / Pot, With Equal-Bet Sizing S = ((1 + 2 x SPR)^(1/N) - 1) / 2 For One, Two Or Three Called Streets.',
    notModelled:
      'Hand Strength, Ranges And Position. The Commitment Zones Are A Rule Of Thumb With Bands At SPR 2.5 And 6.5, Not A Solver Output.',
  },
  'multi-street-ev-calculator': {
    method:
      'Three-Street Decision Tree Using Your Own Fold Estimates; A Called Bet B Grows The Pot By 1 + 2B. Reference Tables Use MDF = 1 / (1 + B) Per Street.',
    notModelled:
      'The Opponent Raising, Equity Changing Street By Street, Bets Capped By The Stack, And Rake.',
  },
};
