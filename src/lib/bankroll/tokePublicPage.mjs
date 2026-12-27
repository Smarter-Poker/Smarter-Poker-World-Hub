/**
 * Public Toke Tracker copy and schema for /hub/toke-tracker.
 *
 * Logged-out visitors and crawlers see this page. Signed-in dealers keep the
 * existing workspace. Private shift, analytics, vault and venue pages stay
 * noindex.
 */

import { hubProductSchema } from '../seo/hubPageSchema.js';

export const TOKE_PUBLIC_PATH = '/hub/toke-tracker';

export const TOKE_PUBLIC_TITLE =
  'Poker Dealer Toke Tracker: Track Downs, Shifts And Tip Income';

export const TOKE_PUBLIC_H1 = 'Poker Dealer Toke Tracker';

export const TOKE_PUBLIC_DESCRIPTION =
  'Track Poker Dealer Downs, Shifts And Tip Income With The Smarter.Poker Toke Tracker. Free With Diamonds Or VIP. Every Player Gets 500+ Free Diamonds When They Sign Up.';

export const TOKE_PRICING_SENTENCE =
  'The Poker Dealer Toke Tracker Is Free With Diamonds Or VIP. Every Player Gets 500+ Free Diamonds When They Sign Up.';

export const TOKE_PUBLIC_FAQS = [
  {
    question: 'What Does The Poker Dealer Toke Tracker Record?',
    answer:
      'It Records Each Dealing Shift, Every Down On That Shift, The Tokes From Cash Games And Tournaments, Breaks, Brush Downs, Expenses And Receipts, Then Totals Hourly Rate And Dollars Per Down.',
  },
  {
    question: 'How Do I Open The Toke Tracker?',
    answer: TOKE_PRICING_SENTENCE,
  },
  {
    question: 'Does The Toke Tracker Help With Tip Records?',
    answer:
      'Yes. Dealer Vault Stores Licenses, Pay Stubs And Tax Documents, And The Tax Summary Rolls Completed Shifts Into A Yearly Tip Record With 1099 Alerts And Mileage.',
  },
];

export const TOKE_PUBLIC_FEATURES = [
  'Shift Tracker: Clock In, Log Cash And Tournament Downs, Breaks, Brush Downs, Double Downs, Expenses And Receipts',
  'Analytics: Review Earnings, Hourly Rate, Dollars Per Down And Trends Across Completed Shifts',
  'Dealer Vault: Store Licenses, Pay Stubs And Tax Documents, Then Open The Tax Summary',
  'Venue Intel: Compare Rooms By Tokes, Paid Hours And Dollars Per Hour, And Review The Shift Calendar',
];

export function tokePublicSchema() {
  return hubProductSchema({
    path: TOKE_PUBLIC_PATH,
    name: TOKE_PUBLIC_H1,
    description: TOKE_PUBLIC_DESCRIPTION,
    applicationCategory: 'FinanceApplication',
    trail: [
      ['Hub', '/hub'],
      ['Poker Dealer Toke Tracker', TOKE_PUBLIC_PATH],
    ],
    faqs: TOKE_PUBLIC_FAQS,
    featureList: TOKE_PUBLIC_FEATURES,
    howTo: {
      name: 'How To Track Dealer Downs And Tip Income',
      description: TOKE_PUBLIC_DESCRIPTION,
      steps: [
        { name: 'Sign In', text: 'Create A Free Account. Every Player Gets 500+ Free Diamonds When They Sign Up.' },
        { name: 'Start A Shift', text: 'Open Shift Tracker, Name The Venue, And Clock In.' },
        { name: 'Log Each Down', text: 'Record Cash Downs, Tournament Downs, Breaks And Brush Downs With The Tokes From That Rotation.' },
        { name: 'Review The Record', text: 'Open Analytics For Hourly Rate And Dollars Per Down, Dealer Vault For Tax Documents, And Venue Intel To Compare Rooms.' },
      ],
    },
  });
}
