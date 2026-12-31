/**
 * Club Commander's monthly prices, apart from the Stripe code so a public page
 * can quote them. commanderBilling.mjs charges from these same constants.
 * Owner decisions: Charity and Club, 2026-12-07; Home Game, 2026-12-30 ($1 a
 * month on a card for the first 3 months, then $29 a month). Listing a home
 * game is the Home Game plan: there is no separate free listing.
 */
export const FIRST_MONTH_CENTS = 100;
export const COMMANDER_PLANS = Object.freeze({
    home_game: { name: 'Home Game', cents: 2900, introMonths: 3 },
    charity: { name: 'Charity', cents: 19900, introMonths: 1 },
    club: { name: 'Club', cents: 29900, introMonths: 1 },
});
/** Twelve months of a plan, its opening months included. */
export const firstYearCents = (plan) => plan.introMonths * FIRST_MONTH_CENTS + (12 - plan.introMonths) * plan.cents;
