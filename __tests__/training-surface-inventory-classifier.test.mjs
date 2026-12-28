import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const inventory = JSON.parse(execFileSync(
  process.execPath,
  ['scripts/training-surface-inventory.mjs'],
  { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
));

const classificationFor = (file, name) =>
  inventory.classifications.possibleUnwiredFunctions.find(
    (entry) => entry.file === file && entry.name === name,
  );

// The inventory calls a function "unwired" when nothing names it, tests included,
// so this one answer needs every test. Every pull request has them (required:
// Browser: build contracts, and CHECK 24). Vercel's upload does not: it holds only
// the tests the build runs (.vercelignore), and there this could not tell.
const WHOLE_TEST_TREE = existsSync(join(ROOT, '__tests__/a-test-is-not-uploaded-unless-the-build-runs-it.law.test.mjs'));

test('live Training inventory has no unresolved marker review', () => {
  assert.equal(inventory.counts.markerPhaseReview, 0);
});

test('live Training inventory has no unresolved function review', { skip: !WHOLE_TEST_TREE && 'Vercel upload: most tests are not here, and each pull request judged this' }, () => {
  assert.equal(inventory.counts.functionPhaseReview, 0);
});

test('lazy lesson widgets retain runtime owners and removed duplicate drills stay removed', () => {
  const widgets = readFileSync(join(ROOT, 'src/components/training/academy/AcademyInlineWidgets.jsx'), 'utf8');
  const lessonCanvas = readFileSync(join(ROOT, 'src/components/training/academy/LessonCanvas.jsx'), 'utf8');
  assert.match(widgets, /export function InlineHandRankingsExplorer/);
  assert.match(lessonCanvas, /m\.InlineHandRankingsExplorer/);
  assert.match(lessonCanvas, /<InlineHandRankingsExplorer lang=\{courseLang\}\s*\/>/);
  assert.equal(classificationFor('src/components/training/academy/AcademyInlineWidgets.jsx', 'InlineTwoWaysToWin'), undefined);
  assert.doesNotMatch(widgets, /InlineTwoWaysToWin|Play The Ending/);
});

test('transport policy prefixes are inventoried separately from callable API routes', () => {
  assert.deepEqual(inventory.apiReferencePrefixes, [
    '/api/gto/',
    '/api/jarvis/',
    '/api/training/',
  ]);
  assert.deepEqual(inventory.gaps.missingApiPrefixDefinitions, []);

  const transport = inventory.sourceFiles.find(
    (entry) => entry.file === 'src/lib/training/boundedTrainingFetch.js',
  );
  assert.deepEqual(transport?.apiReferencePrefixes, inventory.apiReferencePrefixes);
  assert.deepEqual(transport?.apiReferences, []);
});

test('framework and audit-harness exports have explicit non-runtime dispositions', () => {
  for (const file of [
    'pages/hub/training/analyzer.js',
    'pages/hub/training/quiz-gauntlet.js',
  ]) {
    const entry = classificationFor(file, 'getServerSideProps');
    assert.equal(entry?.disposition, 'framework-entrypoint', file);
    assert.equal(entry?.review, 'accepted', file);
  }

  for (const [file, name, consumer] of [
    ['src/config/gameConfigs.js', 'getStackDepthNumber', 'scripts/game-catalog-check.js'],
    ['src/hooks/useGTOWScore.js', 'simulateGTOFrequencies', 'scripts/harness/suite-grading.js'],
    ['src/lib/training/handHistoryEntry.js', 'compactHandHistoryEntry', 'scripts/trainer-difficulty-check.js'],
    ['src/utils/trainingApiUtils.js', 'selectServedOptions', 'scripts/harness/suite-api.js'],
  ]) {
    const entry = classificationFor(file, name);
    assert.equal(entry?.disposition, 'test-or-audit-entrypoint', `${file}:${name}`);
    assert.equal(entry?.review, 'accepted', `${file}:${name}`);
    assert.deepEqual(entry?.externalReferenceFiles, [consumer], `${file}:${name}`);
  }

  const historicalStub = inventory.classifications.markers.find(
    (entry) => entry.file === 'src/lib/authUtils.js'
      && entry.kind === 'STUB'
      && entry.excerpt.includes('.ts stub shadowed'),
  );
  assert.equal(historicalStub?.disposition, 'historical-or-prohibition-comment');
  assert.equal(historicalStub?.review, 'accepted');

  for (const [file, name] of [
    ['src/config/hamburgerMenus.js', 'copyReferralLink'],
    ['src/config/worldMenuNavigation.js', 'getWorldMenuById'],
    ['src/config/worldMenuNavigation.js', 'getWorldMenuInventory'],
    ['src/lib/world-menu/navigationState.mjs', 'isWorldMenuHrefActive'],
  ]) {
    const entry = classificationFor(file, name);
    assert.equal(entry?.disposition, 'frozen-global-header-public-api', `${file}:${name}`);
    assert.equal(entry?.review, 'accepted', `${file}:${name}`);
  }
});

test('receipt placeholder words are classified as fail-closed secret guards', () => {
  const receiptMarkers = inventory.classifications.markers.filter(
    (entry) => entry.file === 'src/lib/training/gradingReceipt.mjs'
      || entry.file === 'src/lib/training/gradingReceiptSecret.mjs',
  );
  assert.equal(receiptMarkers.length, 5);
  for (const marker of receiptMarkers) {
    assert.equal(marker.disposition, 'secret-validation-guard');
    assert.equal(marker.review, 'accepted');
  }
});

test('reviewed unused exports stay removed instead of being allowlisted', () => {
  const removed = [
    ['pages/api/training/next-street.js', 'chooseDeterministicEducationalCard'],
    ['src/config/trainingConfig.js', 'checkLevelPassed'],
    ['src/config/trainingConfig.js', 'getDiamondReward'],
    ['src/stores/pageOverlayStore.js', 'closePageOverlay'],
    ['src/tutorials/index.js', 'listTutorialRoutes'],
    ['src/utils/trainingApiUtils.js', 'parseBoardFromHash'],
    ['src/utils/trainingApiUtils.js', 'extractPositionFromHash'],
    ['src/lib/mediaStreamSingleton.js', 'setTrackEnabled'],
  ];

  for (const [file, name] of removed) {
    const source = readFileSync(join(ROOT, file), 'utf8');
    assert.doesNotMatch(
      source,
      new RegExp(`\\b(?:export\\s+)?(?:async\\s+)?(?:function|const|let)\\s+${name}\\b`),
      `${file}:${name}`,
    );
  }
});

test('Spanish copy is classified before the inventory shortens long translations', () => {
  const file = 'src/content/academy/es/inlinePractice.es.mjs';
  const lines = readFileSync(join(ROOT, file), 'utf8').split('\n');
  const marker = inventory.classifications.markers.find((entry) =>
    entry.file === file && entry.kind === 'TODO' && lines[entry.line - 1].includes('todo el rango') && !/\btodo\b/i.test(entry.excerpt));
  assert.ok(marker);
  assert.equal(marker.disposition, 'spanish-learner-copy');
  assert.equal(marker.excerpt.length, 240);
});
