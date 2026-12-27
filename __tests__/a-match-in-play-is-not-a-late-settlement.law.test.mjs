// LAW (2026-12-26, alert 464159): the Trivia ledger check calls a PvP settlement late against the moment it falls due,
// never against the moment the match started. A match has 30 minutes; the limit is five.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';

const DIR = new URL('../supabase/migrations/', import.meta.url);
const read = (file) => readFileSync(new URL(file, DIR), 'utf8');
const MIGRATION = read('20261226150500_a_match_in_play_is_not_a_late_settlement.sql');

test('a match still in play is due an hour after its deadline, a finished one when it finished', () => {
    const body = MIGRATION.slice(MIGRATION.indexOf('CREATE FUNCTION'), MIGRATION.indexOf('REVOKE ALL'));
    assert.match(body, /WHEN m\.completed_at IS NOT NULL THEN GREATEST\(m\.completed_at, p_locked_at\)/);
    assert.match(body, /COALESCE\(m\.deadline_at, p_locked_at\) \+ interval '1 hour'/);
    assert.match(body, /p_subject_type <> 'pvp_match' THEN p_locked_at/);
});

test('no later migration measures the limit from the start of a match again', () => {
    const later = readdirSync(DIR).filter((f) => f >= '20261226150500' && f.endsWith('.sql'));
    assert.ok(later.length >= 1, 'the migrations were read (this one is always among them)');
    for (const file of later) {
        const sql = read(file);
        if (!/FUNCTION public\.trivia_ledger_health_v1/.test(sql)) continue;
        assert.match(sql, /trivia_ledger_settlement_due_at\(/, `${file} must keep the due time`);
    }
});
