/**
 * Public corrections log. Newest first.
 *
 * Every entry is a real defect that was published and then fixed: what the
 * page said, what was wrong with it, what it says now, and how the fix is
 * pinned. /corrections renders this list and the tool pages link to it.
 *
 * Rules (pinned by __tests__/tool-pages-state-their-method.law.test.mjs):
 *  - a correction names the pages it affected and a `guard` test that exists;
 *  - dates are ISO dates; entries stay in the log permanently.
 */

export const CORRECTIONS_AS_OF = '2026-12-17';

export const CORRECTIONS = [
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

export function correctionsFor(path) {
  return CORRECTIONS.filter((c) => c.affected.includes(path));
}
