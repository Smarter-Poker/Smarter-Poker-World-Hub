// A subscription written with no price takes the owner's price (2026-12-31), on
// production's own trigger function (PostgreSQL 17), and the one stale unpaid
// home game row is put right without losing a receipt kept in features.
//
// Why it broke: the fallback prices, 99 and 399, were older than the owner's.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import net from 'node:net';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { scratchRoot, postgresEnv } from './helpers/postgres-scratch.mjs';

const root = resolve(import.meta.dirname, '..');
const tool = (name) => [process.env.PG17_BINDIR && join(process.env.PG17_BINDIR, name),
  join('/opt/homebrew/opt/postgresql@17/bin', name), join('/usr/lib/postgresql/17/bin', name)].filter(Boolean).find(existsSync);

test('default prices and the stale home game row on PostgreSQL 17', async () => {
  assert.ok(tool('initdb'), 'PostgreSQL 17 is required');
  const dir = mkdtempSync(join(scratchRoot(), 'hg-price-'));
  const port = await new Promise((done, reject) => { const s = net.createServer(); s.once('error', reject); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => done(p)); }); });
  const env = postgresEnv();
  const run = (args, input) => execFileSync(tool('psql'), ['-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-h', '127.0.0.1', '-p', String(port), '-U', 'postgres', ...args], { env, input, encoding: 'utf8', stdio: 'pipe' }).trim();
  const sql = (input) => run([], input);
  const rows = () => JSON.parse(sql(`SELECT jsonb_object_agg(billing_email, to_jsonb(s) - 'updated_at') FROM commander_subscriptions s`));
  const price = (tier, given = 'NULL') => Number(sql(`WITH x AS (INSERT INTO commander_subscriptions(tier,billing_email,monthly_price) VALUES('${tier}','t',${given}) RETURNING monthly_price) SELECT monthly_price FROM x`));
  try {
    execFileSync(tool('initdb'), ['-D', join(dir, 'data'), '-U', 'postgres', '-A', 'trust', '--no-locale', '-E', 'UTF8'], { env, stdio: 'pipe' });
    execFileSync(tool('pg_ctl'), ['-D', join(dir, 'data'), '-w', '-o', `-F -p ${port} -h 127.0.0.1 -k ${dir}`, '-l', join(dir, 'log'), 'start'], { env, stdio: 'pipe' });
    run(['-f', join(root, '__tests__/fixtures/home-game-subscription-defaults-installed.sql')]);
    assert.equal(sql(`SELECT md5(pg_get_functiondef('set_subscription_tier_features()'::regprocedure))`), '54d48096e1cfdfe131e543764cba82cb', 'the production body');
    assert.deepEqual([price('home_game'), price('club')], [99, 399], 'what was wrong');
    sql(`DELETE FROM commander_subscriptions;
      INSERT INTO commander_subscriptions(billing_email,tier,status,monthly_price,stripe_subscription_id,trial_ends_at) VALUES
       ('stale','home_game','trialing',99,NULL,'2026-09-03'),('paying','home_game','trialing',29,'sub_1','2027-01-20'),('left','home_game','canceled',99,NULL,NULL),('club','club','trialing',299,NULL,'2027-01-20');
      UPDATE commander_subscriptions SET features = features || '{"dpa_version":"3","dpa_accepted_at":"2026-08-20","organizer_invite_id":"abc"}'`);
    const was = rows();
    run(['-f', join(root, 'supabase/migrations/20261231061200_home_game_subscription_default_prices.sql')]);
    const now = rows();
    assert.deepEqual(now.stale, { ...was.stale, status: 'active', monthly_price: 0, trial_ends_at: null }, 'only those three change; every receipt is kept');
    for (const other of ['paying', 'left', 'club']) assert.deepEqual(now[other], was[other], other);

    assert.deepEqual(['home_game', 'starter', 'charity', 'professional', 'club', 'enterprise'].map((t) => price(t)), [0, 0, 199, 199, 299, 299]);
    assert.equal(price('club', 249), 249, 'a price that was sent is kept');
    // Nothing else about a plan moved.
    assert.deepEqual(JSON.parse(sql(`SELECT jsonb_agg(DISTINCT jsonb_build_array(tier,max_tables,max_staff,max_sms_per_month)) FROM commander_subscriptions WHERE billing_email='t' AND tier IN ('home_game','charity','club')`)),
      [['charity', 15, 10, 500], ['club', 999, 999, 99999], ['home_game', 5, 3, 100]]);
    assert.throws(() => run(['-f', join(root, 'supabase/migrations/20261231061200_home_game_subscription_default_prices.sql')]), /HOME_GAMES_PREIMAGE_CHANGED/);
  } finally {
    try { execFileSync(tool('pg_ctl'), ['-D', join(dir, 'data'), '-m', 'immediate', 'stop'], { env, stdio: 'pipe' }); } catch { /* never started */ }
    rmSync(dir, { recursive: true, force: true });
  }
});
