#!/usr/bin/env node
/**
 * One-shot read-only CLI check for live rate-limit refusals & near-misses.
 * Usage:
 *   node scripts/ops/rate-limit-check.mjs [--hours 24] [--help]
 *
 * Requires NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in env.
 * Never mutates database state and never prints credentials.
 */
import { createClient } from '@supabase/supabase-js';

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log([
    'Usage: node scripts/ops/rate-limit-check.mjs [--hours 24]',
    '',
    'Read-only summary of recent rate-limit refusals, refusal sources, and near-misses.',
  ].join('\n'));
  process.exit(0);
}

const hoursIdx = process.argv.indexOf('--hours');
const hours = Math.min(336, Math.max(1, Number.parseInt(hoursIdx >= 0 ? process.argv[hoursIdx + 1] : '24', 10) || 24));

const url = String(process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
const key = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
if (!url || !key) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment.');
  process.exit(2);
}

const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const sinceIso = new Date(Date.now() - hours * 3_600_000).toISOString();
const sinceDay = sinceIso.slice(0, 10);

const [acctRes, srcRes, nmRes] = await Promise.all([
  sb.from('api_rate_limit_account_refusals')
    .select('account_id, hour, route, cap, refusals, last_refused_at')
    .gte('last_refused_at', sinceIso)
    .order('last_refused_at', { ascending: false })
    .limit(50),
  sb.from('api_rate_limit_refusal_sources')
    .select('day, route, cap, page, caller, refusals, last_refused_at')
    .gte('last_refused_at', sinceIso)
    .order('last_refused_at', { ascending: false })
    .limit(50),
  sb.from('api_rate_limit_near_misses')
    .select('day, route, cap, near_misses, last_near_miss_at')
    .gte('day', sinceDay)
    .order('near_misses', { ascending: false })
    .limit(30),
]);

if (acctRes.error || srcRes.error || nmRes.error) {
  console.error('Query failed:', acctRes.error?.message || srcRes.error?.message || nmRes.error?.message);
  process.exit(1);
}

console.log(`=== Rate-Limit Health (last ${hours}h since ${sinceIso}) ===`);
console.log(`Account refusals (${(acctRes.data || []).length} rows):`);
for (const r of acctRes.data || []) {
  console.log(`  ${r.last_refused_at} | ${r.route} (${r.cap}) | refusals=${r.refusals} | account=${r.account_id}`);
}
console.log(`Refusal sources (${(srcRes.data || []).length} rows):`);
for (const r of srcRes.data || []) {
  console.log(`  ${r.last_refused_at} | ${r.route} (${r.cap}) | page=${r.page} (${r.caller}) | refusals=${r.refusals}`);
}
console.log(`Near-misses since ${sinceDay} (${(nmRes.data || []).length} rows):`);
for (const r of nmRes.data || []) {
  console.log(`  ${r.day} | ${r.route} (${r.cap}) | near_misses=${r.near_misses} | last=${r.last_near_miss_at}`);
}
