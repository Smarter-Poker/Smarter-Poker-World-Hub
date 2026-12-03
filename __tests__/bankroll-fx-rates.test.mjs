/**
 * Today's ECB rate for Display EUR and the entry currency picker (2026-11-28).
 *
 * The rate used to be one dated constant. GET /api/bankroll/fx-rates now reads
 * the ECB daily reference rates on request (no schedule; the CDN caches the
 * answer six hours), the page applies it once per load, and the constant is
 * kept as the labelled fallback when the rate cannot be read.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ECB_DAILY_URL, fetchFxRates, fxPayloadFromEcb, parseEcbDaily, usdPerUnit, usdToEurFrom, validFxPayload,
} from '../src/lib/bankroll/fxRates.mjs';
import { FX_CACHE_CONTROL, makeFxRatesHandler } from '../src/lib/bankroll/fxRatesRoute.mjs';
import {
  USD_TO_EUR, convertCurrency, eurRateNote, formatCentsCurrency, formatCurrency, getFxRates,
  resetFxRates, setFxRates, subscribeFxRates,
} from '../src/lib/bankroll/currencyUtils.js';
import { moneyChartTicks } from '../src/lib/bankroll/analyticsView.mjs';
import {
  chooseCurrency, defaultRateFor, initialCurrencyState, rateSourceNote, refreshPreset, typeRate,
} from '../src/lib/bankroll/entryCurrency.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

// The ECB file as published for 2026-11-27 (structure and the rates used here
// as read from https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml).
const ECB_SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<gesmes:Envelope xmlns:gesmes="http://www.gesmes.org/xml/2002-08-01" xmlns="http://www.ecb.int/vocabulary/2002-08-01/eurofxref">
	<gesmes:subject>Reference rates</gesmes:subject>
	<gesmes:Sender>
		<gesmes:name>European Central Bank</gesmes:name>
	</gesmes:Sender>
	<Cube>
		<Cube time='2026-11-27'>
			<Cube currency='USD' rate='1.0957'/>
			<Cube currency='JPY' rate='174.81'/>
			<Cube currency='CZK' rate='24.435'/>
			<Cube currency='DKK' rate='7.4737'/>
			<Cube currency='GBP' rate='0.83504'/>
			<Cube currency='HUF' rate='369.73'/>
			<Cube currency='PLN' rate='4.4678'/>
			<Cube currency='SEK' rate='11.2080'/>
			<Cube currency='CHF' rate='0.9157'/>
			<Cube currency='AUD' rate='1.6431'/>
			<Cube currency='CAD' rate='1.5608'/>
			<Cube currency='HKD' rate='8.5774'/>
		</Cube>
	</Cube>
</gesmes:Envelope>`;

const PAYLOAD = Object.freeze({
  asOf: '2026-11-27',
  source: 'ECB',
  usdPer: { EUR: 1.0957, GBP: 1.312153, CAD: 0.702012, AUD: 0.666849 },
});

function mockRes() {
  return {
    statusCode: 200, headers: {}, body: undefined,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
  };
}

test('parses the real ECB daily file and derives US dollars per unit', () => {
  const parsed = parseEcbDaily(ECB_SAMPLE);
  assert.equal(parsed.asOf, '2026-11-27');
  assert.equal(parsed.perEur.USD, 1.0957);
  assert.equal(parsed.perEur.GBP, 0.83504);
  assert.deepEqual(fxPayloadFromEcb(ECB_SAMPLE), PAYLOAD);
  // 1.0957 / 0.83504 = 1.312153..., so a pound is worth more than a dollar.
  assert.ok(PAYLOAD.usdPer.GBP > 1 && PAYLOAD.usdPer.CAD < 1 && PAYLOAD.usdPer.AUD < 1);
  assert.equal(usdToEurFrom(1.0957), 0.9127, 'Display EUR factor is 1 / USD-per-EUR');
  assert.equal(ECB_DAILY_URL, 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml');
  // Double-quoted attributes parse the same.
  assert.equal(parseEcbDaily(ECB_SAMPLE.replace(/'/g, '"')).perEur.CAD, 1.5608);
});

test('malformed or incomplete files are refused, never half-read', () => {
  assert.ok(parseEcbDaily('<html>Service Unavailable</html>').error);
  assert.ok(parseEcbDaily('').error);
  assert.ok(parseEcbDaily(null).error);
  assert.ok(parseEcbDaily(ECB_SAMPLE.replace("time='2026-11-27'", "time='2026-02-30'")).error, 'not a real day');
  assert.ok(parseEcbDaily("<Cube><Cube time='2026-11-27'></Cube></Cube>").error, 'no rates');
  assert.ok(parseEcbDaily(ECB_SAMPLE.replace("rate='1.0957'", "rate='-1'")).perEur.USD === undefined);
  // Without USD nothing can be derived.
  assert.ok(fxPayloadFromEcb(ECB_SAMPLE.replace("<Cube currency='USD' rate='1.0957'/>", '')).error);
  assert.ok(usdPerUnit({ GBP: 0.8 }).error);
  // A missing currency is left out (the picker then asks the player for it).
  const noAud = fxPayloadFromEcb(ECB_SAMPLE.replace("<Cube currency='AUD' rate='1.6431'/>", ''));
  assert.deepEqual(Object.keys(noAud.usdPer).sort(), ['CAD', 'EUR', 'GBP']);
});

test('the client accepts only a well-formed ECB answer', () => {
  assert.deepEqual(validFxPayload(PAYLOAD), PAYLOAD);
  assert.equal(validFxPayload({ ...PAYLOAD, source: 'other' }), null);
  assert.equal(validFxPayload({ ...PAYLOAD, asOf: 'yesterday' }), null);
  assert.equal(validFxPayload({ ...PAYLOAD, usdPer: { GBP: 1.3 } }), null, 'EUR is required');
  assert.deepEqual(validFxPayload({ ...PAYLOAD, usdPer: { EUR: 1.1, GBP: 'x', CAD: -1 } }).usdPer, { EUR: 1.1 });
  assert.equal(validFxPayload({ success: false, error: 'Exchange rates are unavailable right now' }), null);
});

test('route: GET only, cached publicly on success, 503 with no internals on failure', async () => {
  const ok = makeFxRatesHandler({ fetchImpl: async () => ({ ok: true, text: async () => ECB_SAMPLE }) });
  let res = mockRes();
  await ok({ method: 'GET', headers: {} }, res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, PAYLOAD);
  assert.equal(res.headers['cache-control'], 'public, s-maxage=21600, stale-while-revalidate=86400');
  assert.equal(FX_CACHE_CONTROL, res.headers['cache-control']);

  res = mockRes();
  await ok({ method: 'POST', headers: {} }, res);
  assert.equal(res.statusCode, 405);
  assert.equal(res.headers.allow, 'GET');

  const reported = [];
  for (const fetchImpl of [
    async () => { throw new Error('getaddrinfo ENOTFOUND www.ecb.europa.eu'); },
    async () => ({ ok: false, status: 502, text: async () => 'Bad Gateway' }),
    async () => ({ ok: true, text: async () => '<html>maintenance</html>' }),
  ]) {
    const handler = makeFxRatesHandler({ fetchImpl, report: (e) => reported.push(e) });
    res = mockRes();
    await handler({ method: 'GET', headers: {} }, res);
    assert.equal(res.statusCode, 503);
    assert.deepEqual(res.body, { success: false, error: 'Exchange rates are unavailable right now' });
    assert.equal(res.headers['cache-control'], 'no-store', 'a failure is never cached');
    assert.doesNotMatch(JSON.stringify(res.body), /ENOTFOUND|502|maintenance/);
  }
  assert.equal(reported.length, 3, 'each failure is reported server-side');

  const limited = makeFxRatesHandler({ fetchImpl: async () => { throw new Error('not reached'); }, rateLimit: (_q, r) => { r.status(429).json({}); return false; } });
  res = mockRes();
  await limited({ method: 'GET', headers: {} }, res);
  assert.equal(res.statusCode, 429);
});

test('the route file is public, rate limited, and schedules nothing', () => {
  const src = read('pages/api/bankroll/fx-rates.js');
  assert.match(src, /applyRateLimit\(req, res, LIMITS\.read\)/);
  assert.match(src, /makeFxRatesHandler\(/);
  assert.doesNotMatch(src, /guardBankrollRequest|req\.(query|body)|@supabase\/supabase-js|setInterval|cron/);
  const vercel = read('vercel.json');
  assert.doesNotMatch(vercel, /fx-rates/, 'never a Vercel cron');
  const hook = read('src/components/bankroll/useFxRates.js');
  assert.doesNotMatch(hook, /setInterval|setTimeout/, 'one request per page load, no polling');
  // Edge middleware enforces Bearer JWT on /api/bankroll/* by prefix, so
  // /api/bankroll/fx-rates must be explicitly exempted by exact pathname so
  // browsers can fetch live ECB rates without a 401 from middleware.ts.
  const mw = read('middleware.ts');
  assert.match(mw, /'\/api\/bankroll\/'/, 'all other /api/bankroll/* routes remain behind the edge JWT gate');
  assert.match(mw, /PUBLIC_AUTH_PREFIX_EXEMPT\s*=\s*new Set(?:<[^>]+>)?\(\[\s*'\/api\/bankroll\/fx-rates',?\s*\]\)/);
  assert.match(mw, /!isPublicAuthExempt/);
  assert.match(mw, /normalizedPublicPath/, 'trailing slash on /api/bankroll/fx-rates/ is normalized before exemption lookup');
});

test('parseEcbDaily handles arbitrary XML attribute ordering', () => {
  const xml = `<?xml version="1.0"?><gesmes:Envelope><Cube><Cube time="2026-12-02"><Cube rate="1.10" currency="USD"/><Cube currency="GBP" rate="0.85"/><Cube rate="1.50" currency="CAD"/><Cube currency="AUD" rate="1.60"/></Cube></Cube></gesmes:Envelope>`;
  const parsed = parseEcbDaily(xml);
  assert.equal(parsed.asOf, '2026-12-02');
  assert.equal(parsed.perEur.USD, 1.1);
  assert.equal(parsed.perEur.GBP, 0.85);
  assert.equal(parsed.perEur.CAD, 1.5);
  assert.equal(parsed.perEur.AUD, 1.6);
});

test('Display EUR uses the fetched rate once it is applied, the constant until then', () => {
  resetFxRates();
  assert.equal(getFxRates().status, 'pending');
  assert.equal(formatCurrency(1000, true), '€' + Math.round(1000 * USD_TO_EUR).toLocaleString('en-US'));
  let calls = 0;
  const stop = subscribeFxRates(() => { calls += 1; });
  assert.equal(setFxRates({ ...PAYLOAD, asOf: '2026-12-01', usdPer: { EUR: 1.25 } }), true);
  assert.equal(calls, 1);
  assert.equal(getFxRates().usdToEur, 0.8);
  // Every formatter reads the same rate, and converts once.
  assert.equal(formatCurrency(1000, true), '€800');
  assert.equal(formatCentsCurrency(100000, true), '€800.00');
  assert.equal(convertCurrency(1000, true), 800);
  assert.equal(formatCurrency(1000, false), '$1,000', 'US dollars never move');
  // The chart ruler maps back with the same rate it converted with.
  const ticks = moneyChartTicks(0, 1000000, true);
  assert.ok(ticks.every((usdCents) => Math.abs(Math.round(usdCents * 0.8) % 100) === 0));
  assert.equal(eurRateNote(), 'Converted at 0.8 per dollar, ECB rate of Dec 1, 2026. Tax reports, exports and entry forms stay in US dollars.');
  // The same answer again is not a change.
  setFxRates({ ...PAYLOAD, asOf: '2026-12-01', usdPer: { EUR: 1.25 } });
  assert.equal(calls, 1);
  stop();
  resetFxRates();
});

test('a failed fetch keeps the dated constant and says so', async () => {
  resetFxRates();
  assert.match(eurRateNote(), /^Converted at 0\.9127 per dollar, the saved ECB rate of Nov 27, 2026\./);
  assert.equal(await fetchFxRates(async () => ({ ok: false, status: 503, json: async () => ({}) })), null);
  assert.equal(await fetchFxRates(async () => { throw new TypeError('Failed to fetch'); }), null);
  assert.equal(await fetchFxRates(undefined), null);
  assert.equal(setFxRates(null), false);
  const rates = getFxRates();
  assert.equal(rates.status, 'unavailable');
  assert.equal(rates.usdToEur, USD_TO_EUR);
  assert.equal(eurRateNote(), "Converted at 0.9127 per dollar, the saved ECB rate of Nov 27, 2026, because today's rate could not be loaded. Tax reports, exports and entry forms stay in US dollars.");
  assert.equal(formatCurrency(1000, true), '€913');
  assert.deepEqual(await fetchFxRates(async () => ({ ok: true, json: async () => PAYLOAD })), PAYLOAD);
  resetFxRates();
});

test('the picker defaults EUR, GBP, CAD and AUD to the fetched ECB rates and dates them', () => {
  resetFxRates();
  const start = initialCurrencyState(null);
  // Before the fetch: only EUR, at the dated rate, labelled as saved.
  assert.deepEqual(chooseCurrency(start, 'EUR'), { currency: 'EUR', rate: '1.0957', source: 'ecb', asOf: '2026-11-27', live: false });
  assert.deepEqual(chooseCurrency(start, 'GBP'), { currency: 'GBP', rate: '', source: 'player' });
  assert.match(rateSourceNote({ code: 'EUR', source: 'ecb', asOf: '2026-11-27', live: false }), /Nov 27, 2026 \(Saved Rate; Today's Rate Is Not Loaded\)/);

  setFxRates(PAYLOAD);
  const live = getFxRates();
  assert.deepEqual(defaultRateFor('GBP', live), { rate: 1.312153, asOf: '2026-11-27', source: 'ecb', live: true });
  assert.deepEqual(chooseCurrency(start, 'CAD'), { currency: 'CAD', rate: '0.702012', source: 'ecb', asOf: '2026-11-27', live: true });
  assert.deepEqual(chooseCurrency(start, 'AUD').rate, '0.666849');
  assert.equal(
    rateSourceNote({ code: 'GBP', source: 'ecb', asOf: '2026-11-27', live: true }),
    'European Central Bank Reference Rate For GBP, Nov 27, 2026. Change It If You Were Given A Different Rate.',
  );

  // An untouched preset follows the rate when it arrives; a typed one never does.
  resetFxRates();
  const eurPreset = chooseCurrency(start, 'EUR');
  const gbpWaiting = chooseCurrency(start, 'GBP');
  const typed = typeRate(eurPreset, '1.2');
  setFxRates({ ...PAYLOAD, usdPer: { ...PAYLOAD.usdPer, EUR: 1.1 } });
  assert.deepEqual(refreshPreset(eurPreset), { currency: 'EUR', rate: '1.1', source: 'ecb', asOf: '2026-11-27', live: true });
  assert.equal(refreshPreset(gbpWaiting).rate, '1.312153');
  assert.equal(refreshPreset(typed), typed);
  const saved = { currency: 'CAD', rate: '0.71', source: 'saved' };
  assert.equal(refreshPreset(saved), saved);
  assert.equal(refreshPreset(start), start);
  resetFxRates();
});

test('the page loads the rate once and memoised money views follow it', () => {
  const page = read('pages/hub/bankroll-manager.js');
  assert.match(page, /useLoadFxRates\(\);/);
  assert.match(read('src/components/bankroll/sections/SettingsSection.jsx'), /\{eurRateNote\(fxRates\)\}/);
  for (const f of ['BankrollTrendChart', 'TokeTracker', 'TripReport', 'SeriesTracker', 'TokeDashboard', 'toke/CompletedEventsList']) {
    const src = read(`src/components/bankroll/${f}.jsx`);
    if (/export default (React\.)?memo\(/.test(src)) assert.match(src, /useFxRates\(\);/, f);
  }
  assert.match(read('src/components/bankroll/StakeAffordability.jsx'), /\[data, bankroll, displayEUR, fxRates\]/);
  const modal = read('src/components/bankroll/LogEntryModal.jsx');
  assert.match(modal, /refreshPreset\(state, fxRates\)/);
});
