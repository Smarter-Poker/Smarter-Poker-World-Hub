import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// 2026-12-17: every PvP horse answered from the blind solver, which handles
// 61% of questions and is right on all of them, so every horse played at
// about 73% whatever its tier, and selection ignored the player. These laws
// keep the horse blind, keep its strength a fixed trait of the horse, and keep
// pairing by strength on the one scale both seats share.
const sql = readFileSync('supabase/migrations/20261217161152_trivia_pvp_horse_knowledge_levels_and_strength_matching.sql', 'utf8');
const body = (name) => {
    const start = sql.indexOf('FUNCTION public.' + name + '(');
    assert.ok(start >= 0, name);
    return sql.slice(start, sql.indexOf('$function$;', start));
};

test('a horse knows a fixed share of questions by tier and guesses the rest blind', () => {
    const tier = body('trivia_pvp__horse_tier_model');
    for (const [name, knowledge] of [['Newcomer', '0.10'], ['Regular', '0.25'], ['Intermediate', '0.42'], ['Grinder', '0.63'], ['Shark', '0.85']]) {
        assert.match(tier, new RegExp(`\\('${name}', \\d+, ${knowledge.replace('.', '\\.')}\\)`));
    }
    assert.match(tier, /'version', 'pvp-blind\/2'/);
    const plan = body('trivia_pvp__build_horse_plan');
    assert.equal(plan.match(/v_choice :=/g).length, 1);
    assert.match(plan, /trivia_pvp__u01\(v_key, 'know:' \|\| v_i\) < v_knowledge/);
    assert.match(plan, /THEN public\.trivia_pvp__blind_choice\(v_item ->> 'question', v_item -> 'options', v_key, v_i\)/);
    assert.match(plan, /trivia_pvp__u01\(v_key, 'guess:' \|\| v_i\) \* v_n_options/);
    assert.doesNotMatch(plan, /correct|answer_key|stake_amount|skill_band|winner_id|trivia_question|accuracy/i);
    assert.match(body('trivia_pvp_horse_plan_calibrate_v1'), /IS DISTINCT FROM 'pvp-blind\/2'/);
});

test('selection pairs by strength, never by fixed tier weights', () => {
    const select = body('trivia_pvp__select_horse');
    assert.doesNotMatch(select, /horse_tier_weights/);
    assert.match(select, /SELECT r\.elo FROM public\.trivia_pvp_ratings AS r WHERE r\.user_id = p_human_id\), 1200/);
    assert.match(select, /ORDER BY floor\(abs\(public\.trivia_pvp__horse_strength_estimate\(p\.id, p\.skill_tier\) - v_target\) \/ 50\.0\)/);
    const estimate = body('trivia_pvp__horse_strength_estimate');
    assert.match(estimate, /COALESCE\(v_r\.games_played, 0\) >= 10 THEN\s+RETURN v_r\.elo/);
    assert.match(sql, /REVOKE ALL ON FUNCTION public\.trivia_pvp__horse_strength_estimate\(uuid, text\) FROM PUBLIC, anon, authenticated, service_role/);
    // Cooldown, repeat window and seat rules are untouched.
    assert.match(select, /horse_cooldown_seconds/);
    assert.match(select, /horse_repeat_window_seconds/);
    assert.match(select, /trivia_pvp_active_seats/);
});

test('the PvP Elo leaderboard names a player by the same screen name as the match', () => {
    const board = readFileSync('supabase/migrations/20261217170407_trivia_pvp_leaderboard_shows_the_screen_name.sql', 'utf8');
    const rivalries = readFileSync('supabase/migrations/20261216235200_trivia_pvp_settled_rivalries.sql', 'utf8');
    const screenName = "COALESCE(NULLIF(btrim(p.display_name), ''), NULLIF(btrim(p.username), ''), 'Player')";
    assert.ok(board.includes(screenName + ' AS display_name'));
    assert.ok(!board.includes("COALESCE(NULLIF(btrim(p.username), ''), NULLIF(btrim(p.display_name), '')"));
    assert.ok(rivalries.includes(screenName));
    assert.match(board, /p_include_horses boolean DEFAULT true/);
});
