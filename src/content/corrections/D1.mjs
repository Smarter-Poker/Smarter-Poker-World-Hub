export default [
  {
    id: 'side-pot-folded-chips-layered',
    date: '2026-12-17',
    title: 'Side Pot Calculator Put Every Folded Chip Into The Main Pot',
    affected: ['/tools/side-pot-calculator'],
    whatWasWrong:
      'All Dead Money Was Added To The Main Pot. With All-Ins Of 100, 500 And 500 Plus A Player Who Folded After Putting In 300, The Page Showed A 600 Main Pot And An 800 Side Pot. The MCP Tool Also Refunded 200 To A Folded Player.',
    whatItSaysNow:
      'Folded Chips Are Layered Like Any Others: Main Pot 400, Side Pot 1,000. Each Player Can Be Marked Folded, A Folded Player Is Never Refunded, And Only The Unmatched Excess Returns To The Live Player Who Bet It.',
    guard: '__tests__/calculator-audit-D1.law.test.mjs',
  },
  {
    id: 'plo-pot-raise-hero-chips-and-blinds',
    date: '2026-12-17',
    title: 'Pot-Limit Raise Understated When The Raiser Already Had Chips In, And Blind Presets Overstated',
    affected: ['/tools/plo-bet-calculator'],
    whatWasWrong:
      'The Markdown And MCP Versions Subtracted Twice The Raiser\'s Chips: An Opener Facing A 12 BB 3-Bet Was Told 30.5 BB. The Page\'s Blind Presets Counted The Big Blind Twice (4.5 BB For A Pot Open) And One Table Row Said 8.5 BB.',
    whatItSaysNow:
      'One Function Gives 37.5 BB For The 4-Bet, 3.5 BB For A Pot Open, 4.5 BB Over One Limper, 19.0 BB For The Squeeze And A 7.5 BB Pot When The Big Blind Calls An Open. Every Table Row Is Computed.',
    guard: '__tests__/calculator-audit-D1.law.test.mjs',
  },
  {
    id: 'geometric-bluff-share-not-alpha',
    date: '2026-12-17',
    title: 'Geometric Bet Calculator Labelled Alpha As The Balanced Bluff Ratio',
    affected: ['/tools/geometric-bet-calculator'],
    whatWasWrong:
      'G / (1 + G), The Fold Frequency A Bluff Needs, Was Shown As The Balanced Bluff Ratio: 50.0% For A Pot-Sized Bet And 51.6% For The Default Spot. The Markdown Route Ignored The 2-Street Mode And Showed 106.8% Instead Of 227.7%.',
    whatItSaysNow:
      'Balanced Bluff Share Of The Betting Range Is G / (1 + 2G): 33.3% For A Pot-Sized Bet And 34.1% For The Default Spot. Alpha Is Shown Separately Under Its Own Name, And Shared Links Keep Their Mode.',
    guard: '__tests__/calculator-audit-D1.law.test.mjs',
  },
  {
    id: 'spr-reference-table-three-street-column',
    date: '2026-12-17',
    title: 'SPR Reference Table Had Three Wrong 3-Street Sizes',
    affected: ['/tools/spr-calculator'],
    whatWasWrong:
      'A Typed-In Table Showed 70.1% At SPR 6.5, 99.3% At SPR 13 And 121.0% At SPR 20, And Described SPR 1.0 With Numbers That Make SPR 1.73. The Markdown Route Ignored The Stack In A Shared Link And The MCP Tool Used Different Zone Bands.',
    whatItSaysNow:
      'The Table Is Computed From The Formula: 70.5%, 100.0% And 122.4%. Shared Links Keep Their Stack, And Every Surface Uses The Same Rule Of Thumb Bands At SPR 2.5 And 6.5.',
    guard: '__tests__/calculator-audit-D1.law.test.mjs',
  },
  {
    id: 'multi-street-reference-tables',
    date: '2026-12-17',
    title: 'Multi-Street Barrel Reference Tables Did Not Match The Calculator',
    affected: ['/tools/multi-street-ev-calculator'],
    whatWasWrong:
      'The Page Table Showed 16.25x Pot Growth For A 50% / 75% / 125% Line. The Markdown Benchmark Showed 40.9, 65.3 And 82.0 BB Risked With 24.4%, 17.8% And 19.2% Reaching Showdown. A Shared Link With A 0% Fold Rate Was Restored As 32%.',
    whatItSaysNow:
      'Tables Are Computed: 17.50x Growth, And For A 10 BB Pot 43.1, 67.6 And 75.7 BB Risked With 25.9%, 19.1% And 18.1% Reaching Showdown At Minimum Defence Frequency. Zero Is Kept As Zero.',
    guard: '__tests__/calculator-audit-D1.law.test.mjs',
  },
];
