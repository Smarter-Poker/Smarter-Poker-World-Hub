/**
 * CURRENCY UTILITIES
 * The one way the Bankroll Manager formats money for display. Every ledger
 * row is stored in US dollars; the Settings "Display EUR" toggle only changes
 * how a result, balance, total or average is shown. Tax figures, exports and
 * entry forms never come through the EUR path: they stay in US dollars.
 *
 * Conversion is cents-safe: the US dollar amount is rounded to whole cents
 * first, the rate is applied once to those cents, and the euro amount is
 * rounded to whole euro cents. The sign is read from the rounded display
 * amount, so nothing that rounds to zero shows as "-€0".
 */

import { usdToEurFrom, validFxPayload } from './fxRates.mjs';

// One US dollar in euros, as a dated FALLBACK. Source: European Central Bank
// euro foreign exchange reference rate, 1 EUR = 1.0957 USD on 2026-11-27,
// read on 2026-11-28 from
// https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/eurofxref-graph-usd.en.html.
// 1 / 1.0957 = 0.91266, rounded to 4 decimals.
//
// Since 2026-11-28 the current ECB rate is read on request from
// /api/bankroll/fx-rates (src/lib/bankroll/fxRates.mjs; no schedule, no
// watcher: the CDN caches the answer). The page applies it once per page load
// with setFxRates(); until then, and whenever it cannot be read, these two
// constants are used and Settings says so.
export const USD_TO_EUR = 0.9127;
export const USD_TO_EUR_AS_OF = '2026-11-27';

const FALLBACK_RATES = Object.freeze({
    asOf: USD_TO_EUR_AS_OF,
    source: 'fallback',
    status: 'pending',
    usdToEur: USD_TO_EUR,
    usdPer: Object.freeze({ EUR: Math.round((1 / USD_TO_EUR) * 10000) / 10000 }),
});

let activeRates = FALLBACK_RATES;
const listeners = new Set();

function publish(next) {
    activeRates = next;
    listeners.forEach((listener) => listener());
}

/**
 * The rates every formatter uses right now:
 * { asOf, source: 'ECB' | 'fallback', status: 'live' | 'pending' | 'unavailable',
 *   usdToEur, usdPer: { EUR, GBP?, CAD?, AUD? } }.
 */
export function getFxRates() {
    return activeRates;
}

/** For useSyncExternalStore. */
export function subscribeFxRates(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

/**
 * Apply a /api/bankroll/fx-rates answer. Anything unusable leaves the dated
 * constant in place and marks it unavailable. Returns true when the live rate
 * is now in use.
 */
export function setFxRates(payload) {
    const valid = validFxPayload(payload);
    const usdToEur = valid ? usdToEurFrom(valid.usdPer.EUR) : null;
    if (!valid || !usdToEur) {
        if (activeRates.status !== 'unavailable') {
            publish(Object.freeze({ ...FALLBACK_RATES, status: 'unavailable' }));
        }
        return false;
    }
    const next = Object.freeze({ asOf: valid.asOf, source: 'ECB', status: 'live', usdToEur, usdPer: Object.freeze(valid.usdPer) });
    const same = activeRates.status === 'live' && activeRates.asOf === next.asOf
        && JSON.stringify(activeRates.usdPer) === JSON.stringify(next.usdPer);
    if (!same) publish(next);
    return true;
}

/** Back to the dated constant (tests). */
export function resetFxRates() {
    publish(FALLBACK_RATES);
}

/** "Nov 27, 2026" for the Settings note. */
export function rateAsOfLabel(day = activeRates.asOf) {
    return new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', {
        month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
    });
}

/** The Settings line under the Display EUR toggle. */
export function eurRateNote(rates = activeRates) {
    const stays = ' Tax reports, exports and entry forms stay in US dollars.';
    const label = rateAsOfLabel(rates.asOf);
    if (rates.status === 'live') return 'Converted at ' + rates.usdToEur + ' per dollar, ECB rate of ' + label + '.' + stays;
    const why = rates.status === 'unavailable' ? ", because today's rate could not be loaded" : '';
    return 'Converted at ' + rates.usdToEur + ' per dollar, the saved ECB rate of ' + label + why + '.' + stays;
}

/** Whole display cents (USD cents, or euro cents when displayEUR). */
function displayCents(amountUSD, displayEUR) {
    const number = Number(amountUSD);
    if (amountUSD === null || amountUSD === undefined || !Number.isFinite(number)) return 0;
    const cents = Math.round(number * 100);
    return displayEUR ? Math.round(cents * activeRates.usdToEur) : cents;
}

/**
 * @param {number} cents whole display cents
 * @param {boolean} displayEUR
 * @param {{ signed?: boolean, cents?: boolean|'auto' }} options
 *   cents: false = whole units (default), true = always two decimals,
 *   'auto' = two decimals only when the amount is not whole.
 */
function render(cents, displayEUR, { signed = false, cents: showCents = false } = {}) {
    const symbol = displayEUR ? '€' : '$';
    const abs = Math.abs(cents);
    const digits = showCents === true ? 2 : showCents === 'auto' ? (abs % 100 === 0 ? 0 : 2) : 0;
    const shown = digits === 0 ? Math.round(abs / 100) : abs / 100;
    const text = shown.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
    const rounded = digits === 0 ? shown : abs;
    if (rounded === 0) return symbol + text;
    if (cents < 0) return '-' + symbol + text;
    return (signed ? '+' : '') + symbol + text;
}

/**
 * Format a US dollar amount for display.
 * @param {number} amountUSD amount in US dollars
 * @param {boolean} displayEUR show it in euros
 * @param {{ cents?: boolean|'auto' }} options
 */
export function formatCurrency(amountUSD, displayEUR = false, options = {}) {
    return render(displayCents(amountUSD, displayEUR), displayEUR, { ...options, signed: false });
}

/** Same, with "+" on a gain: "+$1,234", "-€56", "$0". */
export function formatCurrencyWithSign(amountUSD, displayEUR = false, options = {}) {
    return render(displayCents(amountUSD, displayEUR), displayEUR, { ...options, signed: true });
}

/**
 * Format an amount held in US cents (the ledger's own unit). Defaults to two
 * decimals, as the ledger views have always shown.
 */
export function formatCentsCurrency(usdCents, displayEUR = false, { signed = false, cents = true } = {}) {
    const number = Number(usdCents);
    if (usdCents === null || usdCents === undefined || !Number.isFinite(number)) return render(0, displayEUR, { cents });
    const rounded = Math.round(number);
    const shown = displayEUR ? Math.round(rounded * activeRates.usdToEur) : rounded;
    return render(shown, displayEUR, { signed, cents });
}

/**
 * A total and its two shares (a staking session: gross, player, backer).
 * Converting each share on its own can leave them a cent short of the total
 * in euros (776.71 vs 388.35 + 388.35), so when the US dollar shares add up
 * to the total the second share is shown as the converted total less the
 * converted first share. Returns [total, first, second] display strings.
 */
export function formatSplit(totalUSD, firstUSD, secondUSD, displayEUR = false, options = {}) {
    const total = displayCents(totalUSD, displayEUR);
    const first = displayCents(firstUSD, displayEUR);
    const addsUp = displayCents(totalUSD, false) === displayCents(firstUSD, false) + displayCents(secondUSD, false);
    const second = addsUp ? total - first : displayCents(secondUSD, displayEUR);
    return [total, first, second].map((cents) => render(cents, displayEUR, { ...options, signed: false }));
}

/**
 * Short form for chart axes and heat-map cells: "$950", "€1.2K", "-$34K", "$1M".
 */
export function formatCurrencyCompact(amountUSD, displayEUR = false) {
    const cents = displayCents(amountUSD, displayEUR);
    const value = Math.round(cents / 100);
    const symbol = displayEUR ? '€' : '$';
    const abs = Math.abs(value);
    const short = (n, unit) => (n < 10 ? n.toFixed(1).replace(/\.0$/, '') : String(Math.round(n))) + unit;
    const text = abs >= 1e6 ? short(abs / 1e6, 'M') : abs >= 1000 ? short(abs / 1000, 'K') : String(abs);
    return (value < 0 ? '-' : '') + symbol + text;
}

/** Currency symbol for the preference. */
export function getCurrencySymbol(displayEUR = false) {
    return displayEUR ? '€' : '$';
}

/**
 * Convert a US dollar amount for calculation (charts that format their own
 * axes). Rounded to whole euro cents, applied once.
 */
export function convertCurrency(amountUSD, toEUR = false) {
    if (!toEUR) return amountUSD;
    const number = Number(amountUSD);
    if (amountUSD === null || amountUSD === undefined || !Number.isFinite(number)) return amountUSD;
    return Math.round(Math.round(number * 100) * activeRates.usdToEur) / 100;
}

export default {
    formatCurrency,
    formatCurrencyWithSign,
    formatCentsCurrency,
    formatCurrencyCompact,
    formatSplit,
    getCurrencySymbol,
    convertCurrency,
    eurRateNote,
    getFxRates,
    setFxRates,
    subscribeFxRates,
    USD_TO_EUR,
    USD_TO_EUR_AS_OF,
};
