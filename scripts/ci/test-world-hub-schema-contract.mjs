#!/usr/bin/env node
/**
 * Unit & integration tests for the World Hub live-schema contract law
 * (`scripts/ci/check-world-hub-schema-contract.mjs` + `world-hub-schema-manifest.json`).
 *
 * Run with:
 *   node --test scripts/ci/test-world-hub-schema-contract.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import {
  APP_SCAN_DIRS,
  DEFAULT_MANIFEST_PATH,
  DEFAULT_REPO_ROOT,
  checkWorldHubSchemaContract,
  loadManifest,
  scanSourceForViolations,
} from './check-world-hub-schema-contract.mjs';

const CHECKER_PATH = path.join(DEFAULT_REPO_ROOT, 'scripts', 'ci', 'check-world-hub-schema-contract.mjs');

test('world-hub-schema-manifest.json covers all 103 live-verified tables and records source + columns', () => {
  const { raw, tableColumns, tableSources } = loadManifest(DEFAULT_MANIFEST_PATH);
  assert.equal(raw.schemaVersion, 1);
  assert.equal(raw.projectRef, 'kuklfnapbkmacvwxktbh');
  assert.ok(raw.liveVerifiedTableCount >= 103, `expected >= 103 live-verified tables, got ${raw.liveVerifiedTableCount}`);
  assert.ok(raw.tableCount >= raw.liveVerifiedTableCount);

  for (const required of [
    'poker_venues',
    'commander_venue_settings',
    'commander_staff',
    'commander_tables',
    'commander_waitlist',
    'commander_games',
    'commander_members',
    'commander_tournaments',
    'commander_subscriptions',
    'profiles',
    'notifications',
    'cron_execution_log',
    'sso_bridge_tokens',
  ]) {
    assert.ok(tableColumns.has(required), `manifest missing live table ${required}`);
    assert.equal(tableSources.get(required), 'live-supabase-gen-types');
    assert.ok(tableColumns.get(required).size > 0, `manifest table ${required} has no columns`);
  }

  const retiredRe = new RegExp(`(^|[^a-z])${['sen', 'try'].join('')}`, 'i');
  for (const [tbl, entry] of Object.entries(raw.tables)) {
    assert.ok(
      entry.source === 'live-supabase-gen-types',
      `table ${tbl} must record a valid source, got ${entry.source}`
    );
    assert.ok(Array.isArray(entry.columns) && entry.columns.length > 0, `table ${tbl} must list columns`);
    assert.equal(retiredRe.test(tbl), false, `manifest must not include retired-provider table ${tbl}`);
    for (const col of entry.columns) {
      assert.equal(retiredRe.test(col), false, `manifest must not include retired-provider column ${tbl}.${col}`);
    }
  }
});

test('every app folder passes the strict schema contract with zero phantom columns or tables', () => {
  const result = checkWorldHubSchemaContract({
    repoRoot: DEFAULT_REPO_ROOT,
    manifestPath: DEFAULT_MANIFEST_PATH,
    scanDirs: [...APP_SCAN_DIRS],
    strictManifest: true,
  });
  assert.ok(result.scannedFiles > 4000, `expected >4000 scanned files, got ${result.scannedFiles}`);
  assert.deepEqual(result.violations, []);
  assert.equal(result.ok, true);
});

test('positive cases: valid selects, aliases, casts, filters, orders, writes, embeds, and storage calls pass', () => {
  const tables = new Map([
    ['poker_venues', new Set(['id', 'name', 'city', 'state', 'created_at', 'is_active'])],
    ['commander_venue_settings', new Set(['venue_id', 'room_open', 'updated_at'])],
  ]);

  const validSource = `
    export default async function handler(req, res) {
      await supabase
        .from('poker_venues')
        .select('id, label:name, created_at::text')
        .eq('is_active', true)
        .ilike('city', '%Austin%')
        .order('created_at', { ascending: false })
        .or('name.ilike.%club%,state.eq.TX');

      await supabase
        .from('poker_venues')
        .select('id, commander_venue_settings(room_open)')
        .order('updated_at', { foreignTable: 'commander_venue_settings', ascending: false });

      await supabase
        .from('commander_venue_settings')
        .update({ room_open: true, updated_at: new Date().toISOString() })
        .eq('venue_id', 42);

      // Storage bucket and foreign MLB client must be ignored.
      await supabase.storage.from('poker_venues').select('not_a_column');
      await mlbDb.from('poker_venues').eq('not_a_column', 1);
    }
  `;

  const violations = scanSourceForViolations(validSource, 'pages/api/test-valid.js', tables);
  assert.deepEqual(violations, []);
});

test('negative cases: phantom columns in select, eq, order, or, and update/insert are rejected', () => {
  const tables = new Map([
    ['poker_venues', new Set(['id', 'name', 'city', 'state'])],
    ['commander_tables', new Set(['id', 'venue_id', 'table_number', 'status'])],
  ]);

  const badSource = `
    export default async function handler(req, res) {
      await supabase
        .from('poker_venues')
        .select('id, phantom_venue_label')
        .eq('nonexistent_filter_col', true)
        .order('ghost_sort_col', { ascending: false })
        .or('name.ilike.%a%,phantom_or_col.eq.1');

      await supabase
        .from('commander_tables')
        .update({ status: 'active', phantom_write_col: 99 })
        .eq('venue_id', 7);
    }
  `;

  const violations = scanSourceForViolations(badSource, 'pages/api/test-bad.js', tables);
  const summary = violations.map((v) => `${v.method}:${v.table}.${v.column}`);
  assert.deepEqual(summary, [
    'select:poker_venues.phantom_venue_label',
    'eq:poker_venues.nonexistent_filter_col',
    'order:poker_venues.ghost_sort_col',
    'or:poker_venues.phantom_or_col',
    'update:commander_tables.phantom_write_col',
  ]);
  for (const v of violations) {
    assert.equal(v.file, 'pages/api/test-bad.js');
    assert.ok(v.line > 0);
  }
});

test('a column list or row held in a constant, a cast, and an unknown table are all read (2026-12-26)', () => {
  const tables = new Map([['tilt_journal', new Set(['id', 'user_id', 'intensity'])]]);
  const bad = (src, opts) => scanSourceForViolations(src, 'src/x.tsx', tables, new Set(), opts).map((v) => v.key);
  assert.deepEqual(bad(`const COLS = 'id, board'; db.from('tilt_journal').select(COLS)`), ['tilt_journal.board']);
  assert.deepEqual(bad(`const row = { user_id: u, article_url: x };\ndb.from('tilt_journal').upsert(row, { onConflict: 'id' })`), ['tilt_journal.article_url']);
  assert.deepEqual(bad(`(db.from('tilt_journal') as any).insert({ outcome: 1 })`), ['tilt_journal.outcome']);
  assert.deepEqual(bad(`db.from('no_such_table').select('id')`, { reportUnknownTables: true }), ['no_such_table.*']);
  // The nearest constant of that name is the one the call uses.
  assert.deepEqual(bad(`function a(){ const c = 'id, gone'; }\nfunction b(){ const c = 'id'; db.from('tilt_journal').select(c); }`), []);
});

test('CLI exits 0 on valid directory and exits 1 on phantom column fixture', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wh-schema-contract-'));
  try {
    const manifestPath = path.join(tmpDir, 'manifest.json');
    fs.writeFileSync(
      manifestPath,
      JSON.stringify({
        schemaVersion: 1,
        projectRef: 'test',
        generatedAt: '2026-12-02',
        tableCount: 1,
        tables: {
          poker_venues: { source: 'live-supabase-gen-types', columns: ['id', 'name'] },
        },
      })
    );

    const okDir = path.join(tmpDir, 'ok');
    fs.mkdirSync(okDir);
    fs.writeFileSync(path.join(okDir, 'ok.js'), `supabase.from('poker_venues').select('id, name').eq('id', 1);`);

    const badDir = path.join(tmpDir, 'bad');
    fs.mkdirSync(badDir);
    fs.writeFileSync(path.join(badDir, 'bad.js'), `supabase.from('poker_venues').select('id, totally_bogus_col');`);

    const okRun = spawnSync(process.execPath, [CHECKER_PATH, '--manifest', manifestPath, '--dir', okDir, '--strict-manifest'], {
      encoding: 'utf8',
    });
    assert.equal(okRun.status, 0, okRun.stderr);

    const badRun = spawnSync(process.execPath, [CHECKER_PATH, '--manifest', manifestPath, '--dir', badDir, '--strict-manifest'], {
      encoding: 'utf8',
    });
    assert.equal(badRun.status, 1, badRun.stdout);
    assert.match(badRun.stderr, /poker_venues\.totally_bogus_col/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('an address written by hand is checked like a query', () => {
  const map = new Map([
    ['growth_live_clocks', new Set(['table_code', 'event_title', 'blind_structure'])],
    ['social_follows', new Set(['id', 'follower_id'])],
  ]);
  const keys = (src) => scanSourceForViolations(src, 'x.js', map, new Set(), { reportUnknownTables: true }).map((v) => v.key);
  // The event flyer, as it was until 2027-01-02.
  assert.deepEqual(
    keys("const u = `${base}/rest/v1/growth_live_clocks?table_code=eq.${encodeURIComponent(\n  code\n)}&select=table_code,event_title,small_blind,big_blind&limit=1`;"),
    ['growth_live_clocks.small_blind', 'growth_live_clocks.big_blind']
  );
  // Edit Profile counted followers in a table nobody writes.
  assert.deepEqual(keys('fetch(`${u}/rest/v1/follows?follower_id=eq.${id}&select=id`)'), ['follows.*']);
  assert.deepEqual(keys('fetch(`${u}/rest/v1/social_follows?or=(follower_id.eq.${id},gone.eq.1)&order=id.desc,late.asc`)'), ['social_follows.gone', 'social_follows.late']);
  assert.deepEqual(keys('fetch(`${u}/rest/v1/social_follows?select=id&follower_id=eq.${id}`); fetch(`${u}/rest/v1/rpc/fn_x`); fetch(`/rest/v1/${table}?${q}`);'), []);
});
