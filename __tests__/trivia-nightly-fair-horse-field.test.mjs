// Nightly Trivia: the horse field answers about as well as real players, so a
// typical first-time player has a fair Round 1.
//
// 2026-12-06 (production read): since the 100-Diamond Nightly began, 6 of 7
// real-player entries ended in Round 1. Horses answered 54.2% right in Round 1,
// real players 42.0%; across all Trivia, real players 31.1% and horses 58.3%.
// Band levels were 0.48 / 0.60 / 0.71 / 0.82 (field average 0.61). They are now
// 0.34 / 0.42 / 0.52 / 0.64 (field average 0.433), installed as
// 20261206204312_trivia_nightly_horse_field_matches_real_players.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const MIGRATION = 'supabase/migrations/20261206204312_trivia_nightly_horse_field_matches_real_players.sql';
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const sql = read(MIGRATION);

const MIX = { rookie: 0.30, club: 0.40, sharp: 0.22, elite: 0.08 };
const LEVELS = { rookie: 0.34, club: 0.42, sharp: 0.52, elite: 0.64 };

test('existing horses move to the new band levels, keeping band and offset', () => {
    assert.match(sql, /SET accuracy = round\(p\.accuracy - v\.old_level \+ v\.new_level, 3\)/);
    assert.match(sql, /\('rookie', 0\.48, 0\.34\), \('club', 0\.60, 0\.42\),\s*\('sharp', 0\.71, 0\.52\), \('elite', 0\.82, 0\.64\)/);
    assert.doesNotMatch(sql, /SET skill_band|median_response_ms\s*=/, 'band and speed never change');
});

test('new horses are created at the same levels', () => {
    const fn = sql.slice(sql.indexOf('CREATE OR REPLACE FUNCTION public.trivia_tournament_ensure_horse_personas()'));
    assert.match(fn, /CASE WHEN x\.u < 0\.30 THEN 0\.34 WHEN x\.u < 0\.70 THEN 0\.42 WHEN x\.u < 0\.92 THEN 0\.52 ELSE 0\.64 END AS base_acc/);
    assert.match(fn, /convert_to\('tournament-horse-persona\/1', 'UTF8'\)/, 'same key, so every horse keeps its band');
});

test('the field average sits level with real Nightly players', () => {
    const field = Object.keys(MIX).reduce((sum, band) => sum + MIX[band] * LEVELS[band], 0);
    assert.ok(field >= 0.42 && field <= 0.45, `field average ${field}`);
    assert.match(sql, /IF v_field NOT BETWEEN 0\.42 AND 0\.45 THEN/);
    assert.ok(LEVELS.elite - LEVELS.rookie >= 0.25, 'the field keeps a real spread, so late rounds stay hard');
});

test('the change applies to every entrant equally (horses are players)', () => {
    assert.doesNotMatch(sql, /participant_kind\s*=\s*'human'|is_horse\s+IS\s+(NOT\s+)?FALSE/i);
    assert.match(sql, /nothing pairs a human with a weaker opponent/);
});

test('the installed migration is recorded with its exact install version', () => {
    const history = JSON.parse(read('supabase/history/installed-after-baseline.json'));
    const entry = history.files.find((f) => f.path === MIGRATION);
    assert.ok(entry, 'history entry present');
    assert.equal(entry.installedVersion, '20261206204312');
    assert.equal(entry.installedName, 'trivia_nightly_horse_field_matches_real_players');
});
