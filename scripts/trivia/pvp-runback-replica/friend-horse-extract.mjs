// The shipped friend-challenge functions, read from their owning migrations,
// for the friend-challenge-to-a-horse qualification (ledger 187).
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
extract('20261001011044_trivia_p5_pvp_engine.sql', ['trivia_pvp__end_ticket']);
extract('20261124142600_trivia_friend_challenges_reminders_seasons.sql', ['trivia_friend_challenge_list_v1', 'trivia_friend_challenge_cancel_v1']);
extract('20261124200800_trivia_elo_matchmaking_and_friend_duels.sql', [
    'trivia_friend_challenge_create_v1', 'trivia_friend_challenge_get_v1', 'trivia_friend_challenge_accept_v1',
]);
