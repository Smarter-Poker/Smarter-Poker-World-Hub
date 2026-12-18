// Load real predecessor functions from the existing migrations so the
// production preflight pins run unchanged on the isolated PostgreSQL replica.
import { readFileSync } from 'node:fs';
function extract(migration, names) {
    const sql = readFileSync(new URL('../../../supabase/migrations/' + migration, import.meta.url), 'utf8');
    for (const name of names) {
        const start = sql.search(new RegExp('CREATE (?:OR REPLACE )?FUNCTION public\\.' + name + '\\('));
        if (start < 0) throw new Error('Missing ' + name);
        const rest = sql.slice(start);
        const tag = rest.match(/\bAS (\$[a-zA-Z_]*\$)/)?.[1];
        const end = rest.indexOf(tag + ';');
        if (!tag || end < 0) throw new Error('Missing body for ' + name);
        console.log(rest.slice(0, end + tag.length + 1));
    }
}
extract('20260930061357_trivia_p3_roster_session_engine.sql', [
    'trivia_session_view_v3', 'trivia_session_answer_v3', 'trivia_p3_result_receipt', 'trivia_session_submit_v3',
]);
extract('20261005182000_trivia_p8_solo_integrity.sql', ['trivia_p3_grade']);
extract('20261124142600_trivia_friend_challenges_reminders_seasons.sql', ['trivia_post_settlement_review_v1']);
extract('20261001011044_trivia_p5_pvp_engine.sql', ['trivia_pvp__bucket_lock', 'trivia_pvp__user_lock', 'trivia_pvp__bind_match', 'trivia_pvp__drive_match',
    'trivia_pvp__u01', 'trivia_pvp__normal', 'trivia_pvp__horse_category_strength',
    'trivia_pvp__horse_tier_model', 'trivia_pvp__build_horse_plan',
]);
extract('20261001011044_trivia_p5_pvp_engine.sql', ['trivia_pvp__settle_core']);
extract('20261125042800_trivia_forensic_fortress_hardening.sql', ['trivia_pvp__advance_match']);
extract('20260930061357_trivia_p3_roster_session_engine.sql', ['trivia_expire_stale_sessions_v1']);
extract('20260930061357_trivia_p3_roster_session_engine.sql', ['trivia_session_open_question_v3']);
extract('20261001200000_trivia_p6_nightly_tournament_engine.sql', ['trivia_tournament_seat_sync', 'trivia_tournament_resolve_matchup', 'trivia_tournament_drive_horse_seat']);
extract('20261208044000_trivia_nightly_start_batches_final_horse_fill.sql', ['trivia_tournament_scheduler_tick']);
console.log(`ALTER FUNCTION public.trivia_tournament_scheduler_tick(uuid, bigint, boolean, integer) SET statement_timeout = '18s';`);
extract('20261124142400_trivia_integrity_elo_horse_tiers.sql', ['trivia_pvp_horse_plan_calibrate_v1']);
extract('20261216235200_trivia_pvp_settled_rivalries.sql', ['trivia_pvp__settled_stats', 'trivia_pvp__dto']);
console.log(`
CREATE TRIGGER calibrate BEFORE INSERT ON trivia_pvp_horse_plans
    FOR EACH ROW EXECUTE FUNCTION trivia_pvp_horse_plan_calibrate_v1();
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
`);
