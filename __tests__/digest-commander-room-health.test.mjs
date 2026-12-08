// The Daily Operations Digest names Club Commander rooms left in a state
// nobody meant: unfinished events, a day never closed, seats held in a closed
// room. Each was seen on the review room on 2026-12-06 and noticed by nobody.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { commanderRoomHealthTitle, loadCommanderRoomHealth } from '../src/lib/dailyDigest/assemble.mjs';

const NOW = Date.parse('2026-12-07T12:00:00Z');
function fakeSb(tables, errorOn = null) {
    return {
        from(table) {
            const q = {
                select() { return q; }, in() { return q; }, eq() { return q; }, neq() { return q; },
                limit() { return Promise.resolve(table === errorOn ? { data: null, error: { message: 'boom' } } : { data: tables[table] || [], error: null }); },
            };
            return q;
        },
    };
}

test('finds unfinished events, days left open and seats held in closed rooms', async () => {
    const h = await loadCommanderRoomHealth(fakeSb({
        commander_tournaments: [
            { id: 'a', venue_id: 7, name: 'QA Verify $50', status: 'running', settings: { clock_state: { levelStartedAt: '2026-12-06T21:03:00Z' } } },
            { id: 'b', venue_id: 7, name: 'Tonight', status: 'running', settings: { clock_state: { levelStartedAt: '2026-12-07T11:30:00Z' } } },
        ],
        commander_venue_settings: [
            { venue_id: 7, room_open: true, updated_at: '2026-12-06T10:00:00Z' },
            { venue_id: 9, room_open: true, updated_at: '2026-12-07T10:00:00Z' },
        ],
        commander_table_seats: [{ venue_id: 7 }, { venue_id: 7 }, { venue_id: 9 }],
        commander_games: [{ venue_id: 9 }],
        commander_table_sessions: [],
    }), NOW);
    assert.deepEqual(h.unfinished_events, [{ venue_id: 7, name: 'QA Verify $50' }]);
    assert.deepEqual(h.days_left_open, [7]);
    assert.equal(h.stranded_seats, 2);
    assert.deepEqual(h.stranded_seat_venues, [7]);
    assert.equal(h.total, 3);
    assert.equal(commanderRoomHealthTitle(h), 'Club Commander rooms: 1 event never finished; 1 day left open; 2 seats held in closed rooms');
});

test('a healthy fleet raises nothing, and a query error is reported, never thrown', async () => {
    const ok = await loadCommanderRoomHealth(fakeSb({}), NOW);
    assert.equal(ok.total, 0);
    const bad = await loadCommanderRoomHealth(fakeSb({}, 'commander_games'), NOW);
    assert.equal(bad.error, 'boom');
});

test('the digest raises it as an attention item only when something is wrong', () => {
    const src = readFileSync(new URL('../src/lib/dailyDigest/assemble.mjs', import.meta.url), 'utf8');
    assert.match(src, /rule: 'commander_room_health'/);
    assert.match(src, /!commanderRoomHealth\.error && commanderRoomHealth\.total > 0/);
});
