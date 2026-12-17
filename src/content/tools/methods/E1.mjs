/**
 * Method records for the E1 batch of the 2026-12-17 calculator audit.
 * One entry per tool: the model it uses and what that model leaves out.
 */
export default {
  'bankroll-calculator': {
    method: 'Brownian Motion Risk Of Ruin: exp(-2 x Winrate x Bankroll / Variance), Inverted For The Buy-Ins That Hold Risk At 1% And 5%.',
    notModelled: 'Moving Down In Stakes, A Changing Or Uncertain Winrate, Withdrawals And Tournament Payout Skew. It Is A Fixed-Stakes, Play-Forever Figure.',
  },
  'variance-calculator': {
    method: 'Normal Approximation Over Independent 100-Hand Blocks: Mean = N x Winrate, SD = Square Root Of N x SD. Drop Depths Use The Brownian Ever-Reached Formula.',
    notModelled: 'A Changing Winrate, Tilt, Game Selection And Uncertainty In The Inputs. Drop Figures Are The Chance Of Ever Falling That Far Below Today, Not A Career Drawdown Chance.',
  },
  'winrate-confidence-calculator': {
    method: 'Normal Confidence Intervals: Standard Error = SD / Square Root Of Units (100-Hand Blocks Or Hours), With z = 1.036, 1.96 And 2.576 For 70%, 95% And 99%.',
    notModelled: 'Uncertainty In The Standard Deviation Itself, A Winrate That Changes Over The Sample, And Any Prior Belief About How Good The Player Is.',
  },
  'poker-winrate-calculator': {
    method: 'Arithmetic: BB/100 = Profit / Big Blind / Hands x 100, Hands = Hours x Hands Per Hour, Dollars Per Hour = Profit / Hours.',
    notModelled: 'Hands Are Estimated From Hours And Pace, Not Counted. The 95% Interval Assumes An 80 BB/100 Standard Deviation And Is An Estimate. Rake And Tips Are Not Separated.',
  },
  'staking-calculator': {
    method: 'Exact Arithmetic: Share Cost = Package x Share x Markup, Breakeven ROI = (Markup - 1) x 100, Investor EV = Package x (1 + ROI) x Share - Cost.',
    notModelled: 'Make-Up Between Packages, Unused-Bullet Refunds, Taxes And Withholding, And Variance Around The Expected Value. True Player ROI Is The User\'s Own Estimate.',
  },
};
