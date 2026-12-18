export default [
  {
    id: '2026-12-17-satellite-seat-probability',
    date: '2026-12-17',
    title: 'Satellite Calculator Seat Probabilities Were Not Exact ICM',
    affected: ['/tools/satellite-calculator'],
    reportedBy: 'A Tournament-Site Owner Who Checked The Page Against His Own Exact ICM Run',
    whatWasWrong:
      'The Seat Percentage, Bubble Factor And Required Calling Equity Came From A Hand-Tuned Curve, Not From A Poker Model, And The Reference Table Was Typed In. On A Six-Player Table Paying Five Seats, The Table Showed A 30,000-Chip Stack At 15% To 28% Where Exact ICM Gives 56.9%. The Markdown Version, Share Card, MCP Tool And Stream Command Each Used A Different Formula.',
    whatItSaysNow:
      'Every Surface Uses One Module That Enumerates The Malmuth-Harville Model Exactly. You Can Enter Every Remaining Stack For An Exact Table, And The Page States Its Equal-Opponents Assumption When You Enter Only Your Own.',
    guard: '__tests__/satellite-seat-math-is-exact-icm.law.test.mjs',
  },
];
