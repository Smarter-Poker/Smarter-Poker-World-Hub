/**
 * Club Commander's monthly prices (owner decision, 2026-12-07), apart from the
 * Stripe code so a public page can quote them. commanderBilling.mjs charges
 * from these same constants.
 */
export const FIRST_MONTH_CENTS = 100;
export const COMMANDER_PLANS = Object.freeze({
    home_game: { name: 'Home Game', cents: 4900 },
    charity: { name: 'Charity', cents: 19900 },
    club: { name: 'Club', cents: 29900 },
});
