/**
 * A FROZEN BUILD ENDS (2026-12-26).
 *
 * Production has one build slot. On December 25 at 2:07 AM Central a build stopped
 * moving and held it for 26 minutes while the merges behind it waited; Vercel's own
 * limit is 45. A normal build takes 8 to 12 minutes from start to live, so the compile
 * now ends itself at 20 and each test suite before it at 10. That build then
 * fails, the site keeps serving the last good one, and the next merge builds.
 *
 * NOT COVERED: a build that freezes before our command starts, as the one of
 * December 25 did, while Vercel downloads the code. Only a second build slot, which
 * Vercel bills for, or a person pressing Cancel ends that sooner.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { TEST_LIMIT_MS } from '../scripts/run-build-tests-clean-env.mjs';

const script = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).scripts['build:vercel'];

test('the compile ends itself well before Vercel would', () => {
  const found = script.match(/ timeout -k (\d+) (\d+)m next build --webpack/);
  assert.ok(found, 'build:vercel must run next build under `timeout`');
  assert.ok(Number(found[2]) >= 15 && Number(found[2]) <= 25, 'room for a slow build, and well under 45 minutes');
});

test('a test suite in the build ends itself too', () => {
  assert.ok(TEST_LIMIT_MS >= 5 * 60_000 && TEST_LIMIT_MS <= 15 * 60_000);
  const runner = readFileSync(new URL('../scripts/run-build-tests-clean-env.mjs', import.meta.url), 'utf8');
  assert.match(runner, /timeout: TEST_LIMIT_MS,\n\s+killSignal: 'SIGKILL'/);
});

test('timeout really ends a command that ignores the polite request, and fails the build', () => {
  const run = spawnSync('timeout', ['-k', '1', '1', 'sh', '-c', "trap '' TERM; sleep 30 & wait; sleep 30"], { timeout: 15_000 });
  assert.notEqual(run.status, 0);
  assert.equal(run.error, undefined, 'it was still running after 15 seconds');
});
