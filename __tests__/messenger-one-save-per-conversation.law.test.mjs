// LAW (2026-12-21): leaving a conversation costs one continuity save request,
// not one per field. MSGR-ONE-SAVE-PER-CONVERSATION-1
//
// What happened: the full-page messenger and the floating dock save a
// conversation's draft and its reading position. Each was its own request to
// /api/messenger/continuity, so switching conversation, closing or minimising
// a dock chat, hiding the tab or closing the page sent two requests whenever
// both were waiting (and on the full page the reading position is recorded on
// every leave, so that was nearly every time someone had typed).
//
// How it got in: the continuity controller saves one field at a time, on
// purpose (each field has its own revision and conflict), and the surfaces
// called it once per waiting field. Nothing sat between the controller and
// the network to notice that two saves were leaving in the same turn.
//
// Every test below drives the REAL controller, hook, dock owner, batcher,
// route and server writer. Only the database, the sign-in and the network
// are fakes. The request counts per sequence are pinned so they cannot grow.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import { applyRateLimit } from '../src/lib/apiRateLimit.js';
import { CONTINUITY_LIMITS, DOCK_DRAFT_SAVE_DELAY_MS, FULL_PAGE_DRAFT_SAVE_DELAY_MS, PEER_REREAD_DELAY_MS } from '../src/lib/messenger/continuityBudget.mjs';
import { CONTINUITY_PREFIX, createContinuityController } from '../src/lib/messengerContinuity.mjs';
import { createDockContinuityOwner } from '../src/components/messenger/dock/dockContinuityOwner.mjs';
import { classifySave, isDeferredSave } from '../src/lib/messenger/continuityDeferral.mjs';
import { createContinuityRelay } from '../src/lib/messenger/continuityRelay.mjs';
import { createSaveBatcher } from '../src/lib/messenger/continuitySaveBatch.mjs';
import { beginSentDraft, settleSentDraft } from '../src/lib/messenger/sentDraft.mjs';

const read = path => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ACTOR = id(1), CHAT = id(2), NEXT = id(3), MESSAGE = id(4), OTHER_MESSAGE = id(5);
const SOCIAL = { workspace: 'social' };
const turn = () => new Promise(resolve => setImmediate(resolve));
const settle = async () => { await turn(); await turn(); await turn(); };

function moduleAt(path, mocks) {
    const mod = { exports: {} };
    const code = ts.transpileModule(read(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    new Function('require', 'module', 'exports', 'process', 'console', code)(() => mocks, mod, mod.exports, { env: { SUPABASE_SERVICE_ROLE_KEY: 'local-fixture' } }, { warn() {} });
    return mod.exports;
}

let sessions = 0;
// The real route and the real server writer over a compare-and-set database:
// a save is accepted only at the revision the field is on, as in production.
function server({ limiter = () => true, combinedUnknown = false } = {}) {
    const rows = new Map(), http = [], saves = [], access = [];
    let refusals = 0;
    const row = (conversationId, field) => {
        const key = `${conversationId}:${field}`;
        if (!rows.has(key)) rows.set(key, { revision: 0, value: field === 'draft' ? { text: '', replyToId: null } : field === 'position' ? { messageId: null, offset: 0 } : false });
        return rows.get(key);
    };
    const db = { async rpc(name, args) {
        assert.equal(name, 'fn_messenger_continuity_write');
        const current = row(args.p_conversation_id, args.p_field);
        saves.push({ field: args.p_field, expected: args.p_expected_revision, accepted: current.revision === args.p_expected_revision });
        if (current.revision !== args.p_expected_revision) return { data: { success: false, field: args.p_field, revision: current.revision, value: current.value } };
        current.revision++; current.value = args.p_value;
        return { data: { success: true, field: args.p_field, revision: current.revision, value: current.value } };
    } };
    const helper = moduleAt('src/lib/messengerContinuityServer.mjs', { getMessengerWorkspace: async () => { access.push(1); return {}; } });
    const route = moduleAt('pages/api/messenger/continuity.js', { ...helper, createClient: () => db,
        getServerUserWithFallback: async () => ({ user: { id: ACTOR } }), applyRateLimit: limiter, CONTINUITY_LIMITS }).default;
    const n = ++sessions;
    const req = { url: '/api/messenger/continuity', method: 'POST', headers: { authorization: `Bearer ${'h'.repeat(40)}.one-save-${String(n).padStart(20, '0')}`, 'x-real-ip': `198.51.100.${n}` } };
    const post = async body => {
        http.push(structuredClone(body));
        if (refusals > 0) { refusals--; return { ok: false, status: 429, body: { success: false, error: 'Too many requests', retryAfter: 3 } }; }
        // A server from before combined saves treats the body as a malformed one-field save.
        if (combinedUnknown && body.writes) return { ok: false, status: 400, body: { success: false, error: 'Invalid Messenger State' } };
        if (body.action === 'read') {
            const state = Object.fromEntries(['draft', 'position'].map(field => [field, { ...row(body.conversationId, field).value, revision: row(body.conversationId, field).revision }]));
            return { ok: true, status: 200, body: { success: true, ...(body.conversationId ? { state: { ...state, pin: { value: false, revision: 0 } } } : { states: {} }), pins: [], saved: [] } };
        }
        const res = { statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(v) { this.statusCode = v; return this; }, json(v) { this.body = v; return this; } };
        await route({ ...req, body }, res);
        return { ok: res.statusCode === 200, status: res.statusCode, body: res.body };
    };
    // What one request was, in words: "save draft", "save draft+position", "read".
    const kind = body => body.action === 'read' ? 'read' : `save ${body.writes ? body.writes.map(write => write.field).sort().join('+') : body.field}`;
    return { post, http, saves, access, row, kinds: (from = 0) => http.slice(from).map(kind), refuseNext: count => { refusals = count; },
        // Another device (or the send route) changes a field underneath this surface.
        elsewhere(conversationId, field, value) { const current = row(conversationId, field); current.revision++; current.value = value; return current.revision; } };
}

const memory = () => { const data = new Map(); return { get length() { return data.size; }, key: i => [...data.keys()][i], getItem: k => data.get(k) || null, setItem: (k, v) => data.set(k, v), removeItem: k => data.delete(k) }; };

// The full-page messenger: the real hook, driven the way pages/hub/messenger.js drives it.
function fullPage(world) {
    const source = read('src/hooks/useMessengerContinuity.js').replace(/^import .*;\n/gm, '').replace('export default function', 'function');
    const timers = new Map(), windowListeners = new Map(), documentListeners = new Map(), effects = [], fetches = [];
    let timerId = 0;
    const fakeWindow = { localStorage: memory(), addEventListener: (name, handler) => windowListeners.set(name, handler), removeEventListener: name => windowListeners.delete(name) };
    const fakeDocument = { visibilityState: 'visible', addEventListener: (name, handler) => documentListeners.set(name, handler), removeEventListener: name => documentListeners.delete(name) };
    const factory = new Function('useEffect', 'useRef', 'useState', 'createContinuityController', 'CONTINUITY_PREFIX', 'isMessageId', 'broadcastSync', 'listenBroadcast', 'authedFetch', 'getAccessToken', 'window', 'document', 'setTimeout', 'clearTimeout', 'createContinuityRelay', 'FULL_PAGE_DRAFT_SAVE_DELAY_MS', 'PEER_REREAD_DELAY_MS', 'classifySave', 'beginSentDraft', 'settleSentDraft', 'createSaveBatcher', source + '\nreturn useMessengerContinuity;');
    const mountHook = factory(callback => effects.push(callback), value => ({ current: value }), () => [0, () => {}], createContinuityController, CONTINUITY_PREFIX,
        input => /^[\da-f-]{36}$/i.test(input), () => {}, () => () => {}, async (url, options) => {
            const body = JSON.parse(options.body);
            fetches.push({ url, action: body.action, keepalive: options.keepalive === true });
            const result = await world.post(body);
            return { ok: result.ok, status: result.status, json: async () => result.body };
        }, () => 'local-fixture', fakeWindow, fakeDocument, (callback, ms) => { timers.set(++timerId, { callback, ms }); return timerId; }, key => timers.delete(key),
        createContinuityRelay, FULL_PAGE_DRAFT_SAVE_DELAY_MS, PEER_REREAD_DELAY_MS, classifySave, beginSentDraft, settleSentDraft, createSaveBatcher);
    const hook = mountHook({ actorId: ACTOR, scope: 'one', workspace: SOCIAL, identityRef: { current: ACTOR } });
    return { hook, controller: hook.controller, fetches, timers,
        async open() { effects[0](); await hook.controller.read(CHAT); await settle(); },
        type: text => hook.edit(CHAT, 'draft', { text, replyToId: null }),
        scroll: (messageId = MESSAGE, offset = -4) => hook.edit(CHAT, 'position', { messageId, offset }),
        // The typing pause (or the server's wait after a refusal) has passed.
        async pause() { for (const [key, timer] of [...timers]) { timers.delete(key); timer.callback(); } await settle(); },
        // handleSelectConversation: record where the person was, flush, read the next conversation.
        async switchTo(next, boundary = { messageId: OTHER_MESSAGE, offset: 12 }) {
            if (boundary) hook.edit(CHAT, 'position', boundary);
            hook.flush();
            await hook.controller.read(next); await settle();
        },
        // Closing the tab: the browser hides the document, then fires pagehide.
        async closeTab() {
            fakeDocument.visibilityState = 'hidden';
            documentListeners.get('visibilitychange')({ type: 'visibilitychange' });
            windowListeners.get('pagehide')({ type: 'pagehide' });
            await settle();
        },
        // handleSendMessage: the send carries the draft's revision and the server clears the draft with it.
        async send() {
            const ticket = hook.beginSend(CHAT, hook.controller.state(CHAT).draft);
            assert.ok(ticket, 'the send carries the draft revision');
            assert.equal(ticket.revision, world.row(CHAT, 'draft').revision, 'expectedDraftRevision is the revision the server holds');
            hook.endSend(ticket, { sent: true, clearedRevision: world.elsewhere(CHAT, 'draft', { text: '', replyToId: null }) });
            await settle();
        } };
}

// One open chat in the floating dock: the real owner, driven the way MessengerChat drives it.
function dockChat(world) {
    const timers = [];
    const owner = createDockContinuityOwner({ getIdentity: () => ACTOR, notify: () => {},
        setTimer: (fn, ms) => { timers.push({ fn, ms, live: true }); return timers.length - 1; }, clearTimer: key => { if (timers[key]) timers[key].live = false; } });
    const controller = owner.get(ACTOR, SOCIAL, { storage: memory(), request: world.post });
    return { owner, controller, timers,
        type: text => owner.edit(controller, CHAT, 'draft', { text, replyToId: null }),
        scroll: (messageId = MESSAGE, offset = -4) => owner.edit(controller, CHAT, 'position', { messageId, offset }),
        async pause() { for (const timer of timers.filter(item => item.live)) { timer.live = false; timer.fn(); } await settle(); },
        // Closing or minimising the chat, hiding the tab and pagehide all end here.
        async leave() { owner.flush(controller, CHAT); await settle(); },
        async send() {
            const captured = controller.state(CHAT).draft;
            const ticket = owner.beginSend(controller, CHAT, captured);
            assert.ok(ticket);
            assert.equal(ticket.revision, world.row(CHAT, 'draft').revision);
            owner.endSend(controller, CHAT, ticket, captured, { sent: true, clearedRevision: world.elsewhere(CHAT, 'draft', { text: '', replyToId: null }) });
            await settle();
        } };
}

// ── The request count of every sequence, full page ──────────────────────────
test('full page: type a message and send is one draft save for the pause and nothing for the send', async () => {
    const world = server(), page = fullPage(world);
    await page.open(); const from = world.http.length;
    page.type('Hello'); await page.pause();
    await page.send();
    assert.deepEqual(world.kinds(from), ['save draft']);
    // Sent before the typing pause ended: the send clears the draft, no save at all.
    const before = world.http.length;
    page.type('Quick'); await page.send(); await page.pause();
    assert.deepEqual(world.kinds(before), []);
    assert.equal(page.controller.state(CHAT).draft.text, '');
});

test('full page: type, then switch conversation is ONE save and the next conversation\'s read', async () => {
    const world = server(), page = fullPage(world);
    await page.open(); const from = world.http.length;
    page.type('Half A Thought');
    await page.switchTo(NEXT);
    assert.deepEqual(world.kinds(from).sort(), ['read', 'save draft+position'], 'the draft and the reading position must leave in one request');
    assert.equal(world.row(CHAT, 'draft').value.text, 'Half A Thought');
    assert.deepEqual(world.row(CHAT, 'position').value, { messageId: OTHER_MESSAGE, offset: 12 });
    const state = page.controller.state(CHAT);
    assert.deepEqual([state.draft.dirty, state.draft.revision, state.position.dirty, state.position.revision], [false, 1, false, 1]);
    assert.equal(page.controller.errors.size, 0);
    // Shared work is done once; each field is still its own compare-and-set.
    assert.equal(world.access.length, 1, 'one access check for the one request');
    assert.deepEqual(world.saves, [{ field: 'draft', expected: 0, accepted: true }, { field: 'position', expected: 0, accepted: true }]);
});

test('full page: scroll, then switch conversation is one save in the body older servers and clients know', async () => {
    const world = server(), page = fullPage(world);
    await page.open(); const from = world.http.length;
    page.scroll();
    await page.switchTo(NEXT, null);
    assert.deepEqual(world.kinds(from).sort(), ['read', 'save position']);
    assert.deepEqual(world.http.slice(from).find(body => body.action === 'write'), { action: 'write', conversationId: CHAT, field: 'position', expectedRevision: 0, value: { messageId: MESSAGE, offset: -4 } });
});

test('full page: closing the tab mid-draft is one save, sent so it outlives the page', async () => {
    const world = server(), page = fullPage(world);
    await page.open(); const from = world.http.length;
    page.type('Not Finished');
    await page.closeTab();
    assert.deepEqual(world.kinds(from), ['save draft'], 'hiding the tab and pagehide together send the draft once');
    assert.deepEqual(world.http[from], { action: 'write', conversationId: CHAT, field: 'draft', expectedRevision: 0, value: { text: 'Not Finished', replyToId: null } });
    // Having scrolled as well: still one request.
    const world2 = server(), page2 = fullPage(world2);
    await page2.open(); const from2 = world2.http.length;
    page2.type('Not Finished'); page2.scroll();
    await page2.closeTab();
    assert.deepEqual(world2.kinds(from2), ['save draft+position']);
    // A save that starts while the page is going away must be allowed to finish after it.
    const saves = [...page.fetches, ...page2.fetches].filter(call => call.action === 'write');
    assert.equal(saves.length, 2);
    assert.ok(saves.every(call => call.keepalive), 'every save is a keepalive request');
    assert.ok([...page.fetches, ...page2.fetches].filter(call => call.action === 'read').every(call => !call.keepalive));
});

// ── The request count of every sequence, floating dock ──────────────────────
test('dock: the same sequences cost the same single requests', async () => {
    // Type and send.
    let world = server(), chat = dockChat(world);
    chat.type('Hello'); await chat.pause(); await chat.send();
    assert.deepEqual(world.kinds(), ['save draft']);
    // Type, scroll, close the chat.
    world = server(); chat = dockChat(world);
    chat.type('Half A Thought'); chat.scroll();
    await chat.leave();
    assert.deepEqual(world.kinds(), ['save draft+position'], 'closing a dock chat must send one request');
    assert.equal(chat.controller.errors.size, 0);
    assert.deepEqual([chat.controller.state(CHAT).draft.dirty, chat.controller.state(CHAT).position.dirty], [false, false]);
    // Scroll only, close the chat; type only, close the chat.
    world = server(); chat = dockChat(world);
    chat.scroll(); await chat.leave();
    chat.type('Later'); await chat.leave();
    assert.deepEqual(world.kinds(), ['save position', 'save draft']);
    // Nothing waiting: nothing sent.
    await chat.leave();
    assert.equal(world.http.length, 2);
});

// ── A combined request never mixes the two fields' revisions ────────────────
test('a draft changed on another device is refused alone; the position in the same request is saved', async () => {
    const world = server(), chat = dockChat(world);
    chat.type('Mine'); chat.scroll();
    const theirs = world.elsewhere(CHAT, 'draft', { text: 'Theirs', replyToId: null });
    await chat.leave();
    assert.deepEqual(world.kinds(), ['save draft+position']);
    const { draft, position } = chat.controller.state(CHAT);
    assert.equal(draft.conflict, true);
    assert.deepEqual([draft.text, draft.dirty, draft.remote.text, draft.remote.revision], ['Mine', true, 'Theirs', theirs]);
    assert.deepEqual([position.dirty, position.revision, position.messageId], [false, 1, MESSAGE]);
    assert.deepEqual(world.row(CHAT, 'draft').value, { text: 'Theirs', replyToId: null }, 'the stale draft overwrote the newer one');
    assert.deepEqual(world.row(CHAT, 'position').value, { messageId: MESSAGE, offset: -4 });
    assert.equal(chat.owner.needsAttention(chat.controller, CHAT), false, 'a cross-device difference stays quiet');
});

test('a reading position changed on another device is refused alone; the draft in the same request is saved', async () => {
    const world = server(), page = fullPage(world);
    await page.open();
    page.type('Mine');
    const theirs = world.elsewhere(CHAT, 'position', { messageId: MESSAGE, offset: 40 });
    const from = world.http.length;
    await page.switchTo(NEXT);
    assert.deepEqual(world.kinds(from).sort(), ['read', 'save draft+position']);
    const { draft, position } = page.controller.state(CHAT);
    assert.deepEqual([draft.dirty, draft.revision, draft.text], [false, 1, 'Mine']);
    assert.equal(position.conflict, true);
    assert.equal(position.remote.revision, theirs);
    assert.deepEqual(world.row(CHAT, 'position').value, { messageId: MESSAGE, offset: 40 }, 'the stale position overwrote the newer one');
    assert.equal(world.row(CHAT, 'draft').value.text, 'Mine');
});

test('after a combined save a send still carries the draft\'s own revision and clears it without a request', async () => {
    const world = server(), chat = dockChat(world);
    chat.type('Send Me'); chat.scroll(MESSAGE, -4); await chat.leave();
    chat.scroll(OTHER_MESSAGE, 9); await chat.leave();
    // The position is on revision 2, the draft on 1: the send must carry 1.
    assert.deepEqual([world.row(CHAT, 'draft').revision, world.row(CHAT, 'position').revision], [1, 2]);
    const from = world.http.length;
    await chat.send();
    assert.deepEqual(world.kinds(from), []);
    assert.deepEqual([chat.controller.state(CHAT).draft.text, chat.controller.state(CHAT).draft.revision, chat.controller.state(CHAT).draft.dirty], ['', 2, false]);
    // Text typed after pressing send is kept and saved against the cleared draft's revision.
    chat.type('Next'); const captured = chat.controller.state(CHAT).draft;
    const ticket = chat.owner.beginSend(chat.controller, CHAT, captured);
    chat.type('Next And More');
    chat.owner.endSend(chat.controller, CHAT, ticket, captured, { sent: true, clearedRevision: world.elsewhere(CHAT, 'draft', { text: '', replyToId: null }) });
    await chat.pause();
    assert.deepEqual(world.kinds(from), ['save draft']);
    assert.equal(world.row(CHAT, 'draft').value.text, 'Next And More');
});

test('a refused combined save is quiet for both fields and both are saved after the server\'s wait', async () => {
    const world = server(), chat = dockChat(world);
    chat.type('Patient'); chat.scroll();
    world.refuseNext(1);
    await chat.leave();
    assert.deepEqual(world.kinds(), ['save draft+position']);
    assert.equal(chat.owner.needsAttention(chat.controller, CHAT), false);
    assert.ok([...chat.controller.errors.values()].every(isDeferredSave));
    assert.deepEqual(chat.timers.filter(timer => timer.live).map(timer => timer.ms), [3000, 3000], 'each field waits the server\'s own figure');
    await chat.pause();
    assert.equal(chat.controller.errors.size, 0);
    assert.equal(world.row(CHAT, 'draft').value.text, 'Patient');
    assert.equal(world.row(CHAT, 'position').value.messageId, MESSAGE);
});

test('a server that does not know combined saves gets them one at a time, with nothing shown', async () => {
    const world = server({ combinedUnknown: true }), chat = dockChat(world);
    chat.type('Rolled Back'); chat.scroll();
    await chat.leave();
    assert.deepEqual(world.kinds(), ['save draft+position', 'save draft', 'save position']);
    assert.equal(chat.controller.errors.size, 0);
    assert.equal(world.row(CHAT, 'draft').value.text, 'Rolled Back');
    // It is not asked again for the life of the page.
    chat.type('Again'); chat.scroll(OTHER_MESSAGE, 1); await chat.leave();
    assert.deepEqual(world.kinds(3), ['save draft', 'save position']);
});

// ── The batcher on its own ──────────────────────────────────────────────────
test('only a draft and a reading position of one conversation, asked for in the same turn, share a request', async () => {
    const sent = [];
    const send = createSaveBatcher(async body => { sent.push(body); return body.writes
        ? { ok: true, status: 200, body: { success: true, results: body.writes.map(write => ({ field: write.field, status: 200, body: { success: true, revision: write.expectedRevision + 1 } })) } }
        : { ok: true, status: 200, body: { success: true, revision: 1 } }; });
    const write = (conversationId, field, value) => send({ action: 'write', conversationId, field, expectedRevision: 0, value });
    const answers = await Promise.all([write(CHAT, 'draft', { text: 'a', replyToId: null }), write(NEXT, 'position', { messageId: null, offset: 0 }),
        write(CHAT, 'pin', true), write(CHAT, 'saved', { messageId: MESSAGE, saved: true }), send({ action: 'read', conversationId: CHAT }),
        write(CHAT, 'position', { messageId: MESSAGE, offset: 1 })]);
    assert.equal(sent.length, 5, 'two conversations, a pin, a saved message and a read are never merged');
    assert.equal(sent.filter(body => body.writes).length, 1);
    assert.deepEqual(sent.find(body => body.writes), { action: 'write', conversationId: CHAT, writes: [
        { field: 'draft', expectedRevision: 0, value: { text: 'a', replyToId: null } }, { field: 'position', expectedRevision: 0, value: { messageId: MESSAGE, offset: 1 } }] });
    assert.ok(answers.every(answer => answer.ok && answer.status === 200));
    // The same field twice in one turn is never folded into one body.
    sent.length = 0;
    await Promise.all([write(CHAT, 'draft', { text: 'b', replyToId: null }), write(CHAT, 'draft', { text: 'c', replyToId: null })]);
    assert.deepEqual(sent.map(body => body.value.text).sort(), ['b', 'c']);
    // A network failure reaches every save that was in the request.
    const failing = createSaveBatcher(async () => { throw new Error('Offline'); });
    const failed = await Promise.allSettled([failing({ action: 'write', conversationId: CHAT, field: 'draft', expectedRevision: 0, value: {} }),
        failing({ action: 'write', conversationId: CHAT, field: 'position', expectedRevision: 0, value: {} })]);
    assert.deepEqual(failed.map(result => result.reason?.message), ['Offline', 'Offline']);
});

// ── The route ───────────────────────────────────────────────────────────────
test('the route answers one-field bodies exactly as before, and a combined body field by field', async () => {
    const world = server();
    const draft = { action: 'write', conversationId: CHAT, field: 'draft', expectedRevision: 0, value: { text: 'Old Client', replyToId: null } };
    assert.deepEqual(await world.post(draft), { ok: true, status: 200, body: { success: true, field: 'draft', revision: 1, value: { text: 'Old Client', replyToId: null } } });
    assert.deepEqual(await world.post(draft), { ok: false, status: 409, body: { success: false, field: 'draft', revision: 1, value: { text: 'Old Client', replyToId: null }, error: 'Changed On Another Device' } });
    assert.deepEqual(await world.post({ action: 'write', conversationId: CHAT, field: 'pin', expectedRevision: 0, value: true }), { ok: true, status: 200, body: { success: true, field: 'pin', revision: 1, value: true } });
    // Combined: one stale field, one good field, each with the answer it would have had alone.
    const combined = await world.post({ action: 'write', conversationId: CHAT, writes: [
        { field: 'draft', expectedRevision: 0, value: { text: 'Stale', replyToId: null } }, { field: 'position', expectedRevision: 0, value: { messageId: MESSAGE, offset: 3 } }] });
    assert.deepEqual(combined, { ok: true, status: 200, body: { success: true, results: [
        { field: 'draft', status: 409, body: { success: false, field: 'draft', revision: 1, value: { text: 'Old Client', replyToId: null }, error: 'Changed On Another Device' } },
        { field: 'position', status: 200, body: { success: true, field: 'position', revision: 1, value: { messageId: MESSAGE, offset: 3 } } }] } });
    // A malformed field is refused alone.
    const partial = await world.post({ action: 'write', conversationId: CHAT, writes: [
        { field: 'draft', expectedRevision: 1, value: { text: 5 } }, { field: 'position', expectedRevision: 1, value: { messageId: MESSAGE, offset: 4 } }] });
    assert.deepEqual(partial.body.results.map(result => [result.field, result.status, result.body.success]), [['draft', 400, false], ['position', 200, true]]);
    assert.equal(partial.body.results[0].body.error, 'Invalid Messenger State');
    // Only a draft and a reading position, once each, can share a request.
    const saved = world.saves.length;
    for (const writes of [[], [{ field: 'pin', expectedRevision: 1, value: false }], [{ field: 'saved', expectedRevision: 0, value: { messageId: MESSAGE, saved: true } }],
        [{ field: 'draft', expectedRevision: 1, value: { text: 'a', replyToId: null } }, { field: 'draft', expectedRevision: 2, value: { text: 'b', replyToId: null } }],
        [{ field: 'draft', expectedRevision: 1, value: { text: 'a', replyToId: null } }, { field: 'position', expectedRevision: 2, value: { messageId: null, offset: 0 } }, { field: 'pin', expectedRevision: 1, value: false }],
        [{ field: 'position', expectedRevision: 2, value: { messageId: null, offset: 0 }, conversationId: NEXT }], ['draft']]) {
        const refused = await world.post({ action: 'write', conversationId: CHAT, writes });
        assert.deepEqual([refused.status, refused.body], [400, { success: false, error: 'Invalid Messenger State' }], JSON.stringify(writes));
    }
    assert.equal(world.saves.length, saved, 'a refused combined body reached the database');
});

test('the save cap still counts saves: a combined request is charged once per field', async () => {
    const world = server({ limiter: applyRateLimit });
    const both = revision => ({ action: 'write', conversationId: CHAT, writes: [
        { field: 'draft', expectedRevision: revision, value: { text: `Draft ${revision}`, replyToId: null } }, { field: 'position', expectedRevision: revision, value: { messageId: MESSAGE, offset: revision } }] });
    const pairs = Math.floor(CONTINUITY_LIMITS.write.max / 2);
    for (let n = 0; n < pairs; n++) assert.equal((await world.post(both(n))).status, 200, `combined save ${n + 1}`);
    assert.equal(world.saves.length, pairs * 2);
    for (let n = pairs * 2; n < CONTINUITY_LIMITS.write.max; n++) assert.equal((await world.post({ action: 'write', conversationId: CHAT, field: 'pin', expectedRevision: n - pairs * 2, value: true })).status, 200);
    const over = await world.post(both(pairs));
    assert.deepEqual([over.status, over.body.error], [429, 'Too many requests']);
    assert.equal(world.saves.length, CONTINUITY_LIMITS.write.max, 'a refused request saved something');
});

// ── Wiring ──────────────────────────────────────────────────────────────────
test('both surfaces send through the batcher and the page still flushes on every way of leaving', () => {
    const hook = read('src/hooks/useMessengerContinuity.js');
    assert.match(hook, /const send = createSaveBatcher\(/);
    assert.match(hook, /const response = await send\(body\);/);
    assert.equal((hook.match(/authedFetch\(/g) || []).length, 1, 'one place in the hook talks to the continuity route');
    const owner = read('src/components/messenger/dock/dockContinuityOwner.mjs');
    assert.match(owner, /const send = createSaveBatcher\(request\);/);
    assert.match(owner, /const result = await send\(body\);/);
    assert.equal((owner.match(/\brequest\(/g) || []).length, 0, 'the dock owner never calls the network around the batcher');
    const page = read('pages/hub/messenger.js');
    assert.match(page, /rememberReadingPosition\(\);\s+flushContinuity\(\);/, 'switching conversation records the position and flushes once');
    assert.equal((page.match(/flushContinuity\(/g) || []).length, 1);
    assert.equal(DOCK_DRAFT_SAVE_DELAY_MS, FULL_PAGE_DRAFT_SAVE_DELAY_MS);
    assert.equal(read('src/lib/messengerContinuity.mjs'), read('src/components/messenger/dock/messengerContinuity.mjs'), 'the two controller copies stay identical');
});

test('the dock sends its saves so that they survive the tab closing', async () => {
    const { readFileSync } = await import('node:fs');
    const chat = readFileSync(new URL('../src/components/messenger/dock/MessengerChat.jsx', import.meta.url), 'utf8');
    assert.match(chat, /services\.request\('\/api\/messenger\/continuity',[^\n]*body\?\.action === 'write' \? \{ keepalive: true \} : \{\}/);
});
