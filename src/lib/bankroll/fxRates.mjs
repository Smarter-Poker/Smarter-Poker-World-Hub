// Current exchange rates for the Bankroll Manager (2026-11-28).
//
// Display EUR and the per-session currency picker used one dated constant
// (currencyUtils.js USD_TO_EUR). The rate is now read, on request, from the
// European Central Bank's daily euro foreign exchange reference rates:
//
//   https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml
//
// documented at
// https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html
// (published once each TARGET working day, around 16:00 CET). The file is a
// gesmes:Envelope whose inner Cube carries the day and one Cube per currency:
//
//   <Cube><Cube time='2026-11-27'><Cube currency='USD' rate='1.0957'/>...
//
// Every rate is "units of that currency per 1 euro". The Bankroll Manager
// stores US dollars, so each one is turned into US dollars per 1 unit of the
// currency: EUR is the ECB USD rate itself, and GBP/CAD/AUD are the USD rate
// divided by that currency's rate.
//
// Nothing here schedules anything. pages/api/bankroll/fx-rates.js reads the
// ECB file when a request reaches it, and the CDN keeps the answer for six
// hours, so the ECB is asked a few times a day at most. When the rate cannot
// be read, the client keeps the dated constant and says so.
//
// Pure: no network, no globals. The route and the client pass in what they use.

export const ECB_DAILY_URL = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml';

/** The currencies the Bankroll Manager converts, besides US dollars. */
export const FX_CURRENCIES = Object.freeze(['EUR', 'GBP', 'CAD', 'AUD']);

const RATE_PLACES = 6;
const round = (n, places) => Math.round(n * 10 ** places) / 10 ** places;

function realDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [y, m, d] = value.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? value : null;
}

const positive = (n) => typeof n === 'number' && Number.isFinite(n) && n > 0 && n < 1e7;

/**
 * Parse the ECB daily file. Returns { asOf, perEur: { USD: 1.0957, ... } }
 * or { error } for anything that is not a dated ECB reference-rate file.
 */
export function parseEcbDaily(xml) {
  if (typeof xml !== 'string' || !xml.includes('Cube')) return { error: 'not an ECB reference rate file' };
  let asOf = null;
  const perEur = {};
  const cubeTag = /<Cube\b([^>]*)>/g;
  let tagMatch;
  while ((tagMatch = cubeTag.exec(xml)) !== null) {
    const attrs = tagMatch[1];
    if (!asOf) {
      const timeAttr = /\btime\s*=\s*["']([^"']+)["']/.exec(attrs);
      if (timeAttr) asOf = realDay(timeAttr[1]);
    }
    const currAttr = /\bcurrency\s*=\s*["']([A-Z]{3})["']/.exec(attrs);
    const rateAttr = /\brate\s*=\s*["']([0-9]+(?:\.[0-9]+)?)["']/.exec(attrs);
    if (currAttr && rateAttr) {
      const rate = Number(rateAttr[1]);
      if (positive(rate) && !Object.hasOwn(perEur, currAttr[1])) perEur[currAttr[1]] = rate;
    }
  }
  if (!asOf) return { error: 'no reference day' };
  if (!Object.keys(perEur).length) return { error: 'no rates' };
  return { asOf, perEur };
}

/**
 * US dollars per 1 unit of each currency, from ECB "per 1 euro" rates.
 * USD is required (everything is derived through it). A currency the file
 * does not carry is left out, and the picker then asks the player for it.
 */
export function usdPerUnit(perEur) {
  const usd = perEur?.USD;
  if (!positive(usd)) return { error: 'no USD rate' };
  const usdPer = { EUR: round(usd, RATE_PLACES) };
  for (const code of FX_CURRENCIES) {
    if (code === 'EUR') continue;
    const rate = perEur[code];
    if (positive(rate)) usdPer[code] = round(usd / rate, RATE_PLACES);
  }
  return { usdPer };
}

/** The route's answer body from the ECB file, or { error }. */
export function fxPayloadFromEcb(xml) {
  const parsed = parseEcbDaily(xml);
  if (parsed.error) return parsed;
  const derived = usdPerUnit(parsed.perEur);
  if (derived.error) return derived;
  return { asOf: parsed.asOf, source: 'ECB', usdPer: derived.usdPer };
}

/**
 * Check an answer from /api/bankroll/fx-rates before the client uses it.
 * Returns { asOf, source: 'ECB', usdPer } with only usable rates, or null.
 */
export function validFxPayload(payload) {
  if (!payload || typeof payload !== 'object' || payload.source !== 'ECB') return null;
  const asOf = realDay(payload.asOf);
  if (!asOf || !payload.usdPer || typeof payload.usdPer !== 'object') return null;
  const usdPer = {};
  for (const code of FX_CURRENCIES) {
    const rate = payload.usdPer[code];
    if (positive(rate)) usdPer[code] = round(rate, RATE_PLACES);
  }
  if (!usdPer.EUR) return null;
  return { asOf, source: 'ECB', usdPer };
}

/** Euros per US dollar for Display EUR, 4 places (1 / 1.0957 = 0.9127). */
export function usdToEurFrom(usdPerEur) {
  return positive(usdPerEur) ? round(1 / usdPerEur, 4) : null;
}

/**
 * Ask the route once. `fetchImpl` is the browser's fetch. Resolves to a valid
 * payload, or null when the route refused, the network failed or the answer
 * was not usable. Never throws.
 */
export async function fetchFxRates(fetchImpl, url = '/api/bankroll/fx-rates') {
  if (typeof fetchImpl !== 'function') return null;
  try {
    const response = await fetchImpl(url, { headers: { Accept: 'application/json' } });
    if (!response || !response.ok) return null;
    return validFxPayload(await response.json());
  } catch (_error) {
    return null;
  }
}
