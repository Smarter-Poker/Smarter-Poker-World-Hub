/**
 * A seat bound while its player was away is a no-contest if it never plays
 * (ledger 181, 2026-12-17). The seat whose own action bound the match keeps
 * the ordinary rule, and public matchmaking is unchanged.
 *
 * Proven on PostgreSQL by scripts/trivia/pvp-runback-replica/summoned.sql,
 * which CI runs against the installed migration.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const fix = readdirSync(new URL('../supabase/migrations/', import.meta.url))
    .filter((name) => name.endsWith('_trivia_pvp_summoned_seat_no_contest.sql'));
const sql = fix.length === 1 ? read(`supabase/migrations/${fix[0]}`) : '';

test('exactly one migration carries the rule and it pins the body before and after', () => {
    assert.equal(fix.length, 1);
    assert.match(sql, /IS DISTINCT FROM '6cbaa74cfa1a8e4627717ee062105e42'/);
    assert.match(sql, /IS DISTINCT FROM '6fe6a5e95925f70aeba3704e240291d6'/);
});

test('only the summoned seat is protected: the challenger, or the offerer of a human runback', () => {
    assert.match(sql, /SELECT c\.challenger_id AS summoned FROM public\.trivia_friend_challenges c WHERE c\.match_id = p_match_id/);
    assert.match(sql, /SELECT rb\.offered_by FROM public\.trivia_pvp_runbacks rb\\n'\s*\|\| E'\s*WHERE rb\.match_id = p_match_id AND v_m\.match_kind = ''human_human''/);
    assert.doesNotMatch(sql, /trivia_pvp_queue/, 'public matchmaking keeps the ordinary rule');
    assert.doesNotMatch(sql, /is_horse/, 'horses and people get the same rule');
});

test('a seat that opened or answered anything has played', () => {
    assert.match(sql, /AND \(a\.opened_at IS NOT NULL OR a\.answered_at IS NOT NULL\)\)\) THEN/);
    assert.match(sql, /v_kind := ''refund'';\\n'\s*\|\| E'    ELSIF v_s1\.finished AND v_s2\.finished THEN/);
});

test('the PostgreSQL proof runs in CI and covers both sides of the rule', () => {
    assert.match(read('scripts/trivia/pvp-runback-replica/run.sh'), /_trivia_pvp_summoned_seat_no_contest\.sql[\s\S]*-f "\$suite\/summoned\.sql"/);
    const proof = read('scripts/trivia/pvp-runback-replica/summoned.sql');
    for (const name of ['an absent offerer is not charged', 'both stakes go back',
        'confirming and sitting out still loses', 'an absent challenger is not charged']) {
        assert.ok(proof.includes(name), name);
    }
});
