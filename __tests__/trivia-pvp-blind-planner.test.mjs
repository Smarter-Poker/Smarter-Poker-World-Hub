import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const sql = readFileSync('supabase/migrations/20261217020411_trivia_pvp_blind_planner.sql', 'utf8');
const body = (name) => {
    const start = sql.indexOf('FUNCTION public.' + name + '(');
    assert.ok(start >= 0);
    const end = sql.indexOf(name === 'trivia_pvp__blind_choice' ? '$choice$;' : '$function$;', start);
    assert.ok(end > start);
    return sql.slice(start, end);
};

test('blind input is selected before either stake, without keys, hints or grade metadata', () => {
    const bind = body('trivia_pvp__bind_match');
    const position = bind.indexOf('v_plan := public.trivia_pvp__build_horse_plan');
    assert.ok(position > 0 && position < bind.indexOf('public.trivia_ledger_subsidy'));
    assert.ok(position < bind.indexOf('public.trivia_ledger_hold'));
    assert.match(bind, /'question', r.question, 'options', r.options/);
    assert.match(bind, /r.id = i.revision_id/);
    assert.doesNotMatch(bind, /correct_index|explanation|answer_key|fingerprint|content_hash|engine_metadata/i);
    assert.match(bind, /jsonb_array_length\(v_plan -> 'plan'\) IS DISTINCT FROM cardinality\(v_ids\)/);
});

test('the solver receives shuffled text only, uses independent fallback draws, and maps back to original order', () => {
    const choice = body('trivia_pvp__blind_choice');
    assert.match(choice, /jsonb_typeof\(opt\) <> 'string'/);
    assert.match(choice, /'shuffle:' .* p_position .* ord/);
    assert.match(choice, /jsonb_agg\(opt ORDER BY rank, idx\), array_agg\(idx ORDER BY rank, idx\)/);
    assert.match(choice, /public.trivia_pvp__blind_solve\(p_question, v_options\)/);
    assert.match(choice, /IF v_index IS NULL THEN[\s\S]*'unknown:' .*p_position\) \* v_n/);
    assert.match(choice, /RETURN v_order\[v_index \+ 1\]/);
    assert.doesNotMatch(choice, /stake|grade|correct|answer_key|trivia_question|session|user_id/i);
    assert.match(sql, /REVOKE ALL ON FUNCTION public.trivia_pvp__blind_choice[\s\S]*FROM PUBLIC, anon, authenticated, service_role/);
});

test('the committed choice, timing and insertion guard cannot be calibrated against stakes or outcomes', () => {
    const plan = body('trivia_pvp__build_horse_plan');
    const guard = body('trivia_pvp_horse_plan_calibrate_v1');
    const tier = body('trivia_pvp__horse_tier_model');
    assert.doesNotMatch([plan, guard, tier].join('\n'), /correct|accuracy|wrong_rank|stake_amount|skill_band|answer_key|'c'|trivia_question|winner_id/i);
    assert.match(plan, /v_item - ARRAY\['question_id','question','options','difficulty','category'\]/);
    assert.equal(plan.match(/v_choice :=/g).length, 1);
    assert.match(plan, /v_choice := public.trivia_pvp__blind_choice\(v_item ->> 'question', v_item -> 'options', v_key, v_i\)/);
    assert.match(plan, /'i', v_i, 'q', v_q, 'o', v_choice/);
    assert.match(plan, /v_finishes_at >= p_deadline - interval '5 seconds'/);
    assert.match(guard, /NEW.plan_hash IS DISTINCT FROM encode\(extensions.digest/);
    assert.doesNotMatch(guard, /NEW\.\w+\s*:=|trivia_pvp__build_horse_plan/);
    assert.match(sql, /tgfoid = 'public.trivia_pvp_horse_plan_calibrate_v1\(\)'::regprocedure/);
});
