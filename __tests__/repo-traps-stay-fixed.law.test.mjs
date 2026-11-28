/**
 * LAW: REPO TRAPS STAY FIXED (2026-11-28)
 *
 * Six traps that each cost agents a push, a red bundle or a wrong fix. Each
 * was fixed at its source; this file keeps them fixed.
 *
 *   1. tsconfig.tsbuildinfo is a build cache: untracked and ignored. Tracked,
 *      every tsc run dirtied the checkout and the pre-push gate refused with
 *      "commit tracked changes before checking the candidate".
 *   2. No test hardcodes a /Volumes/ temp root (that volume is read-only now),
 *      and every test that starts PostgreSQL gives the server a locale
 *      (macOS postmaster aborts "became multithreaded during startup"
 *      without one). Shared helper: __tests__/helpers/postgres-scratch.mjs.
 *   3. The revoked-session law installs its browser globals per test, not at
 *      module load, so it passes inside the _test-guards-exist bundle; and no
 *      test file registers a top-level beforeEach/afterEach, which node:test
 *      would run around every other file's tests in that bundle.
 *   4. The pre-push "hook imported but NEVER CALLED" check counts a hook used
 *      through an alias (useIsomorphicLayoutEffect) as used.
 *   5. The wishlist's only /api/ fetch is the PUBLIC merch catalog; it is
 *      annotated public-api: and the gate's CHECK 7 honours the note.
 *   6. The messenger geometry spec types its CommonJS shim (no TS2339).
 *   7. The gate's TypeScript baseline is the merge-base with origin/main, and
 *      errors are matched by file/line/col/code, so merging main in, or tsc
 *      printing a long union differently, never blames main's errors on the push.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { postgresEnv, scratchRoot, makeScratchDir, isUsableScratchRoot } from './helpers/postgres-scratch.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' });

test('1: tsconfig.tsbuildinfo is untracked and ignored', () => {
  assert.equal(git('ls-files', '--', 'tsconfig.tsbuildinfo', '*.tsbuildinfo').trim(), '', 'a .tsbuildinfo file is tracked again');
  assert.match(read('.gitignore'), /^\*\.tsbuildinfo$/m, '.gitignore must list *.tsbuildinfo');
  // check-ignore exits 0 only when the path is ignored.
  execFileSync('git', ['check-ignore', '-q', '--no-index', 'tsconfig.tsbuildinfo'], { cwd: ROOT });
});

const TEST_DIR = join(ROOT, '__tests__');
const testFiles = readdirSync(TEST_DIR).filter((name) => name.endsWith('.mjs'));
const codeLines = (src) => src.split('\n').filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line));

test('2a: no test builds or demands scratch under a hardcoded /Volumes/ root', () => {
  const TEMPISH = /mkdtemp|mkdir|tmpdir|TMPDIR|tmpRoot|workRoot|scratch|RUNNER_TEMP|startsWith|existsSync/i;
  const offenders = [];
  const SELF = 'repo-traps-stay-fixed.law.test.mjs'; // names the bad root on purpose, to prove the fallback
  for (const name of [...testFiles.filter((n) => n !== SELF), ...readdirSync(join(TEST_DIR, 'helpers')).map((n) => `helpers/${n}`)]) {
    codeLines(readFileSync(join(TEST_DIR, name), 'utf8')).forEach((line) => {
      if (line.includes('/Volumes/') && TEMPISH.test(line)) offenders.push(`${name}: ${line.trim().slice(0, 140)}`);
    });
  }
  assert.deepEqual(offenders, [], 'use scratchRoot()/makeScratchDir() from __tests__/helpers/postgres-scratch.mjs');
});

test('2b: every test that starts PostgreSQL gives the server a locale', () => {
  const missing = testFiles.filter((name) => {
    const src = readFileSync(join(TEST_DIR, name), 'utf8');
    if (!/pg_ctl/.test(src) || !/['"]start['"]/.test(src)) return false;
    return !/postgresEnv\(|LC_ALL|LANG\s*:/.test(src);
  });
  assert.deepEqual(missing, [], 'pass env: postgresEnv() to the pg_ctl start call');
});

test('2c: the scratch helper falls back past unusable roots and keeps socket paths short', () => {
  const saved = { ...process.env };
  const locked = mkdtempSync(join(tmpdir(), 'locked-'));
  try {
    chmodSync(locked, 0o500);
    process.env.TEST_SCRATCH_OVERRIDE = '/Volumes/SmarterWork/agent-work';
    assert.notEqual(scratchRoot('TEST_SCRATCH_OVERRIDE'), '/Volumes/SmarterWork/agent-work');
    if (process.getuid?.() !== 0) {
      process.env.TEST_SCRATCH_OVERRIDE = locked;
      assert.equal(isUsableScratchRoot(locked), false, 'read-only root must not be used');
      assert.notEqual(scratchRoot('TEST_SCRATCH_OVERRIDE'), locked);
    }
    process.env.TEST_SCRATCH_OVERRIDE = '/' + 'x'.repeat(90);
    assert.notEqual(scratchRoot('TEST_SCRATCH_OVERRIDE'), process.env.TEST_SCRATCH_OVERRIDE);
    const dir = makeScratchDir('guard-');
    try {
      assert.ok(join(dir, '.s.PGSQL.65535').length <= 103, `socket path too long: ${dir}`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    assert.equal(postgresEnv({ PATH: '/usr/bin' }).LC_ALL, 'C');
    assert.equal(postgresEnv({ PATH: '/usr/bin' }).PATH, '/usr/bin');
  } finally {
    chmodSync(locked, 0o700);
    rmSync(locked, { recursive: true, force: true });
    for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key];
    Object.assign(process.env, saved);
  }
});

test('3a: the revoked-session law does not install browser globals at module load', () => {
  const src = read('__tests__/the-hub-notices-a-revoked-session.law.test.mjs');
  assert.doesNotMatch(src, /^globalThis\.(localStorage|sessionStorage|document)\s*=/m);
  assert.match(src, /^  beforeEach\(/m);
  assert.match(src, /^  afterEach\(/m);
});

test('3b: no test file registers a top-level per-test hook', () => {
  // In node:test a top-level beforeEach/afterEach wraps EVERY test in the
  // process, so inside the _test-guards-exist bundle it runs around other
  // files' tests too. Put per-test hooks inside describe().
  const offenders = testFiles.filter((name) =>
    /^(beforeEach|afterEach)\(/m.test(readFileSync(join(TEST_DIR, name), 'utf8')));
  assert.deepEqual(offenders, []);
});

const GATE = read('scripts/hooks/pre-push-js-safety.sh');

test('4: CHECK 1 counts a hook used through an alias as used', () => {
  const refLine = GATE.split('\n').find((line) => line.trim().startsWith('REF_COUNT=$('));
  assert.ok(refLine, 'CHECK 1 must count non-call references');
  const pages = [
    'pages/hub/club-shop/[itemId].js',
    'pages/hub/diamond-store.js',
    'pages/hub/diamond-store/cart.js',
    'pages/hub/diamond-store/orders.js',
    'pages/hub/diamond-store/orders/[orderId].js',
    'pages/hub/diamond-store/wishlist.js',
  ];
  for (const page of pages) {
    const src = read(page);
    // The import is load-bearing: the SSR-safe alias uses it.
    assert.match(src, /const useIsomorphicLayoutEffect = typeof window !== 'undefined' \? useLayoutEffect : useEffect;/, page);
    const count = execFileSync('bash', ['-c', `${refLine.trim()}\necho "$REF_COUNT"`], {
      cwd: ROOT, encoding: 'utf8', env: { ...process.env, file: page, hook: 'useLayoutEffect' },
    }).trim();
    assert.ok(Number(count) > 0, `${page}: gate would still call useLayoutEffect unused`);
  }
  // A truly unused hook is still caught.
  const dir = mkdtempSync(join(tmpdir(), 'hookgate-'));
  try {
    const file = join(dir, 'x.js');
    execFileSync('bash', ['-c', `printf "import { useMemo } from 'react';\\n// useMemo later\\nexport default 1;\\n" > "${file}"`]);
    const count = execFileSync('bash', ['-c', `${refLine.trim()}\necho "$REF_COUNT"`], {
      encoding: 'utf8', env: { ...process.env, file, hook: 'useMemo' },
    }).trim();
    assert.equal(Number(count), 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('4b: the TypeScript baseline is the merge-base with origin/main, not HEAD~1', () => {
  // After merging origin/main, HEAD~1 predates main's commits, so main's own
  // type errors were blamed on the push.
  assert.match(GATE, /^\s*REMOTE_HEAD="\$PUSH_BASE"$/m);
  assert.doesNotMatch(GATE, /REMOTE_HEAD=\$\(git rev-parse[^\n]*HEAD~1/);
  assert.match(GATE, /^PUSH_BASE=\$\(git merge-base "\$CANDIDATE" refs\/remotes\/origin\/main\)/m);
});

test('4c: the TypeScript comparison ignores how tsc happened to print the message', () => {
  const key = GATE.match(/ts_error_key\(\) \{ sed -E '([^']+)'; \}/);
  assert.ok(key, 'CHECK 10 compares errors by key');
  const run = (line) => execFileSync('sed', ['-E', key[1]], { input: `${line}\n`, encoding: 'utf8' }).trim();
  const a = `src/lib/x.ts(107,20): error TS2345: Argument of type '"f"' is not assignable to parameter of type '"a" | "b" | ... 231 more ... | "z"'.`;
  const b = `src/lib/x.ts(107,20): error TS2345: Argument of type '"f"' is not assignable to parameter of type '"a" | "geometry" | ... 231 more ... | "z"'.`;
  assert.equal(run(a), 'src/lib/x.ts(107,20): error TS2345');
  assert.equal(run(a), run(b));
  assert.notEqual(run(a), run(a.replace('TS2345', 'TS2322')));
});

test('5: the wishlist catalog read is the public route, annotated, and CHECK 7 honours the note', () => {
  const page = read('pages/hub/diamond-store/wishlist.js');
  const apiCalls = [...page.matchAll(/fetch\(\s*['"`](\/api\/[^'"`?]+)/g)].map((m) => m[1]);
  assert.deepEqual(apiCalls, ['/api/store/merch-catalog'], 'a new /api/ call on the wishlist must use authedFetch if it needs the user');
  assert.match(page, /\/\/ public-api: \/api\/store\/merch-catalog is PUBLIC[^\n]*\n\s*const response = await fetch\('\/api\/store\/merch-catalog'/);
  const route = read('pages/api/store/merch-catalog.js');
  assert.match(route, /PUBLIC\. Returns the ACTIVE merchandise catalog/);
  assert.doesNotMatch(route, /getAuthUser|requireAuth|authorization|Bearer|auth\.getUser/i, 'the catalog route now reads the user: send a token from the page');
  const awk = GATE.match(/HAS_FETCH=\$\(awk '([\s\S]*?)' "\$file"/);
  assert.ok(awk, 'CHECK 7 counts fetches with awk');
  const count = (rel) => execFileSync('awk', [awk[1], join(ROOT, rel)], { encoding: 'utf8' }).trim();
  assert.equal(count('pages/hub/diamond-store/wishlist.js'), '0');
  assert.ok(Number(count('pages/hub/diamond-store/cart.js')) > 0, 'unannotated fetches are still counted');
});

test('6: the messenger geometry spec types the module shim it renders', () => {
  const spec = read('e2e/messenger-media-geometry.spec.ts');
  assert.doesNotMatch(spec, /const mod = \{ exports: \{\} \};/);
  assert.ok(spec.includes('const mod: { exports: { MessageBubble?: ComponentType<Record<string, unknown>> } } = { exports: {} };'));
  assert.match(spec, /^import type \{ ComponentType \} from 'react';$/m);
});
