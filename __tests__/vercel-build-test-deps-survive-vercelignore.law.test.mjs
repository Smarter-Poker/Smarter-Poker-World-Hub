// ----------------------------------------------------------------------------
// VERCEL BUILD & .VERCELIGNORE DEPLOY PARITY (law, 2026-11-28, incident 86bcafc1)
//
// Vercel strips every path matched by `.vercelignore` BEFORE running
// `npm run build:vercel`. On 2026-11-28:
//   - #3360 imported `__tests__/helpers/postgres-scratch.mjs` from three
//     `build:vercel` tests while `.vercelignore` dropped `/__tests__/helpers/`.
//   - #3374 hashed `.agent/art/store-headers/*.jpg` from
//     `store-header-art-manifest.test.mjs` while `.vercelignore` dropped
//     `/.agent/art/`.
// Both PRs passed 100% of CI checks because `CHECK 28`, `CHECK 29`,
// `Vercel Build Parity (webpack)`, and `pre-push-js-safety.sh` all ran on the
// un-filtered Git checkout without applying `.vercelignore`.
//
// This fortress proves:
//   1. Exact Vercel `.vercelignore` semantics (npm `ignore` + top-down
//      directory pruning, independent of `.gitignore`) pass on the real repo:
//      zero dead negations, upload file count below ceiling, every transitive
//      `build:vercel` (including `pre*`/`post*` hooks) and Next.js app import
//      survives, and store-header art masters survive.
//   2. Adversarial negative proofs catch transitive ignored imports, ignored
//      app imports, broken directory negations, and upload-count overflow.
//   3. Real execution proofs confirm `run-in-vercelignore-view.mjs` and
//      `apply-vercelignore-for-parity.mjs` actually strip ignored files so
//      runtime `import()` and `fs.readFileSync()` fail closed before merge.
//   4. Cross-PR `git merge-tree` catches `.vercelignore` regressions before
//      merge under `strict: false`.
//   5. Required CI (`CHECK 28`, `CHECK 28b`, `CHECK 29`), `Vercel Build Parity`,
//      and `pre-push-js-safety.sh` all enforce `.vercelignore` parity.
// ----------------------------------------------------------------------------
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  MAX_VERCEL_UPLOAD_FILES,
  createVercelIgnoreMatcher,
  findDeadNegations,
  validateSimulatedMerge,
  validateVercelIgnoreTree,
  validateWorkingTree,
} from '../scripts/ci/check-vercelignore-parity.mjs';
import { applyVercelIgnoreInPlace } from '../scripts/ci/apply-vercelignore-for-parity.mjs';
import { sharedRunTestFiles } from './helpers/shared-run.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PARITY_SCRIPT = path.join(ROOT, 'scripts/ci/check-vercelignore-parity.mjs');
const SHADOW_RUNNER = path.join(ROOT, 'scripts/ci/run-in-vercelignore-view.mjs');

const cleanGitEnv = {
  ...process.env,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_SYSTEM: '/dev/null',
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.invalid',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.invalid',
};

test('live repository passes full .vercelignore deploy parity (transitive build:vercel, app imports, manifests, upload budget)', () => {
  const result = validateWorkingTree(ROOT);
  assert.deepEqual(
    result.violations,
    [],
    `Live repo has .vercelignore parity violation(s):\n${result.violations
      .map((v) => `  - [${v.kind}] ${v.file}: ${v.message}`)
      .join('\n')}`,
  );
  assert.ok(result.buildEntryCount >= 100, `Expected >=100 build:vercel entries, got ${result.buildEntryCount}`);
  assert.ok(result.walkedBuildDepsCount >= result.buildEntryCount);
  assert.ok(
    result.includedCount <= MAX_VERCEL_UPLOAD_FILES,
    `Vercel upload file count ${result.includedCount} exceeds ceiling ${MAX_VERCEL_UPLOAD_FILES}`,
  );
});

test('known regression inputs survive .vercelignore while dead committed caches stay excluded', () => {
  const vercelignore = fs.readFileSync(path.join(ROOT, '.vercelignore'), 'utf8');
  const { isIgnored } = createVercelIgnoreMatcher(vercelignore, { repoRoot: ROOT });

  // Regression inputs from #3360 and #3374 must survive
  // The training contract launches Python files relative to its subprocess cwd.
  for (const script of ['test_release_bundle.py', 'test_build_release_bundle.py', 'test_bounded_canary.py']) {
    assert.equal(isIgnored('scripts/preflop-deep/' + script), false, script);
  }
  assert.equal(isIgnored('__tests__/helpers/postgres-scratch.mjs'), false);
  assert.equal(isIgnored('.agent/art/store-headers/store-diamonds-seal.jpg'), false);
  assert.equal(
    isIgnored('.agent/audits/2026-09-07-training-solver-catalog-admission-runbook.md'),
    false,
  );
  assert.equal(isIgnored('scripts/vercel-should-build.sh'), false);
  assert.equal(isIgnored('scripts/vercel-should-build.mjs'), false);
  assert.equal(isIgnored('docs/training/reviews/2026-12-09-cooler-cage.json'), false);

  // Unrelated agent artifacts and dead local caches must remain excluded
  assert.equal(isIgnored('docs/training/QUESTION-REVIEW.md'), true);
  assert.equal(isIgnored('docs/training/reviews/2026-12-09-cooler-cage-installation.json'), true);
  assert.equal(isIgnored('.agent/audits/2026-08-31-training-phase-2-inventory.json'), true);
  assert.equal(isIgnored('.npm-cache-temp/_update-notifier-last-checked'), true);
  assert.equal(isIgnored('.p3-shots/example.png'), true);
  assert.equal(isIgnored('solver-evidence/example.json'), true);
});

test('negative proof: catches transitive 2-hop build:vercel helper omission and ignored app imports', () => {
  const files = {
    '.vercelignore': ['/__tests__/*', '!/__tests__/*.test.mjs', '/private-scratch/'].join('\n'),
    'vercel.json': JSON.stringify({ buildCommand: 'npm run build:vercel' }),
    'package.json': JSON.stringify({
      scripts: {
        'build:vercel': 'npm run test:suite && next build --webpack',
        'pretest:suite': 'node --test __tests__/entry.test.mjs',
        'test:suite': 'echo ok',
      },
    }),
    '__tests__/entry.test.mjs': "import { helperA } from './helpers/a.mjs';\nexport const x = helperA;\n",
    '__tests__/helpers/a.mjs': "import { helperB } from './b.mjs';\nexport const helperA = helperB;\n",
    '__tests__/helpers/b.mjs': 'export const helperB = 42;\n',
    'private-scratch/secret.mjs': 'export const s = 1;\n',
    'pages/index.js': "import { s } from '../private-scratch/secret.mjs';\nexport default function Home() { return s; }\n",
  };

  const res = validateVercelIgnoreTree({
    allTrackedFiles: Object.keys(files),
    readFile: (rel) => files[rel],
    repoRoot: ROOT,
  });

  assert.ok(
    res.violations.some((v) => v.kind === 'vercelignored-build-dependency' && v.target === '__tests__/helpers/a.mjs'),
    `Expected ignored direct build helper violation, got: ${JSON.stringify(res.violations)}`,
  );
  assert.ok(
    res.violations.some((v) => v.kind === 'vercelignored-build-dependency' && v.target === '__tests__/helpers/b.mjs'),
    `Expected ignored transitive 2-hop helper violation, got: ${JSON.stringify(res.violations)}`,
  );
  assert.ok(
    res.violations.some((v) => v.kind === 'vercelignored-app-dependency' && v.target === 'private-scratch/secret.mjs'),
    `Expected ignored app import violation, got: ${JSON.stringify(res.violations)}`,
  );
});

test('negative proof: catches dead .vercelignore directory negation and upload file-count ceiling overflow', () => {
  const brokenIgnore = ['.agent/', '!/.agent/art/store-headers/foo.jpg'].join('\n');
  const dead = findDeadNegations(brokenIgnore, { repoRoot: ROOT });
  assert.equal(dead.length, 1);
  assert.equal(dead[0].blockedByDir, '.agent/');

  const { isIgnored } = createVercelIgnoreMatcher(brokenIgnore, { repoRoot: ROOT });
  assert.equal(
    isIgnored('.agent/art/store-headers/foo.jpg'),
    true,
    'top-down directory pruning must treat child of ignored .agent/ directory as ignored',
  );

  const files = {
    '.vercelignore': brokenIgnore,
    'vercel.json': JSON.stringify({ buildCommand: 'npm run build:vercel' }),
    'package.json': JSON.stringify({ scripts: { 'build:vercel': 'next build --webpack' } }),
    'a.js': 'export const a = 1;\n',
    'b.js': 'export const b = 2;\n',
    'c.js': 'export const c = 3;\n',
  };

  const res = validateVercelIgnoreTree({
    allTrackedFiles: Object.keys(files),
    readFile: (rel) => files[rel],
    repoRoot: ROOT,
    maxUploadFiles: 4,
  });
  assert.ok(res.violations.some((v) => v.kind === 'dead-vercelignore-negation'));
  assert.ok(res.violations.some((v) => v.kind === 'vercel-upload-file-limit'));
});

test('real execution proof: run-in-vercelignore-view.mjs fails closed on stripped imports/files and passes when re-included', (t) => {
  const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wh-vercel-view-test-'));
  t.after(() => fs.rmSync(repoDir, { recursive: true, force: true }));

  const git = (...args) =>
    execFileSync('git', args, { cwd: repoDir, env: cleanGitEnv, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

  const writeAndCommit = (map, msg) => {
    for (const [rel, content] of Object.entries(map)) {
      const abs = path.join(repoDir, rel);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, content, 'utf8');
      git('add', '--', rel);
    }
    git('commit', '-m', msg);
  };

  git('init', '-b', 'main');
  writeAndCommit(
    {
      '.vercelignore': ['/__tests__/*', '!/__tests__/*.test.mjs', '.agent/'].join('\n'),
      '__tests__/helpers/util.mjs': 'export const VALUE = 7;\n',
      '.agent/art/seal.txt': 'master-art\n',
      '__tests__/probe.test.mjs': [
        "import assert from 'node:assert/strict';",
        "import fs from 'node:fs';",
        "import path from 'node:path';",
        "import test from 'node:test';",
        "import { fileURLToPath } from 'node:url';",
        "import { VALUE } from './helpers/util.mjs';",
        "const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');",
        "test('reads helper and art', () => {",
        '  assert.equal(VALUE, 7);',
        "  assert.equal(fs.readFileSync(path.join(root, '.agent/art/seal.txt'), 'utf8').trim(), 'master-art');",
        '});',
      ].join('\n'),
    },
    'initial broken ignore',
  );

  const childEnv = { ...process.env };
  delete childEnv.NODE_TEST_CONTEXT;

  // Under the un-filtered repo checkout the test passes (the exact CI blind spot!).
  const directRes = spawnSync(process.execPath, ['--test', '__tests__/probe.test.mjs'], {
    cwd: repoDir,
    env: childEnv,
    encoding: 'utf8',
  });
  assert.equal(directRes.status, 0, 'test passes in un-filtered git checkout');

  // Inside the .vercelignore shadow view, it MUST fail with ERR_MODULE_NOT_FOUND!
  const failShadow = spawnSync(
    process.execPath,
    [SHADOW_RUNNER, '--repo', repoDir, '--', process.execPath, '--test', '__tests__/probe.test.mjs'],
    { cwd: ROOT, env: childEnv, encoding: 'utf8' },
  );
  assert.notEqual(failShadow.status, 0, 'shadow view must fail when helper is stripped by .vercelignore');
  assert.match(`${failShadow.stdout}\n${failShadow.stderr}`, /ERR_MODULE_NOT_FOUND|Cannot find module/i);

  // Re-include helper ONLY -> now fails on missing dynamic fs.readFileSync('.agent/art/seal.txt')!
  writeAndCommit(
    {
      '.vercelignore': ['/__tests__/*', '!/__tests__/*.test.mjs', '!/__tests__/helpers/', '!/__tests__/helpers/*', '.agent/'].join('\n'),
    },
    'reinclude helper only',
  );
  const failArtShadow = spawnSync(
    process.execPath,
    [SHADOW_RUNNER, '--repo', repoDir, '--', process.execPath, '--test', '__tests__/probe.test.mjs'],
    { cwd: ROOT, env: childEnv, encoding: 'utf8' },
  );
  assert.notEqual(failArtShadow.status, 0, 'shadow view must fail when runtime fs.readFileSync asset is stripped');
  assert.match(`${failArtShadow.stdout}\n${failArtShadow.stderr}`, /ENOENT/i);

  // Re-include art properly -> shadow view PASSES!
  writeAndCommit(
    {
      '.vercelignore': [
        '/__tests__/*',
        '!/__tests__/*.test.mjs',
        '!/__tests__/helpers/',
        '!/__tests__/helpers/*',
        '.agent/',
        '!/.agent/',
        '/.agent/*',
        '!/.agent/art/',
        '/.agent/art/*',
        '!/.agent/art/seal.txt',
      ].join('\n'),
    },
    'reinclude art properly',
  );
  const passShadow = spawnSync(
    process.execPath,
    [SHADOW_RUNNER, '--repo', repoDir, '--', process.execPath, '--test', '__tests__/probe.test.mjs'],
    { cwd: ROOT, env: childEnv, encoding: 'utf8' },
  );
  assert.equal(passShadow.status, 0, `shadow view must pass when deps survive: ${passShadow.stderr}`);
});

test('apply-vercelignore-for-parity.mjs refuses local mutations and strips only ignored tracked files in CI/fixture mode', (t) => {
  const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wh-apply-ignore-test-'));
  t.after(() => fs.rmSync(repoDir, { recursive: true, force: true }));

  const git = (...args) =>
    execFileSync('git', args, { cwd: repoDir, env: cleanGitEnv, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

  for (const [rel, content] of Object.entries({
    '.vercelignore': 'ignored-dir/\n',
    'ignored-dir/drop.txt': 'gone\n',
    'keep.txt': 'stay\n',
  })) {
    const abs = path.join(repoDir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, 'utf8');
  }
  git('init', '-b', 'main');
  git('add', '.');
  git('commit', '-m', 'init');

  // Refuses without --confirm-ephemeral-ci
  assert.throws(() => applyVercelIgnoreInPlace(repoDir, { confirmEphemeralCi: false, allowTempFixture: true }));

  // Refuses outside GITHUB_ACTIONS when allowTempFixture is false
  const prevGa = process.env.GITHUB_ACTIONS;
  delete process.env.GITHUB_ACTIONS;
  try {
    assert.throws(() => applyVercelIgnoreInPlace(repoDir, { confirmEphemeralCi: true, allowTempFixture: false }));
  } finally {
    if (prevGa !== undefined) process.env.GITHUB_ACTIONS = prevGa;
  }

  // Succeeds in fixture/CI mode and strips ONLY ignored files
  const res = applyVercelIgnoreInPlace(repoDir, { confirmEphemeralCi: true, allowTempFixture: true });
  assert.equal(res.removedCount, 1);
  assert.equal(fs.existsSync(path.join(repoDir, 'ignored-dir/drop.txt')), false);
  assert.equal(fs.existsSync(path.join(repoDir, 'keep.txt')), true);
  assert.equal(fs.existsSync(path.join(repoDir, '.git')), true);
});

test('cross-PR git merge-tree catches .vercelignore regression before merge', (t) => {
  const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wh-ignore-merge-test-'));
  t.after(() => fs.rmSync(repoDir, { recursive: true, force: true }));

  const git = (...args) =>
    execFileSync('git', args, { cwd: repoDir, env: cleanGitEnv, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

  const writeAndCommit = (map, msg) => {
    for (const [rel, content] of Object.entries(map)) {
      const abs = path.join(repoDir, rel);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, content, 'utf8');
      git('add', '--', rel);
    }
    git('commit', '-m', msg);
  };

  git('init', '-b', 'main');
  writeAndCommit(
    {
      '.vercelignore': ['/__tests__/*', '!/__tests__/*.test.mjs', '!/__tests__/helpers/', '!/__tests__/helpers/*'].join('\n'),
      'vercel.json': JSON.stringify({ buildCommand: 'npm run build:vercel' }),
      'package.json': JSON.stringify({
        scripts: { 'build:vercel': 'node --test __tests__/base.test.mjs && next build --webpack' },
      }),
      '__tests__/base.test.mjs': 'export const ok = true;\n',
      '__tests__/helpers/shared.mjs': 'export const shared = 1;\n',
    },
    'base',
  );

  // Branch A imports __tests__/helpers/shared.mjs (passes alone!)
  git('checkout', '-b', 'pr-uses-helper');
  writeAndCommit(
    { '__tests__/base.test.mjs': "import { shared } from './helpers/shared.mjs';\nexport const ok = shared;\n" },
    'use helper',
  );
  const prSha = git('rev-parse', 'HEAD');

  // Meanwhile main drops __tests__/helpers/ from .vercelignore!
  git('checkout', 'main');
  writeAndCommit({ '.vercelignore': ['/__tests__/*', '!/__tests__/*.test.mjs'].join('\n') }, 'drop helpers in ignore');

  // Simulated merge-only catches the combined regression!
  const mergeRes = validateSimulatedMerge(repoDir, 'main', prSha, { validateWhenUpToDate: true });
  assert.equal(mergeRes.skipped, false);
  assert.ok(
    mergeRes.violations.some((v) => v.kind === 'vercelignored-build-dependency' && v.target === '__tests__/helpers/shared.mjs'),
    `Expected merge-tree to catch cross-PR .vercelignore regression, got: ${JSON.stringify(mergeRes.violations)}`,
  );

  // CLI --merge-only exits 1
  const cliRes = spawnSync(
    process.execPath,
    [PARITY_SCRIPT, '--repo', repoDir, '--merge-only', '--merge-against', 'main', '--head', prSha],
    { cwd: ROOT, env: cleanGitEnv, encoding: 'utf8' },
  );
  assert.equal(cliRes.status, 1, 'CLI --merge-only must exit 1 on cross-PR .vercelignore breakage');
});

test('wiring proof: CI CHECK 28, CHECK 28b, CHECK 29, Vercel Build Parity, pre-push, and test registry all enforce .vercelignore parity', () => {
  const ciYml = fs.readFileSync(path.join(ROOT, '.github/workflows/build-safety-gate.yml'), 'utf8');
  const prePush = fs.readFileSync(path.join(ROOT, 'scripts/hooks/pre-push-js-safety.sh'), 'utf8');
  assert.ok(sharedRunTestFiles().includes('vercel-build-test-deps-survive-vercelignore.law.test.mjs'), 'the shared run (_test-guards-exist) imports this law by discovery');

  // CHECK 28 + CHECK 28b in required Pre-Deploy Safety Checks
  assert.match(ciYml, /node scripts\/ci\/check-vercelignore-parity\.mjs --merge-against/);
  const check28bStart = ciYml.indexOf('CHECK 28b: Final pre-merge simulated merge-tree parity');
  const check28bEnd = ciYml.indexOf('Report Check Duration', check28bStart);
  assert.ok(check28bStart > 0 && check28bEnd > check28bStart);
  assert.match(ciYml.slice(check28bStart, check28bEnd), /check-vercelignore-parity\.mjs[\s\S]*--merge-only/);

  // CHECK 29 runs inside .vercelignore shadow view
  const check29Start = ciYml.indexOf('CHECK 29: build:vercel pre-build test parity');
  const check29End = ciYml.indexOf('Operational Alert Delivery Contracts', check29Start);
  assert.ok(check29Start > 0 && check29End > check29Start);
  const check29Block = ciYml.slice(check29Start, check29End);
  assert.match(check29Block, /run-in-vercelignore-view\.mjs -- /);
  assert.match(check29Block, /node --test __tests__\/cinematic-intro-playback\.test\.mjs/);
  assert.match(check29Block, /npm run test:marketplace/);
  assert.match(check29Block, /node --test __tests__\/daily-digest\.test\.mjs __tests__\/welcome-back\.test\.mjs/);

  // Vercel Build Parity strips .vercelignore files BEFORE running npm run build:vercel
  const parityStart = ciYml.indexOf('\n  vercel-build-parity:');
  const parityEnd = ciYml.indexOf('\n  vercel-deploy-retry:', parityStart);
  assert.ok(parityStart > 0 && parityEnd > parityStart);
  const parityBlock = ciYml.slice(parityStart, parityEnd);
  const stripIdx = parityBlock.indexOf('node scripts/ci/apply-vercelignore-for-parity.mjs --confirm-ephemeral-ci');
  const buildIdx = parityBlock.indexOf('npm run build:vercel');
  assert.ok(stripIdx > 0 && buildIdx > stripIdx, 'apply-vercelignore-for-parity.mjs must run BEFORE npm run build:vercel');

  // Pre-push hook includes .vercelignore and runs CHECK 0b
  assert.match(prePush, /\^\\\.vercelignore\$/);
  assert.match(prePush, /check-vercelignore-parity\.mjs --merge-against refs\/remotes\/origin\/main/);
});
