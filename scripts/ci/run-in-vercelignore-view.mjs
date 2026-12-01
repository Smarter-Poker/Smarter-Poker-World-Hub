#!/usr/bin/env node
/**
 * scripts/ci/run-in-vercelignore-view.mjs
 *
 * Executes a command inside an ephemeral, non-destructive shadow directory
 * containing ONLY the repository files that survive `.vercelignore` (using
 * Vercel's exact top-down directory-pruning semantics).
 *
 * Why hardlinks (or copies on cross-device mounts) instead of file symlinks:
 *   Node ESM resolves symlink realpaths back to the original repository root,
 *   which would let an ignored sibling file (`./helpers/postgres-scratch.mjs`)
 *   still resolve through the original directory. Hardlinks/copies keep
 *   `realpath` strictly inside the shadow root so any file stripped by
 *   `.vercelignore` genuinely throws `ERR_MODULE_NOT_FOUND` or `ENOENT` at
 *   runtime — identical to Vercel's `/vercel/path0` build sandbox.
 *
 * Usage:
 *   node scripts/ci/run-in-vercelignore-view.mjs [--repo <dir>] [--shadow-parent <dir>] -- <cmd> [args...]
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createVercelIgnoreMatcher } from './check-vercelignore-parity.mjs';

function parseArgs(argv) {
  const dashDash = argv.indexOf('--');
  if (dashDash === -1 || dashDash === argv.length - 1) {
    throw new Error(
      'Usage: node scripts/ci/run-in-vercelignore-view.mjs [--repo <dir>] [--shadow-parent <dir>] -- <cmd> [args...]',
    );
  }
  const flagArgs = argv.slice(0, dashDash);
  const cmdArgs = argv.slice(dashDash + 1);
  const opts = {
    repoRoot: process.cwd(),
    shadowParent: null,
    cmd: cmdArgs[0],
    args: cmdArgs.slice(1),
  };
  for (let i = 0; i < flagArgs.length; i += 1) {
    if (flagArgs[i] === '--repo' && flagArgs[i + 1]) opts.repoRoot = path.resolve(flagArgs[++i]);
    else if (flagArgs[i] === '--shadow-parent' && flagArgs[i + 1]) {
      opts.shadowParent = path.resolve(flagArgs[++i]);
    }
  }
  return opts;
}

function listTrackedFiles(repoRoot) {
  const out = execFileSync('git', ['ls-files', '-z'], {
    cwd: repoRoot,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let deletedSet = new Set();
  try {
    const del = execFileSync('git', ['ls-files', '-d', '-z'], {
      cwd: repoRoot,
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    deletedSet = new Set(del.split('\0').filter(Boolean));
  } catch {
    // ignore
  }
  return out.split('\0').filter((rel) => rel && !deletedSet.has(rel));
}

function chooseShadowParent(repoRoot, explicitParent) {
  const candidates = [
    explicitParent,
    process.env.RUNNER_TEMP,
    process.env.TMPDIR,
    os.tmpdir(),
    '/tmp',
  ].filter(Boolean);

  let repoDev = null;
  try {
    repoDev = fs.statSync(repoRoot).dev;
  } catch {
    // ignore
  }

  // Prefer a writable temp parent on the same filesystem so hardlinks succeed in ~150ms.
  for (const cand of candidates) {
    try {
      const resolved = path.resolve(cand);
      const st = fs.statSync(resolved);
      if (st.isDirectory()) {
        fs.accessSync(resolved, fs.constants.W_OK | fs.constants.X_OK);
        if (repoDev !== null && st.dev === repoDev) return resolved;
      }
    } catch {
      // try next
    }
  }

  for (const cand of candidates) {
    try {
      const resolved = path.resolve(cand);
      if (fs.statSync(resolved).isDirectory()) {
        fs.accessSync(resolved, fs.constants.W_OK | fs.constants.X_OK);
        return resolved;
      }
    } catch {
      // try next
    }
  }

  throw new Error(`No writable temp root found among: ${candidates.join(', ')}`);
}

export function materializeVercelIgnoreShadow(repoRoot, { shadowParent = null } = {}) {
  const vercelignorePath = path.join(repoRoot, '.vercelignore');
  if (!fs.existsSync(vercelignorePath)) {
    throw new Error(`.vercelignore not found in ${repoRoot}`);
  }
  const vercelignoreText = fs.readFileSync(vercelignorePath, 'utf8');
  const { isIgnored } = createVercelIgnoreMatcher(vercelignoreText, { repoRoot });
  const tracked = listTrackedFiles(repoRoot);

  const parent = chooseShadowParent(repoRoot, shadowParent);
  const shadowDir = fs.mkdtempSync(path.join(parent, 'wh-vercelignore-view-'));

  // Pure asset/SQL top-level directories never resolve relative JS module
  // imports upward; if zero tracked files inside them are ignored by
  // .vercelignore, symlink the whole directory instead of linking 5,000+ files.
  const SYMLINKABLE_NON_CODE_DIRS = new Set(['public', 'supabase', 'styles']);
  const dirHasIgnored = new Set();
  const dirHasIncluded = new Set();
  for (const rel of tracked) {
    const slash = rel.indexOf('/');
    if (slash === -1) continue;
    const top = rel.slice(0, slash);
    if (!SYMLINKABLE_NON_CODE_DIRS.has(top)) continue;
    if (isIgnored(rel)) dirHasIgnored.add(top);
    else dirHasIncluded.add(top);
  }
  const wholeDirSymlinks = new Set(
    [...dirHasIncluded].filter((top) => !dirHasIgnored.has(top)),
  );
  for (const top of wholeDirSymlinks) {
    fs.symlinkSync(path.join(repoRoot, top), path.join(shadowDir, top));
  }

  let useHardlinks = true;
  const createdDirs = new Set([shadowDir]);
  const ensureDir = (dir) => {
    if (createdDirs.has(dir)) return;
    fs.mkdirSync(dir, { recursive: true });
    createdDirs.add(dir);
  };

  let includedCount = 0;
  let excludedCount = 0;

  for (const rel of tracked) {
    if (isIgnored(rel)) {
      excludedCount += 1;
      continue;
    }
    const slash = rel.indexOf('/');
    if (slash !== -1 && wholeDirSymlinks.has(rel.slice(0, slash))) {
      includedCount += 1;
      continue;
    }
    const src = path.join(repoRoot, rel);
    const dst = path.join(shadowDir, rel);
    ensureDir(path.dirname(dst));

    if (useHardlinks) {
      try {
        fs.linkSync(src, dst);
      } catch (err) {
        if (err && err.code === 'ENOENT') continue;
        if (err && (err.code === 'EXDEV' || err.code === 'EPERM' || err.code === 'EMLINK' || err.code === 'ENOTSUP')) {
          const lstat = fs.lstatSync(src);
          if (lstat.isSymbolicLink()) {
            fs.symlinkSync(fs.readlinkSync(src), dst);
          } else {
            useHardlinks = false;
            fs.copyFileSync(src, dst);
          }
        } else {
          throw err;
        }
      }
    } else {
      try {
        fs.copyFileSync(src, dst);
      } catch (err) {
        if (err && err.code === 'ENOENT') continue;
        const lstat = fs.lstatSync(src);
        if (lstat.isSymbolicLink()) {
          fs.symlinkSync(fs.readlinkSync(src), dst);
        } else {
          throw err;
        }
      }
    }
    includedCount += 1;
  }

  // Symlink node_modules and .git (Vercel keeps .git for ignoreCommand and installs node_modules).
  for (const runtimeEntry of ['node_modules', '.git']) {
    const src = path.join(repoRoot, runtimeEntry);
    const dst = path.join(shadowDir, runtimeEntry);
    if (fs.existsSync(src) && !fs.existsSync(dst)) {
      fs.symlinkSync(src, dst);
    }
  }

  return {
    shadowDir,
    includedCount,
    excludedCount,
    cleanup: () => fs.rmSync(shadowDir, { recursive: true, force: true }),
  };
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const t0 = Date.now();
  const shadow = materializeVercelIgnoreShadow(opts.repoRoot, { shadowParent: opts.shadowParent });

  const handleSignal = (sig) => {
    try {
      shadow.cleanup();
    } catch {
      // ignore cleanup error on signal
    }
    process.exit(sig === 'SIGINT' ? 130 : 143);
  };
  process.once('SIGINT', handleSignal);
  process.once('SIGTERM', handleSignal);

  console.log(
    `[run-in-vercelignore-view] Materialized ${shadow.includedCount} surviving files (${shadow.excludedCount} excluded by .vercelignore) in ${Date.now() - t0}ms; running: ${opts.cmd} ${opts.args.join(' ')}`,
  );

  try {
    const res = spawnSync(opts.cmd, opts.args, {
      cwd: shadow.shadowDir,
      env: process.env,
      stdio: 'inherit',
    });
    if (res.error) {
      console.error(`[run-in-vercelignore-view] Spawn failed: ${res.error.message}`);
      process.exit(1);
    }
    process.exit(typeof res.status === 'number' ? res.status : 1);
  } finally {
    shadow.cleanup();
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main();
}
