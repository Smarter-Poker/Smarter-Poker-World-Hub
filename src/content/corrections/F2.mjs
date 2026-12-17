// Calculator audit, batch F2: published numbers that were wrong and what they say now.
const guard = '__tests__/calculator-audit-F2.law.test.mjs';

export default [
  {
    id: 'home-game-director-payouts-fit-the-field-and-the-pool',
    date: '2026-12-17',
    title: 'Home Game Director Payouts Now Fit The Field And Add Up To The Prize Pool',
    affected: ['/tools/home-game-director'],
    whatWasWrong:
      'A 2-Player Game Was Shown Three Paid Places (A $100 Pool Paid 50 / 30 / 20). Each Place Was Rounded Alone, So 69 Of 195 Tested Pools Were Off By $1: 3 Players At $15 Paid 23 + 14 + 9 = $46 From A $45 Pool. A Freezeout Link With Rebuys=0 Reopened As 3 Rebuys, And The Share Card Said $900 Where The Page Said $800.',
    whatItSaysNow:
      'Heads-Up The Winner Takes All, 3 Players Pay 2 Places (65 / 35), 4 To 14 Pay 3 (50 / 30 / 20), 15 Or More Pay 4 (45 / 27 / 16 / 12). Amounts Use Largest-Remainder Rounding: 3 Players At $15 Pay 29 + 16 = $45. Zero Rebuys Stay Zero, And Page, Share Card And Markdown Share One Set Of Defaults ($800).',
    guard,
  },
  {
    id: 'home-game-kit-tubes-add-up-to-the-buy-in',
    date: '2026-12-17',
    title: 'Home Game Chip Tubes Now Add Up To The Buy-In They Name',
    affected: ['/tools/home-game-kit'],
    whatWasWrong:
      'The $0.25/$0.50 "$50 Buy-In" Tube Was 12 x $0.25 + 17 x $1 + 4 x $5 = $40. The Markdown Version Listed Different Tubes, One Needing 208 Red Chips From 200. A 300-Chip Set For 10 Players Showed 395 Recommended Chips And No Shortfall. T25,000 Was Labelled 250 BB.',
    whatItSaysNow:
      'The Tube Is Solved As 12 x $0.25 + 17 x $1 + 6 x $5 = $50, And Page, Markdown And MCP Use The Same Solver. The Case Split Always Adds Up To The Case; 10 Players On A 300-Chip Set Reads 60 Chips Short, Seats 8 At Most. T25,000 Is 125 BB At 100/200.',
    guard,
  },
  {
    id: 'home-game-kit-royal-flush-seven-card-odds',
    date: '2026-12-17',
    title: 'Royal Flush Odds Are Now Labelled For 5 Cards And 7 Cards Separately',
    affected: ['/tools/home-game-kit'],
    whatWasWrong:
      'The Hand Rankings Card Showed "Royal Flush 1 In 649,740 (7-Card)". 649,740 Is The 5-Card Figure. Three Neighbouring 7-Card Figures Were Slightly Off: Straight Flush 3,590, Flush 33.0, Straight 21.7.',
    whatItSaysNow:
      'Two Columns Counted From The Deck: 5 Cards Dealt (Royal Flush 1 In 649,740) And Best 5 Of 7 (4,324 Of 133,784,560 Hands, 1 In 30,940). 7-Card Straight Flush 1 In 3,591, Flush 1 In 33.1, Straight 1 In 21.6.',
    guard,
  },
  {
    id: 'mixed-game-placards-markdown-keeps-the-orbit',
    date: '2026-12-17',
    title: 'Mixed Game Markdown Now Keeps The Hands Per Game From A Shared Link',
    affected: ['/tools/mixed-game-placards'],
    whatWasWrong:
      'The Markdown Route Dropped The Orbit Value, So A Link Shared With 6 Hands Per Game Read "Switching Every 8 Hands".',
    whatItSaysNow: 'A Link With Orbit=6 Reads "Switching Every 6 Hands", Matching The Page.',
    guard,
  },
];
