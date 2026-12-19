// Daily Trivia earns a Nightly seat (2026-12-06).
// - A Daily score of 8+ out of 10 issues one Nightly Seat Ticket (7 days, one
//   unused per account), from the hourly trivia-pool-guard.
// - The admit path spends the ticket through one balanced treasury subsidy
//   journal when the entry is not already the free first Nightly.
// - The lobby data carries viewer.seatTicket and every entry surface says Free.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registrationAction, viewerEntersFree } from '../src/components/trivia/tournaments/tournamentModel.mjs';
import { nightlyBannerContent } from '../src/components/trivia/nightlyBannerContent.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const MIGRATION = 'supabase/migrations/20261206214455_trivia_daily_earns_nightly_seat.sql';
const sql = read(MIGRATION);
const guard = read('pages/api/cron/trivia-pool-guard.js');
const policy = read('src/lib/trivia/nightlyTournamentPolicy.mjs');

test('the migration is recorded as installed', () => {
    const history = JSON.parse(read('supabase/history/installed-after-baseline.json'));
    const entry = history.files.find((f) => f.path === MIGRATION);
    assert.ok(entry);
    assert.equal(entry.installedName, 'trivia_daily_earns_nightly_seat');
    assert.equal(entry.installedVersion, '20261206214455');
});

test('a ticket needs 8 or more correct in a Daily and one unused ticket at a time', () => {
    assert.match(sql, /s\.mode = 'daily'/);
    assert.match(sql, /s\.correct_count >= 8/);
    assert.match(sql, /UNIQUE \(user_id, earned_day\)/);
    assert.match(sql, /v_to \+ interval '7 days'/);
    assert.match(sql, /ON CONFLICT \(user_id, earned_day\) DO NOTHING/);
});

test('the admit path locks, funds through the ledger and spends the ticket once', () => {
    assert.match(sql, /FOR UPDATE SKIP LOCKED/);
    assert.match(sql, /trivia_ledger_nightly_seat_ticket_entry\(v_ref, t\.id, p_participant_id, v_fee\)/);
    assert.match(sql, /SET used_tournament_id = t\.id, used_at = pg_catalog\.now\(\)/);
    assert.match(sql, /COALESCE\(v_fee, 0\) > 0/);
    assert.match(sql, /'account', 'treasury:trivia', 'amount', -p_amount/);
    assert.match(sql, /'account', s\.escrow_account_code, 'amount', p_amount/);
    assert.match(sql, /REVOKE ALL ON TABLE public\.trivia_nightly_seat_tickets FROM PUBLIC, anon, authenticated, service_role/);
});

test('the lobby data and policy carry seatTicket', () => {
    assert.match(sql, /'seatTicket', \(e\.id IS NULL/);
    assert.match(policy, /'freeEntry', 'firstNightlyFree', 'seatTicket'[,\]]/);
});

test('a ticket holder sees a free entry everywhere', () => {
    const now = Date.parse('2026-12-06T22:00:00Z');
    const tournament = {
        tournamentId: 't1', scheduleKind: 'public_nightly', state: 'registration', entryFee: 100,
        startsAt: '2026-12-07T02:00:00Z', registrationOpensAt: '2026-12-06T00:00:00Z',
        registrationClosesAt: '2026-12-07T02:00:00Z', officialTimezone: 'America/Chicago',
        localStartTime: '20:00', bracketCapacity: 256, humanSeatsRemaining: 200,
        viewer: { entered: false, firstNightlyFree: false, seatTicket: true },
    };
    assert.equal(viewerEntersFree(tournament), true);
    const action = registrationAction(tournament, null, now);
    if (action?.kind === 'enter') {
        assert.equal(action.free, true);
        assert.match(action.label, /^Enter Free/);
    }
    const banner = nightlyBannerContent(tournament, now);
    assert.match(String(banner?.label || ''), /Your Daily Seat Is Free/);
    assert.equal(viewerEntersFree({ viewer: { seatTicket: false } }), false);
});

test('the hourly pool guard issues tickets for today and yesterday and never throws', () => {
    assert.match(guard, /const seatTickets = await runDailySeatTicketIssue\(supabase\);/);
    assert.match(guard, /for \(const day of \[yesterday, today\]\)/);
    assert.match(guard, /supabase\.rpc\('trivia_nightly_seat_ticket_issue_v1', \{ p_day: day \}\)/);
    assert.match(guard, /timeZone: 'America\/Chicago'/);
    assert.match(guard, /seatTickets,\n\s+healthy,/);
    assert.match(guard, /if \(seatTickets\.error\) actions\.push/);
});

// 2026-12-06 audit: every surface that offers a free first entry also names a
// Daily seat ticket, and none of them reuses the first-free wording for it.
test('the seat ticket reads as a Daily seat on every entry surface', () => {
    const now = Date.parse('2026-12-06T22:00:00Z');
    const event = {
        tournamentId: 't1', scheduleKind: 'public_nightly', state: 'registration', entryFee: 100,
        startsAt: '2026-12-07T02:00:00Z', viewer: { entered: false, firstNightlyFree: false, seatTicket: true },
    };
    const banner = nightlyBannerContent(event, now);
    assert.match(String(banner?.ctaLabel || ''), /^Enter Free/);
    assert.match(read('src/components/trivia/tournaments/TournamentSections.jsx'), /action\?\.seatTicket\s*\?\s*'Your Daily Score Earned You A Free Seat\./);
    assert.match(read('src/components/trivia/daily/NightlyInviteCard.jsx'), /invite\?\.seatTicket \? <p className="tc-ink--green" data-testid="daily-nightly-seat">Your Daily Seat Is Free<\/p>/);
});

test('the backup email honours every stored opt-out and releases unattempted claims', () => {
    const fix = read('supabase/migrations/20261207011004_trivia_nightly_email_reminder_respects_optouts_and_releases.sql');
    assert.match(fix, /n\.email_enabled IS FALSE OR n\.mute_all IS TRUE OR n\.tournament_alerts IS FALSE/);
    assert.match(fix, /un\.tournament_reminders IS FALSE/);
    assert.match(fix, /IF p_status = 'released' THEN[\s\S]*?DELETE FROM public\.trivia_nightly_email_reminders[\s\S]*?status = 'claimed'/);
});

test('a qualifying Daily submit issues its ticket at once, and can never break the submit', () => {
    const fix = read('supabase/migrations/20261207023846_trivia_daily_seat_ticket_issues_at_submit.sql');
    assert.match(fix, /WHEN \(NEW\.mode = 'daily' AND NEW\.submitted_at IS NOT NULL AND NEW\.correct_count >= 8\)/);
    assert.match(fix, /EXCEPTION WHEN OTHERS THEN\s+RAISE WARNING/);
    assert.match(fix, /to_regprocedure\('public\.trivia_nightly_seat_ticket_on_daily_submit\(\)'\) IS NOT NULL THEN\s+RAISE EXCEPTION/);
    assert.match(guard, /runDailySeatTicketIssue\(supabase\)/, 'the hourly backstop stays');
});
