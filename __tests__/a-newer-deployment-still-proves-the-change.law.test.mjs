/**
 * A NEWER DEPLOYMENT THAT CONTAINS THE CHANGE STILL PROVES IT (2026-12-22)
 *
 * The signed-in live suites required production to serve exactly the pinned
 * commit, before and after the run. Merges land several times an hour, so the
 * Bankroll and Social Feed checks each failed twice on a healthy site because
 * a newer deployment had gone live. "Contains" is the rule; "could not tell"
 * is a failure, never a pass.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { servesRevision } from '../e2e/fixtures/servedRevision.mjs';

const A = 'a'.repeat(40), B = 'b'.repeat(40);
const answer = (status, body) => async () => ({ ok: status === 200, status, json: async () => body });
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

test('the pinned revision, or one that contains it, is accepted', async () => {
  assert.deepEqual(await servesRevision(A, A, { fetchImpl: () => assert.fail('no question to ask') }).then((r) => [r.ok, r.exact]), [true, true]);
  let asked;
  const newer = await servesRevision(A, B, { token: 't', fetchImpl: async (url, init) => { asked = { url, auth: init.headers.Authorization }; return { ok: true, status: 200, json: async () => ({ status: 'ahead' }) }; } });
  assert.deepEqual([newer.ok, newer.exact], [true, false]);
  assert.match(asked.url, new RegExp(`/compare/${A}\\.\\.\\.${B}`), 'pinned first, served second');
  assert.equal(asked.auth, 'Bearer t');
});

test('an older, unrelated or unreadable revision is refused and says why', async () => {
  for (const status of ['behind', 'diverged', undefined]) {
    const result = await servesRevision(A, B, { fetchImpl: answer(200, { status }) });
    assert.equal(result.ok, false);
    assert.match(result.detail, /does not contain/);
  }
  for (const status of [403, 404, 500]) {
    const result = await servesRevision(A, B, { fetchImpl: answer(status, { status: 'ahead' }) });
    assert.equal(result.ok, false);
    assert.match(result.detail, /could not tell/);
  }
  assert.equal((await servesRevision(A, B, { fetchImpl: async () => { throw new TypeError('x'); } })).ok, false);
  assert.equal((await servesRevision(A, null)).ok, false);
  assert.equal((await servesRevision('short', B)).ok, false);
});

test('no signed-in live suite requires the exact commit again', () => {
  for (const file of ['e2e/bankroll-live.spec.ts', 'e2e/bankroll-write-live.spec.ts', 'e2e/training-pushfold-live.spec.ts', 'scripts/ci/social-feed-normal-live-check.mjs']) {
    const source = read(file);
    assert.ok(source.split('await servesRevision(').length - 1 >= 1, file);
    assert.doesNotMatch(source, /\.sha[^\n]*\)\.toBe\(EXPECTED_SHA\)|assert\.equal\(body\.commitSha, expectedSha\)/, file);
  }
});
