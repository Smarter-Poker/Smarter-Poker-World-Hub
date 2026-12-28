/**
 * Shared request-pace budget for `/start/poker-club` type-ahead room search
 * (`pages/start/poker-club.js` -> `GET /api/growth/venue-demand`).
 *
 * Ensures the client debounce (`pacedTimeout(VENUE_DEMAND_SEARCH, ..., 320)`)
 * enforces `minGapMs = 600` (at most 101 paced requests per 60 s window) while
 * leaving 19 direct loads/tab switches under the 120/min server cap.
 */

import { mostCallsInWindow } from '../requestPace/windowCeiling.mjs';
import { PACE_WINDOW_MS, pacedTimeout } from '../requestPace/pacedRouteBudget.mjs';

const MIN_GAP_MS = 600;
const DIRECT_ALLOWANCE = 19;
const CEILING = mostCallsInWindow(MIN_GAP_MS, PACE_WINDOW_MS);

export const VENUE_DEMAND_SEARCH = Object.freeze({
  name: 'growth-venue-demand-search',
  minGapMs: MIN_GAP_MS,
  ceiling: CEILING,
  direct: DIRECT_ALLOWANCE,
  limit: Object.freeze({
    max: CEILING + DIRECT_ALLOWANCE,
    windowMs: PACE_WINDOW_MS,
  }),
});

export { pacedTimeout };
