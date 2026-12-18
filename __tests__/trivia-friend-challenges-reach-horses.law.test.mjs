// Ledger 186: a Trivia friend challenge can target any player, horses included,
// and nothing the challenger can see tells a horse from a person (CLAUDE.md 10.5:
// identical treatment, timing included). The database half is qualified on a real
// PostgreSQL replica (scripts/trivia/pvp-runback-replica/friend-horse.sql), which
// diffs the payloads of a person-target and a horse-target challenge at every
// state. This file pins the shipped migration, the API and the client.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { acceptanceBroadcasts, announceHorseAcceptances, answerDueHorseInvitations } from '../src/lib/trivia/friendChallengeAcceptance.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const migration = (suffix) => {
    const name = readdirSync(new URL('../supabase/migrations/', import.meta.url)).find((f) => f.endsWith(suffix));
    assert.ok(name, `migration *${suffix} exists`);
    return read('supabase/migrations/' + name);
};

test('the create path looks up every target the same way and draws a horse answer server-side', () => {
    const sql = migration('_trivia_friend_challenges_reach_horses.sql');
    let create = sql.slice(sql.indexOf('CREATE OR REPLACE FUNCTION public.trivia_friend_challenge_create_v1'));
    create = create.slice(0, create.indexOf('$function$;'));
    assert.doesNotMatch(create, /is_horse IS NOT TRUE/);
    assert.match(create, /PERFORM public\.trivia_friend_challenge__horse_draw\(v_row\.id, p_challenged_user_id, v_row\.created_at\)/);
    // The create payload has the same keys for every target.
    assert.doesNotMatch(create.slice(create.indexOf('RETURN jsonb_build_object(\n        \'success\', true')), /horse/i);
});

test('the answer is drawn like a person and acted on through the same bind', () => {
    const sql = migration('_trivia_friend_challenges_reach_horses.sql');
    assert.match(sql, /trivia_friend_challenge__horse_u01\(\) < 0\.85/, '15 % of invitations go unanswered');
    assert.match(sql, /6 \+ exp\(ln\(40\) \+ 0\.7 \* z\)/);
    assert.match(sql, /6 \+ exp\(ln\(720\) \+ 0\.9 \* z\)/);
    const answer = sql.slice(sql.indexOf('CREATE FUNCTION public.trivia_friend_challenge__horse_answer'));
    assert.match(answer, /trivia_pvp__bind_match\(v_match_id, 'human_horse', v_c\.challenger_id, v_a\.horse_id,/);
    assert.match(answer, /'tier', coalesce\(p\.skill_tier, 'Newcomer'\)/);
    assert.match(answer, /'secret_key_id', \(SELECT key_id FROM public\.trivia_pvp__active_secret\(\)\)/);
    assert.match(answer, /horse_concurrency_ceiling/);
    assert.match(answer, /coalesce\(p\.horse_status, 'available'\) = 'available'/);
    // Bound when the horse answered unless the challenger reads within a minute.
    assert.match(answer, /v_t - v_a\.answer_at <= interval '60 seconds'/);
    assert.match(answer, /make_interval\(secs => v_window - 300\)/);
    assert.match(sql, /PERFORM public\.trivia_friend_challenge_horse_answers_due_v1\(NULL, NULL, 25, true\)/, 'the hourly sweep is a reader');
    const announce = migration('_trivia_friend_challenge_horse_acceptance_is_announced.sql');
    assert.match(announce, /SET announced_at = clock_timestamp\(\)/);
    assert.match(announce, /a\.outcome = 'accepted' AND a\.announced_at IS NULL/);
    assert.match(announce, /FOR UPDATE OF a SKIP LOCKED/);
});

test('the horse answer is server-side only', () => {
    const table = migration('_trivia_friend_challenge_horse_answers.sql');
    assert.match(table, /ENABLE ROW LEVEL SECURITY/);
    assert.match(table, /REVOKE ALL ON public\.trivia_friend_challenge_horse_answers FROM PUBLIC, anon, authenticated/);
    assert.doesNotMatch(table, /CREATE POLICY/);
    const sql = migration('_trivia_friend_challenges_reach_horses.sql');
    assert.match(sql, /REVOKE ALL ON FUNCTION public\.trivia_friend_challenge_horse_answers_due_v1\(uuid, text, integer, boolean\) FROM PUBLIC, anon, authenticated/);
});

test('every API reader acts on a due answer first and returns nothing of it', () => {
    const api = read('pages/api/trivia/challenges.js');
    const before = (needle) => api.lastIndexOf('answerDueHorseInvitations(client', api.indexOf(needle));
    for (const rpc of ['trivia_friend_challenge_get_v1', 'trivia_friend_challenge_list_v1', 'trivia_friend_challenge_accept_v1']) {
        assert.ok(before(rpc) > 0, `${rpc} is preceded by the due answers`);
    }
    assert.match(api, /if \(action === 'create' \|\| action === 'rematch'\) \{\s*await answerDueHorseInvitations\(client, \{ challengerId: user\.id \}\);/);
    // The result of the due call is never part of a response.
    assert.doesNotMatch(api, /=\s*await answerDueHorseInvitations/);
    // Announced with the same accepted notification a person's acceptance sends.
    assert.match(api, /notifyAccepted: notifyTriviaChallengeAccepted,/);
    const cron = read('pages/api/cron/trivia-pool-guard.js');
    assert.ok(cron.indexOf('announceHorseAcceptances(supabase, {}') > cron.indexOf("rpc('trivia_expire_stale_sessions_v1'"),
        'the hourly cron announces what its sweep accepted');
    assert.match(cron, /notifyAccepted: notifyTriviaChallengeAccepted,/);
    // A rematch against a horse is a rematch.
    assert.doesNotMatch(api, /isHorseMatch|match_kind === 'human_horse'/);
});

test('a horse acceptance wakes and notifies the challenger exactly as a person acceptance does, once', async () => {
    const challengerId = '11111111-1111-4111-8111-111111111111';
    const matchId = '22222222-2222-4222-8222-222222222222';
    const challengerView = (entries) => entries.filter((e) => !e.channel.startsWith('trivia:pvp:user:') || e.channel.endsWith(challengerId));
    const person = acceptanceBroadcasts({ challengerId, accepterId: '33333333-3333-4333-8333-333333333333',
        matchId, challengeCode: 'ABCDEFGH', challengeId: 'c1', state: 'accepted' });
    const emitted = [];
    const notices = [];
    const calls = [];
    let claimed = false;
    const client = { rpc: async (name, args) => {
        calls.push(name);
        if (name === 'trivia_friend_challenge_horse_answers_due_v1') {
            assert.equal(args.p_notify, false);
            return { data: { success: true, bound: [{ challengeId: 'c1', challengeCode: 'ABCDEFGH', challengerId, matchId }] }, error: null };
        }
        if (name === 'trivia_friend_challenge_horse_acceptances_announce_v1') {
            // The database claim: the first reader gets it, every later one gets nothing.
            const items = claimed ? [] : [{ challengeId: 'c1', challengeCode: 'ABCDEFGH', challengerId, stakeAmount: 25, matchId }];
            claimed = true;
            return { data: { success: true, items }, error: null };
        }
        if (name === 'trivia_friend_challenge_get_v1') {
            return { data: { success: true, challenge: { challengedDisplayName: 'Iris Eisenberg' } }, error: null };
        }
        throw new Error('unexpected ' + name);
    } };
    const deps = { emit: async (e) => emitted.push(...e), notifyAccepted: async (_c, n) => notices.push(n) };
    assert.equal(await answerDueHorseInvitations(client, { challengerId }, deps), 1);
    assert.equal(await answerDueHorseInvitations(client, { challengerId }, deps), 0, 'a second poll announces nothing');
    assert.deepEqual(challengerView(emitted), challengerView(person));
    assert.deepEqual(notices, [{ challengerId, accepterName: 'Iris Eisenberg', stake: 25, code: 'ABCDEFGH', matchId, challengeId: 'c1' }]);
    assert.ok(!JSON.stringify([emitted, notices]).match(/horse/i), 'no signal or notice names a horse');
    // The cron announces with no scope, after its sweep.
    claimed = false;
    assert.equal(await announceHorseAcceptances(client, {}, deps), 1);
});

test('a failed due call never blocks the read it precedes', async () => {
    const client = { rpc: async () => ({ data: null, error: new Error('down') }) };
    let reported = 0;
    assert.equal(await answerDueHorseInvitations(client, { challengeCode: 'ABCDEFGH' }, { report: () => { reported += 1; } }), 0);
    assert.equal(reported, 2, 'both the answer and the announcement failures are reported');
    assert.equal(await answerDueHorseInvitations(client, {}), 0, 'nothing to read, nothing called');
});

test('the client drafts the same rematch for every opponent and watches every open challenge alike', () => {
    const exp = read('src/components/trivia/pvp/PvpCompetitiveExperience.jsx');
    assert.match(exp, /const openEntry = Boolean\(target\.higherStake\);/);
    const panel = read('src/components/trivia/FriendChallengePanel.jsx');
    assert.match(panel, /const hasOpenOwnChallenge = myChallenges\.some\(\(item\) => item\?\.isOwner && item\?\.status === 'open'\);/);
    assert.match(panel, /computeJitteredPollDelay\(OPEN_CHALLENGE_POLL_MS\)/);
    assert.doesNotMatch(panel, /isHorse|is_horse/);
});

test('the replica qualification runs the parity case in CI', () => {
    const run = read('scripts/trivia/pvp-runback-replica/run.sh');
    assert.match(run, /friend-horse-fixture\.sql/);
    assert.match(run, /friend-horse\.sql/);
    const cases = read('scripts/trivia/pvp-runback-replica/friend-horse.sql');
    for (const what of ["'open'", "'accepted'", "'unanswered and open'", "'expired'"]) {
        assert.ok(cases.includes(`fc_same(`) && cases.includes(what), `parity at ${what}`);
    }
    assert.match(cases, /no acceptance before the drawn instant/);
    assert.match(cases, /an unavailable horse never accepts/);
    assert.match(cases, /settled on the answers/);
});
