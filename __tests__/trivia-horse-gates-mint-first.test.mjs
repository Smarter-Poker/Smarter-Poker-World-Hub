// 1v1 and the Nightly can never refuse a horse for lack of Diamonds.
//
// Owner direction 2026-11-29 (Dan): "ALL WORLD HUB GAMES AND GUARANTEES LIKE THIS SHOULD
// COME FROM THE MINT FOR DIAMONDS ... DON'T LET LACK OF DIAMONDS BE AN ISSUE AGAIN".
//
// Why this exists: 1v1 against a horse refused every match from 2026-11-25 to 11-29
// because trivia_competitive_release_required_v1('pvp_horses') raises below a 25,000
// treasury reserve. The Mint top-up lived only in trivia_ledger_treasury_guard (subsidy
// and payout), so the gate stayed safe only while every treasury debit happened to go
// through the guard. 20261201073000 makes each horse gate mint before it reads the
// reserve. This test fails if a later redefinition of either trigger drops or reorders
// that call, or puts the Nightly horse reserve back at the 10-Diamond figure.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const DIR = new URL('../supabase/migrations/', import.meta.url);
const files = readdirSync(DIR).filter(f => f.endsWith('.sql')).sort();
const read = f => readFileSync(new URL(f, DIR), 'utf8');

/** The last migration that (re)defines `fn`, by name or by pg_get_functiondef rewrite. */
function latestDefiner(fn) {
    const hits = files.filter(f => {
        const sql = read(f);
        return sql.includes(`FUNCTION public.${fn}(`) || sql.includes(`'public.${fn}(`);
    });
    return hits.at(-1);
}

test('the migration history was read', () => {
    assert.ok(files.length > 500, `expected the migration history, found ${files.length} files`);
});

for (const [fn, gate] of [
    ['trivia_competitive_pvp_match_cutover', 'pvp_horses'],
    ['trivia_competitive_tournament_entrant_cutover', 'tournament_horses'],
]) {
    test(`${fn} mints before it reads the ${gate} reserve`, () => {
        const file = latestDefiner(fn);
        assert.ok(file, `no migration defines ${fn}`);
        const sql = read(file);
        const mint = sql.indexOf('trivia_treasury_mint_to_reserve_v1');
        const reserve = sql.indexOf(`release_required_v1(''${gate}'')`);
        assert.ok(mint > 0, `${file} defines ${fn} without minting first`);
        assert.ok(reserve > mint, `${file}: the Mint call must come before the ${gate} reserve check`);
    });
}

test('the Nightly horse reserve is stated at the 100-Diamond entry', () => {
    const file = latestDefiner('trivia_competitive_release_required_v1');
    const sql = read(file);
    assert.match(sql, /140 \* 100\)/, `${file} must state the horse reserve as 140 x 100`);
});

test('the Mint top-up keeps a reserve above the 1v1 gate', () => {
    const file = [...files].reverse().find(f => read(f).includes('FUNCTION public.trivia_treasury_mint_to_reserve_v1'));
    const lowWater = Number(read(file).match(/c_low_water constant bigint := (\d+)/)[1]);
    assert.ok(lowWater >= 250 * 100, `low water ${lowWater} must cover the 25,000 1v1 reserve`);
    assert.ok(lowWater >= 140 * 100, `low water ${lowWater} must cover a full Nightly horse fill`);
});
