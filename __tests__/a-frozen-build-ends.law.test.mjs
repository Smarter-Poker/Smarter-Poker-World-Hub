/**
 * A FROZEN BUILD ENDS (2026-12-26).
 *
 * Production has one build slot. On December 25 at 2:07 AM Central a build stopped
 * moving and held it for 26 minutes while the merges behind it waited; Vercel's own
 * limit is 45. A normal build takes 8 to 12 minutes from start to live, so the compile
 * now ends itself at 20 and each test suite before it at 10. That build then
 * fails, the site keeps serving the last good one, and the next merge builds.
 *
 * A build that freezes before our command starts, while Vercel downloads the code, has no
 * limit of ours. Both freezes seen (December 25 and 26) were there. The next merge cancels
 * it once it has downloaded for five minutes (scripts/ci/frozen-build-gives-way.mjs).
 *
 * NOT COVERED: the newest build freezing with no merge after it. Vercel ends it at 45
 * minutes. Only a second build slot, which Vercel bills for, would remove that.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { DOWNLOAD_LIMIT_MS, downloadingSince, giveWay, replaced } from '../scripts/ci/frozen-build-gives-way.mjs';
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

const build = (uid, created, more = {}) => ({ uid, created, target: 'production', readyState: 'BUILDING', ...more });
const cloning = (at) => [
  { created: at - 40, text: 'Running build in Washington, D.C., USA (East) - iad1' },
  { created: at, text: 'Cloning github.com/Smarter-Poker/Smarter-Poker-World-Hub (Branch: main, Commit: 1cdb4d5)' },
];
const run = async (builds, logs, start = 1_000_000_000) => {
  let clock = start;
  const cancelled = [];
  const result = await giveWay({
    list: async () => builds,
    events: async (id) => logs[id] ?? [],
    cancel: async (id) => cancelled.push(id),
    now: () => clock,
    wait: async (ms) => void (clock += ms),
    say: () => {},
  });
  return { result, cancelled, waited: clock - start };
};

test('a build stuck at its download gives way to a newer merge after five minutes, not before', async () => {
  const at = 1_000_000_000;
  const builds = [build('newest', at + 5), build('stuck', at)];
  const first = await run(builds, { stuck: cloning(at) });
  assert.deepEqual([first.result, first.cancelled], ['cancelled', ['stuck']]);
  assert.ok(first.waited >= DOWNLOAD_LIMIT_MS && first.waited < DOWNLOAD_LIMIT_MS + 60_000);
  // December 26: the next merge came 25 minutes later, and would not have waited at all.
  assert.equal((await run(builds, { stuck: cloning(at) }, at + 25 * 60_000)).waited, 0);
});

test('nothing else is ever cancelled', async () => {
  const at = 1_000_000_000;
  const late = at + 40 * 60_000;
  const moving = [...cloning(at), { created: at + 18_000, text: 'Cloning completed: 18.077s' }];
  for (const [why, builds, logs] of [
    ['the newest build, however stuck', [build('a', at)], { a: cloning(at) }],
    ['a build past its download', [build('b', at + 1), build('a', at)], { a: moving }],
    ['a build that has not started', [build('b', at + 1), build('a', at)], {}],
    ['a preview', [build('b', at + 1), build('a', at, { target: null })], { a: cloning(at) }],
    ['a build that ended', [build('b', at + 1), build('a', at, { readyState: 'READY' })], { a: cloning(at) }],
  ])
    assert.deepEqual((await run(builds, logs, late)).cancelled, [], why);
  assert.equal(downloadingSince([]), null);
  assert.deepEqual(replaced([build('b', 2), build('a', 1)]).map((one) => one.uid), ['a']);
});

test('it runs once per merge, on no timer, and can only cancel', () => {
  const workflow = readFileSync(new URL('../.github/workflows/frozen-build-gives-way.yml', import.meta.url), 'utf8');
  assert.match(workflow, /on:\n {2}push:\n {4}branches: \[main\]\n/);
  assert.doesNotMatch(workflow, /schedule:|workflow_run:|: write/);
  const source = readFileSync(new URL('../scripts/ci/frozen-build-gives-way.mjs', import.meta.url), 'utf8');
  assert.deepEqual(source.match(/'(?:POST|PUT|PATCH|DELETE)'/g), ["'PATCH'"]);
  assert.match(source, /\/cancel`, 'PATCH'\)/);
});

test('a stalled checkout cannot consume the frozen build check or poison its second index', () => {
  const workflow = readFileSync(new URL('../.github/workflows/frozen-build-gives-way.yml', import.meta.url), 'utf8');
  const steps = workflow.split(/^      - /m).filter(step => step.includes('actions/checkout@'));
  assert.equal(steps.length, 2);
  for (const step of steps) {
    assert.match(step, /sparse-checkout: \/scripts\/ci\/frozen-build-gives-way\.mjs\n/);
    assert.match(step, /sparse-checkout-cone-mode: false/);
    assert.match(step, /persist-credentials: false/);
    assert.match(step, /timeout-minutes: [23]\n/);
  }
  assert.match(steps[0], /id: source\n +continue-on-error: true/);
  assert.match(steps[1], /if: steps.source.outcome != 'success'/);
  assert.match(steps[1], /path: fresh\n/);
  assert.doesNotMatch(steps[1], /continue-on-error/);
  assert.ok(workflow.includes("working-directory: ${{ steps.source.outcome == 'success' && '.' || 'fresh' }}"));
});
