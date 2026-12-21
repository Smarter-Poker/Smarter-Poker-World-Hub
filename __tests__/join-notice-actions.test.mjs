/**
 * A JOIN NOTICE CAN BE ANSWERED FROM THE NOTICE (Dan, 2026-12-11).
 *
 * - The feed attaches the membership's CURRENT state, so Approve / Deny show
 *   only while the request is pending and a request someone else answered
 *   shows what is true now.
 * - The decision is the existing fn_review_join_request under the operator's
 *   own session (their bearer token), never the service role.
 * - Answering twice reports the current state instead of an error.
 * - Send Welcome Message opens Messenger with a draft; nothing is sent.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import * as notice from '../src/lib/notifications/clubJoinNotice.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLUB = 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4';
const PLAYER = '3c13fd58-f130-4ebe-9c70-880da3541835';
const OPERATOR = '47965354-0e56-43ef-931c-ddaab82af765';

const joined = (status = 'active', extra = {}) => ({
    id: 'n1', type: 'club_invite_joined', actor_id: PLAYER,
    title: status === 'pending' ? 'Your Invite Requested To Join' : 'Your Invite Joined The Club',
    data: { club_id: CLUB, referee_id: PLAYER, membership_status: status }, ...extra,
});

function fakeDb({ members = [], viewer = [], clubs = [{ id: CLUB, name: 'KINGS CLUB' }], fail = false } = {}) {
    const calls = [];
    const from = (table) => {
        const q = { table, filters: [] };
        const chain = {
            select() { return chain; },
            in(col, vals) { q.filters.push(['in', col, vals]); return chain; },
            eq(col, val) { q.filters.push(['eq', col, val]); return chain; },
            limit() { calls.push(q); return Promise.resolve(resolve(q)); },
            maybeSingle() { calls.push(q); const r = resolve(q); return Promise.resolve({ data: r.data?.[0] || null, error: r.error }); },
        };
        return chain;
    };
    const resolve = (q) => {
        if (fail) return { data: null, error: { code: 'XX000' } };
        if (q.table === 'clubs') return { data: clubs, error: null };
        const byViewer = q.filters.some(([op, col, v]) => op === 'eq' && col === 'user_id' && v === OPERATOR);
        if (byViewer) return { data: viewer, error: null };
        return { data: members, error: null };
    };
    return { from, calls };
}

test('a pending request offers review to an admin; an answered one reports what is true now', async () => {
    const db = fakeDb({ members: [{ club_id: CLUB, user_id: PLAYER, status: 'pending' }], viewer: [{ club_id: CLUB, role: 'admin', status: 'active' }] });
    const [row, other] = await notice.enrichClubJoinNotices(db, [joined('pending'), { id: 'x', type: 'like' }], OPERATOR);
    assert.deepEqual({ ...row.joinNotice, welcomeLink: undefined }, {
        clubId: CLUB, playerId: PLAYER, requested: true, clubName: 'KINGS CLUB', state: 'pending', canReview: true, welcomeLink: undefined,
    });
    assert.equal(other.joinNotice, undefined);

    const answered = fakeDb({ members: [{ club_id: CLUB, user_id: PLAYER, status: 'active' }], viewer: [{ club_id: CLUB, role: 'agent', status: 'active' }] });
    const [after] = await notice.enrichClubJoinNotices(answered, [joined('pending')], OPERATOR);
    assert.equal(after.joinNotice.state, 'active');
    assert.equal(after.joinNotice.canReview, false);

    const declined = fakeDb({ members: [], viewer: [] });
    assert.equal((await notice.enrichClubJoinNotices(declined, [joined('pending')], OPERATOR))[0].joinNotice.state, 'none');
});

test('a read failure shows unknown and no review controls, never a guess', async () => {
    const [row] = await notice.enrichClubJoinNotices(fakeDb({ fail: true }), [joined('pending')], OPERATOR);
    assert.equal(row.joinNotice.state, 'unknown');
    assert.equal(row.joinNotice.canReview, false);
});

test('join_request rows written by join-club are recognised too', () => {
    assert.deepEqual(notice.joinNoticeOf({ type: 'join_request', data: { clubId: CLUB, userId: PLAYER } }),
        { clubId: CLUB, playerId: PLAYER, requested: true });
    assert.equal(notice.joinNoticeOf({ type: 'club_invite_joined', data: { club_id: 'nope' } }), null);
});

test('answering twice or late reports the current state', () => {
    assert.equal(notice.decisionOutcome({ decision: 'approve', rpcSucceeded: true, state: 'active' }), 'approved');
    assert.equal(notice.decisionOutcome({ decision: 'deny', rpcSucceeded: true, state: 'none' }), 'declined');
    assert.equal(notice.decisionOutcome({ decision: 'approve', rpcSucceeded: false, state: 'active' }), 'already_approved');
    assert.equal(notice.decisionOutcome({ decision: 'approve', rpcSucceeded: false, state: 'none' }), 'already_declined');
    assert.equal(notice.decisionOutcome({ decision: 'deny', rpcSucceeded: false, state: 'other' }), 'no_longer_pending');
});

test('the welcome message is a messenger draft for the operator to send, never a send', () => {
    const link = notice.welcomeMessageLink({ playerId: PLAYER, clubName: 'KINGS CLUB' });
    const url = new URL(link, 'https://smarter.poker');
    assert.equal(url.pathname, '/hub/messenger');
    assert.equal(url.searchParams.get('recipientId'), PLAYER);
    assert.match(url.searchParams.get('suggest'), /^Welcome to KINGS CLUB!/);
    assert.ok(!url.searchParams.get('suggest').includes('—'));
    const src = fs.readFileSync(path.join(ROOT, 'src/lib/notifications/clubJoinNotice.mjs'), 'utf8');
    assert.doesNotMatch(src, /send-message|fn_send_message/);
});

function loadRoute(modules) {
    const source = fs.readFileSync(path.join(ROOT, 'pages/api/club-arena/join-request-decision.js'), 'utf8');
    const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    const exports = {};
    new Function('require', 'exports', 'process', code)((id) => {
        assert.ok(id in modules, `Unexpected dependency ${id}`);
        return modules[id];
    }, exports, { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://db', SUPABASE_SERVICE_ROLE_KEY: 'service', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon' } });
    return exports.default;
}

function harness({ rpc, status }) {
    const clients = [];
    const invalidated = [];
    const createClient = (_url, key, options) => {
        const auth = options?.global?.headers?.Authorization || null;
        const client = {
            key, auth, rpcCalls: [],
            rpc: async (name, args) => { client.rpcCalls.push({ name, args }); return rpc(name, args); },
            from: () => ({ select() { return this; }, eq() { return this; }, maybeSingle: async () => ({ data: status() ? { status: status() } : null, error: null }) }),
        };
        clients.push(client);
        return client;
    };
    const handler = loadRoute({
        '../../../src/lib/supabaseServerClient': { createClient },
        '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: { write: {} } },
        '../../../src/lib/serverAuth': { getServerUserWithFallback: async () => ({ user: { id: OPERATOR } }) },
        '../../../src/lib/notifications/clubJoinNotice.mjs': notice,
        '../notifications/feed': { invalidateFeedCache: (id) => invalidated.push(id) },
    });
    const call = async (body) => {
        const res = { code: 0, body: null, headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(n) { this.code = n; return this; }, json(b) { this.body = b; return this; } };
        await handler({ method: 'POST', headers: { authorization: 'Bearer operator-jwt' }, body }, res);
        return res;
    };
    return { call, clients, invalidated };
}

test('the decision runs fn_review_join_request under the operator\'s own token and is idempotent', async () => {
    let membership = 'pending';
    const h = harness({
        rpc: (_n, args) => {
            if (membership !== 'pending') return { data: { success: false, error: 'No pending request found' }, error: null };
            membership = args.p_approve ? 'active' : null;
            return { data: { success: true }, error: null };
        },
        status: () => membership,
    });
    const first = await h.call({ clubId: CLUB, playerId: PLAYER, decision: 'approve' });
    assert.equal(first.code, 200);
    assert.deepEqual([first.body.outcome, first.body.state], ['approved', 'active']);
    const rpcClient = h.clients.find((c) => c.rpcCalls.length);
    assert.equal(rpcClient.key, 'anon');
    assert.equal(rpcClient.auth, 'Bearer operator-jwt');
    assert.deepEqual(rpcClient.rpcCalls[0], { name: 'fn_review_join_request', args: { p_club_id: CLUB, p_user_id: PLAYER, p_approve: true } });
    const again = await h.call({ clubId: CLUB, playerId: PLAYER, decision: 'deny' });
    assert.equal(again.code, 200);
    assert.equal(again.body.outcome, 'already_approved');
    assert.deepEqual(h.invalidated, [OPERATOR, OPERATOR]);
    assert.ok(!h.clients.some((c) => c.key === 'service' && c.rpcCalls.length), 'the service role never decides');
});

test('a viewer who may not review is told so, and bad input is refused', async () => {
    const h = harness({ rpc: () => ({ data: null, error: { message: 'Not authorized to review join requests for this club' } }), status: () => 'pending' });
    const denied = await h.call({ clubId: CLUB, playerId: PLAYER, decision: 'approve' });
    assert.equal(denied.code, 403);
    assert.match(denied.body.error, /Owner, CO Owner Or An Admin/);
    assert.equal((await h.call({ clubId: CLUB, playerId: PLAYER, decision: 'maybe' })).code, 400);
});

test('signup callbacks queue tickets silently before and after the one membership receipt', async () => {
    const { recordClubInviteSignup: record } = await import('../src/lib/acquisition/hostInviteTicketAlert.mjs');
    const sends = [];
    const writes = [];
    const send = async () => { sends.push('sent'); return { ok: true }; };
    for (const inviterId of [OPERATOR, 'other-host']) {
        for (const status of [null, 'pending', 'active', 'approved']) {
            const db = { from(table) {
                return {
                    select() { return this; }, eq() { return this; }, neq() { return this; },
                    async maybeSingle() {
                        return { data: table === 'club_members' && status ? { user_id: PLAYER, status } : null };
                    },
                    async upsert(row, options) { writes.push({ table, row, options }); return { error: null }; },
                    async insert() { return { error: null }; },
                };
            } };
            const signup = () => record(db, { userId: PLAYER, inviterId, clubId: CLUB, inviteCode: 'abc123',
                notifyFn: send, sendEmail: send, sendSmsFn: send });
            const results = await Promise.all([signup(), signup()]);
            assert.deepEqual(sends, []);
            for (const result of results) assert.equal(result.queued, true);
            assert.equal(writes.length, 2);
            for (const { table, row, options } of writes.splice(0)) {
                assert.equal(table, 'club_invite_ticket_queue');
                assert.equal(options.onConflict, 'user_id,invite_code');
                assert.equal(row.invite_code, 'ABC123');
                assert.equal(row.club_joined, ['active', 'approved'].includes(status) ? true : undefined);
                assert.equal(row.host_alert_sent_at, undefined);
            }
        }
    }
});

test('the confirmed invite shows a single current name, even after an alias change', async () => {
    const { notificationMessageText } = await import('../src/lib/notificationMessageText.mjs');
    const n = joined('active', { actor_name: 'Redsoxjoe', message: 'Joe1554 Joined KINGS CLUB From Your Invite.' });
    assert.equal(notificationMessageText(n), 'Joined KINGS CLUB From Your Invite.');
    assert.equal(notificationMessageText({ ...n, actor_name: 'Joe1554' }), 'Joined KINGS CLUB From Your Invite.');
    assert.equal(notificationMessageText({ ...n, type: 'member_joined', message: 'Joe1554 Joined KINGS CLUB.' }), 'Joined KINGS CLUB.');
    assert.equal(notificationMessageText({ ...n, message: 'Joe1554 Joined KINGS CLUB From Sam’s Invite. Joined On Dec 1.' }), 'Joined KINGS CLUB From Sam’s Invite. Joined On Dec 1.');
    assert.equal(notificationMessageText({ ...n, actor_name: null }), n.message);
    assert.equal(notificationMessageText({ ...n, type: 'system' }), n.message);
});

test('a bound club referral is never independent, even before attribution arrives', async () => {
    const { isOwnerSignupAlertEligible } = await import('../src/lib/acquisition/ownerNewUserAlert.mjs');
    const user = { id: PLAYER, email: 'player@gmail.com' };
    assert.equal(isOwnerSignupAlertEligible(user), true);
    assert.equal(isOwnerSignupAlertEligible({ ...user, app_metadata: {
        signup_referral: { kind: 'club', code: 'ABC123' },
    } }), false);
});

test('incomplete signup or failed membership and attribution reads never announce an independent player', async () => {
    const { notifyOwnerOfIndependentSignup } = await import('../src/lib/acquisition/ownerNewUserAlert.mjs');
    const delivered = [];
    const send = async () => { delivered.push(true); return { ok: true }; };
    for (const [unavailable, reason] of [['pending', 'profile_pending'], ['club_members', 'membership_unavailable'],
        ['club_invite_attributions', 'attribution_unavailable']]) {
        const db = { from(table) { return {
            select() { return this; }, eq() { return this; },
            async limit() { return table === unavailable ? { error: { message: 'failed' } } : { data: [] }; },
        }; } };
        const user = { id: PLAYER, email: 'player@gmail.com', app_metadata: { signup_profile_details_pending: unavailable === 'pending' } };
        const result = await notifyOwnerOfIndependentSignup(db, user, { includeAllOrganicSignups: true, notifyFn: send, sendEmail: send });
        assert.equal(result.reason, reason);
    }
    assert.deepEqual(delivered, []);
});

test('legacy Kings and Midway titles do not repeat the alias or hide a name behind a generic title', async () => {
    const { notificationMessageText } = await import('../src/lib/notificationMessageText.mjs');
    const row = joined('active',{type:'member_joined', data:{club_id:CLUB}, actor_name:'Postdeploy741E9543Ad',
        title:'Postdeploy741E9543Ad', message:'Postdeploy741E9543Ad Joined Midway Union.'});
    assert.equal(notificationMessageText(row),'Joined Midway Union.');
    assert.equal(notificationMessageText({...row,title:'New Member Joined', actor_name:'New Member Joined'}),row.message);
    assert.equal(notificationMessageText({...row,title:'New Member Joined', actor_name:'NewAlias', actor_username:'NewAlias'}),'Joined Midway Union.');
    assert.equal(notificationMessageText({...row,title:'Joe1962',actor_name:'Joe1962',type:'club_invite_joined',
        message:'Joe1962 Joined KINGS CLUB From Your Invite.'}), 'Joined KINGS CLUB From Your Invite.');
    assert.equal(notificationMessageText({...row,actor_name:'A Joined B',message:'A Joined B Joined Midway Union.'}),'Joined Midway Union.');
    assert.equal(notificationMessageText({...row,actor_name:'Alias',message:'Alias Joined On Monday.'}), 'Alias Joined On Monday.');
    assert.equal(notificationMessageText({...row,type:'home_group_friend_joined'}),row.message);
});
