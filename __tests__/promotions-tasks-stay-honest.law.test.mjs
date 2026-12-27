/**
 * LAW: what a player is told, and paid, for a Micro Task comes from the server
 * and the partner, never from the browser or from a guess.
 *
 * Each case is a fault found on 2026-12-25 in the audit
 * `.agent/audits/2026-12-25-promotions-and-micro-tasks-hardening.md`.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fakeReq, fakeRes, loadRoute, withEnv } from './helpers/admin-second-factor-harness.mjs';
import {
  catalogOfferIdFor,
  diamondsFromListingProof,
  listedTermsFor,
  listingProof,
} from '../src/lib/offerwall/listedTerms.mjs';
import { lookupListedDiamondsFallback } from '../src/lib/offerwall/settle.mjs';
import { submitMissingDiamondsClaim } from '../src/lib/offerwall/missingClaim.mjs';
import { cleanMicroTaskTitle, describeMicroTask, taskDetails } from '../src/lib/offerwall/ratings.mjs';
import { fetchOfferwallGgSteps, mapOfferwallGgOffer, STEPS_PER_RUN } from '../src/lib/offerwall/adapters/offerwallgg.mjs';
import { attachPartnerSteps } from '../src/lib/offerwall/engine/sync.mjs';
import { buildUserOfferHistory } from '../src/lib/offerwall/feed/aggregate.mjs';
import { getProvider } from '../src/lib/offerwall/providers.mjs';
import { featuredSurveyOffer } from '../src/lib/playerSurvey/featured.mjs';
import { SURVEY_MINUTES } from '../src/lib/playerSurvey/constants.mjs';

const USER = '8cc877ee-af19-488d-b28d-216fb866b996';
const ENV = {
  SUPABASE_SERVICE_ROLE_KEY: 'unit-test-service-role-key-0123456789',
  OFFERWALLGG_PUBLIC_KEY: 'pub',
  OFFERWALLGG_SECRET_KEY: 'secret',
  OFFERWALLGG_PLACEMENT_ID: '1',
};
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

/** A tiny table store: `from(t).select().eq().gt().order().limit().maybeSingle()`. */
function db(tables = {}) {
  const inserts = [];
  const from = (table) => {
    let rows = [...(tables[table] || [])];
    const chain = {
      select: () => chain,
      eq: (key, value) => { rows = rows.filter((row) => row[key] === value); return chain; },
      in: (key, values) => { rows = rows.filter((row) => values.includes(row[key])); return chain; },
      gt: (key, value) => { rows = rows.filter((row) => Number(row[key]) > value); return chain; },
      order: () => chain,
      limit: () => chain,
      maybeSingle: async () => ({ data: rows[0] || null, error: null }),
      insert: (row) => {
        inserts.push({ table, row });
        const written = { data: { id: row.id || 'ticket-1', status: row.status || 'open' }, error: null };
        return {
          select: () => ({ maybeSingle: async () => written }),
          then: (done) => done({ error: null }),
        };
      },
      like: () => chain,
      update: () => chain,
      then: (done) => done({ data: rows, error: null }),
    };
    return chain;
  };
  return { from, inserts };
}

const CATALOG = [{
  id: 'ogads:44', provider: 'ogads', offer_id: '44', title: 'Real Title', category: 'games', payout_diamonds: 240, claimed_minutes: 9,
}];

for (const file of ['start', 'activity']) {
  test(`/api/offerwall/${file} stores the catalog amount, whatever the browser claims`, async () => {
    const approved = {
      id: 'admantum:19670967', provider: 'admantum', offer_id: '19670967', status: 'live',
      title: 'Ipsos iSay', category: 'surveys',
      description: 'Open the app, complete the registration process and complete 2 surveys successfully.',
      requirements: 'Open the app, complete the registration process and complete 2 surveys successfully.',
      payout_diamonds: 90, milestones: null, claimed_minutes: 9,
    };
    const store = db({ micro_task_offers: [...CATALOG, approved] });
    await withEnv(ENV, async () => {
      const path = `pages/api/offerwall/${file}.js`;
      const helper = file === 'start' ? 'qualityActivity.mjs' : 'activity.mjs';
      const route = await loadRoute(path, {
        doubles: {
          '../../../src/lib/supabaseServerClient': { createClient: () => store },
          '../../../src/lib/server/serviceRoleKey': { requireServiceRoleKey: () => 'k', sendServiceKeyMissing: () => {} },
          '../../../src/lib/rewards/auth': { requireAuth: async () => USER },
          '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: {} },
          ...(file === 'start' ? { '../../../src/lib/offerwall/offerLaunchGate.mjs': { refuseOfferLaunch: async () => null } } : {}),
        },
        real: [
          `../../../src/lib/offerwall/${helper}`,
          '../../../src/lib/offerwall/providers.mjs',
          '../../../src/lib/offerwall/listedTerms.mjs',
          '../../../src/lib/offerwall/taskStanding.mjs',
        ],
      });
      for (const [offerId, provider] of [[approved.id, approved.provider], [approved.offer_id, approved.provider],
        ['ogads:44', 'ogads'], ['44', 'ogads'], ['999', 'ogads'], ['player-survey', 'smarterpoker']]) {
        const res = fakeRes();
        await route.default(fakeReq({
          method: 'POST',
          body: { provider, offerId, event: 'start', listedDiamonds: 100000, payoutDiamonds: 100000, diamonds: 100000, claimedMinutes: 1, listingProof: `100000.${'a'.repeat(32)}` },
        }), res);
        if (file === 'start' && provider === 'ogads') {
          assert.equal(res.statusCode, 410);
          assert.equal(res.body.code, 'task_ended');
        } else assert.equal(res.statusCode, 200);
      }
    });
    const rows = store.inserts.map((item) => item.row);
    assert.deepEqual(rows.slice(0, 2).map(row => [row.listed_diamonds, row.diamonds, row.offer_id, row.title, row.claimed_minutes]),
      Array.from({ length: 2 }, () => [90, 90, '19670967', approved.title, 9]));
    rows.splice(0, 2);
    if (file === 'start') {
      assert.deepEqual(rows.map(row => [row.listed_diamonds, row.diamonds]), [[1000, 1000]]);
      return;
    }
    assert.deepEqual(rows.map((row) => row.listed_diamonds), [240, 240, null, 1000]);
    assert.deepEqual(rows.map((row) => row.diamonds), [240, 240, 0, 1000]);
    assert.deepEqual(rows.slice(0, 2).map((row) => [row.offer_id, row.title, row.claimed_minutes]), [['44', 'Real Title', 9], ['44', 'Real Title', 9]]);
  });
}

test('a signed live offer keeps its amount, and only for that player, offer and amount', async () => {
  const terms = { userId: USER, provider: 'offery', offerId: 'offery:7', diamonds: 300 };
  const proof = listingProof(terms, ENV);
  assert.equal(diamondsFromListingProof({ ...terms, offerId: '7', proof }, ENV), 300);
  assert.equal(diamondsFromListingProof({ ...terms, proof: proof.replace('300.', '900.') }, ENV), 0);
  assert.equal(diamondsFromListingProof({ ...terms, offerId: '8', proof }, ENV), 0);
  assert.equal(diamondsFromListingProof({ ...terms, userId: 'someone-else', proof }, ENV), 0);
  assert.equal(listingProof(terms, {}), '');
  assert.equal((await listedTermsFor(db(), { ...terms, proof }, ENV)).listedDiamonds, 300);
});

test('a screen-out is priced from the catalog before any player activity', async () => {
  const store = db({
    micro_task_offers: CATALOG,
    offerwall_user_activity: [{ user_id: USER, provider: 'ogads', offer_id: '44', listed_diamonds: 100000 }],
  });
  assert.equal(await lookupListedDiamondsFallback(store, { userId: USER, provider: 'ogads', offerId: '44' }), 240);
});

test('a missing-Diamonds claim carries the recorded amount, not the one in the request', async () => {
  const store = db({
    offerwall_user_activity: [
      { user_id: USER, provider: 'ogads', offer_id: '44', event: 'click', diamonds: 0, created_at: '2026-12-01T00:00:00Z' },
      { user_id: USER, provider: 'ogads', offer_id: '44', event: 'start', diamonds: 240, created_at: '2026-12-01T00:00:01Z' },
    ],
  });
  await submitMissingDiamondsClaim(store, { userId: USER, provider: 'ogads', offerId: '44', diamonds: 99999 });
  assert.equal(store.inserts[0].row.diamonds, 240);
  assert.doesNotMatch(read('pages/api/offerwall/missing-claim.js'), /body\.(diamonds|payoutDiamonds)/);
});

test('partner copy reads as plain words with its terms kept whole', () => {
  assert.equal(cleanMicroTaskTitle('KaChimp: Play Games &amp; Cash Out'), 'KaChimp: Play Games & Cash Out');
  assert.equal(cleanMicroTaskTitle('Fusion Blocks - Android - CPI - INTL'), 'Fusion Blocks');
  const long = `<p>Spend &euro;5 in ${'the game '.repeat(40)}</p><p>New&nbsp;users only. category:GAME_STRATEGY</p>`;
  const details = taskDetails({ description: long, requirements: 'Card required.' });
  assert.match(details, /^Spend \u20ac5 in the game/);
  assert.match(details, /New users only\. Card required\.$/);
  assert.doesNotMatch(details, /category:|<p>|&\w+;/);
  assert.ok(describeMicroTask({ title: 'X', description: long }).length <= 150);
  assert.equal(taskDetails({ description: 'Complete Level 10 (event key: FB_Level_10)' }), 'Complete Level 10');
  assert.equal(taskDetails({ description: '&lt;script&gt;alert(1)&lt;/script&gt; Play' }), 'alert(1) Play');
});

test('"Complete all steps listed" is said only when steps are listed', () => {
  const copy = 'Complete all steps listed. Earn rewards along the way. Match the blocks in a relaxing puzzle.';
  assert.equal(taskDetails({ description: copy, requirements: 'Match the blocks in a relaxing puzzle.' }), 'Match the blocks in a relaxing puzzle.');
  assert.match(taskDetails({ description: copy, milestones: [{ title: 'Reach Level 5' }] }), /^Complete all steps listed/);
});

const goalsReply = (id, goals) => ({ ok: true, status: 200, json: async () => ({ success: true, data: { offer: { id, goals } } }) });

test('Offerwall.GG steps come from the single-offer endpoint, within its limit', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push(url);
    assert.equal(init.headers['X-Api-Key'], 'secret');
    assert.doesNotMatch(url, /secret/);
    return goalsReply(1, [{ goalId: 'g1', description: 'Reach Level 5', reward: 100 }, { goalId: 'g2', description: 'Buy A Pack', reward: 50, optional: true }]);
  };
  const steps = await fetchOfferwallGgSteps(Array.from({ length: 200 }, (_, i) => String(i)), { env: ENV, fetchImpl });
  assert.equal(calls.length, STEPS_PER_RUN);
  assert.ok(STEPS_PER_RUN < 60);
  assert.match(calls[0], /^https:\/\/offerwall\.gg\/api\/v1\/offers\/0\?/);
  const [first, bonus] = steps.get('0');
  assert.deepEqual([first.id, first.title, first.optional], ['g1', 'Reach Level 5', undefined]);
  assert.deepEqual([bonus.id, bonus.optional], ['g2', true]);
  assert.ok(first.payoutDiamonds > 0);
});

test('a sync that cannot read steps keeps the ones it has, and drops them when the reward changed', async () => {
  const offer = (id, payoutDiamonds) => ({ provider: 'offerwallgg', id: `offerwallgg:${id}`, multiStep: true, payoutDiamonds });
  const kept = offer('1', 100);
  const changed = offer('2', 500);
  const single = { ...offer('3', 10), multiStep: false };
  const existingById = new Map(['1', '2'].map((id) => [`offerwallgg:${id}`, { payout_diamonds: 100, milestones: [{ id: 'g', title: 'Old Step', payoutDiamonds: 5 }] }]));
  const asked = [];
  await attachPartnerSteps([kept, changed, single], {
    existingById,
    env: ENV,
    fetchImpl: async (url) => { asked.push(url); return { ok: false, status: 500 }; },
  });
  assert.equal(kept.milestones[0].title, 'Old Step');
  assert.equal(changed.milestones, undefined);
  assert.match(asked[0], /offers\/2\?/, 'the changed offer is asked for first');
  assert.equal(asked.length, 2);
});

test('Offerwall.GG is asked for the offer and the step, and its network id finds our offer', async () => {
  const provider = getProvider('offerwallgg');
  assert.match(provider.postbackUrl, /offerId=\{offerId\}/);
  assert.match(provider.postbackUrl, /goalId=\{goalId\}/);
  assert.equal(provider.parse({ query: { user: USER, tx: 't', amount: '5', status: 'credited', sig: 'x', offerId: '32-21022' }, env: ENV }).offerId, '32-21022');
  const mapped = mapOfferwallGgOffer({ id: 37, externalId: '32-21022', name: 'Wood Match', type: 'multistep', reward: 100 }, { userId: USER, env: ENV });
  assert.deepEqual([mapped.externalOfferId, mapped.multiStep], ['32-21022', true]);
  const store = db({ micro_task_offers: [{ provider: 'offerwallgg', offer_id: '37', external_offer_id: '32-21022' }] });
  assert.equal(await catalogOfferIdFor(store, { provider: 'offerwallgg', offerId: '32-21022' }), '37');
  assert.equal(await catalogOfferIdFor(store, { provider: 'offerwallgg', offerId: 'unknown' }), 'unknown');
});

test('a bonus step never keeps a finished task open, and history says what each task was', () => {
  const now = Date.parse('2026-12-25T00:00:00Z');
  const history = buildUserOfferHistory({
    now,
    catalogRows: [{
      id: 'offerwallgg:37', provider: 'offerwallgg', offer_id: '37', title: 'Wood &amp; Match', category: 'games', hero_image: '/images/micro-tasks/a.webp', payout_diamonds: 150,
      milestones: [{ id: 'g1', title: 'Level 5', payoutDiamonds: 100 }, { id: 'g2', title: 'Buy', payoutDiamonds: 50, optional: true }],
    }],
    ledgerRows: [{ provider: 'offerwallgg', status: 'credited', diamonds: 100, created_at: '2026-12-24T00:00:00Z', raw_payload: { offerId: '37', query: { goalId: 'g1' } } }],
    activityRows: [{ provider: 'smarterpoker', offer_id: 'player-survey', event: 'start', created_at: '2026-12-01T00:00:00Z' }],
  });
  const [done] = history.completed;
  assert.deepEqual([done.id, done.title, done.category], ['offerwallgg:37', 'Wood & Match', 'games']);
  assert.match(done.image, /micro-tasks\/a\.webp$/);
  const own = history.inProgress.find((item) => item.provider === 'smarterpoker');
  assert.equal(own.canClaimMissing, false, 'our own survey is not a late partner');
});

test('the survey says one length everywhere, and a pass that was not saved is not paid past', () => {
  assert.equal(featuredSurveyOffer({ userId: USER }).estimatedMinutes, SURVEY_MINUTES);
  assert.match(featuredSurveyOffer({ userId: USER }).description, new RegExp(`About ${SURVEY_MINUTES} Minutes`));
  assert.match(describeMicroTask({ provider: 'smarterpoker' }), new RegExp(`${SURVEY_MINUTES}-minute`));
  for (const path of ['src/components/player-survey/PlayerSurveyApp.jsx', 'pages/hub/player-survey.js', 'src/lib/offerwall/engine/sync.mjs']) {
    assert.match(read(path), /SURVEY_MINUTES/);
    assert.doesNotMatch(read(path), /\b\d+[- ]Minutes?\b.{0,20}Survey|About \d+ Minutes/i, path);
  }
  assert.match(read('pages/api/player-survey/complete.js'), /error: scoreError[\s\S]{0,400}if \(scoreError\) throw scoreError;/);
});

test('the feed keeps the names Club Arena reads', () => {
  // Club Arena: tests/promotions-keep-their-wiring.law.test.tsx reads the same names.
  // Until 2026-12-25 it looked for others, so its Referral Progress card never showed.
  assert.match(read('pages/api/offerwall/feed.js'), /const empty = \{ totalInvited: 0, verifiedCount: 0, paidCount: 0, chipsPaid: 0 \}/);
  const aggregate = read('src/lib/offerwall/feed/aggregate.mjs');
  for (const name of ['details', 'listingProof', 'canClaimMissing', 'claimSubmitted']) assert.match(aggregate, new RegExp(`\\b${name}\\b`));
});
