// The directory snapshot is refreshed at every production build (2026-12-01).
// It used to change only when someone committed it, and a 30-day wall-clock
// check would have failed every pull request after a quiet month.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { refreshSnapshotAtBuild, MIN_SHARE_OF_COMMITTED } from '../scripts/refresh-pnm-directory-snapshot-at-build.mjs';

const OUTPUTS = ['data/poker-venue-directory-snapshot.json', 'public/data/poker-venue-directory-snapshot.json'];

async function workspace(committedCount) {
  const cwd = await mkdtemp(join(tmpdir(), 'pnm-build-snapshot-'));
  await mkdir(join(cwd, 'data'), { recursive: true });
  await mkdir(join(cwd, 'public/data'), { recursive: true });
  const committed = JSON.stringify({ venues: [], metadata: { public_count: committedCount, generated_at: '2026-01-01T00:00:00Z' } });
  for (const p of OUTPUTS) await writeFile(join(cwd, p), committed);
  return { cwd, committed };
}

function fakeDirectory(count) {
  const venues = Array.from({ length: count }, (_, i) => ({ id: i + 1, name: `Room ${i + 1}`, location_quality: { status: 'verified' } }));
  return async (input) => {
    const url = new URL(String(input));
    if (url.pathname.includes('health')) return new Response(JSON.stringify({ version: 'abc' }), { status: 200 });
    const offset = Number(url.searchParams.get('offset') || 0);
    const limit = Number(url.searchParams.get('limit') || 1000);
    return new Response(JSON.stringify({ success: true, degraded: false, data_source: 'supabase', data_revision: 'r1', total: count, data: venues.slice(offset, offset + limit) }), { status: 200 });
  };
}

test('production builds refresh the snapshot pair right before next build', () => {
  const build = JSON.parse(readFileSync('package.json', 'utf8')).scripts['build:vercel'];
  const refresh = build.indexOf('node scripts/refresh-pnm-directory-snapshot-at-build.mjs');
  assert.ok(refresh > 0, 'build:vercel refreshes the directory snapshot');
  assert.ok(refresh < build.indexOf('next build'), 'before next build');
});

test('a complete live read replaces the pair; an outage or a truncated read keeps the committed copy', async () => {
  const ok = await workspace(10);
  try {
    const result = await refreshSnapshotAtBuild({ cwd: ok.cwd, fetchImpl: fakeDirectory(12), log: () => {} });
    assert.equal(result.written, true);
    for (const p of OUTPUTS) assert.equal(JSON.parse(await readFile(join(ok.cwd, p), 'utf8')).metadata.public_count, 12);
  } finally { await rm(ok.cwd, { recursive: true, force: true }); }

  const down = await workspace(10);
  try {
    const result = await refreshSnapshotAtBuild({ cwd: down.cwd, fetchImpl: async () => { throw new Error('offline'); }, log: () => {} });
    assert.deepEqual(result, { written: false, reason: 'live_unavailable' });
    for (const p of OUTPUTS) assert.equal(await readFile(join(down.cwd, p), 'utf8'), down.committed);
  } finally { await rm(down.cwd, { recursive: true, force: true }); }

  const partial = await workspace(100);
  try {
    const result = await refreshSnapshotAtBuild({ cwd: partial.cwd, fetchImpl: fakeDirectory(Math.floor(100 * MIN_SHARE_OF_COMMITTED) - 1), log: () => {} });
    assert.equal(result.reason, 'live_below_floor');
    for (const p of OUTPUTS) assert.equal(await readFile(join(partial.cwd, p), 'utf8'), partial.committed);
  } finally { await rm(partial.cwd, { recursive: true, force: true }); }
});

test('the committed snapshot is judged against directory migrations, not the calendar', () => {
  const check = readFileSync('scripts/check-pnm-directory-snapshot.mjs', 'utf8');
  assert.match(check, /PNM_MAX_SNAPSHOT_AGE_DAYS \? Number\(process\.env\.PNM_MAX_SNAPSHOT_AGE_DAYS\) : Infinity/);
  assert.match(check, /newestPnmMigrationAt/);
});

test('each build reads fresh health and every directory page under one unique request key', async () => {
  const { buildSnapshotPayload } = await import('../scripts/refresh-pnm-directory-snapshot.mjs');
  const directory = fakeDirectory(1001);
  const keys = new Set();
  for (let build = 0; build < 2; build++) {
    const requests = [];
    const payload = await buildSnapshotPayload({fetchImpl: (url, options) => {
      requests.push([url.searchParams.get('_refresh'), options.cache, url.pathname]);
      return directory(url);
    }});
    assert.equal(payload.venues.length, 1001);
    assert.equal(requests.filter(([, , path]) => path === '/api/poker/venues').length, 2);
    assert.equal(requests.filter(([, , path]) => path === '/api/health').length, 1);
    const key = requests[0][0];
    assert.ok(key && !keys.has(key));
    assert.ok(requests.every(([value, cache]) => value === key && cache === 'no-store'));
    keys.add(key);
  }
});
