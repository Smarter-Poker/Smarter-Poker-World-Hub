// The simulated-merge checks must name the PR head by its sha.
//
// Both workflows fetch two refspecs at once: the base branch and the PR head.
// With two refspecs, FETCH_HEAD resolves to its FIRST line, which is the base
// branch, so "--head FETCH_HEAD" merged main onto main. The PR was never
// looked at, and once main itself sat at 14007 of its 14000-file Vercel upload
// budget, every PR failed Pre-Deploy Safety Checks for main's count
// (2026-12-10).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const WORKFLOWS = path.join(process.cwd(), '.github', 'workflows');

test('no workflow hands FETCH_HEAD to a simulated-merge check', () => {
  const offenders = [];
  for (const name of fs.readdirSync(WORKFLOWS)) {
    if (!/\.ya?ml$/.test(name)) continue;
    const text = fs.readFileSync(path.join(WORKFLOWS, name), 'utf8');
    text.split('\n').forEach((line, i) => {
      if (!/^\s*#/.test(line) && /--head\s+["']?FETCH_HEAD/.test(line)) offenders.push(`${name}:${i + 1}`);
    });
  }
  assert.deepEqual(offenders, [], 'pass --head "$PR_HEAD_SHA", never FETCH_HEAD');
});

test('both merge checks in the safety gate and autopilot name the PR head sha', () => {
  const gate = fs.readFileSync(path.join(WORKFLOWS, 'build-safety-gate.yml'), 'utf8');
  const autopilot = fs.readFileSync(path.join(WORKFLOWS, 'agent-autopilot.yml'), 'utf8');
  const count = (s) => (s.match(/--merge-only[\s\\]*--merge-against "origin\/\$\{BASE_BRANCH\}"[\s\\]*--head "\$PR_HEAD_SHA"/g) || []).length;
  assert.equal(count(gate), 2, 'module-parse and vercelignore merge checks');
  assert.equal(count(autopilot), 1, 'module-parse merge check');
});
