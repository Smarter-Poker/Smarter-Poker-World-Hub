/**
 * CLAUDE.md 10.5: a horse is ranked on the solo boards like any other player,
 * and every player appears under the screen name shown in a match (ledger row 175,
 * 2026-12-17).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { buildDailyLeaderboardSnapshot, isExcludedLeaderboardProfile } from '../src/lib/trivia/dailyLeaderboardHelper.mjs';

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

test('the solo leaderboards rank a horse like any player and use the screen name', () => {
    for (const name of ['trivia_daily_leaderboard_v1', 'trivia_mode_leaderboard_v1']) {
        const body = latest(name);
        assert.doesNotMatch(body, /is_horse/, name);
        assert.match(body, /COALESCE\(NULLIF\(btrim\(p\.display_name\), ''\), NULLIF\(btrim\(p\.username\)/, name);
    }
    assert.equal(isExcludedLeaderboardProfile({ is_horse: true, username: 'tundraabernathy' }), false);
    assert.equal(isExcludedLeaderboardProfile({ status: 'deleted', username: 'x' }), true);
    const row = (id, score) => ({ id, user_id: id, score, correct_count: score, total_questions: 10, time_spent: 40 });
    const snapshot = buildDailyLeaderboardSnapshot([row('a', 6), row('b', 9)], new Map([
        ['a', { id: 'a', display_name: 'KingFish', username: 'kingfish' }],
        ['b', { id: 'b', display_name: 'Tundra Abernathy', username: 'tundraabernathy', is_horse: true }],
    ]));
    assert.deepEqual(snapshot.entries.map((entry) => entry.username), ['Tundra Abernathy', 'KingFish']);
    assert.doesNotMatch(read('src/lib/trivia/dailyLeaderboardHelper.mjs') + read('pages/api/trivia/leaderboard.js'), /is_horse/);
});
