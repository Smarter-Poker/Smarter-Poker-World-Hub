// Why each answer choice is right or wrong, Course 2 (see choiceWhy/phase1.mjs).
// Keyed by Course 2 topic (course2Curriculum.mjs).

export const COURSE_2_CHOICE_WHY = {
  'c2-bankroll-rules': {
    check: [
      null,
      'Thirty would mean a 100 buy-in. Divide 3,000 by 200.',
      'That divides by 2,000. One buy-in here is 200.',
    ],
    practice: [
      null,
      'With similar swings and the same risk target, the player with the higher long-term win rate can use a smaller bankroll.',
    ],
  },
  'c2-move-up-and-down': {
    check: [
      'Buying in again spends more than the shot budget you set.',
      null,
      'A short buy-in at 2/5 is still playing the shot after its budget is gone.',
    ],
    practice: [
      null,
      'Forty counts buy-ins of your normal 100 game. The bigger game costs 300.',
    ],
  },
  'c2-track-results': {
    check: [
      'That divides 300 by 6. Use 300 ÷ 6,000 × 100.',
      'That forgets to multiply by 100. The rate is per 100 hands.',
      null,
    ],
    practice: [
      null,
      'Leaving out losing nights makes your results look better than they are.',
    ],
  },
  'c2-rake-cost': {
    check: [
      'Five is the cap. 10% of 30 is only 3, which is below it.',
      null,
      'That is 10% of 5. Take 10% of the 30 pot.',
    ],
    practice: [
      null,
      'Tournament A’s fee is 10 of 60, about 16.7%. That keeps a smaller share in the prize pool.',
    ],
  },
  'c2-game-and-seat-selection': {
    check: [
      null,
      'If you sit on the loose player’s right, you usually act before them after the flop.',
      'Seat matters: acting after the loose player lets you see what they do first.',
    ],
    practice: [
      null,
      'Proving something costs money. Your edge is bigger against players who make more mistakes.',
    ],
  },
  'c2-narrow-ranges': {
    check: [
      null,
      'Six is every pair of kings when no king is visible. One king on the flop leaves three.',
      'Four counts the kings, not the pairs. Three unseen kings make three pairs.',
    ],
    practice: [
      null,
      'A player can call with a draw, so you still need to consider draws after the call.',
    ],
  },
  'c2-combos-and-blockers': {
    check: [
      'Sixteen is every ace-king. Your ace of clubs removes four of them.',
      null,
      'Nine counts three kings, but all four kings are still unseen.',
    ],
    practice: [
      null,
      'A king does not touch pocket queens. Only hands that use a king lose combos.',
    ],
  },
  'c2-live-and-online-reads': {
    check: [
      'Click speed depends on many things, like a slow connection, so it is a weak clue.',
      'Chat can say anything. It is easy to fake and easy to misread.',
      null,
    ],
    practice: [
      null,
      'Going quiet is a weak clue and easy to misread. The betting line matters more.',
    ],
  },
  'c2-notes-and-stats': {
    check: [
      'A VPIP of 42% is loose, and a PFR of 6% is passive. That is not tight or aggressive.',
      null,
      'A VPIP of 42% means they play many hands, which is loose, not tight.',
    ],
    practice: [
      null,
      'Twenty hands give few chances to re-raise. 0% this early is mostly noise.',
    ],
  },
  'c2-regulars-and-recreational': {
    check: [
      'A larger bluff risks more chips. You need a reason to think this frequent caller will fold often enough.',
      null,
      'Betting again still needs a fold from a player who rarely folds.',
    ],
    practice: [
      null,
      'A regular calls less often with weak hands, so they pay off your strong hand less.',
    ],
  },
  'c2-tournament-stages': {
    check: [
      null,
      'Thirty divides by the small blind of 600. Use the big blind of 1,200.',
      'That divides by 12,000. The big blind is 1,200.',
    ],
    practice: [
      null,
      'Antes make the pot bigger before anyone acts, so stealing it pays more, not less.',
    ],
  },
  'c2-icm-final-tables': {
    check: [
      null,
      'A player who covers the bettor survives a loss, so they can call with a wider range.',
      'Stack sizes change the risk: the covered player risks the tournament, the other does not.',
    ],
    practice: [
      null,
      'The medium stack risks elimination by calling. If you raise only your strongest hands, you miss chances to use that pressure.',
    ],
  },
  'c2-satellites-and-bounties': {
    check: [
      'Folding never wins chips. It keeps the chips the big stack already has.',
      'Hand strength works the same in every tournament. The payout structure is what differs.',
      null,
    ],
    practice: [
      null,
      'The bounty adds to what you win, so the call needs to win less often, not more.',
    ],
  },
  'c2-plo-hand-selection': {
    check: [
      'Two sevens with a king and a deuce barely connect, and a lone pair rarely wins in Omaha.',
      null,
      'You must use exactly two hole cards. Holding four hearts leaves fewer hearts available to complete your flush.',
    ],
    practice: [
      null,
      'Flushes are allowed in Omaha. The risk is that bigger flushes are much more common.',
    ],
  },
  'c2-plo-pot-limit-math': {
    check: [
      'Sixty is the smallest raise, not the largest.',
      'Ninety is the pot after your call. The raise adds that 90 on top of the call.',
      null,
    ],
    practice: [
      null,
      'Forty-seven is for Hold’em with two hole cards. In Omaha you see four of your own.',
    ],
  },
  'c2-tilt-and-reset': {
    check: [
      'Bad-beat tilt follows a painful loss. This comes after a winning week.',
      null,
      'Revenge tilt aims at one opponent. This is about feeling unbeatable.',
    ],
    practice: [
      null,
      'Playing on while the feeling is in control is what the reset plan avoids.',
    ],
  },
  'c2-sleep-and-session-length': {
    check: [
      'Your stop time holds whether you are winning or losing.',
      null,
      'One more hour breaks the plan you made to protect your decisions.',
    ],
    practice: [
      null,
      'A long session while foggy means many tired decisions.',
    ],
  },
  'c2-weekly-study-routine': {
    check: [
      'Your log points to river calls, not your preflop chart.',
      null,
      'Final tables are not where your log shows losses.',
    ],
    practice: [
      null,
      'Waiting for a perfect weekend usually means more missed weeks.',
    ],
  },
  'c2-review-with-tools': {
    check: [
      null,
      'Winning or losing includes luck. Judge the decision, not the result.',
      'Cards shown at the end were unknown when you decided.',
    ],
    practice: [
      null,
      'Your chance of winning exceeded the break-even point for the call. Losing this time does not make the call a mistake.',
    ],
  },
  'c2-process-goals': {
    check: [
      'Winning a set amount depends on luck too. It is a results goal.',
      'Moving up depends on results, which you do not fully control.',
      null,
    ],
    practice: [
      null,
      'Adding sessions to win it back is chasing losses, a warning sign.',
    ],
  },
};
