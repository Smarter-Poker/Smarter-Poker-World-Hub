/**
 * Live Correct / Wrong on Nightly Tournament answers (owner direction 2026-12-02).
 * The player learns right or wrong for their own recorded answer and nothing
 * else; the answer key, explanation and opponent data stay behind the reveal.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { FORBIDDEN_DTO_KEYS, findForbiddenKeys, projectNightlyDto } from '../src/lib/trivia/nightlyTournamentPolicy.mjs';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const VERDICT_SQL = read('supabase/migrations/20261203043738_trivia_tournament_live_verdict.sql');
const NAME_SQL = read('supabase/migrations/20261203043740_trivia_nightly_name_carries_ct.sql');

test('the answer acknowledgement forwards a strict boolean verdict and nothing more', () => {
    const ack = projectNightlyDto('play', {
        success: true, recorded: true, duplicate: false, position: 3, sequence: 3,
        storedDisplayIndex: 1, outcome: 'recorded', wasCorrect: true, seat_finished: false, matchup_resolved: false,
    });
    assert.equal(ack.wasCorrect, true);
    assert.equal(ack.outcome, 'recorded');
    assert.deepEqual(findForbiddenKeys(ack), []);
    assert.equal(projectNightlyDto('play', { success: true, recorded: true, outcome: 'recorded', wasCorrect: false }).wasCorrect, false);
    for (const bad of ['true', 1, null, { v: true }]) {
        assert.equal('wasCorrect' in projectNightlyDto('play', { success: true, recorded: true, wasCorrect: bad }), false);
    }
    // Not an answer acknowledgement: no verdict passes.
    assert.equal('wasCorrect' in projectNightlyDto('play', { success: true, wasCorrect: true }), false);
});

test('a full grade result is still never forwarded', () => {
    const grade = projectNightlyDto('play', {
        success: true, recorded: true, outcome: 'correct', wasCorrect: true, correctDisplayIndex: 2,
        explanation: 'The Revealed Answer', correct: 10, score: 2000,
        per_question: [{ position: 1, outcome: 'correct', correct: true, display_index: 2 }],
    });
    assert.deepEqual(grade, { success: true, recorded: true });
    for (const key of ['correct_index', 'correctIndex', 'chosen_original_index', 'planned_correct']) {
        assert.ok(FORBIDDEN_DTO_KEYS.includes(key));
    }
});

test('the migration widens exactly one thing, for the tournament roster only', () => {
    assert.match(VERDICT_SQL, /CREATE TABLE public\.trivia_roster_live_verdict/);
    assert.match(VERDICT_SQL, /VALUES \('tournament\.nightly\/roster@1', true,/);
    assert.doesNotMatch(VERDICT_SQL, /VALUES \('pvp\./, 'head-to-head stays hidden until its scope closes');
    assert.match(VERDICT_SQL, /REVOKE ALL ON TABLE public\.trivia_roster_live_verdict FROM PUBLIC, anon, authenticated, service_role;/);
    assert.match(VERDICT_SQL, /v_live := NOT v_reveal AND EXISTS/);
    assert.match(VERDICT_SQL, /IF v_live AND p_display_index >= 0 THEN/, 'a skip carries no verdict');
    // The patch asserts its anchors and its result instead of overwriting a moved function.
    assert.match(VERDICT_SQL, /anchor not found exactly once/);
    assert.match(VERDICT_SQL, /the answer key must still be emitted only under the full reveal/);
    assert.match(VERDICT_SQL, /PvP must stay hidden until scope close/);
    // The live-verdict branches build an object with the single key wasCorrect.
    const liveObjects = [...VERDICT_SQL.matchAll(/IF v_live[^\n]*\\n'\s*\|\| E'\s*v_res := v_res \|\| jsonb_build_object\(([^)]*)\)/g)].map(m => m[1]);
    assert.equal(liveObjects.length, 2);
    for (const body of liveObjects) assert.match(body, /^''wasCorrect'', [a-z_.(), ]+$/);
});

test('new nightly instances are named with 8 PM CT, and the copy matches the behaviour', () => {
    assert.match(NAME_SQL, /'''Tonight At 8 PM CT - Trivia Nightly '''/);
    assert.match(NAME_SQL, /name anchor not found exactly once/);
    const sections = read('src/components/trivia/tournaments/TournamentSections.jsx');
    assert.match(sections, /Tells You Right Or Wrong\. The Correct Answer Stays Hidden Until The Round Closes\./);
    assert.doesNotMatch(sections, /Verdicts Stay Hidden Until The Round Closes/);
});
