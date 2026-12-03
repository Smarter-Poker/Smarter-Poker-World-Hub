/**
 * Nightly streak reward and standing entry (owner direction 2026-12-02).
 * Laws: both ship behind server switches that default off; a free streak entry
 * is granted at most once per streak length through the treasury path; standing
 * entry charges through the normal entry RPC at the agreed price only, inside the
 * existing Open Claw scheduler tick (no new schedule), and the player sees the
 * same terms the server writes into the agreement.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
    NIGHTLY_ACTIONS,
    NIGHTLY_STANDING_CONSENT_VERSION,
    buildNightlyRpc,
    projectNightlyDto,
} from '../src/lib/trivia/nightlyTournamentPolicy.mjs';
import {
    buildStandingConsentPreview,
    describeStandingRun,
    describeStreakReward,
} from '../src/lib/trivia/nightlyEntryPrograms.mjs';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const SQL = read('supabase/migrations/20261203065726_trivia_nightly_streak_reward_and_standing_entry.sql');
const U = '0a1b2c3d-4e5f-4a6b-9c7d-8e9fa0b1c2d3';

test('both programs ship disabled and the install refuses otherwise', () => {
    assert.match(SQL, /\('streak_reward', false, /);
    assert.match(SQL, /\('standing_entry', false, /);
    assert.match(SQL, /both programs must ship disabled/);
    assert.match(SQL, /enabled\s+boolean\s+NOT NULL DEFAULT false/);
});

test('no new schedule: standing entry runs inside the existing scheduler tick', () => {
    assert.doesNotMatch(SQL, /cron\.schedule/);
    assert.match(SQL, /trivia_tournament_scheduler_tick\(uuid,bigint,boolean,integer\)/);
    assert.match(SQL, /the scheduler tick does not run standing entry/);
});

test('a streak entry is granted once per streak length, after first-free and before the paid hold', () => {
    assert.match(SQL, /PRIMARY KEY \(user_id, streak_start_date, streak_nights\)/);
    assert.match(SQL, /UNIQUE \(user_id, tournament_id\)/);
    assert.match(SQL, /streak_nights >= 7 AND streak_nights % 7 = 0/);
    assert.match(SQL, /admission must try first-free, then the streak grant, then the paid hold/);
    assert.match(SQL, /'treasury:trivia', 'amount', -p_amount/);
    assert.match(SQL, /trivia_ledger_treasury_guard\(p_amount\)/);
});

test('the server streak rule matches the client rule: cancelled or refunded nights neither count nor break it', () => {
    assert.match(SQL, /FILTER \(WHERE t\.lifecycle_state <> 'cancelled' AND e\.entry_state = 'entered'\)/);
    assert.match(SQL, /FILTER \(WHERE t\.lifecycle_state = 'cancelled' OR e\.entry_state = 'refunded'\)/);
    const client = read('src/lib/trivia/nightlyStreak.mjs');
    assert.match(client, /cancelled or refunded events do not count and do not break the streak/i);
});

test('standing entry charges through the normal entry RPC at the agreed price, once per night', () => {
    assert.match(SQL, /public\.trivia_tournament_enter\(r\.tournament_id, r\.user_id,/);
    assert.match(SQL, /IF r\.fee <> r\.per_night_cost THEN\s+v_outcome := 'price_changed'/);
    assert.match(SQL, /PRIMARY KEY \(standing_id, tournament_id\)/);
    assert.match(SQL, /trivia_nightly_standing_entries_one_active/);
    for (const table of ['trivia_nightly_entry_programs', 'trivia_nightly_streak_grants',
        'trivia_nightly_standing_entries', 'trivia_nightly_standing_entry_runs']) {
        assert.match(SQL, new RegExp(`REVOKE ALL ON TABLE public\\.${table} FROM PUBLIC, anon, authenticated, service_role;`), table);
    }
});

test('the consent the player sees is the text the server stores', () => {
    const preview = buildStandingConsentPreview(100, '2026-12-04');
    assert.equal(preview, 'Auto-enter the 8 PM CT Nightly Trivia Tournament for 7 nights, Dec 4 through Dec 10. '
        + 'Each entry is charged 100 Diamonds from your balance when registration opens. '
        + 'Cancel any time; nights already entered stay entered.');
    assert.ok(SQL.includes("'Auto-enter the 8 PM CT Nightly Trivia Tournament for 7 nights, %s through %s. Each entry is charged %s Diamonds from your balance when registration opens. Cancel any time; nights already entered stay entered.'"));
    assert.match(SQL, /'nightly-standing-entry\/1'/);
    assert.equal(NIGHTLY_STANDING_CONSENT_VERSION, 'nightly-standing-entry/1');
    assert.equal(buildStandingConsentPreview(null, '2026-12-04'), null);
});

test('the programs action reads by GET and changes only by POST with consent and a whole price', () => {
    assert.deepEqual(NIGHTLY_ACTIONS.programs.methods, ['GET', 'POST']);
    assert.equal(NIGHTLY_ACTIONS.programs.auth, 'required');
    const get = buildNightlyRpc('programs', { op: 'standing_opt_in', p_user_id: 'attacker' }, U, 'GET');
    assert.deepEqual(get, { ok: true, rpc: 'trivia_tournament_nightly_programs_v1', args: { p_user_id: U } });
    const optIn = buildNightlyRpc('programs',
        { op: 'standing_opt_in', expectedCost: 100, consentVersion: NIGHTLY_STANDING_CONSENT_VERSION }, U, 'POST');
    assert.equal(optIn.rpc, 'trivia_tournament_nightly_standing_entry_v1');
    assert.deepEqual(optIn.args, { p_user_id: U, p_op: 'opt_in', p_expected_cost: 100, p_consent_version: NIGHTLY_STANDING_CONSENT_VERSION });
    assert.equal(buildNightlyRpc('programs', { op: 'standing_opt_in', expectedCost: 100 }, U, 'POST').error, 'consent_required');
    assert.equal(buildNightlyRpc('programs', { op: 'standing_opt_in', expectedCost: 'x', consentVersion: NIGHTLY_STANDING_CONSENT_VERSION }, U, 'POST').error, 'invalid_request');
    assert.equal(buildNightlyRpc('programs', { op: 'delete_everything' }, U, 'POST').error, 'invalid_action');
    assert.equal(buildNightlyRpc('programs', { op: 'standing_cancel' }, U, 'POST').args.p_op, 'cancel');
    const dto = projectNightlyDto('programs', {
        success: true, secret: 'x', streak: { nights: 3, goal: 7, rewardEnabled: false, internal: 1 },
        standing: { enabled: false, active: false, runs: [{ localDate: '2026-12-04', outcome: 'entered', detail: { fee: 100 } }] },
    });
    assert.equal(dto.secret, undefined);
    assert.equal(dto.streak.internal, undefined);
    assert.deepEqual(dto.standing.runs, [{ localDate: '2026-12-04', outcome: 'entered' }]);
});

test('nothing renders about a reward while the switch is off; progress reads Night N Of 7', () => {
    assert.equal(describeStreakReward({ rewardEnabled: false, nights: 6 }), null);
    assert.equal(describeStreakReward({ rewardEnabled: true, goal: 7, nightsTowardFree: 4 }).title, 'Night 4 Of 7');
    assert.equal(describeStreakReward({ rewardEnabled: true, goal: 7, freeNext: true }).state, 'free');
    assert.equal(describeStandingRun({ outcome: 'insufficient_diamonds', localDate: '2026-12-05' }).label, 'Skipped: Not Enough Diamonds');
    assert.doesNotMatch(read('src/components/trivia/tournaments/NightlyEntryPrograms.jsx'), /\bHorses?\b/);
});
