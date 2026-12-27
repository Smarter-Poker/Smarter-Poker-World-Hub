const guard = '__tests__/solver-accuracy-is-the-accepted-one.law.test.mjs';

export default [
  {
    id: 'au1-solver-accuracy-was-overstated',
    date: '2026-12-23',
    title: 'Solver Accuracy Was Overstated, And Two Dataset Titles Were Wrong',
    affected: ['/authors', '/authors/quantitative-solver-desk', '/authors/live-venue-intelligence-team', '/verification-methodology', '/press', '/compare/decision-matrix'],
    whatWasWrong:
      'We Said Every Published Solution Was Accurate To 0.05% Of The Pot Over 10,000 Iterations. The Rule Our Training Uses Accepts A Solution Up To 1% Of The Pot. The Author Pages Also Gave Our Public Datasets Titles They Do Not Have, And Described Floor Visits We Could Not Document.',
    whatItSaysNow:
      'The Pages State The 1% Limit, Use Each Dataset\'s Own Title, And Say Which Rooms Send Their Own Data And Which Are Checked Against Published Sources.',
    guard,
  },
];
