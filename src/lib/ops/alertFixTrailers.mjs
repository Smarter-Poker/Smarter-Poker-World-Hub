// AUTO-VERIFY DEPLOYED ALERT FIXES VIA `Fixes-Alert:` TRAILERS (2026-12-26).
//
// When a commit or PR message includes `Fixes-Alert: <id>[, <id>...]` and that
// commit is verified as an ancestor of the live deployed SHA, this module
// transitions the matching `operational_alert_events` rows to
// `investigation_status = 'verified_fixed'` with durable `fixing_pr` and
// `verified_evidence` metadata inside `investigation`. Already-verified,
// historical, and unrelated alerts are never touched.

import { execFileSync } from 'node:child_process';

const SHA_RE = /^[0-9a-f]{7,40}$/i;
const TRAILER_LINE_RE = /^\s*Fixes-Alert\s*:\s*(.+)$/gim;
const PR_SUBJECT_RE = /\(#([1-9]\d*)\)/;
const CLOSED_STATUSES = new Set(['verified_fixed', 'historical']);

/**
 * Parse positive safe-integer alert IDs from all `Fixes-Alert:` trailer lines
 * in a commit message, PR body, or multi-line text.
 * Supports comma/whitespace separated IDs with optional `#` prefix.
 *
 * @param {string} text
 * @returns {number[]} deduplicated sorted alert IDs
 */
export function parseFixesAlertTrailers(text) {
  if (typeof text !== 'string' || !text.trim()) return [];
  const ids = new Set();
  for (const match of text.matchAll(TRAILER_LINE_RE)) {
    const rawList = String(match[1] || '');
    for (const token of rawList.split(/[\s,;]+/)) {
      const cleaned = token.trim().replace(/^#/, '');
      if (!/^[1-9]\d*$/.test(cleaned)) continue;
      const num = Number(cleaned);
      if (Number.isSafeInteger(num) && num > 0) ids.add(num);
    }
  }
  return [...ids].sort((a, b) => a - b);
}

/**
 * Extract a PR reference (e.g. "#4905") from a commit subject/body or explicit pr field.
 */
export function extractPrRef(commit) {
  if (commit?.fixing_pr && typeof commit.fixing_pr === 'string' && commit.fixing_pr.trim()) {
    return commit.fixing_pr.trim();
  }
  if (Number.isSafeInteger(Number(commit?.pr)) && Number(commit.pr) > 0) {
    return `#${Number(commit.pr)}`;
  }
  const msg = String(commit?.message || commit?.subject || '');
  const m = msg.match(PR_SUBJECT_RE);
  return m ? `#${m[1]}` : null;
}

/**
 * Extract alert-fix mappings from an array of commit objects:
 * `{ sha, message, pr?, fixing_pr? }`.
 * Returns a Map from alertId -> `{ alertId, commitSha, fixingPr, subject }`.
 */
export function extractAlertFixRefsFromCommits(commits = []) {
  const byAlertId = new Map();
  for (const commit of Array.isArray(commits) ? commits : []) {
    const sha = String(commit?.sha || '').trim();
    if (!SHA_RE.test(sha)) continue;
    const message = String(commit?.message || '');
    const ids = parseFixesAlertTrailers(message);
    if (!ids.length) continue;
    const subject = message.split(/\r?\n/, 1)[0].trim();
    const fixingPr = extractPrRef(commit);
    for (const alertId of ids) {
      if (!byAlertId.has(alertId)) {
        byAlertId.set(alertId, { alertId, commitSha: sha, fixingPr, subject });
      }
    }
  }
  return byAlertId;
}

/**
 * Verify that `commitSha` is an ancestor of `deployedSha` using local git history.
 * Fail-closed: invalid SHAs or git errors return `false`.
 */
export function isCommitAncestorOf(commitSha, deployedSha, { cwd = process.cwd(), execGit = execFileSync } = {}) {
  const c = String(commitSha || '').trim();
  const d = String(deployedSha || '').trim();
  if (!SHA_RE.test(c) || !SHA_RE.test(d)) return false;
  if (c.toLowerCase() === d.toLowerCase()) return true;
  try {
    execGit('git', ['merge-base', '--is-ancestor', c, d], { cwd, stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

/**
 * Build the canonical fixing_pr string stored inside `operational_alert_events.investigation`.
 */
export function formatFixingReference({ fixingPr, commitSha, repo = 'Smarter-Poker-World-Hub' }) {
  const shortSha = String(commitSha || '').slice(0, 10);
  if (fixingPr) {
    const normalizedPr = fixingPr.startsWith('#') ? `${repo}${fixingPr}` : fixingPr;
    return `${normalizedPr} (${shortSha})`;
  }
  return `${repo} ${shortSha}`;
}

/**
 * Reconcile `operational_alert_events` rows referenced by `Fixes-Alert:` trailers
 * in commits verified as ancestors of `deployedSha`.
 *
 * Idempotent and fail-closed:
 * - Commits not proven to be ancestors of `deployedSha` are skipped.
 * - Rows already in `verified_fixed` or `historical` are never mutated.
 * - Unrelated alert rows are never queried or mutated.
 * - Supports `dryRun: true` to compute the exact plan with zero DB writes.
 */
export async function reconcileDeployedAlertFixes({
  supabase,
  deployedSha,
  commits = [],
  isAncestor = (commitSha, targetSha) => isCommitAncestorOf(commitSha, targetSha),
  nowIso = new Date().toISOString(),
  repo = 'Smarter-Poker-World-Hub',
  dryRun = false,
} = {}) {
  const targetSha = String(deployedSha || '').trim();
  if (!SHA_RE.test(targetSha)) {
    throw new Error(`Invalid deployedSha: expected 7-40 hex characters, got "${targetSha}"`);
  }

  const verifiedCommits = [];
  const skippedNonAncestors = [];
  for (const commit of Array.isArray(commits) ? commits : []) {
    const sha = String(commit?.sha || '').trim();
    if (!SHA_RE.test(sha)) continue;
    let ancestor = false;
    try {
      ancestor = Boolean(await isAncestor(sha, targetSha));
    } catch {
      ancestor = false;
    }
    if (ancestor) verifiedCommits.push(commit);
    else skippedNonAncestors.push(sha);
  }

  const refsByAlertId = extractAlertFixRefsFromCommits(verifiedCommits);
  const alertIds = [...refsByAlertId.keys()];
  if (!alertIds.length) {
    return {
      deployedSha: targetSha,
      dryRun,
      referencedIds: [],
      updatedIds: [],
      alreadyClosedIds: [],
      missingIds: [],
      skippedNonAncestors,
    };
  }

  if (!supabase || typeof supabase.from !== 'function') {
    throw new Error('Supabase client is required to reconcile operational_alert_events');
  }

  const rows = [];
  const BATCH_SIZE = 100;
  for (let offset = 0; offset < alertIds.length; offset += BATCH_SIZE) {
    const batch = alertIds.slice(offset, offset + BATCH_SIZE);
    const { data: batchRows, error: readError } = await supabase
      .from('operational_alert_events')
      .select('id, status, investigation_status, investigation')
      .in('id', batch);

    if (readError) {
      throw new Error(`Failed reading operational_alert_events: ${readError.message || readError}`);
    }
    if (Array.isArray(batchRows)) rows.push(...batchRows);
  }

  const foundById = new Map((Array.isArray(rows) ? rows : []).map((r) => [Number(r.id), r]));
  const updatedIds = [];
  const alreadyClosedIds = [];
  const missingIds = [];

  for (const alertId of alertIds) {
    const row = foundById.get(alertId);
    if (!row) {
      missingIds.push(alertId);
      continue;
    }
    if (CLOSED_STATUSES.has(String(row.investigation_status || ''))) {
      alreadyClosedIds.push(alertId);
      continue;
    }

    const ref = refsByAlertId.get(alertId);
    const fixingRef = formatFixingReference({ fixingPr: ref.fixingPr, commitSha: ref.commitSha, repo });
    const prevInvestigation = row.investigation && typeof row.investigation === 'object' ? row.investigation : {};
    const nextInvestigation = {
      ...prevInvestigation,
      fixing_pr: fixingRef,
      verified_evidence: {
        kind: 'deployed_fixes_alert_trailer',
        repo,
        commit_sha: ref.commitSha,
        deployed_sha: targetSha,
        verified_at: nowIso,
      },
    };

    if (!dryRun) {
      const { error: updateError } = await supabase
        .from('operational_alert_events')
        .update({
          investigation_status: 'verified_fixed',
          investigation_touched_at: nowIso,
          investigation: nextInvestigation,
        })
        .eq('id', alertId)
        .not('investigation_status', 'in', '(verified_fixed,historical)');

      if (updateError) {
        throw new Error(`Failed updating operational_alert_events#${alertId}: ${updateError.message || updateError}`);
      }
    }
    updatedIds.push(alertId);
  }

  return {
    deployedSha: targetSha,
    dryRun,
    referencedIds: alertIds,
    updatedIds,
    alreadyClosedIds,
    missingIds,
    skippedNonAncestors,
  };
}
