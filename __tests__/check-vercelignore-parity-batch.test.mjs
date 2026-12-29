import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  batchReadGitBlobs,
  validateSimulatedMerge,
  validateWorkingTree,
} from '../scripts/ci/check-vercelignore-parity.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const cleanGitEnv = {
  ...process.env,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_SYSTEM: '/dev/null',
  GIT_AUTHOR_NAME: 'BatchParityTest',
  GIT_AUTHOR_EMAIL: 'batch-parity@example.invalid',
  GIT_COMMITTER_NAME: 'BatchParityTest',
  GIT_COMMITTER_EMAIL: 'batch-parity@example.invalid',
};

function git(cwd, args) {
  return execFileSync('git', args, {
    cwd,
    env: cleanGitEnv,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

test('batched validateSimulatedMerge verifies live repo under 15s and matches validateWorkingTree', () => {
  const working = validateWorkingTree(ROOT);
  const t0 = Date.now();
  const merged = validateSimulatedMerge(ROOT, 'HEAD', 'HEAD', {
    validateWhenUpToDate: true,
  });
  const elapsedMs = Date.now() - t0;

  assert.equal(merged.skipped, false, 'validateWhenUpToDate must run the merge-tree check');
  assert.deepEqual(merged.violations, [], `Unexpected violations: ${JSON.stringify(merged.violations)}`);
  assert.ok(merged.includedCount > 1000, `Expected >1000 upload files, got ${merged.includedCount}`);
  assert.ok(
    elapsedMs < 15_000,
    `Batched simulated merge validation took ${elapsedMs}ms (budget: <15000ms)`,
  );

  // When working tree has no staged/unstaged tracked diffs, counts must match 1:1.
  const trackedDiff = execFileSync('git', ['status', '--porcelain', '--untracked-files=no'], {
    cwd: ROOT,
    encoding: 'utf8',
  }).trim();
  if (!trackedDiff) {
    assert.equal(merged.includedCount, working.includedCount, 'includedCount must match working tree');
    assert.equal(merged.excludedCount, working.excludedCount, 'excludedCount must match working tree');
  }
});

test('batchReadGitBlobs handles UTF-8 multi-byte content, empty blobs, duplicates, and missing OIDs', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vercelignore-batch-blobs-'));
  try {
    git(dir, ['init', '-q']);
    const utf8Text = '// ♠️ ♥️ ♦️ ♣️ — café naïve 日本語\nexport const ok = true;\n';
    const emptyText = '';
    fs.writeFileSync(path.join(dir, 'utf8.mjs'), utf8Text);
    fs.writeFileSync(path.join(dir, 'empty.mjs'), emptyText);
    git(dir, ['add', '.']);
    git(dir, ['commit', '-q', '-m', 'init']);

    const utf8Oid = git(dir, ['rev-parse', 'HEAD:utf8.mjs']);
    const emptyOid = git(dir, ['rev-parse', 'HEAD:empty.mjs']);
    const missingOid = '0'.repeat(40);

    const cache = batchReadGitBlobs(dir, [utf8Oid, emptyOid, utf8Oid, missingOid]);
    assert.equal(cache.get(utf8Oid), utf8Text);
    assert.equal(cache.get(emptyOid), emptyText);
    assert.equal(cache.has(missingOid), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('batched validateSimulatedMerge fails closed on cross-branch ignored imports and merge conflicts', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vercelignore-batch-merge-'));
  try {
    git(dir, ['init', '-q', '-b', 'main']);
    fs.mkdirSync(path.join(dir, 'pages'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'private-helpers'), { recursive: true });
    fs.writeFileSync(path.join(dir, '.vercelignore'), '/ignored-only/\n');
    fs.writeFileSync(path.join(dir, 'vercel.json'), JSON.stringify({ buildCommand: 'npm run build:vercel' }));
    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({ scripts: { 'build:vercel': 'echo ok' } }),
    );
    fs.writeFileSync(path.join(dir, 'pages/index.js'), 'export default function Home() { return null; }\n');
    fs.writeFileSync(path.join(dir, 'private-helpers/util.mjs'), 'export const v = 1;\n');
    git(dir, ['add', '.']);
    git(dir, ['commit', '-q', '-m', 'base']);

    // Feature branch imports private-helpers/util.mjs (valid against base)
    git(dir, ['checkout', '-q', '-b', 'feature']);
    fs.writeFileSync(
      path.join(dir, 'pages/index.js'),
      "import { v } from '../private-helpers/util.mjs';\nexport default function Home() { return v; }\n",
    );
    git(dir, ['add', 'pages/index.js']);
    git(dir, ['commit', '-q', '-m', 'import helper']);

    // Main branch independently ignores /private-helpers/
    git(dir, ['checkout', '-q', 'main']);
    fs.writeFileSync(path.join(dir, '.vercelignore'), '/ignored-only/\n/private-helpers/\n');
    git(dir, ['add', '.vercelignore']);
    git(dir, ['commit', '-q', '-m', 'ignore private-helpers']);

    const merged = validateSimulatedMerge(dir, 'main', 'feature');
    assert.equal(merged.skipped, false);
    assert.ok(
      merged.violations.some(
        (v) => v.kind === 'vercelignored-app-dependency' && v.target === 'private-helpers/util.mjs',
      ),
      `Expected vercelignored-app-dependency violation, got: ${JSON.stringify(merged.violations)}`,
    );

    // Real merge conflict fails closed with merge-conflict-against-base
    fs.writeFileSync(path.join(dir, 'pages/index.js'), 'export default function MainHome() { return 2; }\n');
    git(dir, ['add', 'pages/index.js']);
    git(dir, ['commit', '-q', '-m', 'conflicting main edit']);

    const conflict = validateSimulatedMerge(dir, 'main', 'feature');
    assert.equal(conflict.skipped, false);
    assert.ok(
      conflict.violations.some((v) => v.kind === 'merge-conflict-against-base'),
      `Expected merge-conflict-against-base, got: ${JSON.stringify(conflict.violations)}`,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('sparse pushes verify omitted inputs and still reject broken imports and missing files', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sparse-push-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  git(dir, ['init', '-q']);
  const write = (name, text) => {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), text);
  };
  write('package.json', '{"scripts":{"build:vercel":"echo ok"}}');
  write('vercel.json', '{"buildCommand":"npm run build:vercel"}');
  write('.vercelignore', '/excluded/\n');
  write('scripts/art/store-headers.manifest.json', '{}');
  write('app/layout.js', 'export default function Layout() {}');
  write('src/components/magazine/magazine-print.css', '.spm-sheet{}');
  write('src/news.js', 'export const news = 1;');
  write('pages/news.js', "import '../src/components/magazine/magazine-print.css'; import { news } from '../src/news.js'; export default () => news;");
  git(dir, ['add', '.']);
  git(dir, ['commit', '-qm', 'news']);
  git(dir, ['sparse-checkout', 'set', '--cone', 'pages']);
  assert.equal(fs.existsSync(path.join(dir, 'app/layout.js')), false);
  const modules = await import('../scripts/ci/check-module-parse-and-bindings.mjs');
  const check = () => modules.validateWorkingTree(dir, { onlyCheckFiles: ['pages/news.js'] }).violations;
  assert.deepEqual(check(), []);
  assert.deepEqual(validateWorkingTree(dir).violations, []);
  write('pages/news.js', "import { missing } from '../src/news.js'; export default () => missing;");
  assert.ok(check().some(v => v.kind === 'missing-local-named-export'));
  git(dir, ['sparse-checkout', 'disable']);
  fs.unlinkSync(path.join(dir, 'src/news.js'));
  assert.ok(check().some(v => v.kind === 'broken-or-case-mismatched-import'));
});
