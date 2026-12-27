/**
 * LAW: DEPLOYED `Fixes-Alert:` TRAILERS AUTO-VERIFY MATCHING ALERTS IDEMPOTENTLY (2026-12-26).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractAlertFixRefsFromCommits,
  formatFixingReference,
  isCommitAncestorOf,
  parseFixesAlertTrailers,
  reconcileDeployedAlertFixes,
} from '../src/lib/ops/alertFixTrailers.mjs';
import { parseArgs, readGitCommits } from '../scripts/ops/reconcile-deployed-alert-fixes.mjs';

test('parseFixesAlertTrailers extracts single, multi-id, #prefixed, and multi-line trailers safely', () => {
  const msg = [
    'fix(digest): reconcile alert fixes (#4910)',
    '',
    'Fixes-Alert: 101, #202, 303',
    'fixes-alert: #202 404; not-an-id, 0, -5',
    'Signed-off-by: Dev <dev@smarter.poker>',
  ].join('\n');
  assert.deepEqual(parseFixesAlertTrailers(msg), [101, 202, 303, 404]);
  assert.deepEqual(parseFixesAlertTrailers(''), []);
  assert.deepEqual(parseFixesAlertTrailers('No trailer here'), []);
});

test('extractAlertFixRefsFromCommits binds PR references and ignores invalid SHAs', () => {
  const map = extractAlertFixRefsFromCommits([
    { sha: 'not-a-sha', message: 'Fixes-Alert: 999' },
    { sha: 'abcdef1234567', message: 'fix: handle timeout (#4912)\n\nFixes-Alert: 501, 502' },
  ]);
  assert.equal(map.size, 2);
  assert.equal(map.get(501).fixingPr, '#4912');
  assert.equal(map.get(502).commitSha, 'abcdef1234567');
  assert.equal(formatFixingReference({ fixingPr: '#4912', commitSha: 'abcdef1234567' }), 'Smarter-Poker-World-Hub#4912 (abcdef1234)');
});

test('isCommitAncestorOf fails closed on invalid SHAs or git failure', () => {
  assert.equal(isCommitAncestorOf('bad;rm -rf', 'abcdef1234'), false);
  assert.equal(isCommitAncestorOf('abcdef1234', 'abcdef1234'), true);
  assert.equal(isCommitAncestorOf('1111111', '2222222', { execGit: () => { throw new Error('not ancestor'); } }), false);
  assert.equal(isCommitAncestorOf('1111111', '2222222', { execGit: () => '' }), true);
});

test('reconcileDeployedAlertFixes transitions only open ancestor-verified alerts idempotently', async () => {
  const deployedSha = 'deadbeef1234567890abcdef1234567890abcdef';
  const liveCommit = '1111111111111111111111111111111111111111';
  const unmergedCommit = '2222222222222222222222222222222222222222';
  const dbRows = new Map([
    [10, { id: 10, status: 'firing', investigation_status: 'new', investigation: { owner: 'ops' } }],
    [11, { id: 11, status: 'firing', investigation_status: 'verified_fixed', investigation: { fixing_pr: '#4000' } }],
    [12, { id: 12, status: 'firing', investigation_status: 'historical', investigation: {} }],
    [99, { id: 99, status: 'firing', investigation_status: 'new', investigation: {} }], // unrelated
  ]);
  const updates = [];

  const supabase = {
    from(table) {
      assert.equal(table, 'operational_alert_events');
      return {
        select() {
          return {
            in(_col, ids) {
              return Promise.resolve({ data: ids.map((id) => dbRows.get(id)).filter(Boolean), error: null });
            },
          };
        },
        update(patch) {
          return {
            eq(_col, id) {
              return {
                not() {
                  updates.push({ id, patch });
                  const existing = dbRows.get(id);
                  if (existing && !['verified_fixed', 'historical'].includes(existing.investigation_status)) {
                    dbRows.set(id, { ...existing, ...patch });
                  }
                  return Promise.resolve({ error: null });
                },
              };
            },
          };
        },
      };
    },
  };

  const commits = [
    { sha: liveCommit, message: 'fix(ops): close live alerts (#4920)\n\nFixes-Alert: 10, 11, 12, 777' },
    { sha: unmergedCommit, message: 'wip: unmerged fix (#4921)\n\nFixes-Alert: 99' },
  ];

  // Dry run performs zero writes.
  const dry = await reconcileDeployedAlertFixes({
    supabase,
    deployedSha,
    commits,
    isAncestor: (sha) => sha === liveCommit,
    nowIso: '2026-12-26T20:00:00.000Z',
    dryRun: true,
  });
  assert.deepEqual(dry.updatedIds, [10]);
  assert.deepEqual(dry.alreadyClosedIds, [11, 12]);
  assert.deepEqual(dry.missingIds, [777]);
  assert.deepEqual(dry.skippedNonAncestors, [unmergedCommit]);
  assert.equal(updates.length, 0);

  // Live run updates only row 10 and preserves unrelated row 99 and already-verified row 11.
  const run1 = await reconcileDeployedAlertFixes({
    supabase,
    deployedSha,
    commits,
    isAncestor: (sha) => sha === liveCommit,
    nowIso: '2026-12-26T20:00:00.000Z',
  });
  assert.deepEqual(run1.updatedIds, [10]);
  assert.equal(updates.length, 1);
  assert.equal(dbRows.get(10).investigation_status, 'verified_fixed');
  assert.equal(dbRows.get(10).investigation.fixing_pr, 'Smarter-Poker-World-Hub#4920 (1111111111)');
  assert.equal(dbRows.get(10).investigation.verified_evidence.deployed_sha, deployedSha);
  assert.equal(dbRows.get(10).investigation.owner, 'ops');
  assert.equal(dbRows.get(11).investigation.fixing_pr, '#4000');
  assert.equal(dbRows.get(99).investigation_status, 'new');

  // Re-running is idempotent: zero additional updates.
  const run2 = await reconcileDeployedAlertFixes({
    supabase,
    deployedSha,
    commits,
    isAncestor: (sha) => sha === liveCommit,
    nowIso: '2026-12-26T20:05:00.000Z',
  });
  assert.deepEqual(run2.updatedIds, []);
  assert.deepEqual(run2.alreadyClosedIds, [10, 11, 12]);
  assert.equal(updates.length, 1);
});

test('CLI helpers parse args and git log records cleanly', () => {
  const args = parseArgs(['--deployed-sha', 'abcdef1', '--since', 'HEAD~10', '--dry-run', '--json']);
  assert.deepEqual(args, { deployedSha: 'abcdef1', since: 'HEAD~10', dryRun: true, json: true, repo: 'Smarter-Poker-World-Hub' });
  const commits = readGitCommits({
    deployedSha: 'abcdef1',
    execGit: () => '1111111\x1ffix: x (#1)\n\nFixes-Alert: 5\x1e',
  });
  assert.deepEqual(commits, [{ sha: '1111111', message: 'fix: x (#1)\n\nFixes-Alert: 5' }]);
});
