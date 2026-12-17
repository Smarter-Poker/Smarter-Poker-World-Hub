/**
 * A PvP rating that fails is recorded, never swallowed (ledger 185,
 * 2026-12-17). The rating still runs outside the settlement and can never hold
 * or undo a payout; a logging fault cannot either.
 *
 * Behaviour was rehearsed on production in a rolled-back transaction: a healthy
 * advance writes no event, a raised error and a {success:false} reply each write
 * one 'rating_failed' event, and with the event write itself refused the match
 * stays complete.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const fix = readdirSync(new URL('../supabase/migrations/', import.meta.url))
    .filter((name) => name.endsWith('_trivia_pvp_rating_failure_is_recorded.sql'));
const sql = fix.length === 1 ? readFileSync(new URL(`../supabase/migrations/${fix[0]}`, import.meta.url), 'utf8') : '';

test('exactly one migration carries the rule, pinned before and after', () => {
    assert.equal(fix.length, 1);
    assert.match(sql, /IS DISTINCT FROM 'd26a311b8f8d9d581f122d4647882c88'/);
    assert.match(sql, /IS DISTINCT FROM 'd3c16bcf63f3cd8b6246d75d0fe2da26'/);
    assert.match(sql, /IS DISTINCT FROM 'd22094b89fd9a2faf471a43d9f4e4fb5'/);
});

test('the old silent handler is what is replaced', () => {
    assert.match(sql, /E'            PERFORM public\.trivia_pvp_update_rating_v1\(p_match_id\);\\n'\s*\|\| E'        EXCEPTION WHEN OTHERS THEN\\n'\s*\|\| E'            NULL;\\n'/);
});

test('both an error and a refusal are logged as rating_failed', () => {
    assert.match(sql, /IF COALESCE\(\(v_rating ->> ''success''\)::boolean, false\) IS NOT TRUE THEN/);
    assert.equal((sql.match(/''system'', ''rating_failed''/g) || []).length, 2);
});

test('the event type is allowed and a failed log write cannot undo the settlement', () => {
    assert.match(sql, /'recovery_forced', 'rating_failed'\]\)\);/);
    assert.match(sql, /EXCEPTION WHEN OTHERS THEN\\n'\s*\|\| E'                RAISE WARNING ''trivia pvp rating failed for match % and could not be logged/);
});
