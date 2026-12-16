#!/usr/bin/env node
/**
 * Read-Only Club Commander <-> Poker Near Me Bridge Health Audit
 * --------------------------------------------------------------
 * Checks for cross-surface sync drift:
 *   1. Commander-enabled venues that are accidentally suppressed or inactive.
 *   2. Duplicate active venues in the same city + normalized name where one is
 *      Commander-enabled and another holds the older listing.
 *   3. Public Commander home groups whose linked social_pages row is private.
 *
 * Usage:
 *   node scripts/ci/check-commander-pnm-bridge-health.mjs [--json]
 * Exits 0 if healthy or if Supabase service credentials are not present in CI.
 */
import { createClient } from '@supabase/supabase-js';

const asJson = process.argv.includes('--json');

export function normalizeVenueKey(name, city, state) {
  const cleanName = String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b(the|poker|room|card|club|casino|resort|hotel)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const cleanCity = String(city || '').toLowerCase().trim();
  const cleanState = String(state || '').toUpperCase().trim();
  return `${cleanState}|${cleanCity}|${cleanName}`;
}

export function analyzeBridgeHealth({ venues = [], homeGroups = [], socialPages = [] }) {
  const hiddenCommanderVenues = venues
    .filter((v) => v.commander_enabled === true && (v.is_active === false || v.is_suppressed === true))
    .map((v) => ({ id: v.id, name: v.name, city: v.city, state: v.state, is_active: v.is_active, is_suppressed: v.is_suppressed }));

  const byKey = new Map();
  for (const v of venues) {
    if (v.is_active === false || v.is_suppressed === true || v.canonical_venue_id != null) continue;
    const key = normalizeVenueKey(v.name, v.city, v.state);
    if (!key || key.endsWith('|')) continue;
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(v);
  }
  const duplicateCommanderPairs = [];
  for (const [key, list] of byKey.entries()) {
    if (list.length > 1 && list.some((v) => v.commander_enabled === true)) {
      duplicateCommanderPairs.push({
        key,
        venues: list.map((v) => ({ id: v.id, name: v.name, commander_enabled: Boolean(v.commander_enabled), is_claimed: Boolean(v.is_claimed) })),
      });
    }
  }

  const socialByGroupId = new Map();
  for (const sp of socialPages) {
    if (sp && sp.linked_entity_type === 'home_group') {
      socialByGroupId.set(String(sp.linked_entity_id), sp);
    }
  }
  const visibilityMismatchHomeGroups = homeGroups
    .filter((g) => g.is_active === true && g.is_private === false)
    .filter((g) => socialByGroupId.get(String(g.id))?.is_public === false)
    .map((g) => ({ id: g.id, name: g.name, city: g.city, state: g.state }));

  const missingSlugCommanderVenues = venues
    .filter((v) => v.commander_enabled === true && v.is_active !== false && v.is_suppressed !== true && v.canonical_venue_id == null && !String(v.slug || '').trim())
    .map((v) => ({ id: v.id, name: v.name, city: v.city, state: v.state }));

  return {
    ok: hiddenCommanderVenues.length === 0 && duplicateCommanderPairs.length === 0 && visibilityMismatchHomeGroups.length === 0 && missingSlugCommanderVenues.length === 0,
    hiddenCommanderVenues,
    duplicateCommanderPairs,
    visibilityMismatchHomeGroups,
    missingSlugCommanderVenues,
  };
}

async function fetchAllRows(buildQuery, pageSize = 1000, maxPages = 20) {
  const rows = [];
  for (let page = 0; page < maxPages; page += 1) {
    const from = page * pageSize;
    const to = from + pageSize - 1;
    const { data, error } = await buildQuery().range(from, to);
    if (error) {
      throw new Error(`Supabase query error (range ${from}-${to}): ${error.message || error}`);
    }
    const batch = Array.isArray(data) ? data : [];
    rows.push(...batch);
    if (batch.length < pageSize) break;
  }
  return rows;
}

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    const out = { skipped: true, reason: 'Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY' };
    console.log(asJson ? JSON.stringify(out, null, 2) : `[bridge-health] skipped: ${out.reason}`);
    return;
  }
  const sb = createClient(url, key);
  const [venues, homeGroups, socialPages] = await Promise.all([
    fetchAllRows(() => sb.from('poker_venues').select('id, name, slug, city, state, commander_enabled, is_claimed, is_active, is_suppressed, canonical_venue_id').order('id', { ascending: true })),
    fetchAllRows(() => sb.from('commander_home_groups').select('id, name, city, state, is_active, is_private').eq('is_active', true).eq('is_private', false).order('id', { ascending: true })),
    fetchAllRows(() => sb.from('social_pages').select('linked_entity_id, linked_entity_type, is_public').eq('linked_entity_type', 'home_group').order('linked_entity_id', { ascending: true })),
  ]);
  const report = analyzeBridgeHealth({ venues, homeGroups, socialPages });
  console.log(JSON.stringify(report, null, 2));
  if (process.argv.includes('--strict') && !report.ok) {
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error('[bridge-health] fatal:', err?.message || err);
    process.exit(1);
  });
}
