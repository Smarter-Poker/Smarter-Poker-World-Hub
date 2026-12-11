/**
 * Security lane X1 (2026-12-11): per-app Supabase secret keys.
 * This app prefers its own named secret key (SUPABASE_SECRET_KEY, sb_secret_)
 * and falls back to the shared legacy service_role key, installed once per
 * process so every existing reader of SUPABASE_SERVICE_ROLE_KEY gets it.
 * Run: node --test __tests__/supabase-secret-key-is-per-app.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { resolveSupabaseSecretKey, installSupabaseSecretKey, isSupabaseSecretKey } = require('../src/lib/supabaseSecretKey.js');

const SECRET = 'sb_secret_unitTestOnly_0123456789abcdef';
const LEGACY = 'eyJunit.legacy.jwt';
const quiet = { error() {} };

test('the app key is preferred over the shared legacy key, and installed under the legacy name', () => {
    const env = { SUPABASE_SECRET_KEY: ` ${SECRET}\n`, SUPABASE_SERVICE_ROLE_KEY: LEGACY };
    assert.deepEqual(resolveSupabaseSecretKey(env), { key: SECRET, source: 'secret' });
    assert.equal(installSupabaseSecretKey(env, quiet), 'secret');
    assert.equal(env.SUPABASE_SERVICE_ROLE_KEY, SECRET);
});

test('without an app key the legacy key is used unchanged', () => {
    const env = { SUPABASE_SERVICE_ROLE_KEY: LEGACY };
    assert.equal(installSupabaseSecretKey(env, quiet), 'legacy');
    assert.equal(env.SUPABASE_SERVICE_ROLE_KEY, LEGACY);
    assert.equal(installSupabaseSecretKey({}, quiet), 'none');
});

test('restricted: a publishable key or a malformed value is refused, never installed', () => {
    for (const bad of ['sb_publishable_abcdefghijklmnopqrstuvwxyz', 'not-a-key', 'sb_secret_short']) {
        const env = { SUPABASE_SECRET_KEY: bad, SUPABASE_SERVICE_ROLE_KEY: LEGACY };
        const errors = [];
        assert.equal(installSupabaseSecretKey(env, { error: m => errors.push(m) }), 'legacy', bad);
        assert.equal(env.SUPABASE_SERVICE_ROLE_KEY, LEGACY, bad);
        assert.equal(errors.length, 1, bad);
        assert.doesNotMatch(errors[0], new RegExp(bad), 'the refused value is never printed');
        assert.equal(isSupabaseSecretKey(bad), false);
    }
});

test('the key is installed at build (next.config.js) and before the first request (instrumentation)', () => {
    const config = readFileSync(new URL('../next.config.js', import.meta.url), 'utf8');
    assert.match(config.slice(0, 600), /require\('\.\/src\/lib\/supabaseSecretKey'\)\.installSupabaseSecretKey\(process\.env\)/);
    const instr = readFileSync(new URL('../src/instrumentation.js', import.meta.url), 'utf8');
    const install = instr.indexOf('installSupabaseSecretKey(process.env)');
    assert.ok(install > -1);
    assert.ok(install < instr.indexOf('checkProductionEnv('), 'installed before the configuration check');
});
