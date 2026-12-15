#!/usr/bin/env node
/**
 * CI GATE: React Rules of Hooks (incident 2026-12-14 /auth/login crashes 3588, 3590, 3592, 3593)
 *
 * Root cause of the 4 live /auth/login crashes on Dec 14, 2026:
 * PR #4005 placed `const triviaHandoff = useMemo(...)` inside `useEffect(...)`
 * in `pages/auth/login.js`, triggering Minified React error #321 ("Invalid hook call")
 * in production. `eslint.config.mjs` already enabled `react-hooks/rules-of-hooks`,
 * but no workflow in `.github/workflows/build-safety-gate.yml` executed it.
 *
 * This script runs ESLint's `react-hooks/rules-of-hooks` rule ONLY (no heavy
 * import/Next rules, zero allowlist) across every tracked JS/JSX/TS/TSX file under
 * `pages/` and `src/` (or explicit file paths passed as CLI args for unit tests),
 * failing CI before merge if any conditional, nested, or loop hook call exists.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '../..');

const SOURCE_RE = /\.(?:js|jsx|ts|tsx|mjs|cjs)$/;
const TARGET_DIRS = ['pages', 'src', 'app', 'lib', 'vendor/commander-shared/src'];

export function collectTargetFiles(rootDir = REPO_ROOT, explicitFiles = []) {
  if (explicitFiles.length > 0) {
    return explicitFiles.map((f) => resolve(rootDir, f));
  }
  const existingDirs = TARGET_DIRS.filter((dir) => existsSync(resolve(rootDir, dir)));
  if (existingDirs.length === 0) {
    return [];
  }
  const inv = spawnSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', ...existingDirs], {
    cwd: rootDir,
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
  });
  if (inv.status !== 0) {
    throw new Error(`git ls-files failed: ${inv.stderr || inv.status}`);
  }
  return inv.stdout
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && SOURCE_RE.test(line))
    .map((line) => resolve(rootDir, line))
    .filter((abs) => existsSync(abs));
}

export async function checkReactHooksRules({ rootDir = REPO_ROOT, files } = {}) {
  const rootRequire = createRequire(resolve(rootDir, 'package.json'));
  const { ESLint } = rootRequire('eslint');
  const nextCoreEntry = pathToFileURL(rootRequire.resolve('eslint-config-next/core-web-vitals')).href;
  const nextCoreMod = await import(nextCoreEntry);
  const nextConfigs = nextCoreMod.default ?? nextCoreMod;
  const nextBase = nextConfigs.find((c) => c?.plugins?.['react-hooks']);
  const nextTs = nextConfigs.find((c) => c?.name === 'next/typescript');
  if (!nextBase?.plugins?.['react-hooks'] || !nextBase?.languageOptions?.parser) {
    throw new Error('eslint-config-next/core-web-vitals did not expose react-hooks plugin/parser');
  }
  if (!nextTs?.languageOptions?.parser) {
    throw new Error('eslint-config-next/core-web-vitals did not expose next/typescript parser');
  }
  const reactHooks = nextBase.plugins['react-hooks'];

  const targetFiles = collectTargetFiles(rootDir, files ?? []);
  const eslint = new ESLint({
    cwd: rootDir,
    allowInlineConfig: false,
    overrideConfigFile: true,
    overrideConfig: [
      {
        files: ['**/*.{js,jsx,mjs,cjs}'],
        languageOptions: nextBase.languageOptions,
        plugins: { 'react-hooks': reactHooks },
        rules: {
          'react-hooks/rules-of-hooks': 'error',
        },
      },
      {
        files: ['**/*.{ts,tsx}'],
        languageOptions: nextTs.languageOptions,
        plugins: { 'react-hooks': reactHooks },
        rules: {
          'react-hooks/rules-of-hooks': 'error',
        },
      },
    ],
  });

  const violations = [];
  const inRepoFiles = [];
  const externalFiles = [];
  for (const abs of targetFiles) {
    const rel = relative(rootDir, abs);
    if (rel.startsWith('..') || rel.startsWith('/')) {
      externalFiles.push(abs);
    } else {
      inRepoFiles.push(abs);
    }
  }

  const recordResults = (results, displayPathOverride = null) => {
    for (const res of results) {
      for (const msg of res.messages) {
        if (msg.fatal === true || msg.ruleId === 'react-hooks/rules-of-hooks') {
          violations.push({
            file: displayPathOverride ?? relative(rootDir, res.filePath),
            line: msg.line ?? 0,
            column: msg.column ?? 0,
            message: msg.fatal === true ? `[parse error] ${msg.message}` : msg.message,
          });
        }
      }
    }
  };

  const BATCH_SIZE = 200;
  for (let i = 0; i < inRepoFiles.length; i += BATCH_SIZE) {
    const batch = inRepoFiles.slice(i, i + BATCH_SIZE);
    const results = await eslint.lintFiles(batch);
    recordResults(results);
  }

  for (const abs of externalFiles) {
    const code = readFileSync(abs, 'utf8');
    const results = await eslint.lintText(code, {
      filePath: resolve(rootDir, '__external__', basename(abs)),
    });
    recordResults(results, abs);
  }

  return { scanned: targetFiles.length, violations };
}

async function main() {
  const args = process.argv.slice(2);
  const started = Date.now();
  const { scanned, violations } = await checkReactHooksRules({
    rootDir: REPO_ROOT,
    files: args,
  });
  const elapsedMs = Date.now() - started;

  if (violations.length > 0) {
    console.error(
      `[react-hooks-gate] FAILED: ${violations.length} React Rules of Hooks violation(s) found across ${scanned} file(s) (${elapsedMs} ms):`
    );
    for (const v of violations) {
      console.error(`  ${v.file}:${v.line}:${v.column}: ${v.message}`);
    }
    process.exit(1);
  }

  console.log(
    `[react-hooks-gate] PASS: 0 React Rules of Hooks violations across ${scanned} file(s) (${elapsedMs} ms).`
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error('[react-hooks-gate] ERROR:', err);
    process.exit(1);
  });
}
