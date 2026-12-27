#!/usr/bin/env node
/**
 * Post-deploy reconciliation CLI: inspects commits up to the live deployed SHA
 * for `Fixes-Alert: <id>[, <id>...]` trailers and idempotently transitions
 * matching `operational_alert_events` rows to `verified_fixed`.
 *
 * Usage:
 *   node scripts/ops/reconcile-deployed-alert-fixes.mjs --deployed-sha <sha> [--since <ref>] [--dry-run] [--json]
 */

import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { isCommitAncestorOf, reconcileDeployedAlertFixes } from '../../src/lib/ops/alertFixTrailers.mjs';

export function parseArgs(argv) {
  const args = { deployedSha: null, since: 'HEAD~50', dryRun: false, json: false, repo: 'Smarter-Poker-World-Hub' };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === '--deployed-sha' && argv[i + 1]) args.deployedSha = argv[++i];
    else if (flag === '--since' && argv[i + 1]) args.since = argv[++i];
    else if (flag === '--repo' && argv[i + 1]) args.repo = argv[++i];
    else if (flag === '--dry-run') args.dryRun = true;
    else if (flag === '--json') args.json = true;
  }
  return args;
}

export function readGitCommits({ deployedSha, since = 'HEAD~50', cwd = process.cwd(), execGit = execFileSync } = {}) {
  const range = since ? `${since}..${deployedSha}` : deployedSha;
  const raw = execGit(
    'git',
    ['log', range, '--format=%H%x1f%B%x1e'],
    { cwd, encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 },
  );
  return String(raw || '')
    .split('\x1e')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const idx = entry.indexOf('\x1f');
      if (idx <= 0) return null;
      return { sha: entry.slice(0, idx).trim(), message: entry.slice(idx + 1).trim() };
    })
    .filter(Boolean);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const deployedSha = args.deployedSha || execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const commits = readGitCommits({ deployedSha, since: args.since });

  const url = String(process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
  const key = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !key) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required');
  }

  const { createClient } = await import('@supabase/supabase-js');
  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const result = await reconcileDeployedAlertFixes({
    supabase,
    deployedSha,
    commits,
    isAncestor: (c, d) => isCommitAncestorOf(c, d),
    repo: args.repo,
    dryRun: args.dryRun,
  });

  if (args.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(
      `[reconcile-deployed-alert-fixes] deployed=${result.deployedSha.slice(0, 10)} dryRun=${result.dryRun} `
      + `referenced=${result.referencedIds.length} updated=${result.updatedIds.length} `
      + `alreadyClosed=${result.alreadyClosedIds.length} missing=${result.missingIds.length}`,
    );
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error('[reconcile-deployed-alert-fixes] fatal:', err?.message || err);
    process.exit(1);
  });
}
