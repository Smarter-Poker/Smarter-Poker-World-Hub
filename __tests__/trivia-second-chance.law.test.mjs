/**
 * Second Chance (Best Early Exit), owner direction 2026-12-02.
 *
 * Laws:
 *  1. It installs OFF and decides nothing while off.
 *  2. It never touches the source event's settlement, pool, bracket, seats or
 *     entrants: it reads them only after the event is settled.
 *  3. The free entry is funded exactly like the first-Nightly grant (treasury
 *     subsidy into the target event's escrow) and is claimed in the same
 *     subtransaction as its journal, so it can never be spent twice.
 *  4. The 20:00 America/Chicago nightly creation path is untouched, and the
 *     scheduler can never be stopped by the award step.
 *  5. The page shows nothing while the switch is off and the viewer holds no
 *     award, and never says "Horse".
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

import { buildNightlyRpc, NIGHTLY_ACTIONS, projectNightlyDto } from '../src/lib/trivia/nightlyTournamentPolicy.mjs';
import { buildSecondChanceModel } from '../src/components/trivia/tournaments/secondChanceModel.mjs';
import { registrationAction, viewerEntersFree } from '../src/components/trivia/tournaments/tournamentModel.mjs';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
// Found by name: the file takes its installed version when it is installed.
const MIGRATION = `supabase/migrations/${readdirSync(new URL('../supabase/migrations/', import.meta.url))
    .find((name) => name.endsWith('_trivia_second_chance_best_early_exit.sql'))}`;
const SQL = read(MIGRATION);
const body = SQL.split(/^COMMIT;$/m)[0];
const T = '7f0c1d2e-3a4b-4c5d-8e6f-112233445566';
const U = '0a1b2c3d-4e5f-4a6b-9c7d-8e9fa0b1c2d3';

test('installs OFF, asserts OFF, and the award step returns at once while off', () => {
    assert.match(body, /VALUES \('second_chance', false, 'installed off; the owner decides enabling'\)\s+ON CONFLICT \(key\) DO NOTHING;/);
    assert.match(body, /IF public\.trivia_event_flag_enabled\('second_chance'\) THEN\s+RAISE EXCEPTION 'post-apply assertion failed: second_chance must install OFF'/);
    for (const fn of ['trivia_second_chance_decide_v1', 'trivia_second_chance_decide_recent_v1']) {
        const start = body.indexOf(`CREATE FUNCTION public.${fn}(`);
        assert.ok(start > 0, fn);
        const block = body.slice(start, body.indexOf('$function$;', start));
        assert.match(block, /IF NOT public\.trivia_event_flag_enabled\('second_chance'\) THEN\s+RETURN/, `${fn} checks the switch first`);
    }
    assert.doesNotMatch(body, /SELECT\s+public\.trivia_event_flag_set\(|PERFORM\s+public\.trivia_event_flag_set\(/, 'the migration never turns a switch on');
    assert.doesNotMatch(body, /UPDATE public\.trivia_event_flags\s+SET enabled = true/i);
});

test('the source event is read only, and only once it is settled', () => {
    const decide = body.slice(body.indexOf('CREATE FUNCTION public.trivia_second_chance_decide_v1('),
        body.indexOf('CREATE FUNCTION public.trivia_second_chance_decide_recent_v1('));
    assert.match(decide, /IF t\.lifecycle_state IS DISTINCT FROM 'settled' THEN/);
    // No write to any main-event table anywhere in the migration.
    for (const table of ['trivia_tournament_entrants', 'trivia_tournament_seats', 'trivia_tournament_matchups',
        'trivia_tournament_bracket_rounds', 'trivia_tournament_results', 'trivia_tournament_field_snapshots']) {
        assert.doesNotMatch(body, new RegExp(`(UPDATE|INSERT INTO|DELETE FROM)\\s+public\\.${table}\\b`), table);
    }
    // Candidates: every player out in round 1 or 2 of a public event, resolved, who played.
    assert.match(body, /t\.schedule_kind = 'public_nightly'\s+AND e\.eliminated_round IN \(1, 2\)\s+AND m\.status = 'resolved'/);
    assert.match(body, /AND s\.status = 'finished'\s+AND COALESCE\(s\.answered_count, 0\) > 0/);
    assert.match(body, /ORDER BY s\.correct_count DESC, s\.tiebreak_ms ASC NULLS LAST,\s+s\.finished_at ASC NULLS LAST, e\.seed_number ASC NULLS LAST, e\.id/);
    assert.match(body, /source_tournament_id\s+uuid\s+PRIMARY KEY/, 'one award per source event');
});

test('the free entry uses the first-Nightly subsidy shape and is claimed with its journal', () => {
    const ledger = body.slice(body.indexOf('CREATE FUNCTION public.trivia_ledger_second_chance_free_entry('),
        body.indexOf('-- 7. Admission'));
    for (const piece of [
        "'operation', 'subsidy'",
        "'funding_source', 'treasury'",
        "jsonb_build_object('account', 'treasury:trivia', 'amount', -p_amount",
        "jsonb_build_object('account', s.escrow_account_code, 'amount', p_amount",
        'PERFORM public.trivia_ledger_treasury_guard(p_amount);',
        'IF NOT public.trivia_second_chance_free_eligible_v1(p_beneficiary_id, p_tournament_id) THEN',
        "UPDATE public.trivia_settlements SET held_total = held_total + p_amount, subsidy_total = subsidy_total + p_amount WHERE id = s.id;",
    ]) assert.ok(ledger.includes(piece), piece);
    // Admission: anchored, asserted exactly once, never a blind overwrite.
    assert.match(body, /RAISE EXCEPTION 'trivia_tournament_admit has moved: anchor not found exactly once: %'/);
    assert.match(body, /c_hold constant text := E'            IF NOT v_free THEN\\n                v_res := public\.trivia_ledger_hold\(';/);
    // The award row is locked, claimed only while unredeemed, inside the same BEGIN block as the journal.
    assert.match(body, /FOR UPDATE SKIP LOCKED;/);
    assert.match(body, /WHERE source_tournament_id = v_second_chance AND redeemed_tournament_id IS NULL;/);
    assert.match(body, /trivia_second_chance_awards_one_per_entry\s+ON public\.trivia_second_chance_awards \(user_id, redeemed_tournament_id\)/);
    assert.match(body, /CHECK \(redeemed_tournament_id IS DISTINCT FROM source_tournament_id\)/);
    // Every funding path survives the patch.
    assert.match(body, /strpos\(v_admit, 'trivia_ledger_first_nightly_free_entry'\) = 0/);
    assert.match(body, /strpos\(v_admit, 'trivia_ledger_hold\('\) = 0/);
});

test('the 20:00 America/Chicago nightly creation path is untouched and scheduling cannot be stopped', () => {
    const reconcile = body.slice(body.indexOf('DO $reconcile$'), body.indexOf('$reconcile$;'));
    // Only the return anchor and a declaration are touched; the creation loop is not.
    assert.doesNotMatch(reconcile, /time '20:00'|time '13:00'|create_instance|generate_series/);
    assert.match(reconcile, /public\.trivia_second_chance_decide_recent_v1\(\);\\n'\s*\|\| E'    EXCEPTION WHEN OTHERS THEN\\n'/);
    assert.match(body, /strpos\(v_rec, 'time ''20:00'''\) = 0\s+OR strpos\(v_rec, '''nightly:'' \|\| c_tz'\) = 0/);
    // No pg_cron: trivia work runs through the fenced scheduler only.
    assert.doesNotMatch(SQL, /pg_cron|cron\.schedule\s*\(|CREATE EXTENSION[^;]*cron/i);
    // The row contract's 20:00 rule (installed with the second daily start) still stands, when that file is present.
    const installed = readdirSync(new URL('../supabase/migrations/', import.meta.url))
        .find((name) => name.startsWith('20261203041039_'));
    if (installed) {
        const rule = read(`supabase/migrations/${installed}`);
        assert.match(rule, /'public nightly instance must start at 20:00 America\/Chicago on its local date'/);
        assert.match(rule, /c_tz constant text := 'America\/Chicago';\s+c_time constant time := time '20:00';/);
    }
});

test('the page reads it through one bounded nightly action, user id never from the request', () => {
    assert.deepEqual(NIGHTLY_ACTIONS['second-chance'], { methods: ['GET'], auth: 'optional', limit: 'read' });
    const built = buildNightlyRpc('second-chance', { tournamentId: T, p_user_id: 'attacker' }, U);
    assert.deepEqual(built, { ok: true, rpc: 'trivia_tournament_second_chance_v1', args: { p_tournament_id: T, p_user_id: U } });
    assert.equal(buildNightlyRpc('second-chance', {}, U).error, 'invalid_tournament_id');
    const projected = projectNightlyDto('second-chance', {
        success: true, enabled: true, state: 'live', candidates: 3, secret: 'x',
        standing: [{ rank: 1, displayName: 'Ana', round: 1, correct: 8, user_id: U }],
        award: { decided: false },
        viewer: { inStanding: true, rank: 1, correct: 8, round: 1, freeEntryHeld: null, user_id: U },
    });
    assert.equal(JSON.stringify(projected).includes(U), false, 'no user ids reach the browser');
    assert.equal(projected.secret, undefined);
    assert.deepEqual(projected.standing, [{ rank: 1, displayName: 'Ana', round: 1, correct: 8 }]);
    assert.match(body, /GRANT EXECUTE ON FUNCTION public\.trivia_tournament_second_chance_v1\(uuid, uuid\) TO service_role;/);
    assert.match(body, /REVOKE ALL ON TABLE public\.trivia_second_chance_awards FROM PUBLIC, anon, authenticated, service_role;/);
});

test('switch off and no award: the panel renders nothing', () => {
    assert.equal(buildSecondChanceModel(null), null);
    assert.equal(buildSecondChanceModel({ success: true, enabled: false }), null);
    assert.equal(buildSecondChanceModel({ success: false, error: 'tournament_not_found' }), null);
});

test('a held award shows even with the switch off; standings and winner read the server', () => {
    const held = buildSecondChanceModel({
        success: true, enabled: false,
        viewer: { freeEntryHeld: { sourceTournamentId: T, sourceLocalDate: '2026-12-03', expiresAt: '2027-01-02T07:00:00Z' } },
    });
    assert.match(held.freeEntry.line, /^Free Entry Ready: Your Next Event Entry Is Free \(Second Chance, Dec 3, 2026\) Use By Jan 2, 2027\.$/);
    assert.deepEqual(held.rows, []);

    const pre = buildSecondChanceModel({ success: true, enabled: true, state: 'registration', candidates: 0, standing: [], award: { decided: false }, viewer: null });
    assert.equal(pre.note, 'Out In Round 1 Or 2? The Best Early Exit Wins A Free Event Entry.');

    const live = buildSecondChanceModel({
        success: true, enabled: true, state: 'live', candidates: 7,
        standing: [{ rank: 1, displayName: 'Ana', round: 1, correct: 8 }, { rank: 2, displayName: ' ', round: 2, correct: 7 }],
        award: { decided: false },
        viewer: { inStanding: true, rank: 2, correct: 7, round: 2, freeEntryHeld: null },
    });
    assert.deepEqual(live.rows.map((r) => [r.rank, r.name, r.detail, r.mine]),
        [['#1', 'Ana', '8 Correct, Round 1', false], ['#2', 'Player', '7 Correct, Round 2', true]]);
    assert.equal(live.viewerLine, 'You Are #2 Of 7 With 7 Correct.');

    const won = buildSecondChanceModel({ success: true, enabled: true, state: 'settled', candidates: 7, standing: [],
        award: { decided: true, winnerName: 'Ana', correct: 8, candidates: 7, viewerWon: true }, viewer: null });
    assert.equal(won.winnerLine, 'You Won The Second Chance. Your Next Event Entry Is Free.');
    assert.equal(won.note, null);
    for (const m of [held, pre, live, won]) assert.doesNotMatch(JSON.stringify(m), /horse/i);
});

test('the panel sits inside My Run through one slot and its styles follow the palette law', () => {
    const page = read('pages/hub/trivia/tournaments.js');
    const sections = read('src/components/trivia/tournaments/TournamentSections.jsx');
    const panel = read('src/components/trivia/tournaments/SecondChancePanel.jsx');
    assert.match(page, /secondChance=\{tournament\?\.secondChanceOn === true \|\| tournament\?\.viewer\?\.secondChance === true \? \(\s+<SecondChancePanel/);
    assert.match(sections, /secondChance = null,\n\}\) \{/);
    assert.match(sections, /\{secondChance\}\n        <\/section>/);
    assert.match(panel, /if \(!model\) return null;/);
    assert.doesNotMatch(panel, /\bHorses?\b/);
    const css = read('src/styles/worlds/trivia-console-tournaments.css');
    const block = css.slice(css.indexOf('.trivia-tournaments-page .tt-second-chance {'));
    assert.doesNotMatch(block, /gradient|border-radius|backdrop-filter|position:\s*sticky|:hover/);
});

test('horses rank and win on the same rule, and their award is spent once', () => {
    const start = body.indexOf('CREATE FUNCTION public.trivia_second_chance_candidates_v1(');
    const candidates = body.slice(start, body.indexOf('$function$;', start));
    assert.doesNotMatch(candidates, /is_horse|participant_kind/, 'no player is left out, and the list cannot tell a viewer who is a horse');
    assert.match(body, /IF p_kind = ''horse'' AND t\.schedule_kind = ''public_nightly'' THEN/);
});

test('only events played with the switch on are decided, and a cancelled event gives the award back', () => {
    assert.match(body, /t\.start_time >= \(SELECT f\.updated_at FROM public\.trivia_event_flags f WHERE f\.key = 'second_chance'\)/);
    assert.match(body, /e\.participant_id = a\.user_id\s+AND e\.entry_state = 'refunded';/);
    assert.match(body, /''returned'', public\.trivia_second_chance_return_refunded_v1\(\)/);
});

test('each replaced function is pinned to its installed body', () => {
    for (const name of ['trivia_tournament_admit', 'trivia_tournament_reconcile_schedule', 'trivia_tournament_instance_dto', 'trivia_tournament_receipt_v1']) {
        assert.match(body, new RegExp(`\\('public\\.${name}\\([^']*\\)', '[0-9a-f]{32}'\\)`), name);
    }
});

test('a held award makes the entry button free; without one the page is unchanged', () => {
    const nowMs = Date.parse('2026-12-20T00:00:00Z');
    const tournament = { tournamentId: T, state: 'registration', entryFee: 100, startsAt: '2026-12-20T02:00:00Z',
        registrationOpensAt: '2026-12-19T02:00:00Z', registrationClosesAt: '2026-12-20T02:00:00Z' };
    const held = { ...tournament, viewer: { entered: false, secondChance: true } };
    assert.equal(viewerEntersFree(held), true);
    assert.equal(registrationAction(held, null, nowMs).label, 'Enter Free: Your Second Chance');
    const ticket = { ...tournament, viewer: { entered: false, secondChance: true, seatTicket: true } };
    assert.equal(registrationAction(ticket, null, nowMs).seatTicket, true, 'the ticket is spent first, as in the database');
    const plain = { ...tournament, viewer: { entered: false } };
    assert.equal(viewerEntersFree(plain), false);
    assert.equal(registrationAction(plain, null, nowMs).label, 'Enter For 100 Diamonds');
});

test('the receipt keeps what paid the entry', () => {
    const receipt = projectNightlyDto('receipt', { success: true, tournamentId: T,
        entry: { reference: 'r', amount: 100, fundingSource: 'promo_treasury', seatTicket: false, secondChance: true, other: 1 } });
    assert.deepEqual(receipt.entry, { reference: 'r', amount: 100, fundingSource: 'promo_treasury', seatTicket: false, secondChance: true });
});
