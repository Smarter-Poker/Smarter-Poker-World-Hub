// ----------------------------------------------------------------------------
// THE TRAINING REVIEW LEDGER IS NOT PARSED BY WEBPACK (law, 2026-12-27)
//
// Vercel Build Parity on PR #4926 job 160955609285 died during the Next.js
// webpack server compile:
//
//   FATAL ERROR: Ineffective mark-compacts near heap limit
//   Allocation failed - JavaScript heap out of memory
//   Next.js webpack worker (server) exited with code: null and signal: SIGABRT
//
// The same tree passed on an empty-commit rerun. Tree PSS was 5,467 MB, under
// the 6,000 MB ceiling, so the 16 GB runner was not out of RAM. The server
// worker hit the 4,096 MB V8 heap cap. NODE_OPTIONS reached the worker
// (Node 24 default heap on that runner is ~2.2 GB; the worker used 3.3 GB).
// Raising the cap is forbidden: Vercel Standard is 8 GB, and a larger heap
// lets V8 defer collection until the container SIGKILLs the build.
//
// Cause: questionReviewGate.mjs is imported by the Training APIs, and it
// statically imported approvedQuestionReviews.mjs (1.3 MB) which imported
// catalogExerciseReviews.mjs (2.8 MB). Webpack parsed ~4 MB of nested object
// literals into the server graph. Cold cache plus GC fragmentation made the
// abort intermittent. The records now live in JSON and are read at runtime.
// ----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { APPROVED_TRAINING_QUESTION_REVIEWS } from '../src/lib/training/approvedQuestionReviews.mjs';
import { catalogExerciseReviews } from '../src/lib/training/catalogExerciseReviews.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

test('the review ledger loaders stay tiny and read JSON at runtime', () => {
  for (const file of [
    'src/lib/training/approvedQuestionReviews.mjs',
    'src/lib/training/catalogExerciseReviews.mjs',
    'src/lib/training/readTrainingReviewLedger.mjs',
  ]) {
    const size = statSync(join(ROOT, file)).size;
    assert.ok(size < 4_000, `${file} is ${size} bytes; a loader must not carry the ledger`);
    const source = read(file);
    assert.doesNotMatch(source, /"reviewId":/, `${file} must not embed review records`);
  }
  const approved = read('src/lib/training/approvedQuestionReviews.mjs');
  const catalog = read('src/lib/training/catalogExerciseReviews.mjs');
  assert.match(approved, /readApprovedQuestionReviewsJson\(\)/);
  assert.match(catalog, /readCatalogExerciseReviewsJson\(\)/);
  assert.doesNotMatch(approved, /from '\.\/catalogExerciseReviews\.mjs'/);
  const reader = read('src/lib/training/readTrainingReviewLedger.mjs');
  assert.match(reader, /import\.meta\.url/, 'nft traces the source sibling JSON from import.meta.url');
  assert.match(reader, /approvedQuestionReviews\.json/);
  assert.match(reader, /catalogExerciseReviews\.json/);
  assert.match(reader, /process\.cwd\(\)/, 'bundled import.meta.url would miss the JSON next to the source');
  assert.match(reader, /readFileSync/);
  assert.doesNotMatch(reader, /readLedgerJson\(/,
    'a helper that takes a file name is a dynamic path');
  assert.doesNotMatch(reader, /join\(process\.cwd\(\),\s*'src',\s*'lib',\s*'training',\s*fileName\)/,
    'a dynamic file name plus process.cwd() made nft glob the repo and OOM the static-page trace law');
  assert.match(reader, /join\(process\.cwd\(\), 'src', 'lib', 'training', 'approvedQuestionReviews\.json'\)/);
  assert.match(reader, /join\(process\.cwd\(\), 'src', 'lib', 'training', 'catalogExerciseReviews\.json'\)/);
  assert.doesNotMatch(reader, /from ['"]\.\/.*\.json['"]/);
});

test('the JSON ledgers are the source of truth and still load the same records', () => {
  const approvedJson = JSON.parse(read('src/lib/training/approvedQuestionReviews.json'));
  const catalogJson = JSON.parse(read('src/lib/training/catalogExerciseReviews.json'));
  assert.equal(catalogJson.length, 2400);
  assert.equal(approvedJson.reviews.length, 3297);
  assert.equal(catalogExerciseReviews.length, 2400);
  assert.equal(APPROVED_TRAINING_QUESTION_REVIEWS.reviews.length, 3297);
  assert.equal(APPROVED_TRAINING_QUESTION_REVIEWS.contractVersion, 'training-question-review.1');
  assert.equal(catalogExerciseReviews[0].reviewId, catalogJson[0].reviewId);
  assert.equal(
    APPROVED_TRAINING_QUESTION_REVIEWS.reviews.at(-1).reviewId,
    approvedJson.reviews.at(-1).reviewId
  );
  assert.ok(statSync(join(ROOT, 'src/lib/training/approvedQuestionReviews.json')).size > 3_000_000);
  assert.ok(statSync(join(ROOT, 'src/lib/training/catalogExerciseReviews.json')).size > 2_000_000);
});

test('Training APIs ship the runtime ledgers, and the parity job names a heap OOM', () => {
  const cfg = read('next.config.js');
  assert.match(cfg, /'pages\/api\/training\/\*\*':\s*\[[^\]]*approvedQuestionReviews\.json/);
  assert.match(cfg, /catalogExerciseReviews\.json/);
  const gate = read('src/lib/training/questionReviewGate.mjs');
  assert.match(gate, /from '\.\/approvedQuestionReviews\.mjs'/);
  const sampler = read('scripts/ci/measure-build-memory.py');
  assert.match(sampler, /JavaScript heap out of memory/);
  assert.match(sampler, /HEAP OOM/);
  assert.match(sampler, /4,096 MB V8 heap cap/);
  const build = JSON.parse(read('package.json')).scripts['build:vercel'];
  assert.match(build, /--max-old-space-size=4096/);
});
