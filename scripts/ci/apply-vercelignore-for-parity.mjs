#!/usr/bin/env node
/**
 * scripts/ci/apply-vercelignore-for-parity.mjs
 *
 * Ephemeral GitHub Actions helper for the `Vercel Build Parity (webpack)` job.
 *
 * Removes tracked files matched by `.vercelignore` from the ephemeral runner
 * workspace right before `npm run build:vercel` executes so that the full
 * pre-build test suite + Next.js webpack build runs against the EXACT file set
 * Vercel uploads into `/vercel/path0`.
 *
 * Safety boundary:
 *   Refuses to mutate any local developer checkout. Requires BOTH
 *   `--confirm-ephemeral-ci` AND (`GITHUB_ACTIONS=true` or `--allow-temp-fixture`
 *   in tests). Never deletes `.git/`, `node_modules/`, or `.next/`.
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  MAX_VERCEL_UPLOAD_FILES,
  VERCEL_HARD_FILE_LIMIT,
  createVercelIgnoreMatcher,
} from './check-vercelignore-parity.mjs';

const PROTECTED_TOP_LEVEL = new Set(['.git', 'node_modules', '.next']);

export function applyVercelIgnoreInPlace(
  repoRoot,
  {
    confirmEphemeralCi = false,
    allowTempFixture = false,
    maxUploadFiles = MAX_VERCEL_UPLOAD_FILES,
  } = {},
) {
  if (!confirmEphemeralCi) {
    throw new Error('Refusing to strip files without --confirm-ephemeral-ci.');
  }
  if (!allowTempFixture && process.env.GITHUB_ACTIONS !== 'true') {
    throw new Error('Refusing to strip tracked files outside GITHUB_ACTIONS=true.');
  }

  const vercelignorePath = path.join(repoRoot, '.vercelignore');
  if (!fs.existsSync(vercelignorePath)) {
    throw new Error(`.vercelignore not found in ${repoRoot}`);
  }

  const vercelignoreText = fs.readFileSync(vercelignorePath, 'utf8');
  const { isIgnored } = createVercelIgnoreMatcher(vercelignoreText, { repoRoot });

  const tracked = execFileSync('git', ['ls-files', '-z'], {
    cwd: repoRoot,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
    .split('\0')
    .filter(Boolean);

  let removedCount = 0;
  let survivingCount = 0;

  for (const rel of tracked) {
    const top = rel.split('/')[0];
    if (PROTECTED_TOP_LEVEL.has(top)) {
      continue;
    }
    if (isIgnored(rel)) {
      const abs = path.join(repoRoot, rel);
      if (fs.existsSync(abs) || fs.lstatSync(abs, { throwIfNoEntry: false })) {
        fs.rmSync(abs, { force: true });
        removedCount += 1;
      }
    } else {
      survivingCount += 1;
    }
  }

  if (survivingCount > maxUploadFiles) {
    throw new Error(
      `Vercel upload file budget exceeded: ${survivingCount} surviving tracked files > ceiling ${maxUploadFiles} (Vercel hard limit: ${VERCEL_HARD_FILE_LIMIT}).`,
    );
  }

  return { removedCount, survivingCount };
}

function main() {
  const argv = process.argv.slice(2);
  let repoRoot = process.cwd();
  let confirmEphemeralCi = false;
  let allowTempFixture = false;
  let maxUploadFiles = MAX_VERCEL_UPLOAD_FILES;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--confirm-ephemeral-ci') confirmEphemeralCi = true;
    else if (arg === '--allow-temp-fixture') allowTempFixture = true;
    else if (arg === '--repo' && argv[i + 1]) repoRoot = path.resolve(argv[++i]);
    else if (arg === '--max-upload-files' && argv[i + 1]) maxUploadFiles = Number(argv[++i]);
  }

  const { removedCount, survivingCount } = applyVercelIgnoreInPlace(repoRoot, {
    confirmEphemeralCi,
    allowTempFixture,
    maxUploadFiles,
  });

  console.log(
    `[apply-vercelignore-for-parity] Stripped ${removedCount} .vercelignore-excluded tracked file(s); ${survivingCount}/${maxUploadFiles} files remain for Vercel build parity.`,
  );
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main();
}
