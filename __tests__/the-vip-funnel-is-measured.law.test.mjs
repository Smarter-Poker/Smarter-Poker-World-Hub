/**
 * LAW: THE VIP FUNNEL IS MEASURED, AND AN UNMEASURED STAGE IS NEVER A ZERO
 * (2026-12-23, VIP plan improvement 1)
 *
 * Why it did not exist: views of the $1 offer were stored by browser session
 * only, so they could never be joined to who paid; the free week, the $20
 * renewal and the reason a diamond checkout ended each arrived in a table of
 * their own with nothing reading them together. No price or perk could be
 * judged, and a page that filled the gaps with 0 would have judged them wrong.
 *
 * Held here: the offer view is kept once per player per Chicago day, with the
 * player taken from the verified sign-in and nothing else about them; every
 * surface that prints the $1 records it; null survives to the page as Not
 * Measured Yet; percentages are cut, never rounded; the report is service_role
 * only and reads real people through smarter_private.sp_real_humans.
 * The SQL itself is proven in vip-funnel-postgres.test.mjs.
 *
 * Run: node --experimental-vm-modules --test <this file>
 */
import assert from 'node:assert/strict';
import nodeCrypto from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fakeRes, loadRoute, ROOT } from './helpers/route-harness.mjs';
import * as model from '../src/components/horses/vipFunnelModel.js';
import { TABS } from '../src/components/horses/tabRegistry.js';

const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const PLAYER = '30000000-0000-4000-8000-000000000001';
const LIVE = { VERCEL_ENV: 'production', NEXT_PUBLIC_SUPABASE_URL: 'https://db.example', SUPABASE_SERVICE_ROLE_KEY: 'server-key' };

async function sendOfferSeen({ proven = null, bearer = null, tokenUser = null, now = '2026-12-23T18:00:00Z', body = {} } = {}) {
  const rows = [];
  class At extends Date { constructor(...args) { super(...(args.length ? args : [now])); } }
  const route = await loadRoute('pages/api/store/analytics-events.js', {
    imports: {
      'node:crypto': nodeCrypto,
      apiRateLimit: { applyRateLimit: () => true, verifiedAccountId: () => proven },
      privateCommerceResponse: { setPrivateCommerceResponse() {} },
      supabaseServerClient: { createClient: () => ({
        auth: { getUser: async () => (tokenUser ? { data: { user: { id: tokenUser } }, error: null } : { data: null, error: new Error('refused') }) },
        from: (table) => ({ upsert: async (row, options) => { rows.push({ table, row, options }); return { error: null }; } }),
      }) },
    },
    globals: { process: { env: LIVE }, Intl, Date: At },
  });
  const res = fakeRes();
  await (route.default || route)({
    method: 'POST',
    headers: { host: 'smarter.poker', ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) },
    body: {
      eventId: nodeCrypto.randomUUID(), sessionId: nodeCrypto.randomUUID(),
      eventName: 'store_vip_offer_seen', route: 'vip', ...body,
    },
  }, res);
  return { rows, status: res.statusCode };
}

test('an offer view is one row per player per Chicago day, whatever sends it', async () => {
  const first = await sendOfferSeen({ proven: PLAYER });
  const again = await sendOfferSeen({ proven: PLAYER, now: '2026-12-24T05:59:00Z' });
  const nextDay = await sendOfferSeen({ proven: PLAYER, now: '2026-12-24T06:01:00Z' });
  assert.equal(first.status, 202);
  assert.equal(first.rows[0].table, 'marketplace_funnel_events');
  assert.equal(first.rows[0].options.onConflict, 'event_id');
  assert.equal(first.rows[0].options.ignoreDuplicates, true);
  assert.equal(first.rows[0].row.event_id, again.rows[0].row.event_id);
  assert.notEqual(first.rows[0].row.event_id, nextDay.rows[0].row.event_id);
  assert.match(first.rows[0].row.event_id, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);
});

test('it keeps the player id and nothing else about them, and never believes the body', async () => {
  const other = '30000000-0000-4000-8000-000000000002';
  const { rows } = await sendOfferSeen({ proven: PLAYER, body: { properties: { player: other, source: 'menu', email: 'a@b.c' } } });
  const { row } = rows[0];
  assert.deepEqual(JSON.parse(JSON.stringify(row.properties)), { player: PLAYER });
  assert.equal(row.session_id, row.event_id, 'the browsing session is not tied to the player');
  assert.deepEqual(Object.keys(row).sort(), ['event_id', 'event_name', 'properties', 'route', 'session_id']);
});

test('a caller nobody can prove is not recorded; the sign-in service is asked when the key is not at hand', async () => {
  assert.deepEqual(await sendOfferSeen(), { rows: [], status: 401 });
  assert.deepEqual(await sendOfferSeen({ bearer: 'forged' }), { rows: [], status: 401 });
  const asked = await sendOfferSeen({ bearer: 'real', tokenUser: PLAYER });
  assert.equal(asked.rows[0].row.properties.player, PLAYER);
});

test('every World Hub surface that prints the $1 price records it', () => {
  for (const [file, use] of [
    ['src/components/ui/VipSignupMenuRow.jsx', /useVipOfferSeen\(Boolean\(row\) && isOpen && row\.offer\.state === 'intro'\)/],
    ['src/components/vip/VipKit.jsx', /useVipOfferSeen\(enabled && state === 'intro'\)/],
    ['src/components/store/StoreCards.js', /useVipOfferSeen\(intro\)/],
    ['pages/hub/diamond-store.js', /useVipOfferSeen\(vipProduct\?\.plan === 'monthly'/],
  ]) assert.match(read(file), use, file);
});

test('null is Not Measured Yet and zero is 0', () => {
  for (const value of [null, undefined, '', '0']) assert.equal(model.countText(value), 'Not Measured Yet');
  assert.equal(model.countText(0), '0');
  assert.equal(model.countText(1234), '1,234');
});

test('percentages are cut, never rounded', () => {
  assert.equal(model.percentText(4999, 100000), '4.9%');
  assert.equal(model.percentText(29, 100), '29.0%');
  assert.equal(model.percentText(2, 3), '66.6%');
  assert.equal(model.percentText(1, 0), null);
  assert.equal(model.percentText(null, 5), null);
});

test('the target has no verdict before a free week has had its 30 days', () => {
  const early = model.targetView({ target: { percent: 5, days: 30, finished: 4, judged: 0, paid: 0 } });
  assert.deepEqual([early.measured, early.met, early.value], [false, null, 'Not Measured Yet']);
  assert.equal(model.targetView({ target: { percent: 5, days: 30, judged: 100, paid: 5 } }).met, true);
  const miss = model.targetView({ target: { percent: 5, days: 30, judged: 1000, paid: 49 } });
  assert.deepEqual([miss.met, miss.value], [false, '4.9%']);
});

test('a week prints as its own dates on any machine', () => {
  assert.equal(model.weekText('2026-12-28'), 'Dec 28 To Jan 3, 2027');
  assert.equal(model.weekText(null), 'No Seat Yet');
});

test('the console route is staff only, reads one function and never echoes the database', async () => {
  const load = async (answer) => {
    const calls = [];
    let captured;
    const { ApiError } = await import('../src/lib/horses/apiEnvelope.js');
    await loadRoute('pages/api/horses/vip-funnel.js', {
      imports: {
        operatorRoute: { withOperatorRoute: (spec, handle) => { captured = { spec, handle }; return handle; } },
        permissions: await import('../src/lib/horses/permissions.js'),
        apiEnvelope: { ApiError },
      },
    });
    const run = () => captured.handle({ requestId: 'r', db: { rpc: async (...args) => { calls.push(args); return answer; } } });
    return { spec: captured.spec, calls, run };
  };
  const good = await load({ data: { weeks: [], total: { trial_started: null } }, error: null });
  assert.equal((await good.run()).report.total.trial_started, null);
  assert.deepEqual(good.calls, [['fn_vip_funnel_report']]);
  assert.equal(good.spec.permission, 'money.read');
  assert.deepEqual([...good.spec.methods], ['GET']);
  const bad = await load({ data: null, error: { message: 'relation "vip_trials" does not exist' } });
  await assert.rejects(bad.run, (error) => error.status === 503 && !/relation/.test(error.message));
  assert.equal(TABS.find((tab) => tab.id === 'vip-funnel').permission, 'money.read');
});

test('the report function is service_role only and counts through the real people list', () => {
  const path = ['__tests__/fixtures', 'supabase/migrations'].flatMap((dir) => readdirSync(join(ROOT, dir)).map((name) => `${dir}/${name}`))
    .find((name) => /\/\d{14}_vip_funnel_report\.sql$/.test(name));
  const sql = read(path);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.fn_vip_funnel_report\(\) FROM PUBLIC, anon, authenticated;/);
  assert.match(sql, /SELECT h\.id FROM smarter_private\.sp_real_humans h/);
  const body = sql.slice(sql.indexOf('AS $function$'), sql.indexOf('$function$;'));
  assert.doesNotMatch(body, /\b(INSERT INTO|UPDATE|DELETE FROM|username|email|phone)\b/);
});

test('the page has no yellow or gold, and the operator shell paints no plate behind its text', () => {
  const css = read('src/components/horses/VipFunnel.module.css');
  assert.doesNotMatch(css, /gold|yellow|--warn|#ffd|#fbbf|#f59e|#eab3/i);
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /\.[\w-]*(card|panel)/i);
});
