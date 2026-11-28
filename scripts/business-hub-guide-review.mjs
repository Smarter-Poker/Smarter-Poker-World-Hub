#!/usr/bin/env node
/**
 * Business Hub guide content review: one committed record per sealed input.
 *
 * Every path in REVIEWED_INPUTS has exactly one record at
 * docs/business-hub-guide-review/<path with "/" replaced by "__">.json:
 *
 *   { "input": "<path>", "sha256": "<hex>", "reviewedAt": "YYYY-MM-DD", "guideVersion": "<GUIDE_VERSION>" }
 *
 * When a sealed input changes, __tests__/business-hub-guide.test.mjs fails
 * until someone reviews the guide's claims against it (docs/business-hub-guide.md)
 * and commits a refreshed record. One file per input means two teams editing
 * two different pages touch two different record files and never conflict.
 *
 *   node scripts/business-hub-guide-review.mjs --check
 *   node scripts/business-hub-guide-review.mjs --refresh pages/hub/training.js [more paths]
 *
 * --refresh is the explicit acknowledgement: run it only after the review.
 */
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

export const REVIEW_DIR = 'docs/business-hub-guide-review';

// The sealed inputs. Adding one: append it here, review it, then --refresh it.
export const REVIEWED_INPUTS = Object.freeze([
  'pages/terms.js',
  'pages/legal/official-rules.js',
  'src/components/landing/LandingProductSummary.js',
  'src/lib/businessHubGuide.mjs',
  'pages/about.js',
  'src/lib/businessHubJourney.mjs',
  'pages/hub/commander/index.js',
  'pages/hub/bankroll-manager.js',
  'pages/hub/training.js',
  'pages/hub/poker-near-me/lobby.js',
]);

export const recordFileName = input => `${input.split('/').join('__')}.json`;
export const recordPath = input => `${REVIEW_DIR}/${recordFileName(input)}`;
// Hash the UTF-8 text exactly as the original single-file seal did.
export const hashText = text => createHash('sha256').update(text).digest('hex');

/**
 * Pure verification. `files` maps record file name -> raw JSON text;
 * `readInput(path)` returns the input's current text. Returns a list of
 * problems; an empty list means every sealed input is reviewed as it stands.
 */
export function verifyReviewRecords({ declared = REVIEWED_INPUTS, files, readInput }) {
  const problems = [];
  const seen = new Set();
  for (const [name, raw] of Object.entries(files)) {
    let record;
    try { record = JSON.parse(raw); } catch { problems.push(`${name}: not valid JSON`); continue; }
    const keys = Object.keys(record || {}).sort().join(',');
    if (keys !== 'guideVersion,input,reviewedAt,sha256') { problems.push(`${name}: record must hold exactly input, sha256, reviewedAt, guideVersion`); continue; }
    if (recordFileName(record.input) !== name) { problems.push(`${name}: file name does not match its input ${record.input}`); continue; }
    if (!declared.includes(record.input)) { problems.push(`${name}: orphan record, ${record.input} is not a declared input`); continue; }
    if (!/^[0-9a-f]{64}$/.test(record.sha256)) problems.push(`${name}: sha256 must be 64 lowercase hex characters`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(record.reviewedAt)) problems.push(`${name}: reviewedAt must be YYYY-MM-DD`);
    if (typeof record.guideVersion !== 'string' || !record.guideVersion) problems.push(`${name}: guideVersion is required`);
    seen.add(record.input);
    const current = hashText(readInput(record.input));
    if (current !== record.sha256) {
      problems.push(`${record.input} changed. Review guide/agent claims and changed-topic tests using docs/business-hub-guide.md, then run node scripts/business-hub-guide-review.mjs --refresh ${record.input}`);
    }
  }
  for (const input of declared) if (!seen.has(input)) problems.push(`${input} has no review record at ${recordPath(input)}`);
  return problems;
}

export function readRecordFiles(root) {
  const dir = join(root, REVIEW_DIR);
  if (!existsSync(dir)) return {};
  return Object.fromEntries(readdirSync(dir).filter(n => n.endsWith('.json')).map(n => [n, readFileSync(join(dir, n), 'utf8')]));
}

export function checkRepo(root) {
  return verifyReviewRecords({ files: readRecordFiles(root), readInput: p => readFileSync(join(root, p), 'utf8') });
}

async function main(argv) {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const [mode, ...paths] = argv;
  if (mode === '--check') {
    const problems = checkRepo(root);
    for (const p of problems) console.error(p);
    if (problems.length) process.exit(1);
    console.log(`${REVIEWED_INPUTS.length} sealed inputs reviewed as they stand.`);
    return;
  }
  if (mode === '--refresh' && paths.length) {
    const { GUIDE_VERSION } = await import('../src/lib/businessHubGuide.mjs');
    const reviewedAt = new Date().toISOString().slice(0, 10);
    for (const input of paths) {
      if (!REVIEWED_INPUTS.includes(input)) { console.error(`${input} is not a declared input; add it to REVIEWED_INPUTS first.`); process.exit(1); }
      const record = { input, sha256: hashText(readFileSync(join(root, input), 'utf8')), reviewedAt, guideVersion: GUIDE_VERSION };
      writeFileSync(join(root, recordPath(input)), `${JSON.stringify(record, null, 2)}\n`);
      console.log(`wrote ${recordPath(input)}`);
    }
    return;
  }
  console.error('usage: business-hub-guide-review.mjs --check | --refresh <path> [path...]');
  process.exit(2);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main(process.argv.slice(2));
