/**
 * The $1 first month is open to every member who never subscribed by Card,
 * whatever VIP term is already running (Dan, 2026-12-17), and no reversal
 * takes back a month a live Card subscription paid for.
 *
 * WHY IT BROKE: 20261127074620 opened Card checkout only to a term it could
 * prove FREE. A member running a Diamond-paid or gifted term, who had never
 * subscribed, was still refused 'vip_entitlement_active'. The question is
 * "has this account already subscribed?", not "was this time free?". The rule
 * also lived twice (SQL and a JavaScript copy for the displays).
 *
 * Two layers:
 *   1. Text contracts on the migration and the display route (always run).
 *   2. The migration executed on PostgreSQL over the exact production bodies
 *      (checkout claim/admit, projection, gift redeem/reverse, test-funding
 *      void, the gift-provenance trigger). Skips without PostgreSQL tools or
 *      as root (initdb refuses root); CI runs it.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { makeScratchDir, postgresEnv } from './helpers/postgres-scratch.mjs';

const repoRoot = resolve(import.meta.dirname, '..');
const read = (path) => readFileSync(join(repoRoot, path), 'utf8');
const md5 = (text) => createHash('md5').update(text).digest('hex');

const MIGRATION_FILE = readdirSync(join(repoRoot, 'supabase/migrations'))
  .find((name) => /^\d{14}_vip_card_signup_open_to_every_member_never_subscribed\.sql$/.test(name));
const migration = read(`supabase/migrations/${MIGRATION_FILE}`);
const commit = migration.indexOf('\nCOMMIT;');
const forward = migration.slice(0, commit + '\nCOMMIT;'.length);
const rollback = migration.slice(commit + '\nCOMMIT;'.length)
  .split('\n').map((line) => line.replace(/^-- ?/, '')).join('\n');

const REPLACED = [
  ['claim_vip_subscription_checkout', 'public.claim_vip_subscription_checkout(uuid,text,text,integer)'],
  ['admit_vip_subscription_checkout', 'public.admit_vip_subscription_checkout(uuid,text,text,text,text)'],
  ['reverse_vip_gift_atomic', 'public.reverse_vip_gift_atomic(uuid,integer,text,text)'],
  ['fn_ca_void_test_funded_vip_purchase', 'public.fn_ca_void_test_funded_vip_purchase(text,text,text,text)'],
];

/** One CREATE ... FUNCTION statement, header to closing `$function$;`. */
function statement(sql, name) {
  const match = new RegExp(`CREATE (?:OR REPLACE )?FUNCTION public\\.${name}\\(`).exec(sql);
  assert.ok(match, `${name} is defined`);
  const end = sql.indexOf('$function$;', match.index);
  assert.ok(end > match.index, `${name} has a body`);
  return sql.slice(match.index, end + '$function$;'.length);
}
const body = (sql, name) => {
  const text = statement(sql, name);
  return text.slice(text.indexOf('AS $function$') + 'AS $function$'.length, text.length - '$function$;'.length);
};

/** A function body from an installed migration (any dollar tag). */
function migrationStatement(path, name) {
  const sql = read(path);
  const matches = [...sql.matchAll(new RegExp(`CREATE (?:OR REPLACE )?FUNCTION public\\.${name}\\s*\\(`, 'g'))];
  const match = matches[matches.length - 1];
  assert.ok(match, `${path} defines ${name}`);
  const asAt = sql.indexOf('AS ', match.index);
  const tag = /AS\s+(\$[a-z_]*\$)/.exec(sql.slice(asAt))[1];
  const start = sql.indexOf(tag, asAt) + tag.length;
  const end = sql.indexOf(tag, start);
  return { text: `${sql.slice(match.index, end + tag.length)};`, body: sql.slice(start, end) };
}

// The production bodies these supporting functions run (md5(prosrc), read
// 2026-12-18). If a later migration changes one, update the path and hash.
const SUPPORT = [
  ['supabase/migrations/20261127171926_vip_failed_renewal_revokes_card_vip.sql', 'apply_vip_subscription_projection', '5f05480a017b18a6bee59e3c0a20f2fc'],
  ['supabase/migrations/20261017002000_vip_friend_gifts.sql', 'clear_stale_vip_gift_provenance', '99d80919e4ad43d10a1fca5db1a43c49'],
  ['supabase/migrations/20261017003200_vip_gift_redemption_binding.sql', 'redeem_vip_gift_atomic', 'c552f32924bd89c5667ce2590fb72e22'],
];

// ---------------------------------------------------------------------------
// Text contracts
// ---------------------------------------------------------------------------

test('the migration is one transaction that changes functions only', () => {
  assert.ok(MIGRATION_FILE, 'the migration file exists');
  assert.equal(forward.match(/^BEGIN;$/gm)?.length, 1);
  // Row writes exist only inside the replaced function bodies, never at top level.
  const outside = REPLACED.reduce((text, [name]) => text.replace(statement(forward, name), ''), forward)
    .split('\n').filter((line) => !line.trimStart().startsWith('--')).join('\n');
  for (const forbidden of [
    /\bCREATE\s+(?:UNIQUE\s+)?INDEX\b/i, /\bALTER\s+TABLE\b/i, /\bCREATE\s+TABLE\b/i, /\bDROP\s+/i,
    /\bINSERT\s+INTO\b/i, /\bDELETE\s+FROM\b/i, /\bUPDATE\s+public\./i,
  ]) {
    assert.doesNotMatch(outside, forbidden, `no ${forbidden} outside a replaced function`);
  }
});

test('each replaced body is the installed body with only the named hunks changed', () => {
  const hunks = {
    claim_vip_subscription_checkout: ['vip_running_term_blocks_card_checkout(p_user_id) IS NOT FALSE'],
    admit_vip_subscription_checkout: ['vip_running_term_blocks_card_checkout(p_user_id) IS NOT FALSE', "AND v_prior_subscription.tier = 'lifetime'\n    )"],
    reverse_vip_gift_atomic: ['public.vip_live_card_term(g.recipient_id)', 'v_card_wins'],
    fn_ca_void_test_funded_vip_purchase: ['public.vip_live_card_term(v_req.user_id)', 'vip_expires_at = COALESCE(v_card_end, v_now)'],
  };
  for (const [name, sig] of REPLACED) {
    const before = statement(rollback, name);
    const after = statement(forward, name);
    // Pinned: the pre-flight names the md5 of the exact installed definition.
    assert.ok(forward.includes(`md5(pg_get_functiondef('${sig}'::regprocedure))\n     IS DISTINCT FROM '${md5(`${before.slice(0, -1)}\n`)}'`), `${name}: installed definition is pinned`);
    // Post-apply proves the installed result.
    assert.ok(forward.includes(`IS DISTINCT FROM '${md5(body(forward, name))}'`), `${name}: new body is asserted`);
    for (const needle of hunks[name]) assert.ok(after.includes(needle), `${name}: ${needle}`);
    // Same header (grants, SECURITY DEFINER and search_path ride on the header).
    assert.equal(after.slice(0, after.indexOf('AS $function$')), before.slice(0, before.indexOf('AS $function$')), `${name}: header unchanged`);
    // Lines removed are only the ones the hunks replace.
    const removed = before.split('\n').filter((line) => !after.split('\n').includes(line));
    assert.ok(removed.length <= 14, `${name}: ${removed.length} lines removed`);
  }
  assert.doesNotMatch(body(forward, 'claim_vip_subscription_checkout'), /vip_running_term_is_complimentary/);
  assert.doesNotMatch(body(forward, 'admit_vip_subscription_checkout'), /vip_running_term_is_complimentary/);
  // The admit Card-row overlap test (live statuses) is untouched.
  assert.ok(body(forward, 'admit_vip_subscription_checkout').includes("'active', 'trialing', 'past_due', 'unpaid', 'incomplete', 'paused'"));
});

test('the rule is one SQL function, service-only, failing closed, and the displays call it', () => {
  const rule = body(forward, 'vip_running_term_blocks_card_checkout');
  assert.match(rule, /^\s*SELECT COALESCE\(\(/);
  assert.match(rule, /\), true\)\s*$/, 'NULL user or missing profile refuses');
  assert.ok(rule.includes("profile.vip_tier IS NOT DISTINCT FROM 'lifetime'"));
  assert.ok(rule.includes("left(subscription.stripe_subscription_id, 8) <> 'diamond_'"));
  assert.doesNotMatch(rule, /\b(?:INSERT|UPDATE|DELETE)\b/);
  assert.doesNotMatch(rule, /is_horse/, 'horses and humans get the same rule');
  for (const fn of ['vip_running_term_blocks_card_checkout', 'vip_live_card_term']) {
    assert.match(forward, new RegExp(`REVOKE ALL ON FUNCTION public\\.${fn}\\(uuid\\)\\s+FROM PUBLIC, anon, authenticated;`));
    assert.match(forward, new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${fn}\\(uuid\\)\\s+TO service_role;`));
  }
  // No JavaScript copy of the rule: the display asks the database.
  const eligibility = read('src/lib/store/vipIntroEligibility.js');
  assert.match(eligibility, /rpc\('vip_running_term_blocks_card_checkout', \{ p_user_id: userId \}\)/);
  assert.doesNotMatch(eligibility, /vip_tier === 'lifetime'/, 'the lifetime arm lives in SQL only');
  assert.match(eligibility, /rpc\('vip_running_term_is_complimentary', \{ p_user_id: userId \}\)/);
  const status = read('pages/api/store/vip-membership-status.js');
  assert.match(status, /readVipRunningTermIsComplimentary\(getSupabase\(\), user\.id\)/, 'a free month is labelled by its own record');
});

test('the rollback restores the exact installed definitions', () => {
  for (const [name] of REPLACED) {
    assert.match(rollback, new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\(`));
  }
  assert.match(rollback, /DROP FUNCTION IF EXISTS public\.vip_running_term_blocks_card_checkout\(uuid\);/);
  assert.match(rollback, /DROP FUNCTION IF EXISTS public\.vip_live_card_term\(uuid\);/);
});

test('the supporting bodies are the ones production runs', () => {
  for (const [path, name, hash] of SUPPORT) {
    assert.equal(md5(migrationStatement(path, name).body), hash, `${name} in ${path}`);
  }
});

// ---------------------------------------------------------------------------
// Executed on PostgreSQL
// ---------------------------------------------------------------------------

function pgTool(name) {
  return [
    process.env.PG_BINDIR && join(process.env.PG_BINDIR, name),
    process.env.PG17_BINDIR && join(process.env.PG17_BINDIR, name),
    join('/opt/homebrew/opt/postgresql@17/bin', name),
    join('/usr/local/opt/postgresql@17/bin', name),
    join('/usr/lib/postgresql/17/bin', name),
  ].filter(Boolean).find(existsSync);
}

const fixtureSql = String.raw`
DO $roles$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'supabase_admin') THEN CREATE ROLE supabase_admin NOLOGIN; END IF;
END
$roles$;
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  is_vip boolean NOT NULL DEFAULT false,
  vip_tier text,
  vip_expires_at timestamptz,
  vip_gift_id uuid,
  vip_lifetime_card_purchase_id uuid,
  lifetime_vip_since timestamptz,
  stripe_customer_id text,
  diamonds bigint NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.vip_subscription_checkout_claims (
  user_id uuid PRIMARY KEY, request_id text NOT NULL, intent_hash text NOT NULL,
  state text NOT NULL CHECK (state IN ('initializing', 'open', 'admitting')),
  session_id text, session_url text, expires_at timestamptz NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.vip_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid UNIQUE, stripe_subscription_id text UNIQUE,
  stripe_customer_id text, plan text, tier text, status text, price_usd numeric,
  current_period_start timestamptz, current_period_end timestamptz, cancel_at_period_end boolean DEFAULT false,
  canceled_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.vip_diamond_purchase_requests (
  reference_id text PRIMARY KEY, user_id uuid NOT NULL, request_hash text NOT NULL, response jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.diamond_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, type text, transaction_type text,
  issuance_class text, counterparty text, amount bigint NOT NULL DEFAULT 0, reference_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.vip_gifts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), sender_id uuid, recipient_id uuid, plan text,
  method text NOT NULL DEFAULT 'card', amount integer NOT NULL DEFAULT 2000,
  status text NOT NULL DEFAULT 'available', refunded_amount integer NOT NULL DEFAULT 0,
  dispute_id text, dispute_status text, previous_entitlement jsonb, granted_entitlement jsonb,
  redeemed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.vip_lifetime_purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, status text NOT NULL DEFAULT 'pending',
  completed_at timestamptz, entitlement_acquired_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.ca_test_funded_spend_voids (
  reference_id text PRIMARY KEY, op_id text UNIQUE NOT NULL, user_id uuid NOT NULL, spend_transaction_id uuid,
  amount integer, recognized_to text, reclassified_as text, funding_mint_ids uuid[], funding_mint_refs text[],
  funding_mint_total integer, entitlement_before jsonb, entitlement_after jsonb, operator text, reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE FUNCTION public.marketplace_phase7_vip_acquisition_mutex_version()
RETURNS text LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN
    obj_description(to_regprocedure('public.claim_vip_subscription_checkout(uuid,text,text,integer)'), 'pg_proc')
      = 'marketplace_phase7_vip_acquisition_mutex:v1'
    AND obj_description(to_regprocedure('public.admit_vip_subscription_checkout(uuid,text,text,text,text)'), 'pg_proc')
      = 'marketplace_phase7_vip_acquisition_mutex:v1'
    AND strpos(pg_get_functiondef(to_regprocedure('public.claim_vip_subscription_checkout(uuid,text,text,integer)')), 'vip_entitlement_active') > 0
    AND strpos(pg_get_functiondef(to_regprocedure('public.admit_vip_subscription_checkout(uuid,text,text,text,text)')), 'SET state = ''admitting''') > 0
  THEN 'marketplace_phase7_vip_acquisition_mutex:v1' END
$$;
`;

const HASH = 'b'.repeat(64);
const DAY = 86_400_000;
const near = (actual, expectedMs, label) =>
  assert.ok(Math.abs(new Date(actual).getTime() - expectedMs) < 120_000, `${label}: ${actual}`);

test('on PostgreSQL: every never-subscribed member may take the $1 month, and no reversal takes a paid month back', async (t) => {
  const initdb = pgTool('initdb');
  const pgCtl = pgTool('pg_ctl');
  if (!initdb || !pgCtl) { t.skip('PostgreSQL 17 server tools are not installed'); return; }
  if (typeof process.getuid === 'function' && process.getuid() === 0) { t.skip('initdb refuses to run as root'); return; }
  const { Client } = createRequire(import.meta.url)('pg');
  const root = makeScratchDir('vipany-');
  const data = join(root, 'd');
  let started = false;
  let client;
  const clients = [];
  try {
    execFileSync(initdb, ['-D', data, '-U', 'postgres', '--no-locale', '--encoding=UTF8', '-A', 'trust'], { stdio: 'ignore' });
    execFileSync(pgCtl, ['-D', data, '-w', '-o', `-c listen_addresses='' -c unix_socket_directories='${root}' -c fsync=off -c timezone=UTC`, '-l', join(root, 'log'), 'start'], { stdio: 'ignore', env: postgresEnv() });
    started = true;
    const connect = async () => {
      const c = new Client({ host: root, user: 'postgres', database: 'postgres' });
      await c.connect();
      clients.push(c);
      return c;
    };
    client = await connect();
    await client.query(fixtureSql);

    // The exact production bodies: the four this migration edits (its own
    // rollback section), then the projection, redemption and gift trigger.
    for (const [name] of REPLACED) await client.query(statement(rollback, name));
    for (const [path, name] of SUPPORT) await client.query(migrationStatement(path, name).text);
    await client.query(`
      CREATE TRIGGER clear_stale_vip_gift_provenance BEFORE INSERT OR UPDATE OF is_vip, vip_tier, vip_expires_at, vip_gift_id
        ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.clear_stale_vip_gift_provenance();
      CREATE FUNCTION public.vip_running_term_is_complimentary(uuid) RETURNS boolean LANGUAGE sql STABLE AS 'SELECT false';
      COMMENT ON FUNCTION public.claim_vip_subscription_checkout(uuid,text,text,integer) IS 'marketplace_phase7_vip_acquisition_mutex:v1';
      COMMENT ON FUNCTION public.admit_vip_subscription_checkout(uuid,text,text,text,text) IS 'marketplace_phase7_vip_acquisition_mutex:v1';
    `);
    for (const [name] of REPLACED) {
      await client.query(`REVOKE ALL ON FUNCTION public.${name} FROM PUBLIC, anon, authenticated; GRANT EXECUTE ON FUNCTION public.${name} TO service_role;`);
    }

    let serial = 0;
    const member = async (fields = {}) => {
      const columns = Object.keys(fields);
      const sql = columns.length
        ? `INSERT INTO public.profiles(${columns.join(',')}) VALUES (${columns.map((_, i) => `$${i + 1}`).join(',')}) RETURNING id`
        : 'INSERT INTO public.profiles DEFAULT VALUES RETURNING id';
      return (await client.query(sql, Object.values(fields))).rows[0].id;
    };
    const at = (days) => new Date(Date.now() + days * DAY).toISOString();
    const claim = async (userId, c = client) => {
      const request = `req-${++serial}`;
      const { rows } = await c.query('SELECT public.claim_vip_subscription_checkout($1, $2, $3, 300) AS r', [userId, request, HASH]);
      return { ...rows[0].r, request };
    };
    const admit = async (userId, request) => {
      const subscriptionId = `sub_${++serial}`;
      const { rows } = await client.query('SELECT public.admit_vip_subscription_checkout($1, $2, $3, $4, NULL) AS r', [userId, subscriptionId, request, HASH]);
      return { ...rows[0].r, subscriptionId };
    };
    const project = async (userId, admission, request, status, periodEndDays) => (await client.query(
      `SELECT public.apply_vip_subscription_projection($1, $2, 'cus_test', $3, $4, 'monthly', $5, 1.00,
         now() - interval '1 minute', $6, false, $7) AS r`,
      [userId, admission.subscriptionId, request, HASH, status, at(periodEndDays), status === 'canceled' ? new Date().toISOString() : null]
    )).rows[0].r;
    const subscribe = async (userId, periodEndDays = 30) => {
      const claimed = await claim(userId);
      assert.deepEqual([claimed.claimed, claimed.state], [true, 'initializing'], 'claim');
      const admitted = await admit(userId, claimed.request);
      assert.deepEqual([admitted.success, admitted.state], [true, 'admitted'], 'admit');
      assert.equal((await project(userId, admitted, claimed.request, 'active', periodEndDays)).state, 'projected');
      await client.query('DELETE FROM public.vip_subscription_checkout_claims WHERE user_id = $1', [userId]);
      return { admitted, request: claimed.request };
    };
    const profile = async (userId) => (await client.query(
      'SELECT is_vip, vip_tier, vip_expires_at, vip_gift_id FROM public.profiles WHERE id = $1', [userId]
    )).rows[0];
    const rule = async (userId) => (await client.query('SELECT public.vip_running_term_blocks_card_checkout($1) AS b', [userId])).rows[0].b;
    const giftTo = async (userId, plan = 'monthly') => {
      const { rows: [gift] } = await client.query("INSERT INTO public.vip_gifts(recipient_id, plan) VALUES ($1, $2) RETURNING id", [userId, plan]);
      const { rows: [r] } = await client.query('SELECT public.redeem_vip_gift_atomic($1, $2) AS r', [userId, gift.id]);
      assert.equal(r.r.success, true, 'gift redeemed');
      return gift.id;
    };
    const diamondTerm = async (fields, endDays, { synthetic = false } = {}) => {
      const id = await member({ is_vip: true, vip_tier: 'monthly', vip_expires_at: at(endDays), ...fields });
      await client.query("INSERT INTO public.diamond_transactions(user_id, type, transaction_type, amount, reference_id) VALUES ($1, 'vip_membership', 'vip_membership', -2000, $2)", [id, `vip-${id}`]);
      if (synthetic) {
        await client.query("INSERT INTO public.vip_subscriptions(user_id, stripe_subscription_id, tier, status, current_period_end) VALUES ($1, $2, 'monthly', 'active', $3)", [id, `diamond_${id}`, at(endDays)]);
      }
      return id;
    };

    // BEFORE the migration: the defect. A Diamond-paid member who never subscribed is refused.
    const before = await diamondTerm({}, 20);
    assert.equal((await claim(before)).state, 'vip_entitlement_active');

    await client.query(forward);
    await assert.rejects(client.query(forward), /changed since it was read|already exists/, 'never applied twice');
    await client.query('ROLLBACK');

    // Service-only, and the marker survived.
    const { rows: [grants] } = await client.query(`
      SELECT public.marketplace_phase7_vip_acquisition_mutex_version() AS marker,
             has_function_privilege('anon', 'public.vip_running_term_blocks_card_checkout(uuid)', 'EXECUTE') AS anon_rule,
             has_function_privilege('authenticated', 'public.vip_live_card_term(uuid)', 'EXECUTE') AS auth_live,
             has_function_privilege('authenticated', 'public.reverse_vip_gift_atomic(uuid,integer,text,text)', 'EXECUTE') AS auth_reverse
    `);
    assert.deepEqual(grants, { marker: 'marketplace_phase7_vip_acquisition_mutex:v1', anon_rule: false, auth_live: false, auth_reverse: false });

    // The rule fails closed.
    assert.equal(await rule(null), true);
    assert.equal(await rule('00000000-0000-4000-8000-000000000000'), true);

    // ALLOWED: every member who never subscribed, whatever term runs.
    const allowed = {
      'no term': await member(),
      'free phone month': await member({ is_vip: true, vip_expires_at: at(29) }),
      'Diamond-paid term': await diamondTerm({}, 20),
      'Diamond-paid yearly term': await diamondTerm({ vip_tier: 'yearly' }, 300),
      'legacy Diamond row (diamond_)': await diamondTerm({}, 20, { synthetic: true }),
      'unknown provenance, long term': await member({ is_vip: true, vip_tier: 'yearly', vip_expires_at: at(200) }),
      'lapsed old Card row? no: expired term with no row': await member({ is_vip: false, vip_tier: 'monthly', vip_expires_at: at(-3) }),
    };
    for (const [label, id] of Object.entries(allowed)) {
      assert.equal(await rule(id), false, `${label}: rule`);
      const c = await claim(id);
      assert.deepEqual([c.claimed, c.state], [true, 'initializing'], `${label}: claim`);
      const a = await admit(id, c.request);
      assert.deepEqual([a.success, a.state], [true, 'admitted'], `${label}: admit`);
    }

    // BLOCKED, exactly as before.
    const blocked = {
      'Lifetime, no date': await member({ is_vip: true, vip_tier: 'lifetime' }),
      'Lifetime, sentinel date': await member({ is_vip: true, vip_tier: 'lifetime', vip_expires_at: '2099-12-31T00:00:00Z' }),
      'once-Lifetime provenance': await member({ is_vip: true, vip_tier: 'monthly', vip_expires_at: at(20), lifetime_vip_since: at(-100) }),
      'Lifetime card provenance': await member({ is_vip: true, vip_tier: 'monthly', vip_expires_at: at(20), vip_lifetime_card_purchase_id: '22222222-2222-4222-8222-222222222222' }),
    };
    const settled = await member({ is_vip: true, vip_tier: 'monthly', vip_expires_at: at(20) });
    await client.query("INSERT INTO public.vip_lifetime_purchases(user_id, status, completed_at) VALUES ($1, 'refunded', now())", [settled]);
    blocked['settled Lifetime purchase'] = settled;
    for (const [label, status] of [['active Card subscription', 'active'], ['canceled Card subscription', 'canceled'], ['in-app subscription', 'active']]) {
      const id = await member({ is_vip: true, vip_tier: 'monthly', vip_expires_at: at(20) });
      const ref = label.startsWith('in-app') ? `iap:${id}` : `sub_old_${id}`;
      await client.query("INSERT INTO public.vip_subscriptions(user_id, stripe_subscription_id, tier, status, current_period_end) VALUES ($1, $2, 'monthly', $3, $4)", [id, ref, status, at(status === 'active' ? 20 : -40)]);
      blocked[label] = id;
    }
    for (const [label, id] of Object.entries(blocked)) {
      assert.equal(await rule(id), true, `${label}: rule`);
      const c = await claim(id);
      assert.deepEqual([c.claimed, c.state], [false, 'vip_entitlement_active'], `${label}: claim`);
      const a = await admit(id, `adm-${++serial}`);
      assert.deepEqual([a.success, a.state], [false, 'vip_entitlement_active'], `${label}: admit`);
    }
    // A Diamond Lifetime row still refuses at admission.
    const diamondLifetime = await member({ is_vip: true, vip_tier: 'monthly', vip_expires_at: at(20) });
    await client.query("INSERT INTO public.vip_subscriptions(user_id, stripe_subscription_id, tier, status, current_period_end) VALUES ($1, $2, 'lifetime', 'active', NULL)", [diamondLifetime, `diamond_lt_${diamondLifetime}`]);
    assert.equal((await admit(diamondLifetime, `adm-${++serial}`)).state, 'vip_entitlement_active');

    // ONE CHECKOUT AT A TIME: two concurrent claims admit one.
    const racer = await diamondTerm({}, 20);
    // Two connections, each its own transaction, at the same instant: the
    // profile row lock serializes them and the loser sees the winner's claim.
    const [c1, c2] = [await connect(), await connect()];
    const [r1, r2] = await Promise.all([claim(racer, c1), claim(racer, c2)]);
    assert.deepEqual([r1.claimed, r2.claimed].sort(), [false, true]);
    assert.equal([r1, r2].find((r) => !r.claimed).state, 'conflict');

    // THE TIME: nothing added, nothing lost.
    const shortDiamond = await diamondTerm({}, 20);
    await subscribe(shortDiamond, 30);
    let row = await profile(shortDiamond);
    near(row.vip_expires_at, Date.now() + 30 * DAY, 'Diamond term shorter: VIP runs to the paid period end, not added on top');
    assert.equal(await rule(shortDiamond), true, 'now a subscriber: a second Card checkout is refused');

    const longDiamond = await diamondTerm({ vip_tier: 'yearly' }, 200, { synthetic: true });
    await subscribe(longDiamond, 30);
    row = await profile(longDiamond);
    near(row.vip_expires_at, Date.now() + 200 * DAY, 'Diamond term longer: the prepaid end is kept');
    assert.equal(row.vip_tier, 'yearly');
    assert.equal((await client.query('SELECT count(*)::int n, min(stripe_subscription_id) s FROM public.vip_subscriptions WHERE user_id = $1', [longDiamond])).rows[0].n, 1, 'one subscription row per member');

    // GIFT, card month outlasts the gift: the dates change, the gift marker
    // clears, and a later gift refund cannot touch the paid month.
    const giftShort = await member();
    const giftA = await giftTo(giftShort);
    assert.equal(await rule(giftShort), false, 'a gifted term never subscribed');
    const subA = await subscribe(giftShort, 40);
    row = await profile(giftShort);
    assert.equal(row.vip_gift_id, null);
    await client.query("SELECT public.reverse_vip_gift_atomic($1, 2000, NULL, NULL)", [giftA]);
    row = await profile(giftShort);
    assert.equal(row.is_vip, true);
    near(row.vip_expires_at, Date.now() + 40 * DAY, 'gift refunded after the card took over: paid month kept');

    // GIFT, gift outlasts the card month: the dates do not change, the marker
    // stays, and a refund floors at the live Card period instead of erasing it.
    const giftLong = await member();
    const giftB = await giftTo(giftLong, 'yearly');
    await subscribe(giftLong, 30);
    row = await profile(giftLong);
    assert.equal(row.vip_gift_id, giftB, 'the gift still explains the date');
    await client.query("SELECT public.reverse_vip_gift_atomic($1, 2000, NULL, NULL)", [giftB]);
    row = await profile(giftLong);
    assert.equal(row.is_vip, true, 'never non-VIP while the card is paid');
    assert.equal(row.vip_tier, 'monthly');
    near(row.vip_expires_at, Date.now() + 30 * DAY, 'restored to the paid period, not the pre-gift nothing');
    assert.equal(row.vip_gift_id, null);
    // A dispute on the same gift changes nothing further.
    await client.query("SELECT public.reverse_vip_gift_atomic($1, 2000, 'lost', 'dp_1')", [giftB]);
    near((await profile(giftLong)).vip_expires_at, Date.now() + 30 * DAY, 'dispute after refund: paid month kept');

    // GIFT, no Card subscription: exactly the old reversal.
    const giftOnly = await member({ is_vip: true, vip_expires_at: at(10) });
    const giftC = await giftTo(giftOnly);
    await client.query("SELECT public.reverse_vip_gift_atomic($1, 2000, NULL, NULL)", [giftC]);
    row = await profile(giftOnly);
    assert.equal(row.is_vip, true);
    near(row.vip_expires_at, Date.now() + 10 * DAY, 'no card: the pre-gift term comes back unchanged');
    const giftNothing = await member();
    const giftD = await giftTo(giftNothing);
    await client.query("SELECT public.reverse_vip_gift_atomic($1, 2000, NULL, NULL)", [giftD]);
    row = await profile(giftNothing);
    assert.deepEqual([row.is_vip, row.vip_tier, row.vip_expires_at], [false, null, null], 'no card, nothing before: nothing after');

    // TEST-FUNDING VOID over a Card month.
    const voidCase = async (withCard) => {
      const id = await member();
      const expires = at(200);
      await client.query("UPDATE public.profiles SET is_vip = true, vip_tier = 'yearly', vip_expires_at = $2 WHERE id = $1", [id, expires]);
      await client.query("INSERT INTO public.diamond_transactions(user_id, transaction_type, issuance_class, amount, created_at) VALUES ($1, 'mint', 'admin', 20000, now() - interval '1 hour')", [id]);
      await client.query("INSERT INTO public.diamond_transactions(user_id, transaction_type, type, amount, reference_id) VALUES ($1, 'vip_membership', 'vip_membership', -20000, $2)", [id, `ref-${id}`]);
      const { rows: [{ exp }] } = await client.query('SELECT vip_expires_at AS exp FROM public.profiles WHERE id = $1', [id]);
      await client.query("INSERT INTO public.vip_diamond_purchase_requests(reference_id, user_id, request_hash, response) VALUES ($1, $2, $3, jsonb_build_object('tier', 'yearly', 'expires_at', $4::timestamptz))", [`ref-${id}`, id, HASH, exp]);
      if (withCard) await subscribe(id, 30);
      const { rows: [{ r }] } = await client.query("SELECT public.fn_ca_void_test_funded_vip_purchase($1, 'qa', 'voiding a purchase paid for with admin test funding', $2) AS r", [`ref-${id}`, `op-${id}`]);
      assert.equal(r.ok, true, JSON.stringify(r));
      return profile(id);
    };
    row = await voidCase(true);
    assert.equal(row.is_vip, true, 'void over a live card month keeps VIP');
    near(row.vip_expires_at, Date.now() + 30 * DAY, 'void floors at the paid period');
    row = await voidCase(false);
    assert.equal(row.is_vip, false, 'no card: the void ends VIP exactly as before');
    near(row.vip_expires_at, Date.now(), 'no card: ends now');

    // A failed renewal still revokes only the Card month and keeps prepaid time.
    const renewal = await diamondTerm({ vip_tier: 'yearly' }, 200);
    const sub = await subscribe(renewal, 30);
    await client.query("SELECT public.apply_vip_subscription_projection($1, $2, 'cus_test', $3, $4, 'monthly', 'past_due', 20, now(), $5, false, NULL)", [renewal, sub.admitted.subscriptionId, sub.request, HASH, at(60)]);
    row = await profile(renewal);
    assert.equal(row.is_vip, true);
    near(row.vip_expires_at, Date.now() + 200 * DAY, 'failed renewal: the prepaid Diamond year survives');
  } finally {
    for (const c of clients) await c.end().catch(() => {});
    if (started) {
      try { execFileSync(pgCtl, ['-D', data, '-m', 'immediate', 'stop'], { stdio: 'ignore' }); } catch { /* already down */ }
    }
    rmSync(root, { recursive: true, force: true });
  }
});

test('checkout claim and admit call the one rule, and no later migration drops it', () => {
  const migrations = readdirSync(join(repoRoot, 'supabase/migrations')).filter((n) => /^\d{14}_.*\.sql$/.test(n)).sort();
  assert.ok(migrations.length > 100, 'the migrations directory was found');
  const installing = migrations.filter((n) => n.endsWith('_vip_card_signup_open_to_every_member_never_subscribed.sql'));
  assert.equal(installing.length, 1, 'the rule has one installing migration');
  const sql = read(`supabase/migrations/${installing[0]}`);
  const forward = sql.slice(0, sql.indexOf('\nCOMMIT;'));
  for (const fn of ['claim_vip_subscription_checkout', 'admit_vip_subscription_checkout']) {
    const at = forward.indexOf(`CREATE OR REPLACE FUNCTION public.${fn}(`);
    assert.ok(at > 0, `${fn} is replaced`);
    const fnBody = forward.slice(at, forward.indexOf('$function$;', at));
    assert.ok(fnBody.includes('public.vip_running_term_blocks_card_checkout(p_user_id) IS NOT FALSE'), `${fn} calls the rule`);
  }
  // Any later migration that redefines checkout must keep calling it.
  for (const name of migrations.filter((n) => n.slice(0, 14) > installing[0].slice(0, 14))) {
    const later = (read(`supabase/migrations/${name}`)).replace(/--[^\n]*/g, '');
    for (const fn of ['claim_vip_subscription_checkout', 'admit_vip_subscription_checkout']) {
      const at = later.search(new RegExp(`FUNCTION\\s+public\\.${fn}\\(`, 'i'));
      if (at < 0) continue;
      assert.ok(later.slice(at, later.indexOf('$function$;', at)).includes('vip_running_term_blocks_card_checkout'),
        `${name} redefines ${fn} without the shared rule`);
    }
  }
});
