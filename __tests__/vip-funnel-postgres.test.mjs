/**
 * fn_vip_funnel_report on a real PostgreSQL: who is counted, which week they
 * belong to, and when a stage is NULL (not measured yet) and not zero.
 *
 * Skips without PostgreSQL tools or as root (initdb refuses root).
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { makeScratchDir, postgresEnv } from './helpers/postgres-scratch.mjs';

const ROOT = resolve(import.meta.dirname, '..');
// Held in fixtures until production records it; it moves to supabase/migrations
// with its entry in supabase/history/installed-after-baseline.json.
const file = ['__tests__/fixtures', 'supabase/migrations']
  .flatMap((dir) => readdirSync(join(ROOT, dir)).map((name) => `${dir}/${name}`))
  .find((path) => /\/\d{14}_vip_funnel_report\.sql$/.test(path));
const bin = [process.env.PG17_BINDIR, '/usr/lib/postgresql/17/bin', '/usr/lib/postgresql/16/bin',
  '/opt/homebrew/opt/postgresql@17/bin', '/usr/local/opt/postgresql@17/bin']
  .find((dir) => dir && existsSync(join(dir, 'initdb')));
const skip = !bin ? 'PostgreSQL tools are not installed' : process.getuid?.() === 0 ? 'initdb refuses root' : false;

const id = (n) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

test('the VIP funnel report', { skip }, async (t) => {
  const dir = makeScratchDir('vipf-');
  const env = postgresEnv();
  const data = join(dir, 'd');
  const port = String(56000 + (process.pid % 8000));
  const psql = (sql) => execFileSync(join(bin, 'psql'),
    ['-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-h', dir, '-p', port, '-U', 'postgres', '-d', 'postgres'],
    { env, input: sql, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
  const report = () => JSON.parse(psql('SET ROLE service_role; SELECT public.fn_vip_funnel_report();').split('\n').at(-1));
  try {
    execFileSync(join(bin, 'initdb'), ['-D', data, '-U', 'postgres', '-A', 'trust', '--no-locale', '-E', 'UTF8'], { env, stdio: 'ignore' });
    execFileSync(join(bin, 'pg_ctl'), ['-D', data, '-o', `-k ${dir} -p ${port} -c listen_addresses=''`, '-w', 'start'], { env, stdio: 'ignore' });
    psql(readFileSync(join(ROOT, '__tests__/fixtures/vip-funnel-schema.sql'), 'utf8'));
    psql(readFileSync(join(ROOT, file), 'utf8'));

    await t.test('an empty platform has no total and no weeks, and does not fail', () => {
      const empty = report();
      assert.equal(empty.total, null);
      assert.deepEqual(empty.weeks, []);
    });

    await t.test('only service_role may run it', () => {
      for (const role of ['anon', 'authenticated']) {
        assert.throws(() => psql(`SET ROLE ${role}; SELECT public.fn_vip_funnel_report();`), /permission denied/);
      }
    });

    // Before the free week, the offer record, the first renewal and the first
    // recorded reason: production as it is today.
    psql(`
      INSERT INTO profiles SELECT ('10000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, n = 90, n = 91 FROM generate_series(1, 99) n;
      INSERT INTO vip_signup_promo_awards VALUES
        ('${id(1)}', 'sub_1', 'in_1', 100, now() - interval '3 days', NULL),
        ('${id(2)}', 'sub_2', 'in_2', 100, now() - interval '3 days', NULL),
        ('${id(3)}', 'sub_3', 'in_3', 100, now() - interval '3 days', now()),
        ('${id(90)}', 'sub_90', 'in_90', 100, now() - interval '3 days', NULL),
        ('${id(91)}', 'sub_91', 'in_91', 100, now() - interval '3 days', NULL);
      INSERT INTO vip_subscriptions VALUES ('${id(1)}', 'active', false, NULL, NULL), ('${id(2)}', 'active', true, NULL, 'unspecified');
      -- Player 1: the tournament seat is the first. Sunday 23:30 in Chicago is Monday in UTC.
      INSERT INTO table_seats VALUES ('${id(1)}', '2026-12-16 12:00Z');
      INSERT INTO cash_player_session VALUES ('${id(1)}', '2026-12-15 12:00Z');
      INSERT INTO tournament_players VALUES ('${id(1)}', '2026-12-14 05:30Z', gen_random_uuid()), ('${id(1)}', '2026-11-01 12:00Z', NULL);
      INSERT INTO diamond_purchases VALUES
        ('${id(1)}', 'completed', '{}'), ('${id(1)}', 'refunded', '{}'), ('${id(4)}', 'failed', '{}'),
        ('${id(4)}', 'pending', '{}'), ('${id(90)}', 'completed', '{}');
      INSERT INTO vip_feature_usage_monthly VALUES ('${id(5)}', 'rabbit_hunt', '2026-12', 3), ('${id(90)}', 'rabbit_hunt', '2026-12', 3);
    `);
    await t.test('a stage nothing records is NULL, never 0', () => {
      const { total, context, target } = report();
      for (const key of ['trial_started', 'used_feature', 'saw_offer', 'renewed', 'renewal_failed']) assert.equal(total[key], null, key);
      for (const key of ['abandoned', 'declined', 'our_error']) assert.equal(total.checkouts[key], null, key);
      assert.equal(target.judged, 0);
      assert.equal(context.used_feature_any_vip, 1);
      assert.equal(context.offer_measured_since, null);
    });
    await t.test('real people only, and a refunded $1 is not a paid $1', () => {
      const { total, context } = report();
      assert.equal(total.paid_intro, 2);
      assert.equal(context.paid_intro_reversed, 1);
      assert.equal(context.real_people, 97);
      assert.deepEqual([total.cancelled, total.cancel_reasons], [1, { unspecified: 1 }]);
      assert.deepEqual([total.checkouts.opened, total.checkouts.completed, total.checkouts.unrecorded, total.checkouts.still_open], [4, 2, 1, 1]);
    });
    await t.test('the week is the Chicago week of the earliest real seat', () => {
      const { weeks } = report();
      assert.deepEqual(weeks.map((row) => row.week), ['2026-12-07', null]);
      assert.equal(weeks[0].paid_intro, 1);
      assert.equal(weeks[1].paid_intro, 1);
    });

    // Everything measured: Club Arena's free week table, the offer record, a
    // first month that has ended, and recorded reasons.
    psql(`
      CREATE TABLE vip_trials (user_id uuid PRIMARY KEY, started_at timestamptz, ends_at timestamptz, recorded_at timestamptz);
      -- 10 paid in time, 11 paid too late, 12 never, 13 finished yesterday, 14 running, 90 a horse.
      INSERT INTO vip_trials SELECT ('10000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, s, s + interval '168 hours', now() FROM (VALUES
        (10, now() - interval '80 days'), (11, now() - interval '80 days'), (12, now() - interval '80 days'),
        (13, now() - interval '8 days'), (14, now() - interval '1 day'), (90, now() - interval '80 days')) v(n, s);
      INSERT INTO vip_feature_usage_monthly VALUES ('${id(10)}', 'rabbit_hunt', 'trial', 1), ('${id(12)}', 'rabbit_hunt', '2026-12', 9);
      INSERT INTO throw_usage VALUES ('${id(13)}', now() - interval '7 days'), ('${id(12)}', now() - interval '2 days');
      INSERT INTO marketplace_funnel_events VALUES
        (gen_random_uuid(), 'store_vip_offer_seen', '{"player":"${id(10)}"}'), (gen_random_uuid(), 'store_vip_offer_seen', '{"player":"${id(10)}"}'),
        (gen_random_uuid(), 'store_vip_offer_seen', '{"player":"${id(90)}"}'), (gen_random_uuid(), 'store_vip_offer_seen', '{"player":"not a player"}'),
        (gen_random_uuid(), 'store_vip_signup_row_viewed', '{"player":"${id(12)}"}');
      INSERT INTO vip_signup_promo_awards VALUES
        ('${id(10)}', 'sub_10', 'in_10', 100, now() - interval '70 days', NULL),
        ('${id(11)}', 'sub_11', 'in_11', 100, now() - interval '35 days', NULL),
        ('${id(20)}', 'sub_20', 'in_20', 100, now() - interval '40 days', NULL),
        ('${id(21)}', 'sub_21', 'in_21', 100, now() - interval '40 days', NULL),
        ('${id(22)}', 'sub_22', 'in_22', 100, now() - interval '40 days', NULL);
      INSERT INTO vip_paid_invoice_terms VALUES ('in_11', '${id(11)}', 'signup', now() + interval '5 days');
      INSERT INTO vip_renewal_promo_awards VALUES
        ('in_10b', '${id(10)}', 2000, now(), NULL), ('in_10c', '${id(10)}', 2000, now(), NULL), ('in_20b', '${id(20)}', 2000, now(), now());
      INSERT INTO vip_subscriptions VALUES
        ('${id(10)}', 'active', false, NULL, NULL), ('${id(11)}', 'active', false, NULL, NULL),
        ('${id(20)}', 'past_due', false, NULL, NULL),
        ('${id(21)}', 'canceled', false, now() - interval '1 day', NULL),
        ('${id(22)}', 'canceled', false, now() - interval '30 days', 'too_expensive');
      INSERT INTO diamond_purchases VALUES
        ('${id(4)}', 'failed', '{"failure":{"category":"abandoned"}}'), ('${id(4)}', 'failed', '{"failure":{"category":"declined"}}'),
        ('${id(4)}', 'failed', '{"failure":{"category":"our_error"}}'), ('${id(4)}', 'failed', '{"failure":{"category":"something"}}'),
        ('${id(4)}', 'completed', '{"failure":{"category":"declined"}}');
    `);
    await t.test('each free week stage counts a person once', () => {
      const { total } = report();
      assert.equal(total.trial_started, 5);
      assert.equal(total.used_feature, 2, 'the trial count and a throw inside the week; not a VIP month, not a later throw');
      assert.equal(total.saw_offer, 1);
      assert.equal(total.paid_intro, 7);
    });
    await t.test('renewed, failed and cancelled are three different people', () => {
      const { total } = report();
      assert.equal(total.renewal_due, 4, 'the invoice names when player 11 is due, and it has not come');
      assert.equal(total.renewed, 1);
      assert.equal(total.renewal_failed, 2, 'past due, and closed by Stripe after the month ended');
      assert.equal(total.cancelled, 2);
      assert.deepEqual(total.cancel_reasons, { unspecified: 1, too_expensive: 1 });
    });
    await t.test('the 5 percent target is judged only on weeks that had their full 30 days', () => {
      assert.deepEqual(report().target, { percent: 5, days: 30, finished: 4, judged: 3, paid: 1 });
    });
    await t.test('a checkout has one outcome, and a completed one is not also declined', () => {
      const { checkouts } = report().total;
      assert.deepEqual(checkouts, { opened: 9, completed: 3, still_open: 1, abandoned: 1, declined: 1, our_error: 1, unrecorded: 2 });
    });
    await t.test('the weeks add up to the total', () => {
      const { total, weeks } = report();
      for (const key of ['trial_started', 'used_feature', 'saw_offer', 'paid_intro', 'renewed', 'renewal_failed', 'cancelled']) {
        assert.equal(weeks.reduce((sum, row) => sum + row[key], 0), total[key], key);
      }
      for (const key of Object.keys(total.checkouts)) {
        assert.equal(weeks.reduce((sum, row) => sum + row.checkouts[key], 0), total.checkouts[key], key);
      }
    });
    await t.test('a second install refuses instead of replacing', () => {
      assert.throws(() => psql(readFileSync(join(ROOT, file), 'utf8')), /already exists/);
    });
  } finally {
    try { execFileSync(join(bin, 'pg_ctl'), ['-D', data, '-m', 'immediate', 'stop'], { env, stdio: 'ignore' }); } catch { /* never started */ }
    rmSync(dir, { recursive: true, force: true });
  }
});
