// Nightly backup email reminder (database side) and the Trivia section of the
// daily operations email (2026-12-06).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { triviaRows } from '../src/lib/dailyDigest/render.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const email = read('supabase/migrations/20261206211732_trivia_nightly_email_backup_reminder.sql');
const digestSql = read('supabase/migrations/20261206212246_trivia_daily_digest_report.sql');
const assemble = read('src/lib/dailyDigest/assemble.mjs');
const render = read('src/lib/dailyDigest/render.mjs');

test('the email claim reaches only real inboxes of entrants with no device alerts, once', () => {
    assert.match(email, /AND e\.participant_kind = 'human'/);
    assert.match(email, /NOT LIKE '%smarter\.poker'/);
    assert.match(email, /s\.user_id = e\.participant_id AND s\.is_active = true/);
    assert.match(email, /p\.unsubscribed_at IS NOT NULL/);
    assert.match(email, /PRIMARY KEY \(tournament_id, user_id\)/);
    assert.match(email, /ON CONFLICT \(tournament_id, user_id\) DO NOTHING/);
    assert.match(email, /REVOKE ALL ON TABLE public\.trivia_nightly_email_reminders FROM PUBLIC, anon, authenticated, service_role;/);
});

test('both migrations are recorded as installed', () => {
    const history = JSON.parse(read('supabase/history/installed-after-baseline.json'));
    for (const [v, n] of [['20261206211732', 'trivia_nightly_email_backup_reminder'], ['20261206212246', 'trivia_daily_digest_report'], ['20261206212935', 'trivia_daily_digest_report_question_reports']]) {
        const entry = history.files.find((f) => f.installedVersion === v);
        assert.ok(entry, v);
        assert.equal(entry.installedName, n);
    }
});

test('the digest loads the Trivia report and renders it in the web and plain text email', () => {
    assert.match(assemble, /rpcWithRetry\(sb, 'fn_sp_digest_trivia', \{ p_day: day \}, retry\)/);
    assert.match(assemble, /if \(digest\) digest\.trivia = trivia;/);
    assert.equal((render.match(/\[\.\.\.triviaRows\(digest\), \.\.\.spinsSpendRows\(digest/g) || []).length, 2);
    assert.match(digestSql, /REVOKE ALL ON FUNCTION public\.fn_sp_digest_trivia\(date\) FROM PUBLIC, anon, authenticated;/);
});

test('the Trivia card names every real player and every no-show outcome', () => {
    const [[title, rows]] = triviaRows({ trivia: {
        nightly: { state: 'settled', horses: 251, real_players: 1, total_rounds: 8, rounds_played: 8, entry_fee: 100, champion_kind: 'horse', diamonds_paid_out: 23040, paid_to_real_players: 0 },
        real_players: [{ name: 'KingFish', payout: 0, funding: 'player_wallet', no_show: false, entry_fee: 100, final_rank: 120, out_in_round: 2 }],
        no_shows: [{ name: 'Late Player', cause: 'system', action: 'refunded', amount: 100 }],
        reminders: { push_sent: 3, push_no_device: 2, emails_sent: 2, emails_failed: 0 },
        pvp: { matches: 1, completed: 1, stakes_total: 10 }, treasury: 100038, reports_today: 2, open_reports: 3 } });
    assert.equal(title, 'Trivia');
    const labels = rows.map((r) => r[0]);
    assert.ok(labels.includes('Player: KingFish'));
    assert.ok(labels.includes('No-Show: Late Player'));
    assert.deepEqual(rows.find((r) => r[0] === 'Reminders').slice(0, 2), ['Reminders', '3 Device Pushes, 2 Emails']);
    assert.deepEqual(rows.find((r) => r[0] === 'Questions Reported').slice(0, 2), ['Questions Reported', '2 Today, 3 Awaiting Review']);
    assert.deepEqual(triviaRows({ trivia: { error: 'x' } })[0][1][0][0], 'Report Unavailable');
    assert.deepEqual(triviaRows({}), []);
});

// 2026-12-06 audit: a cancelled or unsettled Nightly has no champion; the
// digest must not call a missing champion a horse.
test('the digest names a champion only when there is one', () => {
    const render = readFileSync(new URL('../src/lib/dailyDigest/render.mjs', import.meta.url), 'utf8');
    assert.match(render, /n\.champion_kind === 'human' \? 'champion was a real player' : n\.champion_kind === 'horse' \? 'champion was a horse' : 'no champion'/);
    assert.doesNotMatch(render, /champion was a \$\{n\.champion_kind === 'human' \? 'real player' : 'horse'\}/);
});

test('the digest names a seat-ticket entry and unfinished emails for what they are', () => {
    const digest = {
        trivia: {
            day: '2026-12-07',
            nightly: { name: 'N', state: 'settled', entrants: 256, real_players: 2, horses: 254, diamonds_paid_out: 100, paid_to_real_players: 0, champion_kind: null, rounds_played: 8, total_rounds: 8, entry_fee: 100 },
            real_players: [
                { name: 'A', funding: 'promo_treasury', seat_ticket: true, entry_fee: 100, final_rank: 9, payout: 0, out_in_round: 2, rounds_played: 1, no_show: false },
                { name: 'B', funding: 'promo_treasury', seat_ticket: false, entry_fee: 100, final_rank: 20, payout: 0, out_in_round: 1, rounds_played: 0, no_show: false },
            ],
            reminders: { push_sent: 0, push_no_device: 2, push_other: 0, emails_sent: 0, emails_failed: 0, emails_pending: 1 },
            no_shows: [], pvp: { matches: 0, completed: 0, stakes_total: 0 }, treasury: 1, open_reports: 0, reports_today: 0,
        },
    };
    const text = JSON.stringify(triviaRows(digest));
    assert.match(text, /Daily seat ticket entry/);
    assert.match(text, /free first entry/);
    assert.match(text, /1 emails never finished/);
    assert.match(text, /no champion/);
});
