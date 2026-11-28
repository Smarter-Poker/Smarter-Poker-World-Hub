// The handler behind GET /api/bankroll/fx-rates, with its dependencies passed
// in so __tests__/bankroll-fx-rates.test.mjs runs the code the route runs.
//
// Public and the same for every caller: exchange rates, nothing about a
// player. So unlike every other bankroll route it needs no token and its
// answer may sit in the CDN: `s-maxage=21600` (six hours) with a day of
// stale-while-revalidate, which keeps the ECB to a few requests a day. A
// failure is `no-store`, so a bad moment upstream is not cached.

import { allowMethod } from './apiGuard.mjs';
import { ECB_DAILY_URL, fxPayloadFromEcb } from './fxRates.mjs';

export const FX_CACHE_CONTROL = 'public, s-maxage=21600, stale-while-revalidate=86400';
const UPSTREAM_TIMEOUT_MS = 5000;

export function makeFxRatesHandler({ fetchImpl, rateLimit, report: reportRaw = () => {} }) {
  const report = (error, req) => { try { reportRaw(error, req); } catch (_e) { /* reporting never changes the answer */ } };
  return async function handler(req, res) {
    if (!allowMethod(req, res, ['GET'])) return;
    if (rateLimit && !rateLimit(req, res)) return;
    let xml;
    try {
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS) : null;
      try {
        const upstream = await fetchImpl(ECB_DAILY_URL, {
          headers: { Accept: 'application/xml, text/xml' },
          signal: controller?.signal,
        });
        if (!upstream || !upstream.ok) throw new Error('ECB answered ' + (upstream?.status ?? 'nothing'));
        xml = await upstream.text();
      } finally {
        if (timer) clearTimeout(timer);
      }
    } catch (error) {
      report(error, req);
      return unavailable(res);
    }
    const payload = fxPayloadFromEcb(xml);
    if (payload.error) {
      report(new Error('ECB reference rates unreadable: ' + payload.error), req);
      return unavailable(res);
    }
    res.setHeader('Cache-Control', FX_CACHE_CONTROL);
    return res.status(200).json(payload);
  };
}

function unavailable(res) {
  res.setHeader('Cache-Control', 'no-store');
  return res.status(503).json({ success: false, error: 'Exchange rates are unavailable right now' });
}
