// Shared scratch + server environment for tests that start a real PostgreSQL.
//
// WHY (2026-11-28). Two traps made the PG17 tests fail on the Mac that runs
// the pre-push gate, for reasons that had nothing to do with the SQL under
// test:
//
//   1. Hardcoded temp roots. Several tests built their scratch under
//      /Volumes/SmarterWork/agent-work, or refused to run unless TMPDIR was
//      there. That volume is now a root-owned, read-only mount point, so
//      mkdtemp died with EACCES before PostgreSQL was ever touched.
//   2. No locale. On macOS the postmaster aborts with "postmaster became
//      multithreaded during startup" when it is launched with no valid
//      LC_ALL/LANG (a shell, tmux pane or agent bridge with no locale set).
//      initdb --no-locale does not help: it is the server process's own
//      environment that matters.
//
// scratchRoot() picks the first WRITABLE root from the test's own env
// override(s), RUNNER_TEMP, TMPDIR and os.tmpdir(), falling back to /tmp, and
// never a hardcoded volume. Every candidate must also leave room for a Unix
// socket path (macOS caps sun_path at 104 bytes). postgresEnv() is the
// environment to start the server with: the caller's, plus LC_ALL=C.
import { accessSync, constants, existsSync, mkdtempSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

// "<root>/<prefix>XXXXXX/.s.PGSQL.65535" must fit in sun_path (104 on macOS,
// 108 on Linux, NUL included). Leave room for a 24-character prefix.
const SOCKET_SUFFIX_ALLOWANCE = '/'.length + 24 + 6 + '/.s.PGSQL.65535'.length;
const SUN_PATH_MAX = 103;

export function isUsableScratchRoot(candidate) {
  if (!candidate) return false;
  try {
    const root = resolve(candidate);
    if (!existsSync(root) || !statSync(root).isDirectory()) return false;
    accessSync(root, constants.W_OK | constants.X_OK);
    return root.length + SOCKET_SUFFIX_ALLOWANCE <= SUN_PATH_MAX;
  } catch {
    return false;
  }
}

/**
 * First writable, socket-safe scratch root. `overrides` are env var names the
 * test already honoured (e.g. 'VIP_GIFT_POSTGRES_ROOT'); they win when usable,
 * and an unusable one falls through instead of crashing the test.
 */
export function scratchRoot(...overrides) {
  const candidates = [
    ...overrides.map((name) => process.env[name]),
    process.env.RUNNER_TEMP,
    process.env.TMPDIR,
    tmpdir(),
    '/tmp',
  ];
  const root = candidates.find(isUsableScratchRoot);
  if (!root) throw new Error(`No writable scratch root among: ${candidates.filter(Boolean).join(', ')}`);
  return resolve(root);
}

/** mkdtemp under scratchRoot(...overrides). */
export function makeScratchDir(prefix, ...overrides) {
  return mkdtempSync(join(scratchRoot(...overrides), prefix));
}

/** Environment for initdb/pg_ctl/postgres: the caller's, with a valid locale. */
export function postgresEnv(base = process.env) {
  return { ...base, LC_ALL: 'C' };
}
