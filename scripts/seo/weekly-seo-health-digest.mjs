#!/usr/bin/env node
/**
 * One-Command Weekly SEO, AEO, MCP & Conversion Health Digest (Phase 75)
 *
 * Runs all 5 read-only SEO/AEO/CRO auditors in sequence and prints a single
 * pass/fail summary for weekly operational monitoring.
 *
 * Usage:
 *   node scripts/seo/weekly-seo-health-digest.mjs --dry-run
 *   node scripts/seo/weekly-seo-health-digest.mjs --days 7
 */

import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../..');

const dryRun = process.argv.includes('--dry-run');
const daysIdx = process.argv.indexOf('--days');
const days = daysIdx >= 0 && process.argv[daysIdx + 1] ? process.argv[daysIdx + 1] : '7';

const CHECKS = [
  { name: 'Striking-Distance CRO Audit', args: ['scripts/seo/audit-striking-distance.mjs'] },
  { name: 'MCP & AI Grounding Audit', args: ['scripts/seo/audit-mcp-grounding.mjs'] },
  { name: '25-Prompt AI Citation Audit', args: ['scripts/seo/audit-ai-citations.mjs'] },
  { name: 'Internal Link-Graph Audit', args: ['scripts/seo/audit-internal-link-graph.mjs'] },
  {
    name: 'Live Schema & TTFB Canary',
    args: dryRun
      ? ['scripts/seo/audit-live-schema-and-ttfb.mjs', '--dry-run']
      : ['scripts/seo/audit-live-schema-and-ttfb.mjs'],
  },
  {
    name: 'Sitemap Freshness Audit',
    args: dryRun
      ? ['scripts/seo/audit-sitemap-freshness.mjs', '--dry-run']
      : ['scripts/seo/audit-sitemap-freshness.mjs'],
  },
  {
    name: 'Organic Conversion Report',
    args: dryRun
      ? ['scripts/seo/organic-conversion-report.mjs', '--dry-run']
      : ['scripts/seo/organic-conversion-report.mjs', '--days', days],
  },
];

let failed = 0;
console.log(`=== Smarter.Poker Weekly SEO & Conversion Health Digest (${dryRun ? 'DRY-RUN' : `Last ${days} Days`}) ===\n`);

for (const check of CHECKS) {
  const res = spawnSync(process.execPath, check.args, { cwd: ROOT, encoding: 'utf8' });
  const ok = res.status === 0;
  if (!ok) failed += 1;
  console.log(`[${ok ? 'PASS' : 'FAIL'}] ${check.name}`);
  if (!ok && res.stderr) {
    console.error(res.stderr.trim());
  }
}

console.log(`\nDigest Result: ${CHECKS.length - failed}/${CHECKS.length} checks passed.`);
if (failed > 0) process.exit(1);
