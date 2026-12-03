#!/usr/bin/env node
import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { buildSnapshotVenueDirectory } from '../src/lib/poker-near-me/venueDirectoryServer.js';
import { fetchCompleteDirectory, materialSha, sha } from './lib/pnm-directory-snapshot.mjs';

const SNAPSHOTS = [
  'data/poker-venue-directory-snapshot.json',
  'public/data/poker-venue-directory-snapshot.json',
];
const MAX_SNAPSHOT_AGE_DAYS = process.env.PNM_MAX_SNAPSHOT_AGE_DAYS ? Number(process.env.PNM_MAX_SNAPSHOT_AGE_DAYS) : Infinity;
const MAX_LIVE_DRIFT_COUNT = Number(process.env.PNM_MAX_DIRECTORY_DRIFT_COUNT || 5);
const MAX_LIVE_DRIFT_PERCENT = Number(process.env.PNM_MAX_DIRECTORY_DRIFT_PERCENT || 2);
const MAX_FUTURE_SKEW_MINUTES = Number(process.env.PNM_MAX_SNAPSHOT_FUTURE_SKEW_MINUTES || 10);
const liveUrl = process.argv.find((arg) => arg.startsWith('--live-url='))?.slice('--live-url='.length)
  || process.env.PNM_DIRECTORY_LIVE_URL
  || '';

function snapshotAgeDays(value) {
  const timestamp = Date.parse(String(value || ''));
  return Number.isFinite(timestamp) ? (Date.now() - timestamp) / 86_400_000 : Infinity;
}

async function loadSnapshot(relativePath) {
  const source = JSON.parse(await readFile(resolve(process.cwd(), relativePath), 'utf8'));
  const directory = buildSnapshotVenueDirectory({
    params: { limit: 1000, offset: 0 },
    venues: source.venues || [],
    metadata: source.metadata || {},
  });
  const manifest = source.metadata;
  if (!manifest) throw new Error(`${relativePath} has no metadata manifest`);
  if (manifest.public_count !== directory.total) {
    throw new Error(`${relativePath} manifest count ${manifest.public_count} does not match projection ${directory.total}`);
  }
  const projectedSha256 = sha(directory.data);
  if (manifest.projected_sha256 !== projectedSha256) {
    throw new Error(`${relativePath} projected hash does not match its venue payload`);
  }
  const ageDays = snapshotAgeDays(manifest.generated_at);
  if (ageDays < -(MAX_FUTURE_SKEW_MINUTES / 1440)) {
    throw new Error(`${relativePath} snapshot generated_at is implausibly future-dated`);
  }
  // No wall-clock maximum (2026-12-01). Production refreshes the pair at every
  // build (scripts/refresh-pnm-directory-snapshot-at-build.mjs), so the
  // committed copy's age says nothing about what players get; a calendar limit
  // only failed every pull request after a quiet month. What the committed
  // copy must never do is predate a directory change: see newestPnmMigrationAt
  // below. Set PNM_MAX_SNAPSHOT_AGE_DAYS to opt back in for an audit.
  if (Number.isFinite(MAX_SNAPSHOT_AGE_DAYS) && ageDays > MAX_SNAPSHOT_AGE_DAYS) {
    throw new Error(`${relativePath} snapshot is ${Math.floor(ageDays)} days old; maximum is ${MAX_SNAPSHOT_AGE_DAYS}`);
  }
  const materialSha256 = materialSha(directory.data);
  if (manifest.schema_version >= 2 && manifest.material_sha256 !== materialSha256) {
    throw new Error(`${relativePath} material hash does not match its venue payload`);
  }
  return { relativePath, source, directory, manifest, ageDays, materialSha256 };
}


// A SNAPSHOT NEVER PREDATES THE DIRECTORY DATA IT MIRRORS (2026-11-30,
// reliability incident 997045a4; hardened 2026-12-03). PR #3455 shipped a
// snapshot generated at 04:22 UTC with Poker Near Me migrations applied at
// 04:37 and 04:39 UTC that unlisted 10 venues; the published fallback kept
// them and pnm-directory-health paged on 10 ids of drift. A migration's
// 14-digit version is its apply time (UTC), so the committed snapshot must be
// generated after the newest _pnm_ migration OR any timestamped migration
// whose SQL mutates public.poker_venues (not just _pnm_-prefixed filenames).
const MIGRATION_TS_RE = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})_([a-z0-9_]+)\.sql$/;
const POKER_VENUES_MUTATION_RE = /\b(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+(?:public\.)?poker_venues\b/i;

function parseMigrationTimestamp(name) {
  const match = MIGRATION_TS_RE.exec(name);
  if (!match) return null;
  return Date.UTC(+match[1], +match[2] - 1, +match[3], +match[4], +match[5], +match[6]);
}

export function migrationMutatesPokerVenues(sql) {
  const withoutComments = String(sql || '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/--[^\n]*/g, '');
  return POKER_VENUES_MUTATION_RE.test(withoutComments);
}

export function newestPnmMigrationAt(names) {
  let newest = null;
  for (const name of names) {
    const match = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})_pnm_[a-z0-9_]+\.sql$/.exec(name);
    if (!match) continue;
    const at = Date.UTC(+match[1], +match[2] - 1, +match[3], +match[4], +match[5], +match[6]);
    if (newest === null || at > newest.at) newest = { at, name };
  }
  return newest;
}

export async function newestDirectoryMigrationAt(migrationsDir) {
  const names = await readdir(migrationsDir).catch(() => []);
  let newest = newestPnmMigrationAt(names);
  for (const name of names) {
    const at = parseMigrationTimestamp(name);
    if (at === null) continue;
    if (newest !== null && at <= newest.at) continue;
    const sql = await readFile(resolve(migrationsDir, name), 'utf8').catch(() => '');
    if (migrationMutatesPokerVenues(sql)) {
      newest = { at, name };
    }
  }
  return newest;
}

const snapshots = await Promise.all(SNAPSHOTS.map(loadSnapshot));
const newestPnm = await newestDirectoryMigrationAt(resolve(process.cwd(), 'supabase/migrations'));
for (const snapshot of snapshots) {
  const generatedAt = Date.parse(String(snapshot.manifest.generated_at || ''));
  if (newestPnm && !(generatedAt >= newestPnm.at)) {
    throw new Error(`${snapshot.relativePath} was generated at ${snapshot.manifest.generated_at}, before ${newestPnm.name} changed the directory; apply the migration, then run npm run pnm:snapshot:refresh and commit both`);
  }
}
const [serverSnapshot, publicSnapshot] = snapshots;
if (serverSnapshot.manifest.projected_sha256 !== publicSnapshot.manifest.projected_sha256) {
  throw new Error('Server and public directory snapshots do not have the same projected hash');
}

for (const snapshot of snapshots) {
  console.log(`✓ ${snapshot.relativePath}: ${snapshot.directory.total} public venues, hash ${snapshot.manifest.projected_sha256.slice(0, 12)}, age ${Math.floor(snapshot.ageDays)}d`);
}

if (liveUrl) {
  const sourceOrigin = new URL(liveUrl).origin;
  const live = await fetchCompleteDirectory({ sourceOrigin });
  const localIds = new Set(serverSnapshot.directory.data.map((venue) => String(venue.id)));
  const liveIds = new Set(live.venues.map((venue) => String(venue.id)));
  const onlySnapshot = [...localIds].filter((id) => !liveIds.has(id));
  const onlyLive = [...liveIds].filter((id) => !localIds.has(id));
  const driftCount = onlySnapshot.length + onlyLive.length;
  const denominator = Math.max(localIds.size, liveIds.size, 1);
  const driftPercent = Math.round((driftCount / denominator) * 10_000) / 100;
  console.log(`✓ live parity: ${liveIds.size} live, ${localIds.size} snapshot, ${driftCount} differing ids (${driftPercent}%)`);
  if (driftCount > MAX_LIVE_DRIFT_COUNT || driftPercent > MAX_LIVE_DRIFT_PERCENT) {
    throw new Error(`Live/snapshot drift exceeds budget (${MAX_LIVE_DRIFT_COUNT} rows or ${MAX_LIVE_DRIFT_PERCENT}%)`);
  }
  const liveMaterialSha = materialSha(live.venues);
  if (driftCount === 0 && liveMaterialSha !== serverSnapshot.materialSha256) {
    console.warn('! live material content differs from the published snapshot while venue IDs remain aligned');
  }
}
