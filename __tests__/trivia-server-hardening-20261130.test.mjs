/**
 * Trivia server hardening, 2026-11-30. One guard per defect fixed in this pass.
 *
 *  1. Nightly entry: every refusal the ledger hold can return through
 *     trivia_tournament_enter -> trivia_tournament_admit -> trivia_ledger_hold
 *     has a stable status (no 500 for a deadlock, a full field or a wallet
 *     refusal), and a retryable conflict says so.
 *  2. report-question, challenges and club-nights map refusals to the right
 *     status, and club-nights no longer calls an unknown server fault a 400.
 *  3. The uncalled legacy write paths are database-free 410 tombstones, and
 *     session-start has no unverified free-fallback pool.
 *  4. The rules registry carries tournament.nightly@2 exactly as the database
 *     stores it, and the simulator's treasury limits are the migrations' values.
 *  5. The roster mirror never serves a question the player saw (see also
 *     trivia-phase-3-engine.test.mjs).
 *  6. Pool depth counts the servable view; the pool guard checks the real v3
 *     Daily and no longer recommends a seeder whose rows can never be served.
 *  7. The dead workers generate-trivia-questions job is gone from OpenClaw.
 *  8. The retired trivia-tournament-tick row is named retired, not failing.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import { loadSurface } from './social-poker-card-harness.mjs';
import * as nightlyPolicy from '../src/lib/trivia/nightlyTournamentPolicy.mjs';
import * as retiredRoute from '../src/lib/trivia/retiredRoute.mjs';
import { v3ErrorStatus } from '../src/lib/trivia/phase3Engine.mjs';
import * as phase3Engine from '../src/lib/trivia/phase3Engine.mjs';
import {
    CURRENT_RULES, TRIVIA_RULE_VERSIONS, canonicalJson, currentRules,
} from '../src/lib/trivia/rules/index.mjs';
import { LIVE_TREASURY_CONFIG } from '../src/lib/trivia/economySimulationMonteCarlo.mjs';
import { InsufficientEligiblePoolError, SEEN_TIER, selectRoster } from '../src/lib/trivia/deterministicEngine.mjs';

const ROOT = process.cwd();
const read = (file) => readFileSync(join(ROOT, file), 'utf8');
const MIGRATIONS_DIR = 'supabase/migrations';
const migrationFiles = readdirSync(join(ROOT, MIGRATIONS_DIR)).filter(f => f.endsWith('.sql')).sort();
const migration = (name) => read(join(MIGRATIONS_DIR, name));
const LEDGER_FOUNDATION = migration('20260930043221_trivia_p2_ledger_foundation.sql');
const NIGHTLY_100 = '20261129211629_trivia_nightly_100_entry_mint_and_3_minute_push.sql';

function response() {
    return {
        statusCode: 200,
        body: null,
        headers: {},
        setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; return this; },
    };
}

async function withEnv(values, fn) {
    const saved = Object.fromEntries(Object.keys(values).map(k => [k, process.env[k]]));
    Object.assign(process.env, values);
    try {
        return await fn();
    } finally {
        for (const [k, v] of Object.entries(saved)) {
            if (v === undefined) delete process.env[k];
            else process.env[k] = v;
        }
    }
}

// ---------------------------------------------------------------------------
// 1. Nightly entry refusals
// ---------------------------------------------------------------------------

/** Codes the ledger hold returns to trivia_tournament_admit (which passes them through). */
const LEDGER_ENTRY_REFUSALS = Object.freeze({
    retryable_conflict: 503,          // trivia_ledger_unexpected: 40P01 / 40001 / 55P03
    wallet_refused: 409,              // trivia_ledger_platform_move / trivia_ledger_unexpected
    wallet_not_found: 404,            // trivia_ledger_platform_move: profile_not_found
    reference_already_used_outside_ledger: 409,
    settlement_not_open: 409,         // trivia_ledger_entry_settlement
    participant_already_entered: 409, // trivia_ledger_entry_settlement
    seats_full: 409,                  // -> tournament_full
    field_full: 409,                  // -> tournament_full
});

test('1. every ledger refusal on the Nightly entry path has a stable, non-500 status', () => {
    for (const [code, status] of Object.entries(LEDGER_ENTRY_REFUSALS)) {
        assert.ok(LEDGER_FOUNDATION.includes(`'${code}'`), `${code} is a code the Phase 2 ledger returns`);
        const normalized = nightlyPolicy.normalizeNightlyError(code);
        assert.equal(nightlyPolicy.nightlyErrorStatus(normalized), status, code);
    }
    assert.equal(nightlyPolicy.normalizeNightlyError('seats_full'), 'tournament_full');
    assert.equal(nightlyPolicy.normalizeNightlyError('field_full'), 'tournament_full');
    assert.equal(nightlyPolicy.isRetryableNightlyError('retryable_conflict'), true);
    for (const code of ['tournament_full', 'wallet_refused', 'internal_error', 'ledger_refused']) {
        assert.equal(nightlyPolicy.isRetryableNightlyError(code), false, code);
    }
    // A code nobody has seen is still a server fault.
    assert.equal(nightlyPolicy.nightlyErrorStatus('something_new'), 500);
});

function nightlyHandlerSurface() {
    return loadSurface('src/lib/trivia/nightlyTournamentApiHandler.js', {
        mocks: {
            '../serverAuth': { getServerUserWithFallback: async () => ({ user: { id: '22222222-2222-4222-8222-222222222222' } }) },
            '../apiRateLimit': { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
            '../apiErrorHandler': { reportApiError: () => {} },
            './tournamentReleaseControl.mjs': {
                areTriviaTournamentsReleased: () => true,
                rejectUnavailableTriviaTournament: () => {},
            },
            './nightlyTournamentPolicy.mjs': nightlyPolicy,
            './realtimeBroadcast.mjs': { emitTriviaRealtimeBroadcast: async () => {} },
        },
    }).module;
}

test('1. a deadlocked entry answers 503 retryable; a full field answers 409 tournament_full', async () => {
    const { runNightlyAction } = nightlyHandlerSurface();
    const tournamentId = '11111111-1111-4111-8111-111111111111';
    for (const [dbError, status, code, retryable] of [
        ['retryable_conflict', 503, 'retryable_conflict', true],
        ['seats_full', 409, 'tournament_full', false],
        ['field_full', 409, 'tournament_full', false],
        ['wallet_refused', 409, 'wallet_refused', false],
        ['settlement_not_open', 409, 'settlement_not_open', false],
    ]) {
        const res = response();
        const sb = { rpc: async () => ({ data: { success: false, error: dbError, ledger_detail: { x: 1 } }, error: null }) };
        await runNightlyAction('enter', { method: 'POST', body: { tournamentId }, query: {}, headers: {} }, res, sb);
        assert.equal(res.statusCode, status, dbError);
        assert.equal(res.body.error, code, dbError);
        assert.equal(res.body.retryable === true, retryable, `${dbError} retryable flag`);
        assert.equal(res.headers['retry-after'] === '1', retryable, `${dbError} Retry-After`);
        assert.equal('ledger_detail' in res.body, false, 'ledger internals never reach the browser');
    }
});

// ---------------------------------------------------------------------------
// 2. report-question, challenges, club-nights
// ---------------------------------------------------------------------------

test('2. report-question: someone else\'s session is 403, a missing session is 404', async () => {
    const { module } = loadSurface('pages/api/trivia/report-question.js', {
        mocks: {
            '../../../src/lib/supabaseServerClient': {
                createClient: () => ({
                    rpc: async (_name, args) => ({ data: { success: false, error: args.p_note }, error: null }),
                }),
            },
            '../../../src/lib/serverAuth': { getServerUserWithFallback: async () => ({ user: { id: 'u1' } }) },
            '../../../src/lib/adminSecondFactor.js': { withAdminSecondFactor: (handler) => handler },
            '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: { write: {} } },
            '../../../src/lib/apiErrorHandler': { reportApiError: () => {} },
        },
    });
    await withEnv({ NEXT_PUBLIC_SUPABASE_URL: 'https://example.invalid', SUPABASE_SERVICE_ROLE_KEY: 'test-only' }, async () => {
        for (const [dbError, status] of [['not_your_session', 403], ['session_not_found', 404], ['question_not_found', 404], ['note_too_long', 400]]) {
            const res = response();
            // The fake database answers with the code carried in `note`.
            await module.default({
                method: 'POST',
                headers: {},
                body: {
                    question_id: '11111111-1111-4111-8111-111111111111',
                    session_id: '33333333-3333-4333-8333-333333333333',
                    reason: 'unclear',
                    note: dbError,
                },
            }, res);
            assert.equal(res.statusCode, status, dbError);
        }
    });
});

test('2. challenges: a match that could not be created on accept is 503, as in pvpErrorStatus', () => {
    const { errorStatus } = loadSurface('pages/api/trivia/challenges.js', { expose: ['errorStatus'] }).exposed;
    assert.equal(errorStatus('match_create_failed'), 503);
    assert.equal(errorStatus('pvp_joins_paused'), 503);
    assert.equal(errorStatus('challenge_not_found'), 404);
    assert.equal(errorStatus('something_new'), 500);
});

test('2. club-nights: unknown and server-side codes are 500; caller errors stay 4xx', () => {
    const { mapDomainErrorStatus } = loadSurface('pages/api/trivia/club-nights.js', { expose: ['mapDomainErrorStatus'] }).exposed;
    for (const code of ['invite_code_generation_failed', 'club_night_create_failed', 'something_new', undefined]) {
        assert.equal(mapDomainErrorStatus(code), 500, String(code));
    }
    for (const code of ['invalid_club_id', 'invalid_title', 'invalid_entry_fee', 'invalid_max_players',
        'invalid_question_count', 'invalid_club_tournament_id', 'invalid_answers', 'invalid_action',
        'scheduled_start_must_be_future', 'scheduled_start_too_far', 'paid_club_escrow_not_enabled']) {
        assert.equal(mapDomainErrorStatus(code), 400, code);
    }
    assert.equal(mapDomainErrorStatus('authentication_required'), 401);
    assert.equal(mapDomainErrorStatus('club_host_forbidden'), 403);
    assert.equal(mapDomainErrorStatus('club_not_found'), 404);
    assert.equal(mapDomainErrorStatus('tournament_full'), 409);
});

// ---------------------------------------------------------------------------
// 3. Retired write paths and the unverified fallback pool
// ---------------------------------------------------------------------------

const RETIRED_ROUTES = Object.freeze([
    ['pages/api/trivia/tournament-enter.js', 'POST', 'legacy_tournament_entry_retired', '/api/trivia/nightly/enter'],
    ['pages/api/trivia/tournament-round-questions.js', 'GET', 'legacy_tournament_round_questions_retired', '/api/trivia/nightly/play'],
    ['pages/api/trivia/tournament-submit-round.js', 'POST', 'legacy_tournament_submit_round_retired', '/api/trivia/nightly/play'],
    ['pages/api/trivia/daily.js', 'GET', 'legacy_daily_route_retired', '/api/trivia/session-start'],
]);

test('3. the uncalled legacy routes answer 410 Gone, no-store, without a database client', async () => {
    const warn = console.warn;
    const logged = [];
    console.warn = (...args) => { logged.push(args); };
    try {
        for (const [file, method, error, replacement] of RETIRED_ROUTES) {
            const src = read(file);
            assert.doesNotMatch(src, /createClient|serviceClient|supabaseServerClient|\.rpc\(|\.from\(|fb1/, `${file} is database-free`);
            const { module } = loadSurface(file, { mocks: { '../../../src/lib/trivia/retiredRoute.mjs': retiredRoute } });
            const res = response();
            await module.default({ method, headers: {}, query: {}, body: {} }, res);
            assert.equal(res.statusCode, 410, file);
            assert.deepEqual(res.body, { success: false, error, replacement }, file);
            assert.match(res.headers['cache-control'], /no-store/, file);
            const wrong = response();
            await module.default({ method: 'DELETE', headers: {}, query: {}, body: {} }, wrong);
            assert.equal(wrong.statusCode, 405, `${file} refuses other methods`);
            assert.ok(wrong.headers.allow.includes(method), `${file} names its method in Allow`);
        }
    } finally {
        console.warn = warn;
    }
    assert.ok(logged.some(([tag, line]) => tag === retiredRoute.RETIRED_ROUTE_LOG_TAG
        && JSON.parse(line).event === 'retired_route_invoked'), 'a stale caller is recorded in provider logs');
});

test('3. session-start serves only verified questions and reuses the v3 statuses on the legacy path', () => {
    const start = read('pages/api/trivia/session-start.js');
    assert.doesNotMatch(start, /FREE_FALLBACK_SOURCE|isFreeLegacyFallbackEnabled|trivia_free_fallback_questions_v1|FREE_MODES/);
    assert.equal('FREE_FALLBACK_SOURCE' in phase3Engine, false);
    assert.equal('isFreeLegacyFallbackEnabled' in phase3Engine, false);
    assert.match(start, /const status = error\.startsWith\('invalid_survival'\) \? 409 : v3ErrorStatus\(error\);/);
    for (const code of ['survival_complete', 'survival_level_not_passed', 'session_id_conflict', 'survival_continuation_used']) {
        assert.equal(v3ErrorStatus(code), 409, code);
    }
    assert.equal(v3ErrorStatus('insufficient_diamonds'), 402);
    assert.equal(v3ErrorStatus('session_create_failed'), 500);
    const e2e = read('e2e/016-club-arena-game-flow.spec.ts');
    assert.match(e2e, /legacy_tournament_entry_retired/);
});

// ---------------------------------------------------------------------------
// 4. Rules registry and treasury limits match the database
// ---------------------------------------------------------------------------

test('4. tournament.nightly@2 is current and hashes to the rules_sha256 the database stores', () => {
    const sql = migration(NIGHTLY_100);
    const v1 = TRIVIA_RULE_VERSIONS.find(v => v.id === 'tournament.nightly@1');
    const v2 = TRIVIA_RULE_VERSIONS.find(v => v.id === 'tournament.nightly@2');
    assert.ok(v1 && v2, 'both versions are in the registry (@1 stays for history)');
    assert.equal(CURRENT_RULES['tournament.nightly'], 'tournament.nightly@2');
    assert.equal(currentRules('tournament.nightly').id, 'tournament.nightly@2');
    assert.equal(v2.provisional, false);
    assert.equal(v2.rules.entry.fee, 100);

    // The migration builds @2 from the @1 canonical text with two replace()s.
    const block = sql.slice(sql.indexOf('FROM (SELECT replace(replace(rv.rules_canonical,'), sql.indexOf('AS canonical'));
    const literals = [...block.matchAll(/'((?:[^']|'')*)'/g)].map(m => m[1].replace(/''/g, "'"));
    assert.equal(literals.length, 4, 'two (from, to) pairs');
    const fromSql = canonicalJson(v1.rules).replaceAll(literals[0], literals[1]).replaceAll(literals[2], literals[3]);
    assert.equal(canonicalJson(v2.rules), fromSql, '@2 is exactly the migration\'s transformation of @1');
    const sha = createHash('sha256').update(canonicalJson(v2.rules), 'utf8').digest('hex');
    assert.equal(sha, '690c829457c6e52ca6c53994baeebeb76b8a21e58ba94a1267e898541653e2a0');

    const row = sql.match(/'tournament\.nightly@2', 'tournament\.nightly', 2, 'tournament', 'tournaments', (true|false),\s*'((?:[^']|'')*)'/);
    assert.ok(row, 'the @2 insert row is readable');
    assert.equal(String(v2.provisional), row[1]);
    assert.equal(v2.approvalSource, row[2].replace(/''/g, "'"));
});

/** Replays every treasury config write in the migrations, in order. */
function ledgerConfigFromMigrations() {
    const cfg = {};
    assert.ok(migrationFiles.length > 500, `expected the migration history, found ${migrationFiles.length} files`);
    for (const file of migrationFiles) {
        const sql = migration(file);
        const seed = sql.match(/INSERT INTO public\.trivia_ledger_config \(key, value, reason\) VALUES([\s\S]*?)ON CONFLICT/);
        if (seed) {
            // ON CONFLICT DO NOTHING: a seed never overwrites a value already set.
            for (const m of seed[1].matchAll(/\('([a-z_]+)',\s*(\d+),/g)) if (!(m[1] in cfg)) cfg[m[1]] = Number(m[2]);
        }
        // The 2026-11-27 write only ever raised a value; later writes win either way.
        for (const m of sql.matchAll(/trivia_ledger_set_config\(\s*'([a-z_]+)',\s*(\d+)\s*,/g)) cfg[m[1]] = Number(m[2]);
    }
    return cfg;
}

test('4. LIVE_TREASURY_CONFIG is the trivia_ledger_config the migrations install (and the Mint they define)', () => {
    const cfg = ledgerConfigFromMigrations();
    assert.equal(LIVE_TREASURY_CONFIG.floor, cfg.treasury_floor);
    assert.equal(LIVE_TREASURY_CONFIG.dailyCeiling, cfg.treasury_daily_subsidy_ceiling);
    assert.equal(LIVE_TREASURY_CONFIG.exposureCeiling, cfg.treasury_exposure_ceiling);
    assert.equal(LIVE_TREASURY_CONFIG.warningLevel, cfg.treasury_warning_level);
    // Read 2026-11-30 from production trivia_ledger_config.
    assert.deepEqual(
        [cfg.treasury_floor, cfg.treasury_daily_subsidy_ceiling, cfg.treasury_exposure_ceiling, cfg.treasury_warning_level],
        [0, 150000, 150000, 35000],
    );
    assert.ok(migration(NIGHTLY_100).includes("trivia_ledger_set_config('treasury_daily_subsidy_ceiling', 150000,"));

    const mintFile = [...migrationFiles].reverse()
        .find(f => migration(f).includes('FUNCTION public.trivia_treasury_mint_to_reserve_v1'));
    const mintSql = migration(mintFile);
    assert.equal(LIVE_TREASURY_CONFIG.mint.lowWater, Number(mintSql.match(/c_low_water constant bigint := (\d+)/)[1]));
    assert.equal(LIVE_TREASURY_CONFIG.mint.target, Number(mintSql.match(/c_target constant bigint := (\d+)/)[1]));
    const guard = mintSql.slice(mintSql.lastIndexOf('FUNCTION public.trivia_ledger_treasury_guard'));
    assert.equal(Number(guard.match(/IF t\.balance - p_amount < (\d+) THEN/)[1]), LIVE_TREASURY_CONFIG.mint.lowWater,
        'the guard mints at the same low-water mark');
});

// ---------------------------------------------------------------------------
// 5. Never repeat inside the exposure window
// ---------------------------------------------------------------------------

test('5. the roster mirror drops seen questions exactly where trivia_p3_candidates_v1 does', () => {
    const sql = migration('20261129232817_trivia_questions_never_repeat_within_60_days.sql');
    assert.equal((sql.match(/AND NOT \(v_seen \? p\.question_id::text\)\) z;/g) || []).length, 2);
    assert.match(sql, /CASE WHEN v_seen \? p\.question_id::text THEN 2 WHEN v_cool \? p\.question_id::text THEN 1 ELSE 0 END/);
    assert.equal(SEEN_TIER, 2);
    const profile = { questionCount: 2, categories: ['a'], difficultyMix: { easy: 1 }, orderPolicy: 'shuffle' };
    const secret = Buffer.from('guard', 'utf8');
    assert.throws(() => selectRoster({ secret, label: 'x', profile, candidates: [
        { id: 'q1', category: 'a', difficulty: 'easy', tier: 0 },
        { id: 'q2', category: 'a', difficulty: 'easy', tier: 2 },
    ] }), InsufficientEligiblePoolError);
});

// ---------------------------------------------------------------------------
// 6. Pool depth and the Daily check
// ---------------------------------------------------------------------------

function countingClient(counts, { errorFor = null } = {}) {
    const calls = [];
    return {
        calls,
        from(table) {
            const call = { table, filters: [] };
            calls.push(call);
            const q = {
                select(columns, opts) { call.columns = columns; call.opts = opts; return q; },
                eq(k, v) { call.filters.push(['eq', k, v]); return q; },
                in(k, v) { call.filters.push(['in', k, v]); return q; },
                gte(k, v) { call.filters.push(['gte', k, v]); return q; },
                contains(k, v) { call.filters.push(['contains', k, v]); return q; },
                order() { return q; },
                limit() { return q; },
                maybeSingle: async () => (errorFor === table
                    ? { data: null, error: { message: 'boom' } }
                    : { data: counts[`${table}:row`] ?? null, error: null }),
                then(resolve, reject) {
                    const out = errorFor === table
                        ? { count: null, error: { message: 'boom' } }
                        : { count: counts[table] ?? 0, error: null };
                    return Promise.resolve(out).then(resolve, reject);
                },
            };
            return q;
        },
    };
}

test('6. pool depth counts the servable view, not raw rows, and a failed count is not an empty pool', async () => {
    const { module } = loadSurface('src/lib/triviaQuestionLoader.js');
    assert.equal(module.SERVABLE_POOL_SOURCE, 'trivia_eligible_question_pool_v1');
    const sb = countingClient({ trivia_questions: 1300, trivia_eligible_question_pool_v1: 900 });
    const report = await module.getPoolDepthReport(sb, { category: 'gto_theory', questionsPerDay: 15, windowDays: 60 });
    assert.equal(report.total, 1300);
    assert.equal(report.usable, 900, 'usable is the servable view');
    assert.equal(report.required, 900);
    assert.equal(report.meetsGuarantee, true);
    const usableCall = sb.calls.find(c => c.table === 'trivia_eligible_question_pool_v1');
    assert.ok(usableCall.filters.some(([op, k, v]) => op === 'eq' && k === 'category' && v === 'gto_theory'));

    const failing = await module.getPoolDepthReport(
        countingClient({ trivia_questions: 1300 }, { errorFor: 'trivia_eligible_question_pool_v1' }),
        { category: 'gto_theory' });
    assert.equal(failing.error, 'pool_depth_query_failed');
});

function poolGuardSurface() {
    return loadSurface('pages/api/cron/trivia-pool-guard.js', {
        mocks: {
            '../../../src/lib/triviaQuestionLoader': {
                getPoolDepthReport: async () => ({}),
                NO_REPEAT_WINDOW_DAYS: 60,
                DEFAULT_QUALITY_FLOOR: 6,
                SERVABLE_POOL_SOURCE: 'trivia_eligible_question_pool_v1',
            },
        },
    }).module;
}

test('6. the pool guard checks the v3 Daily roster snapshot, not trivia_questions.daily_date', async () => {
    const guard = read('pages/api/cron/trivia-pool-guard.js');
    assert.doesNotMatch(guard, /\.eq\('daily_date'|trivia-grok-seed|rosterToday|ROSTER_TAG_PER_CATEGORY/);
    assert.match(guard, /const poolHealthy = below\.length === 0 && survivalReport\.meetsGuarantee && daily\.servable;/);
    assert.match(guard, /const healthy = poolHealthy && phase3Healthy && stepsHealthy;/);
    assert.match(guard, /export const CATEGORY_DAILY_DEMAND = \{/, 'generate-trivia keeps importing the demand map');

    const { checkV3DailyRoster, DAILY_ROSTER_PROFILE_ID } = poolGuardSurface();
    assert.equal(DAILY_ROSTER_PROFILE_ID, 'solo.daily/roster@1');
    const profileRow = { question_count: 10 };
    const built = await checkV3DailyRoster(countingClient({
        'trivia_roster_profiles:row': profileRow,
        'trivia_roster_snapshots:row': { question_count: 10 },
        trivia_eligible_question_pool_v1: 0,
    }), '2026-11-30');
    assert.equal(built.snapshotToday, true);
    assert.equal(built.servable, true);

    const notYet = await checkV3DailyRoster(countingClient({
        'trivia_roster_profiles:row': profileRow,
        trivia_eligible_question_pool_v1: 7367,
    }), '2026-11-30');
    assert.equal(notYet.snapshotToday, false);
    assert.equal(notYet.servable, true, 'the first player of the day can still build it');

    const short = await checkV3DailyRoster(countingClient({
        'trivia_roster_profiles:row': profileRow,
        trivia_eligible_question_pool_v1: 9,
    }), '2026-11-30');
    assert.equal(short.servable, false);

    const failed = await checkV3DailyRoster(countingClient({}, { errorFor: 'trivia_roster_snapshots' }), '2026-11-30');
    assert.equal(failed.servable, false);
    assert.ok(failed.error);
});

// ---------------------------------------------------------------------------
// 7. OpenClaw: the dead workers generator is not scheduled or routed
// ---------------------------------------------------------------------------

test('7. /api/cron/generate-trivia-questions is neither scheduled nor routed; the audit and monitor stay', () => {
    const dispatcher = read('scripts/openclaw-cron-dispatcher.py');
    assert.doesNotMatch(dispatcher, /^\s*\('\/api\/cron\/generate-trivia-questions'\s*,/m, 'no schedule');
    assert.doesNotMatch(dispatcher, /^\s*'\/api\/cron\/generate-trivia-questions'\s*:/m, 'no workers route');
    for (const path of ['/api/cron/trivia-quality-audit', '/api/cron/trivia-pool-monitor']) {
        const escaped = path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        assert.match(dispatcher, new RegExp(`^\\s*\\('${escaped}'\\s*,`, 'm'), `${path} stays scheduled`);
        assert.match(dispatcher, new RegExp(`^\\s*'${escaped}'\\s*:`, 'm'), `${path} stays routed`);
    }
});

// ---------------------------------------------------------------------------
// 8. A retired job's frozen cron_health_log row reads as retired
// ---------------------------------------------------------------------------

test('8. trivia-tournament-tick is retired in the cron-health monitor and can never write a new row', async () => {
    const tick = read('pages/api/cron/trivia-tournament-tick.js');
    assert.doesNotMatch(tick, /withCronHealth/);
    const { module } = loadSurface('pages/api/admin/cron-health.js', {
        mocks: {
            '../../../src/lib/supabaseServerClient': {
                createClient: () => ({
                    from(table) {
                        const q = {
                            select() { return q; },
                            eq() { return q; },
                            maybeSingle: async () => ({ data: { role: 'admin' }, error: null }),
                            order: async () => ({
                                data: table === 'cron_health_log'
                                    ? [{ cron_name: 'trivia-tournament-tick', last_run_at: '2026-09-07T04:41:16Z', last_status: 'error', error_message: 'http_503' }]
                                    : [],
                                error: null,
                            }),
                        };
                        return q;
                    },
                }),
            },
            '../../../src/lib/adminSecondFactor.js': { withAdminSecondFactor: (handler) => handler },
            '../../../src/lib/apiRateLimit': { rateLimit: async () => null },
            '../../../src/lib/apiErrorHandler': { reportApiError: () => {} },
            '../../../src/lib/serverAuth': { getServerUserWithFallback: async () => ({ user: { id: 'admin' } }) },
        },
    });
    assert.ok(module.RETIRED_CRON_HEALTH_JOBS['trivia-tournament-tick']);
    const src = read('pages/api/admin/cron-health.js');
    for (const name of Object.keys(module.RETIRED_CRON_HEALTH_JOBS)) {
        assert.doesNotMatch(src, new RegExp(`name: '${name}'`), `${name} is not health-checked`);
    }
    const res = response();
    await module.default({ method: 'GET', headers: {}, query: {} }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.overallHealth, 'NO_TELEMETRY', 'a retired row is not telemetry');
    assert.ok(res.body.retired.some(r => r.name === 'trivia-tournament-tick'));
    assert.ok(res.body.crons.every(c => c.name !== 'trivia-tournament-tick' && c.healthy !== false));
});
