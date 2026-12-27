/**
 * Diamonds terms shown in Earn Diamonds and accepted before the first partner offer.
 * Diamonds have no cash value. Holds, reversals, and fraud enforcement stay as
 * the settlement path already applies them.
 */

export const DIAMONDS_TERMS_PATH = '/diamonds-terms';

export const DIAMONDS_TERMS_SECTIONS = Object.freeze([
  {
    heading: 'No Cash Value',
    body: 'Diamonds Are Play Money. They Have No Cash Value. They Cannot Be Redeemed For Cash, Gift Cards, Or Anything Outside Smarter.Poker.',
  },
  {
    heading: 'Holds',
    body: 'A Partner Reward Of 5,000 Diamonds Or More Is Held For 7 Days Before It Credits. A Smaller Reward Credits When The Partner Confirms It. A Click Or A Start Is Never A Payment.',
  },
  {
    heading: 'Reversals And Clawbacks',
    body: 'If A Partner Reverses A Reward, The Matching Diamonds Are Taken Back. A Hold That Has Not Credited Is Cancelled And Nothing Is Taken From A Balance That Never Received It. History Is Kept.',
  },
  {
    heading: 'Fraud Enforcement',
    body: 'Fake Completions, Duplicate Accounts, And Chargebacks Can Restrict Offer Launch And Reverse Diamonds. Three Confirmed Reversals Restrict Launch. We Do Not Disable Dedup Or Fraud Checks To Pay An Offer.',
  },
  {
    heading: 'Partner Confirmation',
    body: 'A Partner Offer Pays Only After The Advertiser Confirms The Payable Event. Screen-Out Consolation, When A Partner Reports A Screen-Out, Is Separate And Capped.',
  },
]);
