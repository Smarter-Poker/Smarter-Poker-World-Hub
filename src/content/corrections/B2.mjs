const guard = '__tests__/calculator-audit-B2.law.test.mjs';
const date = '2026-12-17';

export default [
  {
    id: 'bounty-calculator-chip-equivalent-2026-12-17',
    date,
    title: 'PKO Bounty Chip Equivalent Is Now Computed From The Prize Split On Every Surface',
    affected: ['/tools/bounty-calculator'],
    whatWasWrong:
      'The Page Used A Fixed One Third Of A Starting Stack Whatever The Prize Split, And The Other Surfaces Used Different Formulas. For A $50 Bounty In A 50/50 Knockout With A 20,000 Stack The Page Showed 6,667 Chips, The Markdown Version 3,333 And The MCP Tool 10,000. The Stage Table Was Typed In And Did Not Match Any Formula (7,400, 14,800, 32,000 And 48,000 Chips).',
    whatItSaysNow:
      'Every Surface Computes Cash Won Now / Dollars Per Chip, Where A Chip Is Priced On The Regular Prize Pool Plus The Bounty Money Not Paid Out On Elimination. The Standard 50/50 Spot Is 6,667 Chips Everywhere, One Third Of A Starting Stack By Derivation, And It Changes When The Split Does (5,263 Chips With $70 Of Each Entry In The Regular Pool). The Table Is Generated, And The Page Has Inputs For Regular Pool Per Entry And The Share Paid Now.',
    guard,
  },
  {
    id: 'mystery-bounty-tracker-chip-equivalent-2026-12-17',
    date,
    title: 'Mystery Bounty Chip Value No Longer Carries A Hidden Multiplier',
    affected: ['/tools/mystery-bounty-tracker'],
    whatWasWrong:
      'For A $5,000 Average Envelope (1,000 Entries, 40,000 Stack, $300 Regular Pool Per Entry) The Page Showed 520,000 Chips (An Unexplained 0.78 Multiplier), The Shared-Link Summary 233,333 (0.35) And The MCP Tool 666,667. The Calling Discount Tile Used A Hidden Pot And Shove The User Never Entered, And The Markdown Table Listed 11.8%, 18.4% And 34.8% Required Equity That Fit No Spot.',
    whatItSaysNow:
      'All Surfaces Show 666,667 Chips ($5,000 / $0.0075 Per Chip). The Calling Tile Uses The Pot And Call You Enter (Default 100,000 Into 140,000: 41.7% To 11.0%). The Markdown Table Is Generated: 29.7%, 35.3% And 43.5% For A 150,000 Call Into 175,000.',
    guard,
  },
  {
    id: '3bet-calculator-pot-odds-2026-12-17',
    date,
    title: '3-Bet Pot Odds No Longer Subtract The Open Twice',
    affected: ['/tools/3bet-calculator'],
    whatWasWrong:
      'Pot Odds Offered To The Opener Were Too High: 35.7% For A 7.5 BB In-Position 3-Bet Over A 2.5 BB Open, And 39.5% For A 10 BB Out-Of-Position 3-Bet. The Reference Table Was Typed In (Pot Odds 29.4 / 33.3 / 31.9 / 35.7 / 32.3, MDF 40.0 / 33.3 / 36.4 / 31.0 / 35.0) And Matched Neither The Page Nor The Math. Shared Markdown Links Ignored The Page Inputs.',
    whatItSaysNow:
      'Pot Odds Are Call / (Pot Before The Call + Call): 30.3% (5 / 16.5) And 34.9% (7.5 / 21.5). The Table Is Generated: Pot Odds 30.3 / 34.9 / 31.3 / 34.5 / 32.3 And MDF 34.8 / 28.6 / 39.4 / 34.2 / 40.3. Sizes Are Labelled As A Standard Sizing Rule, Not Solver Output.',
    guard,
  },
  {
    id: 'iso-calculator-one-sizing-rule-2026-12-17',
    date,
    title: 'Isolation Raise Sizing Is One Rule On Every Surface',
    affected: ['/tools/iso-calculator'],
    whatWasWrong:
      'For 2 Limpers Out Of Position In A Live Game The Page Showed 7.5 BB (Pot 16.5, SPR 5.61) While The MCP Tool Showed 7.0 BB (Pot 15.5, SPR 6.00). The Stream Command Showed A 11.5 BB Pot And SPR 8.3 Where The Page Showed 10.5 And 9.05. Table Rows Were Typed In: 3 Limpers Out Of Position Live Read 20.5 BB And SPR 4.46.',
    whatItSaysNow:
      'One Function Feeds The Page, Markdown, MCP Tool And Stream Command: 7.5 BB, Pot 16.5, SPR 5.61, And 10.5 BB / 9.05. Both Tables Are Generated (3 Limpers Out Of Position Live: 19.5 BB, SPR 4.69). The Size Is Labelled Standard Sizing Rule.',
    guard,
  },
];
