// Law (2026-12-17): a Home Games migration never names a live table in a
// message that carries table, index, policy or trigger DDL.
//
// Why it broke: production refuses such DDL from any session but the migration
// applier (smarter_private.fn_ca_live_tables_refuse_manual_ddl). The guard reads
// the WHOLE message, comments removed but string literals kept, and treats any
// bare word equal to a live table name (profiles, tables, tournaments ...) or
// any existing relation in the live schema smarter_private as named. The
// 20261217 trust migration was refused at 17:09 UTC for a pre-flight
// to_regclass('public.profiles') and the word "tables" in an error message;
// operations and setup drafts would have been refused for a JSON key "tables"
// and a join on profiles inside function bodies. The fix ships tables, functions
// and triggers in separate files; this test keeps every future Home Games
// migration in that shape, and holds anything that truly touches a live table
// out of supabase/migrations (it ships through the applier's daily window).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const dir = join(root, 'supabase/migrations');
// smarter_private.ca_live_tables on production, read 2026-12-17.
export const LIVE_TABLES = ['bbj_pools','ca_hand_facts','ca_hand_transfers','ca_settlements','cash_games','cash_player_session',
  'chip_transactions','club_members','club_wallets','clubs','diamond_wallets','engine_table_leases','engine_tournament_leases',
  'hand_atomic_commits','hand_history','hand_projection_outbox','hand_state_snapshots','lightning_hand_player','lightning_pool_slot',
  'lightning_reservation','profiles','settlement_idempotency_keys','table_hole_cards','table_seats','tables','tournament_bounties',
  'tournament_players','tournaments','union_wallets','unions','wallets'];
const GUARDED = /\b(create\s+table|alter\s+table|drop\s+table|create\s+(unique\s+)?index|drop\s+index|alter\s+index|reindex|create\s+trigger|drop\s+trigger|alter\s+trigger|create\s+policy|alter\s+policy|drop\s+policy|create\s+rule|drop\s+rule)\b/i;

export function liveNames(sql) {
  const code = sql.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ').toLowerCase();
  const named = LIVE_TABLES.filter(t => new RegExp(`(^|[^a-z0-9_$."])("?public"?\\s*\\.\\s*)?"?${t}"?([^a-z0-9_$]|$)`).test(code));
  const tablesInPrivate = [...code.matchAll(/create\s+(?:unique\s+)?(?:table|index)\s+(?:if\s+not\s+exists\s+)?(?:[a-z0-9_]+\s+on\s+)?smarter_private\.([a-z0-9_]+)/g)].map(m => `smarter_private.${m[1]}`);
  return { guarded: GUARDED.test(code), named: [...named, ...tablesInPrivate] };
}

const homeGames = readdirSync(dir).filter(f => /^\d{14}_home_game/.test(f) && f >= '20261217');

test('the scanner sees what production saw on 2026-12-17', () => {
  assert.deepEqual(liveNames("CREATE TABLE x(a int); DO $$ BEGIN IF to_regclass('public.profiles') IS NULL THEN RAISE EXCEPTION 'tables are missing'; END IF; END $$;").named, ['profiles', 'tables']);
  assert.deepEqual(liveNames('-- profiles\nCREATE TABLE public.hg_x(a int);').named, []);
  assert.equal(liveNames("CREATE FUNCTION f() RETURNS int LANGUAGE sql AS $$ SELECT count(*) FROM public.profiles $$;").guarded, false);
});

test('no Home Games migration names a live table beside table, index, policy or trigger DDL', () => {
  assert.ok(homeGames.length >= 10, `expected the Home Games migrations, found ${homeGames.length}`);
  const bad = homeGames.map(f => ({ f, ...liveNames(readFileSync(join(dir, f), 'utf8')) })).filter(r => r.guarded && r.named.length);
  assert.deepEqual(bad.map(r => `${r.f}: ${r.named.join(', ')}`), []);
});
