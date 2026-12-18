const guard = '__tests__/matchup-prose-numbers-are-computed.law.test.mjs';
const date = '2026-12-17';

export default [
  {
    id: 'mu-matchup-prose-flop-rates-computed',
    date,
    title: 'Matchup Page Flop Hit Rates And Conditional Equities Are Now Computed Exactly',
    affected: ['/tools/poker-odds-calculator', '/learn/matchups'],
    whatWasWrong:
      'Outside The Headline Figures, Every Number In The Matchup Write-Ups Was Typed By Hand And Never Checked. A Set Was Said To Flop 11.76% Of The Time Even Though Both Hands Are Dead Cards (It Is 12.23%), An Ace Was Said To Flop 22.55% Against KK Vs AKs (It Is 17.96%), And AA Vs KK Said Top Set Kings Leaves AA With 8.4%.',
    whatItSaysNow:
      'Every Percentage, 1 In N, N-To-1 And Split In The Write-Ups Is Computed From Exact Enumeration Of The Named Cards: Flop And River Hit Rates, Equity On A Named Flop, Equity Over Every Flop With A Stated Event, And Other Suit Layouts. AA Vs KK Now Reads 12.23% For A Set Of Kings And 17.4% For AA Over Those Flops. Learn Flop Shifts Name Their Exact Board.',
    guard,
  },
  {
    id: 'mu-matchup-prose-impossible-suit-layouts',
    date,
    title: 'Matchup Write-Ups No Longer Describe Suit Layouts That Cannot Exist',
    affected: ['/tools/poker-odds-calculator', '/learn/matchups'],
    whatWasWrong:
      'Several Pages Gave An Equity For A Pair Sharing A Suit With A Suited Hand That Holds A Card Of The Same Rank, Such As AA Sharing A Suit With AKs, KK With AKs, QQ With AQs And AA With AJs. Each Suited Hand Holds The Ace, King Or Queen Of Its Own Suit, So The Layout Is Impossible And The Quoted Figures Were Invented.',
    whatItSaysNow:
      'Those Lines Now Say The Suits Can Never Overlap And That Every Layout Gives The Same Headline Equity. Where A Shared Suit Is Possible (For Example 88 Holding A Diamond Against Ad Qd), The Exact Equity Of That Layout Is Shown With The Cards Named.',
    guard,
  },
  {
    id: 'mu-matchup-prose-typed-advice-numbers-removed',
    date,
    title: 'Unverifiable Numbers Removed From Matchup Strategy Notes',
    affected: ['/tools/poker-odds-calculator', '/learn/matchups'],
    whatWasWrong:
      'Strategy Notes Carried Numbers No Calculation Supports: Bet Sizes As Percentages, 100% Frequencies, Implied Odds Rules Such As 15-To-1, Bankroll And Standard Deviation Ranges, Top 15% Hand Rankings And A PLO5 Equity Against A Random Hand That Was Never Computed.',
    whatItSaysNow:
      'Those Points Are Kept In Words (Half To Two-Thirds Of The Pot, Every Time, Deep Implied Odds) Without A Typed Figure, Because A Number That Cannot Be Computed Is Not Printed.',
    guard,
  },
  {
    id: 'mu-mcp-matchup-lookup-fallback-computed',
    date: '2026-12-17',
    title: 'The AI Matchup Lookup No Longer Carries Typed Flop Notes Or Broken Links',
    affected: ['/tools/poker-odds-calculator', '/learn/matchups'],
    whatWasWrong:
      'For Ten Matchups Missing From The Learn Registry, The MCP Matchup Lookup Answered From A Table Of Typed Flop Shifts And Stack-Off Notes. Most Figures Were Wrong (KK Vs AKs Said An Ace Flop Makes AKs 89.4%; It Is 95.8% On Ad 9c 4h), 55 Vs JTs Named The Wrong Favourite And Was Labelled A True 50/50 Coinflip, And Every Answer Linked To A /learn/matchups Page That Does Not Exist For Those Ten.',
    whatItSaysNow:
      'The Table Holds No Typed Prose: Its Equities Are Exact Suit-Averaged Counts, Its Flop Notes Come From The Tools Registry Where That Matchup Exists, And Each Answer Links To The Page That Carries It. 55 Vs JTs Reads 47.7% Vs 52.3% Equity, JTs Ahead.',
    guard: '__tests__/calculator-surfaces-state-their-method.law.test.mjs',
  },
  {
    id: 'odds-api-and-mcp-odds-are-exact',
    date: '2026-12-17',
    title: 'The AI Odds Tool And Odds API Now Deal Every Board Instead Of Sampling',
    affected: ['/tools/poker-odds-calculator'],
    whatWasWrong:
      'The MCP Odds Tool Described Itself As Exact But Sampled Every Preflop Spot With An Unseeded Random Generator, And The Public Odds API Sampled 5,000 Deals Per Preflop Request, So The Same Question Could Return Different Answers About 0.7 Points Apart.',
    whatItSaysNow:
      'Both Enumerate Every Remaining Board For Every Hold\'em Spot And For Omaha With A Flop, Return The Same Answer Every Time (AKo Vs 22: 46.96% / 53.04%), And Say Method Exact. Only Omaha Before The Flop Is Sampled, And The Answer Says So.',
    guard: '__tests__/calculator-surfaces-state-their-method.law.test.mjs',
  },
];
