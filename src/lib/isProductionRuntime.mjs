/**
 * Is this server the live site?  (TEST-HYGIENE-PROD-WRITES-2)
 *
 * CI builds and Vercel preview deployments are given the real database address
 * and service key so pages can render. "A key is configured" therefore does
 * not mean "a player is on the other end": their browser tests reached the
 * same tables as real traffic (speed samples, funnel events, search logs).
 * Vercel sets VERCEL_ENV to `production` on the live site only; a CI build
 * started with `next start`, a preview and a development server all read as
 * not production.
 *
 * Use it in front of a write that only MEASURES (a beacon, a funnel event, a
 * search log, a refusal count). Never in front of product data (a signup, a
 * lead, a message, a purchase): a test on a preview must be able to exercise
 * those, and skipping them would hide real failures.
 *
 * A route passes its own `process.env`, so a route run under a test harness is
 * judged by the environment the harness gave it.
 *
 * No imports: src/lib/rateLimitRefusals.mjs is in the browser build graph.
 */
export function isProductionRuntime(env = globalThis.process?.env) {
    return Boolean(env) && env.VERCEL_ENV === 'production';
}
