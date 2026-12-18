// ----------------------------------------------------------------------------
// THE VERCEL UPLOAD HOLDS ONLY THE TESTS THE BUILD RUNS (law, 2026-12-17)
//
// Vercel refuses an upload of more than 15,000 files; this repo keeps a
// 14,000-file ceiling. `.vercelignore` used to re-include EVERY Node test
// (`!/__tests__/*.test.mjs`) though build:vercel runs about 240 of them, so
// the upload crept up to the ceiling and each new pull request had to exclude
// one more test family by hand: 2026-12-07, 12-14, 12-16 and 12-17 (the last
// blocked the Sign Up For VIP menu row at exactly 14,000).
//
// Now `/__tests__/*` is excluded and a GENERATED block re-includes exactly the
// top-level __tests__ files build:vercel reaches (entries, their imports, and
// files they name by path). check-vercelignore-parity.mjs refuses the block
// when it is stale, malformed, or bypassed by a hand-written re-include, and
// `--write-test-allowlist` regenerates it. A new build test is picked up the
// moment it is named in build:vercel; a new CI-only test never reaches the
// upload, so the ceiling stops moving with the test count.
// ----------------------------------------------------------------------------
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  MAX_VERCEL_UPLOAD_FILES,
  TEST_ALLOWLIST_BEGIN,
  TEST_ALLOWLIST_END,
  collectBuildVercelClosure,
  createVercelIgnoreMatcher,
  deriveBuildTestAllowlist,
  readTestAllowlistBlock,
  validateVercelIgnoreTree,
  writeTestAllowlist,
} from '../scripts/ci/check-vercelignore-parity.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1e8 })
  .split('\0')
  .filter(Boolean);

function fixture(vercelignoreLines, extraFiles = {}) {
  const files = {
    'package.json': JSON.stringify({
      scripts: { 'build:vercel': 'node --test __tests__/a.test.mjs && next build' },
    }),
    '__tests__/a.test.mjs': "import './b-helper.mjs';\nconst probe = '__tests__/probe.cjs';\n",
    '__tests__/b-helper.mjs': 'export const ok = true;\n',
    '__tests__/probe.cjs': 'module.exports = 1;\n',
    '__tests__/ci-only.test.mjs': 'export {};\n',
    ...extraFiles,
  };
  files['.vercelignore'] = vercelignoreLines.join('\n');
  return validateVercelIgnoreTree({
    allTrackedFiles: Object.keys(files),
    readFile: (rel) => {
      if (!(rel in files)) throw new Error(`ENOENT ${rel}`);
      return files[rel];
    },
    repoRoot: ROOT,
  });
}

const GOOD_BLOCK = [
  '/__tests__/*',
  TEST_ALLOWLIST_BEGIN,
  '!/__tests__/a.test.mjs',
  '!/__tests__/b-helper.mjs',
  '!/__tests__/probe.cjs',
  TEST_ALLOWLIST_END,
];

test('the real repository carries the generated block and it equals what build:vercel reaches', () => {
  const text = read('.vercelignore');
  const block = readTestAllowlistBlock(text);
  assert.ok(block, '.vercelignore carries the generated __tests__ allowlist');
  assert.deepEqual(block.malformed, []);
  const { closure } = collectBuildVercelClosure({
    trackedSet: new Set(tracked),
    readFile: read,
    pkg: JSON.parse(read('package.json')),
    vercelCfg: JSON.parse(read('vercel.json')),
  });
  assert.deepEqual(block.files, deriveBuildTestAllowlist(closure));
  assert.doesNotMatch(text, /^!\/__tests__\/\*\.test\.mjs$/m, 'the blanket re-include of every test is gone');
});

test('on the real repository no CI-only test reaches the upload and the ceiling has room', () => {
  const { isIgnored } = createVercelIgnoreMatcher(read('.vercelignore'), { repoRoot: ROOT });
  const uploaded = tracked.filter((rel) => !isIgnored(rel));
  const listed = new Set(readTestAllowlistBlock(read('.vercelignore')).files);
  const strayTests = uploaded.filter((rel) => /^__tests__\/[^/]+$/.test(rel) && !listed.has(rel));
  assert.deepEqual(strayTests, []);
  assert.ok(uploaded.length < MAX_VERCEL_UPLOAD_FILES, `${uploaded.length} upload files`);
});

test('a correct block passes', () => {
  const res = fixture(GOOD_BLOCK);
  assert.deepEqual(res.violations.map((v) => v.kind), []);
});

test('a block missing a file the build reaches is refused as stale', () => {
  const res = fixture(GOOD_BLOCK.filter((line) => line !== '!/__tests__/probe.cjs'));
  assert.ok(res.violations.some((v) => v.kind === 'stale-test-allowlist' && /1 missing/.test(v.message)));
});

test('a block listing a test the build never runs is refused as stale', () => {
  const lines = [...GOOD_BLOCK];
  lines.splice(lines.indexOf(TEST_ALLOWLIST_END), 0, '!/__tests__/ci-only.test.mjs');
  const res = fixture(lines);
  assert.ok(res.violations.some((v) => v.kind === 'stale-test-allowlist' && /1 not needed/.test(v.message)));
});

test('a hand-written re-include outside the block is refused', () => {
  const res = fixture([...GOOD_BLOCK, '!/__tests__/ci-only.test.mjs']);
  assert.ok(res.violations.some((v) => v.kind === 'unneeded-uploaded-test'));
});

test('a line inside the block that is not a single __tests__ file is refused', () => {
  const lines = [...GOOD_BLOCK];
  lines.splice(lines.indexOf(TEST_ALLOWLIST_END), 0, '!/__tests__/*.test.mjs');
  const res = fixture(lines);
  assert.ok(res.violations.some((v) => v.kind === 'malformed-test-allowlist'));
});

test('a file named by a path literal or new URL is part of what the build reaches', () => {
  const files = {
    '__tests__/a.test.mjs':
      "const probe = '__tests__/probe.cjs';\nconst data = new URL('./data.json', import.meta.url);\n// '__tests__/cited-in-a-comment.test.mjs'\n",
    '__tests__/probe.cjs': '',
    '__tests__/data.json': '{}',
    '__tests__/cited-in-a-comment.test.mjs': '',
  };
  const { closure } = collectBuildVercelClosure({
    trackedSet: new Set(Object.keys(files)),
    readFile: (rel) => files[rel],
    pkg: { scripts: { 'build:vercel': 'node --test __tests__/a.test.mjs' } },
  });
  assert.deepEqual(deriveBuildTestAllowlist(closure), [
    '__tests__/a.test.mjs',
    '__tests__/data.json',
    '__tests__/probe.cjs',
  ]);
});

test('--write-test-allowlist rewrites only the lines between the markers', () => {
  const before = ['# head', '/__tests__/*', TEST_ALLOWLIST_BEGIN, '!/__tests__/old.test.mjs', TEST_ALLOWLIST_END, '# tail'].join('\n');
  const after = writeTestAllowlist(before, ['__tests__/a.test.mjs', '__tests__/b.test.mjs']);
  assert.equal(
    after,
    ['# head', '/__tests__/*', TEST_ALLOWLIST_BEGIN, '!/__tests__/a.test.mjs', '!/__tests__/b.test.mjs', TEST_ALLOWLIST_END, '# tail'].join('\n'),
  );
  assert.throws(() => writeTestAllowlist('/__tests__/*\n', []), /no generated __tests__ allowlist markers/);
});
