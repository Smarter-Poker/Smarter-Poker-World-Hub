// LAW (2026-11-28): the most important browser gates block a merge, and the
// check that carries them always reports.
//
// "Chromium and WebKit footer contract" took about 34 minutes and was not a
// required check, so other workstreams' merges broke it three times in one day
// and nobody saw it until an unrelated PR went red. The footer position
// contract, the Bankroll and Toke #SmarterDesign headers, the Video Library
// one-frame rule and the mobile performance budget now run in their own job,
// "Required browser gates", which gates main through the "main: no rewinds"
// ruleset. These assertions keep that job honest:
//   - it exists under that exact name (the ruleset matches the name),
//   - it can never be skipped by a paths filter (a required check that never
//     reports blocks every pull request),
//   - it does not wait on the slow job,
//   - the footer spec is partitioned, not duplicated or dropped: the required
//     job runs the position contract with --grep and the slow job runs the
//     rest with --grep-invert of the same expression,
//   - the gates it carries really run in it, and not twice.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { load } = createRequire(import.meta.url)('js-yaml');
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(REPO, f), 'utf8');
const WF = '.github/workflows/global-footer-e2e.yml';
const NAME = 'Required browser gates';

const wf = load(read(WF));
const jobs = Object.values(wf.jobs);
const fast = jobs.find((j) => j.name === NAME);
const slow = wf.jobs.footer;
const runs = (job) => job.steps.map((s) => s.run || '').join('\n');

test('the required job exists under the name the ruleset matches', () => {
  assert.ok(fast, `${WF} has no job named "${NAME}"`);
  assert.ok(slow, `${WF} lost its slow footer job`);
  assert.equal(fast.strategy, undefined, 'a matrix would rename the check run and the ruleset would never see it');
  assert.equal(fast.needs, undefined, 'the required job must not wait on, or be skipped by, another job');
});

test('the full Chromium and WebKit suite is required too, under a name and shape that always report', () => {
  // Owner approved 2026-12-22. It had caught a lost-draft defect in Safari that
  // merged anyway, because a failing check that blocks nothing is not read.
  assert.equal(slow.name, 'Chromium and WebKit footer contract');
  assert.equal(slow.strategy, undefined);
  assert.equal(slow.needs, undefined);
  assert.equal(slow['continue-on-error'], undefined);
  assert.equal(slow.if, fast.if, 'it runs whenever the other required job runs');
  assert.match(read('scripts/check-branch-protection.mjs'), /REQUIRED_CHECKS\s*=[\s\S]{0,1200}?'Chromium and WebKit footer contract'/);
});

test('the required job can never be skipped on a pull request', () => {
  const on = wf.on ?? wf[true];
  assert.ok(on && 'pull_request' in on, 'the workflow must run on pull requests');
  const pr = on.pull_request || {};
  assert.equal(pr.paths, undefined, 'a paths filter makes a required check that never reports');
  assert.equal(pr['paths-ignore'], undefined, 'a paths-ignore filter makes a required check that never reports');
  // Its `if` may only exclude the manual live-verification dispatches.
  assert.match(fast.if, /github\.event_name != 'workflow_dispatch'/);
});

test('the footer spec is partitioned between the two jobs, never duplicated or dropped', () => {
  const fastStep = fast.steps.find((s) => /global-footer-visual\.spec\.ts/.test(s.run || ''));
  const slowStep = slow.steps.find((s) => /global-footer-visual\.spec\.ts/.test(s.run || ''));
  assert.ok(fastStep && slowStep, 'both jobs must run part of the footer spec');
  assert.match(fastStep.run, /--project=footer-chromium --project=footer-webkit/);
  assert.match(fastStep.run, /--grep "\$FOOTER_POSITION_CONTRACT"/);
  assert.match(slowStep.run, /--grep-invert "\$FOOTER_POSITION_CONTRACT"/);
  const expr = fastStep.env.FOOTER_POSITION_CONTRACT;
  assert.ok(expr && expr.length > 0, 'the position contract expression is empty');
  assert.equal(slowStep.env.FOOTER_POSITION_CONTRACT, expr, 'the two jobs must split on the same expression');
  // Every alternative must still name a test in the spec, or the required job
  // quietly runs nothing for it.
  const spec = read('e2e/global-footer-visual.spec.ts');
  const parts = expr.split('|');
  assert.ok(parts.length >= 3, 'the expression lost its alternatives');
  for (const part of parts) {
    assert.ok(spec.includes(part), `no test in the footer spec matches "${part}"`);
  }
});

test('each required gate runs in the required job and only there', () => {
  const gates = [
    'e2e/029-bankroll-toke-smarterdesign.spec.ts',
    'scripts/qualification/videoLibraryOneFrameBrowser.mjs',
    'e2e/mobile-budget.spec.ts',
  ];
  for (const gate of gates) {
    assert.ok(runs(fast).includes(gate), `${gate} is not in the required job`);
    assert.ok(!runs(slow).includes(gate), `${gate} runs twice; drop it from the slow job`);
  }
  // No blanket retries: each spec keeps its own playwright.config.ts policy.
  assert.doesNotMatch(runs(fast), /--retries/);
});

test('the required job is named where main\'s gate is recorded', () => {
  const mjs = read('scripts/check-branch-protection.mjs');
  assert.match(mjs, new RegExp(`REQUIRED_CHECKS\\s*=[\\s\\S]{0,1200}?'${NAME}'`));
});
