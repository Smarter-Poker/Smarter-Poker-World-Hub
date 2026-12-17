/**
 * A wagered match is decided by the answers both seats gave, never by who was
 * still watching (ledger rows 175 and 176, 2026-12-17).
 *
 * The behaviour is proven on a real PostgreSQL by
 * scripts/trivia/pvp-runback-replica/abandoned.sql, which CI runs. These checks
 * keep that proof wired in and keep later migrations from undoing the fix.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const migrations = readdirSync(new URL('../supabase/migrations/', import.meta.url))
    .filter((name) => /^\d{14}_.*\.sql$/.test(name)).sort();

/** The newest body of a function in the migration history, without comments. */
function latest(name) {
    const pattern = new RegExp(`CREATE (?:OR REPLACE )?FUNCTION public\\.${name}\\(`);
    for (const file of [...migrations].reverse()) {
        const sql = read(`supabase/migrations/${file}`);
        const start = sql.search(pattern);
        if (start < 0) continue;
        const rest = sql.slice(start);
        const tag = rest.match(/\bAS (\$[a-zA-Z_]*\$)/)[1];
        const open = rest.indexOf(tag) + tag.length;
        return rest.slice(open, rest.indexOf(tag, open)).replace(/--.*$/gm, '');
    }
    throw new Error(`no migration defines ${name}`);
}

test('a committed answer is recorded as of its own instant, for a committed seat only', () => {
    const body = latest('trivia_session_answer_base_v3');
    assert.match(body, /IF v_now > s\.expires_at AND s\.mode = 'pvp' THEN[\s\S]*trivia_pvp_horse_plans p ON p\.match_id = l\.match_id AND p\.session_id = l\.session_id/);
    assert.match(body, /v_now := coalesce\(v_planned, v_now\)/);
    const exception = body.indexOf('coalesce(v_planned, v_now)');
    const refusal = body.indexOf("IF v_now > s.expires_at THEN RETURN");
    assert.ok(exception > 0 && refusal > exception, 'every other late answer is still refused');
});

test('the stale session sweep settles an overdue match through the match engine', () => {
    const body = latest('trivia_expire_stale_sessions_v1');
    const advance = body.indexOf('public.trivia_pvp__advance_match(v_match, NULL)');
    assert.ok(advance > 0 && advance < body.indexOf('trivia_p3_expire_session'));
    assert.match(body, /NOT EXISTS \(SELECT 1 FROM public\.trivia_pvp_session_links l[\s\S]*m\.status IN \('pending', 'active', 'settling'\)/);
    assert.match(read('pages/api/cron/trivia-pool-guard.js'), /rpc\('trivia_expire_stale_sessions_v1'/);
});

test('the PostgreSQL proof runs against the installed migration in CI', () => {
    const run = read('scripts/trivia/pvp-runback-replica/run.sh');
    assert.match(run, /trivia_pvp_abandoned_match_settles_on_the_answers\.sql/);
    assert.match(run, /-f "\$suite\/abandoned\.sql"/);
    const proof = read('scripts/trivia/pvp-runback-replica/abandoned.sql');
    for (const name of ['leaving early never buys a forfeit', 'late player answer', 'one settlement per match']) {
        assert.ok(proof.includes(name), name);
    }
    assert.match(read('.github/workflows/build-safety-gate.yml'), /pvp-runback-replica\/run\.sh/);
});
