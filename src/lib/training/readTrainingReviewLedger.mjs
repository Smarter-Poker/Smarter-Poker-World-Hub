// Runtime reader for the Training review ledgers (2026-12-27).
//
// The approved-question ledger is about 4 MB of nested records. When those
// records lived as JavaScript object literals, webpack parsed them into the
// server compilation graph of every Training API that asks the review gate.
// The Vercel Build Parity job then died with "JavaScript heap out of memory"
// in the Next.js webpack server worker under the 4,096 MB heap cap.
//
// Keep the records in JSON and read them here. Webpack never walks the
// ledger AST. process.cwd() is the project root on Vercel and in next build;
// import.meta.url is rewritten once the loader is bundled.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const LEDGER_DIR = ['src', 'lib', 'training'];

export function readTrainingReviewLedger(fileName) {
  const path = join(process.cwd(), ...LEDGER_DIR, fileName);
  return JSON.parse(readFileSync(path, 'utf8'));
}
