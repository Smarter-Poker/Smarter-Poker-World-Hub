/**
 * LAW: `.husky/pre-push` RUNS THE LIVE-SCHEMA CONTRACT GATE (2026-12-26).
 *
 * Ensures pushes touching migrations, the schema manifest, or app code under
 * `src/` or `pages/` run `scripts/ci/test-world-hub-schema-contract.mjs`
 * locally before reaching CI, while skipping gracefully only when
 * `node_modules` is absent or no relevant paths changed.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const PRE_PUSH_PATH = new URL('../.husky/pre-push', import.meta.url);

test('.husky/pre-push invokes scripts/ci/test-world-hub-schema-contract.mjs for schema/app changes', () => {
  const src = readFileSync(PRE_PUSH_PATH, 'utf8');
  assert.match(src, /scripts\/ci\/test-world-hub-schema-contract\.mjs/, 'pre-push must invoke test-world-hub-schema-contract.mjs');
  assert.match(src, /\[ -d "\$ROOT\/node_modules" \]/, 'pre-push must guard on node_modules presence');
  assert.match(
    src,
    /git diff --name-only origin\/main\.\.\.HEAD -- supabase\/migrations scripts\/ci\/world-hub-schema-manifest\.json src pages/,
    'pre-push must gate schema contract check on migrations, manifest, src, and pages',
  );
});
