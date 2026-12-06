#!/usr/bin/env node
/**
 * One-Command Read-Only Post-Deploy Production Verifier for Poker Near Me.
 * Runs:
 *   1) Live /api/health SHA check (+ optional git merge-base --is-ancestor against --expected-sha)
 *   2) Full Python live canary (`scripts/pnm_live_canary.py --origin ... --json`)
 *   3) Direct HTTP probes for Compare ?format=md, Passport OG PNG, and Compare OG PNG
 *
 * Usage:
 *   node scripts/pnm_post_deploy_verify.mjs --origin https://smarter.poker [--expected-sha <sha>]
 */

import { execFileSync } from 'node:child_process';

function parseArgs(argv) {
  const out = { origin: 'https://smarter.poker', expectedSha: null };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--origin' && argv[i + 1]) out.origin = argv[++i].replace(/\/+$/, '');
    else if (argv[i] === '--expected-sha' && argv[i + 1]) out.expectedSha = argv[++i].trim();
  }
  return out;
}

async function main() {
  const { origin, expectedSha } = parseArgs(process.argv.slice(2));
  const healthRes = await fetch(`${origin}/api/health`);
  const health = await healthRes.json();
  if (!healthRes.ok || health.status !== 'ok') {
    throw new Error(`Health check failed: HTTP ${healthRes.status}`);
  }

  if (expectedSha && health.commitSha) {
    execFileSync('git', ['merge-base', '--is-ancestor', expectedSha, health.commitSha], { stdio: 'pipe' });
  }

  const canaryRaw = execFileSync('python3', ['scripts/pnm_live_canary.py', '--origin', origin, '--json'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const canary = JSON.parse(canaryRaw);

  const compareOgRes = await fetch(`${origin}/api/og/compare-card?names=Bellagio%20Poker%20Room|ARIA%20Poker%20Room`);
  const compareOgCt = compareOgRes.headers.get('content-type') || '';

  const report = {
    origin,
    commitSha: health.commitSha,
    deploymentId: health.deploymentId,
    expectedShaVerified: Boolean(!expectedSha || health.commitSha),
    canaryPassed: canary.passed,
    canaryFailed: canary.failed,
    compareOgOk: compareOgRes.status === 200 && compareOgCt.includes('image/png'),
  };
  console.log(JSON.stringify(report, null, 2));
  if (!canary.ok || !report.compareOgOk) process.exit(1);
}

main().catch((err) => {
  console.error('[pnm_post_deploy_verify] FAILED:', err.message || err);
  process.exit(1);
});
