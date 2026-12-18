const guard = '__tests__/tax-figures-have-one-source.law.test.mjs';
const date = '2026-12-17';

export default [
  {
    id: 'tx2-w2g-poker-threshold-not-stated-as-settled',
    date,
    title: 'Pages No Longer State A 2026 Poker Form W-2G Threshold As Settled',
    affected: [
      '/research/annual-state-of-poker-2026',
      '/research/us-poker-player-tax-w2g-reporting-and-session-accounting-benchmark',
      '/poker-rooms/states',
      '/poker-rooms/corridors',
      '/poker-rooms/security-and-disputes-guide',
      '/learn/poker-as-a-business',
    ],
    whatWasWrong:
      'The Research Whitepaper, The Tax Statute Page, The State And Corridor Guides, The Security Guide And The Poker As A Business Guide Said Casinos Issue Form W-2G When A Poker Tournament Win Net Of The Buy-In Exceeds $5,000, As Settled Fact. The Poker As A Business Guide Also Said Both That The 2026 Threshold Is $2,000 And That Poker Over $5,000 Still Triggers A W-2G. The IRS Instructions For 2026 State A $2,000 General Minimum And Name No Separate Poker Figure.',
    whatItSaysNow:
      'Every Page Takes Its Wording From The Verified Tax Module: The 2026 Poker Figure Is To Be Confirmed, Because A $2,000 General Minimum Took Effect For 2026 Payments And It Is Not Settled Whether Poker Tournaments Stay At $5,000. The Statute Page Now Names Only Verified Backup Withholding (24%) And No Longer Claims 24% Regular Withholding Above $5,000.',
    guard,
  },
  {
    id: 'tx2-loss-rule-wording-and-worked-examples',
    date,
    title: 'Poker As A Business Guide Now States The 90% Loss Rule Correctly',
    affected: ['/learn/poker-as-a-business'],
    whatWasWrong:
      'The Guide Said Deductible Losses Are Capped At 90% Of Gross Gambling Winnings, And Its Table Said Losses (Plus Pro Expenses) Are Capped At 90% Of Winnings. The Rule Is 90% Of The Losses, Never More Than Winnings: A Player Who Won $300,000 And Lost $100,000 Deducts $90,000, Not Up To $270,000. The Non-Treaty Row Also Said 30% Withholding Applies Only Over $5,000.',
    whatItSaysNow:
      'Deductible Losses Are 90% Of Losses (Plus Pro Expenses), Never More Than Winnings. The Worked Examples Are Computed From The Tax Module: $200,000 Won And $200,000 Lost Deducts $180,000 And Leaves $20,000 Taxable; $300,000 Won And $250,000 Lost Deducts $225,000 And Leaves $75,000 Taxable Against $50,000 Of Real Profit. The 30% Row No Longer Names A Floor.',
    guard,
  },
  {
    id: 'tx2-tournament-withholding-is-backup-only',
    date,
    title: 'Corridor Guides No Longer Say 24% Is Withheld From Every Tournament Win',
    affected: ['/poker-rooms/corridors'],
    whatWasWrong:
      'Thirteen Travel Corridor Labels Said 24% Federal W-2G On Net Tournament Wins, Which Reads As Regular Withholding On Every Reportable Poker Tournament Win.',
    whatItSaysNow:
      'Per The IRS Instructions For Forms W-2G And 5754 (Revised January 2026), Regular Gambling Withholding Does Not Apply When The Payer Files Form W-2G For A Poker Tournament Winner; 24% Backup Withholding Applies Only If The Winner Gives No Taxpayer ID. Every Label Now Takes That Wording From The Tax Module.',
    guard: '__tests__/calculator-surfaces-state-their-method.law.test.mjs',
  },
];
