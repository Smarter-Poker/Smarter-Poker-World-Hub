// Method notes for the tools fixed in calculator-audit batch F1.
// Guard: __tests__/calculator-audit-F1.law.test.mjs
export default {
  'session-planner': {
    method:
      'Net Dollars Per Hour = Win Rate (BB Per Hour) x Big Blind + Comps - Session Expenses / Session Hours. Annual Net = Net Hourly x Hours Per Session x Sessions Per Week x Weeks.',
    notModelled:
      'Variance, Taxes And Game Availability. The Stop-Loss (2.5 To 3 Buy-Ins) And Bankroll Range (20 To 35 Buy-Ins) Are Rules Of Thumb, Not Computed Risk Of Ruin.',
  },
  'table-selection-calculator': {
    method:
      'One Stated Rule Of Thumb In BB Per Hour: (1.8 + 2.15 Per Recreational Player) x Depth Factor + Straddle And Bomb Pot Bonuses - Rake Of 3.3 Capped Pots Per Hour. Tier Letters Read Off That Number.',
    notModelled:
      'It Is An Estimate, Not A Measured Win Rate. Your Own Skill Edge, Seat Position, Opponent Tendencies Beyond A Head Count And Game Format Are Left Out.',
  },
  'mtt-grind-planner': {
    method:
      'Exposure = Tournaments x ABI x (1 + Re-Entry Allowance). Expected Profit = Exposure x ROI. Probability Of Zero Cashes = (1 - ITM) ^ Tournaments, With Your ITM Rate As An Input.',
    notModelled:
      'Tournaments Are Treated As Independent With One ITM Rate. Payout Shape, Correlated Results And Bullet Variance Are Left Out. Bankroll Multiples Are Rules Of Thumb.',
  },
  'poker-trip-planner': {
    method:
      'Expense Rake = Travel Overhead / Total Action, Where Total Action Is Base Buy-Ins x Bullets Multiplier. Net Trip EV = Action x ROI + Cash Hours x Hourly - Overhead.',
    notModelled:
      'Variance, Staking, Taxes And Currency Costs. ROI And Cash Hourly Are Your Inputs. The Bankroll To Bring Is A Rule Of Thumb With A Flat $3,000 Cash Cushion.',
  },
};
