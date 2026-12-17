/**
 * Verified third-party listings for Smarter.Poker and Club Commander.
 *
 * These are the marketplace and directory profiles that were open and showed
 * the product when last checked. They are added to the structured data as
 * sameAs, which tells search engines and AI assistants that these profiles
 * describe the same company or product as smarter.poker.
 *
 * Add a profile only after opening its public page and seeing the listing;
 * never add a guessed URL. GetApp (blocks automated checks) and Software
 * Advice (no public page found) are absent for that reason until verified.
 * Law: __tests__/listing-profiles-are-verified-and-wired.law.test.mjs
 */

export const LISTINGS_CHECKED = '2026-12-17';

/** Profiles of the company, Smarter Software Inc. */
export const ORGANIZATION_LISTINGS = Object.freeze([
  'https://www.g2.com/sellers/smarter-software',
]);

/** Profiles of the Club Commander product. */
export const CLUB_COMMANDER_LISTINGS = Object.freeze([
  'https://www.g2.com/products/club-commander/reviews',
  'https://www.capterra.com/p/10316649/Club-Commander/',
  'https://saastrac.com/s_products/club-commander/',
]);
