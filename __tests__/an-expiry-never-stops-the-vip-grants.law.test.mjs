/**
 * RETIRING OLD DIAMONDS NEVER STOPS NEW ONES BEING PAID (2026-12-31, alert 466546).
 *
 * /api/cron/vip-stipend retired every overdue Lifetime lot in one database call,
 * before it paid anybody, and answered 500 when that call failed. On the first
 * day lots came due there were 55. The call passed the database's 8 second limit,
 * was undone whole, and the run ended there. The same would have happened every
 * day after, with January's grants behind it.
 *
 * This runs the real handler against a database that, like production, cancels a
 * call that retires too many members and keeps nothing it did.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

/** What one call can retire inside 8 seconds, with room to spare: 55 did not fit. */
const FITS = 25;

function job({ due, lifetime = ['ann', 'bob'], refuse = null, msPerCall = 0 }) {
  const source = readFileSync(new URL('../pages/api/cron/vip-stipend.js', import.meta.url), 'utf8')
    .replace(/^import [\s\S]*?from\s+['"][^'"]+['"];\s*$/gm, '')
    .replace(/export const config\s*=/, 'const config =')
    .replace(/export default withCronHealth\(/, 'globalThis.__wrapped = withCronHealth(');
  const state = { due, granted: [], retired: 0, calls: 0, clock: Date.parse('2027-01-01T11:20:00Z') };
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [state.clock])); }
    static now() { return state.clock; }
  }
  const rows = { vip_subscriptions: [], diamond_transactions: [], lifetime_vip_diamond_lots: [], profiles: lifetime.map((id) => ({ id })) };
  const supabase = {
    from(table) {
      const query = new Proxy({}, {
        get: (_target, key) => key === 'then'
          ? (resolve) => resolve({ data: rows[table], error: null })
          : () => query,
      });
      return query;
    },
    async rpc(fn, args) {
      if (fn === 'grant_lifetime_vip_monthly_diamonds') {
        state.granted.push(args.p_user_id);
        return { data: { success: true, duplicate: false, amount: 2000 }, error: null };
      }
      assert.equal(fn, 'expire_lifetime_vip_diamond_lots');
      state.calls += 1;
      state.clock += msPerCall;
      if (refuse) return { data: null, error: { message: refuse } };
      const users = Math.min(args.p_limit, state.due);
      if (users > FITS) return { data: null, error: { message: 'canceling statement due to statement timeout' } };
      state.due -= users;
      state.retired += users;
      return { data: { success: true, users, expired: users * 2000 }, error: null };
    },
  };
  const context = {
    console: { log() {}, warn() {}, error() {} }, Intl, Date: Clock,
    process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://example.invalid', SUPABASE_SERVICE_ROLE_KEY: 'svc', STRIPE_SECRET_KEY: 'sk_test_isolated' } },
    createClient: () => supabase,
    validateCronAuth: () => true,
    withCronHealth: (_name, fn) => fn,
    redriveOwedVipRenewalChips: async () => ({ stillOwed: 0, failed: 0 }),
    Stripe: class {},
    ensureStripeWebhookEvents: async () => ({ ok: true, status: 'enabled', changed: false }),
  };
  vm.runInNewContext(source, context, { filename: 'vip-stipend.js' });
  return async () => {
    const res = { status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
    await context.__wrapped({ method: 'POST', query: {} }, res);
    return { res, state };
  };
}

test('the 55 lots that stopped the run are all retired, and every member is paid', async () => {
  const { res, state } = await job({ due: 55 })();
  assert.equal(res.code, 200, res.body.error);
  assert.deepEqual(state.granted, ['ann', 'bob']);
  assert.equal(state.due, 0);
  assert.equal(res.body.stats.expiredUsers, 55);
  assert.equal(res.body.stats.expiredDiamonds, 110_000);
});

test('a retirement the database refuses still pays every member, and the run says why it failed', async () => {
  const { res, state } = await job({ due: 55, refuse: 'canceling statement due to statement timeout' })();
  assert.deepEqual(state.granted, ['ann', 'bob']);
  assert.equal(res.body.stats.lifetimeAwarded, 2);
  assert.equal(res.code, 500, 'lots left standing are never a quiet success');
  assert.match(res.cronFailureReason, /Lifetime Diamonds were not all retired: canceling statement/);
  assert.equal(state.calls, 1, 'a refused call is not repeated');
});

test('more lots than one run has time for: what it retired is kept, and it says some are left', async () => {
  const { res, state } = await job({ due: 900, msPerCall: 2_000 })();
  assert.deepEqual(state.granted, ['ann', 'bob']);
  assert.ok(state.retired > 100, `retired ${state.retired}`);
  assert.equal(state.retired + state.due, 900);
  assert.equal(res.code, 500);
  assert.match(res.cronFailureReason, /more lots are due/);
  assert.equal(res.body.stats.truncated, true);
});

test('nothing due is one call and a good run', async () => {
  const { res, state } = await job({ due: 0 })();
  assert.equal(res.code, 200);
  assert.equal(state.calls, 1);
});
