export default {
  'bounty-calculator': {
    method:
      'Bounty Chips Equal Cash Won Now Divided By Dollars Per Chip, With A Chip Priced On The Regular Prize Pool Plus Bounty Money Not Paid On Elimination. Required Equity Equals Call Divided By Pot Plus Call Plus Bounty Chips.',
    notModelled:
      'ICM (Chips Are Valued At Their Share Of The Regular Pool), The Share Of A Progressive Bounty Added To Your Own Head, And Add-On Chips Sold At A Different Price.',
  },
  'mystery-bounty-tracker': {
    method:
      'Average Envelope Equals Remaining Bounty Pool Divided By Remaining Envelopes. Chips Equal That Average Divided By Regular Prize Pool Dollars Per Chip In Play.',
    notModelled:
      'ICM, The Spread Of Envelope Sizes Around The Average, And Any Change In Regular Pool Dollars Per Chip From Add-Ons.',
  },
  '3bet-calculator': {
    method:
      'Sizes Follow A Standard Sizing Rule (3x In Position, 4x Out Of Position, Plus 1x Per Caller), A Convention. Fold Equity, MDF, Pot Odds And SPR Are Exact Arithmetic On That Size.',
    notModelled:
      'Rake, Antes, The 3-Bettor Own Posted Blind, Cold Callers Continuing, And Hand Ranges. The Sizes Are Not Solver Output.',
  },
  'iso-calculator': {
    method:
      'Standard Sizing Rule, A Convention: 3 BB Online Or 4 BB Live, Plus 1 BB Per Limper, Plus 1.0 Or 1.5 BB Out Of Position, Plus 0.5 BB At 150 BB Or Deeper. Flop Pot And SPR Are Arithmetic.',
    notModelled:
      'Rake, Antes, Straddles And Multiway Flops. Flop Pot Assumes One Limper Calls And The Rest Fold, And Out Of Position Assumes Hero Is The Big Blind.',
  },
};
