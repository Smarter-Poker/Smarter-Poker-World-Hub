// Calculator audit, batch D2: published numbers that were wrong, and what the
// tool says now. Guarded by __tests__/calculator-audit-D2.law.test.mjs.
export default [
  {
    id: '2026-12-17-rake-calculator-hidden-factor',
    date: '2026-12-17',
    title: 'Rake Calculator Used A Hidden Factor And Ignored The Rake Percentage',
    affected: ['/tools/rake-calculator'],
    whatWasWrong:
      'Hourly Rake Was Pots Won x (Cap x 0.82 + Promo), A Factor Shown Nowhere. The Rake Percentage Input Was Never Used, So 10% And 2% Both Gave $24.22 Per Hour At $2/$5. A Promo Drop Of $0 Was Charged As $2 And A Cap Of $0 As $6. The MCP Tool Used 0.86 ($22.91) And The Markdown Page 1.00 ($28.00) For The Same Game, And The !rake Command Quoted $13.80 Per Hour For A Game Whose Own Formula Gave $16.96.',
    whatItSaysNow:
      'An Estimate Built Only From Inputs You Can See: Rake Per Raked Pot = Min(Average Raked Pot x Rake %, Cap) + Promo Drop, Times Hands Per Hour x Share Of Hands Raked, Split Equally Across The Players (Or Your Own Raked Pots Won). $2/$5 At 10% To $6 + $2, $80 Pots, 28 Hands, 70% Raked, 9 Players Is $17.42 Per Hour (12.44 BB/100); At 2% It Is $7.84; With No Promo Drop $13.07. Every Surface Prints The Same Figure.',
    guard: '__tests__/calculator-audit-D2.law.test.mjs',
  },
  {
    id: '2026-12-17-straddle-calculator-steal-breakeven',
    date: '2026-12-17',
    title: 'Straddle Calculator Steal Breakeven Counted Money That Was Not In The Pot',
    affected: ['/tools/straddle-calculator'],
    whatWasWrong:
      'The Steal Breakeven Added An Invented Table VPIP x 2 x Straddle Term To The Pot, Showing 50.4% At $2/$5/$10 Where The $17 Actually In The Pot Gives 59.5%. The MCP Tool Showed 63.8% For A Different, Unstated Raiser. Reference Tables Listed Typed-In Flop SPRs (5.5 To 6.5, About 11.5, About 6.2) That No Stated Line Reproduced, And The Shared-Link Markdown Ignored The Chosen Straddle Type, Ante And Player Count ($120 Pool And 4.88 SPR Where The Link Said 9 x $25 = $225 And 2.56).',
    whatItSaysNow:
      'Steal Breakeven = Risk / (Risk + Dead Money In The Pot) For A Stated Raise: A Straddler Raising To $35 Risks $25 To Win $17 And Needs 59.5% Folds. Limpers Are An Explicit Count. Flop SPR Examples Are Computed With The Players Stated: $2/$5 Opened To $15 Heads Up Is 30.78, Straddled To $10 And Opened To $30 Is 14.48 Heads Up And 7.64 Four Ways. Shared Links Honour Type, Ante And Players.',
    guard: '__tests__/calculator-audit-D2.law.test.mjs',
  },
];
