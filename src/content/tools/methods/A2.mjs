/**
 * Method records for calculator-audit batch A2. One entry per tool: the model
 * the tool computes, and what that model leaves out. The figures themselves
 * come from src/lib/poker/tools/<slug>.mjs.
 */
export default {
  'icm-calculator': {
    method:
      'Malmuth-Harville ICM, Enumerated Exactly For Up To 12 Players. The PKO Bounty Chip Value Is A Chip EV Rule Of Thumb: Half The Bounty Is Paid Now, Priced At A Starting Stack.',
    notModelled:
      'Blinds And Antes, Position, Future Hands And Skill. The PKO Figures Leave Out ICM, The Half Of A Bounty Added To Your Own, And Tournament Stage.',
  },
  'chop-calculator': {
    method:
      'ICM Chop Is Exact Malmuth-Harville ICM. Chip Chop Splits The Money Above The Smallest Prize By Chip Share. The Save Deal Scales Every Prize Jump To Fund The Save, Then Splits By ICM.',
    notModelled:
      'Blinds, Position, Future Hands And Skill. A Deal Is Whatever The Players Agree To; These Are The Three Standard Starting Points.',
  },
  'bubble-factor-calculator': {
    method:
      'Bubble Factor = ICM Dollars Lost / ICM Dollars Won In One Heads-Up All-In For The Effective Stack, With A Busted Player Paid The Next Place. Required Equity = BF / (BF + 1).',
    notModelled:
      'Dead Money In The Pot, Blinds And Antes, Position, Other Players Entering The Hand, And Skill.',
  },
  'm-ratio-calculator': {
    method:
      'Harrington M = Stack / (Small Blind + Big Blind + Antes Per Orbit); Effective M = M x Players / 10; Q = Stack / Average Stack. A Boundary Value Belongs To The Higher Zone.',
    notModelled:
      'Blind Increases Before The Stack Runs Out, And Chips Won Or Lost Along The Way. The Zone Plan Is A Strategy Rule Of Thumb.',
  },
  'blind-structure-calculator': {
    method:
      'Blinds Grow Geometrically From Level 1 To The Finish Big Blind (Total Chips / 25, A Rule Of Thumb) Across The Target Hours, Snapped To Chip-Friendly Sizes. Colour-Ups Follow The Ladder.',
    notModelled:
      'Rebuys, Add-Ons And Late Registration (They Add Chips And Move The Finish Later), Pace Of Play, And How Fast A Field Loses Players.',
  },
};
