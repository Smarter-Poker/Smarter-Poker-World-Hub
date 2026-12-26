/**
 * LAW: a verified partner payout is never lost, never paid twice, and a large
 * one is held.
 *
 * 2026-12-22: the database refused a real 10 Diamond reward six times. The
 * partner gave up, and the only copy of the message was the partner's. Every
 * verified message is now stored before it is settled, and what is left
 * unsettled is settled by the player's next feed load or next message.
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { ogadsAffSub4 } from '../src/lib/offerwall/crypto.mjs';
import { HOLD_DAYS, HOLD_THRESHOLD_DIAMONDS, holdDaysFor, releaseDueHolds } from '../src/lib/offerwall/payoutHold.mjs';
import { receivePartnerMessage, settleUnfinishedFor } from '../src/lib/offerwall/postbackInbox.mjs';
import { OGADS_POSTBACK_IPS } from '../src/lib/offerwall/ogads.mjs';
import { linkedAccountFinished } from '../src/lib/offerwall/samePerson.mjs';
import { createMemoryLedger } from '../src/lib/offerwall/settle.mjs';
import { reportSettlement } from '../src/lib/offerwall/settlementAlert.mjs';
import { fakeReq, fakeRes, loadRoute, withEnv } from './helpers/admin-second-factor-harness.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const PLAYER = '8cc877ee-af19-488d-b28d-216fb866b996';
const LINKED = '11111111-2222-4333-8444-555555555555';
const OWNER = '22222222-2222-4333-8444-555555555555';
const HOLD_SQL = read('supabase/migrations/20261225183831_offerwall_settle_holds_large_rewards.sql');

/** Tables as arrays, with the few query steps this code uses. */
function database({ tables = {}, rpc = {} } = {}) {
  const db = { tables, down: false, inboxDown: false, calls: [] };
  const failure = { data: null, error: { message: 'canceling statement due to statement timeout' } };
  db.from = (name) => {
    const rows = (tables[name] ||= []);
    const filters = [];
    let change = null;
    let max = Infinity;
    const refused = () => db.inboxDown && name === 'offerwall_postback_inbox';
    const run = () => {
      if (refused()) return failure;
      const hit = rows.filter((row) => filters.every((keep) => keep(row))).slice(0, max);
      if (change) hit.forEach((row) => Object.assign(row, change));
      return { data: hit.map((row) => ({ ...row })), error: null };
    };
    const query = {
      select: () => query,
      eq: (col, value) => { filters.push((row) => row[col] === value); return query; },
      in: (col, values) => { filters.push((row) => values.includes(row[col])); return query; },
      is: (col, value) => { filters.push((row) => (row[col] ?? null) === value); return query; },
      lte: (col, value) => { filters.push((row) => row[col] <= value); return query; },
      order: () => query,
      limit: (count) => { max = count; return query; },
      update: (values) => { change = values; return query; },
      upsert: async (row) => {
        if (refused()) return failure;
        const same = (other) => ['provider', 'transaction_id', 'kind'].every((col) => other[col] === row[col]);
        if (!rows.some(same)) rows.push(structuredClone({ settled_at: null, attempts: 0, ...row }));
        return { error: null };
      },
      maybeSingle: async () => { const { data, error } = run(); return { data: data?.[0] || null, error }; },
      then: (done, fail) => Promise.resolve(run()).then(done, fail),
    };
    return query;
  };
  db.rpc = async (name, args) => {
    db.calls.push({ name, args });
    return db.down ? failure : rpc[name](args);
  };
  return db;
}

/** fn_offerwall_settle's rules from the in-memory ledger, behind the same rpc. */
function world() {
  const ledger = createMemoryLedger();
  const out = { alerts: [], activity: [], notices: [], streaks: 0 };
  const db = database({
    rpc: {
      fn_offerwall_settle: async (args) => ({
        data: await ledger.settle({
          provider: args.p_provider, transactionId: args.p_transaction_id, referenceId: args.p_reference_id,
          userId: args.p_user_id, kind: args.p_kind, test: args.p_kind === 'test', diamonds: args.p_diamonds, payoutUsd: args.p_payout_usd,
          raw: args.p_raw, day: '2026-12-25', knownUsers: new Set([PLAYER, LINKED]),
        }),
        error: null,
      }),
    },
  });
  const deps = {
    report: async (event, result, { stored }) => { out.alerts.push({ id: event.transactionId, status: result.status, stored }); },
    reportHeld: async () => {},
    reportStreakFailure: async () => {},
    record: async (_db, row) => { out.activity.push(row); },
    payStreak: async () => { out.streaks += 1; },
    notify: async (_db, notice) => { out.notices.push(notice); },
  };
  const receive = (event) => receivePartnerMessage(db, { provider: 'offery', userId: PLAYER, payoutUsd: 0.1, raw: { query: { offer_id: '7' } }, ...event }, {}, { deps });
  const unfinished = (user = PLAYER) => settleUnfinishedFor(db, user, {}, { deps });
  const inbox = () => db.tables.offerwall_postback_inbox || [];
  return { ledger, db, out, receive, unfinished, inbox };
}

test('a message the database refused is stored, and the next feed load pays it once', async () => {
  const w = world();
  w.db.down = true;
  // The partner tries six times, then stops.
  for (let i = 0; i < 6; i += 1) {
    assert.equal((await w.receive({ transactionId: 'lost', kind: 'credit', diamonds: 10 })).status, 'db_error');
  }
  assert.equal(w.inbox().length, 1);
  assert.equal(w.inbox()[0].settled_at, null);
  assert.equal(w.inbox()[0].attempts, 6);
  assert.match(w.inbox()[0].last_error, /statement timeout/);
  assert.ok(w.out.alerts.every((alert) => alert.stored === true));
  assert.equal((await w.unfinished()).settled, 0, 'still refused, still stored');

  w.db.down = false;
  assert.equal((await w.unfinished(LINKED)).settled, 0, 'another player settles nothing of theirs');
  assert.equal((await w.unfinished()).settled, 1);
  assert.equal(w.ledger.balances.get(PLAYER), 10);
  assert.ok(w.inbox()[0].settled_at);
  assert.equal(w.inbox()[0].outcome, 'credited');
  assert.equal(w.out.alerts.at(-1).status, 'credited', 'the open alert is told');
  assert.equal(w.out.activity.length, 1, 'a late settlement has everything a prompt one has');
  assert.deepEqual(w.out.notices, [{ userId: PLAYER, title: '', diamonds: 10, provider: 'offery', transactionId: 'lost' }]);

  await w.unfinished();
  assert.equal((await w.receive({ transactionId: 'lost', kind: 'credit', diamonds: 10 })).status, 'duplicate');
  assert.equal(w.ledger.balances.get(PLAYER), 10);
  assert.equal(w.out.notices.length, 1, 'a repeat tells the player nothing');
});

test('another message for that player settles what is stored', async () => {
  const w = world();
  w.db.down = true;
  await w.receive({ transactionId: 'first', kind: 'credit', diamonds: 10 });
  w.db.down = false;
  assert.equal((await w.receive({ transactionId: 'second', kind: 'credit', diamonds: 5 })).status, 'credited');
  assert.equal(w.ledger.balances.get(PLAYER), 15);
  assert.ok(w.inbox().every((row) => row.settled_at));
});

test('a reversal never settles before the credit it takes back', async () => {
  const w = world();
  w.db.down = true;
  await w.receive({ transactionId: 'c1', kind: 'credit', diamonds: 10 });
  const settle = w.db.rpc;
  // The credit is refused once more while the reversal itself would be accepted.
  w.db.down = false;
  w.db.rpc = async (name, args) => (args.p_kind === 'credit' ? { data: null, error: { message: 'locked' } } : settle(name, args));
  assert.equal((await w.receive({ transactionId: 'r1', referenceId: 'c1', kind: 'reversal' })).status, 'db_error');
  assert.equal(w.ledger.rows.size, 0);
  w.db.rpc = settle;
  await w.unfinished();
  assert.equal(w.ledger.balances.get(PLAYER), 0, 'credited, then taken back');
  assert.ok(w.inbox().every((row) => row.settled_at));
});

test('an inbox that cannot be written never stops a payment', async () => {
  const w = world();
  w.db.inboxDown = true;
  assert.equal((await w.receive({ transactionId: 'x', kind: 'credit', diamonds: 10 })).status, 'credited');
  assert.equal(w.ledger.balances.get(PLAYER), 10);
  w.db.down = true;
  assert.equal((await w.receive({ transactionId: 'y', kind: 'credit', diamonds: 10 })).status, 'db_error');
  assert.equal(w.out.alerts.at(-1).stored, false);
});

test('a test call is never stored', async () => {
  const w = world();
  assert.equal((await w.receive({ transactionId: 't', kind: 'credit', diamonds: 10, test: true })).status, 'test');
  assert.equal(w.inbox().length, 0);
});

test('the route stores the message first and still answers the partner with the failure', async () => {
  const env = {
    OGADS_API_KEY: 'ogads-fixture-key', OGADS_AFFILIATE_ID: '50752', OGADS_API_ENDPOINT: 'https://trkoffer.org/api/v2',
    OGADS_POSTBACK_SECRET: undefined, OGADS_POSTBACK_IPS: undefined, SUPABASE_SERVICE_ROLE_KEY: 'unit-test-service-role-key-0123456789',
  };
  await withEnv(env, async () => {
    const w = world();
    w.db.down = true;
    const route = await loadRoute('pages/api/offerwall/[provider].js', {
      doubles: {
        '../../../src/lib/supabaseServerClient': { createClient: () => w.db },
        '../../../src/lib/offerwall/postbackInbox.mjs': { receivePartnerMessage: (_db, event) => w.receive(event) },
      },
      real: ['crypto', 'providers', 'settle'].map((name) => `../../../src/lib/offerwall/${name}.mjs`),
    });
    const send = async (extra = {}, ip = OGADS_POSTBACK_IPS[0]) => {
      const res = fakeRes();
      await route.default(fakeReq({
        headers: { 'x-vercel-forwarded-for': ip },
        query: { provider: 'ogads', user_id: ogadsAffSub4(PLAYER, env.OGADS_API_KEY), aff_id: '50752', offer_id: '44', payout: '1.25', ran: 'ran-1', ...extra },
      }), res);
      return res.statusCode;
    };
    assert.equal(await send(), 500, 'the partner is told to retry');
    assert.equal(w.inbox().length, 1);
    assert.equal(w.inbox()[0].event.diamonds, 125);
    assert.equal(w.inbox()[0].event.ipAllowlist, undefined);
    assert.notEqual(await send({ user_id: 'forged', ran: 'ran-2' }), 200);
    assert.equal(w.inbox().length, 1, 'an unproven message is not stored');
    w.db.down = false;
    assert.equal(await send(), 200);
    assert.equal(w.ledger.balances.get(PLAYER), 125);
  });
});

test('the alert says what happens once the partner stops', async () => {
  const event = { provider: 'offery', transactionId: 'a', kind: 'credit', diamonds: 10 };
  const fire = async (stored) => {
    const rows = [];
    await reportSettlement(event, { ok: false, status: 'db_error', error: 'refused' }, { stored, record: async (items) => rows.push(...items) });
    assert.equal(rows[0].alertname, 'OfferwallSettlementRefused');
    return rows[0].payload;
  };
  const kept = await fire(true);
  assert.equal(kept.stored_state, 'stored_unsettled');
  assert.match(kept.summary, /stored and unsettled.*settles when this player next opens Micro Tasks/);
  assert.match((await fire(false)).summary, /could not be stored/);
});

test('a large reward is held, and the page and the database use the same numbers', async () => {
  assert.equal(HOLD_THRESHOLD_DIAMONDS, 5000);
  assert.equal(HOLD_DAYS, 7);
  assert.deepEqual([0, 4999, 5000, 130080, null, 'x'].map(holdDaysFor), [0, 0, 7, 7, 0, 0]);
  assert.ok(HOLD_SQL.includes(`v_award >= ${HOLD_THRESHOLD_DIAMONDS} AND NOT EXISTS`));
  assert.ok(HOLD_SQL.includes(`v_release_at := now() + interval '${HOLD_DAYS} days'`));

  const w = world();
  assert.equal((await w.receive({ transactionId: 'big', kind: 'credit', diamonds: 5000 })).status, 'held');
  assert.equal(w.ledger.balances.get(PLAYER) || 0, 0);
  assert.equal(w.out.notices.length, 0, 'nobody is told they were paid');
  assert.equal(w.out.activity[0].event, 'credit', 'the task is finished');
  assert.equal(w.out.streaks, 1, 'and the day counts toward the streak');
  assert.equal((await w.receive({ transactionId: 'back', referenceId: 'big', kind: 'reversal' })).diamonds, 0);
  assert.equal(w.ledger.balances.get(PLAYER) || 0, 0);
});

test('due rewards are released for one player on their feed load, and for everyone by the daily sync', async () => {
  const past = '2026-01-01T00:00:00.000Z';
  const held = (user_id, release_at) => ({ user_id, status: 'held', release_at });
  const db = database({
    tables: {
      offerwall_ledger: [held(PLAYER, past), held(PLAYER, past), held(LINKED, past), held(OWNER, '2099-01-01T00:00:00.000Z')],
      micro_task_offers: [{ id: 'offery:7', title: 'Long Game' }],
    },
    rpc: {
      fn_offerwall_release_due_holds: async ({ p_user_id }) => (p_user_id === LINKED
        ? { data: null, error: { message: 'refused' } }
        : { data: { ok: true, released: [{ provider: 'offery', transaction_id: 'big', offer_id: '7', diamonds: 5000 }] }, error: null }),
    },
  });
  const notices = [];
  const reports = [];
  const deps = { notify: async (_db, notice) => { notices.push(notice); throw new Error('push is down'); }, report: async (event, result) => { reports.push([event.userId, result.status]); } };
  await releaseDueHolds(db, { userId: PLAYER }, deps);
  assert.deepEqual(db.calls.map((call) => call.args.p_user_id), [PLAYER]);
  assert.deepEqual(notices, [{ userId: PLAYER, title: 'Long Game', diamonds: 5000, provider: 'offery', transactionId: 'big' }]);

  db.calls.length = 0;
  const everyone = await releaseDueHolds(db, {}, deps);
  assert.deepEqual(db.calls.map((call) => call.args.p_user_id), [PLAYER, LINKED], 'one call a player, none that is not due');
  assert.equal(everyone.failed, 1);
  assert.deepEqual(reports.at(-1), [LINKED, 'db_error'], 'a release that failed is an alert');

  const sync = read('src/lib/offerwall/engine/sync.mjs');
  assert.ok(sync.indexOf('await releaseDueHolds(supabase)') < sync.indexOf('await pullPartners({ env, fetchImpl })'));
});

test('a one-time task pays one person once, and our own failure never stops a player', async () => {
  const finished = (extra = {}) => ({ user_id: LINKED, provider: 'offery', offer_id: '7', event: 'credit', repeatable: false, ...extra });
  const ask = (activity, { profiles = [], linked = { data: [PLAYER, LINKED], error: null }, offerId = 'offery:7' } = {}) => linkedAccountFinished(
    database({ tables: { offerwall_user_activity: activity, profiles }, rpc: { fn_ca_promo_linked_accounts: async () => linked } }),
    { userId: PLAYER, provider: 'offery', offerId },
  );
  assert.equal(await ask([finished()]), true);
  assert.equal(await ask([finished({ offer_id: 'offery:7' })], { offerId: '7' }), true);
  assert.equal(await ask([]), false);
  assert.equal(await ask([finished({ user_id: PLAYER })]), false, 'the player alone is not another account');
  assert.equal(await ask([finished({ user_id: OWNER })]), false, 'an unlinked account is somebody else');
  assert.equal(await ask([finished({ event: 'start' })]), false);
  assert.equal(await ask([finished({ event: 'start', repeatable: true }), finished()]), false);
  assert.equal(await ask([finished(), finished({ event: 'reversal' })]), false);
  for (const profile of [{ id: PLAYER, role: 'admin' }, { id: PLAYER, is_admin: true }, { id: LINKED, role: 'god' }]) {
    assert.equal(await ask([finished()], { profiles: [profile] }), false, 'platform admins are exempt');
  }
  assert.equal(await ask([finished()], { linked: { data: null, error: { message: 'down' } } }), false);

  // The check is on opening a task only. What the partner sent is always settled.
  assert.match(read('pages/api/offerwall/launch.js'), /\blinkedAccountFinished\(supabase,[\s\S]*if \(finishedElsewhere\) \{\s*return res\.status\(403\)/);
  for (const file of ['pages/api/offerwall/[provider].js', 'src/lib/offerwall/postbackInbox.mjs', 'src/lib/offerwall/settle.mjs']) {
    assert.doesNotMatch(read(file), /linkedAccountFinished|fn_ca_promo_linked_accounts/);
  }
});

test('nothing new runs on a clock', () => {
  assert.doesNotMatch(HOLD_SQL, /cron\./);
  assert.doesNotMatch(read('scripts/openclaw-cron-dispatcher.py'), /postback.?inbox|release.?holds/i);
});

test('an offerwall, VIP or Stripe migration never carries table DDL in one message with a live table', () => {
  // On 2026-12-25 production refused this change whole: its functions name the
  // player table, and its indexes were in the same message. The same evening
  // it refused the VIP webhook change for the same reason.
  const dir = new URL('../supabase/migrations/', import.meta.url);
  const live = /(^|[^a-z0-9_$.])(public\s*\.\s*)?(profiles|tables|clubs|club_members|table_seats|tournaments|wallets)([^a-z0-9_$]|$)|smarter_private\s*\./;
  const guarded = /\b(create\s+table|alter\s+table|drop\s+table|create\s+(unique\s+)?index|drop\s+index|create\s+(trigger|policy)|drop\s+(trigger|policy))\b/;
  const files = readdirSync(dir).filter((name) => name >= '20261225183' && (/offerwall|micro_task/.test(name) || (name >= '202612260304' && /vip|stripe/.test(name))));
  assert.ok(files.length >= 6);
  for (const name of files) {
    const code = readFileSync(new URL(name, dir), 'utf8').replace(/--[^\n]*/g, ' ').toLowerCase();
    assert.ok(!(guarded.test(code) && live.test(code)), `${name} mixes table DDL with a live table name`);
  }
});
