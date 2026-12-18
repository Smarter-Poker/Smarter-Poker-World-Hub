/**
 * Method records for the calculator audit, batch A1.
 * One entry per tool: the model it computes and what that model leaves out.
 */
export default {
  'late-reg-calculator': {
    method:
      'Exact Malmuth-Harville ICM For One Starting Stack Against The Remaining Field, With Every Opponent Assumed To Hold An Equal Stack, Priced On The Payout Calculator Ladder For The Field.',
    notModelled:
      'Uneven Opponent Stacks, Blinds And Antes, Position, Future Hands And Skill. Projected Net EV Lines Use Your Own ROI And Skill-Kept Inputs And Are Estimates.',
  },
  'payout-calculator': {
    method:
      'Prize Pool = Entries x (Buy-In - Fee) + Rebuys x Buy-In + Added. Places Follow The Smarter.Poker Default Payout Curve (Weight 1 / Place^K), A House Estimate, Rounded By Largest Remainder To Sum Exactly.',
    notModelled:
      'Any Real Venue Or Tour Payout Sheet, Fees On Rebuys, Bounties And Deals. The Money Bubble Factor Is Exact ICM For Equal Stacks Only And Ignores Blinds, Uneven Stacks And Skill.',
  },
};
