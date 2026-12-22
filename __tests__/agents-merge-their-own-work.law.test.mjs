// Owner ruling 2026-12-14. Agents push, merge, publish and verify their own
// work after genuine required checks pass. Never fake independent approval.
// This law removes only the separate-session dependency, not security testing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sharedRunTestFiles } from './helpers/shared-run.mjs';
import { existsSync, readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const check = 'scripts/ci/check-sensitive-paths-reviewed.mjs';

test('the obsolete reviewer module and mandatory session approval are absent', () => {
  assert.equal(existsSync(join(ROOT, 'scripts/ci/independent-security-review.mjs')), false);
  assert.doesNotMatch(read(check), /evaluateIndependentReview|authorSessions|fetchPullRequestEvidence|filesNeedingIndependentReview|Independent security review:\s*ACCEPT/);
  assert.doesNotMatch(read('.github/CODEOWNERS'), /^#\s*independent-review\s*:/m);
  assert.doesNotMatch(read('.github/pull_request_template.md'), /Independent security review:\s*ACCEPT/);
  assert.doesNotMatch(read('.github/workflows/build-safety-gate.yml'), /independent-security-review\.test\.mjs/);
  assert.match(read('.github/workflows/build-safety-gate.yml'), /node --test __tests__\/agents-merge-their-own-work\.law\.test\.mjs/);
  assert.ok(sharedRunTestFiles().includes('agents-merge-their-own-work.law.test.mjs'), 'the shared run (_test-guards-exist) imports this law by discovery');
});

test('sensitive money, auth, migration and CI paths still refuse missing or placeholder review, and accept a filled author review without external session evidence', () => {
  const dir = mkdtempSync(join(tmpdir(), 'author-review-'));
  try {
    const files = join(dir, 'files');
    const body = join(dir, 'body');
    for (const file of ['pages/api/rewards/example.js', 'pages/api/auth/example.js', 'supabase/migrations/example.sql', '.github/workflows/example.yml', 'scripts/ci/check-sensitive-paths-reviewed.mjs']) {
      writeFileSync(files, file + '\n');
      for (const value of ['', '## Security review:\nTODO\n', '## Security review:\nReviewed permissions, bounded operations and the existing refusal tests; no privilege escalation or new grant.\n']) {
        writeFileSync(body, value);
        const result = spawnSync(process.execPath, [join(ROOT, check), '--files', files, '--body', body], { cwd: ROOT, encoding: 'utf8' });
        assert.equal(result.status, value.includes('Reviewed permissions') ? 0 : 1, file + ': ' + result.stdout + result.stderr);
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
