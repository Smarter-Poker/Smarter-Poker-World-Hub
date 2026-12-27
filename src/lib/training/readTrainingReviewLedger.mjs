// Runtime reader for the Training review ledgers (2026-12-27).
//
// The approved-question ledger is about 4 MB of nested records. When those
// records lived as JavaScript object literals, webpack parsed them into the
// server compilation graph of every Training API that asks the review gate.
// The Vercel Build Parity job then died with "JavaScript heap out of memory"
// in the Next.js webpack server worker under the 4,096 MB heap cap.
//
// Keep the records in JSON and read them here. Webpack never walks the
// ledger AST. Paths are literal so @vercel/nft traces the two JSON files
// instead of globbing the repo from process.cwd() plus a dynamic name.
// After webpack bundles this module, import.meta.url points at the chunk,
// so a missing sibling falls back to the traced project path.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SOURCE_DIR = dirname(fileURLToPath(import.meta.url));

export function readApprovedQuestionReviewsJson() {
  const besideSource = join(SOURCE_DIR, 'approvedQuestionReviews.json');
  try {
    return JSON.parse(readFileSync(besideSource, 'utf8'));
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
  return JSON.parse(readFileSync(join(process.cwd(), 'src', 'lib', 'training', 'approvedQuestionReviews.json'), 'utf8'));
}

export function readCatalogExerciseReviewsJson() {
  const besideSource = join(SOURCE_DIR, 'catalogExerciseReviews.json');
  try {
    return JSON.parse(readFileSync(besideSource, 'utf8'));
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
  return JSON.parse(readFileSync(join(process.cwd(), 'src', 'lib', 'training', 'catalogExerciseReviews.json'), 'utf8'));
}
