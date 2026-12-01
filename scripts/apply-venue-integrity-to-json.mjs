#!/usr/bin/env node
/**
 * Apply the shared venue-integrity contract to checked-in offline snapshots.
 * The write is deterministic except for preserving each snapshot's existing
 * generated_at metadata. Use --check in CI to assert that both files are safe.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { applyVenueIntegrity } from '../src/lib/poker-near-me/venueIntegrityServer.js';
import { buildSnapshotVenueDirectory } from '../src/lib/poker-near-me/venueDirectoryServer.js';
import { materialSha, sha } from './lib/pnm-directory-snapshot.mjs';

// all-venues.json is retired (2026-12-01): a 658-row April export that still
// listed 277 rooms the directory had retired (a closed room among them) and
// carried internal account fields in a public download. The directory
// snapshot pair is the only checked-in venue data, and it is refreshed from
// the live directory at every production build.
const paths = [
  { path: 'data/poker-venue-directory-snapshot.json', directory: true },
  { path: 'public/data/poker-venue-directory-snapshot.json', directory: true },
];
const checkOnly = process.argv.includes('--check');
let failed = false;
for (const target of paths) {
  const relativePath = target.path;
  const absolutePath = resolve(process.cwd(), relativePath);
  const source = JSON.parse(await readFile(absolutePath, 'utf8'));
  // A snapshot carries its own PokerAtlas identity from the live directory.
  const sourceVenues = source.venues || [];
  const integrity = applyVenueIntegrity(sourceVenues);
  let output;
  if (target.directory) {
    const directory = buildSnapshotVenueDirectory({
      params: { limit: 1000, offset: 0 },
      venues: integrity.venues,
      metadata: source.metadata || {},
    });
    output = {
      ...source,
      venues: directory.data,
      metadata: {
        ...(source.metadata || {}),
        source_count: directory.total,
        public_count: directory.total,
        projected_sha256: sha(directory.data),
        material_sha256: materialSha(directory.data),
      },
    };
  } else {
    output = {
      ...source,
      venues: integrity.venues,
      metadata: {
        ...(source.metadata || {}),
        total: integrity.venues.length,
        active: integrity.venues.filter((venue) => venue.is_active !== false).length,
        with_logo: integrity.venues.filter((venue) => venue.logo_url).length,
        data_integrity: integrity.summary,
      },
    };
  }
  const serialized = `${JSON.stringify(output, null, 2)}\n`;
  const current = await readFile(absolutePath, 'utf8');
  const hasIntegrity = output.venues.every((venue) => venue?.location_quality?.status);
  const unchanged = current === serialized;

  if (checkOnly) {
    if (!hasIntegrity || !unchanged) {
      failed = true;
      console.error(`✗ ${relativePath} is missing current venue integrity metadata`);
    } else {
      console.log(`✓ ${relativePath}: ${output.venues.length} venues, ${integrity.summary.held} held`);
    }
    continue;
  }

  await writeFile(absolutePath, serialized);
  console.log(`✓ ${relativePath}: ${output.venues.length} venues, ${integrity.summary.held} held, ${integrity.summary.duplicate_count} duplicates removed`);
}

if (failed) process.exit(1);
