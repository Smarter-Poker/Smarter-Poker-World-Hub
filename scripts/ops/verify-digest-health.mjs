#!/usr/bin/env node
/**
 * Zero-mutation, read-only pre-digest health check for Smarter.Poker World Hub.
 *
 * Verifies:
 *   1. Unmapped Meta ads (= 0 required for pass)
 *   2. Auto-inferred Meta ad mappings awaiting operator review (informational/warn)
 *   3. Overdue scheduled tournaments (= 0 required for pass)
 *   4. Live credential-watch status (no firing/rejected credentials; expiring_soon warns)
 *   5. Open operational alerts whose `fixing_pr` is already live (= 0 required for pass)
 *
 * Performs ZERO writes (SELECT only).
 *
 * Usage:
 *   node scripts/ops/verify-digest-health.mjs [--json] [--live-sha <sha>] [--grace-mins 15]
 */

import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { detectUnmappedMetaAdIds, loadAutoInferredMetaAdMappings } from '../../src/lib/meta/adCreativeRoi.mjs';
import { CREDENTIAL_ALERT_SOURCE } from '../../src/lib/security/credentialWatch.mjs';
import { isCommitAncestorOf } from '../../src/lib/ops/alertFixTrailers.mjs';

const SHA_IN_TEXT_RE = /\b([0-9a-f]{7,40})\b/i;

/**
 * Pure health evaluator used by both the CLI and unit tests.
 */
export function evaluateDigestHealth({
  unmappedMetaAds = [],
  autoInferredMappings = [],
  overdueTournaments = [],
  credentialAlerts = [],
  openAlertsWithLiveFix = [],
} = {}) {
  const unmapped = Array.isArray(unmappedMetaAds) ? unmappedMetaAds : [];
  const autoInferred = Array.isArray(autoInferredMappings) ? autoInferredMappings : [];
  const overdue = Array.isArray(overdueTournaments) ? overdueTournaments : [];
  const credAlerts = Array.isArray(credentialAlerts) ? credentialAlerts : [];
  const staleLiveFixed = Array.isArray(openAlertsWithLiveFix) ? openAlertsWithLiveFix : [];

  const rejectedCreds = credAlerts.filter((a) => a?.payload?.state === 'rejected' || a?.severity === 'critical');
  const expiringCreds = credAlerts.filter((a) => a?.payload?.state === 'expiring' || a?.payload?.expiry_status === 'expiring_soon');

  const checks = {
    unmapped_meta_ads: {
      ok: unmapped.length === 0,
      count: unmapped.length,
      items: unmapped.slice(0, 10),
    },
    auto_inferred_mappings: {
      ok: true,
      informational: true,
      count: autoInferred.length,
      items: autoInferred.slice(0, 10),
    },
    overdue_tournaments: {
      ok: overdue.length === 0,
      count: overdue.length,
      items: overdue.slice(0, 10),
    },
    credential_watch: {
      ok: rejectedCreds.length === 0,
      rejected_count: rejectedCreds.length,
      expiring_soon_count: expiringCreds.length,
      rejected: rejectedCreds.map((a) => a?.payload?.variable || a?.event_key || a?.id),
      expiring_soon: expiringCreds.map((a) => ({
        variable: a?.payload?.variable || a?.event_key || a?.id,
        expires_at: a?.payload?.expires_at || null,
      })),
    },
    open_alerts_with_live_fix: {
      ok: staleLiveFixed.length === 0,
      count: staleLiveFixed.length,
      items: staleLiveFixed.slice(0, 10),
    },
  };

  const failures = [];
  const warnings = [];

  if (!checks.unmapped_meta_ads.ok) {
    failures.push(`${unmapped.length} unmapped Meta ad ID(s) found in meta_lead_ads_intake`);
  }
  if (!checks.overdue_tournaments.ok) {
    failures.push(`${overdue.length} overdue scheduled tournament(s) past start_time`);
  }
  if (!checks.credential_watch.ok) {
    failures.push(`${rejectedCreds.length} rejected/critical credential alert(s) firing`);
  }
  if (!checks.open_alerts_with_live_fix.ok) {
    failures.push(`${staleLiveFixed.length} open operational alert(s) have a fixing_pr already live`);
  }

  if (autoInferred.length > 0) {
    warnings.push(`${autoInferred.length} auto_inferred Meta ad mapping(s) awaiting operator review`);
  }
  if (expiringCreds.length > 0) {
    warnings.push(`${expiringCreds.length} credential(s) expiring soon (within 14 days)`);
  }

  const ok = failures.length === 0;
  const status = !ok ? 'fail' : warnings.length > 0 ? 'warn' : 'pass';
  return { ok, status, checks, failures, warnings };
}

/**
 * Identify open alerts whose recorded `investigation.fixing_pr` references a
 * commit SHA already present in `liveSha` history.
 */
export async function findOpenAlertsWithLiveFix(
  openAlerts = [],
  { liveSha = null, isAncestor = (c, d) => isCommitAncestorOf(c, d) } = {},
) {
  if (!liveSha || !Array.isArray(openAlerts) || !openAlerts.length) return [];
  const matches = [];
  for (const row of openAlerts) {
    if (!['new', 'investigating'].includes(String(row?.investigation_status || ''))) continue;
    const fixingPr = String(row?.investigation?.fixing_pr || '').trim();
    if (!fixingPr) continue;
    const shaMatch = fixingPr.match(SHA_IN_TEXT_RE);
    if (!shaMatch) continue;
    let live = false;
    try {
      live = Boolean(await isAncestor(shaMatch[1], liveSha));
    } catch {
      live = false;
    }
    if (live) {
      matches.push({
        id: row.id,
        alertname: row.alertname || null,
        fixing_pr: fixingPr,
        commit_sha: shaMatch[1],
      });
    }
  }
  return matches;
}

/**
 * Strictly read-only collector for all 5 pre-digest health signals.
 */
export async function collectDigestHealthInputs(
  supabase,
  { nowMs = Date.now(), graceMins = 15, liveSha = null, isAncestor } = {},
) {
  const overdueCutoffIso = new Date(nowMs - Math.max(1, graceMins) * 60_000).toISOString();

  const [unmappedMetaAds, autoInferredMappings, overdueRes, credRes, openRes] = await Promise.all([
    detectUnmappedMetaAdIds(supabase, { windowDays: 14, nowMs }),
    loadAutoInferredMetaAdMappings(supabase, { windowDays: 7, nowMs }),
    supabase
      .from('tournaments')
      .select('id, name, status, start_time, started_at')
      .in('status', ['scheduled', 'registering'])
      .is('started_at', null)
      .lt('start_time', overdueCutoffIso)
      .limit(50),
    supabase
      .from('operational_alert_events')
      .select('id, event_key, severity, status, payload, investigation_status')
      .eq('source', CREDENTIAL_ALERT_SOURCE)
      .eq('status', 'firing')
      .in('investigation_status', ['new', 'investigating'])
      .limit(50),
    supabase
      .from('operational_alert_events')
      .select('id, alertname, status, investigation_status, investigation')
      .eq('status', 'firing')
      .in('investigation_status', ['new', 'investigating'])
      .limit(200),
  ]);

  const overdueTournaments = Array.isArray(overdueRes?.data) ? overdueRes.data : [];
  const credentialAlerts = Array.isArray(credRes?.data) ? credRes.data : [];
  const openAlerts = Array.isArray(openRes?.data) ? openRes.data : [];
  const openAlertsWithLiveFix = await findOpenAlertsWithLiveFix(openAlerts, { liveSha, isAncestor });

  return {
    unmappedMetaAds,
    autoInferredMappings,
    overdueTournaments,
    credentialAlerts,
    openAlertsWithLiveFix,
  };
}

async function main() {
  const argv = process.argv.slice(2);
  let json = false;
  let liveSha = null;
  let graceMins = 15;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--json') json = true;
    else if (argv[i] === '--live-sha' && argv[i + 1]) liveSha = argv[++i];
    else if (argv[i] === '--grace-mins' && argv[i + 1]) graceMins = Number(argv[++i]) || 15;
  }

  if (!liveSha) {
    try {
      liveSha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    } catch {
      liveSha = null;
    }
  }

  const url = String(process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
  const key = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !key) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required');
  }

  const { createClient } = await import('@supabase/supabase-js');
  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const inputs = await collectDigestHealthInputs(supabase, { graceMins, liveSha });
  const report = evaluateDigestHealth(inputs);

  if (json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`[verify-digest-health] status=${report.status} ok=${report.ok}`);
    for (const f of report.failures) console.log(`  FAIL: ${f}`);
    for (const w of report.warnings) console.log(`  WARN: ${w}`);
  }
  if (!report.ok) process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error('[verify-digest-health] fatal:', err?.message || err);
    process.exit(1);
  });
}
