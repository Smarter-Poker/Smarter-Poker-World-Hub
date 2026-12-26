#!/usr/bin/env node
/**
 * scripts/run-build-tests-clean-env.mjs
 *
 * Isolates pre-build unit tests in `scripts["build:vercel"]` from Vercel
 * production environment variables and secrets (incident 6de109c1 /
 * VercelDeploymentFailed, 2026-12-06).
 *
 * Why this exists:
 *   Vercel injects every Production environment variable (NEXT_PUBLIC_*,
 *   REDDIT_*, META_*, STRIPE_*, PRINTFUL_*, RESEND_*, SUPABASE_*, CRON_SECRET,
 *   VERCEL*, etc.) into `process.env` when executing `npm run build:vercel`.
 *   GitHub PR CI does not carry those production env vars, so unit tests that
 *   assert default/unset behavior pass 100% of CI checks and crash Vercel
 *   production deployments (as happened on dpl_EhmH6k5R1eYaxtaQ5vcQj7Wh5H5Q
 *   and dpl_5F1bptpZKgeJ63gYsmCvzDrLkqY8). Running unit tests with live
 *   production secrets in `process.env` is also an unnecessary blast-radius
 *   hazard.
 *
 * Design:
 *   Strict allowlist of OS/runtime/toolchain variables only, with
 *   `NODE_ENV=test` forced. Any new production secret or config variable added
 *   to Vercel in the future is stripped automatically by default.
 *
 * Usage:
 *   node scripts/run-build-tests-clean-env.mjs -- <cmd> [args...]
 */

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ALLOWED_EXACT_KEYS = new Set([
  'PATH',
  'HOME',
  'TMPDIR',
  'TEMP',
  'TMP',
  'USER',
  'LOGNAME',
  'SHELL',
  'LANG',
  'TZ',
  'TERM',
  'COLORTERM',
  'FORCE_COLOR',
  'NO_COLOR',
  'CI',
  'GITHUB_ACTIONS',
  'NODE_OPTIONS',
  'NODE_EXTRA_CA_CERTS',
  'SSL_CERT_FILE',
  'PG_BINDIR',
  'PG17_BINDIR',
  'npm_execpath',
  'npm_node_execpath',
  'SystemRoot',
  'COMSPEC',
  'PATHEXT',
]);

const ALLOWED_PREFIXES = [
  'LC_',
  'npm_config_',
  'npm_lifecycle_',
  'npm_package_',
];

export function buildCleanTestEnv(sourceEnv = process.env) {
  const clean = {};
  for (const [key, value] of Object.entries(sourceEnv)) {
    if (value === undefined) continue;
    if (
      ALLOWED_EXACT_KEYS.has(key) ||
      ALLOWED_PREFIXES.some((prefix) => key.startsWith(prefix))
    ) {
      clean[key] = value;
    }
  }
  clean.NODE_ENV = 'test';
  return clean;
}

// One build holds the only production build slot (2026-12-26), so nothing in it may
// wait without an end. The longest of these suites takes about a minute.
export const TEST_LIMIT_MS = 10 * 60 * 1000;

function main(argv = process.argv.slice(2)) {
  const sepIdx = argv.indexOf('--');
  const cmdArgs = sepIdx === -1 ? argv : argv.slice(sepIdx + 1);
  if (cmdArgs.length === 0) {
    console.error(
      'Usage: node scripts/run-build-tests-clean-env.mjs -- <command> [args...]',
    );
    process.exit(2);
  }

  const [cmd, ...args] = cmdArgs;
  const env = buildCleanTestEnv(process.env);
  const res = spawnSync(cmd, args, {
    stdio: 'inherit',
    env,
    timeout: TEST_LIMIT_MS,
    killSignal: 'SIGKILL',
  });

  if (res.error) {
    console.error(`[run-build-tests-clean-env] Failed to spawn ${cmd}:`, res.error.message);
    process.exit(1);
  }
  if (typeof res.status === 'number') {
    process.exit(res.status);
  }
  // Killed by signal: fail closed with non-zero exit code.
  process.exit(1);
}

const isDirectEntry =
  process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isDirectEntry) {
  main();
}
