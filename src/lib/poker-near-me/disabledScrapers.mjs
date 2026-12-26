/**
 * Poker Near Me scrapers that are OFF ON PURPOSE, keyed by their
 * scraper_metrics source, with the reason a person needs to read.
 *
 * This is the one place a scraper is declared off. The admin health route shows
 * these as "disabled"; the public health and metrics routes never list them.
 * Switch a daemon off here, and get that live, BEFORE stopping it: on
 * 2026-12-26 the estimator was stopped first and the public health route
 * reported "critical" until it was started again.
 */
export const DISABLED_SCRAPERS = Object.freeze({
  bravo: 'Intentionally disabled. The Bravo live scraper is switched off by owner policy (.agent/workflows/live-cash-games-policy.md). Absence of Bravo heartbeats is the expected state, not a fault.',
  'bravo-simulator': 'Intentionally disabled. The estimator only publishes from observed Bravo history, which holds no rows while the Bravo live scraper is off, so every cycle since 2026-09-18 published nothing.',
});
