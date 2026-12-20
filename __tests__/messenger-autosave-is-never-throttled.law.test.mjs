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
    DRAFT_SAVE_DELAY_MS, EXPLICIT_SAVE_ALLOWANCE, FULL_PAGE_DRAFT_SAVE_DELAY_MS, PEER_REREAD_DELAY_MS, POSITION_SAVE_DELAY_MS,
} from '../src/lib/messenger/continuityBudget.mjs';
import { CONTINUITY_SYNC_CHANNEL, createContinuityRelay } from '../src/lib/messenger/continuityRelay.mjs';
import { classifySave, deferralSeconds, isDeferredSave, MAX_QUIET_DEFERRALS, SAVE_DEFERRED } from '../src/lib/messenger/continuityDeferral.mjs';
import { broadcastSync, listenBroadcast } from '../vendor/commander-shared/src/lib/broadcastSync.js';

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
    assert.equal(AUTOSAVE_CEILING, Math.ceil(CONTINUITY_WINDOW_MS / DRAFT_SAVE_DELAY_MS) + Math.ceil(CONTINUITY_WINDOW_MS / POSITION_SAVE_DELAY_MS));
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
    // The dock is byte-identical with Club Arena's copy, so it keeps literals;
    // they must not be faster than the shared delays.
    const dock = read('src/components/messenger/dock/MessengerChat.jsx');
    const draft = [...dock.matchAll(/continuity\.write\(id, 'draft'\), (\d+)\)/g)].map(m => Number(m[1]));
    const position = [...dock.matchAll(/continuity\.write\(id, 'position'\), (\d+)\)/g)].map(m => Number(m[1]));
    assert.ok(draft.length >= 1 && position.length >= 1, 'dock save timers were not found; update this law with their new form');
    for (const delay of draft) assert.ok(delay >= DRAFT_SAVE_DELAY_MS, 'dock draft save delay');
    for (const delay of position) assert.ok(delay >= POSITION_SAVE_DELAY_MS, 'dock position save delay');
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
const settle = () => new Promise(resolve => setTimeout(resolve, 60));

test('a page hears its own continuity announcement unless the relay stamps it (the defect, reproduced)', async () => {
    const heard = [];
    const stop = listenBroadcast(CONTINUITY_SYNC_CHANNEL, event => heard.push(event));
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
    // The dock announces without a stamp; the page must still hear it.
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
