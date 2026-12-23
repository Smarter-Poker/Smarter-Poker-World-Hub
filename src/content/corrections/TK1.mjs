const guard = '__tests__/page-one-gaps.law.test.mjs';
const date = '2026-12-22';

export default [
  {
    id: 'tk1-toke-tracker-form-4070-is-retired',
    date,
    title: 'Toke Tracker Pages No Longer Claim A Form 4070 Export',
    affected: ['/features/poker-dealer-toke-tracker', '/compare/decision-matrix'],
    whatWasWrong:
      'The Dealer Toke Tracker Page Said The Tracker Generates Monthly Statements That Satisfy IRS Form 4070. The IRS Made Form 4070 Historical In 2024 With Publication 1244, And The Tracker Has No Monthly Statement: Dealer Vault Offers An Annual Summary.',
    whatItSaysNow:
      'The Pages Describe The Annual Summary That Prints Or Saves As A PDF, Say That The Monthly Report To An Employer Is Separate, And Explain What Replaced Form 4070, Citing IRS Publication 531.',
    guard,
  },
];
