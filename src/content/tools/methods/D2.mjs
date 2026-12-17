// Calculator audit, batch D2: the method each tool uses and what it leaves out.
// Shown next to the numbers; kept in step with src/lib/poker/tools/<slug>.mjs.
export default {
  'rake-calculator': {
    method:
      'Estimate From Stated Inputs: Rake Per Raked Pot = Min(Average Raked Pot x Rake %, Cap) + Promo Drop; Table Rake = Hands Per Hour x Share Raked x That; Your Share = Table Rake / Players.',
    notModelled:
      'Each Pot\'s Own Size (The Rule Is Applied To The Average Raked Pot), Unequal Shares Between Seats Unless You Enter Your Own Raked Pots Won, Tips, Comps And Rakeback.',
  },
  'straddle-calculator': {
    method:
      'Exact Arithmetic: Steal Breakeven = Risk / (Risk + Dead Money In The Pot); Flop SPR = Stack Behind / Flop Pot; Bomb Pot Pool = Ante x Players; Call Equity = Call / (Pot + Bet + Call).',
    notModelled:
      'Hand Ranges, Equity When Called, Position, Rake And Any Action After The Raise. Straddle Type Changes Who Acts When, Not These Numbers.',
  },
};
