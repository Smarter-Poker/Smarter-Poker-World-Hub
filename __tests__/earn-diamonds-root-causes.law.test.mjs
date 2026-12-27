/**
 * LAW: the causes behind the Earn Diamonds faults found on 2026-12-24.
 * Why each one broke: .agent/audits/2026-12-24-earn-diamonds-root-causes.md
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { REWARDS } from '../src/config/diamondRewards.js';
import { BUNDLED_ADAPTERS, OFFERWALL_ADAPTERS } from '../src/lib/offerwall/adapters/index.mjs';
import { buildOfferFeed, buildUserOfferHistory, clearOfferFeedCache, normalizeCatalogOfferRows, OFFER_FEED_CACHE_MS } from '../src/lib/offerwall/feed/aggregate.mjs';
import { readNewCredits } from '../src/lib/offerwall/creditWatch.mjs';
import { payoutBoostColumns } from '../src/lib/offerwall/feedIntelligence.mjs';
import { quarantineUnpaidOffer } from '../src/lib/offerwall/missingClaim.mjs';
import { CANARY_PARTNERS, evaluateProviderCanary, runLivePostbackCanary } from '../src/lib/offerwall/postbackCanary.mjs';
import cpxAdapter from '../src/lib/offerwall/adapters/cpx.mjs';
import { primeUrlHash } from '../src/lib/offerwall/crypto.mjs';
import { isAllowedPartnerClickHost } from '../src/lib/offerwall/launchInspect.mjs';
import { PRIME_POSTBACK_IPS, getProvider } from '../src/lib/offerwall/providers.mjs';
import { MICRO_TASK_PROVIDERS, getMicroTaskProvider } from '../src/lib/offerwall/engine/registry.mjs';
import { detectPartnerAnomalies } from '../src/lib/offerwall/engine/sync.mjs';
import { STREAK_BONUSES, STREAK_DAILY, computeStreak, payStreakBonuses } from '../src/lib/offerwall/streakBonus.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const USER = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const ENV = {
  OFFERWALLGG_PUBLIC_KEY: 'p', OFFERWALLGG_SECRET_KEY: 'gg', OFFERWALLGG_PLACEMENT_ID: '1',
  ADMANTUM_APP_ID: '1', ADMANTUM_SECRET_KEY: 'ad',
  REWARDTYM_PARTNER_ID: '1', REWARDTYM_WEBHOOK_SECRET: 'rt',
  OFFERY_API_KEY: 'o', OFFERY_SECRET_KEY: 'os',
  GEMIAD_SECRET_KEY: 'gs',
  RAPIDOREACH_APP_ID: 'ra', RAPIDOREACH_APP_KEY: 'rk', RAPIDOREACH_SECRET: 'rs',
  OGADS_API_KEY: 'og', OGADS_AFFILIATE_ID: '50752', OGADS_API_ENDPOINT: 'https://trkoffer.org/api/v2',
  MYLEAD_POSTBACK_SECRET: 'ml',
  CPX_APP_ID: '7', CPX_SECURE_HASH: 'cx', CPX_ENABLED: '1',
  BITLABS_API_TOKEN: 'bt', BITLABS_APP_SECRET: 'bs',
  PRIME_SURVEYS_APP_KEY: 'pk', PRIME_SURVEYS_POSTBACK_SECRET: 'ps',
  PRIME_SURVEYS_API_TOKEN: 'pt', PRIMESURVEYS_ENABLED: '1',
  TOROX_PLACEMENT_ID: '1', TOROX_APP_TOKEN: 'tx',
  BRADIUM_WALL_ID: 'OW-1', BRADIUM_WHSEC: 'bw', BRADIUM_PUBLISHER_ID: 'PUB-1',
  PERKOX_POSTBACK_SECRET: 'px',
};

test('every adapter file is bundled, and nothing looks a module up on disk', () => {
  const files = readdirSync(new URL('../src/lib/offerwall/adapters/', import.meta.url))
    .filter((name) => name.endsWith('.mjs') && !['index.mjs', 'contract.mjs'].includes(name))
    .map((name) => name.replace('.mjs', '')).sort();
  assert.deepEqual(BUNDLED_ADAPTERS.map((adapter) => adapter.id).sort(), files);
  const folder = new URL('../src/lib/offerwall/', import.meta.url);
  // import() of a written-out path is bundled with the route (paidNotice.mjs). A computed path is not.
  for (const name of readdirSync(folder, { recursive: true }).map(String).filter((item) => item.endsWith('.mjs'))) {
    assert.doesNotMatch(readFileSync(new URL(name, folder), 'utf8'), /import\((?!['"])|existsSync|readdirSync|pathToFileURL/, `${name} loads code at runtime`);
  }
});

test('every partner adapter is in the daily sync list', () => {
  for (const adapter of BUNDLED_ADAPTERS) {
    if (adapter.id === 'smarterpoker') continue;
    assert.ok(getMicroTaskProvider(adapter.id), `${adapter.id} would never stock the catalog`);
  }
});

test('the canary signs a real call for every partner that can be switched on', () => {
  for (const { id } of MICRO_TASK_PROVIDERS) {
    if (!BUNDLED_ADAPTERS.some((adapter) => adapter.id === id)) continue;
    assert.ok(CANARY_PARTNERS.includes(id), `${id} has no canary`);
    const row = evaluateProviderCanary(getProvider(id), ENV);
    assert.deepEqual({ refusal: row.refusal, tampered: row.tampered, signed: row.signed }, { refusal: true, tampered: true, signed: true }, id);
  }
});

test('the canary fails when a partner accepts a forgery, refuses a good call, or its route does not refuse', async () => {
  const gg = getProvider('offerwallgg');
  const open = { ...gg, parse: (input) => ({ ...gg.parse(input), verified: true, transactionId: 't' }) };
  assert.equal(evaluateProviderCanary(open, ENV).ok, false);
  const shut = { ...gg, parse: (input) => ({ ...gg.parse(input), verified: false }) };
  assert.equal(evaluateProviderCanary(shut, ENV).ok, false);
  const answer = (status, body) => async () => ({ status, text: async () => body });
  assert.equal((await runLivePostbackCanary([gg], ENV, { fetchImpl: answer(403, 'Invalid signature') })).ok, true);
  assert.equal((await runLivePostbackCanary([gg], ENV, { fetchImpl: answer(403, '<html>blocked</html>') })).ok, false);
  assert.equal((await runLivePostbackCanary([gg], ENV, { fetchImpl: answer(503, 'Provider is not configured') })).ok, false);
  assert.equal((await runLivePostbackCanary([gg], ENV, { fetchImpl: async () => { throw new Error('down'); } })).ok, false);
});

test('the canary runs with the daily sync and its result is kept', () => {
  const cron = read('pages/api/cron/micro-task-sync.js');
  assert.match(cron, /await runLivePostbackCanary\(enabledProviders\(process\.env\), process\.env\)/);
  assert.match(cron, /runMicroTaskSync\(\{ supabase, env: process\.env, canary \}\)/);
  assert.match(read('src/lib/offerwall/engine/sync.mjs'), /report\.canary = proof/);
});

test('a wall-only partner is never reported as a broken feed, and any other empty partner is', () => {
  const recentSyncs = ['2026-12-23', '2026-12-24'].map((day) => ({
    started_at: `${day}T10:00:00Z`,
    provider_counts: ['rewardtym', 'admantum'].map((id) => ({ id, enabled: true, rawCount: 0, gatedCount: 0 })),
  }));
  const found = detectPartnerAnomalies({ providers: [{ id: 'rewardtym', enabled: true }, { id: 'admantum', enabled: true }], recentSyncs });
  assert.deepEqual(found.map((item) => item.provider), ['admantum']);
});

const credits = (...stamps) => stamps.map((created_at) => ({ status: 'credited', created_at }));

test('a streak counts Chicago days with a partner-paid credit', () => {
  const now = Date.parse('2026-12-24T18:00:00Z');
  // 05:30 UTC on the 24th is 23:30 on the 23rd in Chicago.
  const streak = computeStreak(credits('2026-12-24T05:30:00Z', '2026-12-22T18:00:00Z', '2026-12-21T18:00:00Z'), now);
  assert.equal(streak.currentDays, 3);
  assert.equal(streak.startDay, '2026-12-21');
  assert.equal(streak.nextMilestoneDays, 7);
  const screened = [...credits('2026-12-24T12:00:00Z'), { status: 'screened_out', created_at: '2026-12-23T18:00:00Z' }];
  assert.equal(computeStreak(screened, now).currentDays, 1);
  // Daylight saving ends on 2026-11-01.
  assert.equal(computeStreak(credits('2026-11-02T18:00:00Z', '2026-11-01T18:00:00Z', '2026-10-31T18:00:00Z'), Date.parse('2026-11-02T20:00:00Z')).currentDays, 3);
});

function ledgerDb(rows, award) {
  const calls = [];
  const chain = {
    _kind: 'credit',
    select: () => chain,
    eq: (column, value) => { if (column === 'kind') chain._kind = value; return chain; },
    in: () => chain,
    gte: () => chain,
    order: () => chain,
    limit: async () => ({ data: chain._kind === 'streak_bonus' ? [] : rows, error: null }),
    insert: async () => ({ error: null }),
  };
  return { calls, from: () => chain, rpc: async (name, args) => { calls.push({ name, args }); return award(args); } };
}

test('what the header promises is what the postback pays, once per streak', async () => {
  const now = Date.parse('2026-12-24T18:00:00Z');
  const rows = credits(...[18, 19, 20, 21, 22, 23, 24].map((day) => `2026-12-${day}T18:00:00Z`));
  const db = ledgerDb(rows, () => ({ data: { success: true, awarded: 1 }, error: null }));
  await payStreakBonuses(db, { userId: USER, now });
  assert.deepEqual(db.calls.map((call) => call.args.p_reference_id), [
    `micro_task_streak_day:${USER}:2026-12-24`,
    `micro_task_streak_3:${USER}:2026-12-18`, `micro_task_streak_7:${USER}:2026-12-18`,
  ]);
  const short = ledgerDb(credits('2026-12-24T18:00:00Z'), () => { throw new Error('must not be called'); });
  assert.deepEqual(await payStreakBonuses(short, { userId: USER, now }), []);
  const repeat = ledgerDb(rows, () => ({ data: { success: false, reason: 'duplicate' }, error: null }));
  assert.deepEqual(await payStreakBonuses(repeat, { userId: USER, now }), []);
  const refused = ledgerDb(rows, () => ({ data: { success: false, reason: 'unknown_action' }, error: null }));
  await assert.rejects(payStreakBonuses(refused, { userId: USER, now }), /unknown_action/);

  assert.deepEqual(STREAK_BONUSES.map(({ days, diamonds }) => [days, diamonds]), [[3, 50], [7, 150]]);
  assert.equal(STREAK_DAILY.diamonds, 5);
  assert.equal(STREAK_DAILY.capPerWeek, 35);
  assert.equal(REWARDS.micro_task_streak_day.diamonds, 5);
  assert.match(read('supabase/migrations/20261227120000_micro_task_progress_alerts_and_daily_streak.sql'), /\('micro_task_streak_day', 5, 1, false, false, 'daily', true\)/);
  const migration = read('supabase/migrations/20261224163920_micro_task_streak_bonuses_and_payout_boost.sql');
  for (const bonus of STREAK_BONUSES) {
    assert.equal(REWARDS[bonus.actionKey].diamonds, bonus.diamonds);
    assert.ok(migration.includes(`('${bonus.actionKey}', ${bonus.diamonds}, 1, false, false, 'daily', true)`));
    assert.equal(computeStreak(credits(...Array.from({ length: bonus.days - 1 }, (_, i) => new Date(now - i * 86_400_000).toISOString())), now).nextBonusDiamonds, bonus.diamonds);
  }
  assert.match(read('pages/api/offerwall/[provider].js'), /await receivePartnerMessage\(supabase,/);
  assert.match(read('src/lib/offerwall/postbackInbox.mjs'), /payStreak: payStreakBonuses,[\s\S]*await act\.payStreak\(supabase, \{ userId \}\)/);
  // The partner did pay on the day of a large reward, though we hold it.
  assert.equal(computeStreak(rows.map((row, i) => (i === 3 ? { ...row, status: 'held' } : row)), now).currentDays, 7);
  for (const file of ['src/components/diamond-store/UnifiedEarnFeed.jsx', 'src/lib/offerwall/unifiedEarnFeed.mjs', 'src/lib/offerwall/feed/aggregate.mjs']) {
    assert.doesNotMatch(read(file), /nextBonusDiamonds:\s*[1-9]|bonusDiamonds:\s*\d/, `${file} holds its own bonus amount`);
  }
});

test('a payout rise is stored, kept for 72 hours, and dropped when it is no longer true', () => {
  const now = Date.parse('2026-12-24T10:00:00Z');
  const risen = payoutBoostColumns({ payout_diamonds: 100 }, 150, now);
  assert.equal(risen.previous_payout_diamonds, 100);
  const row = { payout_diamonds: 150, ...risen };
  assert.equal(payoutBoostColumns(row, 150, now + 24 * 3_600_000).previous_payout_diamonds, 100);
  assert.equal(payoutBoostColumns(row, 150, now + 73 * 3_600_000).previous_payout_diamonds, null);
  assert.equal(payoutBoostColumns(row, 90, now + 1).previous_payout_diamonds, null);
  assert.equal(payoutBoostColumns(null, 150, now).previous_payout_diamonds, null);
});

function claimsDb(rows, error = null) {
  const hidden = [];
  const chain = { select: () => chain, eq: () => chain, in: () => chain, limit: async () => ({ data: rows, error }) };
  return { hidden, from: (table) => (table === 'micro_task_offers'
    ? { update: (patch) => ({ eq: () => ({ is: async () => { hidden.push(patch.hidden_reason); return { error: null }; } }) }) }
    : chain) };
}

test('five different players claiming an offer that never paid hides it', async () => {
  const offer = { provider: 'ogads', offerId: '9' };
  const claims = (count) => Array.from({ length: count }, (_, i) => ({ user_id: `u${i}`, event: 'missing_claim' }));
  const hides = async (rows, error) => { const db = claimsDb(rows, error); await quarantineUnpaidOffer(db, offer); return db.hidden; };
  assert.deepEqual(await hides(claims(5)), ['unpaid_claims']);
  assert.deepEqual(await hides(claims(4)), []);
  assert.deepEqual(await hides(claims(9).map((row) => ({ ...row, user_id: 'one-player' }))), []);
  assert.deepEqual(await hides([...claims(9), { user_id: 'x', event: 'credit' }]), []);
  assert.deepEqual(await hides(null, { message: 'down' }), []);
  assert.match(read('src/lib/offerwall/engine/sync.mjs'), /existing\?\.hidden_reason === UNPAID_CLAIMS_REASON/);
});

test('a player outside the United States gets partner offers for their own country, not the US catalog', async () => {
  await buildOfferFeed({ userId: USER, env: {}, req: { headers: {} } });
  const saved = OFFERWALL_ADAPTERS.slice();
  const asked = [];
  const position = OFFERWALL_ADAPTERS.findIndex((adapter) => adapter.id === 'admantum');
  OFFERWALL_ADAPTERS[position] = {
    ...saved[position],
    fetchOffers: async ({ country, userId }) => {
      asked.push(country);
      return [{ id: `live-${country}`, provider: 'admantum', title: `Puzzle ${country}`, category: 'games', payoutDiamonds: 100, clickUrl: `https://admantum.com/c?uid=${userId}` }];
    },
  };
  try {
    const catalogRows = [{ provider: 'admantum', offer_id: 'us-1', title: 'US Puzzle', category: 'games', payout_diamonds: 90, status: 'live', tracking_url: 'https://admantum.com/c?uid=[USER_ID]' }];
    const env = { ADMANTUM_APP_ID: '1', ADMANTUM_SECRET_KEY: 's' };
    const ids = async (country) => {
      clearOfferFeedCache();
      const feed = await buildOfferFeed({ userId: USER, env, catalogRows, req: { headers: country ? { 'x-vercel-ip-country': country } : {} } });
      return feed.offers.filter((offer) => offer.provider === 'admantum').map((offer) => offer.id);
    };
    assert.deepEqual(await ids('US'), ['admantum:us-1']);
    assert.deepEqual(await ids(''), ['admantum:us-1']);
    assert.deepEqual(asked, []);
    assert.deepEqual(await ids('GB'), ['admantum:live-GB']);
  } finally {
    OFFERWALL_ADAPTERS.splice(0, OFFERWALL_ADAPTERS.length, ...saved);
    clearOfferFeedCache();
  }
});

test('the feed verifies the token locally and checks the session beside the player rows', () => {
  const route = read('pages/api/offerwall/feed.js');
  assert.doesNotMatch(route, /requireAuth|auth\.getUser/);
  assert.match(route, /await Promise\.all\(\[\s*playerSessionVerdict\(/);
  assert.match(route, /session === 'revoked'\) return res\.status\(401\)/);
  assert.match(route, /session !== 'alive'\) return res\.status\(503\)/);
  assert.ok(route.indexOf("session !== 'alive'") < route.indexOf('buildOfferFeed({'));
  assert.match(route, /Server-Timing/);
});

test('a streak longer than the history it reads is never paid again', async () => {
  const now = Date.parse('2026-12-24T18:00:00Z');
  const rows = credits(...Array.from({ length: 45 }, (_, i) => new Date(now - i * 86_400_000).toISOString()));
  const db = ledgerDb(rows, () => { throw new Error('must not be called'); });
  assert.deepEqual(await payStreakBonuses(db, { userId: USER, now }), []);
  const shorter = ledgerDb(rows.slice(0, 43), () => ({ data: { success: false, reason: 'duplicate' }, error: null }));
  await payStreakBonuses(shorter, { userId: USER, now });
  assert.equal(shorter.calls.length, 3, 'inside the window the award itself refuses the repeat');
});

const STEPS = [{ id: '1', title: 'Install', payoutDiamonds: 0 }, { id: 'lvl5', title: 'Level 5', payoutDiamonds: 100 }, { id: 'lvl9', title: 'Level 9', payoutDiamonds: 400 }];
function multiStepHistory(paidIds) {
  return buildUserOfferHistory({
    now: Date.parse('2026-12-24T18:00:00Z'),
    catalogRows: [{ provider: 'offery', offer_id: '77', title: 'Castle Game', category: 'games', payout_diamonds: 500, milestones: STEPS }],
    activityRows: [
      { provider: 'offery', offer_id: '77', event: 'start', created_at: '2026-12-23T10:00:00Z' },
      ...paidIds.map((id, i) => ({ provider: 'offery', offer_id: '77', event: 'credit', diamonds: 100, created_at: `2026-12-24T1${i}:00:00Z` })),
    ],
    ledgerRows: paidIds.map((id, i) => ({ provider: 'offery', status: 'credited', diamonds: 100, created_at: `2026-12-24T1${i}:00:00Z`, raw_payload: { query: { offer_id: '77', event_id: id } } })),
  });
}

test('a multi-step offer stays open until its last paying milestone is paid', () => {
  const part = multiStepHistory(['lvl5']);
  assert.deepEqual([part.inProgress.map((row) => row.id), part.completed.length, part.completedOfferIds.size], [['offery:77'], 0, 0]);
  const done = multiStepHistory(['lvl5', 'lvl9']);
  assert.deepEqual([done.inProgress.length, done.completed.map((row) => row.id)], [0, ['offery:77']]);
  const unnamed = multiStepHistory(['something-else']);
  assert.equal(unnamed.completed.length, 1, 'a payment that names no known milestone closes the offer as before');
});

test('milestones survive the sync and the catalog', () => {
  assert.match(read('src/lib/offerwall/engine/sync.mjs'), /milestones: steps\.length \? steps : null/);
  assert.match(read('pages/api/offerwall/feed.js'), /requirements, milestones, tracking_url/);
  const [offer] = normalizeCatalogOfferRows([{
    provider: 'offery', offer_id: '77', title: 'Castle Game', category: 'games', payout_diamonds: 500, payout_usd: 5, status: 'live',
    tracking_url: `https://offery.io/click?user_id=${USER.replace(/-/g, '')}`, milestones: STEPS,
  }], { userId: USER, env: {} });
  assert.deepEqual(offer.milestones.map((step) => step.id), ['1', 'lvl5', 'lvl9']);
});

function creditDb(answer) {
  const seen = [];
  const chain = { select: () => chain, eq: (...a) => (seen.push(['eq', ...a]), chain), in: () => chain, gt: (...a) => (seen.push(['gt', ...a]), chain), order: () => chain, limit: async (n) => (seen.push(['limit', n]), answer) };
  return { seen, from: (table) => (seen.push(['from', table]), chain) };
}

test('the credit toast reads payments, and waits for no database event', async () => {
  const page = read('src/components/diamond-store/UnifiedEarnFeed.jsx');
  assert.match(page, /readNewCredits\(supabase, \{ userId: creditUserId, since \}\)/);
  assert.doesNotMatch(page, /postgres_changes/, 'neither table is published to Realtime');
  const row = (amount, type, at) => ({ amount, transaction_type: type, created_at: at });
  const first = await readNewCredits(creditDb({ data: [row(90, 'offerwall_reward', 'T1')] }), { userId: USER });
  assert.deepEqual(first, { since: 'T1', amount: 0, isScreenout: false }, 'an old payment is not news on a new device');
  const db = creditDb({ data: [row(50, 'micro_task_streak_3', 'T3'), row(120, 'offerwall_reward', 'T2')] });
  assert.deepEqual(await readNewCredits(db, { userId: USER, since: 'T1' }), { since: 'T3', amount: 170, isScreenout: false });
  assert.ok(db.seen.some((call) => call[0] === 'eq' && call[2] === USER) && db.seen.some((call) => call[0] === 'gt' && call[2] === 'T1'));
  assert.equal((await readNewCredits(creditDb({ data: [row(25, 'offerwall_screenout', 'T4')] }), { userId: USER, since: 'T3' })).isScreenout, true);
  assert.equal(await readNewCredits(creditDb({ data: null, error: { message: 'down' } }), { userId: USER, since: 'T3' }), null);
});

test('CPX surveys are asked for one player and never enter the shared catalog', async () => {
  assert.equal(getMicroTaskProvider('cpx').perPlayer, true);
  assert.doesNotMatch(read('src/lib/offerwall/engine/fetchCatalog.mjs'), /cpx/i);
  assert.match(read('src/lib/offerwall/engine/sync.mjs'), /if \(provider\.perPlayer\) \{/);
  assert.ok(OFFER_FEED_CACHE_MS <= 120_000, 'CPX allows 120 seconds');
  let asked;
  const link = (id) => `https://click.cpx-research.com/?k=${id}&subid_1=${USER}`;
  const fetchImpl = async (url) => {
    asked = new URL(url);
    return { ok: true, json: async () => ({ status: 'success', surveys: [
      { id: '1', loi: '6', payout: 40, payout_publisher_usd: '0.81', href: link('1'), statistics_rating_count: 9, statistics_rating_avg: 4.4 },
      { id: '2', loi: '6', payout_publisher_usd: '0.50', href: 'https://click.cpx-research.com/?k=2' },
      { id: '3', loi: '6', payout_publisher_usd: '0.50', href: `https://evil.example/?subid_1=${USER}` },
      { id: '4', loi: '6', payout_publisher_usd: '0', href: link('4') },
    ] }) };
  };
  const offers = await cpxAdapter.fetchOffers({ env: ENV, userId: USER, ip: '24.1.1.1', userAgent: 'x', fetchImpl });
  assert.deepEqual(await cpxAdapter.fetchOffers({ env: { ...ENV, CPX_ENABLED: '0' }, userId: USER, ip: '24.1.1.1', fetchImpl: () => { throw new Error('asked while off'); } }), []);
  assert.deepEqual(offers.map((offer) => [offer.id, offer.payoutDiamonds, offer.rating]), [['1', 81, 4.4]]);
  assert.equal(asked.searchParams.get('ext_user_id'), USER);
  assert.equal(asked.searchParams.get('subid_1'), USER);
  assert.equal(asked.searchParams.get('ip_user'), '24.1.1.1');
  assert.ok(isAllowedPartnerClickHost(new URL(offers[0].clickUrl).hostname), 'the launch route opens the link');
  assert.deepEqual(await cpxAdapter.fetchOffers({ env: {}, userId: USER, ip: '24.1.1.1', fetchImpl: () => { throw new Error('asked without keys'); } }), []);
});

test('Prime payments follow their published postback', () => {
  const prime = getProvider('primesurveys');
  const call = (fields, { ip = PRIME_POSTBACK_IPS[0], salt = 'ps' } = {}) => {
    const url = `https://smarter.poker/api/offerwall/primesurveys?${new URLSearchParams({ user: USER, tx_id: 't1', payout: '250', reward: '250', ...fields })}`;
    const hash = primeUrlHash(url, salt);
    return prime.parse({ query: { ...Object.fromEntries(new URL(url).searchParams), hash }, env: ENV, ip, requestUrl: `${url}&hash=${hash}` });
  };
  const paid = call({ type: '1' });
  assert.deepEqual([paid.verified, paid.kind, paid.diamonds, paid.userId, paid.transactionId], [true, 'credit', 250, USER, 't1'], 'the reward is paid, never the unclear payout');
  assert.equal(call({ type: '7', status: 'COMPLETED' }).kind, 'credit');
  assert.equal(call({ type: '2' }).kind, 'screenout');
  for (const [type, status] of [['11', 'PENDING'], ['18', 'IN_PROGRESS'], ['7', 'PENDING'], ['99', '']]) {
    assert.deepEqual([call({ type, status }).kind, call({ type, status }).diamonds], ['pending', 0], `${type} ${status}`);
  }
  const back = call({ type: '9', status: 'RECONCILED', tx_id: 'R-t1', reward: '-250' });
  assert.deepEqual([back.kind, back.diamonds, back.transactionId], ['reversal', -250, 't1'], 'a take-back names the payment it takes back');
  assert.equal(call({ type: '1' }, { salt: 'wrong' }).verified, false);
  assert.equal(call({ type: '1' }, { ip: '203.0.113.9' }).verified, false);
});
