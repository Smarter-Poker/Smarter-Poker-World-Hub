// Nightly Trivia database changes (owner direction 2026-11-29, Dan): 100-Diamond
// entry through a new rules version, the 3-minute reminder for every entrant,
// a push for every live round, and the Mint keeping the treasury funded.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('the reminder lands 3 minutes before start for every entrant and each round pushes once', () => {
    const sql = read('supabase/migrations/20261129211629_trivia_nightly_100_entry_mint_and_3_minute_push.sql');
    assert.match(sql, /v_window_minutes integer := LEAST\(3, GREATEST\(1, COALESCE\(p_window_minutes, 3\)\)\);/);
    assert.match(sql, /'Nightly Trivia Starts In 3 Minutes'/);
    assert.match(sql, /e\.participant_kind = 'human'\s+AND e\.entry_state = 'entered'/);
    assert.match(sql, /ON CONFLICT \(user_id, tournament_id\) DO NOTHING/);
    const triggers = read('supabase/migrations/20261129211833_trivia_nightly_recycle_and_round_live_triggers.sql');
    assert.match(triggers, /AFTER INSERT ON public\.trivia_tournament_events[\s\S]*WHEN \(NEW\.event_type = 'round_opened'\)/);
    assert.match(triggers, /AFTER UPDATE OF lifecycle_state ON public\.trivia_tournaments[\s\S]*NEW\.lifecycle_state = 'settled'/);
    assert.match(sql, /'trivia_round_open:' \|\| t\.id::text \|\| ':' \|\| NEW\.round_number::text/);
    assert.match(sql, /s\.status = 'waiting'/, 'only seats that have not opened their questions are pushed');
    assert.match(sql, /EXCEPTION WHEN OTHERS THEN[\s\S]*RAISE WARNING 'trivia round live push skipped/,
        'a push failure never blocks the engine');
});

test('entry is 100 Diamonds through a new rules version and the audited reprice door', () => {
    const sql = read('supabase/migrations/20261129211629_trivia_nightly_100_entry_mint_and_3_minute_push.sql');
    assert.match(sql, /'"fee":10,', '"fee":100,'/);
    assert.match(sql, /rules @2 is not @1 with only the entry fee changed/);
    assert.match(sql, /trivia_rules_set_current\(\s*'tournament\.nightly', 'tournament\.nightly@2'/);
    assert.match(sql, /FUNCTION public\.trivia_tournament_reprice_unopened_v1\(p_tournament_id uuid, p_reason text\)/);
    for (const refusal of ['not_unopened', 'too_close_to_start', 'has_entrants', 'settlement_not_clean']) {
        assert.match(sql, new RegExp(`'error', '${refusal}'`), refusal);
    }
    assert.match(sql, /settled history was touched/);
});

test('the Mint keeps the treasury funded so no seat is refused for lack of diamonds', () => {
    const sql = read('supabase/migrations/20261129211629_trivia_nightly_100_entry_mint_and_3_minute_push.sql');
    assert.match(sql, /c_low_water constant bigint := 60000;/);
    assert.match(sql, /c_target constant bigint := 100000;/);
    assert.match(sql, /trivia_ledger_treasury_fund\(v_key, v_amount::integer, 'platform_issuance'/);
    const guard = sql.slice(sql.indexOf('CREATE OR REPLACE FUNCTION public.trivia_ledger_treasury_guard'));
    const mintAt = guard.indexOf('trivia_treasury_mint_to_reserve_v1');
    const floorAt = guard.indexOf("'treasury_floor'");
    assert.ok(mintAt > 0 && floorAt > mintAt, 'the guard mints before it can refuse for the floor');
    assert.match(sql, /automatic top-up after nightly settlement/);
    assert.match(sql, /'house_revenue',[\s\S]*'house:rake:tournament'\);/, 'horse rake returns to the treasury');
});

