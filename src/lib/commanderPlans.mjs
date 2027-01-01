/**
 * Club Commander's monthly prices, apart from the Stripe code so a public page
 * can quote them. commanderBilling.mjs charges from these same constants.
 * Owner decisions: Charity and Club, 2026-12-07. Home games are free, both the
 * listing and Club Commander's Home Game tools, 2026-12-31.
 */
export const FIRST_MONTH_CENTS = 100;
export const COMMANDER_PLANS = Object.freeze({
    home_game: { name: 'Home Game', cents: 0 },
    charity: { name: 'Charity', cents: 19900 },
    club: { name: 'Club', cents: 29900 },
});
/** The plans Stripe charges for. A free plan never reaches a checkout. */
export const PAID_PLANS = Object.freeze(Object.fromEntries(Object.entries(COMMANDER_PLANS).filter(([, plan]) => plan.cents > 0)));
/** Twelve months of a plan, its $1 first month included. */
export const firstYearCents = (plan) => (plan.cents ? FIRST_MONTH_CENTS + 11 * plan.cents : 0);
