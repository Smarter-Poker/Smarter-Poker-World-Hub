import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import {
    ADMIN, OTHER, ADMIN_ROUTE_SECRET, BASE_ENV, SIGNING_SECRET,
    bearerFor, fakeReq, fakeRes, loadMiddleware, loadRoute, withEnv,
} from './helpers/admin-second-factor-harness.mjs';
import { _setAdminSecondFactorDepsForTests, withAdminSecondFactor } from '../src/lib/adminSecondFactor.js';
import { mintMfaProofToken } from '../src/lib/adminMfaProof.js';
import * as realMfaGate from '../src/lib/mfaGate.js';
import { WAVE_K_QUESTIONS } from '../scripts/trivia/seed-wave-k-plo-mixed-tda-bank.mjs';
import {
    TRIVIA_OPERATOR_ACTIONS,
    TRIVIA_PHYSICAL_SIGNOFF_GATE_KEYS,
    parseOperationsActionRequest,
} from '../src/lib/trivia/operationsSnapshot.mjs';

const ROOT = process.cwd();
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const MIGRATION = 'supabase/migrations/20261126053500_trivia_launch_gate_signoff_action.sql';
const OPS_API = 'pages/api/admin/trivia-operations.js';
const CURATE_API = 'pages/api/admin/trivia-pool-curate.js';

test('MFA FORTRESS LAW 1: operations and non-approval curation keep the HMAC MFA gate before mutation RPCs', () => {
    const cases = [
        [OPS_API, "client.rpc('trivia_operator_execute_v1'"],
        [CURATE_API, "client.rpc('trivia_pool_batch_curate_v1'"],
    ];
    for (const [file, mutation] of cases) {
        const src = read(file);
        assert.match(src, /import \{[^}]*requireMfaEnrolled[^}]*\} from '..\/..\/..\/src\/lib\/mfaGate'/, `${file} must import requireMfaEnrolled`);
        const gate = src.indexOf('await requireMfaEnrolled(req, client, operator.user)');
        const write = src.indexOf(mutation);
        assert.ok(gate > 0, `${file} must call requireMfaEnrolled`);
        assert.ok(write > gate, `${file} must call requireMfaEnrolled before ${mutation}`);
        assert.match(src, /if \(!mfaGate\.ok\)/);
        assert.match(src, /res\.status\(mfaGate\.status \|\| 403\)/);
        assert.match(src, /requiresMfa: true/);
        assert.match(src, /requiresEnrollment: mfaGate\.requiresEnrollment === true/);
    }
    assert.match(read(CURATE_API), /if \(action !== 'approve'\) \{\s*const mfaGate = await requireMfaEnrolled/);
});

test('MFA FORTRESS LAW 2: trusted-device parity and checked proof RPC error', () => {
    const src = read(OPS_API);
    assert.match(src, /verifyTrustedDevice\(req, operator\.user\.id\)/);
    assert.match(src, /verifyMfaCookie\(req, operator\.user\.id\)/);
    assert.match(src, /'trusted_device'/);
    assert.match(src, /method: mfaMethod/);
    assert.match(src, /mfaGate\.ok === true && Number\.isFinite\(mfaGate\.verifiedAt\)/);
    assert.match(src, /const \{ error: proofError \} = await client\.rpc\('trivia_record_mfa_write_proof_v1'/);
    assert.match(src, /if \(proofError\)/);
    assert.match(src, /\[trivia-operations\] mfa proof rpc failed:/);
});

test('MFA FORTRESS LAW 3: launch_gate_signoff migration allows only the 3 physical gates and rejects Gate 2', () => {
    const sql = read(MIGRATION);
    assert.match(sql, /'launch_gate_signoff'/);
    assert.match(sql, /v_gate_key NOT IN \('physical_ios_review', 'physical_android_review', 'physical_push_receipt'\)/);
    assert.match(sql, /'invalid_gate_key'/);
    assert.match(sql, /v_context->'roles' \? 'supervisor'/);
    assert.match(sql, /length\(v_device\) NOT BETWEEN 3 AND 120/);
    assert.match(sql, /length\(v_evidence\) NOT BETWEEN 3 AND 240/);
    assert.match(sql, /length\(v_reason\) < 12/);
    assert.match(sql, /INSERT INTO public\.trivia_launch_gate_signoffs_v1/);
    assert.match(sql, /INSERT INTO public\.trivia_operator_events_v1/);
    assert.match(sql, /idempotency_conflict/);
    assert.match(sql, /trivia_operator_execute_before_launch_signoff_v1/);
    // The only gate_key literal in the NOT IN allow-list must never include Gate 2.
    const allowList = sql.match(/v_gate_key NOT IN \(([^)]*)\)/)[1];
    assert.doesNotMatch(allowList, /operator_mfa_http_write/);
    // Migration itself must never insert sign-off rows outside the function body.
    const outsideFn = sql.split('$function$')[0] + sql.split('$function$').slice(2).join('');
    assert.doesNotMatch(outsideFn, /INSERT INTO public\.trivia_launch_gate_signoffs_v1/);
    assert.doesNotMatch(sql, /ALTER TABLE public\.trivia_launch_gate_signoffs_v1/);
});

test('MFA FORTRESS LAW 3b: parser and UI wire launch_gate_signoff for the 3 physical keys only', () => {
    assert.deepEqual([...TRIVIA_PHYSICAL_SIGNOFF_GATE_KEYS], ['physical_ios_review', 'physical_android_review', 'physical_push_receipt']);
    assert.equal(TRIVIA_OPERATOR_ACTIONS.launch_gate_signoff.roleRequired, 'supervisor');
    const base = {
        requestKey: 'signoff-request-0001',
        action: 'launch_gate_signoff',
        reason: 'Verified on physical hardware',
        targetId: null,
    };
    const good = { gateKey: 'physical_ios_review', device: 'iPhone 15 iOS 19', evidenceRef: 'ticket-1234' };
    assert.equal(parseOperationsActionRequest({ ...base, payload: good }).ok, true);
    for (const gateKey of ['operator_mfa_http_write', 'nope', '']) {
        assert.equal(parseOperationsActionRequest({ ...base, payload: { ...good, gateKey } }).error, 'invalid_gate_key');
    }
    assert.equal(parseOperationsActionRequest({ ...base, payload: { ...good, device: 'ab' } }).error, 'invalid_device');
    assert.equal(parseOperationsActionRequest({ ...base, payload: { ...good, evidenceRef: 'x' } }).error, 'invalid_evidence_ref');
    assert.equal(parseOperationsActionRequest({ ...base, reason: 'too short', payload: good }).error, 'invalid_reason');
    assert.equal(parseOperationsActionRequest({ ...base, payload: { ...good, extra: 1 } }).error, 'invalid_payload_field');

    const ui = read('pages/admin/trivia-operations.js');
    assert.match(ui, /Physical Device Human Sign-Off/);
    assert.match(ui, /action: 'launch_gate_signoff'/);
    assert.match(ui, /physical_ios_review/);
    assert.match(ui, /physical_android_review/);
    assert.match(ui, /physical_push_receipt/);
    assert.doesNotMatch(ui, /<option value="operator_mfa_http_write"/);
    assert.match(ui, /isSupervisor/);
});

test('MFA FORTRESS LAW 4: trivia-pool-status fails closed without the service key and returns 403 for authenticated non-operators', () => {
    const src = read('pages/api/admin/trivia-pool-status.js');
    assert.doesNotMatch(src, /NEXT_PUBLIC_SUPABASE_ANON_KEY/);
    assert.match(src, /process\.env\.SUPABASE_SERVICE_ROLE_KEY/);
    assert.match(src, /if \(!url \|\| !key\) return null/);
    assert.match(src, /status\(503\)\.json\(\{ success: false, error: 'server_misconfigured' \}\)/);
    assert.match(src, /access === 'forbidden'/);
    assert.match(src, /status\(403\)\.json\(\{ success: false, error: 'trivia_operator_required' \}\)/);
    const forbid = src.indexOf("access === 'forbidden'");
    const secret = src.indexOf('requireAdminSecret(req, res');
    assert.ok(forbid > 0 && secret > forbid, '403 must be decided before the 401 machine-secret fallback');
});

test('MFA FORTRESS LAW 5: both admin pages route enrollment vs step-up', () => {
    for (const [file, page] of [['pages/admin/trivia-operations.js', 'trivia-operations'], ['pages/admin/trivia-pool.js', 'trivia-pool']]) {
        const src = read(file);
        assert.match(src, /requiresEnrollment === true/, `${file} must read requiresEnrollment`);
        assert.ok(src.includes(`/auth/mfa?enroll=1&next=%2Fadmin%2F${page}`), `${file} must link to MFA enrollment`);
        assert.ok(src.includes(`/auth/mfa?stepup=1&next=%2Fadmin%2F${page}`), `${file} must keep step-up link`);
    }
});

// Owner policy, 2026-12-14: only question preview/save and approval no longer
// require a second factor. Exercise the actual edge, wrapper, handler, validators
// and MFA verifier; double only identity/database I/O and unrelated diagnostics.
const EDIT_PATH = '/api/admin/trivia-question-edit';
const CURATE_PATH = '/api/admin/trivia-pool-curate';
const CURATOR = '33333333-3333-4333-8333-333333333333';
const QUESTION = '44444444-4444-4444-8444-444444444444';
const RECEIPT = '55555555-5555-4555-8555-555555555555';
const REVISION = '66666666-6666-4666-8666-666666666666';
const reason = 'Human-reviewed correction approved for this exact question version.';
const editBody = (action = 'save') => ({ ...WAVE_K_QUESTIONS[0], action, questionId: QUESTION, reason });
const approveBody = (action = 'approve') => ({ action, questionIds: [QUESTION], reason });
const CONTENT_ENV = { ...BASE_ENV, NEXT_PUBLIC_SUPABASE_URL: 'https://trivia-policy.test' };

async function contentHarness() {
    const state = {
        calls: [], factorReads: 0, authUnavailable: false, contextError: null,
        observer: false, factor: { enabled: false, proof_epoch: 4 },
        question: { ...WAVE_K_QUESTIONS[0], id: QUESTION }, rpcError: null, rpcResult: null,
    };
    const userFor = (req) => [ADMIN, OTHER, CURATOR].find((id) => req?.headers?.authorization === bearerFor(id));
    const getUser = async (req) => {
        if (state.authUnavailable) return { user: null, unavailable: true, status: 503 };
        const id = userFor(req);
        return { user: id ? { id } : null };
    };
    const contextFor = (id) => id === CURATOR
        ? { allowed: true, roles: [state.observer ? 'observer' : 'question_curator'], capabilities: ['snapshot'] }
        : { allowed: false, roles: [], capabilities: [] };
    const client = {
        from(table) {
            let selectedId;
            const builder = {
                select() { return builder; },
                eq(_column, value) { selectedId = value; return builder; },
                async maybeSingle() {
                    if (table === 'profiles') return { data: { is_admin: selectedId === ADMIN, role: 'player' }, error: null };
                    if (table === 'user_mfa_factors') { state.factorReads += 1; return { data: state.factor, error: null }; }
                    if (table === 'trivia_questions') return { data: state.question, error: null };
                    throw new Error(`Unexpected single-row read ${table}`);
                },
                in(_column, ids) {
                    assert.equal(table, 'trivia_questions');
                    assert.ok(ids.length <= 50, 'approval validation remains bounded');
                    return { then(resolve, reject) { return Promise.resolve({ data: [state.question], error: null }).then(resolve, reject); } };
                },
            };
            return builder;
        },
        async rpc(name, args) {
            state.calls.push({ name, args });
            if (name === 'trivia_operator_context_v1') return { data: contextFor(args.p_operator_id), error: state.contextError };
            assert.ok(['trivia_operator_edit_question_v2', 'trivia_pool_batch_curate_v2'].includes(name), `unexpected mutation ${name}`);
            if (state.rpcError) return { data: null, error: state.rpcError };
            if (state.rpcResult) return { data: state.rpcResult, error: null };
            return { data: {
                success: true, receipt_id: RECEIPT, revision_id: REVISION, revision_no: 2,
                question_id: QUESTION, review_effect: 'verified', action: args.p_action,
                requested_count: 1, affected_count: 1, full_reviews_recorded: 1,
                released_quarantine_count: args.p_action === 'approve' ? 1 : 0,
            }, error: null };
        },
    };
    const deps = {
        env: process.env, now: () => Date.now(), getUser,
        loadProfile: async (id) => ({ is_admin: id === ADMIN, role: 'player' }),
        loadFactor: async () => { state.factorReads += 1; return state.factor; },
    };
    _setAdminSecondFactorDepsForTests(deps);
    const common = {
        doubles: {
            '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
            '../../../src/lib/apiErrorHandler': { reportApiError: () => {} },
            '../../../src/lib/mfaGate': realMfaGate,
            '../../../src/lib/serverAuth': { getServerUserWithFallback: getUser },
            '../../../src/lib/supabaseServerClient': { createClient: () => client },
        },
        real: [
            '../../../src/lib/trivia/operationsSnapshot.mjs',
            '../../../src/lib/trivia/pokerHandTruthEvaluator.mjs',
            '../../../src/lib/trivia/questionQualityAudit.mjs',
            '../../../src/lib/trivia/socialGrowthHelpers.mjs',
            '../../../src/lib/trivia/trainingSpotMap.mjs',
            '../../../src/lib/triviaValidator.js',
        ],
    };
    const edit = (await loadRoute('pages/api/admin/trivia-question-edit.js', common)).default;
    const curate = (await loadRoute(CURATE_API, common)).default;
    const edge = await loadMiddleware();
    return {
        state, deps,
        mutations: () => state.calls.filter((call) => call.name !== 'trivia_operator_context_v1'),
        async run({ path = EDIT_PATH, route = path.startsWith(CURATE_PATH) ? 'curate' : 'edit', body = editBody(),
            method = 'POST', headers = { authorization: bearerFor(ADMIN) }, query = {} } = {}) {
            const edgeResult = await edge.call({ path, method, headers });
            if (!edgeResult.passed) return { ...edgeResult, stage: 'edge' };
            const res = fakeRes();
            const req = fakeReq({ url: path, method, headers, body, query });
            await (route === 'curate' ? curate : edit)(req, res);
            return { status: res.statusCode, body: res.body, headers: res.headers, stage: 'handler', factor: req.adminSecondFactor };
        },
    };
}

async function withContentHarness(fn) {
    await withEnv(CONTENT_ENV, async () => {
        try { await fn(await contentHarness()); }
        finally { _setAdminSecondFactorDepsForTests(null); }
    });
}

test('Trivia content policy: real admin and curator preview, save and approve without enrollment or fabricated MFA proof', async () => {
    await withContentHarness(async (h) => {
        for (const user of [ADMIN, CURATOR]) {
            const headers = { authorization: bearerFor(user) };
            const before = h.mutations().length;
            const preview = await h.run({ body: editBody(' PREVIEW '), headers });
            assert.equal(preview.status, 200, `preview for ${user} reached ${preview.stage}`);
            assert.equal(preview.body.valid, true);
            assert.equal(h.mutations().length, before, 'preview remains read-only');
            const saved = await h.run({ body: { ...editBody(' SAVE '), operatorId: OTHER, p_operator_id: OTHER }, headers });
            assert.equal(saved.status, 200);
            assert.equal(saved.body.receiptId, RECEIPT);
            assert.equal(saved.body.revisionId, REVISION);
            assert.equal(saved.body.revisionNo, 2);
            assert.equal(saved.body.reviewEffect, 'verified');
            assert.equal(saved.headers['cache-control'], 'private, no-store, max-age=0');
            assert.equal(h.mutations().at(-1).name, 'trivia_operator_edit_question_v2');
            assert.equal(h.mutations().at(-1).args.p_operator_id, user, 'body cannot select the recorded human');
            assert.equal(h.mutations().at(-1).args.p_reason, reason);
            assert.equal(h.mutations().length, before + 1, 'save neither approves nor invents an MFA receipt');
            const approved = await h.run({ path: CURATE_PATH, body: { ...approveBody(' approve '), operatorId: OTHER }, headers });
            assert.equal(approved.status, 200);
            assert.equal(approved.body.receiptId, RECEIPT);
            assert.equal(approved.body.fullReviewsRecorded, 1);
            assert.equal(approved.body.releasedQuarantineCount, 1);
            assert.equal(h.mutations().at(-1).name, 'trivia_pool_batch_curate_v2');
            assert.equal(h.mutations().at(-1).args.p_operator_id, user);
            assert.equal(h.mutations().at(-1).args.p_action, 'approve');
        }
        assert.equal(h.state.factorReads, 0, 'these operations do not depend on enrollment status');
    });
});

test('Trivia content policy: anonymous, invalid, ordinary, observer and machine-only callers cannot reach mutations', async () => {
    await withContentHarness(async (h) => {
        for (const [path, body] of [[EDIT_PATH, editBody('preview')], [EDIT_PATH, editBody()], [CURATE_PATH, approveBody()]]) {
            for (const [headers, status] of [
                [{}, 401],
                [{ authorization: 'Bearer unverified-session-0123456789012345' }, 401],
                [{ authorization: bearerFor(OTHER) }, 403],
                [{ 'x-admin-secret': ADMIN_ROUTE_SECRET }, 401],
            ]) {
                const result = await h.run({ path, body, headers });
                assert.equal(result.status, status, JSON.stringify({ path, action: body.action, stage: result.stage, status: result.status }));
            }
            h.state.observer = true;
            assert.equal((await h.run({ path, body, headers: { authorization: bearerFor(CURATOR) } })).status, 403);
            h.state.observer = false;
            h.state.contextError = { code: 'read_unavailable' };
            assert.equal((await h.run({ path, body, headers: { authorization: bearerFor(CURATOR) } })).status, 503);
            h.state.contextError = null;
        }
        h.state.authUnavailable = true;
        assert.equal((await h.run()).status, 503);
        assert.deepEqual(h.mutations(), []);
    });
});

test('Trivia content policy: real validators, ID/reason/batch limits and authoritative RPC refusal still block unsafe content', async () => {
    await withContentHarness(async (h) => {
        const bad = { ...editBody(), correct_index: 99 };
        const preview = await h.run({ body: { ...bad, action: 'preview' } });
        assert.equal(preview.status, 200);
        assert.equal(preview.body.valid, false);
        const invalid = await h.run({ body: bad });
        assert.equal(invalid.status, 422);
        assert.equal(invalid.body.error, 'validation_failed');
        for (const [body, error] of [
            [{ ...editBody(), questionId: 'not-a-uuid' }, 'invalid_question_id'],
            [{ ...editBody(), reason: 'short' }, 'reason_required'],
        ]) {
            const result = await h.run({ body });
            assert.equal(result.status, 400);
            assert.equal(result.body.error, error);
        }
        for (const [body, error] of [
            [{ ...approveBody(), reason: 'short' }, 'reason_required'],
            [{ ...approveBody(), questionIds: ['not-a-uuid'] }, 'invalid_question_id'],
            [{ ...approveBody(), questionIds: [] }, 'question_ids_required'],
            [{ ...approveBody(), questionIds: Array.from({ length: 101 }, (_, i) => `44444444-4444-4444-8444-${String(i).padStart(12, '0')}`) }, 'batch_limit_exceeded'],
        ]) {
            const result = await h.run({ path: CURATE_PATH, body });
            assert.equal(result.status, 400);
            assert.equal(result.body.error, error);
        }
        h.state.question = { ...h.state.question, correct_index: 99 };
        const approval = await h.run({ path: CURATE_PATH, body: approveBody() });
        assert.equal(approval.status, 422);
        assert.equal(approval.body.error, 'approval_validation_failed');
        assert.deepEqual(h.mutations(), [], 'all validation refusals precede mutation RPCs');
        h.state.question = { ...WAVE_K_QUESTIONS[0], id: QUESTION };
        for (const [path, body] of [[EDIT_PATH, editBody()], [CURATE_PATH, approveBody()]]) {
            h.state.rpcError = { code: '57014', message: 'Test-only database unavailable' };
            assert.equal((await h.run({ path, body })).status, 503);
            h.state.rpcError = null;
            h.state.rpcResult = { success: false, error: 'operator_capability_required' };
            assert.equal((await h.run({ path, body })).status, 403);
            h.state.rpcResult = null;
        }
    });
});

test('Trivia content policy: quarantine and every difficulty action retain real MFA, including the machine credential lane', async () => {
    await withContentHarness(async (h) => {
        for (const action of ['quarantine', 'set_difficulty_easy', 'set_difficulty_medium', 'set_difficulty_hard']) {
            for (const headers of [
                { authorization: bearerFor(ADMIN) },
                { authorization: bearerFor(ADMIN), 'x-admin-secret': ADMIN_ROUTE_SECRET },
                { authorization: bearerFor(ADMIN), cookie: `mfa_session=${ADMIN}.${Date.now()}.forged` },
            ]) {
                const result = await h.run({ path: CURATE_PATH, body: approveBody(action), headers });
                assert.equal(result.status, 403, action);
                assert.equal(result.body.requiresMfa, true);
            }
            assert.deepEqual(h.mutations(), []);
        }
        h.state.factor = { enabled: true, proof_epoch: 4 };
        const cookie = `mfa_session=${await mintMfaProofToken(ADMIN, Date.now(), SIGNING_SECRET, 4)}`;
        const allowed = await h.run({ path: CURATE_PATH, body: approveBody('quarantine'), headers: { authorization: bearerFor(ADMIN), cookie } });
        assert.equal(allowed.status, 200, 'a legitimate second factor continues to authorize the unchanged action');
        assert.equal(h.mutations().at(-1).args.p_action, 'quarantine');
        assert.equal(h.mutations().at(-1).args.p_operator_id, ADMIN);
    });
});

test('Trivia content policy: unknown actions, altered paths, non-POST methods and query/header hints grant no exception', async () => {
    await withContentHarness(async (h) => {
        for (const body of [{}, [], { action: ['save'] }, { action: { toString: 'save' } }, editBody('approve'), editBody('quarantine')]) {
            const result = await h.run({ body });
            assert.equal(result.status, 403);
            assert.equal(result.body.requiresMfa, true);
        }
        for (const action of ['APPROVE', 'preview', 'save', 'approve\u0000']) {
            assert.equal((await h.run({ path: CURATE_PATH, body: approveBody(action) })).status, 403);
        }
        for (const path of [`${EDIT_PATH}/other`, `${EDIT_PATH}/`, '/api/admin/trivia-question-edit-extra', '/api/admin/trivia-%71uestion-edit', '/api/admin/execute-sql', '/api/admin/trivia-operations']) {
            const result = await h.run({ path, route: 'edit', body: editBody() });
            assert.equal(result.status, 403, path);
            assert.equal(result.body.requiresMfa, true);
        }
        assert.equal((await h.run({ method: 'PATCH' })).status, 403);
        const forgedHint = await h.run({
            path: `${CURATE_PATH}?action=approve`, body: approveBody('quarantine'), query: { action: 'approve' },
            headers: { authorization: bearerFor(ADMIN), 'x-trivia-content-action': 'approve', 'x-middleware-rewrite': EDIT_PATH },
        });
        assert.equal(forgedHint.status, 403);
        assert.deepEqual(h.mutations(), []);
    });
});

test('Trivia content policy: wrapper defaults, misspellings and mismatched route bindings remain strict', async () => {
    await withContentHarness(async (h) => {
        for (const options of [
            {}, { secondFactor: 'trivia' }, { secondFactor: false },
            { secondFactor: 'trivia-content' },
            { secondFactor: 'trivia-content', triviaContentRoute: CURATE_PATH },
            { secondFactor: 'trivia-content', triviaContentRoute: `${EDIT_PATH}/` },
        ]) {
            let invoked = false;
            const route = withAdminSecondFactor((_req, res) => { invoked = true; return res.json({ success: true }); }, options, h.deps);
            const res = fakeRes();
            await route(fakeReq({ method: 'POST', url: EDIT_PATH, headers: { authorization: bearerFor(ADMIN) }, body: editBody() }), res);
            assert.equal(res.statusCode, 403, JSON.stringify(options));
            assert.equal(invoked, false);
        }
    });
});
