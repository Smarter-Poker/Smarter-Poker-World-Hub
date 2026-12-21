/**
 * Corrections from the E1 batch of the 2026-12-17 calculator audit.
 * One entry per tool where a published number was actually wrong.
 */
const guard = '__tests__/calculator-audit-E1.law.test.mjs';

export default [
  {
    id: 'bankroll-buy-in-table-and-shared-links',
    date: '2026-12-17',
    title: 'Bankroll Buy-In Table Now Comes From The Risk Of Ruin Formula',
    affected: ['/tools/bankroll-calculator'],
    whatWasWrong:
      'The Reference Table Was Typed In And Disagreed With The Calculator Above It. 25 Buy-Ins Was Listed As 5% Risk Of Ruin For A 4.0 BB/100, 85 SD Player (The Formula Gives 6.28%), And 90 Buy-Ins As Under 1% For PLO4 (It Is 1.17%). Shared Links Using wr, sd And bi Rendered The Default 1.57% In Markdown.',
    whatItSaysNow:
      'Every Row Is Computed From The Winrate And Standard Deviation It States: 42 And 28 Buy-Ins For 6-Max, 15 And 10 For Live, 94 And 61 For PLO4, 126 And 82 For PLO5. Tournament Rows With No Formula Were Removed. A Shared 8 BB/100, 70 SD, 25 Buy-In Link Shows Under 0.05% Everywhere.',
    guard,
  },
  {
    id: 'variance-sample-sizes-and-drop-label',
    date: '2026-12-17',
    title: 'Variance Sample Sizes Recomputed And The Downswing Card Relabelled',
    affected: ['/tools/variance-calculator'],
    whatWasWrong:
      'The Page Quoted 137,088 Hands And A 12.0% Loss Chance For A 4.5 BB/100, 85 SD Player; Its Own Formula Gives 137,064 Hands And 11.8%. The Table Mixed Winrates Without Showing Them (522,000 Hands For PLO5 Matched No Stated Winrate). A Card Called An Ever-Reached Drop A Career Downswing Risk.',
    whatItSaysNow:
      'Quoted Figures Are Computed: 137,064 Hands And 11.8%. Each Table Row Shows Its Winrate And Standard Deviation (PLO5 At 5.0 BB/100 And 165 SD Is 418,350 Hands). The Card Reads Chance Of Ever Dropping This Far Below Today\'s Bankroll.',
    guard,
  },
  {
    id: 'winrate-confidence-route-and-hourly-mode',
    date: '2026-12-17',
    title: 'Winrate Confidence Links, Hourly Share Cards And Sample Size Corrected',
    affected: ['/tools/winrate-confidence-calculator'],
    whatWasWrong:
      'The Markdown Route Read winrate While The Page Wrote wr, So A 9 BB/100, 95 SD, 15,000-Hand Link Printed 5 BB/100 And [-10.20, +20.20]. The Share Card Ignored Hourly Mode And Showed [-16.98, +106.98] BB/100 For A $45/Hr Result. The FAQ Said 694,300 Hands; The Formula Gives 693,889.',
    whatItSaysNow:
      'The Same Link Prints 9 BB/100 And [-6.20, +24.20]. The Hourly Share Card Shows [-5.92, 95.92] $/Hr, Matching The Page. The FAQ And Table Say 693,889 Hands. In Hourly Mode The Sample Card No Longer Uses A Hidden 85 BB/100.',
    guard,
  },
  {
    id: 'poker-winrate-markdown-twin',
    date: '2026-12-17',
    title: 'Poker Winrate Markdown Now Computes What The Page Computes',
    affected: ['/tools/poker-winrate-calculator'],
    whatWasWrong:
      'The Markdown Version Was A Different Calculator With Different Parameters. A $9,000 Profit At A $5 Big Blind Over 300 Hours At 28 Hands Per Hour Rendered 8 BB/100 And $11.20/Hr Beside A Live Block Saying 21.43 BB/100 And $30.00/Hr. Two Table Cells Named 25.5 And 19.5 BB/100 As Crusher Winrates.',
    whatItSaysNow:
      'Markdown, Share Card And Page All Report 21.43 BB/100 And $30.00/Hr For That Input. Both Reference Tables Are Computed, With Crusher Benchmarks Of 10.0 And 8.0 BB/100 As On The Page, And One Loss Chance Corrected From 22.9% To 22.8%.',
    guard,
  },
  {
    id: 'staking-zero-roi',
    date: '2026-12-17',
    title: 'Staking Calculator Keeps A 0% ROI And $0 Cashes',
    affected: ['/tools/staking-calculator'],
    whatWasWrong:
      'An Explicit True Player ROI Of 0% Was Replaced By 25% On Link Load And In The API, So A 10% Share Of A $10,000 Package At 1.15x Showed +$100 Investor EV. Gross Cashes Of $0 In A Shared Link Became $24,000.',
    whatItSaysNow:
      'Zero Is Kept: The Same Share At 0% ROI Shows -$150 Investor EV, And $0 Cashes Settles At $0. The Core Staking Formulas Were Already Correct And Are Unchanged.',
    guard,
  },
];
