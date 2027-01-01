/**
 * LAW: a task opens where the browser will show it, and one bad moment at a
 * partner never takes it away (2026-12-25).
 *
 * Why it broke: launch looked at the partner's own framing headers and not at
 * our enforced frame-src, which the browser checks on every step of the way. An
 * Offery link was never on that list, so every web task of theirs was an empty
 * page. And one 5xx, met by one player, hid a task from everybody for good.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { fakeReq, fakeRes, loadRoute, withEnv } from './helpers/admin-second-factor-harness.mjs';
import { clearOfferFeedCache, stampCatalogRowClickUrl, readOfferFeedCache, writeOfferFeedCache, OFFER_FEED_CACHE_MS } from '../src/lib/offerwall/feed/aggregate.mjs';
import { parseClickReceipt } from '../src/lib/offerwall/feedIntelligence.mjs';
import { inspectOfferLaunch, isSurveyLink, launchVerdict, opensInTab, storeListingUrl } from '../src/lib/offerwall/launchInspect.mjs';
import { addFailure, MIN_SPAN_MS } from '../src/lib/offerwall/launchFailures.mjs';
import { clearPlayerSurveys, GRACE_MS, playerSurveys } from '../src/lib/offerwall/playerSurveys.mjs';
import { launchesThatOpened } from '../src/lib/offerwall/launchesThatOpened.mjs';
import { recordDailyHealthAlerts } from '../src/lib/offerwall/dailyMicroTaskHealth.mjs';
import { recheckHiddenLinks } from '../src/lib/offerwall/engine/sync.mjs';

const require = createRequire(import.meta.url);
const { FRAME_SOURCES, frameUrlAllowed } = require('../src/lib/security/frameHosts.js');
const USER = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

/** Answers `routes[url]`: a string is a redirect, a number a status. */
const web = (routes, seen = []) => async (url) => {
  seen.push(String(url));
  const answer = routes[String(url)] ?? 200;
  return typeof answer === 'string' ? { status: 302, headers: { location: answer } } : { status: answer, headers: {} };
};
const GG = `https://offerwall.gg/wall/p/click/1?userId=${USER}`;
const look = (clickUrl, routes) => inspectOfferLaunch({ clickUrl, fetchImpl: web(routes) });

test('the launch answer and the enforced policy read one list', async () => {
  // The real config file and its real headers(); only the PWA build plugin is left out.
  const at = fileURLToPath(new URL('../next.config.js', import.meta.url));
  const load = createRequire(at);
  const mod = { exports: {} };
  runInNewContext(readFileSync(at, 'utf8'), {
    module: mod, process, console, __dirname: dirname(at),
    require: (name) => (name === '@ducanh2912/next-pwa' ? { default: () => (value) => value } : load(name)),
  });
  const config = await mod.exports;
  const policies = (await config.headers()).flatMap((rule) => rule.headers)
    .filter((header) => header.key === 'Content-Security-Policy' && /frame-src/.test(header.value));
  assert.ok(policies.length > 0);
  for (const { value } of policies) {
    const stated = /frame-src ([^;]+)/.exec(value)[1].trim().split(/\s+/);
    assert.deepEqual(stated, [...FRAME_SOURCES]);
    // The browser's own reading of the real header, for each address.
    for (const [url, allowed] of [[GG, true], ['https://www.rapidoreach.com/ofw/', true], ['https://a.ogtrk.net/x', true],
      ['https://offery.io/click/k/1/u', false], ['https://www.doordash.com/', false], ['http://offerwall.gg/', false],
      ['https://offerwall.gg.evil.example/', false], ['https://accounts.google.com/other', false]]) {
      assert.equal(frameUrlAllowed(url, stated), allowed, url);
    }
  }
  const source = readFileSync(new URL('../next.config.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /["'`]frame-src /, 'next.config.js holds no list of its own');
});

test('a task opens in a frame only when every step of its way may be framed', async () => {
  const tab = async (url, routes = {}) => opensInTab(await look(url, routes));
  assert.equal(await tab(GG), false);
  assert.equal(await tab(GG, { [GG]: 'https://admantum.com/offer' }), false);
  assert.equal(await tab(GG, { [GG]: 'https://www.doordash.com/' }), true, 'the last step is not on the list');
  assert.equal(await tab(GG, { [GG]: 'https://track.example/x', 'https://track.example/x': 'https://admantum.com/offer' }), true, 'nor is one in between');
  assert.equal(await tab(`https://offery.io/click/k/1/${USER}`), true);
  const loop = Object.fromEntries(Array.from({ length: 9 }, (_, n) => [`https://offerwall.gg/${n}`, `https://offerwall.gg/${n + 1}`]));
  assert.equal(await tab('https://offerwall.gg/0', loop), true, 'an end nobody saw is not a known end');
  const down = await inspectOfferLaunch({ clickUrl: GG, fetchImpl: async () => { throw new Error('timeout'); } });
  assert.deepEqual([opensInTab(down), launchVerdict(down)], [true, 'unknown']);
  const denied = await inspectOfferLaunch({ clickUrl: GG, fetchImpl: async () => ({ status: 200, headers: { 'x-frame-options': 'DENY' } }) });
  assert.equal(opensInTab(denied), true);
});

function offersDb(row) {
  return { row, auth: { getUser: async () => ({ data: { user: { id: USER } }, error: null }) }, from(table) {
    let patch = null;
    const rows = table === 'micro_task_offers' && row ? [row] : [];
    const tests = [];
    const run = () => {
      const hit = rows.filter((item) => tests.every((ok) => ok(item)));
      if (patch) hit.forEach((item) => Object.assign(item, patch));
      return { data: hit, error: null };
    };
    const q = {
      select: () => q, limit: () => q, in: () => q, order: () => q,
      eq: (k, v) => { if (k === 'id') tests.push((item) => item.id === v); return q; },
      is: (k, v) => { tests.push((item) => (item[k] ?? null) === v); return q; },
      not: (k) => { tests.push((item) => item[k] != null); return q; },
      update: (next) => { patch = next; return q; }, insert: async () => ({ error: null }),
      maybeSingle: async () => ({ data: run().data[0] || null, error: null }),
      then: (ok, bad) => Promise.resolve().then(run).then(ok, bad),
    };
    return q;
  } };
}

const OFFERY_ROW = { id: 'offery:1', provider: 'offery', offer_id: '1', status: 'live', hidden_reason: null, tracking_url: 'https://offery.io/click/k/1/{USER_ID}' };

async function launch(db, { provider = 'offery', offerId = '1', url = `https://offery.io/click/k/1/${USER}`, routes = {}, seen = [] } = {}) {
  const route = await loadRoute('pages/api/offerwall/launch.js', {
    doubles: {
      '../../../src/lib/supabaseServerClient': { createClient: () => db },
      '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: { read: {} } },
      '../../../src/lib/offerwall/ledgerReadAlert.mjs': { reportLedgerUnreadable: async () => {} },
      '../../../src/lib/offerwall/feed/aggregate.mjs': { clearOfferFeedCache: () => {}, stampCatalogRowClickUrl },
      '../../../src/lib/offerwall/taskStanding.mjs': { taskStanding: async () => 'open', TASK_ENDED: { ok: false, code: 'task_ended' }, CLOSED_HERE: {} },
      '../../../src/lib/offerwall/offerLaunchGate.mjs': { refuseOfferLaunch: async () => null },
    },
    real: ['activity', 'feedIntelligence', 'crypto', 'adapters/contract', 'adapters/offery', 'providers', 'launchInspect', 'launchFailures', 'samePerson', 'listedTerms']
      .map((name) => `../../../src/lib/offerwall/${name}.mjs`),
  });
  const saved = globalThis.fetch;
  globalThis.fetch = web(routes, seen);
  const res = fakeRes();
  try {
    await withEnv({ SUPABASE_SERVICE_ROLE_KEY: 'k' }, () => route.default(fakeReq({
      method: 'GET', headers: { authorization: 'Bearer x' }, query: { mode: 'json', provider, offerId, u: url },
    }), res));
  } finally {
    globalThis.fetch = saved;
  }
  return res;
}

test('the launch route says tab or frame, and an older page is never sent to an empty frame', async () => {
  const offery = await launch(offersDb({ id: 'offery:1' }));
  assert.deepEqual([offery.statusCode, offery.body.mode, offery.body.openIn, offery.body.frameBlocked, offery.body.tabUrl],
    [200, 'frame', 'tab', true, `https://offery.io/click/k/1/${USER}`]);
  const framed = await launch(offersDb(null), { provider: 'offerwallgg', url: GG });
  assert.deepEqual([framed.body.openIn, framed.body.frameBlocked, framed.body.tabUrl], ['frame', false, undefined]);
});

// 2026-12-31: Club Arena refused the tab answer and every market:// listing, so 13 launches by
// four players opened nothing. Both repositories now read one list of answers.
test('the route gives exactly the answers Club Arena is proved to open, and records which one', async () => {
  const contract = JSON.parse(readFileSync(new URL('./fixtures/micro-task-launch-answers.json', import.meta.url), 'utf8'));
  for (const { way, redirectsTo, body } of contract.answers) {
    const db = offersDb(null);
    const clicks = [];
    const from = db.from;
    db.from = (table) => Object.assign(from(table), { insert: async (row) => { if (row.event === 'click') clicks.push(row); return { error: null }; } });
    const res = await launch(db, { provider: 'offerwallgg', url: contract.clickUrl, routes: redirectsTo ? { [contract.clickUrl]: redirectsTo } : {} });
    const { clickId, hops, outboundPath, ...rest } = res.body;
    assert.deepEqual(rest, body, redirectsTo || way);
    assert.ok(clickId && Number.isInteger(hops));
    if (way === 'store') assert.equal(outboundPath, `/api/offerwall/out?u=${encodeURIComponent(body.storeUrl)}`);
    assert.equal(parseClickReceipt(clicks[0]).opens, way);
  }
  assert.deepEqual([...new Set(contract.answers.map((row) => row.way))].sort(), ['frame', 'store', 'tab']);
  assert.equal(storeListingUrl('market://search?q=x'), 'market://search?q=x', 'only a listing is rewritten');
  assert.equal(storeListingUrl('https://play.google.com.evil.example/store/apps/details?id=a.b'), null);
});

test('launches that open nothing reach the owner, and close when they open again', async () => {
  // The real evening of 2026-12-31: one launch from World Hub started, nine from Club Arena did not.
  const now = Date.parse('2027-01-01T04:00:00Z');
  const row = (user_id, event, time, offer_id = '605') => ({ user_id, provider: 'offerwallgg', offer_id, event, created_at: `2027-01-01T02:${time}Z` });
  const evening = [row('d', 'click', '30:07'), row('d', 'start', '30:08', 'offerwallgg:605'), row('d', 'click', '30:53'), row('d', 'click', '31:17', '612520'),
    row('d', 'click', '31:34', '336'), row('d', 'click', '32:10'), row('d', 'click', '32:55'), row('d', 'click', '36:44'), row('d', 'click', '47:35'),
    row('k', 'click', '44:43'), row('k', 'click', '45:37', '471386')];
  const broken = launchesThatOpened({ activityRows: evening, now });
  assert.deepEqual(broken, [{ provider: 'offerwallgg', launches: 10, unopened: 9, blockedPlayers: 2, ok: false }]);
  assert.equal(launchesThatOpened({ activityRows: evening.filter((item) => item.user_id === 'd'), now })[0].ok, true, 'one player alone proves nothing');
  assert.deepEqual(launchesThatOpened({ activityRows: evening, now: now + 2 * 86_400_000 }), []);
  const fixed = launchesThatOpened({ activityRows: evening.flatMap((item) => (item.event === 'click' ? [item, { ...item, event: 'start' }] : [item])), now });
  assert.equal(fixed[0].unopened, 0);

  const events = [];
  const io = { record: async (list) => events.push(...list), openIds: async ({ alertname }) => (alertname === 'OfferwallLaunchOpensNothing' ? [7] : []) };
  await recordDailyHealthAlerts({ launches: broken }, io);
  await recordDailyHealthAlerts({ launches: fixed }, io);
  assert.deepEqual(events.map((item) => [item.alertname, item.status]), [['OfferwallLaunchOpensNothing', 'firing'], ['OfferwallLaunchOpensNothing', 'resolved']]);
  assert.match(events[0].payload.summary, /9 of 10 offerwallgg launches by 2 players/);
});

test('a survey always opens in a tab, and our server never visits it first', async () => {
  for (const provider of ['rapidoreach', 'cpx', 'bitlabs']) assert.equal(isSurveyLink({ provider, offerId: '1' }), true, provider);
  assert.equal(isSurveyLink({ provider: 'offerwallgg', offerId: 'offerwallgg:survey-9' }), true);
  assert.equal(isSurveyLink({ provider: 'offerwallgg', offerId: '9' }), false);
  const seen = [];
  const res = await launch(offersDb(null), { provider: 'rapidoreach', url: `https://www.rapidoreach.com/ofw/api-surveys/?api_respondent_id=${USER}`, seen });
  assert.deepEqual([res.statusCode, res.body.openIn, seen], [200, 'tab', []]);
});

test('one failing answer hides nothing; three players an hour apart do; a page that is gone does at once', async () => {
  const url = `https://offery.io/click/k/1/${USER}`;
  const row = { ...OFFERY_ROW };
  const failing = () => launch(offersDb(row), { routes: { [url]: 503 } });
  const first = await failing();
  assert.deepEqual([first.statusCode, first.body.code, row.status], [503, 'partner_not_answering', 'live']);
  await failing();
  assert.deepEqual([Object.keys(row.launch_failures), row.status], [[USER], 'live'], 'the same player again is not more evidence');

  await launch(offersDb(row));
  assert.equal(row.launch_failures, null, 'a launch that works ends the count');

  const now = Date.now();
  row.launch_failures = { a: new Date(now - MIN_SPAN_MS - 1000).toISOString(), b: new Date(now - 1000).toISOString() };
  await failing();
  assert.deepEqual([row.status, row.hidden_reason], ['hidden', 'launch_failed']);

  const minutes = (n) => new Date(now - n * 60_000).toISOString();
  assert.equal(addFailure({ a: minutes(9), b: minutes(5) }, { userId: 'c', now }).hide, false, 'one short outage');
  assert.equal(addFailure({ a: minutes(26 * 60), b: minutes(70) }, { userId: 'c', now }).hide, false, 'yesterday is forgotten');

  const gone = { ...OFFERY_ROW };
  assert.equal((await launch(offersDb(gone), { routes: { [url]: 404 } })).statusCode, 410);
  assert.equal(gone.status, 'hidden');

  // An advertiser that turns our server away with a 5xx may open for the player.
  const shy = { ...OFFERY_ROW };
  const opened = await launch(offersDb(shy), { routes: { [url]: 'https://shop.example/', 'https://shop.example/': 503 } });
  assert.deepEqual([opened.statusCode, opened.body.openIn, shy.status], [200, 'tab', 'live']);
});

test('only our own link for a task is evidence against it', async () => {
  // Any address on a partner's host that names the player was enough: one 404 hid any task from everybody.
  const row = { ...OFFERY_ROW };
  for (const status of [404, 503]) {
    const url = `https://offery.io/no-such-page/${USER}`;
    const res = await launch(offersDb(row), { url, routes: { [url]: status } });
    assert.equal(res.statusCode, status === 404 ? 410 : 503);
    assert.deepEqual([row.status, row.launch_failures], ['live', undefined], String(status));
  }
});

test('a task hidden for its link comes back when the link answers, and not before', async () => {
  const offer = (id) => ({ id, provider: 'offery', trackingUrl: `https://offery.io/click/k/${id}/u` });
  const existingById = new Map([
    ['offery:1', { hidden_reason: 'launch_failed' }], ['offery:2', { hidden_reason: 'launch_failed' }], ['offery:3', { hidden_reason: 'no_payout,launch_failed' }],
    ['offery:4', { hidden_reason: 'launch_failed' }], ['offery:5', { hidden_reason: 'no_payout' }],
  ]);
  const seen = [];
  const fetchImpl = async (url) => {
    seen.push(url);
    if (url.includes('/4/')) throw new Error('timeout');
    return { status: url.includes('/2/') ? 404 : 200, headers: {} };
  };
  const back = await recheckHiddenLinks([1, 2, 3, 4, 5].map((id) => offer(String(id))), { existingById, fetchImpl });
  assert.deepEqual([...back].sort(), ['offery:1', 'offery:3']);
  assert.equal(seen.length, 4, 'only links we hid a task for are visited');
});

test('no list waits for a slow survey partner', async () => {
  clearPlayerSurveys();
  let answer;
  let asked = 0;
  const adapter = { id: 'slow', fetchOffers: () => { asked += 1; return new Promise((resolve) => { answer = resolve; }); } };
  const ctx = { userId: USER, ip: '1.2.3.4', country: 'US' };
  const started = Date.now();
  assert.deepEqual(await playerSurveys(adapter, ctx), { offers: [], at: 0, pending: true });
  assert.ok(Date.now() - started < GRACE_MS + 250);
  answer([{ id: '1' }]);
  await new Promise((resolve) => { setImmediate(resolve); });
  const next = await playerSurveys(adapter, ctx);
  assert.deepEqual([next.offers, next.pending, asked], [[{ id: '1' }], false, 1]);
  const failing = { id: 'down', fetchOffers: async () => { asked += 1; throw new Error('down'); } };
  await assert.rejects(playerSurveys(failing, ctx), /down/);
  await assert.rejects(playerSurveys(failing, ctx), /down/);
  assert.equal(asked, 2, 'a partner that is down is not asked again at once');
  await playerSurveys({ id: 'slow', fetchOffers: async () => { asked += 1; return []; } }, { ...ctx, userId: 'another player' });
  assert.equal(asked, 3, 'one player never gets another one\'s surveys');

  writeOfferFeedCache('k', {}, 100_000, 60_000);
  assert.equal(readOfferFeedCache('k', 60_000 + OFFER_FEED_CACHE_MS - 1) !== null, true);
  assert.equal(readOfferFeedCache('k', 60_000 + OFFER_FEED_CACHE_MS), null, 'CPX allows two minutes from when the survey list was made');
  clearOfferFeedCache();
});
