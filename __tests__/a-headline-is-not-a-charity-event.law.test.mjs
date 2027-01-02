/**
 * A news headline is not a charity event (2027-01-02).
 *
 * smarter.poker/charity carried 14 events of real charities that no charity had made. Our harvester
 * took each title, and often the organization, from a news headline, gave every one the same invented
 * goal, buy-in, sponsorship and player count, and the page told Google a date it had made up.
 * Nothing we harvest is published, nothing nobody stated is shown, and every door says the same.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRouteContext, fakeSupabase, loadModule, response } from './helpers/api-route-vm.mjs';
import * as engine from '../src/lib/growth/pokerLeadEngine.mjs';
import * as tokens from '../src/lib/growth/pokerLeadTokens.server.mjs';
import * as lifecycle from '../src/lib/growth/growthEventLifecycle.server.mjs';
import * as homeGameSolvers from '../src/lib/home-games/homeGameSolvers.mjs';
import { buildPublicCharityEventUrls } from '../src/lib/seo/sitemapBuilders.mjs';
import { formatStatedDollars, onlyShownCharityListings } from '../src/lib/growth/publicCharityListings.mjs';

const ROOT = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, ROOT), 'utf8');

const row = (over) => ({
  id: over.slug, event_date: '2027-04-15', city: 'Las Vegas', state: 'NV', is_public: true, listing_origin: 'organizer_verified',
  target_raise_dollars: 5793, suggested_buyin_dollars: 100, table_sponsor_dollars: 250, expected_players: 60, sponsor_slots: [], ...over,
});
const rows = () => [
  row({ slug: 'headline-las-vegas', table_code: 'CH-LDLH3P', organization_name: 'Ante4Autism', event_title: 'Ante4Autism Poker Tournament adds, renews sponsors.', listing_origin: 'public_unclaimed', event_date: null }),
  row({ slug: 'rotary-las-vegas', table_code: 'CH-R7TARY', organization_name: 'Las Vegas Rotary', event_title: 'Rotary Poker Night' }),
];
const database = () => fakeSupabase({
  tables: {
    growth_charity_events: rows(),
    growth_live_clocks: [{ table_code: 'CH-LDLH3P', vertical: 'charities', event_title: 'Ante4Autism Poker Tournament adds, renews sponsors.', max_seats: 60 }],
  },
});
const deps = (db) => ({
  apiSupabase: { getServiceSupabase: () => db },
  apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
  apiErrorHandler: { reportApiError() {} },
  pokerLeadEngine: engine, 'pokerLeadTokens.server': tokens, 'growthEventLifecycle.server': lifecycle,
  'growthReceiptDelivery.server': { sendGrowthCaptureReceipt: async () => ({ ok: true }) },
  'web-push': { vapidConfig: () => null }, 'push-endpoint': { validatePushEndpoint: () => ({ ok: false }), validatePushKeys: () => ({ ok: false }) },
  homeGameSolvers,
});
async function call(path, req, db = database()) {
  const route = await loadModule(path, deps(db), createRouteContext({ process: { env: { GROWTH_CAPTURE_SECRET: 'test-only' } } }));
  const res = response();
  await route.namespace.default({ method: 'GET', query: {}, body: {}, headers: {}, ...req }, res);
  return { res, db };
}

test('the event API knows the organizer\'s event and not the headline', async () => {
  const api = 'pages/api/growth/charity-event.js';
  assert.equal((await call(api, { query: { slug: 'headline-las-vegas' } })).res.statusCode, 404);
  const own = (await call(api, { query: { slug: 'rotary-las-vegas' } })).res;
  assert.equal(own.statusCode, 200);
  assert.equal(own.body.event.organization_name, 'Las Vegas Rotary');
});

test('nobody can reserve, sponsor or take over a headline', async () => {
  const who = { slug: 'headline-las-vegas', email: 'player@example.org', displayName: 'A Player', businessName: 'A Business', sponsorName: 'A Business', organizationName: 'Anyone' };
  for (const body of [
    { ...who }, { ...who, action: 'pledge_sponsor' }, { ...who, action: 'submit_guest_sponsor_pledge' },
    { ...who, action: 'express_charity_player_pre_rsvp' }, { ...who, action: 'claim_unclaimed_listing' },
  ]) {
    const { res, db } = await call('pages/api/growth/charity-event.js', { method: 'POST', body });
    assert.equal(res.statusCode, body.action === 'claim_unclaimed_listing' ? 410 : 404, `${body.action || 'reserve'}: ${JSON.stringify(res.body)}`);
    assert.equal(db.calls.writes.length, 0, `${body.action || 'reserve'} wrote something`);
  }
});

test('its table code opens nothing either', async () => {
  for (const path of ['pages/api/growth/table-scan.js', 'pages/api/growth/clock-sync.js']) {
    assert.equal((await call(path, { query: { code: 'ch-ldlh3p' } })).res.statusCode, 404, path);
    const post = await call(path, { method: 'POST', body: { action: 'submit_guest_sponsor_pledge', tableCode: 'CH-LDLH3P', sponsorName: 'A Business', email: 'a@example.org' } });
    assert.equal(post.res.statusCode, 404, path);
    assert.equal(post.db.calls.writes.length, 0, path);
  }
  for (const page of ['tv', 'embed/clock', 'recap', 'league', 'table-scan']) {
    assert.match(read(`pages/${page}/[code].js`), /await isHeadlineListingCode\(adm, \w+\)\)\)? return \{ notFound: true \}/, page);
  }
});

test('the calendar has no file for a headline, and no made-up day for an event without one', async () => {
  const ics = 'pages/api/calendar/charity-event.ics.js';
  for (const query of [{ slug: 'headline-las-vegas' }, { code: 'CH-LDLH3P' }, { code: 'CH-LDLH3P', format: 'vcf' }]) {
    assert.equal((await call(ics, { query })).res.statusCode, 404, JSON.stringify(query));
  }
  const dated = (await call(ics, { query: { slug: 'rotary-las-vegas' } })).res;
  assert.equal(dated.statusCode, 200);
  assert.match(dated.body, /DTSTART;VALUE=DATE:20270415/);
  const db = database();
  db.tables.growth_charity_events[1].event_date = null;
  assert.equal((await call(ics, { query: { slug: 'rotary-las-vegas' } }, db)).res.statusCode, 404);
});

test('Google is told an event only when its organizer dated it, and a price only when one was stated', () => {
  const own = { slug: 'x', organization_name: 'Rotary', event_date: '2027-04-15' };
  assert.equal(engine.buildCharityEventJsonLd({ ...own, event_date: null, event_month: 3 }), null);
  assert.equal(engine.buildCharityEventJsonLd({ ...own, listing_origin: 'public_unclaimed' }), null);
  assert.equal(engine.buildCharityEventJsonLd(null), null);
  assert.equal(engine.buildCharityEventJsonLd(own).offers, undefined);
  assert.equal(engine.buildCharityEventJsonLd({ ...own, suggested_buyin_dollars: 75 }).offers.price, '75');
  assert.equal(formatStatedDollars(null), '');
  assert.equal(formatStatedDollars(5000), '$5,000');
});

test('no picture is drawn for a headline, whatever its address says', async () => {
  const { fetchPublicFlyerDataByCode } = await import('../pages/api/og/event-flyer.js');
  const env = { url: process.env.NEXT_PUBLIC_SUPABASE_URL, key: process.env.SUPABASE_SECRET_KEY };
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
  process.env.SUPABASE_SECRET_KEY = 'test-only';
  try {
    const answer = (url) => ({ ok: true, json: async () => (url.includes('growth_charity_events') ? [rows()[0]] : []) });
    assert.deepEqual(await fetchPublicFlyerDataByCode('CH-LDLH3P', async (url) => answer(url)), { rejectedSynthetic: true });
  } finally {
    for (const [name, value] of [['NEXT_PUBLIC_SUPABASE_URL', env.url], ['SUPABASE_SECRET_KEY', env.key]]) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
  }
  const card = read('pages/api/og/charity-event.js');
  assert.match(card, /if \(dbRow && \(isHeadlineListing\(dbRow\) \|\| dbRow\.is_public === false\)\) \{\s*return new Response\('Charity Event Not Found', \{\s*status: 404/);
  assert.doesNotMatch(card, /growth_charity_events\?slug=[^`]*is_public=eq/, 'a hidden row must be read to be refused');
});

test('the sitemap lists only the organizer\'s event', async () => {
  const urls = JSON.stringify(await buildPublicCharityEventUrls(rows()));
  assert.match(urls, /rotary-las-vegas/);
  assert.doesNotMatch(urls, /headline-las-vegas/);
  const asked = [];
  const query = { eq(column, value) { asked.push([column, value]); return query; } };
  onlyShownCharityListings(query);
  assert.deepEqual(asked, [['is_public', true], ['listing_origin', 'organizer_verified']]);
});

test('no code publishes a headline, and no reader decides for itself what is public', () => {
  const files = execFileSync('git', ['ls-files', 'pages', 'src', 'lib'], { cwd: ROOT, encoding: 'utf8' })
    .split('\n').filter((f) => /\.(m?js|jsx|ts|tsx)$/.test(f) && f !== 'src/lib/growth/publicCharityListings.mjs');
  const writes = [];
  const ownRule = [];
  const madeUp = [];
  for (const file of files) {
    let text;
    try { text = read(file); } catch { continue; }
    if (/listing_origin:\s*'public_unclaimed'/.test(text)) writes.push(file);
    for (const chain of text.matchAll(/\.from\('growth_charity_events'\)(?:(?!\.from\().){0,900}/gs)) {
      // The staff count of unclaimed rows is the one reader that wants them.
      const statement = chain[0].split(/;\n/)[0];
      if (/^\s*\.eq\('is_public', true\)/m.test(statement) && !/'public_unclaimed'/.test(statement)) ownRule.push(file);
    }
    if (/(target_raise|suggested_buyin|table_sponsor)_dollars \|\| [1-9]\d*\)\.toLocale/.test(text)) madeUp.push(file);
  }
  assert.deepEqual(writes, [], 'these write a listing nobody made');
  assert.deepEqual(ownRule, [], 'these read public charity events without onlyShownCharityListings()');
  assert.deepEqual(madeUp, [], 'these print a figure nobody stated');
});
