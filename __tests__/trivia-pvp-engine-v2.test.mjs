import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import {
    PVP_HORSE_WAIT_MAX_SECONDS,
    PVP_HORSE_WAIT_MIN_SECONDS,
    pvpSearchAlignDelayMs,
    parsePvpHistoryQuery,
    parseJoinBody,
    parseTicketId,
    pvpErrorStatus,
    toPvpDto,
    toPvpHistoryDto,
    toPvpQuoteDto,
} from '../src/lib/trivia/pvpMatchmakingPolicy.mjs';

const ROOT = process.cwd();
const read = (file) => readFileSync(join(ROOT, file), 'utf8');
const migration = (suffix) => {
    const name = readdirSync(join(ROOT, 'supabase/migrations')).find((f) => f.endsWith(suffix));
    assert.ok(name, `migration *${suffix} must exist`);
    return read(`supabase/migrations/${name}`);
};
const engineSql = migration('_trivia_p5_pvp_engine.sql');
const capSql = migration('_trivia_p5_pvp_settlement_cap_exemption.sql');
const quoteBindingSql = migration('_trivia_p7_pvp_quote_join_binding.sql');
const historySql = migration('_trivia_p7_pvp_history_receipts.sql');
const horse30sSql = migration('_trivia_pvp_30s_horse_and_full_nightly_bracket.sql');
const handler = read('src/lib/trivia/pvpApiHandler.js');
const ROUTES = ['quote', 'join', 'status', 'heartbeat', 'resume', 'cancel', 'history'];
const U = '11111111-1111-4111-8111-111111111111';

test('the horse window is the product contract, not configuration', () => {
    assert.equal(PVP_HORSE_WAIT_MIN_SECONDS, 15);
    assert.equal(PVP_HORSE_WAIT_MAX_SECONDS, 30);
    assert.match(engineSql, /horse_wait_seconds IS NOT NULL AND horse_wait_seconds BETWEEN 20 AND 45/);
    assert.match(horse30sSql, /horse_wait_seconds IS NOT NULL AND horse_wait_seconds BETWEEN 15 AND 45/);
    assert.match(engineSql, /horse_eligible_at = joined_at \+ make_interval\(secs => horse_wait_seconds\)/);
    // CSPRNG uniform draw: every value 15..30 equally likely (2^32 divisible by 16).
    assert.match(horse30sSql, /extensions\.gen_random_bytes\(4\)[\s\S]*RETURN 15 \+ \(v_n % 16\)::integer/);
    assert.match(horse30sSql, /'pvp\.standard@2'/);
    // Set once: identity and deadline are immutable, only the join authority creates a ticket.
    assert.match(engineSql, /NEW\.horse_eligible_at IS DISTINCT FROM OLD\.horse_eligible_at[\s\S]{0,80}RAISE EXCEPTION 'pvp v2 ticket identity and horse deadline are immutable'/);
    assert.match(engineSql, /'ticket:' \|\| NEW\.user_id::text[\s\S]{0,200}created only by the join authority/);
});

test('matching is human first and a horse waits for the stored deadline', () => {
    const tryMatch = engineSql.slice(engineSql.indexOf('CREATE FUNCTION public.trivia_pvp__try_match'),
        engineSql.indexOf('CREATE FUNCTION public.trivia_pvp__join_core'));
    const human = tryMatch.indexOf('trivia_pvp__create_human_match');
    const horse = tryMatch.indexOf('trivia_pvp__create_horse_match');
    assert.ok(human > 0 && horse > human, 'the human claim runs before any horse is considered');
    assert.match(tryMatch, /trivia_pvp__bucket_lock\(v_t\.stake_amount, v_t\.rules_version_id\)/);
    assert.match(tryMatch, /q\.lease_expires_at > v_now/, 'dead presence is never claimed');
    assert.match(tryMatch, /IF v_t\.lease_expires_at <= v_now THEN[\s\S]{0,80}presence_lapsed/);
    assert.match(tryMatch, /ORDER BY q\.joined_at, q\.id/, 'oldest compatible live human first');
    assert.match(tryMatch, /v_now >= v_t\.horse_eligible_at/);
    assert.match(engineSql, /p_now < v_t\.horse_eligible_at THEN[\s\S]{0,80}ticket_not_eligible_for_horse/);
});

test('horses: full fleet, persona/tier model, secret-seeded plan, no stake input, disclosed', () => {
    assert.doesNotMatch(engineSql, /LIMIT 50\b/);
    assert.match(engineSql, /trivia_pvp_horse_personas[\s\S]*horse_cooldown_seconds[\s\S]*horse_concurrency_ceiling/);
    assert.match(engineSql, /extensions\.hmac\(convert_to\(\s*'pvp-horse-plan\/1:'/);
    assert.match(engineSql, /'stake_is_input', false/);
    const sig = engineSql.slice(engineSql.indexOf('CREATE FUNCTION public.trivia_pvp__build_horse_plan('),
        engineSql.indexOf(') RETURNS jsonb', engineSql.indexOf('CREATE FUNCTION public.trivia_pvp__build_horse_plan(')));
    assert.doesNotMatch(sig, /stake/i, 'the answer plan never sees the stake');
    assert.match(engineSql, /plan_hash[\s\S]*encode\(extensions\.digest\(v_envelope::text, 'sha256'\), 'hex'\)/);
    // No model or network call anywhere in the engine: the plan is pure SQL.
    assert.doesNotMatch(engineSql, /net\.http_(post|get)|http_request|extensions\.http\b|dblink/i);
    // The horse answers through the same engine v3 RPC as a human browser.
    assert.match(engineSql, /public\.trivia_session_answer_v3\(v_s\.id, v_plan\.horse_id/);
    const dto = toPvpDto({ state: 'playing', match: { id: U, opponent: { kind: 'horse', display_name: 'Clover', is_horse: true } } });
    assert.equal(dto.match.opponent.label, 'Clover');
    // Ledger 190: the browser DTO never says the opponent is a horse.
    assert.equal('isHorse' in dto.match.opponent || 'kind' in dto.match.opponent || 'kind' in dto.match, false);
});

test('escrow and settlement go only through the Phase 2 ledger in one transaction', () => {
    assert.doesNotMatch(engineSql, /add_diamonds_to_balance\s*\(|deduct_diamonds\s*\(|UPDATE public\.profiles/);
    assert.match(engineSql, /trivia_ledger_hold\([\s\S]{0,200}'pvp_stake'/);
    assert.match(engineSql, /trivia_ledger_subsidy\([\s\S]{0,200}'horse_seat'/);
    assert.match(engineSql, /trivia_settlement_lock\('pvp_match', p_match_id\)/);
    const settle = engineSql.slice(engineSql.indexOf('CREATE FUNCTION public.trivia_pvp__settle_core'),
        engineSql.indexOf('CREATE FUNCTION public.trivia_pvp__advance_match'));
    const order = ['trivia_settlement_settle(', 'INSERT INTO public.trivia_pvp_settlement_decisions',
        "SET status = 'complete'", 'record_trivia_pvp_stats_v2(', 'trivia_close_roster_scope_v1('].map((s) => settle.indexOf(s));
    assert.ok(order.every((i, k) => i > 0 && (k === 0 || i > order[k - 1])), `settlement order ${order}`);
    assert.match(settle, /'on_wallet_refusal', 'fail'/);
    assert.match(engineSql, /pvp v2 matches settle only through trivia_pvp_settle authority/);
});

test('no browser write path and exact function ACLs are asserted inside the migration', () => {
    assert.match(engineSql, /REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role/);
    assert.match(engineSql, /GRANT EXECUTE ON FUNCTION[\s\S]*trivia_pvp_join_v2[\s\S]*TO service_role;/);
    assert.match(engineSql, /post-apply failed: browser competitive write path reopened/);
    assert.match(engineSql, /post-apply failed: trivia_pvp function ACL\/definer\/search_path drift/);
    for (const fn of ['join', 'status', 'cancel', 'settle', 'recover', 'metrics']) {
        assert.match(engineSql, new RegExp(`CREATE FUNCTION public\\.trivia_pvp_${fn}_v2[\\s\\S]{0,400}auth\\.role\\(\\)\\) IS DISTINCT FROM 'service_role'`));
    }
});

test('Phase 7 joins bind the confirmed quote before queue, match or escrow mutation', () => {
    assert.match(quoteBindingSql, /CREATE FUNCTION public\.trivia_pvp_join_v3\([\s\S]*p_expected_rules_version text/);
    assert.match(quoteBindingSql, /CREATE FUNCTION public\.trivia_pvp__join_core_v3\([\s\S]*p_expected_rules_version text/);
    assert.match(quoteBindingSql, /FROM public\.trivia_rules_current AS c[\s\S]{0,120}FOR SHARE OF c/);

    const core = quoteBindingSql.slice(
        quoteBindingSql.indexOf('CREATE FUNCTION public.trivia_pvp__join_core_v3('),
        quoteBindingSql.indexOf('CREATE FUNCTION public.trivia_pvp_join_v3('),
    );
    const compare = core.indexOf('v_rules_version IS DISTINCT FROM p_expected_rules_version');
    const insert = core.indexOf('INSERT INTO public.trivia_pvp_queue');
    const match = core.indexOf('trivia_pvp__try_match');
    assert.ok(compare > 0 && insert > compare && match > insert,
        'stale quote refusal must precede ticket creation and matching');
    assert.match(core, /v_ticket\.rules_version_id IS DISTINCT FROM p_expected_rules_version/);
    assert.match(core, /v_existing_rules_version IS DISTINCT FROM p_expected_rules_version/);
    assert.match(quoteBindingSql, /REVOKE ALL ON FUNCTION public\.trivia_pvp_join_v2\([\s\S]{0,120}service_role/);
    assert.match(quoteBindingSql, /GRANT EXECUTE ON FUNCTION public\.trivia_pvp_join_v3\([\s\S]{0,120}TO service_role/);
});

test('Phase 7 quote reports database join and horse capability without bypassing release control', () => {
    assert.match(quoteBindingSql, /CREATE FUNCTION public\.trivia_pvp_quote_v3\(p_user_id uuid\)/);
    assert.match(quoteBindingSql, /'joinsEnabled', v_cfg\.joins_enabled/);
    assert.match(quoteBindingSql, /'horseFallbackEnabled', v_cfg\.joins_enabled AND v_cfg\.horses_enabled/);
    assert.match(handler, /rpc = 'trivia_pvp_quote_v3'/);
    assert.match(handler, /rpc = 'trivia_pvp_join_v3'/);
    assert.match(handler, /p_expected_rules_version: parsed\.rulesVersion/);
    // Ledger 192: the quote never forwards horse capability; the release flag
    // gates the server-side search alignment instead.
    assert.match(handler, /toPvpQuoteDto\(data\)/);
    assert.match(handler, /pvpSearchAlignDelayMs\(data, \{ horsesAllowed \}\)/);
});

test('Phase 7 history is viewer-scoped, bounded, service-only and receipt-backed', () => {
    const historyFunction = historySql.slice(
        historySql.indexOf('CREATE FUNCTION public.trivia_pvp_history_v1'),
        historySql.indexOf('ALTER FUNCTION public.trivia_pvp_history_v1'),
    );
    assert.match(historySql, /CREATE FUNCTION public\.trivia_pvp_history_v1\(/);
    assert.match(historySql, /p_user_id IN \(m\.player1_id, m\.player2_id\)/);
    assert.match(historySql, /p_limit < 1 OR p_limit > 20[\s\S]*p_offset < 0 OR p_offset > 500/);
    assert.match(historySql, /'stake_reference'[\s\S]*'settlement_reference'[\s\S]*d\.reference_family/);
    assert.match(historySql, /'receipts', credits\.receipts/);
    assert.match(historySql, /WHEN COALESCE\(opponent\.is_horse, false\) THEN 'Smarter Horse'/);
    assert.match(historySql, /auth\.role\(\)\) IS DISTINCT FROM 'service_role'/);
    assert.match(historySql, /REVOKE ALL ON FUNCTION public\.trivia_pvp_history_v1[\s\S]*PUBLIC, anon, authenticated, service_role/);
    assert.match(historySql, /GRANT EXECUTE ON FUNCTION public\.trivia_pvp_history_v1[\s\S]*TO service_role/);
    assert.match(historySql, /search_path = ''/);
    assert.doesNotMatch(historyFunction, /'answer|question_ids|session_id|horse_plan|roster/i);
    assert.match(handler, /rpc = 'trivia_pvp_history_v2'/);
    assert.match(handler, /toPvpHistoryDto\(data\)/);
});

test('the earning-cap exemption is tight: only pvp_win moves to an uncapped engine', () => {
    assert.match(capSql, /md5\(v_def\) <> '247d01bac63a1c273019cce221ea168f'/);
    assert.match(capSql, /WHEN COALESCE\(p_transaction_type, p_type\) = 'pvp_win' THEN 'trivia_pvp'/);
    assert.match(capSql, /fn_ca_diamond_engine_of\('trivia_run'[\s\S]{0,80}<> 'trivia'/);
    assert.match(capSql, /VALUES \('trivia_pvp', NULL, NULL,/);
});

test('every PvP route is gated, authenticated and returns only the sanitized DTO', () => {
    for (const route of ROUTES) {
        const src = read(`pages/api/trivia/pvp/${route}.js`);
        assert.match(src, new RegExp(`createPvpRoute\\('${route}', \\{ serviceClient \\}\\)`));
    }
    const gate = handler.indexOf('if (!isTriviaPvpReleased(env))');
    const auth = handler.indexOf('getServerUserWithFallback(req, sb)');
    const rpc = handler.indexOf('sb.rpc(rpc, args)');
    assert.ok(gate > 0 && auth > gate && rpc > auth, 'gate, then auth, then the RPC');
    assert.match(handler, /rejectUnavailableTriviaPvp\(res\)/);
    assert.match(handler, /p_user_id: user\.id/);
    assert.doesNotMatch(handler, /body\.(userId|user_id|opponent|winner|score|amount)/);
    assert.doesNotMatch(handler, /\.from\(/, 'routes never read tables directly');
    assert.match(handler, /toPvpDto\(data\)/);
    assert.match(handler, /areTriviaPvpHorsesReleased\(env\)/);
});

test('transport validation and DTO allowlist', () => {
    assert.deepEqual(parseJoinBody({ stake: 25, clientNonce: U, rulesVersion: 'pvp.standard@1' }), {
        ok: true, stake: 25, clientNonce: U, rulesVersion: 'pvp.standard@1',
    });
    assert.equal(parseJoinBody({ stake: 30, clientNonce: U, rulesVersion: 'pvp.standard@1' }).error, 'invalid_stake');
    assert.equal(parseJoinBody({ stake: '25', clientNonce: 'x', rulesVersion: 'pvp.standard@1' }).error, 'invalid_client_nonce');
    assert.equal(parseJoinBody({ stake: 25, clientNonce: U }).error, 'invalid_rules_version');
    assert.equal(parseJoinBody({ stake: 25, clientNonce: U, rulesVersion: 'pvp.other@1' }).error, 'invalid_rules_version');
    assert.equal(parseTicketId(undefined), null);
    assert.equal(parseTicketId('nope'), undefined);
    assert.deepEqual(parsePvpHistoryQuery({}), { ok: true, limit: 10, offset: 0 });
    assert.deepEqual(parsePvpHistoryQuery({ limit: '20', offset: '500' }), { ok: true, limit: 20, offset: 500 });
    assert.equal(parsePvpHistoryQuery({ limit: 21 }).error, 'invalid_pagination');
    assert.equal(parsePvpHistoryQuery({ offset: -1 }).error, 'invalid_pagination');
    assert.equal(pvpErrorStatus('insufficient_diamonds'), 402);
    assert.equal(pvpErrorStatus('pvp_joins_paused'), 503);
    assert.equal(pvpErrorStatus('rules_quote_stale'), 409);
    assert.equal(pvpErrorStatus('match_quarantined'), 409);
    assert.equal(pvpErrorStatus('treasury_unavailable'), 503);
    const rawSearching = {
        success: true, state: 'searching', server_now: '2026-09-30T00:00:00Z', poll_after_ms: 2000, heartbeat_seconds: 5,
        ticket: { id: U, status: 'waiting', stake: 25, horse_wait_seconds: 31, horse_eligible_at: '2026-09-30T00:00:04Z',
                  presence: 'live', horse_fallback_enabled: true, queue_position: 3, other_user_id: U },
        match: null, plan: [{ c: true }], answer_key: [1], roster: [U],
    };
    const dto = toPvpDto(rawSearching);
    assert.equal(dto.state, 'searching');
    // Ledger 192: the search widening instant stays on the server, and the
    // searching poll is the plain heartbeat, never shortened toward it.
    assert.doesNotMatch(JSON.stringify(dto.ticket), /horse/i);
    assert.equal(dto.pollAfterMs, 5000);
    for (const leak of ['plan', 'answer_key', 'roster']) assert.equal(leak in dto, false);
    assert.equal('queue_position' in dto.ticket || 'other_user_id' in dto.ticket, false);
    assert.throws(() => toPvpDto({ state: 'nonsense' }), /invalid_pvp_state/);
    assert.throws(() => toPvpDto({}), /invalid_pvp_state/);
    assert.throws(() => toPvpDto(null), /invalid_pvp_state/);
    assert.throws(() => toPvpDto({ state: 'searching' }), /invalid_pvp_dto/);
    assert.throws(() => toPvpDto({ state: 'search_ended', ticket: { id: 'invalid' } }), /invalid_pvp_dto/);
    for (const state of ['dealing', 'playing', 'waiting', 'settling']) {
        assert.throws(() => toPvpDto({ state }), /invalid_pvp_dto/, state);
    }
    assert.throws(() => toPvpDto({ state: 'result', match: { id: U } }), /invalid_pvp_dto/);
    assert.throws(() => toPvpDto({
        state: 'result',
        match: { id: U },
        result: { outcome: 'win', decision: 'win', stake_reference: 'stake' },
    }), /invalid_pvp_dto/);
    assert.throws(() => toPvpDto({
        state: 'result',
        match: { id: U },
        result: {
            outcome: 'loss',
            decision: 'win',
            stake_reference: 'pvp_stake_match_player',
            settlement_reference: 'pvp_settlement_match',
            settled_at: '2026-09-30T00:01:00Z',
        },
    }), /invalid_pvp_dto/, 'terminal receipts must be an explicit array even when empty');
    const resultDto = toPvpDto({
        state: 'result',
        match: { id: U },
        result: {
            outcome: 'loss',
            decision: 'win',
            receipts: [],
            stake_reference: 'pvp_stake_match_player',
            settlement_reference: 'pvp_settlement_match',
            settled_at: '2026-09-30T00:01:00Z',
        },
    });
    assert.equal(resultDto.result.settlementReference, 'pvp_settlement_match');
    assert.equal(pvpSearchAlignDelayMs(rawSearching, { horsesAllowed: true }), 4025);
    assert.equal(pvpSearchAlignDelayMs(rawSearching, { horsesAllowed: false }), 0);
    assert.equal(pvpSearchAlignDelayMs({ ...rawSearching, ticket: { ...rawSearching.ticket, presence: 'lapsed' } }, { horsesAllowed: true }), 0);
    assert.equal(pvpSearchAlignDelayMs({ ...rawSearching, ticket: { ...rawSearching.ticket, horse_fallback_enabled: false } }, { horsesAllowed: true }), 0);

    const rawQuote = {
        serverNow: '2026-10-05T12:00:00Z', balance: 80, rulesVersion: 'pvp.standard@1',
        joinsEnabled: true, horseFallbackEnabled: true,
        stakes: [{ stake: 25, pot: 50, rake: 5, possibleReturn: 45, netWin: 20, secret: 'drop' }],
        questionCount: 20, humanFirst: true, horseWaitSeconds: { min: 20, max: 45 },
        horseLabel: 'anything', cancellation: 'search_only_before_match', tie: 'stake_refund', secret: 'drop',
    };
    const quote = toPvpQuoteDto(rawQuote);
    assert.deepEqual(quote.stakes[0], { stake: 25, pot: 50, rake: 5, possibleReturn: 45, netWin: 20 });
    assert.equal(quote.joinsEnabled, true);
    // Ledger 192: no horse capability or wait window is quoted.
    assert.equal('horseFallbackEnabled' in quote || 'horseWaitSeconds' in quote, false);
    // Ledger 190: no house label or human-first flag reaches a browser.
    assert.equal('horseLabel' in quote || 'humanFirst' in quote, false);
    assert.equal('secret' in quote, false);

    const history = toPvpHistoryDto({
        server_now: '2026-10-05T12:00:00Z', total: 1, offset: 0, limit: 10,
        items: [{
            settled_at: '2026-10-05T11:59:00Z', rules_version_id: 'pvp.standard@1',
            opponent: { kind: 'horse', is_horse: true, display_name: 'Hidden Horse Name', horse_id: U },
            outcome: 'win', decision: 'win', forfeit: false, my_correct: 14, opponent_correct: 12,
            stake: 25, pot: 50, rake: 5, payout: 45, net: 20,
            receipts: [{ reference: 'pvp_match_win_ref', kind: 'pvp_win', amount: 45, wallet_id: U }],
            stake_reference: 'pvp_stake_ref', settlement_reference: 'pvp_settlement_ref',
            match_id: U, session_id: U, answer_key: [1],
        }],
    });
    assert.equal(history.items[0].opponent.displayName, 'Player');
    assert.equal(history.items[0].opponent.label, 'Player');
    assert.equal(history.items[0].stakeReference, 'pvp_stake_ref');
    assert.deepEqual(history.items[0].receipts[0], { reference: 'pvp_match_win_ref', kind: 'pvp_win', amount: 45 });
    for (const leak of ['match_id', 'session_id', 'answer_key']) assert.equal(leak in history.items[0], false);
});

test('retired browser-owned PvP matchmaking authority cannot return', () => {
    assert.equal(existsSync(join(ROOT, 'src/services/pvpMatchmaking.js')), false,
        'the direct browser queue and match writer must remain deleted');

    const runtimeFiles = [
        'pages/hub/trivia/pvp.js',
        'src/components/trivia/pvp/PvpCompetitiveExperience.jsx',
    ];
    for (const file of runtimeFiles) {
        const source = read(file);
        assert.doesNotMatch(source, /services\/pvpMatchmaking|joinMatchmakingQueue|leaveMatchmakingQueue|findMatch\(/,
            `${file} must use only the server-authoritative PvP API`);
    }
});

test('legacy PvP paths cannot move money on a v2 match', () => {
    const start = read('pages/api/trivia/session-start.js');
    assert.match(start, /if \(match\.engine_version\) \{\s*return serveV2PvpSeat\(res, sb, userId, match\);/);
    const serve = start.slice(start.indexOf('async function serveV2PvpSeat'), start.indexOf('async function reloadPvpDurableBinding'));
    assert.doesNotMatch(serve, /create_trivia_pvp_session_v2|add_diamonds|trivia_ledger|\.insert\(|\.update\(/);
    assert.match(serve, /rpc\('trivia_session_view_v3'/);
    const settle = read('pages/api/trivia/pvp-settle-match.js');
    assert.match(settle, /if \(match\.engine_version\) \{[\s\S]{0,200}rpc\('trivia_pvp_settle_v2'/);
    const cron = read('pages/api/cron/pvp-settle.js');
    assert.match(cron, /\.is\('engine_version', null\)/);
    assert.match(cron, /rpc\('trivia_pvp_recovery_run_v1'/);
    assert.doesNotMatch(cron, /rpc\('trivia_pvp_recover_v2'/);
});

test('history and rivalry v2 have one viewer scope and a shared opaque identity', () => {
    const sql = migration('_trivia_pvp_settled_rivalries.sql');
    const membership = sql.slice(sql.indexOf('CREATE FUNCTION public.trivia_pvp__settled_rows'), sql.indexOf('CREATE FUNCTION public.trivia_pvp_history_v2'));
    assert.match(membership, /p_user_id IN \(m.player1_id, m.player2_id\)/);
    assert.match(membership, /trivia_pvp_settlement_decisions/);
    assert.match(membership, /credits.amount - m.stake_amount/);
    assert.match(membership, /'player_credit'/);
    assert.doesNotMatch(membership, /horse_side|match_kind|NOT .*is_horse|is_horse IS FALSE/);
    assert.equal(sql.match(/FROM public.trivia_pvp__settled_rows\(p_user_id\)/g).length, 2);
    assert.equal(sql.match(/auth.role\(\)\) IS DISTINCT FROM 'service_role'/g).length, 2);
    assert.match(sql, /GRANT EXECUTE ON FUNCTION public.trivia_pvp_history_v2[\s\S]*trivia_pvp_rivalries_v2\(uuid,integer\) TO service_role/);
    assert.match(sql, /SELECT \* FROM filtered ORDER BY completed_at DESC, match_id DESC LIMIT p_limit OFFSET p_offset/);
    assert.match(sql, /strpos\(lower\(display_name\), lower\(btrim\(p_search\)\)\)/);
    assert.match(sql, /'my_session_id', max\(session_id::text\) FILTER \(WHERE mine\)/);
    assert.match(sql, /max\(a.answered_at\) - min\(a.opened_at\)/);
    assert.doesNotMatch(sql, /'opponent_session_id'|'opponentId'|'correct_index'/);
    assert.match(handler, /p_user_id: user.id, p_limit: parsed.limit, p_offset: parsed.offset/);
    assert.match(handler, /p_search: parsed.q \?\? null, p_opponent_key: parsed.opponentKey \?\? null/);
});

test('history search and paging reject invalid input and keep the filtered totals past the first page', () => {
    const opponentKey = 'b'.repeat(64);
    assert.deepEqual(parsePvpHistoryQuery({ q: ' Ace%_ ', opponentKey, offset: '501' }),
        { ok: true, q: 'Ace%_', opponentKey, limit: 10, offset: 501 });
    for (const invalid of [{ q: ['Ace'] }, { q: 'a'.repeat(65) }, { q: '\u0000' }, { opponentKey: U },
        { opponentKey: [opponentKey] }, { offset: '2147483648' }]) {
        assert.equal(parsePvpHistoryQuery(invalid).ok, false);
    }
    const summary = { played: 503, wins: 120, losses: 380, ties: 3, netDiamonds: -17 };
    const history = toPvpHistoryDto({ total: 503, offset: 510, items: [], summary: { ...summary, rawId: U } });
    assert.deepEqual(history.summary, summary);
    assert.equal(history.total, 503);
    assert.deepEqual(history.items, []);
});

test('a named seat survives match, settlement and history without exposing private session data', async () => {
    const { buildPvpRivalryCards, resolvePvpOpponentKey } = await import('../src/lib/trivia/pvpRivalriesModel.mjs');
    const { sanitizePvpResume } = await import('../src/lib/trivia/competitiveLobbyModel.mjs');
    const rows = [];
    for (const is_horse of [true, false]) {
        const key = (is_horse ? 'a' : 'b').repeat(64);
        const opponent = { display_name: ' River7 ', is_horse, opponent_key: key, avatar_url: '/pic.jpg', id: U };
        const match = { id: U, opponent, me: { display_name: 'Ace7', avatar_url: '/me.jpg' } };
        const result = {
            outcome: 'win', decision: 'win', receipts: [], stake_reference: 'stake', settlement_reference: 'settled',
            settled_at: '2026-12-16T00:00:00Z', my_answer_ms: 5300, my_answer_count: 2,
            opponent_answer_ms: 7500, opponent_answer_count: 3, opponent_session_id: U,
        };
        const live = toPvpDto({ state: 'playing', match, result });
        assert.equal(live.result, null);
        assert.equal(sanitizePvpResume(live).match.opponent.label, 'River7');
        assert.equal(live.match.me.displayName, 'Ace7');
        assert.equal(live.match.me.avatarUrl, '/me.jpg');
        const settled = toPvpDto({ state: 'result', match, result });
        const [row] = toPvpHistoryDto({ items: [{ ...result, opponent, my_session_id: U }] }).items;
        assert.equal(row.mySessionId, U);
        for (const seat of [live.match.opponent, settled.match.opponent, row.opponent]) {
            assert.equal(seat.displayName, 'River7');
            assert.equal(seat.label, 'River7');
            assert.equal(seat.avatarUrl, '/pic.jpg');
            assert.equal(resolvePvpOpponentKey(seat), key);
            assert.equal('id' in seat, false);
        }
        for (const stats of [settled.result, row]) {
            assert.equal(stats.myAnswerMs, 5300);
            assert.equal(stats.myAnswerCount, 2);
            assert.equal(stats.opponentAnswerMs, 7500);
            assert.equal(stats.opponentAnswerCount, 3);
            assert.doesNotMatch(JSON.stringify(stats), /opponent_session_id|opponentSessionId/);
        }
        rows.push(row);
    }
    const cards = buildPvpRivalryCards(rows);
    assert.equal(cards.length, 2);
    assert.equal(new Set(cards.map((card) => card.opponentKey)).size, 2);
    assert.ok(cards.every((card) => card.opponentName === 'River7' && !card.opponentId));
    const [bad] = toPvpHistoryDto({ items: [{ opponent: { opponent_key: U, avatar_url: 'javascript:alert(1)' } }] }).items;
    assert.equal(bad.opponent.opponentKey, null);
    assert.equal(bad.opponent.avatarUrl, null);
});

test('offline choice qualification cannot use answer keys, silently guess or certify play', async () => {
    const { assessChoiceCoverage, sampleBlindChoices } = await import('../scripts/trivia/pvp-choice-qualification.mjs');
    const coverage = read('scripts/trivia/pvp-choice-coverage.sql');
    assert.match(coverage, /trivia_p3_candidates_v1\('pvp.standard\/roster@1'/);
    assert.match(coverage, /count\(DISTINCT s.user_id\)/);
    assert.match(coverage, /v.independent >= 5/);
    assert.doesNotMatch(coverage, /correct_index|is_correct|stake_amount|winner_id/i);
    // Upper bound observed 2026-12-16 UTC, before removing either participant.
    assert.equal(assessChoiceCoverage({ candidates: 11804, supported: 5, roster_size: 20 }), 'insufficient_for_one_roster');
    assert.equal(assessChoiceCoverage({ candidates: 21, supported: 20, roster_size: 20 }), 'incomplete_pool');
    assert.equal(assessChoiceCoverage({ candidates: 20, supported: 20, roster_size: 20 }), 'requires_independent_calibration');
    assert.throws(() => assessChoiceCoverage({ candidates: 5, supported: 6, roster_size: 20 }), /invalid_coverage/);
    assert.deepEqual(sampleBlindChoices([[0, 5], [2, 0, 3], [1, 2, 2, 0]], [0, 0.4, 0.999]), [1, 2, 2]);
    const sampled = Array.from({ length: 100 }, (_, i) => sampleBlindChoices([[0, 2, 1, 2]], [i / 100])[0]);
    assert.deepEqual([0, 1, 2, 3].map((n) => sampled.filter((x) => x === n).length), [0, 40, 20, 40]);
    assert.throws(() => sampleBlindChoices([[0, 5], [2, 2]], [0, 0]), /insufficient_ballots/);
    assert.throws(() => sampleBlindChoices([Object.assign([1, 4], { correctIndex: 1 })], [0]), /invalid_ballots/);
    for (const row of [[1, -1, 5], [1.5, 4], [5], { counts: [1, 4], stake: 50 }]) {
        assert.throws(() => sampleBlindChoices([row], [0]), /invalid_ballots/);
    }
    assert.throws(() => sampleBlindChoices([[1, 4]], [1]), /invalid_ballots/);
});

import { summarizeSeries, division, elapsed, avatarSource, scorePercent } from '../src/components/trivia/pvp/pvpProgress.mjs';

test('Series lock at two or three wins, count ties without awarding them and deduplicate settlement replay', () => {
    const rows = ['win','loss','tie','loss','win','win','loss'].map((outcome,i) => ({outcome,settlementReference:'m'+i}));
    assert.deepEqual(summarizeSeries([rows[0], ...rows.slice(0,3)],3),
        {wins:1,losses:1,ties:1,closed:false,decider:true});
    assert.deepEqual(summarizeSeries(rows.slice(0,4),3), {wins:1,losses:2,ties:1,closed:true,decider:false});
    assert.deepEqual(summarizeSeries(rows.slice(0,6),3), {wins:2,losses:0,ties:0,closed:true,decider:false});
    assert.deepEqual(summarizeSeries(rows.slice(0,6),5), {wins:3,losses:2,ties:1,closed:true,decider:false});
    assert.deepEqual(summarizeSeries([...rows,{outcome:'win'},{matchId:'other',outcome:'refund'}],5),
        {wins:0,losses:1,ties:0,closed:false,decider:false});
    assert.throws(()=>summarizeSeries(rows,4),RangeError);
});

test('Progress projections reject missing scores, invalid clocks and unsafe avatar URLs', () => {
    assert.deepEqual([5,6,14,15,29,30].map(division),['Open','Silver','Silver','Platinum','Platinum','Diamond']);
    assert.equal(elapsed(1251),'1.3s');
    for (const value of [null, undefined, -1, NaN, Infinity]) {
        assert.equal(elapsed(value),'No Recorded Time');
        assert.equal(scorePercent(value,20),null);
    }
    assert.equal(scorePercent(0,20),0);
    assert.equal(scorePercent(17,20),85);
    assert.equal(scorePercent(21,20),null);
    assert.equal(scorePercent(1,0),null);
    assert.equal(avatarSource('/avatars/a.png'),'https://smarter.poker/avatars/a.png');
    for (const value of ['//untrusted.invalid','javascript:alert(1)','https://x@smarter.poker','http://smarter.poker']) assert.equal(avatarSource(value),null);
});

test('Season route is viewer-bound and settled only. Practice and history cannot mutate the original match', () => {
    const season = read('pages/api/trivia/pvp/season.js');
    const sql = read('supabase/migrations/20261217000400_trivia_pvp_season.sql');
    const ui = read('src/components/trivia/pvp/PvpCompetitiveExperience.jsx');
    const center = read('src/components/trivia/pvp/PvpMatchCenter.jsx');
    assert.match(season,/getServerUserWithFallback[\s\S]+p_user_id:\s*user.id/);
    assert.doesNotMatch(season,/req\.(query|body)/);
    assert.match(sql,/auth.role\(\) IS DISTINCT FROM 'service_role'/);
    assert.match(sql,/d.decision_kind IN \('win','tie'\)/);
    assert.match(sql,/a.server_voided_at IS NULL/);
    assert.match(sql,/count\(\*\)>=5 THEN round\(avg\(score\)/);
    assert.doesNotMatch(sql,/\b(INSERT|DELETE|UPDATE|TRUNCATE)\b/i);
    assert.match(ui,/isSettledResult && effectiveReviewSessionId[\s\S]+<Practice/);
    assert.match(ui,/onReview\(item.mySessionId\)/);
    assert.doesNotMatch(center,/session-answer|session-submit|request\(['"]join/);
    assert.doesNotMatch(ui,/data-pvp-rematch-kind|user\?\.email/);
});

test('The next match queue reuses the same durable join path after an ambiguous transport failure', () => {
    const source = read('src/components/trivia/pvp/PvpCompetitiveExperience.jsx');
    assert.equal(source.match(/requestPvp\('join'/g)?.length,1);
    assert.equal(source.match(/joinNonceRef.current = createPvpClientNonce/g)?.length,1);
    assert.match(source,/const handleInstantRematch[\s\S]+return handleJoin\(stake\)/);
    assert.match(source,/if \(!joinNonceRef.current\) joinNonceRef.current = createPvpClientNonce/);
});
