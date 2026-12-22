/**
 * LAW - PUBLIC RPC NAMES IN WORLD HUB NEVER TRIP fn_ca_orphaned_checks() (2026-12-21)
 *
 * Root cause (drift incident 6d2f6169-6678-4af3-a671-75290f3cff6d, 2026-12-21 06:18Z):
 *   Smarter-Poker-World-Hub and Smarter-Poker-Club-Arena share the `public`
 *   PostgreSQL schema in Supabase (`kuklfnapbkmacvwxktbh`). Every morning at
 *   06:18 UTC, `fn_ca_orphaned_checks_watch()` scans `public` for functions
 *   whose names match `(conservation|_check$|_audit$|_watch$|integrity)` and
 *   raises a drift incident if a candidate is neither scheduled in `cron.job`,
 *   called by another `public` SQL function, nor exempted as an interactive door.
 *
 *   Four cross-repo false drift incidents came from World Hub / Commander
 *   adding interactive app RPCs in `public` with no build-time check in World Hub:
 *     - 2026-11-25: trivia_integrity_review_queue_v1 / trivia_record_integrity_signal_v1
 *     - 2026-12-11: reward_integrity_snapshot_v1
 *     - 2026-12-12: commander_floor_sandbox_audit
 *     - 2026-12-21: run_inbox_delivery_check(p_user uuid, p_operation uuid)
 *
 * This law closes the cross-repo gap inside World Hub's own PR & prebuild checks:
 *   1. Demonstrates fail-before (`run_inbox_delivery_check(p_user uuid, p_operation uuid)`
 *      matched the pre-2026-12-21 argument regex) and pass-after under the
 *      updated per-user / per-operation door rule.
 *   2. Scans every `supabase/migrations/*.sql` in World Hub from 20261201000000
 *      onward and blocks merge if any new `public` function matching
 *      `(conservation|_check$|_audit$|_watch$|integrity)` would be flagged as
 *      an unscheduled orphaned sweep by `public.fn_ca_orphaned_checks()`.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MIG_DIR = join(ROOT, 'supabase', 'migrations');
const SCAN_FROM = '20261201000000';

// Exact reviewed entries recorded in public.ca_check_sweep_exemptions
const KNOWN_EXEMPT_OR_SCHEDULED = new Set([
  'audit_auth_integrity',
  'commander_floor_sandbox_audit',
  'fn_ca_promo_run_scheduled_leak_audit',
  'fn_training_cache_run_drift_audit',
  'heal_auth_integrity',
  'hg_ops_watch',
  'resolve_venue_location_integrity',
  'reward_integrity_snapshot_v1',
  'run_inbox_delivery_check',
  'signup_audit_check',
  'update_tour_next_check',
]);

function extractPublicFunctions(sql, file) {
  const out = [];
  const headerRe = /CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:public\.)?([a-z0-9_]+)\s*\(/gi;
  const asRe = /\bAS\s+(\$[A-Za-z0-9_]*\$)/gi;
  let m;
  while ((m = headerRe.exec(sql)) !== null) {
    // Ignore schema-qualified non-public functions (e.g. smarter_private.foo)
    const prefix = sql.slice(Math.max(0, m.index - 32), m.index + m[0].length);
    if (/\b(smarter_private|auth|storage|extensions|cron)\.[a-z0-9_]+\s*\($/i.test(prefix)) {
      continue;
    }
    const name = m[1].toLowerCase();
    let i = headerRe.lastIndex;
    let depth = 1;
    while (i < sql.length && depth > 0) {
      if (sql[i] === '(') depth += 1;
      else if (sql[i] === ')') depth -= 1;
      i += 1;
    }
    const args = sql.slice(headerRe.lastIndex, i - 1);
    asRe.lastIndex = i;
    const am = asRe.exec(sql);
    const nextSemi = sql.indexOf(';', i);
    if (!am || (nextSemi >= 0 && nextSemi < am.index)) {
      headerRe.lastIndex = i;
      continue;
    }
    const ret = sql.slice(i, am.index);
    const tag = am[1];
    const bodyStart = am.index + am[0].length;
    const bodyEnd = sql.indexOf(tag, bodyStart);
    if (bodyEnd < 0) {
      headerRe.lastIndex = i;
      continue;
    }
    out.push({ name, args, ret, body: sql.slice(bodyStart, bodyEnd), file });
    headerRe.lastIndex = bodyEnd + tag.length;
  }
  return out;
}

function matchesOrphanCandidate(fn, { includeUserAndOperationDoorRule = true } = {}) {
  if (/\bRETURNS\s+trigger\b/i.test(fn.ret)) return false;
  if (!/(conservation|_check$|_audit$|_watch$|integrity)/.test(fn.name)) return false;
  if (fn.name.includes('selftest')) return false;
  if (/^(trivia_|pnm_)/.test(fn.name)) return false;
  if (/^commander_/.test(fn.name)) return false;
  if (!fn.name.startsWith('fn_') && /_v[0-9]+$/.test(fn.name)) return false;
  const doorArgPattern = includeUserAndOperationDoorRule
    ? /\b(p_actor|p_op_id|p_operation|p_user|p_case_id|p_request_id|p_value|p_session_id)/i
    : /(p_actor|p_op_id|p_case_id|p_request_id|p_value|p_session_id)/i;
  if (doorArgPattern.test(fn.args)) return false;
  if (fn.authenticatedExecutable && /fn_caller_session_is_live\s*\(/.test(fn.body)) return false;
  return true;
}

test('fail-before / pass-after: run_inbox_delivery_check(p_user, p_operation) tripped the old rule and is excluded by the updated door rule', () => {
  const inboxFn = {
    name: 'run_inbox_delivery_check',
    args: 'p_user uuid, p_operation uuid',
    ret: 'RETURNS jsonb',
    body: 'SELECT 1;',
  };
  assert.equal(
    matchesOrphanCandidate(inboxFn, { includeUserAndOperationDoorRule: false }),
    true,
    'expected pre-2026-12-21 detector rule to misclassify run_inbox_delivery_check'
  );
  assert.equal(
    matchesOrphanCandidate(inboxFn, { includeUserAndOperationDoorRule: true }),
    false,
    'expected updated detector rule to exclude per-user/per-operation door'
  );
  assert.equal(
    matchesOrphanCandidate({
      name: 'worldhub_unscheduled_integrity_check',
      args: 'p_limit integer DEFAULT 100',
      ret: 'RETURNS jsonb',
      body: 'SELECT 1;',
    }),
    true,
    'expected unscheduled fleet-wide check name without door markers to be blocked'
  );
});

test('no World Hub migration from 20261201 onward introduces an unscheduled public function that trips fn_ca_orphaned_checks()', () => {
  const files = readdirSync(MIG_DIR)
    .filter((f) => /^\d{14}_.+\.sql$/.test(f) && f >= SCAN_FROM)
    .sort();
  assert.ok(files.length > 50, `Expected 2026-12+ World Hub migrations, found ${files.length}`);

  const latest = new Map();
  const dropped = new Set();
  const cronScheduledSql = [];

  for (const f of files) {
    const sql = readFileSync(join(MIG_DIR, f), 'utf8');
    if (sql.includes('cron.schedule')) cronScheduledSql.push(sql);
    for (const m of sql.matchAll(/DROP\s+FUNCTION\s+(?:IF\s+EXISTS\s+)?(?:public\.)?([a-z0-9_]+)/gi)) {
      dropped.add(m[1].toLowerCase());
    }
    for (const fn of extractPublicFunctions(sql, f)) {
      const grantRe = new RegExp(
        `GRANT\\s+EXECUTE\\s+ON\\s+FUNCTION\\s+(?:public\\.)?${fn.name}\\b[^;]*\\bauthenticated\\b`,
        'i'
      );
      fn.authenticatedExecutable = grantRe.test(sql);
      dropped.delete(fn.name);
      latest.set(fn.name, fn);
    }
  }

  const allBodies = [...latest.values()];
  const cronBlob = cronScheduledSql.join('\n');
  const violations = [];

  for (const fn of allBodies) {
    if (dropped.has(fn.name)) continue;
    if (KNOWN_EXEMPT_OR_SCHEDULED.has(fn.name)) continue;
    if (!matchesOrphanCandidate(fn)) continue;
    if (cronBlob.includes(fn.name)) continue;
    const calledByOther = allBodies.some((other) => other.name !== fn.name && other.body.includes(fn.name));
    if (calledByOther) continue;
    violations.push(`${fn.file}: public.${fn.name}(${fn.args.trim()})`);
  }

  assert.deepEqual(
    violations,
    [],
    `Public SQL function(s) would trip fn_ca_orphaned_checks_watch in production (use _v1 suffix, product prefix trivia_/pnm_/commander_, per-request door arg p_user/p_actor/p_operation/p_request_id, schedule in cron, or register in ca_check_sweep_exemptions):\n${violations.join('\n')}`
  );
});
