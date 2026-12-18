#!/usr/bin/env node
/**
 * scripts/ci/check-vercelignore-parity.mjs
 *
 * Permanent Vercel `.vercelignore` deploy-parity gate (incident 86bcafc1 / VercelDeploymentFailed).
 *
 * Why this exists:
 *   Vercel strips every file matched by `.vercelignore` BEFORE running
 *   `npm run build:vercel`. Prior CI checks (`CHECK 28`, `CHECK 29`, and
 *   `Vercel Build Parity`) ran against the full Git checkout without applying
 *   `.vercelignore`, so PR #3360 (`__tests__/helpers/postgres-scratch.mjs`) and
 *   PR #3374 (`.agent/art/store-headers/*.jpg`) both passed 100% of CI checks
 *   and immediately crashed production deployments on Vercel.
 *
 * What this enforces in one deterministic pass using Vercel's own `ignore`
 * package semantics (top-down directory pruning, independent of `.gitignore`):
 *   1. Zero dead negation rules in `.vercelignore` (e.g., `!/dir/file` under an
 *      ignored `/dir/` directory that Vercel will never descend into).
 *   2. Every script and test invoked by `vercel.json` `buildCommand`,
 *      `package.json` `scripts["build:vercel"]` (recursively expanding `npm run`
 *      including `pre*`/`post*` lifecycle hooks), and `vercel.json` `ignoreCommand`
 *      survives `.vercelignore`.
 *   3. Every transitive static/dynamic `import`, `export ... from`, and `require`
 *      (relative `./`, `../`, and `@/` alias) reachable from:
 *        - ALL `build:vercel` entry tests and scripts, AND
 *        - ALL Next.js application/config/middleware modules (`next.config.*`,
 *          `middleware.*`, `pages/`, `app/`, `src/`, `components/`, `lib/`,
 *          `utils/`, `services/`)
 *      survives `.vercelignore`.
 *   4. Data/manifest inputs read by `build:vercel` (such as
 *      `scripts/art/store-headers.manifest.json` masters/files/scripts and
 *      `next.config.js` `AUTH_CRITICAL_FILES`) survive `.vercelignore`.
 *   5. Tracked upload file count stays safely below Vercel's 15,000-file hard
 *      limit (enforced ceiling: 14,000 files).
 *   6. Cross-PR merge safety (`--merge-against <baseRef>` / `--merge-only`):
 *      validates `.vercelignore` parity on the read-only `git merge-tree --write-tree`
 *      result so two independently-green PRs cannot combine into a broken deploy.
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);

export const MAX_VERCEL_UPLOAD_FILES = 14_000;
export const VERCEL_HARD_FILE_LIMIT = 15_000;

const APP_SOURCE_ROOTS = ['pages', 'app', 'src', 'components', 'lib', 'utils', 'services'];
const APP_ROOT_FILES_RE = /^(?:next\.config|middleware)\.(?:js|mjs|cjs|ts)$/;
const CODE_EXT_RE = /\.(?:js|jsx|mjs|cjs|ts|tsx)$/;
const RESOLVE_EXTS = [
  '',
  '.js',
  '.jsx',
  '.ts',
  '.tsx',
  '.mjs',
  '.cjs',
  '.json',
  '/index.js',
  '/index.jsx',
  '/index.ts',
  '/index.tsx',
  '/index.mjs',
  '/index.cjs',
];

let cachedIgnoreFactory = null;
function getIgnoreFactory(repoRoot) {
  if (repoRoot) {
    try {
      const localRequire = createRequire(path.join(repoRoot, 'package.json'));
      return localRequire('ignore');
    } catch {
      // Fall through to this script's own repo node_modules (e.g. isolated temp fixtures).
    }
  }
  if (!cachedIgnoreFactory) {
    cachedIgnoreFactory = require('ignore');
  }
  return cachedIgnoreFactory;
}

/**
 * Creates a Vercel-accurate `.vercelignore` matcher.
 *
 * Matches Vercel CLI / Git top-down directory-pruning semantics: if any strict
 * ancestor directory `a/b/` is ignored, `a/b/c.js` is ignored even if a later
 * `!a/b/c.js` rule appears without un-ignoring `a/b/` first.
 */
export function createVercelIgnoreMatcher(vercelignoreText, { repoRoot } = {}) {
  const ignoreFactory = getIgnoreFactory(repoRoot);
  const ig = ignoreFactory().add(vercelignoreText || '');
  const dirCache = new Map();

  const isDirIgnored = (dirPrefix) => {
    const cached = dirCache.get(dirPrefix);
    if (cached !== undefined) return cached;
    const ignored = ig.ignores(dirPrefix);
    dirCache.set(dirPrefix, ignored);
    return ignored;
  };

  const isIgnored = (relPath) => {
    const normalized = String(relPath || '')
      .replace(/\\/g, '/')
      .replace(/^\.\//, '')
      .replace(/^\/+/, '');
    if (!normalized) return false;
    let slash = normalized.indexOf('/');
    while (slash !== -1) {
      const dirPrefix = normalized.slice(0, slash + 1);
      if (isDirIgnored(dirPrefix)) {
        return true;
      }
      slash = normalized.indexOf('/', slash + 1);
    }
    return ig.ignores(normalized);
  };

  return { ig, isIgnored };
}

/**
 * Detects negation rules in `.vercelignore` (`!path/to/file`) that are dead
 * because a strict ancestor directory is ignored (top-down pruning trap).
 */
export function findDeadNegations(vercelignoreText, { repoRoot } = {}) {
  const { ig } = createVercelIgnoreMatcher(vercelignoreText, { repoRoot });
  const dead = [];
  const lines = String(vercelignoreText || '').split(/\r?\n/);

  lines.forEach((rawLine, index) => {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || !line.startsWith('!')) return;
    const target = line.slice(1).replace(/^\/+/, '').replace(/\/+$/, '');
    if (!target || !target.includes('/')) return;
    const parts = target.split('/');
    for (let i = 1; i < parts.length; i += 1) {
      const ancestor = parts.slice(0, i).join('/');
      // Skip wildcard ancestors (e.g. `!**/*.mjs`), which are not literal dirs.
      if (/[*?[\]]/.test(ancestor)) break;
      const dirPrefix = `${ancestor}/`;
      if (ig.ignores(dirPrefix)) {
        dead.push({
          line: index + 1,
          rule: line,
          blockedByDir: dirPrefix,
        });
        break;
      }
    }
  });

  return dead;
}

/**
 * Recursively expands `vercel.json` buildCommand / ignoreCommand and
 * `package.json` `scripts["build:vercel"]` (including npm `pre*` / `post*`
 * lifecycle hooks) into all repo-relative script/test entry files.
 */
export function collectBuildVercelEntryFiles(pkg, vercelCfg = null) {
  const scripts = pkg?.scripts || {};
  const visitedScripts = new Set();
  const entryFiles = new Set();

  const scanCommand = (cmd) => {
    if (typeof cmd !== 'string' || !cmd.trim()) return;

    // Expand `npm run <script>` and `npm run-script <script>` with pre/post hooks.
    for (const match of cmd.matchAll(/\bnpm\s+(?:run|run-script)\s+([A-Za-z0-9:._-]+)/g)) {
      const name = match[1];
      if (visitedScripts.has(name)) continue;
      visitedScripts.add(name);
      if (typeof scripts[`pre${name}`] === 'string') scanCommand(scripts[`pre${name}`]);
      if (typeof scripts[name] === 'string') scanCommand(scripts[name]);
      if (typeof scripts[`post${name}`] === 'string') scanCommand(scripts[`post${name}`]);
    }

    // Extract direct repo-relative script/test paths referenced on the command line.
    for (const match of cmd.matchAll(
      /(?:^|[\s'"`(=])((?:\.\/)?(?:__tests__|tests|scripts|e2e|src|pages|lib|config)\/[^\s'"`&|;()]+?\.(?:mjs|cjs|js|ts|tsx|jsx|sh|py|json))(?=$|[\s'"`&|;)])/g,
    )) {
      const normalized = match[1].replace(/^\.\//, '');
      entryFiles.add(normalized);
    }
  };

  if (typeof vercelCfg?.buildCommand === 'string') {
    scanCommand(vercelCfg.buildCommand);
  }
  if (typeof scripts['build:vercel'] === 'string') {
    if (typeof scripts['prebuild:vercel'] === 'string') scanCommand(scripts['prebuild:vercel']);
    scanCommand(scripts['build:vercel']);
    if (typeof scripts['postbuild:vercel'] === 'string') scanCommand(scripts['postbuild:vercel']);
  }
  if (typeof vercelCfg?.ignoreCommand === 'string') {
    scanCommand(vercelCfg.ignoreCommand);
  }

  return {
    expandedScripts: [...visitedScripts],
    entryFiles: [...entryFiles].sort(),
  };
}

/**
 * Fast O(n) JS/TS comment stripper (uses slice-based chunk collection instead
 * of char-by-char concatenation so multi-MB generated files run in <2ms).
 */
function stripComments(source) {
  if (!source.includes('//') && !source.includes('/*')) return source;
  const chunks = [];
  let chunkStart = 0;
  let i = 0;
  const n = source.length;
  while (i < n) {
    const ch = source.charCodeAt(i);
    // ' (39), " (34), ` (96)
    if (ch === 39 || ch === 34 || ch === 96) {
      const quote = ch;
      i += 1;
      while (i < n) {
        const c = source.charCodeAt(i);
        if (c === 92) {
          i += 2;
          continue;
        }
        if (c === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }
    // '/' (47)
    if (ch === 47 && i + 1 < n) {
      const next = source.charCodeAt(i + 1);
      if (next === 47) {
        if (i > chunkStart) chunks.push(source.slice(chunkStart, i));
        i += 2;
        while (i < n && source.charCodeAt(i) !== 10) i += 1;
        chunkStart = i;
        continue;
      }
      if (next === 42) {
        if (i > chunkStart) chunks.push(source.slice(chunkStart, i));
        i += 2;
        while (i + 1 < n && !(source.charCodeAt(i) === 42 && source.charCodeAt(i + 1) === 47)) {
          i += 1;
        }
        i += 2;
        chunks.push(' ');
        chunkStart = i;
        continue;
      }
    }
    i += 1;
  }
  if (chunkStart === 0) return source;
  if (chunkStart < n) chunks.push(source.slice(chunkStart));
  return chunks.join('');
}

/**
 * Extracts local relative (`./`, `../`) and `@/` path-alias module specifiers
 * from JS/TS source code (static import/export, dynamic import(), require()).
 */
export function extractLocalImportSpecifiers(source) {
  if (!source.includes('./') && !source.includes('../') && !source.includes('@/')) {
    return [];
  }
  const cleaned = stripComments(source);
  const specs = new Set();

  // Linear-time (no catastrophic backtracking):
  // 1. Static `import ... from '...'` and `export ... from '...'`
  for (const m of cleaned.matchAll(
    /\b(?:import|export)\s+[^;'"`]{1,400}?\bfrom\s*['"]([^'"\n]+)['"]/g,
  )) {
    const spec = m[1];
    if (spec.startsWith('./') || spec.startsWith('../') || spec.startsWith('@/')) {
      specs.add(spec);
    }
  }

  // 2. Side-effect bare `import '...'`
  for (const m of cleaned.matchAll(/(?:^|[\n;{}])\s*import\s+['"]([^'"\n]+)['"]/g)) {
    const spec = m[1];
    if (spec.startsWith('./') || spec.startsWith('../') || spec.startsWith('@/')) {
      specs.add(spec);
    }
  }

  // 3. Dynamic `import('...')` and CommonJS `require('...')`
  for (const m of cleaned.matchAll(/\b(?:import|require)\s*\(\s*['"]([^'"\n]+)['"]\s*\)/g)) {
    const spec = m[1];
    if (spec.startsWith('./') || spec.startsWith('../') || spec.startsWith('@/')) {
      specs.add(spec);
    }
  }

  return [...specs];
}

function resolveTrackedSpecifier(fromFile, spec, trackedSet) {
  let base;
  if (spec.startsWith('@/')) {
    base = spec.slice(2);
  } else if (spec.startsWith('./') || spec.startsWith('../')) {
    base = path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), spec));
  } else {
    return null;
  }
  base = base.replace(/^\/+/, '');
  for (const ext of RESOLVE_EXTS) {
    const candidate = `${base}${ext}`;
    if (trackedSet.has(candidate)) {
      return candidate;
    }
  }
  return null;
}

function extractShellScriptSiblings(scriptFile, source, trackedSet) {
  const deps = [];
  const dir = path.posix.dirname(scriptFile);
  // Match `"$(dirname "$0")/foo.mjs"` or `scripts/foo.mjs`
  for (const m of source.matchAll(/\$\(dirname\s+["']?\$0["']?\)\/([A-Za-z0-9._/-]+)/g)) {
    const candidate = path.posix.normalize(path.posix.join(dir, m[1]));
    if (trackedSet.has(candidate)) deps.push(candidate);
  }
  for (const m of source.matchAll(
    /\b((?:scripts|__tests__|tests)\/[A-Za-z0-9._/-]+\.(?:mjs|cjs|js|sh|py))\b/g,
  )) {
    if (trackedSet.has(m[1])) deps.push(m[1]);
  }
  return deps;
}

/**
 * Files a build:vercel module names by path rather than imports: the first
 * argument of `new URL('<relative>', import.meta.url)` and repo-root string
 * literals under `__tests__/` (a probe spawned by path, a fixture read by
 * path). Comments are stripped first, so a sentence that cites another test
 * does not count. Over-inclusion only costs an upload slot; missing one breaks
 * the Vercel build, so anything that looks like a path to a tracked file counts.
 */
export function extractPathLiteralTargets(fromFile, source, trackedSet) {
  const targets = new Set();
  if (!source.includes('__tests__') && !source.includes('new URL(')) return [];
  const cleaned = stripComments(source);
  for (const m of cleaned.matchAll(/\bnew\s+URL\s*\(\s*['"`]([^'"`\n$]+)['"`]\s*,\s*import\.meta\.url\s*\)/g)) {
    const spec = m[1];
    if (!spec.startsWith('./') && !spec.startsWith('../')) continue;
    const rel = path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), spec));
    if (trackedSet.has(rel)) targets.add(rel);
  }
  for (const m of cleaned.matchAll(/['"`]\/?(__tests__\/[A-Za-z0-9._/-]+\.[A-Za-z0-9]+)['"`]/g)) {
    if (trackedSet.has(m[1])) targets.add(m[1]);
  }
  return [...targets];
}

/**
 * Everything the Vercel build executes or reads by import: the build:vercel
 * entry files and every module they reach, transitively. `edges` records how
 * each file was reached so a caller can name the importer of an ignored file.
 * `pathTargets` holds the files reached only by a path literal (see above).
 */
export function collectBuildVercelClosure({ trackedSet, readFile, pkg, vercelCfg = null, prefetchFiles = null }) {
  const { entryFiles } = collectBuildVercelEntryFiles(pkg, vercelCfg);
  const closure = new Set();
  const queue = [];
  const edges = [];
  const pathTargets = new Set();
  for (const entry of entryFiles) {
    if (!trackedSet.has(entry) || closure.has(entry)) continue;
    closure.add(entry);
    queue.push(entry);
  }
  const visit = (from, spec, target, kind) => {
    edges.push({ from, spec, target, kind });
    if (kind === 'path') pathTargets.add(target);
    if (!closure.has(target)) {
      closure.add(target);
      queue.push(target);
    }
  };
  while (queue.length > 0) {
    const wave = queue.splice(0, queue.length);
    if (typeof prefetchFiles === 'function') {
      const readableWave = wave.filter((rel) => rel.endsWith('.sh') || CODE_EXT_RE.test(rel));
      if (readableWave.length > 0) prefetchFiles(readableWave);
    }
    for (const current of wave) {
      let src = '';
      try {
        src = readFile(current);
      } catch {
        continue;
      }
      if (current.endsWith('.sh')) {
        for (const dep of extractShellScriptSiblings(current, src, trackedSet)) visit(current, dep, dep, 'shell');
        continue;
      }
      if (!CODE_EXT_RE.test(current)) continue;
      for (const spec of extractLocalImportSpecifiers(src)) {
        const target = resolveTrackedSpecifier(current, spec, trackedSet);
        if (target) visit(current, spec, target, 'import');
      }
      for (const target of extractPathLiteralTargets(current, src, trackedSet)) {
        visit(current, target, target, 'path');
      }
    }
  }
  return { entryFiles, closure, edges, pathTargets };
}

/* ── The generated __tests__ upload allowlist (2026-12-17) ───────────────
 * .vercelignore excludes /__tests__/* and re-includes exactly the top-level
 * __tests__ files the Vercel build reaches. The lines between these markers
 * are written by `--write-test-allowlist` and must equal the derived set:
 * a missing line would break the build, an extra line spends an upload slot
 * on a test only GitHub runs. Hand-excluding one test family at a time kept
 * the upload pinned against the 14,000-file ceiling (2026-12-07, 12-14, 12-16,
 * 12-17); deriving the list removes the reason to touch it by hand. */
export const TEST_ALLOWLIST_BEGIN =
  '# >>> BEGIN GENERATED: __tests__ files the Vercel build needs. Do not edit; run: node scripts/ci/check-vercelignore-parity.mjs --write-test-allowlist';
export const TEST_ALLOWLIST_END = '# <<< END GENERATED __tests__ allowlist';
const TOP_LEVEL_TEST_FILE_RE = /^__tests__\/[^/]+$/;

export function deriveBuildTestAllowlist(closure) {
  return [...closure].filter((rel) => TOP_LEVEL_TEST_FILE_RE.test(rel)).sort();
}

export function readTestAllowlistBlock(vercelignoreText) {
  const lines = String(vercelignoreText).split('\n');
  const begin = lines.findIndex((line) => line.trim() === TEST_ALLOWLIST_BEGIN);
  const end = lines.findIndex((line, index) => index > begin && line.trim() === TEST_ALLOWLIST_END);
  if (begin === -1 || end === -1) return null;
  const files = [];
  const malformed = [];
  for (const raw of lines.slice(begin + 1, end)) {
    const line = raw.trim();
    if (!line) continue;
    // One literal file per line: a glob here would re-include files no derivation chose.
    const m = line.match(/^!\/(__tests__\/[^/*?[\]!\\]+)$/);
    if (m) files.push(m[1]);
    else malformed.push(line);
  }
  return { begin, end, files, malformed };
}

export function renderTestAllowlistBlock(files) {
  return [TEST_ALLOWLIST_BEGIN, ...files.map((rel) => `!/${rel}`), TEST_ALLOWLIST_END].join('\n');
}

export function writeTestAllowlist(vercelignoreText, files) {
  const block = readTestAllowlistBlock(vercelignoreText);
  if (!block) throw new Error('.vercelignore has no generated __tests__ allowlist markers.');
  const lines = String(vercelignoreText).split('\n');
  return [...lines.slice(0, block.begin), renderTestAllowlistBlock(files), ...lines.slice(block.end + 1)].join('\n');
}

/**
 * Pure virtual-tree validator usable for both working trees, `git merge-tree`
 * snapshots, and isolated unit tests.
 */
export function validateVercelIgnoreTree({
  allTrackedFiles,
  readFile,
  prefetchFiles = null,
  repoRoot = null,
  maxUploadFiles = MAX_VERCEL_UPLOAD_FILES,
}) {
  const trackedSet = new Set(allTrackedFiles);
  const violations = [];

  if (!trackedSet.has('.vercelignore')) {
    return {
      includedCount: allTrackedFiles.length,
      excludedCount: 0,
      buildEntryCount: 0,
      walkedBuildDepsCount: 0,
      violations: [
        {
          kind: 'missing-vercelignore',
          file: '.vercelignore',
          message: 'Repository is missing .vercelignore.',
        },
      ],
    };
  }

  if (typeof prefetchFiles === 'function') {
    const coreFiles = [
      '.vercelignore',
      'package.json',
      'vercel.json',
      'scripts/art/store-headers.manifest.json',
      'next.config.js',
    ].filter((rel) => trackedSet.has(rel));
    if (coreFiles.length > 0) prefetchFiles(coreFiles);
  }

  const vercelignoreText = readFile('.vercelignore');
  const { isIgnored } = createVercelIgnoreMatcher(vercelignoreText, { repoRoot });

  // 1. Dead negation rules in `.vercelignore`
  for (const dead of findDeadNegations(vercelignoreText, { repoRoot })) {
    violations.push({
      kind: 'dead-vercelignore-negation',
      file: '.vercelignore',
      message: `Line ${dead.line} ("${dead.rule}") is ineffective under Vercel/gitignore top-down pruning because ancestor directory "${dead.blockedByDir}" is ignored. Un-ignore parent directory and use "/*" instead.`,
    });
  }

  // 2. Upload file count budget (Vercel hard-fails at 15,000 files)
  let includedCount = 0;
  let excludedCount = 0;
  for (const rel of allTrackedFiles) {
    if (isIgnored(rel)) excludedCount += 1;
    else includedCount += 1;
  }
  if (includedCount > maxUploadFiles) {
    violations.push({
      kind: 'vercel-upload-file-limit',
      file: '.vercelignore',
      message: `${includedCount} tracked files survive .vercelignore (ceiling: ${maxUploadFiles}, Vercel hard limit: ${VERCEL_HARD_FILE_LIMIT}). Exclude non-runtime caches/artifacts in .vercelignore.`,
    });
  }

  // 3. Parse package.json & vercel.json
  let pkg = {};
  let vercelCfg = null;
  if (trackedSet.has('package.json')) {
    try {
      pkg = JSON.parse(readFile('package.json'));
    } catch (err) {
      violations.push({
        kind: 'invalid-json',
        file: 'package.json',
        message: `package.json could not be parsed: ${err.message}`,
      });
    }
  }
  if (trackedSet.has('vercel.json')) {
    try {
      vercelCfg = JSON.parse(readFile('vercel.json'));
    } catch (err) {
      violations.push({
        kind: 'invalid-json',
        file: 'vercel.json',
        message: `vercel.json could not be parsed: ${err.message}`,
      });
    }
  }

  // 4. Expand ALL `build:vercel` + `ignoreCommand` entry files and walk transitive imports
  const { entryFiles, closure: buildSeen, edges: buildEdges } = collectBuildVercelClosure({
    trackedSet,
    readFile,
    pkg,
    vercelCfg,
    prefetchFiles,
  });

  for (const entry of entryFiles) {
    if (!trackedSet.has(entry)) {
      violations.push({
        kind: 'missing-build-vercel-entry',
        file: entry,
        message: `Referenced by build:vercel / vercel.json but not tracked in Git.`,
      });
      continue;
    }
    if (isIgnored(entry)) {
      violations.push({
        kind: 'vercelignored-build-entry',
        file: entry,
        message: `Executed during Vercel build/ignoreCommand but excluded by .vercelignore.`,
      });
    }
  }

  const reportedEdges = new Set();
  const recordIgnoredImport = (fromFile, spec, target, scope) => {
    const key = `${scope}:${fromFile}->${target}`;
    if (reportedEdges.has(key)) return;
    reportedEdges.add(key);
    violations.push({
      kind: scope === 'build' ? 'vercelignored-build-dependency' : 'vercelignored-app-dependency',
      file: fromFile,
      target,
      message: `${fromFile} imports "${spec}" -> "${target}", which is excluded by .vercelignore and will fail with ERR_MODULE_NOT_FOUND on Vercel.`,
    });
  };

  /* Path-literal edges (new URL(...), '__tests__/...' strings) feed the
     __tests__ allowlist below; reporting them here would also flag reads that
     only run outside the Vercel build (a live-schema branch, say), which the
     real-build parity job decides better than a static scan. */
  for (const edge of buildEdges) {
    if (edge.kind === 'path') continue;
    if (isIgnored(edge.target)) recordIgnoredImport(edge.from, edge.spec, edge.target, 'build');
  }

  // 4b. The generated __tests__ allowlist must equal what the build reaches,
  //     and no top-level __tests__ file outside it may be uploaded.
  const allowlistBlock = readTestAllowlistBlock(vercelignoreText);
  if (allowlistBlock) {
    const derived = deriveBuildTestAllowlist(buildSeen);
    const listed = new Set(allowlistBlock.files);
    const derivedSet = new Set(derived);
    const missing = derived.filter((rel) => !listed.has(rel));
    const extra = [...listed].filter((rel) => !derivedSet.has(rel)).sort();
    if (allowlistBlock.malformed.length > 0) {
      violations.push({
        kind: 'malformed-test-allowlist',
        file: '.vercelignore',
        message: `The generated __tests__ allowlist holds lines that are not "!/__tests__/<file>": ${allowlistBlock.malformed.slice(0, 5).join(', ')}. Run --write-test-allowlist.`,
      });
    }
    if (missing.length > 0 || extra.length > 0) {
      violations.push({
        kind: 'stale-test-allowlist',
        file: '.vercelignore',
        message: `The generated __tests__ allowlist does not match what build:vercel reaches (${missing.length} missing: ${missing.slice(0, 5).join(', ') || 'none'}; ${extra.length} not needed: ${extra.slice(0, 5).join(', ') || 'none'}). Run: node scripts/ci/check-vercelignore-parity.mjs --write-test-allowlist`,
      });
    }
    const uploadedUnneeded = allTrackedFiles.filter(
      (rel) => TOP_LEVEL_TEST_FILE_RE.test(rel) && !isIgnored(rel) && !derivedSet.has(rel),
    );
    if (uploadedUnneeded.length > 0) {
      violations.push({
        kind: 'unneeded-uploaded-test',
        file: '.vercelignore',
        message: `${uploadedUnneeded.length} top-level __tests__ file(s) reach the Vercel upload though build:vercel never reaches them (${uploadedUnneeded.slice(0, 5).join(', ')}). Only the generated allowlist may re-include __tests__ files.`,
      });
    }
  }

  // 5. Walk ALL Next.js application/config/middleware modules against `.vercelignore`
  const appFiles = allTrackedFiles.filter((rel) => {
    if (APP_ROOT_FILES_RE.test(rel)) return true;
    const top = rel.split('/')[0];
    return APP_SOURCE_ROOTS.includes(top) && CODE_EXT_RE.test(rel);
  });

  if (typeof prefetchFiles === 'function') {
    const readableAppFiles = appFiles.filter((rel) => !isIgnored(rel));
    if (readableAppFiles.length > 0) prefetchFiles(readableAppFiles);
  }

  for (const appFile of appFiles) {
    if (isIgnored(appFile)) {
      violations.push({
        kind: 'vercelignored-app-source',
        file: appFile,
        message: `Application/config module "${appFile}" is excluded by .vercelignore.`,
      });
      continue;
    }
    let src = '';
    try {
      src = readFile(appFile);
    } catch {
      continue;
    }
    for (const spec of extractLocalImportSpecifiers(src)) {
      const target = resolveTrackedSpecifier(appFile, spec, trackedSet);
      if (!target) continue;
      if (isIgnored(target)) {
        recordIgnoredImport(appFile, spec, target, 'app');
      }
    }
  }

  // 6. Store-header art manifest inputs (hashed during `npm run test:marketplace`)
  const artManifestPath = 'scripts/art/store-headers.manifest.json';
  if (trackedSet.has(artManifestPath)) {
    try {
      const manifest = JSON.parse(readFile(artManifestPath));
      const manifestPaths = [
        artManifestPath,
        ...Object.keys(manifest.script || {}),
        ...Object.keys(manifest.masters || {}),
        ...Object.keys(manifest.files || {}),
      ];
      for (const mp of manifestPaths) {
        if (!trackedSet.has(mp)) {
          violations.push({
            kind: 'missing-manifest-input',
            file: mp,
            message: `Referenced by ${artManifestPath} but not tracked in Git.`,
          });
        } else if (isIgnored(mp)) {
          violations.push({
            kind: 'vercelignored-manifest-input',
            file: mp,
            message: `Required by ${artManifestPath} (run in build:vercel) but excluded by .vercelignore.`,
          });
        }
      }
    } catch (err) {
      violations.push({
        kind: 'invalid-json',
        file: artManifestPath,
        message: `${artManifestPath} could not be parsed: ${err.message}`,
      });
    }
  }

  // 7. Bounded-solver runbook & next.config.js AUTH_CRITICAL_FILES
  if (trackedSet.has('next.config.js')) {
    const nextCfgSrc = readFile('next.config.js');
    const authBlock = nextCfgSrc.match(/AUTH_CRITICAL_FILES\s*=\s*\[([\s\S]*?)\]/);
    if (authBlock) {
      for (const m of authBlock[1].matchAll(/['"]([^'"]+)['"]/g)) {
        const rel = m[1];
        if (trackedSet.has(rel) && isIgnored(rel)) {
          violations.push({
            kind: 'vercelignored-auth-critical',
            file: rel,
            message: `AUTH_CRITICAL_FILES entry "${rel}" in next.config.js is excluded by .vercelignore.`,
          });
        }
      }
    }
  }

  return {
    includedCount,
    excludedCount,
    buildEntryCount: entryFiles.length,
    walkedBuildDepsCount: buildSeen.size,
    appFilesChecked: appFiles.length,
    violations,
  };
}

function gitExec(repoRoot, args, { allowNonZero = false } = {}) {
  try {
    const stdout = execFileSync('git', args, {
      cwd: repoRoot,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { status: 0, stdout, stderr: '' };
  } catch (err) {
    if (!allowNonZero) throw err;
    return {
      status: typeof err.status === 'number' ? err.status : 1,
      stdout: err.stdout ? String(err.stdout) : '',
      stderr: err.stderr ? String(err.stderr) : '',
    };
  }
}

export function validateWorkingTree(repoRoot, { maxUploadFiles = MAX_VERCEL_UPLOAD_FILES } = {}) {
  const lsRes = gitExec(repoRoot, ['ls-files', '-z']);
  const deletedRes = gitExec(repoRoot, ['ls-files', '-d', '-z'], { allowNonZero: true });
  const deletedSet = new Set((deletedRes.stdout || '').split('\0').filter(Boolean));
  const allTrackedFiles = lsRes.stdout
    .split('\0')
    .filter((rel) => rel && !deletedSet.has(rel));

  return validateVercelIgnoreTree({
    allTrackedFiles,
    readFile: (rel) => fs.readFileSync(path.join(repoRoot, rel), 'utf8'),
    repoRoot,
    maxUploadFiles,
  });
}

const GIT_CAT_FILE_BATCH_SIZE = 500;
const GIT_CAT_FILE_MAX_BUFFER = 128 * 1024 * 1024;

/**
 * Batch-reads Git blobs by OID using `git cat-file --batch` (binary-safe
 * length-prefixed parsing) instead of spawning one `git cat-file -p` per file.
 */
export function batchReadGitBlobs(repoRoot, oids, cache = new Map()) {
  const uniqueMissing = [];
  const seen = new Set();
  for (const oid of oids) {
    if (!oid || cache.has(oid) || seen.has(oid)) continue;
    seen.add(oid);
    uniqueMissing.push(oid);
  }
  if (uniqueMissing.length === 0) return cache;

  for (let start = 0; start < uniqueMissing.length; start += GIT_CAT_FILE_BATCH_SIZE) {
    const chunk = uniqueMissing.slice(start, start + GIT_CAT_FILE_BATCH_SIZE);
    const res = spawnSync('git', ['cat-file', '--batch'], {
      cwd: repoRoot,
      input: `${chunk.join('\n')}\n`,
      maxBuffer: GIT_CAT_FILE_MAX_BUFFER,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    if (res.error) throw res.error;
    if (res.status !== 0) {
      const stderr = res.stderr ? res.stderr.toString('utf8').trim() : '';
      throw new Error(`git cat-file --batch failed (exit ${res.status}): ${stderr}`);
    }

    const buf = res.stdout;
    let offset = 0;
    while (offset < buf.length) {
      const nlIdx = buf.indexOf(0x0a, offset);
      if (nlIdx === -1) break;
      const header = buf.subarray(offset, nlIdx).toString('utf8');
      offset = nlIdx + 1;
      if (!header) continue;
      if (header.endsWith(' missing')) continue;

      const firstSpace = header.indexOf(' ');
      const secondSpace = firstSpace === -1 ? -1 : header.indexOf(' ', firstSpace + 1);
      if (firstSpace === -1 || secondSpace === -1) {
        throw new Error(`Unexpected git cat-file --batch header: ${header}`);
      }
      const oid = header.slice(0, firstSpace);
      const size = Number(header.slice(secondSpace + 1));
      if (!Number.isFinite(size) || size < 0 || offset + size > buf.length) {
        throw new Error(`Invalid git cat-file --batch payload size for ${oid}: ${header}`);
      }
      cache.set(oid, buf.subarray(offset, offset + size).toString('utf8'));
      offset += size;
      // Git emits a trailing LF after each object's payload.
      if (offset < buf.length && buf[offset] === 0x0a) {
        offset += 1;
      }
    }
  }

  return cache;
}

/**
 * Lists all files and blob OIDs in a Git tree with a single `git ls-tree -r -z`.
 */
function listTreeEntries(repoRoot, treeSha) {
  const stdout = gitExec(repoRoot, ['ls-tree', '-r', '-z', treeSha]).stdout;
  const allFiles = [];
  const pathToOid = new Map();
  for (const entry of stdout.split('\0')) {
    if (!entry) continue;
    const tabIdx = entry.indexOf('\t');
    if (tabIdx === -1) continue;
    const meta = entry.slice(0, tabIdx);
    const relPath = entry.slice(tabIdx + 1);
    if (!relPath) continue;
    allFiles.push(relPath);
    const parts = meta.split(' ');
    if (parts[1] === 'blob' && parts[2]) {
      pathToOid.set(relPath, parts[2]);
    }
  }
  return { allFiles, pathToOid };
}

export function validateSimulatedMerge(
  repoRoot,
  baseRef,
  headRef = 'HEAD',
  { validateWhenUpToDate = false, maxUploadFiles = MAX_VERCEL_UPLOAD_FILES } = {},
) {
  const baseExists = gitExec(repoRoot, ['rev-parse', '--verify', '--quiet', baseRef], {
    allowNonZero: true,
  });
  if (baseExists.status !== 0) {
    return { skipped: true, reason: `base ref "${baseRef}" is not present locally`, violations: [] };
  }
  const headExists = gitExec(repoRoot, ['rev-parse', '--verify', '--quiet', headRef], {
    allowNonZero: true,
  });
  if (headExists.status !== 0) {
    return { skipped: true, reason: `head ref "${headRef}" is not present locally`, violations: [] };
  }

  const baseSha = baseExists.stdout.trim();
  const headSha = headExists.stdout.trim();
  const mergeBase = gitExec(repoRoot, ['merge-base', baseSha, headSha], { allowNonZero: true });
  if (mergeBase.status !== 0) {
    return { skipped: true, reason: 'no common ancestor between base and head', violations: [] };
  }
  if (!validateWhenUpToDate && mergeBase.stdout.trim() === baseSha) {
    return { skipped: true, reason: 'HEAD is already up to date with base', violations: [] };
  }

  const mergeRes = gitExec(repoRoot, ['merge-tree', '--write-tree', baseSha, headSha], {
    allowNonZero: true,
  });
  const firstLine = mergeRes.stdout.split('\n')[0]?.trim() || '';
  if (mergeRes.status !== 0 || !/^[0-9a-f]{40}$/.test(firstLine)) {
    return {
      skipped: false,
      violations: [
        {
          kind: 'merge-conflict-against-base',
          file: baseRef,
          message: `git merge-tree against ${baseRef} failed (exit ${mergeRes.status}).`,
        },
      ],
    };
  }

  const mergedTreeSha = firstLine;
  const { allFiles: allMergedFiles, pathToOid } = listTreeEntries(repoRoot, mergedTreeSha);

  const oidCache = new Map();
  const fallbackCache = new Map();
  const prefetchFiles = (paths) => {
    const oids = [];
    for (const rel of paths) {
      const oid = pathToOid.get(rel);
      if (oid && !oidCache.has(oid)) oids.push(oid);
    }
    if (oids.length > 0) {
      batchReadGitBlobs(repoRoot, oids, oidCache);
    }
  };
  const readBlob = (rel) => {
    const oid = pathToOid.get(rel);
    if (oid) {
      if (!oidCache.has(oid)) {
        batchReadGitBlobs(repoRoot, [oid], oidCache);
      }
      const cached = oidCache.get(oid);
      if (cached !== undefined) return cached;
    }
    if (fallbackCache.has(rel)) return fallbackCache.get(rel);
    const content = gitExec(repoRoot, ['cat-file', '-p', `${mergedTreeSha}:${rel}`]).stdout;
    fallbackCache.set(rel, content);
    return content;
  };

  const result = validateVercelIgnoreTree({
    allTrackedFiles: allMergedFiles,
    readFile: readBlob,
    prefetchFiles,
    repoRoot,
    maxUploadFiles,
  });

  return {
    skipped: false,
    mergedTreeSha,
    includedCount: result.includedCount,
    excludedCount: result.excludedCount,
    violations: result.violations.map((v) => ({
      ...v,
      message: `[simulated merge onto ${baseRef}] ${v.message}`,
    })),
  };
}

function parseCliArgs(argv) {
  const opts = {
    repoRoot: process.cwd(),
    mergeAgainst: null,
    head: 'HEAD',
    mergeOnly: false,
    maxUploadFiles: MAX_VERCEL_UPLOAD_FILES,
    writeTestAllowlist: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--merge-against' && argv[i + 1]) opts.mergeAgainst = argv[++i];
    else if (arg === '--head' && argv[i + 1]) opts.head = argv[++i];
    else if (arg === '--merge-only') opts.mergeOnly = true;
    else if (arg === '--write-test-allowlist') opts.writeTestAllowlist = true;
    else if (arg === '--repo' && argv[i + 1]) opts.repoRoot = path.resolve(argv[++i]);
    else if (arg === '--max-upload-files' && argv[i + 1]) opts.maxUploadFiles = Number(argv[++i]);
  }
  return opts;
}

function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  const t0 = Date.now();

  if (opts.writeTestAllowlist) {
    const tracked = gitExec(opts.repoRoot, ['ls-files', '-z']).stdout.split('\0').filter(Boolean);
    const trackedSet = new Set(tracked);
    const read = (rel) => fs.readFileSync(path.join(opts.repoRoot, rel), 'utf8');
    const pkg = JSON.parse(read('package.json'));
    const vercelCfg = trackedSet.has('vercel.json') ? JSON.parse(read('vercel.json')) : null;
    const { closure } = collectBuildVercelClosure({ trackedSet, readFile: read, pkg, vercelCfg });
    const files = deriveBuildTestAllowlist(closure);
    const target = path.join(opts.repoRoot, '.vercelignore');
    fs.writeFileSync(target, writeTestAllowlist(fs.readFileSync(target, 'utf8'), files));
    console.log(`[check-vercelignore-parity] wrote ${files.length} __tests__ allowlist entries to .vercelignore.`);
    return;
  }

  if (opts.mergeOnly) {
    if (!opts.mergeAgainst) {
      console.error('[check-vercelignore-parity] FAILED: --merge-only requires --merge-against <baseRef>.');
      process.exit(1);
    }
    const mergeRes = validateSimulatedMerge(opts.repoRoot, opts.mergeAgainst, opts.head, {
      validateWhenUpToDate: true,
      maxUploadFiles: opts.maxUploadFiles,
    });
    const elapsedMs = Date.now() - t0;
    if (mergeRes.skipped) {
      console.error(
        `[check-vercelignore-parity] FAILED: simulated merge-only check could not run (${mergeRes.reason}, ${elapsedMs}ms).`,
      );
      process.exit(1);
    }
    if (mergeRes.violations.length > 0) {
      console.error(
        `[check-vercelignore-parity] FAILED: ${mergeRes.violations.length} violation(s) in simulated merge (${opts.head} onto ${opts.mergeAgainst}, ${elapsedMs}ms):`,
      );
      for (const v of mergeRes.violations) {
        console.error(`  - [${v.kind}] ${v.file}: ${v.message}`);
      }
      process.exit(1);
    }
    console.log(
      `[check-vercelignore-parity] OK: simulated merge (${opts.head} onto ${opts.mergeAgainst}) verified (${mergeRes.includedCount} upload files / ${opts.maxUploadFiles} max, ${elapsedMs}ms).`,
    );
    return;
  }

  const working = validateWorkingTree(opts.repoRoot, { maxUploadFiles: opts.maxUploadFiles });
  const allViolations = [...working.violations];
  let mergeSummary = '';

  if (opts.mergeAgainst) {
    const mergeRes = validateSimulatedMerge(opts.repoRoot, opts.mergeAgainst, opts.head, {
      maxUploadFiles: opts.maxUploadFiles,
    });
    if (!mergeRes.skipped) {
      allViolations.push(...mergeRes.violations);
      mergeSummary = `; simulated merge onto ${opts.mergeAgainst} checked`;
    } else {
      mergeSummary = `; merge-tree skipped (${mergeRes.reason})`;
    }
  }

  const elapsedMs = Date.now() - t0;
  if (allViolations.length > 0) {
    console.error(
      `[check-vercelignore-parity] FAILED: ${allViolations.length} violation(s) (${working.includedCount} upload files, ${working.walkedBuildDepsCount} build:vercel deps walked${mergeSummary}, ${elapsedMs}ms):`,
    );
    for (const v of allViolations) {
      console.error(`  - [${v.kind}] ${v.file}: ${v.message}`);
    }
    process.exit(1);
  }

  console.log(
    `[check-vercelignore-parity] OK: ${working.buildEntryCount} build:vercel entries (${working.walkedBuildDepsCount} transitive deps), ${working.appFilesChecked} app modules, ${working.includedCount}/${opts.maxUploadFiles} Vercel upload files (${working.excludedCount} excluded)${mergeSummary} (${elapsedMs}ms).`,
  );
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main();
}
