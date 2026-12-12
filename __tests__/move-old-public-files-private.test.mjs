/**
 * The one-off mover for the 13 old public Messenger attachments and bankroll
 * receipts (scripts/security/move-old-public-files-private.mjs), run against
 * an in-memory Storage + PostgREST fixture. Nothing touches a network.
 *
 * Before the mover existed every file below stayed readable at its public
 * address: the "restricted" cases fail on a tree without the script (import
 * error) and pin each safety step of it.
 *
 * Run: node --test __tests__/move-old-public-files-private.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { messengerMediaPathFrom } from '../src/lib/messenger/privateMessengerMedia.mjs';
import {
    PINNED, destinationOf, publicUrl, storedUrl, run, moveOne, sha256,
} from '../scripts/security/move-old-public-files-private.mjs';

const BASE = 'https://fixture.supabase.invalid';
const MSG = PINNED.find((p) => p.kind === 'message');
const RECEIPT = PINNED.find((p) => p.kind === 'bankroll');

function fixture({ buckets = { messenger_media: false, 'bankroll-private': false }, items = PINNED, rows = {}, failRemove = false, staleRead = null } = {}) {
    const objects = new Map();
    const tables = { social_messages: [], bankroll_ledger: [], bankroll_receipts: [], w2g_forms: [], dealer_documents: [], toke_expenses: [], player_notes: [], ...rows };
    const writes = [];
    for (const item of items) {
        const [b, p] = item.from;
        objects.set(`${b}/${p}`, { bytes: Buffer.from(`bytes of ${item.id}`), type: 'image/jpeg' });
        if (item.kind === 'message' && !rows.social_messages) {
            tables.social_messages.push({ id: item.message, conversation_id: item.conversation, content: `look [Image](${publicUrl(BASE, b, p)})` });
        }
    }
    const db = {
        base: BASE, objects, tables, writes,
        async bucket(id) { return id in buckets ? { id, public: buckets[id] } : null; },
        async get(b, p) { const o = objects.get(`${b}/${p}`); return o ? { bytes: Buffer.from(o.bytes), type: o.type } : null; },
        async put(b, p, bytes, type) {
            if (objects.has(`${b}/${p}`)) throw new Error('exists');
            writes.push(['put', b]); objects.set(`${b}/${p}`, { bytes: Buffer.from(bytes), type });
        },
        async signedRead(b, p) { if (b !== 'messenger_media' && b !== 'bankroll-private') throw new Error('not private'); return Buffer.from(objects.get(`${b}/${p}`).bytes); },
        async publicStatus(b, p) { return objects.has(`${b}/${p}`) ? 200 : 400; },
        async remove(b, p) { if (failRemove) throw new Error('delete: http 500'); writes.push(['remove', b]); objects.delete(`${b}/${p}`); },
        async select(table, _cols, filters) {
            const [[k, v]] = Object.entries(filters);
            const want = v.replace(/^eq\./, '');
            return (tables[table] || []).filter((r) => String(r[k]) === want).map((r) => ({ ...r }));
        },
        async patchIfUnchanged(table, id, column, before, after) {
            const row = tables[table].find((r) => r.id === id);
            if (staleRead === table) { row[column] = typeof before === 'string' ? `${before} (edited)` : before; }
            if (!row || JSON.stringify(row[column]) !== JSON.stringify(before)) return 0;
            writes.push(['patch', table]); row[column] = after; return 1;
        },
    };
    return db;
}
const quiet = () => {};

test('restricted: a dry run (the default) changes nothing and plans every step', async () => {
    const db = fixture();
    const results = await run({ db, prMerged: false, log: quiet });
    assert.equal(results.length, 13);
    assert.ok(results.every((r) => r.ok), JSON.stringify(results));
    assert.deepEqual(db.writes, []);
    const msg = results.find((r) => r.id === MSG.id);
    assert.deepEqual(msg.steps, ['copy', 'repoint:social_messages', 'delete-public-original']);
});

test('restricted: --apply refuses before #3913 is merged or while a private bucket is missing or public', async () => {
    await assert.rejects(run({ apply: true, db: fixture(), prMerged: false, log: quiet }), /not merged/);
    await assert.rejects(run({ apply: true, db: fixture(), prMerged: null, log: quiet }), /not known to be merged/);
    await assert.rejects(run({ apply: true, db: fixture({ buckets: { messenger_media: false } }), prMerged: true, log: quiet }), /bankroll-private does not exist/);
    const db = fixture({ buckets: { messenger_media: false, 'bankroll-private': true } });
    await assert.rejects(run({ apply: true, db, prMerged: true, log: quiet }), /bankroll-private is not private/);
    assert.deepEqual(db.writes, []);
});

test('legitimate: --apply moves all 13 to the private path the new code reads, repoints the message, then deletes', async () => {
    const db = fixture();
    const results = await run({ apply: true, db, prMerged: true, log: quiet });
    assert.ok(results.every((r) => r.ok), JSON.stringify(results));
    for (const item of PINNED) {
        const [fb, fp] = item.from;
        const [tb, tp] = destinationOf(item);
        assert.equal(db.objects.has(`${fb}/${fp}`), false, `public original of ${item.id} is gone`);
        assert.equal(sha256(db.objects.get(`${tb}/${tp}`).bytes), sha256(Buffer.from(`bytes of ${item.id}`)));
    }
    const row = db.tables.social_messages.find((r) => r.id === MSG.message);
    const [tb, tp] = destinationOf(MSG);
    assert.equal(row.content, `look [Image](${storedUrl(BASE, tb, tp)})`);
    // The World Hub reader resolves the new address to the conversation-scoped object path.
    assert.equal(messengerMediaPathFrom(storedUrl(BASE, tb, tp)), tp);
    assert.ok(tp.startsWith(`${MSG.conversation}/`));
    assert.match(destinationOf(RECEIPT)[1], new RegExp(`^${RECEIPT.owner}/bankroll/`));
    // Order for one object: copy before repoint before delete.
    const first = db.writes.slice(0, 3).map(([op]) => op);
    assert.deepEqual(first, ['put', 'patch', 'remove']);
});

test('legitimate: a second run is a no-op that reports already-moved', async () => {
    const db = fixture();
    await run({ apply: true, db, prMerged: true, log: quiet });
    const before = db.writes.length;
    const again = await run({ apply: true, db, prMerged: true, log: quiet });
    assert.ok(again.every((r) => r.ok && r.steps.includes('already-moved')), JSON.stringify(again));
    assert.equal(db.writes.length, before);
});

test('restricted: a bankroll row that names a receipt is repointed before the receipt is deleted', async () => {
    const [b, p] = RECEIPT.from;
    const url = publicUrl(BASE, b, p);
    const db = fixture({ items: [RECEIPT], rows: {
        bankroll_receipts: [{ id: 'r1', user_id: RECEIPT.owner, image_url: url }],
        bankroll_ledger: [{ id: 'l1', user_id: RECEIPT.owner, media_urls: [url, { url }] }],
        w2g_forms: [{ id: 'w-other', user_id: 'someone-else', file_url: url }],
    } });
    const [result] = await run({ apply: true, db, prMerged: true, log: quiet, pinned: [RECEIPT] });
    assert.ok(result.ok, JSON.stringify(result));
    const stored = storedUrl(BASE, ...destinationOf(RECEIPT));
    assert.equal(db.tables.bankroll_receipts[0].image_url, stored);
    assert.deepEqual(db.tables.bankroll_ledger[0].media_urls, [stored, { url: stored }]);
    assert.equal(db.tables.w2g_forms[0].file_url, url, "another owner's row is not touched");
    assert.equal(db.objects.has(`${b}/${p}`), false);
});

test('restricted: a copy that does not verify by sha256 leaves the public original and the row alone', async () => {
    const db = fixture({ items: [MSG] });
    const [tb, tp] = destinationOf(MSG);
    db.objects.set(`${tb}/${tp}`, { bytes: Buffer.from('a different file'), type: 'image/jpeg' });
    const [result] = await run({ apply: true, db, prMerged: true, log: quiet, pinned: [MSG] });
    assert.equal(result.ok, false);
    assert.match(result.error, /different file/);
    assert.ok(db.objects.has(MSG.from.join('/')));
    assert.ok(db.tables.social_messages[0].content.includes('/object/public/'));
});

test('restricted: a row edited underneath is not overwritten and the original is kept', async () => {
    const db = fixture({ items: [MSG], staleRead: 'social_messages' });
    const [result] = await run({ apply: true, db, prMerged: true, log: quiet, pinned: [MSG] });
    assert.equal(result.ok, false);
    assert.match(result.error, /changed underneath/);
    assert.ok(db.objects.has(MSG.from.join('/')), 'public original kept');
});

test('legitimate: a delete that failed is finished by the next run without copying again', async () => {
    const db = fixture({ items: [MSG], failRemove: true });
    const [first] = await run({ apply: true, db, prMerged: true, log: quiet, pinned: [MSG] });
    assert.equal(first.ok, false);
    db.remove = async (b, p) => { db.writes.push(['remove', b]); db.objects.delete(`${b}/${p}`); };
    const steps = await moveOne(db, MSG, { apply: true });
    assert.deepEqual(steps, ['sha256-verified', 'delete-public-original', 'public-url-gone']);
    assert.equal(db.writes.filter(([op]) => op === 'put').length, 1);
});

test('restricted: the script never logs a file name or an address', async () => {
    const lines = [];
    await run({ db: fixture(), prMerged: false, log: (l) => lines.push(l) });
    const text = lines.join('\n');
    for (const item of PINNED) assert.equal(text.includes(item.from[1].split('/').at(-1)), false);
    assert.equal(/https?:\/\//.test(text), false);
});
