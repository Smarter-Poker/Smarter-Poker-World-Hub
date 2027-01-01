// LAW: A MIGRATION THAT REPLACES A FUNCTION FIRST PROVES WHICH BODY IS INSTALLED
// (2026-12-06, reliability incident 46645774-29cb-405b-8907-da5177f6c17c).
//
// This database is migrated from two repositories. On 2026-12-06 migration
// 20261206190500 replaced fn_training_cache_run_drift_audit with a whole body
// written from this repository's last copy. Club Arena had changed the
// installed function four days earlier, so the replacement silently removed a
// row cap that was correct in production, and the nightly audit went from 2 s
// back to 36 s against an 8 s limit. Nothing failed at install: CREATE OR
// REPLACE accepts any body.
//
// A sweep of both repositories on the same day found 35 such cross-repository
// replacements since 2026-10-01. One was harmful. The ones that were provably
// safe were the ones that had compared md5(pg_get_functiondef(...)) of the
// installed body with a recorded value before replacing it.
//
// So, for every migration after the cutoff, each CREATE OR REPLACE FUNCTION
// must be one of:
//   1. PINNED    - the migration compares md5(pg_get_functiondef(...)) of that
//                  function with a recorded 32-hex value before replacing it;
//   2. NEW       - the migration aborts if the function already exists
//                  (IF to_regprocedure('schema.name(args)') IS NOT NULL THEN
//                  RAISE EXCEPTION ...), or uses plain CREATE FUNCTION, which
//                  refuses an existing function by itself;
//   3. TEMPORARY - a pg_temp function.
// Read the installed function (pg_get_functiondef), never an old migration file.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

// Versions reserved before this law are not rewritten; the installed history
// is immutable (supabase/history/installed-after-baseline.json).
export const LAW_STARTS_AFTER = '20261206230000';

// Installed after the cutoff, before their author read this law (2026-12-07,
// Trivia audit). Installed history is immutable, so they cannot gain a pin now.
// Each entry is proven safe from schema_migrations, not asserted: no other
// migration in either repository had ever installed the function it replaces
// (read 2026-12-07 01:20 UTC: claim_v1 and mark_v1 were installed only by this
// repository's 20261206211732 earlier the same evening; pending_alerts_v1 and
// alerts_delivered_v1 did not exist). This list is closed: a test below fails
// if it grows, so a new migration must pin or declare new like every other.
export const INSTALLED_BEFORE_THE_LAW_WAS_READ = Object.freeze({
  '20261207011004_trivia_nightly_email_reminder_respects_optouts_and_releases.sql': Object.freeze([
    'public.trivia_nightly_email_reminder_claim_v1', 'public.trivia_nightly_email_reminder_mark_v1']),
  '20261207011357_trivia_nightly_noshow_alerts_redeliver_and_digest_accuracy.sql': Object.freeze([
    'public.trivia_nightly_noshow_pending_alerts_v1', 'public.trivia_nightly_noshow_alerts_delivered_v1']),
  // Installed directly on 2026-12-17 16:13 UTC, before the Home Games files
  // moved to Club Arena's applier and before this law was run against them.
  // Production holds these exact bytes (schema_migrations 20261217161320;
  // recorded byte for byte in Club Arena), so the file cannot gain a pin. It
  // refuses when the function is missing but does not compare its body. Every
  // later Home Games file pins what it replaces, and
  // home-game-migrations-meet-the-applier-laws.law.test.mjs holds them to it.
  '20261217161320_home_game_group_timezone_source.sql': Object.freeze([
    'public.fn_validate_home_group_timezone']),
  // Installed directly on 2026-12-21 12:22 UTC and committed to no repository
  // until 2026-12-22, when it was recorded byte for byte from schema_migrations.
  // Proven from schema_migrations (read 2026-12-22 02:00 UTC): the only earlier
  // migration that installed fn_lead_pipeline_7d_summary is this repository's
  // 20261221002046, and 20261221130917_wave9_lead_pipeline_offer_inference_pinned
  // replaced it 39 minutes later with the body pinned. It cannot gain a pin now.
  '20261221122249_wave9_lead_pipeline_offer_inference.sql': Object.freeze([
    'public.fn_lead_pipeline_7d_summary']),
  // Installed 2026-12-22 02:05:53 UTC without a pin: its author ran only the
  // local pre-push gate, which did not include this law until this same change.
  // Proven safe from schema_migrations: the only earlier migration that ever
  // installed this function is this repository's own 20261221151209, and both
  // files match the recorded statements byte for byte (md5 ec6615f3 and
  // af3d8a4e). The body read three minutes before the install was e47ffcdc.
  '20261222020553_hub_tutorial_waits_until_seen.sql': Object.freeze([
    'public.claim_hub_tutorial']),
  // Installed 2026-12-23 05:09:54 UTC without a pin: its author read the
  // installed body but not this law. The owner approved this entry on
  // 2026-12-23. Proven to have dropped nothing: the replacement was generated
  // from pg_get_functiondef minutes earlier (md5
  // c474482d4542de986fb083cc99e6ea95), and removing its one added condition
  // from the body then installed (md5 228697d958b3f761f0ebedbdd16e09e6) gives
  // back exactly c474482d. It cannot gain a pin now.
  '20261223050954_a_poker_avatar_is_first_party_art.sql': Object.freeze([
    'public.fn_profiles_default_ninja_avatar']),
  // Installed 2026-12-25 09:29 Chicago without a pin: its author read this law
  // only when the push refused it. Proven to have dropped nothing from
  // schema_migrations: only 20261225023108 had ever installed the function (body
  // md5 dab59ea4), and taking the two OFFSET 0 and their comment out of the new
  // body (md5 0460265a) gives back exactly dab59ea4. It cannot gain a pin now.
  '20261225152940_low_chips_list_works_out_each_player_once.sql': Object.freeze([
    'public.fn_low_chips_candidates']),
  // Installed 2026-12-25 13:11 Chicago without declaring itself new: its author
  // read this law only when CI refused it. Proven new from schema_migrations
  // (read 13:45 Chicago): 20261225191101, this file, is the only migration that
  // ever named the function, and neither repository has another definition. It is
  // read-only. The bytes are installed, so it cannot gain the declaration now.
  '20261225184200_micro_task_funnel.sql': Object.freeze([
    'public.fn_micro_task_funnel']),
  // Installed 2026-12-25 2:46 PM Chicago without a declared-new guard: its author
  // read this law only after the install. Proven from schema_migrations (read
  // 3:05 PM Chicago, both repositories record there): no migration before this
  // one ever named fn_magazine_manifest_edit_clears_pdf, so nothing was
  // replaced. It cannot gain a guard now.
  '20261225204652_magazine_manifest_edit_clears_pdf.sql': Object.freeze([
    'public.fn_magazine_manifest_edit_clears_pdf']),
  // Installed 2026-12-25 3:03 PM Chicago without a pin, by the same author the
  // same afternoon. Proven from schema_migrations (read 3:05 PM Chicago): the
  // only earlier migration that ever named fn_magazine_reader_counts is this
  // repository's 20261225204613, installed 17 minutes before, and the new body
  // is that body plus the three counting filters. It cannot gain a pin now.
  '20261225210343_magazine_reader_counts_filters.sql': Object.freeze([
    'public.fn_magazine_reader_counts']),
  // Installed 2026-12-25 8:19 PM Chicago without a pin: its author read this law
  // only when the push refused it. Proven from schema_migrations (read 8:55 PM
  // Chicago): the only earlier migration that ever named the function is this
  // repository's 20261225220719, by the same author that afternoon, so no other
  // change was replaced. Read-only counts. It cannot gain a pin now.
  '20261226021940_welcome_flow_lane_from_referral.sql': Object.freeze([
    'public.fn_welcome_flow_summary']),
  // Installed 2026-12-31 16:14 UTC without a pin: its author read this law only
  // when the suite refused it. Read the same hour: in this repository the only
  // earlier file that defines the function is 20261226202643, a code search of
  // Club Arena finds no mention of it, and the new body was written from that
  // file with its keys kept. The body installed before was NOT read first, so
  // this is proof from both repositories, not from the database. Read-only
  // counts. It cannot gain a pin now.
  '20261231161405_signup_scorecard_says_who_invited_and_leaves_out_bonus_farms.sql': Object.freeze([
    'public.signup_scorecard']),
  // Installed 2027-01-01 12:47 PM Chicago without declaring its functions new: its author read
  // this law only when CI refused it. Proven new: this file is the only entry in
  // schema_migrations (read 1:10 PM Chicago, both repositories record there) that ever named
  // either function, and a read of pg_proc one minute before the install found neither. So
  // nothing was replaced. The bytes are installed, so it cannot gain the declaration now.
  '20270101184730_a_guarantee_in_the_name_is_saved.sql': Object.freeze([
    'public.pnm_guarantee_in_name', 'public.pnm_vdt_guarantee_from_name']),
});

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function unpinnedReplacements(sql) {
  const code = sql.replace(/--[^\n]*/g, '');
  const problems = [];
  const seen = new Set();
  const definition =
    /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+((?:"?[A-Za-z_][A-Za-z0-9_]*"?\.)?"?[A-Za-z_][A-Za-z0-9_]*"?)\s*\(/gi;
  for (const match of code.matchAll(definition)) {
    const qualified = match[1].replace(/"/g, '').toLowerCase();
    if (seen.has(qualified)) continue;
    seen.add(qualified);
    const [schema, name] = qualified.includes('.') ? qualified.split('.') : ['public', qualified];
    if (schema === 'pg_temp') continue;
    const n = escape(name);
    const q = `(?:${escape(schema)}\\.)?${n}`;
    const hasRecordedHash = /'[0-9a-f]{32}'/.test(code);
    const pinnedByRegprocedure = new RegExp(
      `md5\\(\\s*pg_get_functiondef\\(\\s*'${q}\\([^']*\\)'::regprocedure`, 'i',
    ).test(code);
    const pinnedByName = new RegExp(
      `md5\\(\\s*pg_get_functiondef\\([^;]*?proname\\s*=\\s*'${n}'`, 'i',
    ).test(code);
    const pinnedByVariable = new RegExp(
      `'${q}\\([^']*\\)'::regprocedure[\\s\\S]{0,400}?md5\\(\\s*(?:pg_get_functiondef\\(\\s*)?v_`, 'i',
    ).test(code);
    // A loop over (signature, hash) rows, each compared with the installed body
    // (2026-12-17, Home Games one board signal: seven functions in one check).
    const pinnedByValuesRow = new RegExp(`\\(\\s*'${q}\\([^']*\\)'\\s*,\\s*'[0-9a-f]{32}'\\s*\\)`, 'i').test(code)
      && /md5\(\s*pg_get_functiondef\(\s*to_regprocedure\(\s*[a-z_]+\.[a-z_]+\s*\)\s*\)\s*\)\s*(?:<>|!=|IS\s+DISTINCT\s+FROM)\s*[a-z_]+\.[a-z_]+/i.test(code);
    const pinned = hasRecordedHash && (pinnedByRegprocedure || pinnedByName || pinnedByVariable || pinnedByValuesRow);
    // "IS NOT NULL ... THEN RAISE": the migration aborts when the function is
    // already there. The reverse (IS NULL ... RAISE) only proves it exists
    // afterwards and says nothing about which body was replaced.
    const declaredNew = new RegExp(
      `to_regproc(?:edure)?\\(\\s*'${q}(?:\\([^']*\\))?'\\s*\\)\\s+IS\\s+NOT\\s+NULL[^;]{0,600}?THEN\\s+RAISE\\s+EXCEPTION`, 'i',
    ).test(code);
    if (!pinned && !declaredNew) problems.push(qualified.includes('.') ? qualified : `public.${qualified}`);
  }
  return problems;
}

test('the checker accepts a pinned replacement, in each form agents write it', () => {
  assert.deepEqual(unpinnedReplacements(`
    DO $$ BEGIN
      IF md5(pg_get_functiondef('public.fn_a(date)'::regprocedure))
         IS DISTINCT FROM '60eaaf01e48a4b9c7757a62268f8f252' THEN RAISE EXCEPTION 'changed'; END IF;
    END $$;
    CREATE OR REPLACE FUNCTION public.fn_a(p date) RETURNS int LANGUAGE sql AS $f$ SELECT 1 $f$;
  `), []);
  assert.deepEqual(unpinnedReplacements(`
    DO $$ BEGIN IF (SELECT md5(pg_get_functiondef(p.oid)) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname='public' AND p.proname='fn_b')<>'fa1308dbcf66271f05e6d917d1deda91' THEN RAISE EXCEPTION 'x'; END IF; END $$;
    CREATE OR REPLACE FUNCTION public.fn_b() RETURNS int LANGUAGE sql AS $f$ SELECT 1 $f$;
  `), []);
  assert.deepEqual(unpinnedReplacements(`
    DO $$ DECLARE v_md5 text := md5(pg_get_functiondef(
        'smarter_private.fn_c()'::regprocedure));
    BEGIN IF v_md5 IS DISTINCT FROM '8a145fcbcf1910084ee77780b5575737' THEN RAISE EXCEPTION 'x'; END IF; END $$;
    CREATE OR REPLACE FUNCTION smarter_private.fn_c() RETURNS int LANGUAGE sql AS $f$ SELECT 1 $f$;
  `), []);
});

test('the checker accepts a function the migration proves is new', () => {
  assert.deepEqual(unpinnedReplacements(`
    DO $$ BEGIN IF to_regprocedure('public.fn_new(uuid)') IS NOT NULL
      THEN RAISE EXCEPTION 'fn_new already exists'; END IF; END $$;
    CREATE OR REPLACE FUNCTION public.fn_new(p uuid) RETURNS int LANGUAGE sql AS $f$ SELECT 1 $f$;
  `), []);
  assert.deepEqual(unpinnedReplacements(`
    CREATE FUNCTION public.fn_plain() RETURNS int LANGUAGE sql AS $f$ SELECT 1 $f$;
  `), []);
  assert.deepEqual(unpinnedReplacements(`
    CREATE OR REPLACE FUNCTION pg_temp.helper() RETURNS int LANGUAGE sql AS $f$ SELECT 1 $f$;
  `), []);
});

test('the checker refuses the replacement that caused the incident', () => {
  // The shape of 20261206190500: a full body, checks only for its own new
  // feature afterwards, nothing about what was installed before.
  assert.deepEqual(unpinnedReplacements(`
    CREATE OR REPLACE FUNCTION public.fn_training_cache_run_drift_audit(p_run_date date)
    RETURNS jsonb LANGUAGE plpgsql AS $$ BEGIN RETURN '{}'::jsonb; END $$;
    DO $post$ BEGIN
      IF position('recent_events' IN pg_get_functiondef('public.fn_training_cache_run_drift_audit(date)'::regprocedure)) = 0
      THEN RAISE EXCEPTION 'missing'; END IF; END $post$;
  `), ['public.fn_training_cache_run_drift_audit']);
  // A hash in a comment, or a pin on a different function, is not a pin.
  assert.deepEqual(unpinnedReplacements(`
    -- md5(pg_get_functiondef('public.fn_x()'::regprocedure)) was '60eaaf01e48a4b9c7757a62268f8f252'
    DO $$ BEGIN IF md5(pg_get_functiondef('public.fn_other()'::regprocedure))
      IS DISTINCT FROM '60eaaf01e48a4b9c7757a62268f8f252' THEN RAISE EXCEPTION 'x'; END IF; END $$;
    CREATE OR REPLACE FUNCTION public.fn_x() RETURNS int LANGUAGE sql AS $f$ SELECT 1 $f$;
    CREATE OR REPLACE FUNCTION public.fn_other() RETURNS int LANGUAGE sql AS $f$ SELECT 2 $f$;
  `), ['public.fn_x']);
  assert.deepEqual(unpinnedReplacements(`
    CREATE OR REPLACE FUNCTION fn_unqualified() RETURNS int LANGUAGE sql AS $f$ SELECT 1 $f$;
  `), ['public.fn_unqualified']);
  // A row of (signature, hash) checked in a loop is a pin; a row nobody
  // compares is not.
  assert.deepEqual(unpinnedReplacements(`
    DO $$ DECLARE f record; BEGIN FOR f IN SELECT * FROM (VALUES
      ('public.fn_row()','60eaaf01e48a4b9c7757a62268f8f252')) v(sig,hash) LOOP
      IF md5(pg_get_functiondef(to_regprocedure(f.sig)))<>f.hash THEN RAISE EXCEPTION 'drift'; END IF; END LOOP; END $$;
    CREATE OR REPLACE FUNCTION public.fn_row() RETURNS int LANGUAGE sql AS $f$ SELECT 1 $f$;
  `), []);
  assert.deepEqual(unpinnedReplacements(`
    DO $$ DECLARE f record; BEGIN FOR f IN SELECT * FROM (VALUES
      ('public.fn_row()','60eaaf01e48a4b9c7757a62268f8f252')) v(sig,hash) LOOP NULL; END LOOP; END $$;
    CREATE OR REPLACE FUNCTION public.fn_row() RETURNS int LANGUAGE sql AS $f$ SELECT 1 $f$;
  `), ['public.fn_row']);
  // Proving the function exists AFTER replacing it is not a pin.
  assert.deepEqual(unpinnedReplacements(`
    CREATE OR REPLACE FUNCTION public.fn_after() RETURNS int LANGUAGE sql AS $f$ SELECT 1 $f$;
    DO $$ BEGIN IF to_regprocedure('public.fn_after()') IS NULL THEN RAISE EXCEPTION 'missing'; END IF; END $$;
  `), ['public.fn_after']);
});

test('every migration after the cutoff pins or declares new each function it replaces', () => {
  const dir = new URL('../supabase/migrations/', import.meta.url);
  const migrations = readdirSync(dir).filter((file) => /^\d{14}_.*\.sql$/.test(file)).sort();
  // 1,400+ versioned migrations existed when this law was written. A read that
  // finds far fewer is a moved directory, not a clean repository.
  assert.ok(migrations.length >= 1000, `only ${migrations.length} migrations were found`);
  assert.ok(migrations.some((file) => file.startsWith('20261206203317_')), 'the incident repair is among them');
  for (const file of migrations) {
    // Versions reserved before the law are immutable installed history.
    if (file.slice(0, 14) <= LAW_STARTS_AFTER) continue;
    const excused = INSTALLED_BEFORE_THE_LAW_WAS_READ[file] || [];
    const problems = unpinnedReplacements(readFileSync(new URL(file, dir), 'utf8'))
      .filter((fn) => !excused.includes(fn));
    assert.deepEqual(
      problems,
      [],
      `${file} replaces ${problems.join(', ')} without proving which body is installed. `
        + 'Read the installed function with pg_get_functiondef (not an old migration file: Club Arena migrates '
        + 'this database too), then either compare md5(pg_get_functiondef(...)) with the recorded value in a '
        + "pre-flight, or, for a function that does not exist yet, abort when to_regprocedure('schema.name(args)') IS NOT NULL "
        + 'or use plain CREATE FUNCTION. See .agent/workflows/migration-safety.md, "Replacing a function".',
    );
  }
});

test('the installed-before-the-law list is closed and names exactly what it excuses', () => {
  assert.deepEqual(Object.keys(INSTALLED_BEFORE_THE_LAW_WAS_READ).sort(), [
    '20261207011004_trivia_nightly_email_reminder_respects_optouts_and_releases.sql',
    '20261207011357_trivia_nightly_noshow_alerts_redeliver_and_digest_accuracy.sql',
    '20261217161320_home_game_group_timezone_source.sql',
    '20261221122249_wave9_lead_pipeline_offer_inference.sql',
    '20261222020553_hub_tutorial_waits_until_seen.sql',
    '20261223050954_a_poker_avatar_is_first_party_art.sql',
    '20261225152940_low_chips_list_works_out_each_player_once.sql',
    '20261225184200_micro_task_funnel.sql',
    '20261225204652_magazine_manifest_edit_clears_pdf.sql',
    '20261225210343_magazine_reader_counts_filters.sql',
    '20261226021940_welcome_flow_lane_from_referral.sql',
    '20261231161405_signup_scorecard_says_who_invited_and_leaves_out_bonus_farms.sql',
    '20270101184730_a_guarantee_in_the_name_is_saved.sql',
  ]);
  const dir = new URL('../supabase/migrations/', import.meta.url);
  for (const [file, fns] of Object.entries(INSTALLED_BEFORE_THE_LAW_WAS_READ)) {
    let sql;
    try { sql = readFileSync(new URL(file, dir), 'utf8'); } catch { continue; }
    assert.deepEqual(unpinnedReplacements(sql).sort(), [...fns].sort(), `${file} excuses only what it replaces`);
  }
});

test('the migration that repaired the incident satisfies its own law', () => {
  const dir = new URL('../supabase/migrations/', import.meta.url);
  const file = readdirSync(dir).find((name) => name.startsWith('20261206203317_'));
  assert.ok(file, 'migration 20261206203317 is present');
  assert.deepEqual(unpinnedReplacements(readFileSync(new URL(file, dir), 'utf8')), []);
});

test('the migration guide teaches the rule', () => {
  const guide = readFileSync(new URL('../.agent/workflows/migration-safety.md', import.meta.url), 'utf8');
  assert.match(guide, /## Replacing a function/);
  assert.match(guide, /md5\(pg_get_functiondef\(/);
  assert.match(guide, /to_regprocedure\(/);
  // The template under supabase/migrations/ is immutable history to
  // check-shared-schema-lineage.py, so the guide is where the rule is taught.
});
