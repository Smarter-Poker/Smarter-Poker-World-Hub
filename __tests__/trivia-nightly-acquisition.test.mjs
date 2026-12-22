// Nightly Trivia acquisition (owner-authorized build, 2026-12-01).
//
// 1. Projected Prize Pool: the Nightly page read "Estimated Prize Pool: 0 Diamonds"
//    all day because the field is empty until the 7:10 PM horse fill. The server
//    DTO now publishes projectedPrizePool / prizePoolBasis and the page labels
//    which number it shows.
// 2. Acquisition pushes at noon and 7:30 PM CT, exactly once per player per night,
//    opt-out honoured, entrants and horses excluded.
// 3. Your First Nightly Is Free: treasury-funded, once per account by PRIMARY KEY.
// 4. Daily results link to tonight's Nightly; the Nightly page links to the Daily.
//
// The database behaviour (ledger balance, settlement routing, idempotency,
// opt-out, exclusions) was proven in a rolled-back rehearsal against production;
// these tests pin the source so a later redefinition cannot silently drop it.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { prizePoolRows, registrationAction, nightlyInviteFromSchedule } from '../src/components/trivia/tournaments/tournamentModel.mjs';
import { projectNightlyDto, nightlyErrorStatus } from '../src/lib/trivia/nightlyTournamentPolicy.mjs';
import { eventToTypeKey, pushTypeAllowed, PUSH_TYPE_KEYS, isUrgentType } from '../src/lib/push/push-prefs.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DIR = new URL('../supabase/migrations/', import.meta.url);
const files = readdirSync(DIR).filter(f => f.endsWith('.sql')).sort();
assert.ok(files.length > 500, `expected the migration history, found ${files.length} files`);
const readMigration = f => readFileSync(new URL(f, DIR), 'utf8');
const read = p => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

/** The last migration that (re)defines `fn`, by name or by pg_get_functiondef rewrite. */
// Additive exact-once patches that keep every earlier line of the function and
// are pinned by their own tests; the content checks here read the full definer.
const ADDITIVE_PATCHES = new Set([
    '20261206214455_trivia_daily_earns_nightly_seat.sql',
    // Adds the one-per-person identity rule in place (ledger 179); the base rule is unchanged.
    '20261217224820_trivia_free_entry_one_per_identity.sql',
    // Adds the 1 PM mention to the noon invite in place (ledger 200); checked by its own test below.
    '20261219002418_trivia_noon_invite_names_the_1_pm_event.sql',
    // Second Chance (installed 2026-12-19, recorded from schema_migrations on
    // 2026-12-22): pins admit, settle, the instance DTO and the receipt by md5,
    // then inserts its lines next to an exact-once anchor; nothing is removed.
    '20261219153428_trivia_second_chance_smart_gated.sql',
]);

function latestDefiner(fn) {
    return files.filter(f => !ADDITIVE_PATCHES.has(f)).filter(f => {
        const sql = readMigration(f);
        return sql.includes(`CREATE OR REPLACE FUNCTION public.${fn}(`)
            || sql.includes(`pg_get_functiondef('public.${fn}(`);
    }).at(-1);
}

const OPEN = {
    tournamentId: '3574d0f0-67f6-4cd6-8074-c2b46655670a', scheduleKind: 'public_nightly', state: 'scheduled',
    entryFee: 100, rakePerEntry: 10, bracketCapacity: 256, horseTarget: 112,
    startsAt: '2026-12-02T02:00:00Z', registrationOpensAt: '2026-12-01T02:00:00Z', registrationClosesAt: '2026-12-02T02:00:00Z',
    estimatedPrizePool: 0, projectedEntrants: 256, projectedPrizePool: 23040, prizePoolBasis: 'projected',
};

test('before the field fills the page shows a labelled projection, never 0 Diamonds', () => {
    const rows = prizePoolRows(OPEN);
    assert.deepEqual(rows.map(r => [r.label, r.value]), [['Projected Prize Pool', '23,040 Diamonds']]);
});

test('once entrants exist the real amount is shown beside the projection', () => {
    const rows = prizePoolRows({ ...OPEN, estimatedPrizePool: 90 });
    assert.deepEqual(rows.map(r => [r.label, r.value]), [
        ['Projected Prize Pool', '23,040 Diamonds'],
        ['Prize Pool So Far', '90 Diamonds'],
    ]);
});

test('after the field locks only the real prize pool is shown', () => {
    const rows = prizePoolRows({ ...OPEN, state: 'live', prizePoolBasis: 'actual', estimatedPrizePool: 23040 });
    assert.deepEqual(rows.map(r => [r.label, r.value]), [['Prize Pool', '23,040 Diamonds']]);
});

test('an older server without the projection falls back to the estimate it always sent', () => {
    const { projectedPrizePool, prizePoolBasis, ...legacy } = OPEN;
    assert.deepEqual(prizePoolRows({ ...legacy, estimatedPrizePool: 0 }).map(r => r.label), ['Estimated Prize Pool']);
    assert.equal(projectedPrizePool, 23040);
    assert.equal(prizePoolBasis, 'projected');
});

test('the projection is computed on the server from the published format and the engine fill rule', () => {
    const file = latestDefiner('trivia_tournament_instance_dto');
    const sql = readMigration(file);
    assert.match(sql, /projectedPrizePool/);
    assert.match(sql, /trivia_nightly_projected_pool_v1\(t\.format_snapshot, t\.bracket_capacity/);
    const pool = readMigration(latestDefiner('trivia_nightly_projected_pool_v1'));
    // entry less rake (rate in basis points, minimum), times the field the engine fills at close.
    assert.match(pool, /GREATEST\(rake_minimum, round\(entry_fee \* rake_rate_bp \/ 10000\.0\)::integer\)/);
    assert.match(pool, /GREATEST\(COALESCE\(p_bracket_capacity, 0\), COALESCE\(p_entered, 0\)::integer\)/);
    // the migration asserts 256 x 90 = 23,040 when it installs
    assert.match(pool, /r\.pool <> 23040/);
});

test('API shape: the projection and the free-entry flags reach the browser, unknown keys do not', () => {
    const out = projectNightlyDto('schedule', {
        success: true, serverTime: 'x', officialTimezone: 'America/Chicago',
        instances: [{ ...OPEN, secret: 'no', viewer: { entered: false, firstNightlyFree: true, freeEntry: false, horse_plan_key: 'no' } }],
    });
    const inst = out.instances[0];
    assert.equal(inst.projectedPrizePool, 23040);
    assert.equal(inst.projectedEntrants, 256);
    assert.equal(inst.prizePoolBasis, 'projected');
    assert.equal(inst.secret, undefined);
    assert.deepEqual(inst.viewer, { entered: false, freeEntry: false, firstNightlyFree: true });
    const entered = projectNightlyDto('enter', { success: true, entry_fee: 100, free_entry: true, ledger_detail: { x: 1 } });
    assert.deepEqual(entered, { success: true, entry_fee: 100, free_entry: true });
    assert.equal(nightlyErrorStatus('first_nightly_free_not_eligible'), 409);
});

test('the entry button says Your First Nightly Is Free only to an eligible player', () => {
    const now = Date.parse('2026-12-01T18:00:00Z');
    assert.equal(registrationAction({ ...OPEN, viewer: { entered: false, firstNightlyFree: true } }, null, now).label,
        'Enter Free: Your First Nightly Is Free');
    assert.equal(registrationAction({ ...OPEN, viewer: { entered: false, firstNightlyFree: false } }, null, now).label,
        'Enter For 100 Diamonds');
});

test('first Nightly free: once per account in the schema, Mint-backed treasury, 24-hour account rule', () => {
    const table = files.map(readMigration).find(sql => /CREATE TABLE IF NOT EXISTS public\.trivia_nightly_first_entry_grants/.test(sql));
    assert.ok(table, 'no migration creates trivia_nightly_first_entry_grants');
    assert.match(table, /user_id uuid PRIMARY KEY/);
    assert.match(table, /trivia_tournament_append_only/);

    const eligible = readMigration(latestDefiner('trivia_nightly_first_entry_free_eligible_v1'));
    assert.match(eligible, /pr\.created_at < now\(\) - interval '24 hours'/);
    assert.match(eligible, /COALESCE\(pr\.is_horse, false\) IS FALSE/);
    assert.match(eligible, /t\.schedule_kind = 'public_nightly'/);

    const ledger = readMigration(latestDefiner('trivia_ledger_first_nightly_free_entry'));
    assert.match(ledger, /trivia_ledger_treasury_guard\(p_amount\)/, 'the Mint top-up guard must fund the entry');
    assert.match(ledger, /'account', 'treasury:trivia', 'amount', -p_amount/);
    assert.match(ledger, /'funding_source', 'treasury'/);

    const admit = readMigration(latestDefiner('trivia_tournament_admit'));
    assert.match(admit, /trivia_ledger_first_nightly_free_entry\(v_ref, t\.id, p_participant_id, v_fee\)/);
    assert.match(admit, /INSERT INTO public\.trivia_nightly_first_entry_grants/);
    assert.match(admit, /WHEN v_free THEN ''promo_treasury''/);
});

test('a prize won on a free entry pays the player; only horse prizes return to the treasury', () => {
    const settle = readMigration(latestDefiner('trivia_settlement_settle'));
    assert.match(settle, /IF p\.funding_source = ''treasury'' AND p\.participant_kind = ''horse'' THEN/);
});

test('invites: exactly once per player per night, opt-out honoured, entrants and horses excluded', () => {
    const index = files.map(readMigration).find(sql => /CREATE UNIQUE INDEX IF NOT EXISTS push_outbox_trivia_nightly_invite_once/.test(sql));
    assert.ok(index, 'no unique idempotency index for trivia_nightly_invite');
    assert.match(index, /ON public\.push_outbox \(recipient_user_id, tag\)\s+WHERE event = 'trivia_nightly_invite'/);

    const fn = readMigration(latestDefiner('trivia_dispatch_nightly_invites_v1'));
    assert.match(fn, /ON CONFLICT \(recipient_user_id, tag\) WHERE event = 'trivia_nightly_invite' DO NOTHING/);
    assert.match(fn, /v_tag := 'trivia_nightly_invite:' \|\| v_kind \|\| ':' \|\| t\.id::text/);
    assert.match(fn, /COALESCE\(pr\.is_horse, false\) IS FALSE/);
    assert.match(fn, /push_type_prefs ->> 'nightly_invites' = 'false'/);
    assert.match(fn, /np\.mute_all IS TRUE OR np\.push_enabled IS FALSE/);
    assert.match(fn, /WHERE e\.tournament_id = t\.id AND e\.participant_id = p\.u/);
    assert.match(fn, /ps\.is_active IS TRUE/);
    assert.match(fn, /interval '30 days'/);
    assert.match(fn, /Tonight''s Nightly Trivia: 8 PM CT, Projected Prize Pool %s Diamonds/);
    assert.match(fn, /'Nightly Trivia Starts In 30 Minutes'/);
    assert.match(fn, /Your First Nightly Is Free/);
    assert.doesNotMatch(fn, /\$\s*%s|\$\{?v_pool/, 'never a $ sign for Diamonds');
});

test('Nightly Invites is its own default-on, non-urgent push preference', () => {
    assert.ok(PUSH_TYPE_KEYS.has('nightly_invites'));
    assert.equal(eventToTypeKey('trivia_nightly_invite'), 'nightly_invites');
    assert.equal(pushTypeAllowed(null, 'nightly_invites'), true);
    assert.equal(pushTypeAllowed({}, 'nightly_invites'), true);
    assert.equal(pushTypeAllowed({ nightly_invites: false }, 'nightly_invites'), false);
    assert.equal(isUrgentType('nightly_invites'), false);
    // the 3-minute reminder for an entered player stays on its own key
    assert.equal(eventToTypeKey('trivia_nightly_reminder'), 'tournament_starting');
});

test('the Open Claw dispatcher calls the invite RPC only inside the noon and 7:30 PM CT windows', () => {
    const pyCode = String.raw`
import importlib.util, json, os, sys, types
from datetime import datetime, timezone
calls = []
class FakeResp:
    def __init__(self, status_code, payload):
        self.status_code = status_code
        self._payload = payload
    def json(self):
        return self._payload
def fake_post(url, headers=None, json=None, timeout=None):
    calls.append({'url': url, 'json': json})
    if os.environ.get('FORCE_ERR') == '1':
        raise RuntimeError('simulated network error')
    return FakeResp(200, {'success': True, 'kind': 'noon', 'enqueued': 3})
for name in ('requests', 'apscheduler', 'apscheduler.schedulers', 'apscheduler.schedulers.blocking', 'apscheduler.triggers', 'apscheduler.triggers.cron'):
    if name not in sys.modules:
        m = types.ModuleType(name)
        m.BlockingScheduler = object
        m.CronTrigger = object
        m.RequestException = Exception
        m.exceptions = types.SimpleNamespace(Timeout=TimeoutError)
        m.post = fake_post
        sys.modules[name] = m
    elif name == 'requests':
        sys.modules[name].post = fake_post
spec = importlib.util.spec_from_file_location('oc', 'scripts/openclaw-cron-dispatcher.py')
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
mod.requests.post = fake_post
# 2026-12-01 is CST (UTC-6)
w = lambda h, m: mod.is_trivia_nightly_invite_window(datetime(2026, 12, 1, h, m, tzinfo=timezone.utc))
windows = {'11:59': w(17, 59), '12:00': w(18, 0), '12:29': w(18, 29), '12:30': w(18, 30),
           '19:29': mod.is_trivia_nightly_invite_window(datetime(2026, 12, 2, 1, 29, tzinfo=timezone.utc)),
           '19:30': mod.is_trivia_nightly_invite_window(datetime(2026, 12, 2, 1, 30, tzinfo=timezone.utc)),
           '19:44': mod.is_trivia_nightly_invite_window(datetime(2026, 12, 2, 1, 44, tzinfo=timezone.utc)),
           '19:45': mod.is_trivia_nightly_invite_window(datetime(2026, 12, 2, 1, 45, tzinfo=timezone.utc))}
os.environ['NEXT_PUBLIC_SUPABASE_URL'] = 'https://example.supabase.co'
os.environ['SUPABASE_SERVICE_ROLE_KEY'] = 'test-service-role-key-0000000000000000'
os.environ.pop('FORCE_ERR', None)
outside = mod._trivia_nightly_invite_dispatch(datetime(2026, 12, 1, 20, 0, tzinfo=timezone.utc))
inside = mod._trivia_nightly_invite_dispatch(datetime(2026, 12, 1, 18, 5, tzinfo=timezone.utc))
os.environ['FORCE_ERR'] = '1'
error = mod._trivia_nightly_invite_dispatch(datetime(2026, 12, 1, 18, 6, tzinfo=timezone.utc))
print(json.dumps({'windows': windows, 'outside': outside, 'inside': inside, 'error': error, 'calls': calls}))
`;
    const proc = spawnSync('python3', ['-c', pyCode], { cwd: ROOT, encoding: 'utf8', timeout: 15_000 });
    assert.equal(proc.status, 0, `python invite dispatch test failed: ${proc.stderr}`);
    const result = JSON.parse(proc.stdout.trim().split('\n').at(-1));
    assert.deepEqual(result.windows, {
        '11:59': false, '12:00': true, '12:29': true, '12:30': false,
        '19:29': false, '19:30': true, '19:44': true, '19:45': false,
    });
    assert.equal(result.outside, null);
    assert.equal(result.inside.enqueued, 3);
    assert.equal(result.error, null, 'errors must be caught and never crash the tournament scheduler');
    assert.equal(result.calls.length, 2);
    assert.match(result.calls[0].url, /\/rest\/v1\/rpc\/trivia_dispatch_nightly_invites_v1$/);
    const src = read('scripts/openclaw-cron-dispatcher.py');
    assert.match(src, /_trivia_nightly_invite_dispatch\(\)/);
    assert.match(src, /\[trivia-nightly-invites\] non-fatal wrapper error/);
});

test('Daily results invite players to tonight\'s Nightly and the Nightly page links back to the Daily', () => {
    const now = Date.parse('2026-12-01T18:00:00Z');
    const invite = nightlyInviteFromSchedule({ instances: [{ ...OPEN, viewer: { entered: false, firstNightlyFree: true } }] }, now);
    assert.equal(invite.href, `/hub/trivia/tournaments?tournamentId=${OPEN.tournamentId}`);
    assert.equal(invite.firstNightlyFree, true);
    assert.equal(invite.projectedLine, 'Projected Prize Pool 23,040 Diamonds');
    assert.equal(nightlyInviteFromSchedule({ instances: [{ ...OPEN, state: 'settled' }] }, now), null);

    const card = read('src/components/trivia/daily/NightlyInviteCard.jsx');
    assert.match(card, /Play Tonight’s Nightly/);
    assert.match(card, /Your First Nightly Is Free/);
    assert.match(read('pages/hub/trivia/[mode].js'), /<NightlyInviteCard \/>/);
    const sections = read('src/components/trivia/tournaments/TournamentSections.jsx');
    assert.match(sections, /href="\/hub\/trivia\/daily"[^>]*>Warm Up With The Daily</);
    assert.match(sections, /\.\.\.prizePoolRows\(tournament\)/);
    for (const text of [card, sections]) assert.doesNotMatch(text, /—/, 'no em dashes in product copy');
});

test('the noon invite names the 1 PM event while it is open (ledger 200)', () => {
    // Every file from the patch on that defines the invite must carry the mention.
    const patch = files.findIndex(f => f.endsWith('_trivia_noon_invite_names_the_1_pm_event.sql'));
    assert.ok(patch >= 0);
    for (const file of files.slice(patch)) {
        const sql = readMigration(file);
        if (!sql.includes('FUNCTION public.trivia_dispatch_nightly_invites_v1(')
            && !sql.includes("pg_get_functiondef('public.trivia_dispatch_nightly_invites_v1(")) continue;
        assert.match(sql, /Also Today At 1 PM CT\./, `${file} drops the 1 PM mention`);
    }
});
