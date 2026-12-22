// LAW (2026-12-20): typing, scrolling and sending in the messenger can never
// be answered with "Too many requests".
//
// What happened: the strip above the composer showed "Too many requests" with
// a Retry button while people chatted. Three causes, each pinned below:
//   1. the rate limiter kept ONE counter per address, so a route with a read
//      cap and a save cap on the same address let reads spend the save cap;
//   2. /api/messenger/continuity used the generic 30-a-minute write cap while
//      the composer is built to save up to 250 times a minute;
//   3. the full-page messenger heard its own save receipt and re-read the
//      conversation after every save, doubling the traffic on that counter.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import { rateLimit, applyRateLimit, LIMITS } from '../src/lib/apiRateLimit.js';
import {
    AUTOSAVE_CEILING, CONTINUITY_LIMITS, CONTINUITY_WINDOW_MS, DIRECT_READ_ALLOWANCE,
    DOCK_DRAFT_SAVE_DELAY_MS, DRAFT_SAVE_DELAY_MS, EXPLICIT_SAVE_ALLOWANCE, FULL_PAGE_DRAFT_SAVE_DELAY_MS, PEER_REREAD_DELAY_MS, POSITION_SAVE_DELAY_MS,
} from '../src/lib/messenger/continuityBudget.mjs';
import { createContinuityController } from '../src/lib/messengerContinuity.mjs';
import { createDockContinuityOwner } from '../src/components/messenger/dock/dockContinuityOwner.mjs';
import { CONTINUITY_SYNC_CHANNEL, createContinuityRelay } from '../src/lib/messenger/continuityRelay.mjs';
import { classifySave, deferralSeconds, isDeferredSave, MAX_QUIET_DEFERRALS, SAVE_DEFERRED } from '../src/lib/messenger/continuityDeferral.mjs';
import { broadcastSync, listenBroadcast } from '../vendor/commander-shared/src/lib/broadcastSync.js';
// 2026-12-21: ceilings use the shared closed-window count (window / gap + 1), not Math.ceil.
import { mostCallsInWindow } from '../src/lib/requestPace/windowCeiling.mjs';

const read = path => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
let sessions = 0;
// A fresh signed-in caller: its own session token and its own network address.
const caller = url => {
    const n = ++sessions;
    return { url, headers: { authorization: `Bearer ${'h'.repeat(40)}.law-session-${String(n).padStart(20, '0')}`, 'x-real-ip': `198.51.100.${n}` } };
};
const response = () => ({ statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(v) { this.statusCode = v; return this; }, json(v) { this.body = v; return this; } });

// ── Cause 1: one counter per cap ────────────────────────────────────────────
test('reads on an address never spend that address\'s write allowance', () => {
    const req = caller('/api/law/two-caps-one-address');
    for (let i = 0; i < LIMITS.read.max; i++) assert.equal(rateLimit(req, LIMITS.read).ok, true, `read ${i + 1}`);
    for (let i = 0; i < LIMITS.write.max; i++) assert.equal(rateLimit(req, LIMITS.write).ok, true, `write ${i + 1} after a full minute of reads`);
    assert.equal(rateLimit(req, LIMITS.write).ok, false, 'the write cap itself still holds');
    assert.equal(rateLimit(req, LIMITS.read).ok, false, 'the read cap itself still holds');
});

test('every messenger route that applies two caps to one address is covered by the per-cap counter', () => {
    const source = read('src/lib/apiRateLimit.js');
    assert.match(source, /const endpoint = `\$\{\(req\.url\?\.split\('\?'\)\[0\] \|\| ''\) \+ scope\}::\$\{max\}\/\$\{windowMs\}`;/,
        'the counter name must carry the cap');
    const dual = fs.readdirSync(new URL('../pages/api/messenger/', import.meta.url))
        .filter(file => /applyRateLimit\([^\n]*\?[^\n]*LIMITS\.\w+ : [^\n]*LIMITS\.\w+/.test(read(`pages/api/messenger/${file}`)));
    assert.ok(dual.includes('continuity.js') && dual.length >= 3, `expected the known dual-cap routes, found ${dual}`);
});

// ── Cause 2: the save cap is computed from the composer's own save delays ───
test('the continuity caps are derived from the save delays and cover the most a composer can send', () => {
    assert.equal(AUTOSAVE_CEILING, mostCallsInWindow(DRAFT_SAVE_DELAY_MS, CONTINUITY_WINDOW_MS) + mostCallsInWindow(POSITION_SAVE_DELAY_MS, CONTINUITY_WINDOW_MS));
    assert.equal(CONTINUITY_LIMITS.write.max, AUTOSAVE_CEILING + EXPLICIT_SAVE_ALLOWANCE);
    assert.equal(CONTINUITY_LIMITS.read.max, DIRECT_READ_ALLOWANCE + CONTINUITY_LIMITS.write.max);
    assert.equal(CONTINUITY_LIMITS.write.windowMs, CONTINUITY_WINDOW_MS);
    assert.ok(CONTINUITY_LIMITS.write.max > LIMITS.write.max, 'the generic write cap is below what the composer sends by design');
});

test('every client save timer is covered by the delays the caps were computed from', () => {
    const hook = read('src/hooks/useMessengerContinuity.js');
    // Full page: a named delay no faster than the one the cap assumes, and no
    // timer at all for the reading position.
    assert.match(hook, /schedule\(controller, conversationId, field, field === 'draft' \? FULL_PAGE_DRAFT_SAVE_DELAY_MS : null\)/);
    assert.ok(FULL_PAGE_DRAFT_SAVE_DELAY_MS >= DRAFT_SAVE_DELAY_MS, 'a surface may save slower than the cap assumes, never faster');
    assert.doesNotMatch(hook, /setTimeout\([^;]*,\s*\d+\s*\)/, 'no literal save delay in the full-page messenger');
    // The dock: its chat holds no save timer of its own. Every save is
    // scheduled by the dock's continuity owner with a named delay no faster
    // than the one the cap assumes, and none at all for the reading position.
    const dock = read('src/components/messenger/dock/MessengerChat.jsx');
    assert.doesNotMatch(dock, /setTimeout\([^;]*continuity\.write/, 'no save timer in the dock chat');
    assert.doesNotMatch(dock, /draftTimer|positionTimer/);
    assert.match(dock, /continuityOwner\.edit\(continuity, id, 'draft', \{ text, replyToId: continuity\.state\(id\)\.draft\.replyToId \}\)/);
    assert.match(dock, /continuityOwner\.edit\(continuity, id, 'position', \{ messageId: boundary\.first, offset: boundary\.offset \}\)/);
    const owner = read('src/components/messenger/dock/dockContinuityOwner.mjs');
    assert.match(owner, /schedule\(controller, conversationId, field, field === 'draft' \? DOCK_DRAFT_SAVE_DELAY_MS : null\)/);
    assert.doesNotMatch(owner, /(?:setTimer|setTimeout)\([^;]*,\s*\d+\s*\)/, 'no literal save delay in the dock');
    assert.ok(DOCK_DRAFT_SAVE_DELAY_MS >= DRAFT_SAVE_DELAY_MS, 'a surface may save slower than the cap assumes, never faster');
    // The caps stay computed from the fastest surface that still calls this
    // server: Club Arena's own copy of the dock (600 ms draft, 400 ms position).
    assert.ok(DRAFT_SAVE_DELAY_MS <= 600 && POSITION_SAVE_DELAY_MS <= 400, 'lower these only together with Club Arena\'s dock');
});

function continuityRoute() {
    const calls = [];
    const mocks = {
        applyRateLimit, CONTINUITY_LIMITS, LIMITS,
        createClient: () => ({}),
        getServerUserWithFallback: async () => ({ user: { id: '00000000-0000-4000-8000-000000000001' } }),
        readMessengerContinuity: async () => { calls.push('read'); return { success: true }; },
        writeMessengerContinuity: async () => { calls.push('write'); return { success: true, revision: calls.length }; },
    };
    const code = ts.transpileModule(read('pages/api/messenger/continuity.js'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    const mod = { exports: {} };
    new Function('require', 'module', 'exports', 'process', 'console', code)(() => mocks, mod, mod.exports, { env: { SUPABASE_SERVICE_ROLE_KEY: 'local-fixture' } }, { warn() {} });
    return { handler: mod.exports.default, calls };
}

test('the real route accepts the busiest possible minute of typing, scrolling, sending and peer re-reads', async () => {
    const { handler, calls } = continuityRoute();
    const req = caller('/api/messenger/continuity');
    const send = async action => { const res = response(); await handler({ ...req, method: 'POST', body: { action } }, res); return res; };
    const refused = [];
    // Interleaved the way a browser sends them: a save, then the re-read a
    // peer surface answers it with.
    for (let i = 0; i < AUTOSAVE_CEILING + EXPLICIT_SAVE_ALLOWANCE; i++) {
        for (const action of ['write', 'read']) { const res = await send(action); if (res.statusCode !== 200) refused.push(`${action} ${i + 1}: ${res.statusCode} ${res.body?.error}`); }
    }
    for (let i = 0; i < DIRECT_READ_ALLOWANCE; i++) { const res = await send('read'); if (res.statusCode !== 200) refused.push(`direct read ${i + 1}: ${res.statusCode}`); }
    assert.deepEqual(refused, []);
    assert.equal(calls.filter(kind => kind === 'write').length, CONTINUITY_LIMITS.write.max);
    // The cap is still a cap: the next save in the same minute is refused.
    const over = await send('write');
    assert.equal(over.statusCode, 429);
    assert.equal(over.body.error, 'Too many requests');
});

test('the route does not fall back to the generic caps', () => {
    const route = read('pages/api/messenger/continuity.js');
    assert.match(route, /applyRateLimit\(req, res, body\.action === 'write' \? CONTINUITY_LIMITS\.write : CONTINUITY_LIMITS\.read\)/);
    assert.doesNotMatch(route, /LIMITS\.(?:write|read|default)\b(?<!CONTINUITY_LIMITS\.(?:write|read))/);
});

// ── Cause 3: a surface never re-reads in answer to its own save ─────────────
// Waits until everything already broadcast has been delivered: a marker is
// sent on the same channel and the wait ends when it arrives (delivery is in
// order), with a floor of 60 ms for timers. A fixed 60 ms alone failed this
// file about one run in three on a busy machine (2026-12-21).
const SETTLE_ACTOR = '__settle__';
const settle = () => new Promise(resolve => {
    const token = `${Date.now()}-${Math.random()}`;
    const started = Date.now();
    const done = () => setTimeout(resolve, Math.max(0, 60 - (Date.now() - started)));
    const giveUp = setTimeout(() => { stop(); resolve(); }, 5_000);
    const stop = listenBroadcast(CONTINUITY_SYNC_CHANNEL, event => {
        if (event?.actorId !== SETTLE_ACTOR || event.token !== token) return;
        clearTimeout(giveUp); stop(); done();
    });
    broadcastSync(CONTINUITY_SYNC_CHANNEL, { actorId: SETTLE_ACTOR, token });
});

test('a page hears its own continuity announcement unless the relay stamps it (the defect, reproduced)', async () => {
    const heard = [];
    const stop = listenBroadcast(CONTINUITY_SYNC_CHANNEL, event => { if (event?.actorId !== SETTLE_ACTOR) heard.push(event); });
    broadcastSync(CONTINUITY_SYNC_CHANNEL, { actorId: 'a', conversationId: 'c', receipt: { field: 'draft', revision: 1 } });
    await settle(); stop();
    assert.equal(heard.length, 1, 'BroadcastChannel delivers to other channel objects in the same page');
});

test('the relay ignores its own saves and still hears every other surface of the account', async () => {
    const actorId = '00000000-0000-4000-8000-000000000001';
    const workspace = { workspace: 'social' };
    const page = createContinuityRelay({ actorId, workspace, broadcast: broadcastSync, listen: listenBroadcast });
    const otherTab = createContinuityRelay({ actorId, workspace, broadcast: broadcastSync, listen: listenBroadcast });
    const stranger = createContinuityRelay({ actorId: '00000000-0000-4000-8000-000000000002', workspace, broadcast: broadcastSync, listen: listenBroadcast });
    assert.notEqual(page.origin, otherTab.origin);
    const pageHeard = [], tabHeard = [];
    const stops = [page.subscribe((...args) => pageHeard.push(args)), otherTab.subscribe((...args) => tabHeard.push(args))];
    page.publish('conversation-1', { field: 'draft', revision: 4, value: { text: 'never broadcast' } });
    await settle();
    assert.equal(pageHeard.length, 0, 'own save must not come back');
    assert.deepEqual(tabHeard, [['conversation-1', { field: 'draft', revision: 4 }, workspace]], 'peer hears it, without the draft text');
    otherTab.publish('conversation-1', { field: 'saved', revision: 5, value: { messageId: 'm', saved: true } });
    stranger.publish('conversation-1', { field: 'draft', revision: 9 });
    // A surface that announces without a stamp (Club Arena's dock, an older
    // tab) must still be heard.
    broadcastSync(CONTINUITY_SYNC_CHANNEL, { actorId, conversationId: 'conversation-2', workspace, receipt: { field: 'position', revision: 2 } });
    await settle(); stops.forEach(stop => stop());
    assert.deepEqual(pageHeard.map(([id, receipt]) => [id, receipt.field]), [['conversation-1', 'saved'], ['conversation-2', 'position']]);
});

test('the full-page messenger sends and hears continuity announcements only through the relay', () => {
    const hook = read('src/hooks/useMessengerContinuity.js');
    assert.match(hook, /next\.relay = createContinuityRelay\(\{ actorId, workspace, broadcast: broadcastSync, listen: listenBroadcast, rereadDelayMs: PEER_REREAD_DELAY_MS \}\)/);
    assert.match(hook, /committed: \(conversationId, receipt\) => next\.relay\.publish\(conversationId, receipt\)/);
    assert.match(hook, /activeOwner\.relay\.subscribe\(/);
    assert.doesNotMatch(hook, /smarter_poker_continuity_sync/, 'no direct channel use that would bring the self-echo back');
});

// ── Phase 1 (2026-12-20): the page is quiet, cheap and patient ──────────────
test('a refused automatic save is deferred quietly, a refused hand-made change is not', () => {
    const streaks = new Map();
    const draft = { action: 'write', conversationId: 'c', field: 'draft' };
    const first = classifySave(streaks, draft, 429, { error: 'Too many requests', retryAfter: 37 });
    assert.deepEqual(first, { deferred: true, seconds: 37, body: { error: SAVE_DEFERRED, retryAfter: 37, success: false } });
    assert.equal(isDeferredSave({ field: 'draft', message: first.body.error }), true);
    assert.equal(classifySave(new Map(), { action: 'write', conversationId: 'c', field: 'pin' }, 429, {}).deferred, false, 'a pin is the person\'s own action');
    assert.equal(classifySave(new Map(), { action: 'read', conversationId: 'c' }, 429, {}).deferred, false);
    assert.equal(classifySave(new Map(), draft, 503, {}).deferred, false, 'only a refusal for volume is deferred');
    assert.equal(isDeferredSave({ field: 'pin', message: SAVE_DEFERRED }), false);
    assert.deepEqual([undefined, 0, 1, 9999, 'x'].map(retryAfter => deferralSeconds({ retryAfter })), [5, 2, 2, 60, 5]);
});

test('the quiet period is bounded and resets on the first accepted save', () => {
    const streaks = new Map();
    const draft = { action: 'write', conversationId: 'c', field: 'draft' };
    for (let i = 0; i < MAX_QUIET_DEFERRALS; i++) assert.equal(classifySave(streaks, draft, 429, {}).deferred, true, `refusal ${i + 1}`);
    assert.equal(classifySave(streaks, draft, 429, {}).deferred, false, 'a refusal that never ends is shown');
    assert.equal(classifySave(streaks, draft, 200, {}).deferred, false);
    assert.equal(classifySave(streaks, draft, 429, {}).deferred, true, 'an accepted save starts the count again');
});

test('the status strip and the full-page messenger both go through the deferral', () => {
    assert.match(read('src/components/messenger/ContinuityStatus.js'), /errors\.filter\(error => !isDeferredSave\(error\) &&/);
    const hook = read('src/hooks/useMessengerContinuity.js');
    assert.match(hook, /const verdict = classifySave\(next\.deferrals, body, response\.status, data\);/);
    assert.match(hook, /schedule\(next\.controller, body\.conversationId, body\.field, verdict\.seconds \* 1000\)/);
    assert.match(hook, /document\.addEventListener\?\.\('visibilitychange', hidden\)/, 'hiding the tab saves the reading position');
});

test('ten quick saves in another tab cost this page one re-read, and a saved message is never delayed', () => {
    const timers = [];
    const listeners = [];
    const relay = createContinuityRelay({ actorId: 'a', workspace: { workspace: 'social' }, origin: 'me', rereadDelayMs: PEER_REREAD_DELAY_MS,
        broadcast: () => {}, listen: (_, handler) => { listeners.push(handler); return () => { listeners.length = 0; }; },
        setTimer: (fn, ms) => { timers.push({ fn, ms, live: true }); return timers.length - 1; }, clearTimer: id => { timers[id].live = false; } });
    const heard = [];
    const stop = relay.subscribe((id, receipt) => heard.push([id, receipt.field, receipt.revision]));
    const say = (conversationId, field, revision) => listeners[0]({ actorId: 'a', origin: 'peer', conversationId, workspace: { workspace: 'social' }, receipt: { field, revision } });
    for (let revision = 1; revision <= 10; revision++) say('one', 'draft', revision);
    say('two', 'position', 3);
    say('one', 'saved', 7);
    assert.deepEqual(heard, [['one', 'saved', 7]], 'only the saved-message notice is delivered at once');
    assert.deepEqual(timers.map(timer => timer.ms), [PEER_REREAD_DELAY_MS, PEER_REREAD_DELAY_MS], 'one timer per conversation');
    timers.forEach(timer => timer.fn());
    assert.deepEqual(heard, [['one', 'saved', 7], ['one', 'draft', 10], ['two', 'position', 3]], 'one re-read each, with the newest receipt');
    say('one', 'draft', 11); stop();
    assert.equal(timers.at(-1).live, false, 'leaving cancels a held re-read');
});

// ── The floating dock (2026-12-20): the same four behaviours ────────────────
// One dock continuity owner, a fake server and a channel that, like
// BroadcastChannel, hands every announcement to every listener on the page,
// the sender's own included.
const ACTOR = '00000000-0000-4000-8000-000000000001';
const CHAT = '00000000-0000-4000-8000-000000000002';
const SOCIAL = { workspace: 'social' };
const flushMicrotasks = () => new Promise(resolve => setImmediate(resolve));
function world() {
    const listeners = new Set();
    const server = { draft: { text: '', replyToId: null, revision: 0 }, position: { messageId: null, offset: 0, revision: 0 }, pin: { value: false, revision: 0 }, refuse: null };
    const answer = body => {
        if (body.action === 'read') return { ok: true, status: 200, body: { success: true, state: structuredClone({ draft: server.draft, position: server.position, pin: server.pin }), pins: [], saved: [] } };
        if (server.refuse?.(body)) return { ok: false, status: 429, body: { error: 'Too many requests', retryAfter: 7 } };
        const revision = server[body.field].revision;
        if (body.expectedRevision !== revision) return { ok: false, status: 409, body: { success: false, revision, value: server[body.field], error: 'Changed On Another Device' } };
        server[body.field] = body.field === 'pin' ? { value: body.value, revision: revision + 1 } : { ...body.value, revision: revision + 1 };
        return { ok: true, status: 200, body: { success: true, revision: revision + 1, value: body.value } };
    };
    const memory = () => { const data = new Map(); return { get length() { return data.size; }, key: i => [...data.keys()][i], getItem: k => data.get(k) || null, setItem: (k, v) => data.set(k, v), removeItem: k => data.delete(k) }; };
    const clock = () => {
        const timers = [];
        return { timers, setTimer: (fn, ms) => { timers.push({ fn, ms, live: true }); return timers.length - 1; }, clearTimer: id => { if (timers[id]) timers[id].live = false; },
            live: () => timers.filter(timer => timer.live),
            async run() { for (const timer of timers.filter(t => t.live)) { timer.live = false; timer.fn(); } await flushMicrotasks(); await flushMicrotasks(); } };
    };
    const channel = {
        broadcast: (name, payload) => { for (const entry of [...listeners]) if (entry.name === name) entry.handler(structuredClone(payload)); },
        listen: (name, handler) => { const entry = { name, handler }; listeners.add(entry); return () => listeners.delete(entry); },
    };
    // A floating dock with one open chat, wired the way MessengerChat wires it.
    const dock = () => {
        const time = clock(), calls = [];
        const owner = createDockContinuityOwner({ getIdentity: () => ACTOR, notify: () => {}, setTimer: time.setTimer, clearTimer: time.clearTimer });
        const controller = owner.get(ACTOR, SOCIAL, { storage: memory(), broadcast: channel.broadcast, listen: channel.listen,
            request: async body => { calls.push(body); return answer(body); } });
        const close = owner.subscribe(controller, CHAT);
        return { owner, controller, calls, time, close, reads: () => calls.filter(call => call.action === 'read').length, writes: field => calls.filter(call => call.action === 'write' && (!field || call.field === field)) };
    };
    // The full-page messenger in the same tab: its own controller and relay,
    // wired the way useMessengerContinuity wires them.
    const page = () => {
        const time = clock(), calls = [];
        const relay = createContinuityRelay({ actorId: ACTOR, workspace: SOCIAL, broadcast: channel.broadcast, listen: channel.listen, rereadDelayMs: PEER_REREAD_DELAY_MS, setTimer: time.setTimer, clearTimer: time.clearTimer });
        const controller = createContinuityController({ actorId: ACTOR, workspace: SOCIAL, storage: memory(), committed: (id, receipt) => relay.publish(id, receipt),
            request: async body => { calls.push(body); return answer(body); } });
        relay.subscribe((id, receipt, workspace) => controller.acceptCommit(id, receipt, workspace));
        return { controller, calls, time, reads: () => calls.filter(call => call.action === 'read').length };
    };
    return { server, dock, page };
}

test('a dock save is never answered by a re-read from the same dock, and costs each other surface one', async () => {
    const { dock, page } = world();
    const mine = dock(), otherTab = dock(), fullPage = page();
    mine.owner.edit(mine.controller, CHAT, 'draft', { text: 'Hello', replyToId: null });
    assert.deepEqual(mine.time.live().map(timer => timer.ms), [DOCK_DRAFT_SAVE_DELAY_MS], 'a draft is saved after the shared pause');
    await mine.time.run();
    assert.equal(mine.writes('draft').length, 1);
    assert.equal(mine.reads(), 0, 'the dock re-read the conversation in answer to its own save');
    assert.equal(mine.time.live().length, 0, 'no re-read is even waiting');
    // Both peers heard it and answer once, after the batching delay.
    assert.deepEqual(otherTab.time.live().map(timer => timer.ms), [PEER_REREAD_DELAY_MS]);
    assert.deepEqual(fullPage.time.live().map(timer => timer.ms), [PEER_REREAD_DELAY_MS]);
    await otherTab.time.run(); await fullPage.time.run();
    assert.equal(otherTab.reads(), 1); assert.equal(fullPage.reads(), 1);
    assert.equal(otherTab.controller.state(CHAT).draft.text, 'Hello');
    // The other way round: the full page saves, the dock hears it.
    fullPage.controller.edit(CHAT, 'draft', { text: 'Hello From The Page', replyToId: null });
    await fullPage.controller.write(CHAT, 'draft'); await flushMicrotasks();
    assert.equal(fullPage.reads(), 1, 'the page did not re-read for its own save either');
    await mine.time.run();
    assert.equal(mine.reads(), 1, 'the dock heard the full-page messenger');
    assert.equal(mine.controller.state(CHAT).draft.text, 'Hello From The Page');
});

test('ten quick saves in another surface cost an open dock chat one re-read', async () => {
    const { dock, page } = world();
    const mine = dock(), fullPage = page();
    for (let n = 1; n <= 10; n++) {
        fullPage.controller.edit(CHAT, 'draft', { text: `Draft ${n}`, replyToId: null });
        await fullPage.controller.write(CHAT, 'draft');
    }
    await flushMicrotasks();
    assert.equal(mine.reads(), 0);
    assert.deepEqual(mine.time.live().map(timer => timer.ms), [PEER_REREAD_DELAY_MS], 'one held re-read, not ten');
    await mine.time.run();
    assert.equal(mine.reads(), 1);
    assert.equal(mine.controller.state(CHAT).draft.text, 'Draft 10');
    mine.close();
});

test('a refused dock autosave shows nothing and is sent again after the server\'s wait; a refused pin is shown', async () => {
    const { dock, server } = world();
    const mine = dock();
    server.refuse = body => body.field === 'draft';
    mine.owner.edit(mine.controller, CHAT, 'draft', { text: 'Kept On The Device', replyToId: null });
    await mine.time.run();
    assert.equal(mine.writes('draft').length, 1);
    assert.equal(mine.owner.needsAttention(mine.controller, CHAT), false, 'the dock showed "Conversation Sync Needs Attention" for a refused autosave');
    assert.deepEqual(mine.time.live().map(timer => timer.ms), [7000], 'sent again after the server\'s own wait, not inside the same window');
    assert.equal(mine.controller.state(CHAT).draft.text, 'Kept On The Device');
    server.refuse = null;
    await mine.time.run();
    assert.equal(mine.writes('draft').length, 2, 'the save was sent again');
    assert.equal(server.draft.text, 'Kept On The Device');
    assert.equal(mine.controller.errors.size, 0);
    assert.equal(mine.time.live().length, 0);
    // Bounded: a refusal that never ends is shown.
    server.refuse = body => body.field === 'draft';
    mine.owner.edit(mine.controller, CHAT, 'draft', { text: 'Still Refused', replyToId: null });
    for (let n = 1; n <= MAX_QUIET_DEFERRALS; n++) { await mine.time.run(); assert.equal(mine.owner.needsAttention(mine.controller, CHAT), false, `refusal ${n}`); }
    await mine.time.run();
    assert.equal(mine.owner.needsAttention(mine.controller, CHAT), true);
    assert.equal(mine.time.live().length, 0, 'and it is no longer resent on its own');
    // A hand-made change is the person's own action and is shown at once.
    const pinned = dock();
    server.refuse = body => body.field === 'pin';
    await pinned.controller.write(CHAT, 'pin', true);
    assert.equal(pinned.owner.needsAttention(pinned.controller, CHAT), true);
    assert.match(read('src/components/messenger/dock/MessengerChat.jsx'), /\{continuityOwner\.needsAttention\(continuity, id\) && <div key="dock-sync-error"/);
});

test('scrolling a dock chat writes no reading position; closing it writes one', async () => {
    const { dock, server } = world();
    const mine = dock();
    for (let offset = 1; offset <= 25; offset++) mine.owner.edit(mine.controller, CHAT, 'position', { messageId: '00000000-0000-4000-8000-000000000009', offset });
    await flushMicrotasks();
    assert.equal(mine.time.timers.length, 0, 'no timer runs while the person is scrolling');
    assert.equal(mine.writes().length, 0);
    assert.equal(mine.controller.state(CHAT).position.offset, 25, 'the position is on the device at once');
    mine.owner.flush(mine.controller, CHAT); await flushMicrotasks();
    assert.equal(mine.writes('position').length, 1);
    assert.equal(server.position.offset, 25);
    mine.owner.flush(mine.controller, CHAT); await flushMicrotasks();
    assert.equal(mine.writes().length, 1, 'leaving twice saves once');
    // The chat flushes on every way of leaving and on nothing else.
    const chat = read('src/components/messenger/dock/MessengerChat.jsx');
    assert.match(chat, /const leaving = \(\) => continuityOwner\.flush\(continuity, id\);/);
    assert.match(chat, /if \(document\.visibilityState === 'hidden'\) \{ leaving\(\); return; \}/, 'hiding the tab');
    assert.match(chat, /window\.addEventListener\('pagehide', leaving\);/, 'leaving the page');
    assert.match(chat, /return \(\) => \{\n[^\n]*\n[^\n]*\n\s*leaving\(\);/, 'closing or minimising the chat');
    assert.match(chat, /const stop = continuityOwner\.subscribe\(continuity, id\);/);
    assert.doesNotMatch(chat, /smarter_poker_continuity_sync/, 'no direct channel use that would bring the self-echo back');
});

// ── A send clears its draft (2026-12-20) ─────────────────────────────────────
test('a dock send whose draft the server cleared is followed by no save, and the next save expects the new revision', async () => {
    const { dock, server } = world();
    const mine = dock(), otherTab = dock();
    mine.owner.edit(mine.controller, CHAT, 'draft', { text: 'Hello', replyToId: null });
    const captured = mine.controller.state(CHAT).draft;
    const ticket = mine.owner.beginSend(mine.controller, CHAT, captured);
    assert.equal(ticket.revision, 0, 'the send carries the draft\'s revision');
    assert.equal(mine.time.live().length, 0, 'the pending draft save is withdrawn: the send replaces it');
    server.draft = { text: '', replyToId: null, revision: 1 }; // what send-message.js did
    mine.owner.endSend(mine.controller, CHAT, ticket, captured, { sent: true, clearedRevision: 1 });
    await flushMicrotasks();
    assert.equal(mine.writes().length, 0, 'a sent message was followed by a separate draft save');
    assert.equal(mine.reads(), 0);
    assert.deepEqual({ ...mine.controller.state(CHAT).draft, edit: undefined }, { text: '', replyToId: null, revision: 1, dirty: false, edit: undefined });
    assert.equal(mine.time.live().length, 0);
    // Other surfaces are told, through the same path as a normal save.
    await otherTab.time.run();
    assert.equal(otherTab.reads(), 1);
    // The next draft is saved against the revision the send returned.
    mine.owner.edit(mine.controller, CHAT, 'draft', { text: 'Next', replyToId: null });
    await mine.time.run();
    assert.deepEqual(mine.writes('draft').map(call => [call.expectedRevision, call.value.text]), [[1, 'Next']]);
    assert.equal(mine.controller.errors.size, 0);
});

test('text typed after pressing send survives the server\'s clear and is saved against the new revision', async () => {
    const { dock, server } = world();
    const mine = dock();
    mine.owner.edit(mine.controller, CHAT, 'draft', { text: 'Hello', replyToId: null });
    const captured = mine.controller.state(CHAT).draft;
    const ticket = mine.owner.beginSend(mine.controller, CHAT, captured);
    mine.owner.edit(mine.controller, CHAT, 'draft', { text: 'Typed While Sending', replyToId: null });
    server.draft = { text: '', replyToId: null, revision: 1 };
    mine.owner.endSend(mine.controller, CHAT, ticket, captured, { sent: true, clearedRevision: 1 });
    assert.equal(mine.controller.state(CHAT).draft.text, 'Typed While Sending');
    assert.equal(mine.controller.state(CHAT).draft.dirty, true);
    await mine.time.run();
    assert.deepEqual(mine.writes('draft').map(call => [call.expectedRevision, call.value.text]), [[1, 'Typed While Sending']]);
    assert.equal(server.draft.text, 'Typed While Sending');
    assert.equal(mine.controller.errors.size, 0);
});

test('when the send cleared nothing the dock clears the draft the old way, once; a failed send keeps the text', async () => {
    const { dock, server } = world();
    const mine = dock();
    mine.owner.edit(mine.controller, CHAT, 'draft', { text: 'Hello', replyToId: null });
    let captured = mine.controller.state(CHAT).draft;
    let ticket = mine.owner.beginSend(mine.controller, CHAT, captured);
    // A replayed send, a conflict or a failed clear: the answer has no revision.
    mine.owner.endSend(mine.controller, CHAT, ticket, captured, { sent: true, clearedRevision: null });
    await flushMicrotasks(); await mine.time.run();
    assert.deepEqual(mine.writes('draft').map(call => [call.expectedRevision, call.value.text]), [[0, '']], 'exactly one clearing save');
    assert.deepEqual([server.draft.text, server.draft.revision], ['', 1]);
    // A send that did not go through leaves the composer as it was.
    mine.owner.edit(mine.controller, CHAT, 'draft', { text: 'Not Sent Yet', replyToId: null });
    captured = mine.controller.state(CHAT).draft;
    ticket = mine.owner.beginSend(mine.controller, CHAT, captured);
    mine.owner.endSend(mine.controller, CHAT, ticket, captured, { sent: false });
    assert.equal(mine.controller.state(CHAT).draft.text, 'Not Sent Yet');
    await mine.time.run();
    assert.equal(server.draft.text, 'Not Sent Yet', 'and the withdrawn draft save is rescheduled');
    // No ticket while a draft save is still on its way: its revision is not settled.
    mine.owner.edit(mine.controller, CHAT, 'draft', { text: 'Saving', replyToId: null });
    const saving = mine.controller.write(CHAT, 'draft');
    assert.equal(mine.owner.beginSend(mine.controller, CHAT, mine.controller.state(CHAT).draft), null);
    await saving;
    // The chat sends through the owner and never clears on its own.
    const chat = read('src/components/messenger/dock/MessengerChat.jsx');
    assert.match(chat, /const ticket = capturedDraft && !operation\.inFlight && !operation\.receipt \? continuityOwner\.beginSend\(continuity, id, capturedDraft\) : null;/);
    assert.match(chat, /draftRevision: ticket\?\.revision,/);
    assert.match(chat, /continuityOwner\.endSend\(continuity, id, ticket, capturedDraft, \{ sent: Boolean\(operation\.receipt\), clearedRevision: ticket \? takeClearedDraftRevision\(operation\) : null \}\);/);
    assert.doesNotMatch(chat, /clearDraftIfUnchanged|void continuity\.write\(id, 'draft'\); \}\s*nearBottom/);
});
