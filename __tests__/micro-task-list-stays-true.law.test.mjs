/**
 * LAW: the Micro Tasks list says what is open now, to the player who asks.
 * Dan, 2026-12-25: refresh the list every few hours, and check a task at Start.
 * Why each part broke: .agent/audits/2026-12-25-micro-task-list-stays-true.md
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fakeReq, fakeRes, loadRoute, withEnv } from './helpers/admin-second-factor-harness.mjs';
import { BUNDLED_ADAPTERS, OFFERWALL_ADAPTERS, ensureOfferwallAdaptersLoaded } from '../src/lib/offerwall/adapters/index.mjs';
import { clickUrlCarriesUserId, normalizeOffer, statedCountries } from '../src/lib/offerwall/adapters/contract.mjs';
import bitlabs from '../src/lib/offerwall/adapters/bitlabs.mjs';
import offery from '../src/lib/offerwall/adapters/offery.mjs';
import offerwallgg from '../src/lib/offerwall/adapters/offerwallgg.mjs';
import { mapOgadsAdapterOffer } from '../src/lib/offerwall/adapters/ogads.mjs';
import { normalizeAdmantumOffer } from '../src/lib/offerwall/adapters/admantum.mjs';
import { appImagePath, fetchAppImage, MAX_ART_BYTES, storableAppImage } from '../src/lib/offerwall/appArt.mjs';
import { buildOfferFeed, clearOfferFeedCache, normalizeCatalogOfferRows, stampCatalogRowClickUrl } from '../src/lib/offerwall/feed/aggregate.mjs';
import { feedGuidance } from '../src/lib/offerwall/feed/playerGuidance.mjs';
import { filterOffersByGeo, markPreviouslyInstalled, offerOpenIn } from '../src/lib/offerwall/feedIntelligence.mjs';
import { becauseOf, buysFor } from '../src/lib/offerwall/guidance.mjs';
import { runLightRefresh } from '../src/lib/offerwall/engine/refresh.mjs';
import { attachPartnerSteps, runMicroTaskSync } from '../src/lib/offerwall/engine/sync.mjs';
import { MICRO_TASK_REFRESH_UTC_HOURS, MICRO_TASK_SYNC_UTC_HOURS, isDailySyncHour } from '../src/lib/offerwall/engine/chicagoSchedule.mjs';
import { MICRO_TASK_PROVIDERS, getMicroTaskProvider } from '../src/lib/offerwall/engine/registry.mjs';
import { settlePartnerMessage } from '../src/lib/offerwall/postbackInbox.mjs';
import { surveyStartFor } from '../src/lib/offerwall/surveyMatch.mjs';
import { forgetTaskAnswers, taskStanding } from '../src/lib/offerwall/taskStanding.mjs';
import { whatToDo } from '../src/lib/offerwall/whatToDo.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const USER = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const NOW = new Date('2026-12-26T17:07:00Z');
const SEEN = '2026-12-26T10:07:00Z';
const GG = { OFFERWALLGG_PUBLIC_KEY: 'pub', OFFERWALLGG_SECRET_KEY: 'sec', OFFERWALLGG_PLACEMENT_ID: '1' };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** Tables in memory, with the filters these paths use. */
function memoryDb(tables = {}) {
  const writes = [];
  return {
    tables,
    writes,
    from(table) {
      const rows = tables[table] || (tables[table] = []);
      const tests = [];
      let write = null;
      let span = null;
      const run = () => {
        const hit = rows.filter((row) => tests.every((ok) => ok(row)));
        if (write?.kind === 'update') {
          for (const row of hit) Object.assign(row, write.patch);
          writes.push({ table, ...write, ids: hit.map((row) => row.id) });
          return { data: null, error: null };
        }
        if (write) {
          for (const next of [].concat(write.rows)) {
            const old = write.kind === 'upsert' && rows.find((row) => row.id === next.id);
            if (old) Object.assign(old, next); else rows.push({ ...next });
          }
          writes.push({ table, ...write });
          return { data: null, error: null };
        }
        return { data: (span ? hit.slice(span[0], span[1] + 1) : hit).map((row) => ({ ...row })), error: null };
      };
      const q = {
        select: () => q, order: () => q, limit: () => q, gte: () => q,
        range: (a, b) => { span = [a, b]; return q; },
        eq: (k, v) => { tests.push((row) => row[k] === v); return q; },
        is: (k, v) => { tests.push((row) => (row[k] ?? null) === v); return q; },
        not: () => q,
        in: (k, v) => { tests.push((row) => v.includes(row[k])); return q; },
        update: (patch) => { write = { kind: 'update', patch }; return q; },
        upsert: (next) => { write = { kind: 'upsert', rows: next }; return q; },
        insert: (next) => { write = { kind: 'insert', rows: next }; return q; },
        maybeSingle: async () => { const { data, error } = run(); return { data: data?.[0] || null, error }; },
        then: (ok, bad) => Promise.resolve().then(run).then(ok, bad),
      };
      return q;
    },
  };
}

const ggOffer = (id, extra = {}) => ({
  id, name: `Puzzle ${id}`, description: 'Reach level 10.', reward: 100, categories: ['games'], devices: [], countries: ['US'], image: `https://cdn.offerwall.gg/${id}.png`, ...extra,
});
const ggRow = (id, extra = {}) => ({
  id: `offerwallgg:${id}`, provider: 'offerwallgg', offer_id: String(id), title: `Puzzle ${id}`, status: 'live', featured: false,
  hidden_reason: null, payout_diamonds: 100, first_seen_at: SEEN, last_seen_at: SEEN, milestones: null, measured_success_rate: 0.9, ...extra,
});
/** The partner lists `offers`; single-offer calls answer `goals`. */
const partner = (offers, { goals = [], asked = [] } = {}) => async (raw) => {
  const url = new URL(raw);
  const one = /\/api\/v1\/offers\/(\d+)$/.exec(url.pathname);
  if (one) { asked.push(one[1]); return json({ success: true, data: { offer: { id: Number(one[1]), goals } } }); }
  if (url.pathname === '/api/v1/offers') return json({ success: true, data: { offers, pagination: { pages: 1 } } });
  return json({ success: false }, 404);
};
const refresh = (db, fetchImpl, env = GG) => runLightRefresh({ supabase: db, env, fetchImpl, now: NOW });

test('the light refresh follows the partner and leaves the daily sync its work', async () => {
  const db = memoryDb({ micro_task_offers: [
    ggRow(1, { status: 'featured', featured: true }),
    ggRow(2),
    ggRow(3, { status: 'expired', hidden_reason: 'partner_ended' }),
    ggRow(4, { status: 'expired', hidden_reason: 'launch_failed' }),
    ggRow(5, { status: 'hidden', hidden_reason: 'no_payout' }),
    ggRow(6),
  ] });
  const result = await refresh(db, partner([ggOffer(1), ggOffer(2, { reward: 150 }), ggOffer(3), ggOffer(4), ggOffer(5), ggOffer(7)]));
  const row = (id) => db.tables.micro_task_offers.find((item) => item.id === `offerwallgg:${id}`);
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7].map((id) => [row(id).status, row(id).hidden_reason]), [
    ['featured', null], ['live', null], ['live', null], ['hidden', 'launch_failed'], ['hidden', 'no_payout'], ['expired', 'partner_ended'], ['probation', null],
  ]);
  assert.deepEqual([row(2).payout_diamonds, row(2).previous_payout_diamonds, row(1).featured, row(1).measured_success_rate], [150, 100, true, 0.9]);
  assert.deepEqual([result.added, result.returned, result.expired], [1, 2, 1]);
  assert.deepEqual([row(7).geo, row(7).app_image], [['US'], 'https://cdn.offerwall.gg/7.png']);
  assert.deepEqual([...new Set(db.writes.map((item) => item.table))].sort(), ['micro_task_offers', 'micro_task_providers'], 'the refresh records partners and writes no sync log row');
  const terms = db.writes.find((item) => item.kind === 'upsert');
  for (const ours of ['status', 'featured', 'hidden_reason', 'rating', 'measured_success_rate', 'estimated_minutes']) assert.ok(!(ours in terms.rows[0]), ours);
});

test('a partner that answers nothing, part of it, or far too little keeps its last good list, for two days', async () => {
  const listed = () => Array.from({ length: 12 }, (_, i) => ggRow(i + 1));
  const alive = (db) => db.tables.micro_task_offers.filter((row) => row.status === 'live').length;
  const answers = {
    empty: partner([]),
    small: partner([ggOffer(1), ggOffer(2)]),
    down: async () => json({ success: false, error: 'x' }, 500),
    refused: async () => json({ success: false }),
    'a page missing': async (raw) => (new URL(raw).searchParams.get('page') === '2'
      ? json({}, 500) : json({ success: true, data: { offers: Array.from({ length: 6 }, (_, i) => ggOffer(i + 1)), pagination: { pages: 2 } } })),
  };
  for (const [name, fetchImpl] of Object.entries(answers)) {
    const db = memoryDb({ micro_task_offers: listed() });
    const result = await refresh(db, fetchImpl);
    assert.equal(alive(db), 12, name);
    assert.equal(result.providers.find((item) => item.id === 'offerwallgg').keptLastGood, true, name);
  }
  const old = memoryDb({ micro_task_offers: listed().map((row) => ({ ...row, last_seen_at: '2026-12-24T10:00:00Z' })) });
  await refresh(old, answers.empty);
  assert.equal(alive(old), 0, 'a list the partner really emptied does not stay for ever');
  const down = memoryDb();
  down.from = () => ({ select: async () => ({ data: null, error: { message: 'down' } }) });
  await assert.rejects(refresh(down, answers.empty), /micro_task_offers unread/, 'an unread catalog is not an empty one');
});

test('a refresh that cannot read what players did stops, and changes no task', async () => {
  // An unread history read as "nobody was ever unpaid", and brought hidden tasks back as Featured.
  for (const table of ['offerwall_user_activity', 'micro_task_player_ratings']) {
    const db = memoryDb({ micro_task_offers: [ggRow(1, { status: 'hidden', hidden_reason: 'no_payout' })] });
    const from = db.from;
    db.from = (name) => {
      if (name !== table) return from(name);
      const q = { select: () => q, order: () => q, limit: () => q, range: () => q, then: (ok) => Promise.resolve({ data: null, error: { message: 'down' } }).then(ok) };
      return q;
    };
    db.rpc = async () => ({ data: null, error: null });
    await assert.rejects(runMicroTaskSync({ supabase: db, env: GG, fetchImpl: partner([ggOffer(1)]), now: NOW }), new RegExp(`${table} unread`));
    assert.equal(db.tables.micro_task_offers[0].status, 'hidden');
  }
});

test('Offery, AdMantum and OGAds say when their answer is not whole', async () => {
  for (const [id, env, fail] of [
    ['offery', { OFFERY_API_KEY: 'k', OFFERY_SECRET_KEY: 's' }, async () => json({}, 500)],
    ['admantum', { ADMANTUM_APP_ID: '1', ADMANTUM_SECRET_KEY: 's' }, async () => { throw new Error('down'); }],
    ['ogads', { OGADS_API_KEY: 'k', OGADS_AFFILIATE_ID: '1', OGADS_API_ENDPOINT: 'https://trkoffer.org/api/v2' },
      async (raw) => (/iPhone/.test(new URL(raw).searchParams.get('user_agent')) ? json({}, 500) : json({ offers: [] }))],
  ]) {
    const missing = [];
    const adapter = BUNDLED_ADAPTERS.find((item) => item.id === id);
    const offers = await adapter.fetchOffers({ env, userId: USER, ip: '8.8.8.8', userAgent: 'desktop', fetchImpl: fail, onIncomplete: (why) => missing.push(why) });
    assert.deepEqual([offers, missing.length], [[], 1], id);
  }
});

test('the daily sync brings an expired task back, and keeps the goals it has when the price is the same', async () => {
  const goals = [{ id: 'a', title: 'Reach Level 5', payoutDiamonds: 40 }];
  const db = memoryDb({ micro_task_offers: [ggRow(1, { status: 'expired', hidden_reason: 'partner_ended', milestones: goals })] });
  await runMicroTaskSync({ supabase: db, env: GG, now: NOW, fetchImpl: partner([ggOffer(1)]) });
  const row = db.tables.micro_task_offers.find((item) => item.id === 'offerwallgg:1');
  assert.ok(['live', 'featured'].includes(row.status), row.status);
  assert.deepEqual([row.hidden_reason, row.milestones], [null, goals]);
});

test('a page that refuses a frame is listed, because it opens in a tab, and one hidden for it comes back', async () => {
  // Until 2026-12-26 the sync hid such a page for good. Every task opened in a frame then.
  const db = memoryDb({ micro_task_offers: [ggRow(1, { status: 'hidden', hidden_reason: 'x_frame_blocked' })] });
  const list = partner([ggOffer(1), ggOffer(2)]);
  const refusesFrames = async (url, init) => (/\/click\//.test(String(url)) ? new Response('', { status: 200, headers: { 'x-frame-options': 'DENY' } }) : list(url, init));
  await runMicroTaskSync({ supabase: db, env: GG, now: NOW, fetchImpl: refusesFrames });
  for (const id of ['offerwallgg:1', 'offerwallgg:2']) {
    const row = db.tables.micro_task_offers.find((item) => item.id === id);
    assert.deepEqual([row.status !== 'hidden', row.hidden_reason], [true, null], id);
  }
  for (const file of ['engine/sync', 'engine/refresh', 'feed/aggregate']) assert.doesNotMatch(read(`src/lib/offerwall/${file}.mjs`), /x_frame_blocked|probeCatalogFrameability/, file);
});

test('the light refresh never takes a daily turn of the steps', async () => {
  const steps = [{ title: 'Reach Level 5', payoutDiamonds: 40 }];
  const offers = () => [1, 2].map((id) => ({ id: String(id), provider: 'offerwallgg', multiStep: true, payoutDiamonds: 100 }));
  const existingById = new Map([['offerwallgg:1', { milestones: steps, payout_diamonds: 100 }]]);
  for (const [turns, expected] of [[false, ['2']], [true, ['2', '1']]]) {
    const asked = [];
    await attachPartnerSteps(offers(), { existingById, env: GG, now: NOW, turns, fetchImpl: partner([], { asked, goals: [{ name: 'x', payoutUsd: 1 }] }) });
    assert.deepEqual(asked, expected);
  }
});

test('one schedule entry runs both jobs, away from the engine break', async () => {
  const [, line] = /'\/api\/cron\/micro-task-sync',\s+dict\(hour='([\d,]+)', minute=7\)/.exec(read('scripts/openclaw-cron-dispatcher.py'));
  assert.deepEqual(line.split(',').map(Number), [...MICRO_TASK_REFRESH_UTC_HOURS, ...MICRO_TASK_SYNC_UTC_HOURS].sort((a, b) => a - b));
  assert.equal(isDailySyncHour(new Date('2026-12-26T09:07:00Z')), true);

  const ran = [];
  const cron = await loadRoute('pages/api/cron/micro-task-sync.js', { doubles: {
    '../../../src/utils/cron-auth': { validateCronAuth: (req) => req.headers.authorization === 'yes' },
    '../../../src/lib/cronHealth': { withCronHealth: (_name, fn) => fn },
    '../../../src/lib/supabaseServerClient': { createClient: () => ({}) },
    '../../../src/lib/offerwall/engine/chicagoSchedule.mjs': { isChicagoDailySyncWindow: () => clock === 'daily', isDailySyncHour: () => clock !== 'day' },
    '../../../src/lib/offerwall/engine/refresh.mjs': { runLightRefresh: async () => { ran.push('light'); if (broken) throw new Error('down'); return { ok: true }; } },
    '../../../src/lib/offerwall/engine/sync.mjs': { runMicroTaskSync: async () => { ran.push('full'); return { providers: [] }; } },
    '../../../src/lib/offerwall/engine/syncAlerts.mjs': {
      recordCanaryAlerts: async () => ran.push('alerts'), recordProviderSyncAlerts: async () => ran.push('alerts'), recordSyncStoppedAlert: async () => ran.push('alerts'),
    },
    '../../../src/lib/offerwall/providers.mjs': { enabledProviders: () => [] },
    '../../../src/lib/offerwall/postbackCanary.mjs': { runLivePostbackCanary: async () => { ran.push('canary'); return { results: [] }; } },
    '../../../src/lib/offerwall/ledgerReadAlert.mjs': { checkLedgerReadable: async () => {} },
    '../../../src/lib/offerwall/runPostbackHealthCheck.mjs': { runPostbackHealthCheck: async () => { ran.push('health'); return { ok: true }; } },
    '../../../src/lib/offerwall/dailyMicroTaskHealth.mjs': { runDailyMicroTaskHealth: async () => { ran.push('daily-health'); return { ok: true }; } },
  } });
  let clock = 'day';
  let broken = false;
  const fire = async (query = {}) => {
    ran.length = 0;
    const res = fakeRes();
    await withEnv({ SUPABASE_SERVICE_ROLE_KEY: 'k' }, () => cron.default(fakeReq({ method: 'GET', headers: { authorization: 'yes' }, query }), res));
    return [res.statusCode, ...ran];
  };
  assert.deepEqual(await fire(), [200, 'light', 'health']);
  broken = true;
  assert.deepEqual(await fire(), [500, 'light'], 'the light run pages nobody');
  broken = false;
  clock = 'daily';
  assert.deepEqual(await fire(), [200, 'canary', 'alerts', 'full', 'alerts', 'health', 'daily-health']);
  assert.deepEqual(await fire({ mode: 'light' }), [200, 'light', 'health']);
  clock = 'the other of the pair';
  assert.deepEqual(await fire(), [200]);
  assert.deepEqual(await fire({ force: '1' }), [200, 'canary', 'alerts', 'full', 'alerts', 'health', 'daily-health']);
});

test('Start asks the partner, fast, and only a clear No stops a player', async () => {
  await ensureOfferwallAdaptersLoaded();
  const stand = (db, offerId, fetchImpl, extra = {}) => {
    forgetTaskAnswers();
    return taskStanding(db, { provider: 'offerwallgg', offerId, ...extra }, { env: GG, fetchImpl });
  };
  const db = memoryDb({ micro_task_offers: [ggRow(1), ggRow(2, { status: 'expired', hidden_reason: 'partner_ended' }), ggRow(3, { status: 'expired' })] });
  const gone = async () => json({ success: false, error: 'Unknown offer.' }, 404);
  const quiet = async () => { throw new Error('timeout'); };
  assert.equal(await stand(db, 'offerwallgg:1', async () => json({ success: true })), 'open');
  for (const unsure of [quiet, async () => json({}, 429), async () => json({}, 500), async () => new Response('<html>', { status: 404 }),
    async () => json({ success: false, error: 'Unknown appId.' }, 404)]) assert.equal(await stand(db, '1', unsure), 'open');
  assert.equal(await stand(db, '2', quiet), 'ended', 'the last refresh saw it gone');
  assert.equal(await stand(db, '2', async () => json({ success: true })), 'open', 'the partner knows better than our last refresh');
  assert.equal(await stand(db, '3', quiet), 'open', 'expired for a reason of ours is not ended');
  assert.equal(await stand({ from: () => { throw new Error('down'); } }, '1', quiet), 'open');
  assert.equal(await stand(db, '1', gone), 'ended');
  assert.deepEqual([db.tables.micro_task_offers[0].status, db.tables.micro_task_offers[0].hidden_reason], ['expired', 'partner_ended'], 'nobody else is shown it');

  const env = { OFFERY_API_KEY: 'k' };
  const offeryAnswer = (body) => offery.stillListed({ offerId: '7', env, fetchImpl: async () => json(body) });
  assert.equal(await offeryAnswer({ status: 'success', data: [{ offer: { id: '7' } }] }), true);
  assert.equal(await offeryAnswer({ status: 'success', data: [] }), false);
  assert.equal(await offeryAnswer({ status: 'success', data: [{ offer: { id: '8' } }] }), null, 'the filter was not applied');
  assert.equal(await offeryAnswer({ status: 'error', data: [] }), null);
  assert.equal(await offerwallgg.stillListed({ offerId: 'survey-9', env: GG, fetchImpl: quiet }), null);
});

const SERVER = {
  '../../../src/lib/supabaseServerClient': { createClient: () => null },
  '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
};

test('Launch and Start answer 410 for an ended task and record nothing', async () => {
  const recorded = [];
  let answer = 'ended';
  const standing = {
    taskStanding: async (_db, ask) => { asked.push(ask); return answer; },
    TASK_ENDED: { ok: false, code: 'task_ended' }, CLOSED_HERE: { ok: false, code: 'not_in_your_country' },
  };
  const asked = [];
  const record = { recordOfferwallActivity: async (_db, row) => { recorded.push(row); return { ok: true }; } };
  const start = await loadRoute('pages/api/offerwall/start.js', { doubles: {
    ...SERVER,
    '../../../src/lib/rewards/auth': { requireAuth: async () => USER },
    '../../../src/lib/offerwall/qualityActivity.mjs': record,
    '../../../src/lib/offerwall/providers.mjs': { stableOfferwallUserId: (id) => id },
    '../../../src/lib/offerwall/listedTerms.mjs': { listedTermsFor: async () => ({ provider: 'offery', offerId: '1' }) },
    '../../../src/lib/offerwall/taskStanding.mjs': standing,
    '../../../src/lib/offerwall/offerLaunchGate.mjs': { refuseOfferLaunch: async () => null },
  } });
  let partnerStatus = 200;
  const launch = await loadRoute('pages/api/offerwall/launch.js', {
    doubles: {
      ...SERVER,
      '../../../src/lib/supabaseServerClient': { createClient: () => ({
        ...memoryDb(), auth: { getUser: async () => ({ data: { user: { id: USER } }, error: null }) },
      }) },
      '../../../src/lib/offerwall/activity.mjs': record,
      '../../../src/lib/offerwall/ledgerReadAlert.mjs': { reportLedgerUnreadable: async () => {} },
      '../../../src/lib/offerwall/feed/aggregate.mjs': { clearOfferFeedCache: () => {}, stampCatalogRowClickUrl },
      '../../../src/lib/offerwall/taskStanding.mjs': standing,
      '../../../src/lib/offerwall/offerLaunchGate.mjs': { refuseOfferLaunch: async () => null },
      '../../../src/lib/offerwall/launchInspect.mjs': {
        allowedStoreUrl: () => null, isAllowedPartnerClickHost: () => true, isSafePublicHttpUrl: () => true,
        inspectOfferLaunch: async () => ({ mode: 'frame', frameBlocked: false, partnerStatus }),
        isSurveyLink: () => false, opensInTab: () => false, frameStaysEmpty: () => false, launchVerdict: () => (partnerStatus === 404 ? 'dead' : 'answers'),
      },
    },
    real: ['feedIntelligence', 'crypto', 'adapters/contract', 'adapters/offery', 'providers', 'samePerson', 'listedTerms', 'launchFailures'].map((name) => `../../../src/lib/offerwall/${name}.mjs`),
  });
  const headers = { authorization: 'Bearer x', 'x-vercel-ip-country': 'DE' };
  const ask = async (route, req) => {
    const res = fakeRes();
    await withEnv({ SUPABASE_SERVICE_ROLE_KEY: 'k' }, () => route.default(fakeReq(req), res));
    return [res.statusCode, res.body?.code];
  };
  const starting = () => ask(start, { method: 'POST', headers, body: { provider: 'offery', offerId: '1' } });
  const launching = () => ask(launch, { method: 'GET', headers, query: { mode: 'json', provider: 'offery', offerId: '1', u: `https://offery.io/click/k/1/${USER}` } });
  assert.deepEqual([await starting(), await launching()], [[410, 'task_ended'], [410, 'task_ended']]);
  assert.deepEqual(asked.map((item) => item.country), ['DE', 'DE']);
  answer = 'closed_here';
  assert.deepEqual([await starting(), await launching()], [[403, 'not_in_your_country'], [403, 'not_in_your_country']]);
  assert.equal(recorded.length, 0);
  answer = 'open';
  assert.deepEqual([(await starting())[0], (await launching())[0]], [200, 200]);
  partnerStatus = 404;
  assert.deepEqual(await launching(), [410, 'task_ended']);
});

test('each partner keeps the countries it states, and says nothing when it states none', () => {
  assert.deepEqual(statedCountries({ countries: ['*'] }), ['*']);
  assert.deepEqual(statedCountries({ geo_targeting: { allowed_countries: ['US'], excluded_countries: ['de'] } }), ['US', '!DE']);
  assert.deepEqual(statedCountries({ offer_title: 'Rextrix - iPhone/iPad - CPE - US,BR,MX' }), ['US', 'BR', 'MX']);
  assert.deepEqual(statedCountries({ title: 'Learn Spanish - US' }), []);
  assert.deepEqual(statedCountries({ countries: ['United States', 'GB'] }), [], 'half a list would hide it from somebody it is open to');
  assert.deepEqual(statedCountries({}), []);

  const mapped = {
    ogads: mapOgadsAdapterOffer({ offerid: 1, name_short: 'A', payout: '1', country: 'US,uk', link: 'https://trkoffer.org/c' }, { userId: USER, apiKey: 'k' }),
    admantum: normalizeAdmantumOffer({ offer_id: 1, offer_title: 'A - Android - CPI - US', offer_payout: '1', offer_link: 'https://admantum.com/c' }, { userId: USER, env: {} }),
  };
  assert.deepEqual([mapped.ogads.geo, mapped.admantum.geo], [['US', 'GB'], ['US']]);
  assert.deepEqual(normalizeOffer({ provider: 'p', ...mapped.ogads }, {}).geo, ['US', 'GB']);

  assert.deepEqual(['US', 'GB', 'DE', ''].map((code) => offerOpenIn({ geo: ['US', 'GB'] }, code)), [true, true, false, true]);
  assert.deepEqual(['US', 'DE'].map((code) => offerOpenIn({ geo: ['!DE'] }, code)), [true, false]);
  assert.equal(offerOpenIn({ geo: ['*'] }, 'JP'), true);
  assert.equal(filterOffersByGeo([{ geo: ['!US'] }], 'US').length, 0);
});

test('a task closed in the United States never enters the list, nor pushes out the copy that is open', async () => {
  const db = memoryDb({ micro_task_offers: [] });
  await refresh(db, partner([
    ggOffer(1, { name: 'Same Game', reward: 900, countries: ['DE'] }), ggOffer(2, { name: 'Same Game', reward: 100, countries: ['US'] }), ggOffer(3, { countries: [] }),
  ]));
  assert.deepEqual(db.tables.micro_task_offers.map((row) => [row.offer_id, row.geo]), [['2', ['US']], ['3', []]]);
});

async function feedFor(country, { catalogRows, live = [], env = {}, adapterId = 'admantum', headers = {} }) {
  await ensureOfferwallAdaptersLoaded();
  const saved = OFFERWALL_ADAPTERS.slice();
  const at = OFFERWALL_ADAPTERS.findIndex((item) => item.id === adapterId);
  const asked = [];
  OFFERWALL_ADAPTERS[at] = { ...saved[at], requiredEnv: [], fetchOffers: async (ctx) => { asked.push(ctx); return live; } };
  clearOfferFeedCache();
  try {
    const feed = await buildOfferFeed({
      userId: USER, env, catalogRows,
      activityRows: [{ provider: 'admantum', offer_id: 'us', event: 'start', title: 'Started Here', created_at: SEEN }],
      req: { headers: { 'x-vercel-ip-country': country, 'x-forwarded-for': '93.184.216.34', 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', ...headers } },
    });
    return { feed, asked };
  } finally {
    OFFERWALL_ADAPTERS.splice(0, OFFERWALL_ADAPTERS.length, ...saved);
    clearOfferFeedCache();
  }
}
const stored = (id, extra = {}) => ({
  id: `admantum:${id}`, provider: 'admantum', offer_id: id, title: `Puzzle ${id}`, description: 'Open the app and answer 5 questions.', category: 'app-installs',
  payout_diamonds: 90, status: 'live', tracking_url: 'https://admantum.com/c?uid=[USER_ID]', geo: [], ...extra,
});
const liveOffer = (id, extra = {}) => ({
  id, provider: 'admantum', title: `Live ${id}`, description: 'Open the app and answer 5 questions.', category: 'app-installs', payoutDiamonds: 100, clickUrl: `https://admantum.com/c?uid=${USER}`, ...extra,
});

test('no path gives a player abroad a task stored for the United States', async () => {
  const env = { ADMANTUM_APP_ID: '1', ADMANTUM_SECRET_KEY: 's' };
  const catalogRows = [stored('us'), stored('us2', { geo: ['US'], app_image: 'https://cdn.example.com/a.png' })];
  const { feed } = await feedFor('FR', { env, catalogRows, live: [liveOffer('fr'), liveOffer('de', { geo: ['DE'] })] });
  const ids = feed.offers.map((offer) => offer.id).filter((id) => id.startsWith('admantum'));
  assert.deepEqual(ids, ['admantum:fr'], 'the same region is not the same country');
  assert.equal(feed.inProgress.find((item) => item.id === 'admantum:us').startUrl, undefined);
  const guidance = feedGuidance({ offers: feed.offers, balance: 0, completed: [{ id: 'x', stage: 'paid', title: 'X', category: 'app-installs' }] });
  for (const list of [guidance.starters, guidance.goal.offerIds, guidance.because.offerIds]) assert.deepEqual(list, ['admantum:fr']);
  // A saved, shared or older link still has to pass Launch and Start.
  forgetTaskAnswers();
  const db = memoryDb({ micro_task_offers: catalogRows });
  const stand = (offerId, country) => taskStanding(db, { provider: 'admantum', offerId, country }, { env });
  assert.deepEqual([await stand('us2', 'FR'), await stand('us2', 'US'), await stand('us2', ''), await stand('us', 'FR')], ['closed_here', 'open', 'closed_here', 'open']);

  const us = await feedFor('US', { env, catalogRows: [...catalogRows, stored('de', { geo: ['DE'] })] });
  assert.deepEqual(us.feed.offers.map((offer) => offer.id).filter((id) => id.startsWith('admantum')).sort(), ['admantum:us', 'admantum:us2']);
});

test('a survey link belongs to one player: it is never stored, and never read back from the catalog', async () => {
  const perPlayer = ['rapidoreach', 'cpx', 'bitlabs', 'primesurveys', 'perkox'];
  for (const id of perPlayer) {
    assert.equal(getMicroTaskProvider(id).perPlayer, true, id);
    const url = `https://www.rapidoreach.com/ofw/api-surveys/?api_respondent_id=${USER}`;
    assert.deepEqual(normalizeCatalogOfferRows([{ ...stored('1'), id: `${id}:1`, provider: id, tracking_url: url }], { userId: USER }), [], id);
  }
  let calls = 0;
  const db = memoryDb({ micro_task_offers: [] });
  const env = { RAPIDOREACH_APP_ID: 'a', RAPIDOREACH_APP_KEY: 'k', RAPIDOREACH_SECRET: 's', RAPIDOREACH_ENABLED: '1', CPX_APP_ID: '1', CPX_SECURE_HASH: 'h', BITLABS_API_TOKEN: 't', BITLABS_APP_SECRET: 's' };
  await refresh(db, async () => { calls += 1; return json({}); }, env);
  assert.deepEqual([calls, db.tables.micro_task_offers.length], [0, 0]);

  const { asked } = await feedFor('CA', { catalogRows: [], adapterId: 'rapidoreach', headers: { 'x-vercel-ip-city': 'Montr%C3%A9al' }, env: { RAPIDOREACH_ENABLED: '1' } });
  assert.deepEqual([asked[0].city, asked[0].country], ['Montréal', 'CA'], 'RapidoReach refuses a request without a city, so it never listed one');
});

test('every partner in the list has the adapter it names', () => {
  for (const provider of MICRO_TASK_PROVIDERS) {
    assert.ok(BUNDLED_ADAPTERS.some((adapter) => adapter.id === provider.id && provider.adapter === `${adapter.id}.mjs`), provider.id);
  }
});

test('BitLabs surveys follow its published API', async () => {
  const env = { BITLABS_API_TOKEN: 'token', BITLABS_APP_SECRET: 's' };
  const survey = (extra) => ({ id: 'b722f121', cpi: '1.72', value: '172', loi: 7, country: 'DE', type: 'survey', click_url: 'https://api.bitlabs.ai/v2/client/clicks?i=1&s=2', ...extra });
  let request;
  const fetchImpl = async (url, init) => {
    request = { url: new URL(url), headers: init.headers };
    return json({ data: { surveys: [survey(), survey({ id: 'us', country: 'US' }), survey({ id: 'x', click_url: 'https://evil.example/' }), survey({ id: 'zero', cpi: '0' }), survey({ id: 'bonus', type: 'start_bonus' })] } });
  };
  const offers = await bitlabs.fetchOffers({ env, userId: USER, ip: '93.184.216.34', userAgent: 'UA', country: 'DE', fetchImpl });
  assert.deepEqual([request.headers['X-Api-Token'], request.headers['X-User-Id'], request.url.searchParams.get('client_ip')], ['token', USER, '93.184.216.34']);
  assert.doesNotMatch(request.url.toString(), /token/);
  assert.deepEqual(offers.map((offer) => [offer.id, offer.payoutDiamonds, offer.estimatedMinutes]), [['b722f121', 172, 7]]);
  assert.equal(clickUrlCarriesUserId(offers[0].clickUrl, USER), true);
  assert.equal(new URL(offers[0].clickUrl).searchParams.get('tags'), `player=${USER}&survey_id=b722f121`);
});

test('a survey card says what to do, for how long, and for how much', () => {
  assert.deepEqual(whatToDo({ category: 'surveys', description: 'Share your opinion in a short survey.', payoutDiamonds: 118, estimatedMinutes: 10 }),
    ['Answer A 10-Minute Survey Honestly', 'Finish It In One Sitting To Get 118 Diamonds']);
  assert.deepEqual(whatToDo({ category: 'surveys' }), ['Answer Every Question Honestly', 'Finish It In One Sitting']);
  const [other] = markPreviouslyInstalled([{ id: 'cpx:2', provider: 'cpx', category: 'surveys', title: 'Opinion Survey' }], [{ event: 'click', provider: 'cpx', offer_id: '1', title: 'Opinion Survey' }]);
  assert.equal(other.previouslyInstalled, undefined);
});

test('a survey payment that names no survey finds the one the player opened', async () => {
  const start = (offer_id, listed_diamonds, hour) => ({ user_id: USER, provider: 'rapidoreach', offer_id, event: 'start', listed_diamonds, created_at: `2026-12-26T${hour}:00:00Z` });
  const find = (rows, message) => surveyStartFor(memoryDb({ offerwall_user_activity: rows }), { userId: USER, provider: 'rapidoreach', transactionId: 't', ...message }, { now: NOW.getTime() });
  const rows = [start('rapidoreach:C', 60, '15'), start('B', 118, '12'), start('A', 118, '10')];
  assert.equal(await find(rows, { kind: 'credit', diamonds: 118 }), 'B');
  assert.equal(await find(rows, { kind: 'credit', diamonds: 7 }), '', 'two or more could be meant');
  assert.equal(await find([rows[0]], { kind: 'credit', diamonds: 7 }), 'C');
  assert.equal(await find(rows, { kind: 'screenout', diamonds: 0 }), 'C');
  assert.equal(await find([{ user_id: USER, provider: 'rapidoreach', offer_id: 'B', event: 'credit', transaction_id: 't' }, ...rows], { kind: 'credit', diamonds: 118 }), 'B');
  assert.equal(await surveyStartFor({ from: () => { throw new Error('down'); } }, { userId: USER, provider: 'cpx', kind: 'credit' }), '');

  const seen = [];
  const deps = {
    settle: async (_db, event) => { seen.push(['settle', event.offerId]); return { ok: true, status: 'credited', diamonds: 118 }; },
    record: async (_db, row) => { seen.push(['record', row.offerId]); }, report: async () => {}, payStreak: async () => {}, notify: async () => {},
  };
  const message = { provider: 'rapidoreach', kind: 'credit', transactionId: 't9', userId: USER, diamonds: 118, raw: { query: { transactionId: 't9' } } };
  const fresh = [{ ...start('B', 118, '12'), created_at: new Date().toISOString() }];
  await settlePartnerMessage(memoryDb({ offerwall_user_activity: fresh }), message, {}, { deps });
  assert.deepEqual(seen, [['settle', 'B'], ['record', 'B']]);
});

test('Buys and Because speak from real prices and the player\'s own paid tasks', () => {
  const prices = [{ label: 'A Lives Pass', diamonds: 300 }, { label: 'A Daily Pass', diamonds: 500 }];
  const buys = (payoutDiamonds, list = prices) => buysFor({ payoutDiamonds }, list);
  assert.deepEqual([buys(24), buys(25), buys(60), buys(499), buys(900), buys(1000, [])],
    [null, 'Enough For 1 Diamond Spin', 'Enough For 2 Diamond Spins', 'Enough For A Lives Pass', 'Enough For A Daily Pass', 'Enough For 40 Diamond Spins']);

  const offer = (id, extra) => ({ id, provider: 'offery', category: 'games', effort: 'medium', payoutDiamonds: 50, title: id, ...extra });
  const offers = [offer('long', { effort: 'long' }), offer('a'), offer('easy', { effort: 'easy' }), offer('app', { category: 'app-installs' }), offer('money', { moneyTask: true }), offer('open'), offer('b'), offer('c')];
  const paid = { id: 'done', provider: 'offery', stage: 'paid', title: 'Pin Jam', category: 'games' };
  const because = (completed) => becauseOf({ completed, offers, startedIds: ['open'] });
  assert.deepEqual(because([{ ...paid, stage: 'reversed', title: 'Taken Back' }, paid]), { title: 'Because You Finished Pin Jam', offerIds: ['easy', 'a', 'b'] });
  assert.equal(because([]), null);
  assert.equal(because([{ ...paid, provider: 'smarterpoker', category: 'surveys' }]), null);
  assert.equal(because([{ ...paid, category: 'other' }]), null);
  assert.match(read('pages/api/offerwall/feed.js'), /because: guidance\.because/);
});

test('the app picture is served from our own address, and only the stored one', async () => {
  const { feed } = await feedFor('US', { catalogRows: [stored('1', { app_image: 'https://cdn.example.com/a.png' }), stored('2')], env: { ADMANTUM_APP_ID: '1', ADMANTUM_SECRET_KEY: 's' } });
  const image = (id) => feed.offers.find((item) => item.id === id).appImage;
  assert.deepEqual([image('admantum:1'), image('admantum:2')], ['/api/offerwall/art?id=admantum%3A1', null]);
  assert.doesNotMatch(JSON.stringify(feed), /cdn\.example\.com/);
  assert.equal(appImagePath('a:1'), '/api/offerwall/art?id=a%3A1');
  for (const bad of ['http://cdn.example.com/a.png', 'https://127.0.0.1/a.png', 'https://10.0.0.1/a', 'https://u:p@x.com/a', 'https://x.com:8443/a', 'data:image/png;base64,AA', '']) assert.equal(storableAppImage(bad), null, bad);

  const png = (bytes, headers = {}, status = 200) => new Response(status === 200 ? Buffer.alloc(bytes, 1) : null, { status, headers: { 'content-type': 'image/png', ...headers } });
  const at = (address) => async () => [{ address, family: 4 }];
  const get = (response, lookup = at('93.184.216.34')) => {
    const saved = globalThis.fetch;
    globalThis.fetch = async (url) => (typeof response === 'function' ? response(String(url)) : response);
    return fetchAppImage('https://cdn.example.com/a.png', { lookup }).finally(() => { globalThis.fetch = saved; });
  };
  assert.deepEqual(await get(png(9)).then((art) => [art.type, art.body.length]), ['image/png', 9]);
  await assert.rejects(get(png(9), at('169.254.169.254')), /blocked/);
  await assert.rejects(get(png(9, { 'content-type': 'image/svg+xml' })), /type_/);
  await assert.rejects(get(png(9, { 'content-type': 'text/html' })), /type_/);
  await assert.rejects(get(png(MAX_ART_BYTES + 1)), /too_large/);
  await assert.rejects(get(png(0, { location: 'https://evil.example/a.png' }, 302)), /Cross-host/);

  const db = memoryDb({ micro_task_offers: [{ id: 'offery:1', app_image: 'https://cdn.example.com/a.png' }, { id: 'offery:2', app_image: 'http://10.0.0.1/' }] });
  const fetched = [];
  const real = await import('../src/lib/offerwall/appArt.mjs');
  const route = await loadRoute('pages/api/offerwall/art.js', { doubles: {
    ...SERVER,
    '../../../src/lib/supabaseServerClient': { createClient: () => db },
    '../../../src/lib/offerwall/appArt.mjs': { storedAppImage: real.storedAppImage, fetchAppImage: async (url) => { fetched.push(url); return { type: 'image/png', body: Buffer.from('x') }; } },
  } });
  const ask = async (query) => {
    const res = fakeRes();
    await withEnv({ SUPABASE_SERVICE_ROLE_KEY: 'k' }, () => route.default(fakeReq({ method: 'GET', query }), res));
    return res;
  };
  const good = await ask({ id: 'offery:1', url: 'https://evil.example/' });
  assert.deepEqual([good.statusCode, good.headers['content-type'], good.headers['x-content-type-options']], [200, 'image/png', 'nosniff']);
  for (const id of ['offery:2', 'offery:3', 'https://evil.example/a.png', '', undefined]) assert.equal((await ask({ id })).statusCode, 404);
  assert.deepEqual(fetched, ['https://cdn.example.com/a.png']);
});
