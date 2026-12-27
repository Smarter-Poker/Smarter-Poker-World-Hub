// LAW: going back to an older World Hub release is checked against the live
// database first (2026-12-25). Vercel can serve an older deployment at once; the
// database does not go back with it, and a release from before December 24, 2026
// kept its own list of terms, which would lock new players out again.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { namesIn, termsRouteAccepts, verdict, withoutComments } from '../scripts/release/check-world-hub-undo.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const CLIENT = '2026-12-25-b78e4875a8dde5a0';
const rpcs = Array.from({ length: 60 }, (_, i) => `fn_${i}`);
const release = () => ({ rpcs, tables: ['profiles'] });

test('it reads the names a release calls, one written on the next line included, and no storage bucket', () => {
  assert.deepEqual(namesIn("a.rpc('fn_one', {})\nb.rpc(\n  \"fn_two\")\nc.from('profiles')\nd.storage.from('avatars')\nArray.from(x)"),
    { rpcs: ['fn_one', 'fn_two'], tables: ['profiles'] });
  assert.deepEqual(namesIn(withoutComments(" * reads .from('table')\n// .rpc('fn_old')\n  x.from('profiles')")), { rpcs: [], tables: ['profiles'] });
});

test('a release with its own list of terms is refused once the client moves past it; today\'s route has none', () => {
  assert.equal(termsRouteAccepts("const CURRENT = '2026-12-23-18f2aacce0a36ac0';", CLIENT), false);
  assert.equal(termsRouteAccepts(`const CURRENT = '${CLIENT}';`, CLIENT), true);
  assert.equal(termsRouteAccepts(read('pages/api/club-arena/accept-tos.js'), CLIENT), true);
});

test('GO only when nothing it calls was taken away since and the terms pass; an empty read is UNKNOWN', () => {
  const base = { older: release(), missing: [], termsAccepted: true, revision: CLIENT };
  assert.equal(verdict(base).answer, 'GO');
  assert.deepEqual(verdict({ ...base, missing: ['function fn_gone'] }), { answer: 'NO-GO', problems: ['function fn_gone'] });
  assert.equal(verdict({ ...base, termsAccepted: false }).answer, 'NO-GO');
  assert.equal(verdict({ ...base, older: { rpcs: [], tables: [] } }).answer, 'UNKNOWN');
  // Release 8b00440e3a calls an old name only after the new one fails; the
  // database lacked it while that release was live, so it is no reason to refuse.
  assert.match(read('scripts/release/check-world-hub-undo.mjs'), /WHERE EXISTS \(SELECT 1 FROM lately WHERE lately\.sql ~\* \('\\\\m\(drop\|alter\)/);
});

test('the check never moves traffic, and the runbook checks before it goes back', () => {
  assert.doesNotMatch(read('scripts/release/check-world-hub-undo.mjs'), /api\.vercel\.com|execFileSync\('vercel'/);
  const runbook = read('docs/runbooks/10-undo-world-hub.md');
  assert.ok(runbook.indexOf('check-world-hub-undo.mjs <full sha>') < runbook.indexOf('request_rollback'));
  assert.match(read('docs/runbooks/01-deploy-failure.md'), /10-undo-world-hub\.md/);
});
