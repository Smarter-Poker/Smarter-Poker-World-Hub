// LAW (2026-12-25): a new test file does not count against Vercel's upload
// ceiling. Uploading every test by default filled it four times in December
// (7, 14, 16, 17), and each time the next pull request was refused whatever it
// changed. The other half, that a test the build DOES run is uploaded, is
// vercel-build-test-deps-survive-vercelignore.law.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createVercelIgnoreMatcher } from '../scripts/ci/check-vercelignore-parity.mjs';

test('a test nobody added to build:vercel stays out of the upload', () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const { isIgnored } = createVercelIgnoreMatcher(readFileSync(new URL('../.vercelignore', import.meta.url), 'utf8'), { repoRoot: root });
  for (const name of ['a-new-rule.law', 'the-next-thing', 'signup-something-new', 'admin-new-page', 'world-anything']) {
    assert.equal(isIgnored(`__tests__/${name}.test.mjs`), true, `${name} would be uploaded; never restore a blanket !/__tests__/*.test.mjs`);
  }
  assert.equal(isIgnored('__tests__/training-standalone-concept-delivery.test.mjs'), false);
});

test('the one build check that needs every test is skipped only in the upload', () => {
  const source = readFileSync(new URL('training-surface-inventory-classifier.test.mjs', import.meta.url), 'utf8');
  assert.ok(source.includes("existsSync(join(ROOT, '__tests__/a-test-is-not-uploaded-unless-the-build-runs-it.law.test.mjs'))"), 'renaming this file would silence that check everywhere');
  const gate = readFileSync(new URL('../.github/workflows/build-safety-gate.yml', import.meta.url), 'utf8');
  assert.match(gate, /npm run test:training:phase6-authority/, 'a required check must run it on the whole tree');
});
