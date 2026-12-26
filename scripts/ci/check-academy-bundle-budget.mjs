#!/usr/bin/env node
/**
 * Poker Academy First-Load Page-Entry JS Bundle Budget Ratchet
 * ═══════════════════════════════════════════════════════════════════════════
 * Reads `.next/build-manifest.json` produced by `npm run build:vercel` and
 * enforces page-specific JS chunk ceilings (excluding shared `_app` chunks)
 * so our dynamic phase/card code splits never silently regress.
 *
 * Usage:
 *   node scripts/ci/check-academy-bundle-budget.mjs
 *   node scripts/ci/check-academy-bundle-budget.mjs --help
 * ═══════════════════════════════════════════════════════════════════════════
 */

import fs from 'node:fs';
import path from 'node:path';

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log(
    [
      'Usage: node scripts/ci/check-academy-bundle-budget.mjs',
      '',
      'Reads .next/build-manifest.json and enforces raw JS bundle ceilings on',
      'Zero-to-Hero Poker Academy route-specific page chunks (after npm run build:vercel).',
    ].join('\n')
  );
  process.exit(0);
}

const ROOT = process.cwd();
const NEXT_DIR = path.join(ROOT, '.next');
const MANIFEST_PATH = path.join(NEXT_DIR, 'build-manifest.json');

if (!fs.existsSync(MANIFEST_PATH)) {
  console.error(
    `[academy-bundle-budget] Missing ${MANIFEST_PATH}. Run "npm run build:vercel" first.`
  );
  process.exit(1);
}

const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
const pages = manifest.pages || {};
const appChunks = new Set(Array.isArray(pages['/_app']) ? pages['/_app'] : []);

// Protective raw JS byte budgets (page-specific chunks excluding shared /_app)
// 2026-12-09: the course reader rose to 314 KB, the Felt Lab to 256 KB and the
// certificate page to 281 KB with the lesson registry (every Academy page now
// resolves lessons by topic), the Spanish course toggle and interface text,
// the course test-out and the per-lesson practice tools. The Felt Lab was
// first cut back by 22 KB (the phase practice hands and Academy device
// preferences now load only when a practice session opens), and the
// ceilings were raised by the measured remainder plus about 5 KB, not more.
// 2026-12-10: the course reader rose to 347 KB with an interactive activity
// on every teaching page (the generator, its hand evaluator and the activity
// component, all needed offline) and the shared lesson video player. The
// authored activity library was moved out of the bundle first (it had taken
// the page to 1,062 KB; each lesson's activities now load as a small JSON
// file). The exam page rose to 317 KB with server-issued attempts and the
// language-switch guard, and the certificate page to 286 KB through the shared
// Academy chunk. Ceilings were raised by the measured remainder plus about
// 5 KB, as before.
// 2026-12-11: the course reader rose to 354.3 KB with the read-along marks,
// the Text Size setting, card names that say where each card sits and Ask
// About This Page. Ask About This Page, the read-along highlighter and the
// next-page prefetch were moved out of the first load first (352.4 KB
// measured after), so the ceiling rises by that 0.4 KB plus about 3 KB.
// 2026-12-11 (PR #3900): the fourteen re-made Course 1 clips add about 2 KB to
// the course page (352.3 KB measured on their own): their transcripts, which must equal their
// captions, are about 1.7 KB longer than the old ones in lessonVideos.json and
// academyBonusVideos.json, which the inline video button bundles, plus the
// English-only caption list. Together with the change above they stay inside
// the 356 KB ceiling.
// 2026-12-11 (PR #3937): every Course 1 clip is now rendered in-house, so each
// of the 68 clips carries its render's cache revision (clipRevisions.mjs, about
// 2.5 KB) and the English-only caption list names 43 clips. The course page
// measured 358.6 KB and the exam page 322.3 KB (0.3 KB over) in CI; the
// ceilings rise to the measurement plus about 1.5 KB.
// 2026-12-11 (PR #3935): the course reader fell from 355.9 KB to 306.3 KB,
// both measured by this check in CI that day (355.9 KB on the pull requests
// #3912 and #3923 before this change, 306.3 KB on #3935 with it). The page
// activities (the activity component, the generator with its hand evaluator
// and the activity index) and the glossary highlighter now load after the page
// instead of with it; the offline chapter manifest still lists their chunks.
// #3937 (above) adds about 2.7 KB to this page, so with both the page is
// about 309 KB. The ceiling is lowered from 360 KB to 314 KB, that size plus
// about 4 KB, so the saving cannot be spent without this check failing.
// 2026-12-12 (Wave 3, W3-A): replaced unused `PageTransition disableInitialAnimation`
// (which statically bundled ~117.5 KB of framer-motion while rendering an
// ordinary static div, matching the pattern already used on [phaseId]/[courseId].js)
// across academy/index.js, felt-lab.js, duel/[code].js, exam/[examId].js, and
// verify/[code].js; also deferred InlineLingoHighlighter on exam/[examId].js
// and AcademySpotReport on felt-lab.js. Measured raw page-only JS in
// `npm run build:vercel`:
//   /hub/training/academy: 416.0 -> 298.7 KB (ceiling 420 -> 312 KB)
//   /hub/poker-academy:    416.1 -> 298.8 KB (ceiling 420 -> 312 KB)
//   /hub/training/academy/felt-lab:      259.2 -> 141.1 KB (ceiling 260 -> 155 KB)
//   /hub/training/academy/duel/[code]:   190.2 ->  72.0 KB (ceiling 210 ->  86 KB)
//   /hub/training/academy/exam/[examId]: 324.0 -> 200.7 KB (ceiling 324 -> 215 KB)
//   /hub/training/academy/verify/[code]: 290.5 -> 172.3 KB (ceiling 291 -> 185 KB)
// 2026-12-26: the two Academy home pages reached 312.3 and 312.4 KB on main:
// #4852 and #4873 each fitted alone and did not fit together. The room came
// from the Help button they share with the Bankroll, which carried every
// Bankroll page's help text (7 KB) to every Academy visitor. The text now
// lives in bankrollGuides.mjs, and those two ceilings fall by 3 KB (305.2 and
// 305.3 KB measured) so the saving
// cannot be spent unseen.
const ROUTE_BUDGETS_KB = [
  { route: '/hub/training/academy', maxPageOnlyKb: 309 },
  { route: '/hub/training/academy/[phaseId]/[courseId]', maxPageOnlyKb: 314 },
  { route: '/hub/training/academy/felt-lab', maxPageOnlyKb: 155 },
  { route: '/hub/training/academy/duel/[code]', maxPageOnlyKb: 86 },
  { route: '/hub/training/academy/exam/[examId]', maxPageOnlyKb: 215 },
  { route: '/hub/training/academy/verify/[code]', maxPageOnlyKb: 185 },
  { route: '/hub/poker-academy', maxPageOnlyKb: 309 },
  { route: '/admin/academy-analytics', maxPageOnlyKb: 60 },
];

let failed = false;
console.log('Poker Academy First-Load Page-Specific JS Bundle Budget:');

for (const { route, maxPageOnlyKb } of ROUTE_BUDGETS_KB) {
  const chunks = Array.isArray(pages[route]) ? pages[route] : null;
  if (!chunks) {
    console.error(`  FAIL: Route "${route}" not found in .next/build-manifest.json`);
    failed = true;
    continue;
  }

  const uniquePageOnly = [...new Set(chunks)].filter(
    (c) => c.endsWith('.js') && !appChunks.has(c)
  );
  let totalBytes = 0;
  for (const relChunk of uniquePageOnly) {
    const absPath = path.join(NEXT_DIR, relChunk);
    if (fs.existsSync(absPath)) {
      totalBytes += fs.statSync(absPath).size;
    }
  }
  const kb = Number((totalBytes / 1024).toFixed(1));
  const status = kb <= maxPageOnlyKb ? 'PASS' : 'FAIL';
  console.log(
    `  ${status}: ${route} -> ${kb} KB raw (${uniquePageOnly.length} page chunks, ceiling ${maxPageOnlyKb} KB)`
  );
  if (kb > maxPageOnlyKb) {
    failed = true;
  }
}

if (failed) {
  console.error('\n[academy-bundle-budget] One or more Academy routes exceeded their JS budget.');
  process.exit(1);
}

console.log('\n[academy-bundle-budget] All Academy routes are within First-Load JS budgets!');
