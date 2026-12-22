// LAW: a draft another tab is typing is shown here, never kept here as this page's own draft.
// MSGR-TAB-MIRROR-IS-NOT-A-DRAFT-1
//
// 2026-12-21: a single letter ("y", the first letter of the message just sent)
// kept appearing in the messenger composer and putting the conversation into
// draft status. The account's saved draft was empty.
//
// Cause: every open messenger page and the chat dock keep the draft in the
// browser so other tabs can show it. When one tab wrote its first keystroke,
// another tab's acceptLocal copied the record with its "unsaved" flag, so that
// tab treated the other tab's "y" as its own typing. Each later letter then
// read as a clash with "its" draft and was refused, the "y" outlived the send
// that cleared the draft, the watching tab wrote it back to the browser on its
// next refresh, and any page opened afterwards loaded it as an unsent draft.
//
// Each case below drives the real controllers (both copies) through a shared
// browser store whose writes raise "storage" in every other tab only, the way
// a browser does, against a server that keeps one draft with a revision.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as pageCopy from '../src/lib/messengerContinuity.mjs';
import * as dockCopy from '../src/components/messenger/dock/messengerContinuity.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const actor = '11111111-1111-4111-8111-111111111111';
const conv = '22222222-2222-4222-8222-222222222222';
const MESSAGE = 'you can get cashed out';

function world(lib, { asyncEvents = false } = {}) {
    const data = new Map();
    const tabs = [];
    const queue = [];
    const raise = self => {
        for (const tab of tabs) if (tab !== self) {
            if (asyncEvents) queue.push(() => tab.c.acceptLocal(conv));
            else tab.c.acceptLocal(conv);
        }
    };
    const storageFor = self => ({
        get length() { return data.size; },
        key: index => [...data.keys()][index] ?? null,
        getItem: key => (data.has(key) ? data.get(key) : null),
        setItem: (key, value) => { data.set(key, String(value)); raise(self); },
        removeItem: key => { const had = data.delete(key); if (had) raise(self); },
    });
    const server = { text: '', replyToId: null, revision: 9, writes: 0 };
    const request = async body => {
        const snapshot = () => ({ text: server.text, replyToId: server.replyToId, revision: server.revision });
        if (body.action === 'read') {
            return { ok: true, status: 200, body: { success: true, state: { draft: snapshot(),
                pin: { value: false, revision: 0 }, position: { messageId: null, offset: 0, revision: 0 } } } };
        }
        server.writes += 1;
        const same = server.text === body.value.text;
        if (same || server.revision === body.expectedRevision) {
            if (!same) { server.text = body.value.text; server.revision += 1; }
            return { ok: true, status: 200, body: { success: true, revision: server.revision, value: { text: server.text, replyToId: null } } };
        }
        return { ok: false, status: 409, body: { success: false, revision: server.revision, value: { text: server.text, replyToId: null } } };
    };
    const open = () => {
        const tab = {};
        tab.c = lib.createContinuityController({ actorId: actor, workspace: { workspace: 'social' }, storage: storageFor(tab), request });
        tabs.push(tab);
        return tab;
    };
    const close = tab => tabs.splice(tabs.indexOf(tab), 1);
    const deliver = () => { while (queue.length) queue.shift()(); };
    const stored = () => {
        const raw = data.get(`${lib.CONTINUITY_PREFIX}${actor}:${conv}`);
        return raw ? JSON.parse(raw) : null;
    };
    // The send: the server clears the draft it was written from, and the
    // sending tab takes the cleared revision (src/lib/messenger/sentDraft.mjs).
    // `during` is what happens while the send is on its way.
    const send = async (tab, during = null) => {
        const captured = tab.c.state(conv).draft;
        await during?.();
        server.text = ''; server.revision += 1;
        return tab.c.adoptClearedDraft(conv, captured, server.revision);
    };
    const type = (tab, text) => { for (let i = 1; i <= text.length; i++) tab.c.edit(conv, 'draft', { text: text.slice(0, i), replyToId: null }); };
    return { open, close, deliver, stored, send, type, server };
}

for (const [name, lib] of [['page', pageCopy], ['dock', dockCopy]]) {
    test(`${name}: a tab that only watched follows the other tab's typing letter by letter, and none of it is its own draft`, async () => {
        const w = world(lib);
        const typing = w.open(); const watching = w.open();
        await typing.c.read(conv); await watching.c.read(conv);
        w.type(typing, MESSAGE);
        const seen = watching.c.state(conv).draft;
        assert.equal(seen.text, MESSAGE, 'the watching tab shows the whole message, not its first letter');
        assert.equal(seen.dirty, false, 'never this page\'s own unsaved typing');
        assert.ok(!seen.conflict, 'another tab typing is not a clash');
    });

    test(`${name}: after the send nothing is left in either tab, in the browser, or when the conversation is opened again`, async () => {
        const w = world(lib);
        const typing = w.open(); const watching = w.open();
        await typing.c.read(conv); await watching.c.read(conv);
        w.type(typing, MESSAGE);
        await w.send(typing);
        await watching.c.read(conv); // the focus refresh or the peer announcement
        assert.equal(typing.c.state(conv).draft.text, '');
        assert.equal(watching.c.state(conv).draft.text, '', 'the watching tab is not left holding a letter');
        assert.equal(watching.c.state(conv).draft.dirty, false);
        assert.equal(w.stored(), null, 'nothing unsent is written to the browser');
        w.close(typing); w.close(watching);
        const reopened = w.open(); await reopened.c.read(conv);
        assert.equal(reopened.c.state(conv).draft.text, '', 'the stray letter does not come back');
        assert.equal(reopened.c.state(conv).draft.dirty, false, 'the conversation is not put in draft status');
    });

    test(`${name}: the same holds when the browser delivers the storage events late`, async () => {
        const w = world(lib, { asyncEvents: true });
        const typing = w.open(); const watching = w.open();
        await typing.c.read(conv); await watching.c.read(conv);
        typing.c.edit(conv, 'draft', { text: 'y', replyToId: null });
        w.deliver();
        await watching.c.read(conv); // a refresh lands between two keystrokes
        w.deliver();
        w.type(typing, MESSAGE); w.deliver();
        await w.send(typing); w.deliver();
        await watching.c.read(conv); w.deliver();
        assert.equal(watching.c.state(conv).draft.text, '');
        assert.equal(w.stored(), null);
        assert.equal(typing.c.state(conv).draft.conflict, undefined, 'the typing tab was never told its own draft clashed');
    });

    test(`${name}: a watching tab never writes the browser copy over the typing tab's newer text`, async () => {
        const w = world(lib);
        const typing = w.open(); const watching = w.open();
        await typing.c.read(conv); await watching.c.read(conv);
        w.type(typing, 'you');
        await watching.c.read(conv); // its refresh writes its record to the browser
        assert.equal(w.stored().draft.text, 'you');
        assert.equal(w.stored().draft.dirty, true, 'still marked unsaved for the tab that typed it');
        w.type(typing, MESSAGE);
        assert.equal(typing.c.state(conv).draft.text, MESSAGE);
        assert.ok(!typing.c.state(conv).draft.conflict);
    });

    test(`${name}: an account read on the same revision does not wipe another tab's unsaved typing from view`, async () => {
        const w = world(lib);
        const typing = w.open(); const watching = w.open();
        await typing.c.read(conv); await watching.c.read(conv);
        w.type(typing, 'you can');
        await watching.c.read(conv); // the account still has the empty draft at this revision
        assert.equal(watching.c.state(conv).draft.text, 'you can');
    });

    test(`${name}: a newer saved draft from the account replaces what was being shown`, async () => {
        const w = world(lib);
        const typing = w.open(); const watching = w.open();
        await typing.c.read(conv); await watching.c.read(conv);
        w.type(typing, 'you can');
        await typing.c.write(conv, 'draft');
        w.server.text = 'from the phone'; w.server.revision += 1;
        await watching.c.read(conv);
        assert.equal(watching.c.state(conv).draft.text, 'from the phone');
    });

    test(`${name}: typing in the watching tab makes the text its own and it saves`, async () => {
        const w = world(lib);
        const typing = w.open(); const watching = w.open();
        await typing.c.read(conv); await watching.c.read(conv);
        w.type(typing, 'you');
        watching.c.edit(conv, 'draft', { text: 'you there', replyToId: null });
        assert.equal(watching.c.state(conv).draft.dirty, true);
        assert.equal(await watching.c.write(conv, 'draft'), true);
        assert.equal(w.server.text, 'you there');
    });

    test(`${name}: two tabs that both type are still told they clash`, async () => {
        const w = world(lib);
        const one = w.open(); const two = w.open();
        await one.c.read(conv); await two.c.read(conv);
        two.c.edit(conv, 'draft', { text: 'mine', replyToId: null });
        one.c.edit(conv, 'draft', { text: 'theirs', replyToId: null });
        assert.equal(two.c.state(conv).draft.text, 'mine', 'a page\'s own typing is never replaced by another tab');
        assert.equal(two.c.state(conv).draft.conflict, true);
    });

    // ── 2026-12-22: three gaps the first fix left open ──────────────────────
    const written = async () => {
        const w = world(lib);
        const mine = w.open(); const other = w.open();
        await mine.c.read(conv); await other.c.read(conv);
        w.type(mine, MESSAGE);
        await mine.c.write(conv, 'draft');
        await other.c.read(conv);
        return { w, mine, other };
    };
    const SCROLL = { messageId: '33333333-3333-4333-8333-333333333333', offset: 4 };

    test(`${name}: a sent message does not come back as a draft when another tab scrolls while it is on its way`, async () => {
        const { w, mine, other } = await written();
        await w.send(mine, () => other.c.edit(conv, 'position', SCROLL));
        assert.equal(mine.c.state(conv).draft.text, '');
        assert.equal(mine.c.state(conv).draft.dirty, false, 'nothing is queued to be saved back to the account');
    });

    test(`${name}: a sent message does not come back as a draft when this page re-reads while it is on its way`, async () => {
        const { w, mine } = await written();
        await w.send(mine, () => mine.c.read(conv));
        assert.equal(mine.c.state(conv).draft.text, '');
        assert.equal(mine.c.state(conv).draft.dirty, false);
    });

    test(`${name}: a letter another tab types while a send travels stays that tab's`, async () => {
        const { w, mine, other } = await written();
        await w.send(mine, () => other.c.edit(conv, 'draft', { text: 'y', replyToId: null }));
        assert.equal(mine.c.state(conv).draft.dirty, false, 'the sending page never saves the other tab\'s letter');
        other.c.edit(conv, 'draft', { text: '', replyToId: null });
        await other.c.write(conv, 'draft');
        assert.equal(mine.c.state(conv).draft.text, '', 'cleared there, cleared here');
    });

    test(`${name}: text typed here while a send travels is still kept and saved`, async () => {
        const { w, mine } = await written();
        await w.send(mine, () => mine.c.edit(conv, 'draft', { text: 'And Another Thing', replyToId: null }));
        assert.equal(mine.c.state(conv).draft.text, 'And Another Thing');
        assert.equal(mine.c.state(conv).draft.dirty, true);
    });

    test(`${name}: a tab opened in the middle of the typing follows it instead of owning the first letter`, async () => {
        const w = world(lib);
        const typing = w.open();
        await typing.c.read(conv);
        w.type(typing, 'y');
        const late = w.open();
        await late.c.read(conv);
        w.type(typing, 'you can');
        assert.equal(late.c.state(conv).draft.text, 'you can');
        assert.ok(!late.c.state(conv).draft.conflict);
        typing.c.edit(conv, 'draft', { text: '', replyToId: null });
        assert.equal(late.c.state(conv).draft.text, '', 'deleted there, gone here');
        assert.equal(late.c.state(conv).draft.dirty, false);
    });
}

test('World Hub and Club Arena run the same controller on the same stored record (MSGR-CONTINUITY-ONE-CONTRACT-1)', () => {
    const how = 'messengerContinuity.mjs changed. Club Arena runs the same code on the same stored record: make the same change in its '
        + 'src/components/messenger/dock/messengerContinuity.mjs, raise CONTINUITY_CONTRACT_VERSION in both, and pin the new version and '
        + 'digest here and in its tests/dock-tab-mirror-is-not-a-draft.law.test.ts';
    const code = readFileSync(path.join(ROOT, 'src/lib/messengerContinuity.mjs'), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s+/g, '');
    assert.equal(pageCopy.CONTINUITY_CONTRACT_VERSION, 2, how);
    assert.equal(createHash('sha256').update(code).digest('hex'), 'a30c251c4ac0ec7ce4b78916ba64c16cc231f659b0017c84a2195c653712b1af', how);
});

test('wiring: both copies are the same file, and the marker names this law', () => {
    const page = readFileSync(path.join(ROOT, 'src/lib/messengerContinuity.mjs'), 'utf8');
    const dock = readFileSync(path.join(ROOT, 'src/components/messenger/dock/messengerContinuity.mjs'), 'utf8');
    assert.equal(page, dock);
    assert.match(page, /MSGR-TAB-MIRROR-IS-NOT-A-DRAFT-1/);
    // The copy must never again carry the other tab's "unsaved" flag across.
    assert.doesNotMatch(page, /if \(!local\.dirty\) state\(conversationId\)\[field\] = remote\[field\]/);
});
