/**
 * LAW: unfinished work is never proposed and never auto-merged.
 *
 * Added 2026-11-27 for PR #3170. An agent pushed
 * `bookmark/video-library-smarterdesign-2026-11-27` as a handoff bookmark, head
 * commit "wip(video-library): bookmark ... unfinished, see handoff". Agent
 * Branch Proposal signalled it, Agent Open PR opened #3170 for it, and Agent
 * Autopilot armed protected squash auto-merge, which landed unapproved UI in
 * production at 20:20:47Z.
 *
 * Since 2026-12-24 only the first two exist: autopilot is deleted, so nothing
 * merges by itself. The proposal half still calls
 * `.github/scripts/unfinished-work-guard.sh`. This runs the real script, so it
 * tests what the script DOES, and reads the real workflows.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const GUARD = join(ROOT, '.github', 'scripts', 'unfinished-work-guard.sh');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

function guard(branch, subject, draft, labels) {
  const args = [GUARD, branch, subject];
  if (draft !== undefined || labels !== undefined) args.push(String(draft ?? false));
  if (labels !== undefined) args.push(labels);
  const res = spawnSync('bash', args, { encoding: 'utf8' });
  return { status: res.status, out: `${res.stdout}${res.stderr}` };
}

test('the exact PR #3170 branch and head commit are held', () => {
  const r = guard(
    'bookmark/video-library-smarterdesign-2026-11-27',
    'wip(video-library): bookmark 2026-11-27 lane C mid-pass (explanations to help, de-nest frames); unfinished, see handoff',
  );
  assert.equal(r.status, 10, r.out);
});

test('bookmark/, wip/ and handoff/ branches are held whatever the commit says', () => {
  for (const branch of [
    'bookmark/x',
    'wip/x',
    'handoff/x',
    'WIP/x',
    'agent/claude/bookmark/x',
    'agent/claude/handoff-2026-11-27',
  ]) {
    const r = guard(branch, 'fix(header): keep the help icon in place');
    assert.equal(r.status, 10, `${branch}\n${r.out}`);
  }
});

test('a head commit marked wip, bookmark:, handoff: or [do-not-ship] is held on any branch', () => {
  for (const subject of [
    'wip: half a header',
    'WIP(video): frames',
    '[WIP] frames',
    'wip',
    'bookmark: lane C mid-pass',
    'Bookmark(video): resume here',
    'handoff: lane C',
    'handoff(video): resume here',
    'do-not-ship: experiment',
    '[do-not-ship] experiment',
    'chore: probe [do-not-ship]',
    'feat(video): frames [DO-NOT-SHIP]',
  ]) {
    const r = guard('agent/claude/video-frames', subject);
    assert.equal(r.status, 10, `${subject}\n${r.out}`);
  }
});

test('the bare words bookmark and unfinished in a real feature do not hold it', () => {
  for (const subject of [
    'feat(video-library): bookmark timestamps',
    'fix: resume unfinished tournaments',
    'feat(video): save a bookmark for the next agent',
    'docs: Bookmark for lane C',
    'refactor: frames (unfinished)',
    'feat(hub): handoff between tables',
    'fix: do not ship stale cache',
  ]) {
    const r = guard('agent/claude/video-library-bookmarks', subject);
    assert.equal(r.status, 0, `${subject}\n${r.out}`);
  }
});

test('a do-not-ship label holds a PR; the older hold labels still hold it', () => {
  for (const labels of ['do-not-ship', 'enhancement,do-not-ship', 'Do-Not-Ship', 'ui, do-not-ship ', 'do-not-merge', 'hold', 'wip']) {
    const r = guard('agent/claude/ready-work', 'fix: ready work', false, labels);
    assert.equal(r.status, 10, `${labels}\n${r.out}`);
    assert.match(r.out, /label/);
  }
  for (const labels of ['', 'enhancement', 'shipping', 'do-not-ship-later']) {
    const r = guard('agent/claude/ready-work', 'fix: ready work', false, labels);
    assert.equal(r.status, 0, `${JSON.stringify(labels)}\n${r.out}`);
  }
});

test('a draft pull request is held, so it can never be auto-merged', () => {
  const r = guard('agent/claude/ready-work', 'fix: ready work', true);
  assert.equal(r.status, 10, r.out);
  assert.match(r.out, /draft/);
});

test('finished work on an ordinary agent branch still proceeds', () => {
  for (const [branch, subject] of [
    ['agent/claude/header-help', 'fix(header): keep the help icon in place'],
    ['fix/wipe-stale-cache', 'fix: wipe stale cache entries'],
    ['agent/claude-evidence/evidence/header-help-2026-11-27', 'evidence: screenshots for PR #3168'],
  ]) {
    const r = guard(branch, subject, false);
    assert.equal(r.status, 0, `${branch} / ${subject}\n${r.out}`);
  }
});

test('a missing branch is a usage error, never a pass', () => {
  const r = guard('', 'fix: x');
  assert.notEqual(r.status, 0);
  assert.notEqual(r.status, 10);
});

test('Agent Branch Proposal does not even signal for bookmark/, handoff/ or wip/', () => {
  const proposal = read('.github/workflows/agent-branch-proposal.yml');
  for (const p of ['bookmark', 'handoff', 'wip']) {
    assert.match(proposal, new RegExp(`branches-ignore:[\\s\\S]*?- '${p}/\\*\\*'`), p);
  }
});

test('Agent Open PR refuses held prefixes and runs the guard before gh pr create', () => {
  const openPr = read('.github/workflows/agent-open-pr.yml');
  for (const p of ['bookmark', 'handoff', 'wip']) {
    assert.match(openPr, new RegExp(`!startsWith\\(github\\.event\\.workflow_run\\.head_branch, '${p}/'\\)`), p);
  }
  const guardIdx = openPr.indexOf('.github/scripts/unfinished-work-guard.sh');
  const createIdx = openPr.indexOf('gh pr create');
  assert.ok(guardIdx > 0 && createIdx > guardIdx, 'the guard must run before the PR is created');
  assert.match(openPr.slice(guardIdx, createIdx), /"\$HOLD_RC" = "10"[\s\S]*?exit 0/);
});

test('no workflow merges a pull request or arms auto-merge', () => {
  // The owner retired autopilot on 2026-09-17: the agent that owns a pull
  // request merges it. Nothing here may bring a second merger back.
  for (const name of readdirSync(join(ROOT, '.github', 'workflows'))) {
    const code = read(`.github/workflows/${name}`).split('\n').filter((line) => !/^\s*#/.test(line)).join('\n');
    assert.doesNotMatch(code, /gh pr merge|enablePullRequestAutoMerge|pulls\/[^\s"']+\/merge\b|queue-pr\.sh/, `${name} merges pull requests`);
  }
});

test('no workflow waits for an event GitHub refuses to deliver here', () => {
  // GitHub blocks pull_request_target in public repositories by default since
  // 2026-12-02. Agent Autopilot used it and failed to start on every pull
  // request for three weeks: no job, no log, nothing red that anyone reads.
  // Use pull_request, or workflow_run after an unprivileged signal.
  const offenders = readdirSync(join(ROOT, '.github', 'workflows')).filter((name) =>
    read(`.github/workflows/${name}`).split('\n').some((line) => !/^\s*#/.test(line) && /^\s+pull_request_target\b|^on:.*\bpull_request_target\b/.test(line)));
  assert.deepEqual(offenders, [], 'these workflows would never start');
});
