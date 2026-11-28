/**
 * GET /api/bankroll/fx-rates
 *
 * The European Central Bank's daily euro reference rates, as US dollars per
 * 1 EUR, GBP, CAD and AUD: { asOf, source: 'ECB', usdPer: { EUR, GBP, CAD, AUD } }.
 * Source file: https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml
 * (described at https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html).
 *
 * Read on request, never on a schedule: the CDN keeps a good answer for six
 * hours (src/lib/bankroll/fxRatesRoute.mjs). Public by design: exchange rates
 * are the same for everyone, so this is the one bankroll route without the
 * sign-in guard. On an upstream failure it answers 503 and the Bankroll
 * Manager keeps its dated rate and says so.
 */
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { makeFxRatesHandler } from '../../../src/lib/bankroll/fxRatesRoute.mjs';

export default makeFxRatesHandler({
  fetchImpl: (url, init) => fetch(url, init),
  rateLimit: (req, res) => applyRateLimit(req, res, LIMITS.read),
  report: (error, req) => reportApiError(error, req),
});
