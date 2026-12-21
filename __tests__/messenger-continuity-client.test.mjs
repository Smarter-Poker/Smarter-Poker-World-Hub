import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { CONTINUITY_PREFIX, createContinuityController, readLocalContinuity, visibleMessageBoundary } from '../src/lib/messengerContinuity.mjs';
import { FULL_PAGE_DRAFT_SAVE_DELAY_MS, PEER_REREAD_DELAY_MS } from '../src/lib/messenger/continuityBudget.mjs';
import { classifySave, isDeferredSave, SAVE_DEFERRED } from '../src/lib/messenger/continuityDeferral.mjs';
import { createContinuityRelay } from '../src/lib/messenger/continuityRelay.mjs';
import { beginSentDraft, settleSentDraft } from '../src/lib/messenger/sentDraft.mjs';
import { createSaveBatcher } from '../src/lib/messenger/continuitySaveBatch.mjs';

const id = number => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
const actor = id(1), conversation = id(2), other = id(3), message = id(4);
const value = (text = '', revision = 0) => ({ draft: { text, replyToId: null, revision }, pin: { value: false, revision: 0 }, position: { messageId: null, offset: 0, revision: 0 } });
const response = body => ({ ok: true, status: 200, body: { success: true, ...body } });
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
const tick = () => new Promise(resolve => setImmediate(resolve));
function storage() {
    const data = new Map();
    return { get length() { return data.size; }, key: index => [...data.keys()][index], getItem: key => data.get(key) || null,
        setItem: (key, item) => data.set(key, item), removeItem: key => data.delete(key), data };
}
function setup(options = {}) {
    const disk = options.storage || storage(), calls = [];
    const controller = createContinuityController({ actorId: actor, workspace: { workspace: 'social', folder: 'messages' }, storage: disk,
        request: async body => { calls.push(body); return options.reply ? options.reply(body, calls.length) : response({ revision: body.expectedRevision + 1, value: body.value }); }, ...options });
    return { controller, disk, calls };
}

test('draft is recovered synchronously only for its actor and conversation; unscoped old pins are ignored', () => {
    const { controller, disk } = setup(); disk.setItem('sp-pinned-conversations', JSON.stringify([other]));
    controller.edit(conversation, 'draft', { text: 'Local draft', replyToId: message });
    assert.equal(readLocalContinuity(disk, actor, conversation).draft.text, 'Local draft');
    assert.equal(readLocalContinuity(disk, other, conversation).draft.text, '');
    assert.equal(readLocalContinuity(disk, actor, other).draft.text, '');
    assert.deepEqual(controller.pins, []);
});
test('corrupt or cross-account local records are ignored', () => {
    const disk = storage(), key = `${CONTINUITY_PREFIX}${actor}:${conversation}`;
    for (const raw of ['{', 'x'.repeat(16385), JSON.stringify({ actorId: other, conversationId: conversation, ...value('private') })]) {
        disk.setItem(key, raw); assert.equal(readLocalContinuity(disk, actor, conversation).draft.text, '');
    }
});
test('reading 1000 empty conversations consumes no draft storage; a real draft still persists', async () => {
    const { controller, disk } = setup({ reply: () => response({ states: Object.fromEntries(Array.from({ length: 1000 }, (_, i) => [id(100 + i), value()])), pins: [], saved: [] }) });
    await controller.read(); assert.equal(disk.length, 0);
    controller.edit(conversation, 'draft', { text: 'Kept', replyToId: null }); assert.equal(disk.length, 1);
});
test('dirty empty clearing intent persists until the server acknowledges it', async () => {
    const { controller, disk } = setup(); controller.edit(conversation, 'draft', { text: 'A', replyToId: null });
    controller.edit(conversation, 'draft', { text: '', replyToId: null }); assert.equal(disk.length, 1);
    await controller.write(conversation, 'draft'); assert.equal(disk.length, 0);
});
test('a delayed initial read cannot erase text typed after dispatch', async () => {
    const wait = deferred(), { controller } = setup({ reply: () => wait.promise });
    const read = controller.read(conversation); controller.edit(conversation, 'draft', { text: 'New typing', replyToId: null });
    wait.resolve(response({ state: value(), pins: [], saved: [] })); await read;
    assert.equal(controller.state(conversation).draft.text, 'New typing'); assert.equal(controller.state(conversation).draft.dirty, true);
});
test('receipt for A keeps newer draft B and coalesces only that explicit edit at the next revision', async () => {
    const wait = deferred(), { controller, calls } = setup({ reply: (body, count) => count === 1 ? wait.promise : response({ revision: 2, value: body.value }) });
    controller.edit(conversation, 'draft', { text: 'A', replyToId: null }); const save = controller.write(conversation, 'draft'); await tick();
    controller.edit(conversation, 'draft', { text: 'B', replyToId: null }); void controller.write(conversation, 'draft');
    wait.resolve(response({ revision: 1, value: { text: 'A', replyToId: null } })); await save; await tick();
    assert.equal(calls.length, 2); assert.equal(calls[1].value.text, 'B'); assert.equal(calls[1].expectedRevision, 1);
    assert.equal(controller.state(conversation).draft.text, 'B'); assert.equal(controller.state(conversation).draft.dirty, false);
});
test('failed A is not retried automatically; explicit retry sends current B', async () => {
    const wait = deferred(), { controller, calls } = setup({ reply: (body, count) => count === 1 ? wait.promise : response({ revision: 1, value: body.value }) });
    controller.edit(conversation, 'draft', { text: 'A', replyToId: null }); const save = controller.write(conversation, 'draft'); await tick();
    controller.edit(conversation, 'draft', { text: 'B', replyToId: null }); void controller.write(conversation, 'draft');
    wait.resolve({ ok: false, status: 503, body: { error: 'Unavailable' } }); await save; await tick();
    assert.equal(calls.length, 1); await controller.retry(controller.errors.get(`${conversation}:draft`));
    assert.equal(calls[1].value.text, 'B'); assert.equal(controller.state(conversation).draft.dirty, false);
});
test('send acknowledgment clears only the captured unchanged draft', async () => {
    const { controller } = setup(); controller.edit(conversation, 'draft', { text: 'A', replyToId: null });
    const captured = controller.state(conversation).draft; controller.edit(conversation, 'draft', { text: 'B', replyToId: null });
    assert.equal(controller.clearDraftIfUnchanged(conversation, captured), false);
    assert.equal(controller.clearDraftIfUnchanged(conversation, controller.state(conversation).draft), true);
    await tick(); assert.equal(controller.state(conversation).draft.text, '');
});
test('draft CAS conflict preserves local text until an explicit Keep uses the authoritative revision', async () => {
    const { controller, calls } = setup({ reply: (body, count) => count === 1 ? { ok: false, status: 409, body: { error: 'Changed', revision: 7, value: { text: 'Remote', replyToId: null } } } : response({ revision: 8 }) });
    controller.edit(conversation, 'draft', { text: 'Local', replyToId: null }); await controller.write(conversation, 'draft');
    assert.equal(controller.state(conversation).draft.text, 'Local'); assert.equal(controller.state(conversation).draft.conflict, true);
    await controller.write(conversation, 'draft'); assert.equal(calls.length, 1);
    await controller.resolve(conversation, 'draft', true); assert.equal(calls[1].expectedRevision, 7); assert.equal(calls[1].value.text, 'Local');
});
test('Use Saved Draft adopts remote without another write', async () => {
    const { controller, calls } = setup({ reply: () => ({ ok: false, status: 409, body: { revision: 3, value: { text: 'Remote', replyToId: message } } }) });
    controller.edit(conversation, 'draft', { text: 'Local', replyToId: null }); await controller.write(conversation, 'draft');
    controller.resolve(conversation, 'draft', false); assert.equal(calls.length, 1); assert.equal(controller.state(conversation).draft.text, 'Remote');
});
test('older storage events cannot replace a newer revision', async () => {
    const { controller, disk } = setup(); controller.edit(conversation, 'draft', { text: 'Newest', replyToId: null }); await controller.write(conversation, 'draft');
    disk.setItem(`${CONTINUITY_PREFIX}${actor}:${conversation}`, JSON.stringify({ actorId: actor, conversationId: conversation, ...value('Old', 0) }));
    controller.acceptLocal(conversation); assert.equal(controller.state(conversation).draft.text, 'Newest');
});
test('storage denial is visible without dropping the in-memory draft', () => {
    const { controller } = setup({ storage: { getItem() { throw Error('Denied'); } } });
    controller.edit(conversation, 'draft', { text: 'Kept', replyToId: null });
    assert.equal(controller.state(conversation).draft.text, 'Kept'); assert.match(controller.errors.get(`local:${conversation}`).message, /Denied/);
});
test('concurrent workspace and selected reads preserve unrelated pins and saved items', async () => {
    const first = deferred(), second = deferred();
    const { controller } = setup({ reply: (_, count) => count === 1 ? first.promise : second.promise });
    const a = controller.read(), b = controller.read(conversation);
    second.resolve(response({ state: { ...value(), pin: { value: true, revision: 1 } }, pins: [conversation], saved: [{ messageId: message, conversationId: conversation, saved: true, revision: 1 }] })); await b;
    first.resolve(response({ states: { [conversation]: value(), [other]: { ...value(), pin: { value: true, revision: 1 } } }, pins: [other], saved: [{ messageId: id(5), conversationId: other, saved: true, revision: 1 }] })); await a;
    assert.deepEqual(new Set(controller.pins), new Set([conversation, other]));
    assert.deepEqual(new Set(controller.saved.map(item => item.messageId)), new Set([message, id(5)]));
});
test('a selected read does not discard other conversations or workspace pagination', async () => {
    const { controller } = setup({ reply: () => response({ state: value(), pins: [], saved: [], hasMoreSaved: false, nextSavedCursor: null }) });
    controller.pins = [conversation, other]; controller.saved = [{ messageId: message, conversationId: other }]; controller.hasMoreSaved = true; controller.nextSavedCursor = { messageId: message };
    await controller.read(conversation); assert.deepEqual(controller.pins, [other]); assert.equal(controller.saved.length, 1); assert.equal(controller.hasMoreSaved, true);
});
test('removal retains tombstone revision for re-save and current-page metadata covers older saved pages', async () => {
    const { controller, calls } = setup(); controller.ingestSavedItems([{ messageId: message, conversationId: conversation, saved: true, revision: 11 }]);
    assert.equal(controller.savedState(message).saved, true);
    await controller.write(conversation, 'saved', { messageId: message, saved: false });
    await controller.write(conversation, 'saved', { messageId: message, saved: true });
    assert.deepEqual(calls.map(call => call.expectedRevision), [11, 12]);
});
test('broadcast removal cannot be resurrected by an older read response', async () => {
    const wait = deferred(), { controller } = setup({ reply: () => wait.promise });
    controller.ingestSavedItems([{ messageId: message, conversationId: conversation, saved: true, revision: 1 }]);
    controller.acceptCommit(conversation, { field: 'saved', revision: 2, value: { messageId: message, saved: false } });
    wait.resolve(response({ state: value(), saved: [{ messageId: message, conversationId: conversation, saved: true, revision: 1 }], pins: [] })); await tick();
    assert.equal(controller.savedState(message).saved, false); assert.equal(controller.saved.length, 0);
});
test('late account response cannot update the former owner or start another write', async () => {
    let active = true; const wait = deferred(), { controller, calls } = setup({ isCurrent: () => active, reply: () => wait.promise });
    const read = controller.read(conversation); active = false; wait.resolve(response({ state: value('Private'), pins: [conversation], saved: [] })); await read;
    await controller.write(conversation, 'pin', true); assert.equal(calls.length, 1); assert.equal(controller.state(conversation).draft.text, '');
});
test('read boundary excludes zero-height placeholders, offscreen rows and temporary IDs', () => {
    const node = (messageId, top, bottom, width = 300) => ({ dataset: { messageId }, getBoundingClientRect: () => ({ top, bottom, left: 0, right: width, height: bottom - top }) });
    const container = { ownerDocument: { defaultView: { innerHeight: 400 } }, getBoundingClientRect: () => ({ top: 100, bottom: 5000 }),
        querySelectorAll: () => [node(message, 100, 100), node(id(5), 90, 125), node('temp-1', 125, 150), node(id(6), 150, 200), node(id(7), 450, 500)] };
    assert.deepEqual(visibleMessageBoundary(container), { first: id(5), last: id(6), offset: -10 });
});
function sendHarness(source) {
    const start = source.indexOf('    const handleSend = () => {'), end = source.indexOf('\n    const handleThumbsUp', start);
    let text = 'My draft', controls;
    const set = value => { text = typeof value === 'function' ? value(text) : value; };
    new Function('text', 'onSend', 'setText', 'setLocalText', 'onDraftChange', 'setShowEmoji', 'navigator', 'inputRef', source.slice(start, end) + '\nhandleSend();')(
        text, (_, options) => { controls = options; }, set, set, undefined, () => {}, {}, { current: null });
    return { text: () => text, set, controls };
}
test('composer baseline reproduces immediate draft loss before a rejected send; new composer waits for durable recording', () => {
    const file = 'src/components/messenger/MessageInput.js';
    // Maintained minimal source fixture from f450a081; CI needs no historical Git objects.
    const baseline = `    const handleSend = () => {
        if (!text.trim()) return;
        onSend(text.trim());
        setText('');
    };
    const handleThumbsUp = () => {};`;
    assert.equal(sendHarness(baseline).text(), '', 'prior composer drops text before send acceptance');
    const current = sendHarness(fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'));
    assert.equal(current.text(), 'My draft'); assert.equal(current.controls.consumeDraft, true);
    current.set('New typing'); current.controls.onRecorded(); assert.equal(current.text(), 'New typing');
    const accepted = sendHarness(fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')); accepted.controls.onRecorded(); assert.equal(accepted.text(), '');
});
test('page uses geometry-driven restoration and persistent composer account/conversation identity', () => {
    const page = fs.readFileSync(new URL('../pages/hub/messenger.js', import.meta.url), 'utf8');
    assert.match(page, /new ResizeObserver\(queuePlacement\)/); assert.match(page, /rows.some\(row => row.getBoundingClientRect\(\).height <= 0\)/);
    // The send clears the draft; the old save is only the fallback when no
    // ticket could be issued (src/lib/messenger/sentDraft.mjs).
    assert.match(page, /draftTicket = beginDraftSend\(conversationId, draftOwner\);\n\s*if \(!draftTicket\) continuity\.clearDraftIfUnchanged\(conversationId, draftOwner\);/);
    assert.match(page, /const draftTicket = options\.onRecorded\?\.\(\) \|\| null;\n\s*return runSendOperation\(operation, draftTicket\);/);
    assert.match(page, /changed, draftRevision: draftTicket\?\.revision,/);
    assert.match(page, /if \(draftTicket\) endDraftSend\(draftTicket, \{ sent: Boolean\(receipt\), clearedRevision: takeClearedDraftRevision\(operation\) \}\);/);
    assert.match(page, /key=\{`\$\{user.id\}:\$\{activeConversation.id\}`\}/);
});

test('other workspace broadcasts cannot import club saved previews into social', async () => {
    const { controller, calls } = setup();
    controller.acceptCommit(conversation, { field: 'saved', revision: 2, value: { messageId: message, saved: true } }, { workspace: 'club', clubId: other, folder: 'invoices' });
    await tick(); assert.equal(calls.length, 0); assert.equal(controller.savedState(message).saved, false);
});
test('a saved response newer than the workspace list survives older workspace completion', async () => {
    const first = deferred(), second = deferred(), { controller } = setup({ reply: (_, count) => count === 1 ? first.promise : second.promise });
    const a = controller.read(), b = controller.read(conversation);
    second.resolve(response({ state: value(), pins: [], saved: [{ messageId: message, conversationId: conversation, saved: true, revision: 2, message: { content: 'Fresh' } }] })); await b;
    first.resolve(response({ pins: [], saved: [{ messageId: message, conversationId: conversation, saved: true, revision: 1, message: { content: 'Stale' } }] })); await a;
    assert.equal(controller.saved[0].message.content, 'Fresh');
});
test('a failed workspace read is not hidden by a successful selected-conversation read', async () => {
    const { controller } = setup({ reply: body => body.conversationId ? response({ state: value(), pins: [], saved: [] }) : { ok: false, status: 503, body: { error: 'Unavailable' } } });
    await controller.read(); await controller.read(conversation); assert.equal(controller.errors.has('read'), true);
});
test('a draft saves after a pause, the reading position waits for leaving; pagehide flushes both finite writes', async () => {
    const source = fs.readFileSync(new URL('../src/hooks/useMessengerContinuity.js', import.meta.url), 'utf8').replace(/^import .*;\n/gm, '').replace('export default function', 'function');
    const timers = new Map(), listeners = new Map(), effects = [], disk = storage(), calls = [];
    let timerId = 0;
    const fakeWindow = { localStorage: disk, addEventListener: (name, handler) => listeners.set(name, handler), removeEventListener: name => listeners.delete(name) };
    const factory = new Function('useEffect', 'useRef', 'useState', 'createContinuityController', 'CONTINUITY_PREFIX', 'isMessageId', 'broadcastSync', 'listenBroadcast', 'authedFetch', 'getAccessToken', 'window', 'document', 'setTimeout', 'clearTimeout', 'createContinuityRelay', 'FULL_PAGE_DRAFT_SAVE_DELAY_MS', 'PEER_REREAD_DELAY_MS', 'classifySave', 'beginSentDraft', 'settleSentDraft', 'createSaveBatcher', source + '\nreturn useMessengerContinuity;');
    const useHook = factory(callback => effects.push(callback), value => ({ current: value }), () => [0, () => {}], createContinuityController, CONTINUITY_PREFIX,
        input => /^[\da-f-]{36}$/i.test(input), () => {}, () => () => {}, async (_, options) => {
            const body = JSON.parse(options.body); calls.push(body); return { ok: true, status: 200, json: async () => body.action === 'read' ? { success: true, states: {}, pins: [], saved: [] }
                : body.writes ? { success: true, results: body.writes.map(write => ({ field: write.field, status: 200, body: { success: true, revision: write.expectedRevision + 1 } })) }
                    : { success: true, revision: body.expectedRevision + 1 } };
        }, () => 'local-fixture', fakeWindow, { visibilityState: 'visible' }, callback => { timers.set(++timerId, callback); return timerId; }, key => timers.delete(key),
        createContinuityRelay, FULL_PAGE_DRAFT_SAVE_DELAY_MS, PEER_REREAD_DELAY_MS, classifySave, beginSentDraft, settleSentDraft, createSaveBatcher);
    const hook = useHook({ actorId: actor, scope: 'one', workspace: { workspace: 'social' }, identityRef: { current: actor } });
    const cleanup = effects[0]();
    hook.edit(conversation, 'draft', { text: 'Typing', replyToId: null }); hook.edit(conversation, 'position', { messageId: message, offset: -4 });
    // Only the draft has a timer: the position is saved when the person leaves.
    assert.equal(timers.size, 1); assert.equal(calls.filter(call => call.action === 'write').length, 0);
    listeners.get('pagehide')({ type: 'pagehide' }); await tick();
    // 2026-12-21: both saves leave in one request (continuitySaveBatch.mjs);
    // each is still saved against its own revision.
    const writes = calls.filter(call => call.action === 'write');
    assert.equal(writes.length, 1);
    assert.deepEqual(new Set(writes[0].writes.map(write => write.field)), new Set(['draft', 'position']));
    assert.equal(hook.controller.state(conversation).draft.dirty, false); assert.equal(hook.controller.state(conversation).position.dirty, false);
    assert.equal(hook.controller.errors.size, 0);
    assert.equal(timers.size, 0); cleanup();
});

for (const status of [200, 409]) for (const field of ['saved', 'pin', 'draft', 'position']) {
    test(`delayed ${status} ${field} receipt cannot regress newer observed revision or conflict`, async () => {
        const wait = deferred(), broadcasts = [];
        const remote = { ...value('New remote draft', 2), pin: { value: false, revision: 2 }, position: { messageId: id(9), offset: 8, revision: 2 } };
        const { controller } = setup({ committed: (...event) => broadcasts.push(event), reply: body => body.action === 'read'
            ? response({ state: remote, pins: [], saved: [] }) : wait.promise });
        const submitted = field === 'saved' ? { messageId: message, saved: true } : field === 'pin' ? true
            : field === 'draft' ? { text: 'My local draft', replyToId: null } : { messageId: message, offset: 4 };
        if (field === 'draft' || field === 'position') controller.edit(conversation, field, submitted);
        const saving = controller.write(conversation, field, submitted); await tick();
        if (field === 'saved') controller.ingestSavedItems([{ messageId: message, conversationId: conversation, saved: false, revision: 2 }]);
        else await controller.read(conversation);
        const before = structuredClone(field === 'saved' ? controller.savedState(message) : controller.state(conversation)[field]);
        wait.resolve({ ok: status === 200, status, body: { success: status === 200, revision: 1, value: submitted, error: 'Changed' } });
        await saving;
        assert.deepEqual(field === 'saved' ? controller.savedState(message) : controller.state(conversation)[field], before);
        assert.deepEqual(broadcasts, []);
        if (field === 'saved') assert.equal(controller.saved.length, 0);
        if (field === 'pin') assert.deepEqual(controller.pins, []);
    });
}

test('an obsolete receipt retains a queued explicit saved intent for manual retry at the newest revision', async () => {
    const wait = deferred(), { controller, calls } = setup({ reply: (body, count) => count === 1 ? wait.promise : response({ revision: 3, value: body.value }) });
    const saving = controller.write(conversation, 'saved', { messageId: message, saved: true }); await tick();
    void controller.write(conversation, 'saved', { messageId: message, saved: false });
    controller.ingestSavedItems([{ messageId: message, conversationId: conversation, saved: true, revision: 2 }]);
    wait.resolve(response({ revision: 1 })); await saving; await tick();
    assert.equal(calls.length, 1);
    const failure = controller.errors.get(`${conversation}:saved:${message}`); assert.equal(failure.value.saved, false);
    await controller.retry(failure); assert.equal(calls[1].expectedRevision, 2); assert.equal(calls[1].value.saved, false);
});

// TYPING IS THE INTENT (2026-11-09). A draft used to reach the account only
// when the person pressed a button, so a banner offering that button sat over
// the composer for as long as anyone was writing. The save itself was never
// the missing part: both surfaces already debounce a draft write, and the
// deployed behaviour is proved end to end by messenger-draft-autosave-live.
// What these pin is that nothing asks the person to press anything.

test('the composer is never asked to save a draft', () => {
    const status = fs.readFileSync(new URL('../src/components/messenger/ContinuityStatus.js', import.meta.url), 'utf8');
    assert.equal(/Save Draft To Account/.test(status), false);
    assert.equal(/Draft Kept On This Device/.test(status), false);
    // Cross-device choices never interrupt composition; real failures remain.
    assert.doesNotMatch(status, /Your Draft Changed|Your Reading Position Changed|Keep This Draft|Use Saved Draft|Keep This Position|Use Saved Position/);
    assert.match(status, /Retry Continuity/);
});

for (const [surface, path] of [['full', '../src/lib/messengerContinuity.mjs'], ['dock', '../src/components/messenger/dock/messengerContinuity.mjs']]) {
    for (const field of ['draft', 'position']) test(`${surface} ${field} conflict resumes on next explicit action without a prompt or retry loop`, async () => {
        const { createContinuityController: create } = await import(path);
        const calls = [];
        const local = field === 'draft' ? { text: 'Unsent local text', replyToId: null } : { messageId: message, offset: 12 };
        const next = field === 'draft' ? { text: 'Unsent local text continued', replyToId: null } : { messageId: message, offset: 24 };
        const controller = create({ actorId: actor, workspace: {}, storage: storage(), request: async body => {
            calls.push(body);
            return calls.length === 1 ? { ok: false, status: 409, body: { revision: 8, value: field === 'draft' ? { text: 'Peer', replyToId: null } : { messageId: other, offset: 0 } } }
                : response({ revision: 9 });
        } });
        controller.edit(conversation, field, local);
        assert.equal(await controller.write(conversation, field), false);
        assert.equal(calls.length, 1);
        for (const [key, value] of Object.entries(local)) assert.equal(controller.state(conversation)[field][key], value);
        controller.edit(conversation, field, next);
        assert.equal(await controller.write(conversation, field), true);
        assert.equal(calls[1].expectedRevision, 8);
        assert.deepEqual(calls[1].value, next);
        assert.equal(controller.state(conversation)[field].dirty, false);
        assert.equal(controller.errors.size, 0);
    });
}

test('floating chats have no cross-device choice banner', () => {
    const dock = fs.readFileSync(new URL('../src/components/messenger/dock/MessengerChat.jsx', import.meta.url), 'utf8');
    assert.doesNotMatch(dock, /Draft Changed In Another Window|Keep This Draft|Use Synced Draft/);
});

test('conflicts render no strip in a conversation or workspace, while actual failures retain Retry', () => {
    const require = createRequire(import.meta.url);
    const ts = require('typescript');
    const source = fs.readFileSync(new URL('../src/components/messenger/ContinuityStatus.js', import.meta.url), 'utf8');
    const compiled = ts.transpileModule(source, { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }, fileName: 'ContinuityStatus.jsx' }).outputText;
    const exports = {};
    vm.runInNewContext(compiled, { exports, require: id => id.endsWith('/continuityDeferral.mjs') ? { isDeferredSave } : require(id) });
    const Status = exports.default;
    const { controller } = setup();
    for (const field of ['draft', 'position']) {
        controller.state(conversation)[field].conflict = true;
        controller.errors.set(`${conversation}:${field}`, { conversationId: conversation, field, message: 'Saved In Another Tab' });
    }
    const theme = { border: '#ccc', card: '#fff', blue: '#00f', text: '#000', bg: '#fff' };
    for (const conversationId of [conversation, undefined]) {
        assert.equal(Status({ controller, conversationId, theme }), null);
    }
    controller.errors.set('local', { conversationId: conversation, local: true, message: 'Browser Storage Is Unavailable' });
    const html = require('react-dom/server').renderToStaticMarkup(require('react').createElement(Status, { controller, conversationId: conversation, theme }));
    assert.match(html, /Browser Storage Is Unavailable/);
    assert.match(html, /Retry Continuity/);
    assert.doesNotMatch(html, /Saved In Another Tab|Keep This|Use Saved/);
    // A refused automatic save is retried by the page and shows no strip;
    // the same refusal of a hand-made change (a pin) is still shown.
    controller.errors.clear();
    controller.errors.set(`${conversation}:draft`, { conversationId: conversation, field: 'draft', message: SAVE_DEFERRED });
    assert.equal(Status({ controller, conversationId: conversation, theme }), null);
    controller.errors.set(`${conversation}:pin`, { conversationId: conversation, field: 'pin', message: 'Too many requests' });
    const refused = require('react-dom/server').renderToStaticMarkup(require('react').createElement(Status, { controller, conversationId: conversation, theme }));
    assert.match(refused, /Too many requests/); assert.doesNotMatch(refused, new RegExp(SAVE_DEFERRED));
});

// A SEND CLEARS ITS DRAFT (2026-12-20). Every sent message used to be followed
// by a separate save that emptied the draft. The server now clears it with the
// send and answers with the draft's new revision; the controller takes that
// answer without another request.
for (const [surface, path] of [['full', '../src/lib/messengerContinuity.mjs'], ['dock', '../src/components/messenger/dock/messengerContinuity.mjs']]) {
    const make = async (options = {}) => {
        const { createContinuityController: create } = await import(path);
        const calls = [], announced = [], disk = storage();
        const controller = create({ actorId: actor, workspace: { workspace: 'social' }, storage: disk, committed: (...event) => announced.push(event),
            request: async body => { calls.push(body); return options.reply ? options.reply(body) : response({ revision: body.expectedRevision + 1, value: body.value }); }, ...options.controller });
        return { controller, calls, announced, disk };
    };
    test(`${surface}: adopting the server's clear empties an unchanged draft with no request and announces it once`, async () => {
        const { controller, calls, announced, disk } = await make();
        controller.edit(conversation, 'draft', { text: 'Sent Text', replyToId: message });
        const captured = controller.state(conversation).draft;
        assert.equal(controller.adoptClearedDraft(conversation, captured, 5), 'cleared');
        const draft = controller.state(conversation).draft;
        assert.deepEqual([draft.text, draft.replyToId, draft.revision, draft.dirty], ['', null, 5, false]);
        assert.equal(calls.length, 0);
        assert.deepEqual(announced, [[conversation, { field: 'draft', value: { text: '', replyToId: null }, revision: 5 }]]);
        assert.equal(disk.data.size, 0, 'nothing is left on the device for an empty, saved draft');
        // The same answer a second time changes nothing and announces nothing.
        assert.equal(controller.adoptClearedDraft(conversation, captured, 5), null);
        assert.equal(announced.length, 1);
        // The next save expects the adopted revision.
        controller.edit(conversation, 'draft', { text: 'Next', replyToId: null });
        assert.equal(await controller.write(conversation, 'draft'), true);
        assert.equal(calls[0].expectedRevision, 5);
    });
    test(`${surface}: text typed after pressing send is kept and moved onto the returned revision`, async () => {
        const { controller, calls } = await make();
        controller.edit(conversation, 'draft', { text: 'Sent Text', replyToId: null });
        const captured = controller.state(conversation).draft;
        controller.edit(conversation, 'draft', { text: 'Typed After Send', replyToId: null });
        assert.equal(controller.adoptClearedDraft(conversation, captured, 3), 'kept');
        const draft = controller.state(conversation).draft;
        assert.deepEqual([draft.text, draft.revision, draft.dirty], ['Typed After Send', 3, true]);
        assert.equal(await controller.write(conversation, 'draft'), true);
        assert.deepEqual([calls[0].expectedRevision, calls[0].value.text], [3, 'Typed After Send']);
        // The same text typed again after the send is still new text.
        const { controller: again } = await make();
        again.edit(conversation, 'draft', { text: 'Same', replyToId: null });
        const first = again.state(conversation).draft;
        again.edit(conversation, 'draft', { text: '', replyToId: null }); again.edit(conversation, 'draft', { text: 'Same', replyToId: null });
        assert.equal(again.adoptClearedDraft(conversation, first, 1), 'kept');
        assert.equal(again.state(conversation).draft.text, 'Same');
    });
    test(`${surface}: an answer older than what the controller has seen, or not a revision, is ignored`, async () => {
        const { controller, announced } = await make({ reply: body => body.action === 'read'
            ? response({ state: value('Newer From Another Device', 9), pins: [], saved: [] }) : response({ revision: 1 }) });
        await controller.read(conversation);
        const captured = controller.state(conversation).draft;
        const before = structuredClone(captured);
        for (const revision of [8, 9, -1, 1.5, '10', null, undefined]) assert.equal(controller.adoptClearedDraft(conversation, captured, revision), null, String(revision));
        assert.deepEqual(controller.state(conversation).draft, before);
        assert.deepEqual(announced, []);
        const { controller: stranger } = await make({ controller: { isCurrent: () => false } });
        assert.equal(stranger.adoptClearedDraft(conversation, null, 1), null);
    });
    test(`${surface}: a save that lost the race with the send's clear is settled by adopting it`, async () => {
        // The draft save reached the server after the send had cleared the
        // draft, so it was answered 409 with the cleared draft.
        const { controller, calls } = await make({ reply: body => body.action === 'write' && calls.length === 1
            ? { ok: false, status: 409, body: { success: false, revision: 1, value: { text: '', replyToId: null }, error: 'Changed On Another Device' } }
            : response({ revision: body.expectedRevision + 1 }) });
        controller.edit(conversation, 'draft', { text: 'Sent', replyToId: null });
        const captured = controller.state(conversation).draft;
        controller.edit(conversation, 'draft', { text: 'Typed After', replyToId: null });
        assert.equal(await controller.write(conversation, 'draft'), false);
        assert.equal(controller.state(conversation).draft.conflict, true);
        assert.equal(controller.adoptClearedDraft(conversation, captured, 1), 'kept');
        assert.ok(!controller.state(conversation).draft.conflict);
        assert.equal(controller.errors.size, 0);
        assert.equal(await controller.write(conversation, 'draft'), true);
        assert.deepEqual([calls[1].expectedRevision, calls[1].value.text], [1, 'Typed After']);
    });
}

test('a ticket is refused when the draft changed, is in conflict or is still being saved', async () => {
    const wait = deferred(), { controller } = setup({ reply: () => wait.promise });
    controller.edit(conversation, 'draft', { text: 'One', replyToId: null });
    const captured = controller.state(conversation).draft;
    assert.equal(beginSentDraft(controller, conversation, captured).revision, 0);
    assert.equal(beginSentDraft(controller, conversation, null), null);
    const saving = controller.write(conversation, 'draft');
    assert.equal(beginSentDraft(controller, conversation, captured), null, 'a save is on its way');
    wait.resolve({ ok: false, status: 409, body: { success: false, revision: 4, value: { text: 'Peer', replyToId: null } } }); await saving;
    assert.equal(beginSentDraft(controller, conversation, controller.state(conversation).draft), null, 'in conflict');
    controller.edit(conversation, 'draft', { text: 'Two', replyToId: null });
    assert.equal(beginSentDraft(controller, conversation, captured), null, 'changed since it was captured');
    assert.equal(beginSentDraft(controller, conversation, controller.state(conversation).draft).revision, 4);
});

test('the full-page messenger sends with the draft revision, empties the composer at once and saves nothing afterwards', async () => {
    const source = fs.readFileSync(new URL('../src/hooks/useMessengerContinuity.js', import.meta.url), 'utf8').replace(/^import .*;\n/gm, '').replace('export default function', 'function');
    const timers = new Map(), listeners = new Map(), effects = [], disk = storage(), calls = [];
    let timerId = 0;
    const fakeWindow = { localStorage: disk, addEventListener: (name, handler) => listeners.set(name, handler), removeEventListener: name => listeners.delete(name) };
    const factory = new Function('useEffect', 'useRef', 'useState', 'createContinuityController', 'CONTINUITY_PREFIX', 'isMessageId', 'broadcastSync', 'listenBroadcast', 'authedFetch', 'getAccessToken', 'window', 'document', 'setTimeout', 'clearTimeout', 'createContinuityRelay', 'FULL_PAGE_DRAFT_SAVE_DELAY_MS', 'PEER_REREAD_DELAY_MS', 'classifySave', 'beginSentDraft', 'settleSentDraft', 'createSaveBatcher', source + '\nreturn useMessengerContinuity;');
    const announced = [];
    const useHook = factory(callback => effects.push(callback), value => ({ current: value }), () => [0, () => {}], createContinuityController, CONTINUITY_PREFIX,
        input => /^[\da-f-]{36}$/i.test(input), (_, event) => announced.push(event), () => () => {}, async (_, options) => {
            const body = JSON.parse(options.body); calls.push(body); return { ok: true, status: 200, json: async () => body.action === 'read' ? { success: true, states: {}, pins: [], saved: [] } : { success: true, revision: body.expectedRevision + 1 } };
        }, () => 'local-fixture', fakeWindow, { visibilityState: 'visible' }, (callback, ms) => { timers.set(++timerId, { callback, ms }); return timerId; }, key => timers.delete(key),
        createContinuityRelay, FULL_PAGE_DRAFT_SAVE_DELAY_MS, PEER_REREAD_DELAY_MS, classifySave, beginSentDraft, settleSentDraft, createSaveBatcher);
    const hook = useHook({ actorId: actor, scope: 'one', workspace: { workspace: 'social' }, identityRef: { current: actor } });
    const writes = () => calls.filter(call => call.action === 'write');
    const fire = async () => { for (const [key, timer] of [...timers]) { timers.delete(key); timer.callback(); } await tick(); await tick(); };
    // 1. The server clears the draft with the send.
    hook.edit(conversation, 'draft', { text: 'Hello', replyToId: null });
    assert.equal(timers.size, 1);
    let ticket = hook.beginSend(conversation, hook.controller.state(conversation).draft);
    assert.equal(ticket.revision, 0);
    assert.equal(hook.controller.state(conversation).draft.text, '', 'the composer empties when the message is recorded');
    assert.equal(timers.size, 0, 'the pending draft save is withdrawn');
    hook.endSend(ticket, { sent: true, clearedRevision: 1 }); await tick();
    assert.equal(writes().length, 0, 'a sent message was followed by a separate draft save');
    assert.equal(timers.size, 0);
    assert.deepEqual([hook.controller.state(conversation).draft.revision, hook.controller.state(conversation).draft.dirty], [1, false]);
    assert.deepEqual(announced.map(event => [event.receipt.field, event.receipt.revision]), [['draft', 1]], 'other tabs are told');
    // 2. Text typed while the send is on its way survives.
    hook.edit(conversation, 'draft', { text: 'Second', replyToId: null });
    ticket = hook.beginSend(conversation, hook.controller.state(conversation).draft);
    hook.edit(conversation, 'draft', { text: 'Typed While Sending', replyToId: null });
    hook.endSend(ticket, { sent: true, clearedRevision: 2 });
    assert.equal(hook.controller.state(conversation).draft.text, 'Typed While Sending');
    assert.deepEqual([...timers.values()].map(timer => timer.ms), [FULL_PAGE_DRAFT_SAVE_DELAY_MS]);
    await fire();
    assert.deepEqual(writes().map(call => [call.expectedRevision, call.value.text]), [[2, 'Typed While Sending']]);
    // 3. The server cleared nothing (replayed send, conflict, failed clear):
    //    the empty draft is saved the old way, once.
    ticket = hook.beginSend(conversation, hook.controller.state(conversation).draft);
    hook.endSend(ticket, { sent: true, clearedRevision: null });
    await fire();
    assert.deepEqual(writes().slice(1).map(call => [call.expectedRevision, call.value.text]), [[3, '']]);
    assert.equal(timers.size, 0);
});
