/**
 * Satellite wording in the lessons, guides and quiz around the Satellite
 * Calculator (2026-12-18). The figures quoted under whatItSaysNow are checked
 * against the module by the guard test.
 */
const guard = '__tests__/satellite-content-matches-the-module.law.test.mjs';
const date = '2026-12-18';

export default [
  {
    id: 'sat2-poker-iq-test-satellite-question',
    date,
    title: 'Poker IQ Test Satellite Question Understated The Call It Described',
    affected: ['/tools/poker-iq-test'],
    whatWasWrong:
      'The Satellite Question Said That With A Seat 98% Locked By Folding, The Bubble Factor Exceeds 6.5x And The Required Calling Equity Exceeds 86%. Neither Figure Was Computed, And It Named No Stacks. Against A Covering Stack, A 98% Seat Means The Call Needs At Least 98% Equity And The Bubble Factor Is At Least 49. A Wrong Answer Also Gave Pocket Kings 82% Against An Unstated Wide Range.',
    whatItSaysNow:
      'The Question States A Full Table: 11 Players Left For 10 Seats, 20,000 Chips Facing A 25,000-Chip All-In, Eight Stacks Of 9,000 And One Of 2,000. Folding Wins A Seat 99.5% Of The Time And Calling Needs 99.5% Equity, Both Read From The Satellite Calculator Module, And Pocket Kings Have 82.4% Against A Random Hand.',
    guard,
  },
  {
    id: 'sat2-tournament-stage-fold-kings-faq',
    date,
    title: 'Bubble Playbook FAQ Typed A 99% Threshold For A Table It Did Not State',
    affected: ['/learn/tournament-stages'],
    whatWasWrong:
      'The Fold Pocket Kings Answer On The Money Bubble Playbook Said You Need 99%+ Equity In A Milestone Satellite With Ten Identical Seats And Eleven Players Left. No Stacks Were Given, So The Figure Could Not Be Computed, And A Milestone Satellite Is A Target-Stack Format, Not The Equal-Seat Bubble The Answer Described.',
    whatItSaysNow:
      'The Answer States The Whole Table And Reads Its Figures From The Satellite Calculator Module: Folding Wins A Seat 99.5% Of The Time, So Calling Needs 99.5% Equity, Against 82.4% For Pocket Kings Versus A Random Hand. It Says The Figure Applies To That Table Only.',
    guard,
  },
  {
    id: 'sat2-satellite-lessons-read-the-calculator-module',
    date,
    title: 'Satellite Lessons, Research Page And Newsletter Spot Now Read The Calculator Module',
    affected: [
      '/hub/training/academy',
      '/learn',
      '/research/satellite-tournament-milestone-and-bubble-survival-math-study',
    ],
    whatWasWrong:
      'The Poker Academy Satellite Lesson, Its Graded Questions And The Satellite Strategy Lesson Computed Seat Figures With A Second ICM Routine That Nothing Compared With The Satellite Calculator. The Satellite Research Page Stated No Figures And Sent Readers To The ICM Calculator Instead Of The Satellite Calculator. The Weekly Wire Satellite Spot Typed Its Figures, Including A Call Costing About 195 Dollars At About 82% Equity. An Unused Training Component Still Carried Typed Satellite Bubble Factors Of 3.0, 1.2 And 2.5.',
    whatItSaysNow:
      'All Of Them Read One Facts File Built On The Satellite Calculator Module. The Lesson Figures Did Not Change (99.5% In The Academy Table; 98.8% And 78.6% In The Five-Player Table). The Research Page Shows A Computed Six-Player, Five-Seat Table: The 30,000-Chip Stack Wins A Seat 56.9% Of The Time, The 100,000-Chip Stack 93.5%, And It Needs 75.9% Equity To Call The 60,000-Chip All-In. The Weekly Wire Spot Is Computed: Folding Wins The Seat 99.8% Of The Time And Calling With Pocket Kings (82.4% Against A Random Hand) Costs About 191 Dollars. The Unused Component Is Deleted.',
    guard,
  },
];
