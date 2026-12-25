/**
 * A signed Facebook data deletion request, from Meta's form post to an erased
 * account, on a real PostgreSQL (2026-12-25).
 *
 * The real route, bundled as it is, with the real client library and the real
 * signature check, in front of the production function bodies. Only two things
 * are stand-ins: the HTTP layer of Supabase (helpers/supabase-gateway.mjs) and
 * the app secret, which is made up here. The account is a throwaway.
 *
 * FB_DELETION_DATABASE_URL runs the same cases on another database, such as a
 * restored copy of the whole production schema with every trigger. Never
 * production: it is refused unless the address is local.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { build } from 'esbuild';
import pg from 'pg';
import { postgresEnv } from './helpers/postgres-scratch.mjs';
import { startSupabaseGateway } from './helpers/supabase-gateway.mjs';
import { createMetaSignedRequest } from '../src/lib/meta/signedRequest.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const SECRET = randomBytes(16).toString('hex');
const BIN = [process.env.PG17_BINDIR, '/opt/homebrew/opt/postgresql@17/bin', '/usr/lib/postgresql/17/bin'].filter(Boolean).find((d) => existsSync(join(d, 'initdb')));
const SCRATCH = process.env.FB_DELETION_POSTGRES_ROOT;
const GIVEN = process.env.FB_DELETION_DATABASE_URL;

async function database(t) {
  if (GIVEN) {
    assert.ok(['127.0.0.1', 'localhost'].includes(new URL(GIVEN).hostname), 'only a local copy');
    const db = new pg.Client({ connectionString: GIVEN });
    await db.connect(); t.after(() => db.end());
    return db;
  }
  const root = mkdtempSync(join(SCRATCH, 'fb-'));
  const run = (tool, ...args) => execFileSync(join(BIN, tool), args, { env: postgresEnv(), stdio: 'pipe' });
  run('initdb', '-A', 'trust', '-U', 'postgres', '-D', join(root, 'd'));
  run('pg_ctl', '-D', join(root, 'd'), '-w', '-l', join(root, 'log'), '-o', `-c listen_addresses='' -k ${root}`, 'start');
  const db = new pg.Client({ host: root, user: 'postgres', database: 'postgres' });
  await db.connect();
  t.after(async () => { await db.end(); run('pg_ctl', '-D', join(root, 'd'), '-m', 'immediate', 'stop'); rmSync(root, { recursive: true, force: true }); });
  await db.query(readFileSync(join(ROOT, '__tests__/fixtures/close-account-production.sql'), 'utf8'));
  return db;
}

/** The route as it ships, loaded once with nothing in it replaced. */
async function theRoute() {
  const { outputFiles } = await build({
    entryPoints: [join(ROOT, 'pages/api/auth/facebook-data-deletion.js')], bundle: true, write: false, platform: 'node', format: 'cjs', logLevel: 'silent',
    loader: { '.js': 'jsx' }, external: ['next', 'next/*'],
    alias: { '@smarter-poker/commander-shared/lib': join(ROOT, 'vendor/commander-shared/src/lib') },
  });
  const module = { exports: {} };
  new Function('module', 'exports', 'require', outputFiles[0].text)(module, module.exports, createRequire(import.meta.url));
  return module.exports.default;
}

async function send(route, { method = 'POST', body, query = {} }) {
  const out = { headers: {} };
  const res = { setHeader(k, v) { out.headers[k.toLowerCase()] = v; }, getHeader: (k) => out.headers[k.toLowerCase()], status(s) { out.status = s; return res; }, json(b) { out.body = b; return res; }, end() { return res; } };
  await route({ method, body, query, headers: { 'x-forwarded-for': `10.0.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` }, socket: { remoteAddress: '10.0.0.1' }, url: '/api/auth/facebook-data-deletion' }, res);
  return out;
}

test('a signed request from Meta closes the throwaway account it names, and nothing else', async (t) => {
  if (!GIVEN && (!BIN || !SCRATCH)) {
    if (process.env.CI === 'true') throw new Error('PostgreSQL 17 and FB_DELETION_POSTGRES_ROOT are required in CI');
    t.skip('PostgreSQL 17 and FB_DELETION_POSTGRES_ROOT are required');
    return;
  }
  const db = await database(t);
  const calls = []; const storage = { avatars: [], 'social-media': [] };
  const gateway = await startSupabaseGateway({ db, storage, calls });
  t.after(() => gateway.close());
  const before = { ...process.env };
  Object.assign(process.env, { FACEBOOK_APP_SECRET: SECRET, NEXT_PUBLIC_SUPABASE_URL: gateway.url, SUPABASE_URL: gateway.url, SUPABASE_SERVICE_ROLE_KEY: 'scratch', SUPABASE_SECRET_KEY: 'scratch' });
  t.after(() => { for (const k of Object.keys(process.env)) if (!(k in before)) delete process.env[k]; Object.assign(process.env, before); });
  const route = await theRoute();

  const one = async (sql, ...v) => (await db.query(sql, v)).rows[0];
  const person = async (extra = []) => {
    const id = randomUUID(); const fb = String(10 ** 15 + Math.floor(Math.random() * 10 ** 14)); const tag = id.slice(0, 8);
    await db.query(`INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES ($1, $2, '{"full_name":"Throwaway Person"}')`, [id, `${tag}@throwaway.invalid`]);
    for (const [provider, pid] of [['facebook', fb], ...extra]) {
      await db.query(`INSERT INTO auth.identities (id, user_id, provider, provider_id, identity_data, created_at) VALUES (gen_random_uuid(), $1, $2, $3, jsonb_build_object('sub', $3::text), now())`, [id, provider, pid]);
    }
    await db.query(`INSERT INTO public.profiles (id, username, full_name, email) VALUES ($1, $2, 'Throwaway Person', $3) ON CONFLICT (id) DO UPDATE SET full_name = excluded.full_name, email = excluded.email`, [id, `throwaway_${tag}`, `${tag}@throwaway.invalid`]);
    storage.avatars.push(`${id}/oauth-facebook.jpg`, `${id}/avatar.png`);
    storage['social-media'].push(`avatars/${id}/me.jpg`);
    return { id, fb };
  };
  const ask = (fb, secret = SECRET) => ({ body: `signed_request=${encodeURIComponent(createMetaSignedRequest({ user_id: fb, issued_at: Math.floor(Date.now() / 1000) }, secret))}` });
  const profile = (id) => one('SELECT status, username, full_name, email FROM public.profiles WHERE id = $1', id);
  const request = (code) => one('SELECT * FROM public.meta_compliance_callbacks WHERE confirmation_code = $1', code);

  const ann = await person(); const bob = await person();

  await t.test('a request Meta did not sign reaches nothing', async () => {
    for (const bad of [ask(ann.fb, 'somebody-else'), { body: '' }, { body: 'signed_request=a.b' }]) assert.equal((await send(route, bad)).status, 400);
    assert.deepEqual(calls, [], 'not one call left the route');
  });

  await t.test('a signed one closes that account, all of it', async () => {
    const answer = await send(route, ask(ann.fb));
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    const code = answer.body.confirmation_code;
    assert.equal(answer.body.url, `https://smarter.poker/data-deletion?code=${code}`);
    const row = await request(code);
    assert.deepEqual([row.status, row.matched_user_id, row.detail.closure_deferred], ['completed', ann.id, undefined], JSON.stringify(row.detail));

    const closed = await profile(ann.id);
    assert.deepEqual([closed.status, closed.full_name, closed.email], ['deleted', null, null]);
    assert.match(closed.username, /^deleted-/);
    const login = await one('SELECT email, deleted_at, (SELECT count(*)::int FROM auth.identities WHERE user_id = $1) AS identities FROM auth.users WHERE id = $1', ann.id);
    assert.ok(login.deleted_at && !login.email.includes('@') && login.identities === 0);
    assert.equal((await one('SELECT status FROM public.gdpr_deletion_requests WHERE user_id = $1', ann.id)).status, 'completed');
    assert.equal((await one("SELECT count(*)::int n FROM public.pa_data_lifecycle_receipts WHERE user_id = $1 AND scope = 'all'", ann.id)).n, 1);
    assert.equal(Object.values(storage).flat().some((name) => name.includes(ann.id)), false, 'every picture is gone');

    const status = await send(route, { method: 'GET', query: { code } });
    assert.deepEqual(Object.keys(status.body).sort(), ['completed_at', 'confirmation_code', 'found', 'requested_at', 'status']);
    assert.equal(status.body.status, 'completed');
  });

  await t.test('nobody else is touched', async () => {
    assert.equal((await profile(bob.id)).full_name, 'Throwaway Person');
    assert.equal((await one('SELECT deleted_at FROM auth.users WHERE id = $1', bob.id)).deleted_at, null);
    assert.equal(Object.values(storage).flat().filter((name) => name.includes(bob.id)).length, 3);
  });

  await t.test('sent again, it finds nobody and says so', async () => {
    const row = await request((await send(route, ask(ann.fb))).body.confirmation_code);
    assert.deepEqual([row.status, row.matched_user_id], ['no_account_found', null]);
  });

  await t.test('an account with another way in waits for a person, and an alert is written', async () => {
    const cat = await person([['email', `${randomUUID()}@throwaway.invalid`]]);
    const row = await request((await send(route, ask(cat.fb))).body.confirmation_code);
    assert.deepEqual([row.status, row.detail.closure_deferred], ['queued', 'other_sign_in_methods']);
    assert.equal((await profile(cat.id)).full_name, 'Throwaway Person');
    const alert = await one("SELECT status, payload FROM public.operational_alert_events WHERE alertname = 'DataDeletionNeedsAPerson' AND payload->>'confirmation_code' = $1", row.confirmation_code);
    assert.equal(alert.status, 'firing');
    assert.equal(JSON.stringify(alert.payload).includes(cat.id) || JSON.stringify(alert.payload).includes(cat.fb), false, 'the alert names the request, never the person');
  });

  await t.test('a request that cannot be written down closes nothing', async () => {
    const eve = await person();
    await db.query('REVOKE INSERT ON public.meta_compliance_callbacks FROM service_role');
    try { assert.equal((await send(route, ask(eve.fb))).status, 503); } finally { await db.query('GRANT INSERT ON public.meta_compliance_callbacks TO service_role'); }
    assert.equal((await profile(eve.id)).full_name, 'Throwaway Person');
    assert.equal(storage.avatars.includes(`${eve.id}/oauth-facebook.jpg`), true);
  });

  await t.test('a running membership waits for a person too', async () => {
    const dee = await person();
    await db.query("INSERT INTO public.vip_subscriptions (id, user_id, status, stripe_subscription_id) VALUES (gen_random_uuid(), $1, 'active', $2)", [dee.id, `sub_${dee.id}`]);
    const row = await request((await send(route, ask(dee.fb))).body.confirmation_code);
    assert.deepEqual([row.status, row.detail.closure_deferred], ['queued', 'paid_membership_running']);
  });
});

test('the PostgreSQL gate runs this', () => {
  assert.ok(/FB_DELETION_POSTGRES_ROOT: [\s\S]{0,200}facebook-data-deletion-postgres\.test\.mjs/.test(readFileSync(join(ROOT, '.github/workflows/build-safety-gate.yml'), 'utf8')));
});
