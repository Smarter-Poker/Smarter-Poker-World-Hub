/**
 * The Monday rakeback job answered 500 every week over 1,767 Midway Union rows
 * the owner ruled are never settled (alert 461772), so a real refusal looked
 * exactly the same. Those rows are set aside; everything else still fails.
 *
 * It failed again on 2026-12-28: it asked while the database's own weekly close
 * was still paying the last clubs, and read "skipped" as money left unpaid.
 *
 * Runs the real handler. Needs `node --experimental-vm-modules`.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRouteContext, loadModule } from './helpers/api-route-vm.mjs';

const UNION = 'union-1';
const CLUB = 'club-1';
const ruled = { club_id: UNION, rakeback_amount: 10, period_end: '2026-09-06' };

async function run({ rows, settle = () => ({ success: true }), query = {}, failing = null }) {
  const pending = [...rows];
  const settled = [];
  const db = {
    from(table) {
      const filters = {};
      let countOnly = false;
      const answer = () => {
        if (failing === (countOnly ? 'count' : table)) return { data: null, count: null, error: { message: 'unreadable' } };
        if (table === 'clubs') return { data: [{ id: UNION }], error: null };
        const due = pending.filter(
          (r) =>
            r.period_end < filters.period_end &&
            (!filters.from || r.period_end >= filters.from) &&
            (!filters.clubs || filters.clubs.includes(r.club_id))
        );
        return countOnly ? { count: due.length, error: null } : { data: due, error: null };
      };
      const chain = {
        select(_columns, options) { countOnly = Boolean(options?.head); return chain; },
        eq() { return chain; },
        lt(column, value) { filters[column] = value; return chain; },
        gte(_column, value) { filters.from = value; return chain; },
        in(_column, values) { filters.clubs = values; return chain; },
        order() { return chain; },
        range() { return chain; },
        then(resolve, reject) { return Promise.resolve(answer()).then(resolve, reject); },
      };
      return chain;
    },
    async rpc(name, { p_club_id: clubId }) {
      assert.equal(name, 'settle_club_rakeback');
      settled.push(clubId);
      const data = settle(clubId, pending);
      if (data.success && !data.skipped) {
        const before = pending.length;
        for (let i = pending.length - 1; i >= 0; i -= 1) if (pending[i].club_id === clubId) pending.splice(i, 1);
        data.periods_settled = before - pending.length;
      }
      return { data, error: null };
    },
  };
  const context = createRouteContext({
    process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'http://db.test', SUPABASE_SERVICE_ROLE_KEY: 'test' } },
  });
  const route = await loadModule('pages/api/cron/rakeback-period-settle.js', {
    'supabase-js': { createClient: () => db },
    'cron-auth': { validateCronAuth: () => true },
    cronHealth: { withCronHealth: (_name, handler) => handler },
  }, context);
  const res = {
    setHeader() {},
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await route.namespace.default({ query }, res);
  return { code: res.code, body: res.body, settled };
}

test('only ruled union weeks pending: nothing is due, and the job says how many it left', async () => {
  const { code, body, settled } = await run({ rows: [ruled, ruled] });
  assert.equal(code, 200);
  assert.equal(body.pending_periods, 0);
  assert.equal(body.never_settled_by_ruling, 2);
  assert.deepEqual(settled, []);
});

test('a club beside them is settled, and the ruled weeks do not fail the run', async () => {
  const { code, body, settled } = await run({
    rows: [ruled, { club_id: CLUB, rakeback_amount: 5, period_end: '2026-12-20' }],
  });
  assert.equal(code, 200);
  assert.deepEqual(settled, [CLUB]);
  assert.equal(body.periods_settled, 1);
  assert.equal(body.periods_remaining, 0);
});

test('a dry run does not count the ruled weeks as money owed', async () => {
  const { body } = await run({
    query: { dry: '1' },
    rows: [ruled, { club_id: CLUB, rakeback_amount: 5, period_end: '2026-12-20' }],
  });
  assert.equal(body.estimated_payout, 5);
  assert.equal(body.never_settled_by_ruling, 1);
});

test('what the ruling does not cover still fails: a later union week, an old club week', async () => {
  const refuse = () => ({ success: false, error: 'club_not_found' });
  for (const row of [
    { club_id: UNION, rakeback_amount: 1, period_end: '2026-09-13' },
    { club_id: CLUB, rakeback_amount: 1, period_end: '2026-08-30' },
  ]) {
    const { code, body } = await run({ rows: [ruled, row], settle: refuse });
    assert.equal(code, 500, JSON.stringify(row));
    assert.equal(body.failures.length, 1);
    assert.equal(body.periods_remaining, 1);
  }
});

test('a read that fails is never taken for nothing owed', async () => {
  const rows = [{ club_id: CLUB, rakeback_amount: 5, period_end: '2026-12-20' }];
  for (const failing of ['clubs', 'rakeback_periods', 'count']) {
    assert.equal((await run({ rows, failing })).code, 500, failing);
  }
});

const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
const closeIsRunning = () => ({ success: true, skipped: true, reason: 'already_running' });

test('the week the database is still paying is not a failure', async () => {
  const { code, body } = await run({
    rows: [ruled, { club_id: CLUB, rakeback_amount: 5, period_end: daysAgo(1) }],
    settle: closeIsRunning,
  });
  assert.equal(code, 200);
  assert.equal(body.status, 'weekly_close_running');
  assert.equal(body.left_to_weekly_close, 1);
  assert.equal(body.periods_remaining, 1);
});

test('an older week the close never paid still fails, whatever it answers', async () => {
  const { code, body } = await run({
    rows: [
      { club_id: CLUB, rakeback_amount: 5, period_end: daysAgo(1) },
      { club_id: CLUB, rakeback_amount: 5, period_end: daysAgo(8) },
    ],
    settle: closeIsRunning,
  });
  assert.equal(code, 500);
  assert.equal(body.status, 'incomplete');
});

test('a skip for any other reason, or a refusal, still fails', async () => {
  const rows = [{ club_id: CLUB, rakeback_amount: 5, period_end: daysAgo(1) }];
  for (const settle of [
    () => ({ success: true, skipped: true, reason: 'something_else' }),
    () => ({ success: false, error: 'refused' }),
  ]) {
    assert.equal((await run({ rows, settle })).code, 500);
  }
});

test('periods the close paid while this job ran never hide an older unpaid week', async () => {
  const fresh = { club_id: CLUB, rakeback_amount: 5, period_end: daysAgo(1) };
  const { code, body } = await run({
    rows: [{ club_id: CLUB, rakeback_amount: 5, period_end: daysAgo(8) }, { ...fresh }, { ...fresh }],
    settle: (_clubId, pending) => {
      pending.splice(1);
      return closeIsRunning();
    },
  });
  assert.equal(body.periods_remaining, 1);
  assert.equal(body.left_to_weekly_close, 0);
  assert.equal(code, 500);
});
