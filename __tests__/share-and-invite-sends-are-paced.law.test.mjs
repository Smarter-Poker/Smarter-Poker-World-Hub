/**
 * LAW: A FLOW THAT SENDS ONE MESSENGER MESSAGE PER RECIPIENT NEVER LOSES ONE
 * SILENTLY (MSGR-PACED-SEND-1, 2026-12-20)
 *
 * What people saw: Share To Friends with more than 30 friends selected said
 * "Sent to N friends!" while everyone past the 30th got nothing; the Groups
 * tab closed with no word at all; a live invite answered with the server's raw
 * "Too many requests"; a home-game invitation locked itself after a refusal;
 * a call receipt vanished.
 *
 * Cause: /api/messenger/send-message accepts 30 sends a minute (the anti-spam
 * cap, unchanged). Each flow looped or fired with no pace, no requestId and no
 * account of what the server refused.
 *
 * This file drives the real sender (src/lib/messenger/pacedSend.mjs) against a
 * fake server that runs the REAL limiter with the REAL cap, on a fake clock.
 */
import { test as nodeTest, mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

import { rateLimit, LIMITS } from '../src/lib/apiRateLimit.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = rel => fs.readFileSync(ROOT + rel, 'utf8');
const load = rel => import(new URL('../' + rel, import.meta.url).href);

// The fake clock is on only while one of this file's tests runs. It was once
// switched on for the whole process at import time; this file is also imported
// by _test-guards-exist.test.mjs, where that broke the next test to use fake timers.
let clock = 1_800_000_000_000;
function test(name, fn) {
    return nodeTest(name, async t => {
        mock.timers.enable({ apis: ['Date'], now: clock });
        try {
            await fn(t);
        } finally {
            clock = Date.now() + 200_000;
            mock.timers.reset();
        }
    });
}
// Virtual time: sleepers wake in the order of their wake times, each only once
// everything already runnable has run, so overlapping senders see one clock.
const sleepers = [];
let pumping = false;
function pump() {
    setImmediate(() => {
        if (!sleepers.length) { pumping = false; return; }
        sleepers.sort((a, b) => a.wake - b.wake);
        const next = sleepers.shift();
        if (next.wake > Date.now()) mock.timers.setTime(next.wake);
        next.resolve();
        pump();
    });
}
const sleep = ms => new Promise(resolve => {
    sleepers.push({ wake: Date.now() + Math.ceil(ms), resolve });
    if (!pumping) { pumping = true; pump(); }
});

let serverSeq = 0;
/** A messenger server: the real limiter at the real cap, and a message store keyed by requestId. */
function fakeServer({ refuseAll = false, forbid = () => false, loseFirstAnswer = () => false } = {}) {
    const id = String(++serverSeq).padStart(4, '0');
    const authorization = 'Bearer ' + 'x'.repeat(40) + id.padStart(32, 's');
    const ip = '10.9.' + (serverSeq >> 8) + '.' + (serverSeq & 255);
    const state = { refuseAll, stored: new Map(), duplicates: 0, replays: 0, refusals: { send: 0, open: 0 }, requests: 0, lost: new Set(), bodies: [] };
    const answer = (status, data, headers = {}) => ({
        ok: status >= 200 && status < 300, status,
        headers: { get: name => headers[name] ?? null },
        json: async () => data,
    });
    const limited = (path, kind) => {
        const verdict = rateLimit({ url: path, headers: { authorization, 'x-real-ip': ip } }, LIMITS.write);
        if (state.refuseAll || !verdict.ok) {
            state.refusals[kind] += 1;
            const retryAfter = verdict.retryAfter || 60;
            return answer(429, { success: false, error: 'Too many requests', retryAfter }, { 'Retry-After': String(retryAfter) });
        }
        return null;
    };
    state.fetch = async (path, init) => {
        state.requests += 1;
        const body = JSON.parse(init.body);
        if (path === '/api/messenger/start-conversation') {
            return limited(path, 'open') || answer(200, { success: true, conversationId: 'conv-' + body.otherUserId });
        }
        assert.equal(path, '/api/messenger/send-message');
        const refused = limited(path, 'send');
        if (refused) return refused;
        state.bodies.push(body);
        if (forbid(body)) return answer(403, { success: false, error: 'Cannot send to this conversation' });
        const key = body.requestId || 'no-request-id-' + state.requests;
        const replayed = state.stored.has(key);
        if (replayed) state.replays += 1;
        else {
            if ([...state.stored.values()].includes(body.conversationId)) state.duplicates += 1;
            state.stored.set(key, body.conversationId);
        }
        if (!replayed && loseFirstAnswer(body) && !state.lost.has(key)) {
            state.lost.add(key);
            throw new TypeError('network connection lost');
        }
        return answer(200, { success: true, requestId: key, replayed });
    };
    state.delivered = () => [...state.stored.values()];
    return state;
}

const recipients = n => Array.from({ length: n }, (_, i) => ({ key: 'friend-' + i, conversationId: 'conv-' + i, content: 'hello', message_type: 'text' }));
const deps = server => ({ fetch: server.fetch, sleep, now: Date.now, ledger: [] });

test('control: the old unpaced loop loses every send past the cap on this server', async () => {
    mock.timers.tick(200_000);
    const server = fakeServer();
    let ok = 0;
    for (const m of recipients(100)) {
        const res = await server.fetch('/api/messenger/send-message', { body: JSON.stringify(m) });
        if (res.ok) ok += 1;
    }
    assert.equal(ok, LIMITS.write.max);
    assert.equal(server.refusals.send, 100 - LIMITS.write.max);
});

test('100 recipients all arrive, once each, and the server never has to refuse', async () => {
    mock.timers.tick(200_000);
    const { sendPaced } = await load('src/lib/messenger/pacedSend.mjs');
    const server = fakeServer();
    const progress = [];
    const outcome = await sendPaced(recipients(100), { ...deps(server), onProgress: p => progress.push(p) });
    assert.equal(outcome.sent.length, 100);
    assert.deepEqual(outcome.notSent, []);
    assert.equal(server.refusals.send, 0, 'paced by design: no 429 at all');
    assert.equal(outcome.refusals, 0);
    assert.equal(new Set(server.delivered()).size, 100);
    assert.equal(server.duplicates, 0);
    assert.equal(progress.length, 100);
    assert.deepEqual(progress.at(-1), { done: 100, sent: 100, total: 100 });
});

test('a lost answer is retried with the same requestId: a replay, never a second message', async () => {
    mock.timers.tick(200_000);
    const { sendPaced } = await load('src/lib/messenger/pacedSend.mjs');
    const server = fakeServer({ loseFirstAnswer: body => Number(body.conversationId.slice(5)) % 7 === 0 });
    const outcome = await sendPaced(recipients(100), deps(server));
    assert.equal(outcome.sent.length, 100);
    assert.equal(server.duplicates, 0);
    assert.equal(server.delivered().length, 100);
    assert.equal(server.replays, 15, 'each lost answer was repeated once under its first requestId');
    assert.equal(server.refusals.send, 0);
    const ids = server.bodies.map(b => b.requestId);
    assert.ok(ids.every(id => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)), 'every send carries a UUID requestId');
});

test('when another tab has used the allowance, the 429s are few, waited out, and nothing is lost or doubled', async () => {
    mock.timers.tick(200_000);
    const { sendPaced, MAX_REFUSALS_PER_RUN } = await load('src/lib/messenger/pacedSend.mjs');
    const server = fakeServer();
    // The same account, typing in another tab: 20 sends this paced run knows nothing about.
    for (let i = 0; i < 20; i += 1) {
        await server.fetch('/api/messenger/send-message', { body: JSON.stringify({ conversationId: 'other-' + i, requestId: 'other-' + i, content: 'x' }) });
    }
    const outcome = await sendPaced(recipients(100), deps(server));
    assert.equal(outcome.sent.length, 100);
    assert.equal(outcome.notSent.length, 0);
    assert.ok(server.refusals.send >= 1, 'the other tab did cause a refusal');
    assert.ok(server.refusals.send <= MAX_REFUSALS_PER_RUN, `at most ${MAX_REFUSALS_PER_RUN} refusals, got ${server.refusals.send}`);
    assert.equal(server.duplicates, 0);
    assert.equal(server.delivered().filter(c => c.startsWith('conv-')).length, 100);
});

test('a server that keeps refusing yields an honest not-sent list after a bounded wait', async () => {
    mock.timers.tick(200_000);
    const { sendPaced, MAX_REFUSALS_PER_RUN } = await load('src/lib/messenger/pacedSend.mjs');
    const server = fakeServer({ refuseAll: true });
    const started = Date.now();
    const outcome = await sendPaced(recipients(45), deps(server));
    assert.equal(outcome.sent.length, 0);
    assert.equal(outcome.notSent.length, 45);
    assert.deepEqual(outcome.notSent.map(m => m.key), recipients(45).map(m => m.key));
    assert.ok(outcome.notSent.every(m => m.reason === 'throttled' && m.requestId));
    assert.equal(server.requests, MAX_REFUSALS_PER_RUN + 1, 'it stops asking instead of hammering');
    assert.ok(Date.now() - started <= (MAX_REFUSALS_PER_RUN + 1) * (LIMITS.write.windowMs + 5_000), 'the wait is bounded');

    // Handing the not-sent list back retries the same messages under the same requestIds.
    mock.timers.tick(200_000);
    const healthy = fakeServer();
    const retry = await sendPaced(outcome.notSent, deps(healthy));
    assert.equal(retry.sent.length, 45);
    assert.deepEqual(healthy.bodies.map(b => b.requestId), outcome.notSent.map(m => m.requestId));
});

test('the result line is computed from the real counts', async () => {
    mock.timers.tick(200_000);
    const { sendPaced, sendOutcomeText, notSentText } = await load('src/lib/messenger/pacedSend.mjs');
    const server = fakeServer({ forbid: body => ['conv-3', 'conv-17', 'conv-40'].includes(body.conversationId) });
    const outcome = await sendPaced(recipients(45), deps(server));
    assert.deepEqual(outcome.notSent.map(m => [m.key, m.reason]), [['friend-3', 'refused'], ['friend-17', 'refused'], ['friend-40', 'refused']]);
    const words = { one: 'Friend', many: 'Friends' };
    assert.equal(sendOutcomeText({ sent: outcome.sent.length, total: outcome.total, ...words }), 'Sent To 42 Of 45 Friends');
    assert.equal(sendOutcomeText({ sent: 45, total: 45, ...words }), 'Sent To 45 Friends');
    assert.equal(sendOutcomeText({ sent: 1, total: 1, ...words }), 'Sent To 1 Friend');
    assert.equal(sendOutcomeText({ sent: 0, total: 2, one: 'Group', many: 'Groups' }), 'Sent To 0 Of 2 Groups');
    assert.equal(sendOutcomeText({ sent: 99, total: 3, ...words }), 'Sent To 3 Friends', 'never claims more than the total');
    for (const reason of ['throttled', 'refused', 'failed']) {
        assert.doesNotMatch(notSentText(reason, 'Invite'), /too many requests/i, 'the server text is never shown');
    }

    // The modal builds its message from the sender's outcome, not from a counter of its own.
    const modal = read('src/components/social/SharePostModal.jsx');
    assert.equal((modal.match(/sendOutcomeText\(\{ sent: (?:sentIds|outcome\.sent)\.length, total: outcome\.total/g) || []).length, 2);
    assert.doesNotMatch(modal, /successCount/);
    assert.match(modal, /Sending \$\{progress\.done\} Of \$\{progress\.total\}/);
    assert.equal((modal.match(/if \(outcome\.notSent\.length === 0\) \{/g) || []).length, 2, 'the modal closes only when nothing is left unsent');
});

test('live invites: overlapping taps share one pace on both routes, and a refusal is said in our words', async () => {
    mock.timers.tick(200_000);
    const { sendLiveInvite } = await load('src/lib/messenger/sendLiveInvite.mjs');
    const server = fakeServer();
    // 60 taps at once, on the tab-wide ledger (no ledger injected).
    const results = await Promise.all(Array.from({ length: 60 }, (_, i) => sendLiveInvite({
        recipientId: 'friend-' + i, streamId: 'room-1', inviteCode: 'code-1', getToken: () => 'token',
        deps: { fetch: server.fetch, sleep, now: Date.now },
    })));
    assert.equal(results.filter(r => r.sent).length, 60);
    assert.deepEqual(server.refusals, { send: 0, open: 0 });
    assert.equal(new Set(server.delivered()).size, 60);

    mock.timers.tick(200_000);
    const busy = fakeServer({ refuseAll: true });
    const refused = await sendLiveInvite({
        recipientId: 'friend-x', streamId: 'room-1', inviteCode: 'code-1', getToken: () => 'token',
        deps: { fetch: busy.fetch, sleep, now: Date.now, ledger: [] },
    });
    assert.equal(refused.sent, false);
    assert.doesNotMatch(refused.problem, /too many requests/i);
    assert.match(refused.problem, /^Invite Not Sent\./);
    assert.ok(refused.unsent?.requestId, 'the retry reuses this requestId');
    busy.refuseAll = false;
    mock.timers.tick(200_000);
    const again = await sendLiveInvite({
        recipientId: 'friend-x', streamId: 'room-1', inviteCode: 'code-1', getToken: () => 'token', earlier: refused.unsent,
        deps: { fetch: busy.fetch, sleep, now: Date.now, ledger: [] },
    });
    assert.equal(again.sent, true);
    assert.equal(busy.bodies.at(-1).requestId, refused.unsent.requestId);
});

test('the pace comes from the cap the route applies, not from a number written twice', async () => {
    const budget = await load('src/lib/messenger/sendBudget.mjs');
    assert.deepEqual({ ...budget.MESSAGE_SEND_LIMIT }, { max: LIMITS.write.max, windowMs: LIMITS.write.windowMs });
    assert.ok(budget.PACED_SEND_BUDGET > 0 && budget.PACED_SEND_BUDGET < LIMITS.write.max);
    assert.equal(budget.PACED_SEND_BUDGET, LIMITS.write.max - budget.INTERACTIVE_SEND_RESERVE);
    // The anti-spam cap is still there and still the one the pace is derived from.
    assert.match(read('pages/api/messenger/send-message.js'), /applyRateLimit\(req, res, LIMITS\.write\)/);
    assert.match(read('pages/api/messenger/start-conversation.js'), /applyRateLimit\(req, res, LIMITS\.write\)/);
    const sender = read('src/lib/messenger/pacedSend.mjs').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(sender, /\b(30|60_000|60000)\b/, 'pacedSend.mjs repeats no cap number');
    assert.doesNotMatch(read('src/lib/messenger/sendBudget.mjs').replace(/\/\/.*$/gm, ''), /\b(30|60_000|60000)\b/);
});

test('every per-recipient flow goes through the paced sender', () => {
    const flows = {
        'src/components/social/SharePostModal.jsx': /sendPaced\(messages,/g,
        'src/components/social/GoLiveModal.jsx': /sendLiveInvite\(\{/g,
        'src/components/social/LiveViewerList.jsx': /sendLiveInvite\(\{/g,
        'src/components/home-games/FriendInvitation.jsx': /sendPaced\(\[message\]/g,
        'src/components/calls/CallProvider.jsx': /sendPaced\(\[\{/g,
    };
    const expected = { 'src/components/social/SharePostModal.jsx': 2, 'src/components/social/GoLiveModal.jsx': 2 };
    for (const [file, pattern] of Object.entries(flows)) {
        const source = read(file);
        assert.equal((source.match(pattern) || []).length, expected[file] || 1, file);
        const code = source.replace(/^\s*(\/\/|\*|\/\*).*$/gm, '');
        assert.doesNotMatch(code, /['"`]\/api\/messenger\/send-message['"`]/, `${file} must not post to send-message on its own`);
    }
    // Nothing shows the server's wording or swallows a failed invite.
    const goLive = read('src/components/social/GoLiveModal.jsx');
    assert.doesNotMatch(goLive, /Failed to send invite/);
    assert.doesNotMatch(goLive, /invite co-host: \$\{/i);
    assert.match(goLive, /toast\.error\(result\.problem\)/);
    assert.match(goLive, /invitedIds\.has\(f\.id\) \? 'Invited'/);
    assert.match(read('src/components/social/LiveViewerList.jsx'), /toast\.error\(result\.problem\)/);
    // The home-game invitation is marked used only after the send is confirmed.
    const invitation = read('src/components/home-games/FriendInvitation.jsx');
    assert.equal((invitation.match(/finish\(true\)/g) || []).length, 1);
    assert.ok(invitation.indexOf('finish(true)') > invitation.indexOf('sendPaced(['), 'used is set after the send');
    assert.match(invitation, /if\(outcome\.sent\.length===1\)\{pending\.current=null;finish\(true\)/);
});
