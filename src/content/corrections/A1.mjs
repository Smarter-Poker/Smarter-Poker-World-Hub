/**
 * Published corrections from the calculator audit, batch A1.
 * Each entry is a number a public tool showed that was wrong, and what it
 * shows now.
 */
export default [
  {
    id: 'late-reg-calculator-exact-icm-2026-12-17',
    date: '2026-12-17',
    title: 'Late-Registration Stack Value Is Now Exact ICM, Not A Fitted Curve',
    affected: ['/tools/late-reg-calculator'],
    whatWasWrong:
      'The Page Labelled A Fitted Curve (Field Remaining To The Power -0.235) As Malmuth-Harville ICM And Ignored Entries And Payouts. A $500 Entry With 200 Of 400 Left Showed $529.61 (+17.7%). Four Other Surfaces Used Four Other Formulas.',
    whatItSaysNow:
      'Exact Malmuth-Harville ICM With Equal Opponent Stacks On The Chosen Payout Ladder: The Same Entry Is Worth $464.76 (+3.3%). The Page, Markdown, Share Card, MCP Tool And Stream Command All Use One Module And State The Assumption.',
    guard: '__tests__/calculator-audit-A1.law.test.mjs',
  },
  {
    id: 'payout-calculator-honest-curve-2026-12-17',
    date: '2026-12-17',
    title: 'Payout Curve Relabelled As A House Estimate; Payouts Now Sum To The Pool',
    affected: ['/tools/payout-calculator'],
    whatWasWrong:
      'A House Curve Was Labelled Official TDA Standard. Payouts Could Exceed The Pool ($205 Paid From A $200 Pool With 2 Entries). The Money Bubble ICM Factor Was An Invented Formula (1.8x For A 9-Player SNG). One Link Gave Pools Of $5,825, $6,500 And $4,500 On Three Surfaces.',
    whatItSaysNow:
      'The Curve Is Named The Smarter.Poker Default Payout Curve, An Estimate. Payouts Always Sum Exactly To The Pool (2 Entries Pay $200). The Bubble Factor Is Exact Equal-Stack ICM (1.50x For That SNG). Every Surface Shows $5,825 For That Link.',
    guard: '__tests__/calculator-audit-A1.law.test.mjs',
  },
];
