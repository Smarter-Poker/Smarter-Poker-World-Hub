/**
 * Hardening law: every listed room in the Poker Near Me directory carries a
 * unique, lowercase URL slug; none of the verified closed/no-live-poker rooms
 * remain listed; and the collector/schema guards that prevent regressions stay
 * wired in source (2026-12-02).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SNAPSHOT_PATH = path.join(ROOT, 'data/poker-venue-directory-snapshot.json');
const MIGRATION_PATH = path.join(
  ROOT,
  'supabase/migrations/20261202015500_pnm_venue_slug_trigger.sql',
);
const RETIRED_CLOSED_IDS = new Set([2920, 2264, 2990, 3424, 2293, 3416, 3417, 3420, 3419]);

test('every listed room in the directory snapshot has a unique, clean URL slug', () => {
  const payload = JSON.parse(fs.readFileSync(SNAPSHOT_PATH, 'utf8'));
  const venues = Array.isArray(payload?.venues) ? payload.venues : [];
  assert.ok(venues.length >= 500, `expected >= 500 listed venues in snapshot, got ${venues.length}`);

  const seen = new Map();
  const missing = [];
  const invalid = [];
  const duplicates = [];
  const zombieClosed = [];

  for (const v of venues) {
    if (RETIRED_CLOSED_IDS.has(Number(v.id))) {
      zombieClosed.push(`${v.id}:${v.name}`);
    }
    const slug = typeof v.slug === 'string' ? v.slug.trim() : '';
    if (!slug) {
      missing.push(`${v.id}:${v.name}`);
      continue;
    }
    if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) {
      invalid.push(`${v.id}:${slug}`);
    }
    if (seen.has(slug)) {
      duplicates.push(`${slug} (${seen.get(slug)} & ${v.id})`);
    } else {
      seen.set(slug, v.id);
    }
  }

  assert.deepEqual(missing, [], `listed rooms missing URL slug: ${missing.join(', ')}`);
  assert.deepEqual(invalid, [], `listed rooms with non-canonical slug: ${invalid.join(', ')}`);
  assert.deepEqual(duplicates, [], `duplicate slugs in listed rooms: ${duplicates.join(', ')}`);
  assert.deepEqual(zombieClosed, [], `retired closed rooms reappeared in snapshot: ${zombieClosed.join(', ')}`);
});

test('the schema slug trigger and collector dedup/Paris guards remain in place', () => {
  const migration = fs.readFileSync(MIGRATION_PATH, 'utf8');
  assert.match(migration, /create trigger trg_pnm_ensure_venue_slug/i);
  assert.match(migration, /function public\.pnm_ensure_venue_slug\(\)/i);

  const truth = fs.readFileSync(path.join(ROOT, 'scripts/scraper_data_truth.py'), 'utf8');
  for (const slug of ['club-montmartre-paris', 'imperial-club-paris', 'paris-club-elysees']) {
    assert.ok(truth.includes(`"${slug}"`), `missing Paris non-US quarantine slug ${slug}`);
  }

  const series = fs.readFileSync(path.join(ROOT, 'scripts/poker_series_scraper.py'), 'utf8');
  assert.match(series, /superseded_fallback\s*=/);
  assert.match(series, /"series_name":\s*html_lib\.unescape\(/);
  assert.match(series, /sanitize_series_event_name\(html_lib\.unescape\(/);
});

test('every listed room carries a valid IANA timezone, map coordinates, and http/https website', () => {
  const payload = JSON.parse(fs.readFileSync(SNAPSHOT_PATH, 'utf8'));
  const venues = Array.isArray(payload?.venues) ? payload.venues : [];
  assert.ok(venues.length >= 500, `expected >= 500 listed venues in snapshot, got ${venues.length}`);

  const missingTz = [];
  const missingCoords = [];
  const badWebsites = [];

  for (const v of venues) {
    const tz = typeof v.timezone === 'string' ? v.timezone.trim() : '';
    if (!tz || !/^(America|Pacific|US)\/[A-Za-z0-9_/-]+$/.test(tz)) {
      missingTz.push(`${v.id}:${v.name}=${tz || 'null'}`);
    }
    const lat = Number(v.latitude);
    const lng = Number(v.longitude);
    if (v.latitude == null || v.longitude == null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      missingCoords.push(`${v.id}:${v.name}`);
    }
    if (v.website && String(v.website).trim() !== '' && !/^https?:\/\//i.test(String(v.website).trim())) {
      badWebsites.push(`${v.id}:${v.website}`);
    }
  }

  assert.deepEqual(missingTz, [], `listed rooms missing valid IANA timezone: ${missingTz.join(', ')}`);
  assert.deepEqual(missingCoords, [], `listed rooms missing coordinates: ${missingCoords.join(', ')}`);
  assert.deepEqual(badWebsites, [], `listed rooms with scheme-less website: ${badWebsites.join(', ')}`);

  const alertMigration = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261202042100_pnm_follow_alerts_series_route_offset.sql'),
    'utf8',
  );
  assert.match(alertMigration, /'\/hub\/series\/' \|\| \(5000000 \+ r\.series_id\)/);
  assert.match(alertMigration, /revoke all on function public\.pnm_follow_alerts_on_series\(\) from public, anon, authenticated, service_role;/i);
  assert.match(alertMigration, /revoke all on function public\.pnm_follow_alerts_on_series_events\(\) from public, anon, authenticated, service_role;/i);
});
