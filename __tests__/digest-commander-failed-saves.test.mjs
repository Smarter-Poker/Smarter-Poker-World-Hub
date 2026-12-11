// The Daily Operations Digest surfaces Club Commander saves the database
// rejected. Before 2026-12-06 a rejected save reached only a server log; the
// digest is where the owner actually looks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { commanderFailedSavesTitle, loadCommanderFailedSaves } from '../src/lib/dailyDigest/assemble.mjs';

function fakeSb(rows, error = null) {
    const calls = [];
    const q = {
        select() { return q; },
        eq(col, val) { calls.push(['eq', col, val]); return q; },
        gte(col, val) { calls.push(['gte', col, val]); return q; },
        lt(col, val) { calls.push(['lt', col, val]); return q; },
        limit() { return Promise.resolve({ data: rows, error }); },
    };
    return { calls, from(table) { calls.push(['from', table]); return q; } };
}

test('failed Commander saves are counted for the day and grouped by write', async () => {
    const sb = fakeSb([
        { venue_id: 7, details: { label: 'close-day:commander_seats.update' } },
        { venue_id: 7, details: { label: 'close-day:commander_seats.update' } },
        { venue_id: 9, details: { label: 'promotions/index:commander_promotions.update' } },
        { venue_id: null, details: null },
    ]);
    const r = await loadCommanderFailedSaves(sb, '2026-12-06');
    assert.equal(r.total, 4);
    assert.equal(r.venue_count, 2);
    assert.deepEqual(r.top[0], { label: 'close-day:commander_seats.update', count: 2 });
    assert.deepEqual(sb.calls[0], ['from', 'commander_system_log']);
    assert.deepEqual(sb.calls[1], ['eq', 'action', 'write_failed']);
    assert.deepEqual(sb.calls[2], ['gte', 'created_at', '2026-12-06T00:00:00.000Z']);
    assert.deepEqual(sb.calls[3], ['lt', 'created_at', '2026-12-07T00:00:00.000Z']);
});

test('a query error is reported, never thrown, and never raises an attention item', async () => {
    const r = await loadCommanderFailedSaves(fakeSb(null, { message: 'boom' }), '2026-12-06');
    assert.equal(r.error, 'boom');
});

test('the attention title names the count and the top writes', () => {
    assert.equal(
        commanderFailedSavesTitle({ total: 3, top: [{ label: 'a:t.update', count: 2 }, { label: 'b:u.insert', count: 1 }] }),
        'Club Commander: 3 saves failed (a:t.update x2; b:u.insert x1)');
    assert.equal(commanderFailedSavesTitle({ total: 1, top: [] }), 'Club Commander: 1 save failed');
});

test('the digest loader raises the item only when something failed', () => {
    const src = readFileSync(new URL('../src/lib/dailyDigest/assemble.mjs', import.meta.url), 'utf8');
    assert.match(src, /commanderFailedSaves\.total > 0\) \{\s*pushAttention\(digest, \{\s*rule: 'commander_saves_failed'/);
});
