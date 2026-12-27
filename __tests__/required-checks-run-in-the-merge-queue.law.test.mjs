// ----------------------------------------------------------------------------
// REQUIRED CHECKS RUN IN THE MERGE QUEUE (law, 2026-12-01)
//
// Required checks used to run only on each pull request, against the main of
// that moment. On 2026-12-01 #3447 and #3449 each passed, merged minutes
// apart, and together left the generated
// .agent/audits/2026-08-31-training-phase-2-inventory.json one test short, so
// training-surface-inventory.test.mjs failed for every later pull request.
//
// A merge queue fixes that: GitHub builds main + the queued PRs on
// gh-readonly-queue/main/... and re-runs the required checks there before
// anything lands. The workflows are ready for one, but it is NOT on for main
// ("main: no rewinds", ruleset 21184888): GitHub offers merge queues only to
// organization-owned repositories, and this one belongs to a user account
// (adding the merge_queue rule answered 422 "Invalid rule 'merge_queue'").
// If the repository moves to an organization, add the rule; this guard keeps
// the workflows ready. A queue only works if every workflow behind a required
// check triggers on `merge_group` and its job actually runs on that event:
//   - no `merge_group` trigger  -> the check never reports and the queue stalls
//     until its timeout, blocking every merge;
//   - a job `if` that only admits `pull_request` -> the job is SKIPPED, and a
//     skipped required check counts as passing, so the queue proves nothing;
//   - `github.event.pull_request.*` with no merge_group fallback -> empty on
//     the queue event.
//
// REQUIRED_CHECKS mirrors the ruleset's required_status_checks. When a check is
// added to the ruleset, add it here in the same change.
// ----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const { load } = createRequire(import.meta.url)('js-yaml');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const WF_DIR = join(ROOT, '.github', 'workflows');

const REQUIRED_CHECKS = [
  'No Conflict Markers',
  'No New Undefined Identifiers',
  'Audit-marker registry vs. tree',
  'U4.2: No phantom tables',
  'U4.3: Scheduled jobs actually succeed',
  'U4.4: Policy functions are executable',
  'TypeScript Check',
  'Pre-Deploy Safety Checks',
  'Top bars own their safe-area inset',
  'Required browser gates',
];

const workflows = readdirSync(WF_DIR)
  .filter((f) => /\.ya?ml$/.test(f))
  .map((file) => {
    const doc = load(readFileSync(join(WF_DIR, file), 'utf8'));
    return { file, doc, on: doc?.on ?? doc?.[true] ?? {} };
  });

// Every (workflow, job) whose check-run name is a required context.
const found = [];
for (const { file, doc, on } of workflows) {
  for (const [id, job] of Object.entries(doc?.jobs ?? {})) {
    const name = job?.name ?? id;
    if (!REQUIRED_CHECKS.includes(name)) continue;
    found.push({ file, on, id, job, name });
    // A required job that adds up parts is only as good as its parts, so every
    // rule below applies to each of them too.
    for (const id of [job.needs ?? []].flat()) found.push({ file, on, id, job: doc.jobs[id], name: `${name} / ${id}`, part: true });
  }
}

const strings = (value, out = []) => {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => strings(v, out));
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => strings(v, out));
  return out;
};

test('every required check is produced by a workflow job, and the scan found them all', () => {
  const names = new Set(found.map((f) => f.name));
  const missing = REQUIRED_CHECKS.filter((n) => !names.has(n));
  assert.deepEqual(missing, [], `required checks with no producing job: ${missing.join(', ')}`);
  // Floor: if the parser silently stops finding jobs, this must not pass vacuously.
  assert.ok(found.length >= 10, `found only ${found.length} required jobs`);
  assert.ok(new Set(found.map((f) => f.file)).size >= 7, 'expected at least 7 workflows behind required checks');
});

test('every workflow behind a required check triggers on merge_group checks_requested', () => {
  const bad = [];
  for (const { file, on } of found) {
    const triggers = typeof on === 'string' ? { [on]: null } : Array.isArray(on) ? Object.fromEntries(on.map((e) => [e, null])) : on;
    if (!('merge_group' in triggers)) {
      bad.push(`${file}: no merge_group trigger`);
      continue;
    }
    const types = triggers.merge_group?.types;
    if (types && !types.includes('checks_requested')) bad.push(`${file}: merge_group types lack checks_requested`);
  }
  assert.deepEqual([...new Set(bad)], [], `the merge queue would wait forever on:\n  ${bad.join('\n  ')}`);
});

test('no required job is skipped in the merge queue (a skipped required check passes)', () => {
  const bad = [];
  for (const { file, id, job, part } of found) {
    const cond = typeof job.if === 'string' ? job.if : '';
    if (/event_name\s*!=\s*'merge_group'/.test(cond)) bad.push(`${file}#${id}: if excludes merge_group`);
    if (/event_name\s*==\s*'pull_request'/.test(cond) && !/event_name\s*==\s*'merge_group'/.test(cond)) {
      bad.push(`${file}#${id}: if admits pull_request but not merge_group`);
    }
    if (/event_name\s*==\s*'push'/.test(cond) && !/merge_group/.test(cond)) bad.push(`${file}#${id}: push-only job`);
    // `needs` alone lets a failed or skipped part skip this job, which GitHub
    // counts as passed. always() makes it run and read each result.
    // A part may wait for another part: its skip is a result the job above reads.
    if (part) continue;
    if (job.needs && !/^(\$\{\{ )?always\(\) && /.test(cond)) bad.push(`${file}#${id}: needs another job without always(), so a failed part would skip it`);
    if (job.needs && !strings(job).some((s) => s.includes('toJSON(needs)'))) bad.push(`${file}#${id}: never reads the results of the jobs it needs`);
  }
  assert.deepEqual(bad, [], bad.join('\n'));
});

test('required jobs never read the pull_request payload without a merge_group fallback', () => {
  const bad = [];
  for (const { file, id, job } of found) {
    for (const s of strings(job)) {
      for (const expr of s.match(/\$\{\{[\s\S]*?\}\}/g) ?? []) {
        if (/github\.event\.pull_request\./.test(expr) && !/github\.event\.merge_group\./.test(expr)) {
          bad.push(`${file}#${id}: ${expr}`);
        }
      }
    }
  }
  assert.deepEqual(bad, [], `empty on the merge_group event:\n  ${bad.join('\n  ')}`);
});
