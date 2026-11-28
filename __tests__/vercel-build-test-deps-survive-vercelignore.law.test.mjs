// ----------------------------------------------------------------------------
// VERCEL BUILD TEST DEPS SURVIVE .VERCELIGNORE (law, 2026-11-28)
//
// `npm run build:vercel` runs `npm run test:marketplace` inside Vercel's build
// sandbox, where every path matched by `.vercelignore` is absent.
//
// On 2026-11-28, #3360 imported `__tests__/helpers/postgres-scratch.mjs` from
// `marketplace-launch-migrations-postgres.test.mjs`, and #3374 read
// `.agent/art/store-headers/*.jpg` from `store-header-art-manifest.test.mjs`,
// while `.vercelignore` still dropped `/__tests__/helpers/` and `/.agent/art/`.
// Vercel's production build failed in 20 seconds with ERR_MODULE_NOT_FOUND.
//
// This law parses `.vercelignore` with gitignore semantics and proves that
// every helper imported by a `build:vercel` marketplace test and every master
// asset hashed by `store-header-art-manifest.test.mjs` survives `.vercelignore`.
// ----------------------------------------------------------------------------
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

/**
 * Evaluate a list of repo-relative paths against `.vercelignore` using git's
 * own ignore engine (`git check-ignore --no-index`), matching Vercel's
 * gitignore semantics without mutating the working tree.
 */
function ignoredByVercel(paths) {
  const vercelignore = readFileSync(join(ROOT, '.vercelignore'), 'utf8');
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  assert.ok(vercelignore.length > 0 && pkg.scripts['build:vercel'], 'repo files readable');
  // Use git's ignore parser via -c core.excludesFile pointing at .vercelignore.
  // Because check-ignore also consults .gitignore, we test only tracked files
  // (which are not ignored by .gitignore).
  let out = '';
  try {
    out = execFileSync(
      'git',
      ['-c', `core.excludesFile=${join(ROOT, '.vercelignore')}`, 'check-ignore', '--no-index', '--stdin'],
      { cwd: ROOT, input: `${paths.join('\n')}\n`, encoding: 'utf8' },
    );
  } catch (err) {
    // Exit code 1 means none of the supplied paths matched any ignore rule.
    if (err.status !== 1) throw err;
    out = err.stdout || '';
  }
  return out.split('\n').map((l) => l.trim()).filter(Boolean);
}

test('helpers imported by test:marketplace survive .vercelignore', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  const scripts = `${pkg.scripts['pretest:marketplace'] || ''} ${pkg.scripts['test:marketplace'] || ''}`;
  const testFiles = [...scripts.matchAll(/(?:__tests__|tests)\/[^\s'"]+\.mjs/g)].map((m) => m[0]);
  assert.ok(testFiles.length > 0, 'test:marketplace test files parsed');

  const requiredDeps = new Set(testFiles);
  for (const tf of testFiles) {
    const src = readFileSync(join(ROOT, tf), 'utf8');
    for (const m of src.matchAll(/(?:from|import)\s+['"](\.\/helpers\/[^'"]+)['"]/g)) {
      const dir = tf.split('/').slice(0, -1).join('/');
      requiredDeps.add(`${dir}/${m[1].replace(/^\.\//, '')}`);
    }
  }
  assert.ok(
    requiredDeps.has('__tests__/helpers/postgres-scratch.mjs'),
    'postgres-scratch helper must be discovered as a marketplace test dependency',
  );

  const ignored = ignoredByVercel([...requiredDeps]);
  assert.deepEqual(
    ignored,
    [],
    `These build:vercel marketplace test files/helpers are stripped by .vercelignore:\n${ignored.join('\n')}`,
  );
});

test('store-header art manifest inputs survive .vercelignore', () => {
  const manifest = JSON.parse(
    readFileSync(join(ROOT, 'scripts/art/store-headers.manifest.json'), 'utf8'),
  );
  const paths = [
    'scripts/art/store-headers.manifest.json',
    ...Object.keys(manifest.script),
    ...Object.keys(manifest.masters),
    ...Object.keys(manifest.files),
  ];
  const ignored = ignoredByVercel(paths);
  assert.deepEqual(
    ignored,
    [],
    `These store-header-art-manifest inputs are stripped by .vercelignore:\n${ignored.join('\n')}`,
  );
});
