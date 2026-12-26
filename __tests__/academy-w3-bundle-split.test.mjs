/**
 * POKER ACADEMY WAVE 3 — ROUTE BUNDLE HEADROOM & LAZY SPLIT GUARD
 * ===========================================================================
 * Pins the Wave 3 code-splitting improvements across the six Academy routes
 * that previously sat at 0.0–4.0 KB headroom because they statically imported
 * `PageTransition` (shipping ~117.5 KB of unused framer-motion JS even with
 * `disableInitialAnimation`) and heavy post-interaction components.
 * ===========================================================================
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const STATIC_WRAPPER_ROUTES = [
  'pages/hub/training/academy/index.js',
  'pages/hub/training/academy/felt-lab.js',
  'pages/hub/training/academy/duel/[code].js',
  'pages/hub/training/academy/exam/[examId].js',
  'pages/hub/training/academy/verify/[code].js',
];

test('all five slimmed Academy routes use the static wrapper instead of bundling unused framer-motion PageTransition', () => {
  for (const rel of STATIC_WRAPPER_ROUTES) {
    const src = read(rel);
    assert.doesNotMatch(
      src,
      /import\s+PageTransition\s+from/,
      `${rel} must not statically import PageTransition when animations are disabled`
    );
    assert.doesNotMatch(
      src,
      /<PageTransition\b/,
      `${rel} must not render <PageTransition> when using the static div wrapper`
    );
    assert.match(
      src,
      /const STATIC_PAGE_STYLE = \{ width: '100%', minHeight: '100dvh' \};/,
      `${rel} must preserve the static full-viewport wrapper style`
    );
    assert.match(
      src,
      /<div style=\{STATIC_PAGE_STYLE\}>/,
      `${rel} must wrap its output in the static div wrapper`
    );
  }
});

test('exam/[examId].js defers InlineLingoHighlighter on demand with an instant plain-text fallback', () => {
  const src = read('pages/hub/training/academy/exam/[examId].js');
  assert.doesNotMatch(
    src,
    /^import\s+InlineLingoHighlighter\s+from/m,
    'exam/[examId].js must not statically bundle InlineLingoHighlighter and the full glossary'
  );
  assert.match(
    src,
    /import\('\.\.\/\.\.\/\.\.\/\.\.\/\.\.\/src\/components\/training\/academy\/InlineLingoHighlighter'\)/,
    'exam/[examId].js must dynamically import InlineLingoHighlighter when graded explanations open'
  );
  assert.match(
    src,
    /<ExamExplanationText text=\{r\.explanation \|\| ''\} \/>/,
    'exam/[examId].js must render explanations through ExamExplanationText'
  );
  assert.match(
    src,
    /return <span style=\{\{ display: 'inline' \}\}>\{text\}<\/span>;/,
    'ExamExplanationText must render immediate plain-text fallback while the highlighter chunk loads'
  );
});

test('felt-lab.js loads AcademySpotReport dynamically and verify/[code].js preserves SSR certificate rendering', () => {
  const feltLab = read('pages/hub/training/academy/felt-lab.js');
  assert.doesNotMatch(
    feltLab,
    /^import\s+AcademySpotReport\s+from/m,
    'felt-lab.js must not statically bundle AcademySpotReport'
  );
  assert.match(
    feltLab,
    /const AcademySpotReport = dynamic\(\s*\(\) => import\('\.\.\/\.\.\/\.\.\/\.\.\/src\/components\/training\/academy\/AcademySpotReport'\),\s*\{ ssr: false \}\s*\);/,
    'felt-lab.js must load AcademySpotReport via next/dynamic with ssr: false'
  );

  const verify = read('pages/hub/training/academy/verify/[code].js');
  assert.match(verify, /export async function getServerSideProps\(/);
  assert.match(
    verify,
    /<GraduationCertificateCard certificate=\{certificate\} publicReadOnlyView showStandaloneActions=\{false\} \/>/,
    'verify/[code].js must preserve server-rendered public certificate card markup'
  );
});

test('check-academy-bundle-budget.mjs locks in the Wave 3 tightened route ceilings', () => {
  const budget = read('scripts/ci/check-academy-bundle-budget.mjs');
  const expectedCeilings = [
    ["'/hub/training/academy'", 309],
    ["'/hub/training/academy/[phaseId]/[courseId]'", 311],
    ["'/hub/training/academy/felt-lab'", 155],
    ["'/hub/training/academy/duel/[code]'", 86],
    ["'/hub/training/academy/exam/[examId]'", 215],
    ["'/hub/training/academy/verify/[code]'", 185],
    ["'/hub/poker-academy'", 309],
    ["'/admin/academy-analytics'", 60],
  ];
  for (const [routeLiteral, maxKb] of expectedCeilings) {
    const pattern = new RegExp(`route:\\s*${routeLiteral.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')},\\s*maxPageOnlyKb:\\s*(\\d+)`);
    const match = budget.match(pattern);
    assert.ok(match, `Budget entry missing for ${routeLiteral}`);
    assert.ok(
      Number(match[1]) <= maxKb,
      `Expected ceiling for ${routeLiteral} <= ${maxKb} KB, found ${match[1]} KB`
    );
  }
});

test('the Help button other pages share carries no Bankroll help text', () => {
  // It once held every Bankroll page's guide, so each Academy visitor downloaded
  // 7 KB they could never see and the Academy home pages went over their ceiling.
  const button = read('src/components/bankroll/BankrollHelp.jsx');
  assert.doesNotMatch(button, /bankrollGuides|European Central Bank|W-2G/);
  assert.match(read('src/components/bankroll/BankrollImageHeader.jsx'), /guide=\{BANKROLL_GUIDES\[section\]\}/);
  assert.doesNotMatch(read('src/components/training/academy/AcademyShellHeader.jsx'), /bankrollGuides|BankrollImageHeader/);
});
