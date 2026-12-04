#!/usr/bin/env node
/**
 * Unit tests for the Expand-and-Contract Migration Column-Safety Gate
 * (`scripts/ci/check-migration-column-safety.mjs`).
 *
 * Run with:
 *   node --test scripts/ci/test-migration-column-safety.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import {
  DEFAULT_REPO_ROOT,
  checkMigrationColumnSafety,
  extractDestructiveColumnOps,
  isNarrowingType,
  listChangedMigrationFiles,
} from './check-migration-column-safety.mjs';

const GATE_PATH = path.join(DEFAULT_REPO_ROOT, 'scripts', 'ci', 'check-migration-column-safety.mjs');

function withTempWorkspace(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wh-mig-col-safety-'));
  try {
    fs.mkdirSync(path.join(dir, 'pages', 'api'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'supabase', 'migrations'), { recursive: true });
    return fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('safe additive migrations and widening type changes pass', () => {
  withTempWorkspace((dir) => {
    fs.writeFileSync(
      path.join(dir, 'pages', 'api', 'venues.js'),
      `
        export default async function handler(req, res) {
          await supabase.from('poker_venues').select('id, name, city').eq('is_active', true);
        }
      `
    );
    const mig = path.join(dir, 'supabase', 'migrations', '20261202000100_safe_add.sql');
    fs.writeFileSync(
      mig,
      `
        ALTER TABLE public.poker_venues ADD COLUMN IF NOT EXISTS promo_banner_url text;
        ALTER TABLE public.poker_venues ALTER COLUMN name TYPE text;
        ALTER TABLE public.poker_venues ALTER COLUMN id TYPE bigint;
      `
    );

    const res = checkMigrationColumnSafety({ repoRoot: dir, files: [mig] });
    assert.equal(res.ok, true);
    assert.equal(res.destructiveOpsFound, 0);
    assert.deepEqual(res.violations, []);
  });
});

test('unsafe DROP COLUMN of an actively referenced column is blocked', () => {
  withTempWorkspace((dir) => {
    fs.writeFileSync(
      path.join(dir, 'pages', 'api', 'venue-detail.js'),
      `
        export default async function handler(req, res) {
          await supabase
            .from('poker_venues')
            .select('id, name, legacy_notes')
            .order('legacy_notes', { ascending: true });
        }
      `
    );
    const mig = path.join(dir, 'supabase', 'migrations', '20261202000200_unsafe_drop.sql');
    fs.writeFileSync(
      mig,
      `ALTER TABLE public.poker_venues DROP COLUMN IF EXISTS legacy_notes;`
    );

    const res = checkMigrationColumnSafety({ repoRoot: dir, files: [mig] });
    assert.equal(res.ok, false);
    assert.equal(res.violations.length, 1);
    assert.equal(res.violations[0].kind, 'drop_column');
    assert.equal(res.violations[0].table, 'poker_venues');
    assert.equal(res.violations[0].column, 'legacy_notes');
    assert.ok(res.violations[0].sites.some((s) => s.startsWith('pages/api/venue-detail.js:')));
  });
});

test('unsafe RENAME COLUMN and narrowing ALTER COLUMN TYPE of referenced columns are blocked', () => {
  withTempWorkspace((dir) => {
    fs.writeFileSync(
      path.join(dir, 'pages', 'api', 'settings.js'),
      `
        export default async function handler(req, res) {
          await supabase
            .from('commander_venue_settings')
            .update({ room_open: true, default_buyin: 100 })
            .eq('venue_id', 1);
        }
      `
    );
    const mig = path.join(dir, 'supabase', 'migrations', '20261202000300_rename_and_narrow.sql');
    fs.writeFileSync(
      mig,
      `
        ALTER TABLE public.commander_venue_settings RENAME COLUMN room_open TO is_room_open;
        ALTER TABLE public.commander_venue_settings ALTER COLUMN default_buyin TYPE smallint;
      `
    );

    const res = checkMigrationColumnSafety({ repoRoot: dir, files: [mig] });
    assert.equal(res.ok, false);
    const kinds = res.violations.map((v) => `${v.kind}:${v.table}.${v.column}`).sort();
    assert.deepEqual(kinds, [
      'narrow_column_type:commander_venue_settings.default_buyin',
      'rename_column:commander_venue_settings.room_open',
    ]);
  });
});

test('DROP COLUMN of an unreferenced column is allowed', () => {
  withTempWorkspace((dir) => {
    fs.writeFileSync(
      path.join(dir, 'pages', 'api', 'venues.js'),
      `
        export default async function handler(req, res) {
          await supabase.from('poker_venues').select('id, name').eq('id', 1);
        }
      `
    );
    const mig = path.join(dir, 'supabase', 'migrations', '20261202000400_drop_unused.sql');
    fs.writeFileSync(
      mig,
      `ALTER TABLE public.poker_venues DROP COLUMN IF EXISTS retired_legacy_flag;`
    );

    const res = checkMigrationColumnSafety({ repoRoot: dir, files: [mig] });
    assert.equal(res.ok, true);
    assert.equal(res.destructiveOpsFound, 1);
    assert.deepEqual(res.violations, []);
  });
});

test('explicit -- column-drop-verified-unused: annotation exempts the verified column only', () => {
  withTempWorkspace((dir) => {
    fs.writeFileSync(
      path.join(dir, 'pages', 'api', 'venues.js'),
      `
        export default async function handler(req, res) {
          await supabase.from('poker_venues').select('id, deprecated_a, still_live_b');
        }
      `
    );
    const mig = path.join(dir, 'supabase', 'migrations', '20261202000500_annotated_drop.sql');
    fs.writeFileSync(
      mig,
      `
        -- column-drop-verified-unused: poker_venues.deprecated_a (dead branch removed in prior deploy)
        ALTER TABLE public.poker_venues DROP COLUMN deprecated_a;
        ALTER TABLE public.poker_venues DROP COLUMN still_live_b;
      `
    );

    const res = checkMigrationColumnSafety({ repoRoot: dir, files: [mig] });
    assert.equal(res.ok, false);
    assert.equal(res.annotatedCount, 1);
    assert.equal(res.violations.length, 1);
    assert.equal(res.violations[0].column, 'still_live_b');
  });
});

test('isNarrowingType distinguishes widening vs narrowing types and CLI exits with expected codes', () => {
  assert.equal(isNarrowingType('text'), false);
  assert.equal(isNarrowingType('bigint'), false);
  assert.equal(isNarrowingType('timestamptz'), false);
  assert.equal(isNarrowingType('jsonb'), false);
  assert.equal(isNarrowingType('varchar(64)'), true);
  assert.equal(isNarrowingType('smallint'), true);
  assert.equal(isNarrowingType('numeric(10,2)'), true);

  const ops = extractDestructiveColumnOps(
    `ALTER TABLE public.t DROP COLUMN a, DROP COLUMN b; ALTER TABLE t RENAME COLUMN c TO d;`
  );
  assert.equal(ops.length, 3);

  withTempWorkspace((dir) => {
    fs.writeFileSync(
      path.join(dir, 'pages', 'api', 'route.js'),
      `export default async function h() { await supabase.from('demo_tbl').eq('active_col', 1); }`
    );
    const badMig = path.join(dir, 'supabase', 'migrations', '20261202000600_bad.sql');
    fs.writeFileSync(badMig, `ALTER TABLE demo_tbl DROP COLUMN active_col;`);
    const okMig = path.join(dir, 'supabase', 'migrations', '20261202000601_ok.sql');
    fs.writeFileSync(okMig, `ALTER TABLE demo_tbl DROP COLUMN unused_col;`);

    const badRun = spawnSync(process.execPath, [GATE_PATH, '--file', badMig, '--scan-dir', path.join(dir, 'pages', 'api')], {
      encoding: 'utf8',
    });
    assert.equal(badRun.status, 1, badRun.stdout);
    assert.match(badRun.stderr, /demo_tbl\.active_col/);

    const okRun = spawnSync(process.execPath, [GATE_PATH, '--file', okMig, '--scan-dir', path.join(dir, 'pages', 'api')], {
      encoding: 'utf8',
    });
    assert.equal(okRun.status, 0, okRun.stderr);
  });
});

test('build-safety-gate.yml directly executes check-migration-column-safety.mjs against PR migrations', () => {
  const wf = fs.readFileSync(
    path.resolve(path.dirname(GATE_PATH), '..', '..', '.github', 'workflows', 'build-safety-gate.yml'),
    'utf8',
  );
  assert.match(
    wf,
    /node\s+scripts\/ci\/check-migration-column-safety\.mjs/,
    'build-safety-gate.yml must execute scripts/ci/check-migration-column-safety.mjs directly, not only its fixture unit test',
  );
});

test('extractDestructiveColumnOps preserves parameterized types with commas and listChangedMigrationFiles fails closed', () => {
  const ops = extractDestructiveColumnOps(
    `ALTER TABLE public.orders ALTER COLUMN amount TYPE numeric(10, 2), ALTER COLUMN code TYPE varchar(32);`
  );
  assert.equal(ops.length, 2);
  assert.equal(ops[0].column, 'amount');
  assert.equal(ops[0].detail, 'ALTER COLUMN amount TYPE numeric(10, 2)');
  assert.equal(ops[1].column, 'code');
  assert.equal(ops[1].detail, 'ALTER COLUMN code TYPE varchar(32)');

  const repoRoot = path.resolve(path.dirname(GATE_PATH), '..', '..');
  assert.throws(
    () => listChangedMigrationFiles(repoRoot, 'refs/heads/does-not-exist-99999'),
    /Failed to diff supabase\/migrations against refs\/heads\/does-not-exist-99999/,
  );
});
