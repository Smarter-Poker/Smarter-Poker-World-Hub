/**
 * __tests__/vercel-build-tests-isolated-from-prod-env.law.test.mjs
 *
 * Permanent law guard for incident 6de109c1-684f-4985-a929-84a93cc663fe
 * (`VercelDeploymentFailed`, 2026-12-06).
 *
 * Root cause of incident 6de109c1:
 *   Vercel Production injects all production environment variables
 *   (REDDIT_CAPI_TOKEN, NEXT_PUBLIC_REDDIT_PIXEL_ID, META_CAPI_TOKEN,
 *   NEXT_PUBLIC_META_PIXEL_ID, STRIPE_SECRET_KEY, SUPABASE_SERVICE_ROLE_KEY,
 *   etc.) into `process.env` when running `npm run build:vercel`. GitHub PR CI
 *   does not carry those production env vars, so unit tests asserting default
 *   unset behavior passed 100% of PR checks and crashed production builds
 *   (`dpl_EhmH6k5R1eYaxtaQ5vcQj7Wh5H5Q`, `dpl_5F1bptpZKgeJ63gYsmCvzDrLkqY8`).
 *
 * What this law enforces permanently:
 *   1. Every pre-build unit test segment in `package.json` `scripts["build:vercel"]`
 *      runs through `NODE_ENV=test node scripts/run-build-tests-clean-env.mjs -- ...`
 *      while `next build` itself stays outside the clean-env wrapper.
 *   2. `scripts/run-build-tests-clean-env.mjs` strips all production/Vercel/
 *      third-party secrets and `NEXT_PUBLIC_*` config vars via strict allowlist,
 *      forces `NODE_ENV=test`, preserves essential OS/toolchain vars, and
 *      propagates non-zero child exit codes fail-closed.
 *   3. Both `meta-pixel-and-capi.test.mjs` and `reddit-pixel-and-capi.test.mjs`
 *      pass even when invoked directly with poisoned production pixel/CAPI env vars.
 *   4. `scripts/run-build-tests-clean-env.mjs` survives `.vercelignore` and this
 *      law test is wired into `__tests__/_test-guards-exist.test.mjs`.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { buildCleanTestEnv } from '../scripts/run-build-tests-clean-env.mjs';
import { createVercelIgnoreMatcher } from '../scripts/ci/check-vercelignore-parity.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WRAPPER = path.join(ROOT, 'scripts/run-build-tests-clean-env.mjs');

const POISONED_PROD_ENV = {
  VERCEL: '1',
  VERCEL_ENV: 'production',
  VERCEL_URL: 'hub-vanguard-prod.vercel.app',
  NEXT_PUBLIC_SITE_URL: 'https://smarter.poker',
  NEXT_PUBLIC_REDDIT_PIXEL_ID: 't2_poison_prod',
  REDDIT_PIXEL_ID: 't2_poison_server',
  REDDIT_CAPI_TOKEN: 'poison_reddit_token',
  REDDIT_CAPI_TEST_ID: 't2_poison_test',
  NEXT_PUBLIC_META_PIXEL_ID: '9999999999',
  META_PIXEL_ID: '8888888888',
  META_CAPI_TOKEN: 'poison_meta_token',
  META_CAPI_TEST_EVENT_CODE: 'TEST99999',
  STRIPE_SECRET_KEY: 'sk_live_poison',
  STRIPE_WEBHOOK_SECRET: 'whsec_poison',
  PRINTFUL_API_KEY: 'poison_printful',
  RESEND_API_KEY: 're_poison',
  NEXT_PUBLIC_SUPABASE_URL: 'https://poison.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'poison_service_role',
  CRON_SECRET: 'poison_cron_secret',
  TRAINING_GRADING_RECEIPT_SECRET: 'poison_receipt_secret',
  UNKNOWN_FUTURE_VENDOR_SECRET: 'poison_future_secret',
};

test('every pre-build unit test in scripts["build:vercel"] runs through run-build-tests-clean-env.mjs', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const buildVercel = pkg.scripts?.['build:vercel'] ?? '';
  const segments = buildVercel.split('&&').map((s) => s.trim()).filter(Boolean);
  assert.ok(segments.length > 0, 'package.json must define scripts["build:vercel"]');

  const testSegments = segments.filter(
    (s) => /\bnpm run test:/.test(s) || /\bnode\b[^&]*\s--test\b/.test(s) || /^NODE_ENV=test\b/.test(s),
  );
  assert.ok(testSegments.length >= 4, `Expected >=4 pre-build test segments, got ${testSegments.length}`);

  const unwrapped = testSegments.filter(
    (seg) => !/^NODE_ENV=test\s+node\s+scripts\/run-build-tests-clean-env\.mjs\s+--\s+/.test(seg),
  );
  assert.deepEqual(
    unwrapped,
    [],
    'Every pre-build test segment in scripts["build:vercel"] must run via ' +
      '`NODE_ENV=test node scripts/run-build-tests-clean-env.mjs -- ...` so Vercel production env vars ' +
      'cannot leak into unit tests (incident 6de109c1):\n' +
      unwrapped.map((s) => `  - ${s}`).join('\n'),
  );

  // `next build` must NOT be wrapped in clean-env (it needs NEXT_PUBLIC_* production vars).
  const nextBuildSeg = segments.find((s) => /\bnext build\b/.test(s));
  assert.ok(nextBuildSeg, 'build:vercel must invoke next build');
  assert.doesNotMatch(
    nextBuildSeg,
    /run-build-tests-clean-env\.mjs/,
    'next build itself must receive production build env vars, never run-build-tests-clean-env.mjs',
  );
});

test('buildCleanTestEnv strips every poisoned production/secret env var while preserving toolchain vars', () => {
  const cleaned = buildCleanTestEnv({
    PATH: '/usr/bin:/bin',
    HOME: '/tmp/home',
    TZ: 'UTC',
    PG17_BINDIR: '/opt/pg17/bin',
    NODE_ENV: 'production',
    ...POISONED_PROD_ENV,
  });

  assert.equal(cleaned.NODE_ENV, 'test');
  assert.equal(cleaned.PATH, '/usr/bin:/bin');
  assert.equal(cleaned.HOME, '/tmp/home');
  assert.equal(cleaned.TZ, 'UTC');
  assert.equal(cleaned.PG17_BINDIR, '/opt/pg17/bin');

  for (const key of Object.keys(POISONED_PROD_ENV)) {
    assert.equal(
      cleaned[key],
      undefined,
      `buildCleanTestEnv leaked production/secret env var ${key}`,
    );
  }
});

test('CLI execution strips poisoned production env vars and fails closed on non-zero child exit', () => {
  const env = {
    ...process.env,
    NODE_ENV: 'production',
    ...POISONED_PROD_ENV,
  };
  delete env.NODE_TEST_CONTEXT;

  const probeKeys = JSON.stringify(Object.keys(POISONED_PROD_ENV));
  const probeScript = [
    `const keys = ${probeKeys};`,
    `const leaked = keys.filter((k) => process.env[k] !== undefined);`,
    `if (process.env.NODE_ENV !== 'test') process.exit(11);`,
    `if (leaked.length > 0) { console.error('LEAKED:', leaked.join(',')); process.exit(12); }`,
    `if (!process.env.PATH) process.exit(13);`,
  ].join(' ');

  const okRes = spawnSync(
    process.execPath,
    [WRAPPER, '--', process.execPath, '-e', probeScript],
    { cwd: ROOT, env, encoding: 'utf8' },
  );
  assert.equal(
    okRes.status,
    0,
    `clean-env wrapper failed to isolate child process (status=${okRes.status}): ${okRes.stderr}`,
  );

  // Negative proof: non-zero exit code from child MUST propagate (fail-closed).
  const failRes = spawnSync(
    process.execPath,
    [WRAPPER, '--', process.execPath, '-e', 'process.exit(7)'],
    { cwd: ROOT, env, encoding: 'utf8' },
  );
  assert.equal(failRes.status, 7, 'clean-env wrapper must propagate child exit codes');
});

test('meta-pixel-and-capi.test.mjs and reddit-pixel-and-capi.test.mjs pass directly under poisoned production env', () => {
  const env = {
    ...process.env,
    NODE_ENV: 'test',
    ...POISONED_PROD_ENV,
  };
  delete env.NODE_TEST_CONTEXT;

  const res = spawnSync(
    process.execPath,
    ['--test', '__tests__/meta-pixel-and-capi.test.mjs', '__tests__/reddit-pixel-and-capi.test.mjs'],
    { cwd: ROOT, env, encoding: 'utf8' },
  );
  assert.equal(
    res.status,
    0,
    `pixel/CAPI tests failed under poisoned production env:\n${res.stdout}\n${res.stderr}`,
  );
});

test('wiring proof: clean-env wrapper survives .vercelignore and law test is registered in _test-guards-exist.test.mjs', () => {
  const vercelignore = fs.readFileSync(path.join(ROOT, '.vercelignore'), 'utf8');
  const { isIgnored } = createVercelIgnoreMatcher(vercelignore, { repoRoot: ROOT });
  assert.equal(
    isIgnored('scripts/run-build-tests-clean-env.mjs'),
    false,
    'scripts/run-build-tests-clean-env.mjs must survive .vercelignore',
  );

  const registry = fs.readFileSync(path.join(ROOT, '__tests__/_test-guards-exist.test.mjs'), 'utf8');
  assert.match(
    registry,
    /import\s+['"]\.\/vercel-build-tests-isolated-from-prod-env\.law\.test\.mjs['"]/,
    'law test must be imported in __tests__/_test-guards-exist.test.mjs so required CI CHECK 8 enforces it',
  );
});
