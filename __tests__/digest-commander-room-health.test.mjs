// Room health reports recorded lifecycle state; it never invents an opening
// from a settings edit or an event outcome from an inactive clock.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { commanderRoomHealthTitle, loadCommanderRoomHealth, loadUndeliveredTexts } from '../src/lib/dailyDigest/assemble.mjs';

const NOW = Date.parse('2026-12-07T12:00:00Z');
function fakeSb(tables, errorOn = null) {
    return {
        from(table) {
            let fields = [];
            const filters = [];
            const q = {
                select(columns) { fields = columns.split(',').map((v) => v.trim()); return q; },
                in(column, values) { filters.push((row) => values.includes(row[column])); return q; },
                eq(column, value) { filters.push((row) => row[column] === value); return q; },
                neq(column, value) { filters.push((row) => row[column] != null && row[column] !== value); return q; },
                gte(column, value) { filters.push((row) => row[column] >= value); return q; },
                lt(column, value) { filters.push((row) => row[column] < value); return q; },
                or(expression) {
                    assert.equal(table, 'commander_venue_settings');
                    assert.equal(expression, 'room_open.eq.true,and(room_open.is.null,desk_customization->tc_config->>room_status.ilike.open)');
                    filters.push((row) => row.room_open === true || (row.room_open == null && row.desk_customization?.tc_config?.room_status?.toLowerCase() === 'open'));
                    return q;
                },
                limit(count) {
                    const data = (tables[table] || []).filter((row) => filters.every((filter) => filter(row)))
                        .slice(0, count).map((row) => Object.fromEntries(fields.map((field) => [field, row[field]])));
                    return Promise.resolve(table === errorOn ? { data: null, error: { message: 'boom' } } : { data, error: null });
                },
            };
            return q;
        },
    };
}

function openRoom(venue_id, opened_at, business_date, extra = {}) {
    return { venue_id, room_open: true, desk_customization: { tc_config: { last_open_day: { opened_at, business_date } } }, ...extra };
}

test('finds events needing review, overdue recorded openings and stranded seats', async () => {
    const h = await loadCommanderRoomHealth(fakeSb({
        commander_tournaments: [
            { id: 'a', venue_id: 7, name: 'QA Verify $50', status: 'running', settings: { clock_state: { levelStartedAt: '2026-12-06T21:03:00Z' } } },
            { id: 'b', venue_id: 7, name: 'Tonight', status: 'running', settings: { clock_state: { levelStartedAt: '2026-12-07T11:30:00Z' } } },
        ],
        commander_venue_settings: [
            openRoom(7, '2026-12-06T10:00:00Z', '2026-12-06'),
            openRoom(9, '2026-12-07T10:00:00Z', '2026-12-07'),
        ],
        commander_table_seats: [{ venue_id: 7, status: 'occupied' }, { venue_id: 7, status: 'reserved' }, { venue_id: 9, status: 'occupied' }],
        commander_games: [{ venue_id: 9, status: 'running' }],
        commander_table_sessions: [],
    }), NOW);
    assert.deepEqual(h.unfinished_events, [{ venue_id: 7, name: 'QA Verify $50' }]);
    assert.deepEqual(h.days_left_open, [7]);
    assert.equal(h.stranded_seats, 2);
    assert.deepEqual(h.stranded_seat_venues, [7]);
    assert.equal(h.total, 3);
    assert.equal(commanderRoomHealthTitle(h), 'Club Commander rooms: 1 event needs result review; 1 room open over 20 hours; 2 seats held in closed rooms');
});

test('only the recorded opening ages a room, independent of settings edits', async () => {
    const h = await loadCommanderRoomHealth(fakeSb({ commander_venue_settings: [
        openRoom(7, '2026-12-06T10:00:00Z', '2026-12-05', { updated_at: '2026-12-07T11:59:00Z' }),
        openRoom(9, '2026-12-07T10:00:00Z', '2026-12-07', { updated_at: '2026-12-01T10:00:00Z' }),
        openRoom(10, '2026-12-06T16:00:00Z', '2026-12-06'),
        openRoom(11, '2026-12-06T16:00:00.001Z', '2026-12-06'),
    ] }), NOW);
    assert.deepEqual(h.days_left_open, [7, 10]);
    assert.deepEqual(h.open_days_overdue, [
        { venue_id: 7, opened_at: '2026-12-06T10:00:00Z', business_date: '2026-12-05' },
        { venue_id: 10, opened_at: '2026-12-06T16:00:00Z', business_date: '2026-12-06' },
    ]);
    assert.deepEqual(h.open_days_unknown, []);
    assert.equal(h.total, 2);
});

test('missing, malformed and future opening records stay explicit without guessed ages', async () => {
    const h = await loadCommanderRoomHealth(fakeSb({ commander_venue_settings: [
        { venue_id: 1, room_open: true, updated_at: '2026-12-07T11:59:00Z' },
        openRoom(2, null, '2026-12-06', { updated_at: '2026-12-01T10:00:00Z' }),
        openRoom(3, 'not-a-time', '2026-12-06'),
        openRoom(4, '2026-12-08T10:00:00Z', '2026-12-08'),
        openRoom(5, '2026-12-06T10:00:00Z', null),
        openRoom(6, '2026-12-06T10:00:00Z', '2026-02-30'),
        openRoom(7, '2026-12-06T10:00:00', '2026-12-06'),
    ] }), NOW);
    assert.deepEqual(h.days_left_open, []);
    assert.deepEqual(h.open_days_overdue, []);
    assert.deepEqual(h.open_days_unknown.map((row) => [row.venue_id, row.reason]), [
        [1, 'missing_opening_record'],
        [2, 'invalid_opened_at'],
        [3, 'invalid_opened_at'],
        [4, 'future_opened_at'],
        [5, 'invalid_business_date'],
        [6, 'invalid_business_date'],
        [7, 'invalid_opened_at'],
    ]);
    assert.equal(h.total, 7);
    assert.equal(commanderRoomHealthTitle(h), 'Club Commander rooms: 7 open rooms have no valid opening record');
});

test('the room-open boolean is authoritative and the legacy alias only fills unknown state', async () => {
    const explicitlyClosed = openRoom(1, '2026-12-06T10:00:00Z', '2026-12-06', { room_open: false });
    explicitlyClosed.desk_customization.tc_config.room_status = 'OPEN';
    const flagOpen = openRoom(2, '2026-12-06T10:00:00Z', '2026-12-06');
    flagOpen.desk_customization.tc_config.room_status = 'closed';
    const closed = openRoom(3, '2026-12-06T10:00:00Z', '2026-12-06', { room_open: false });
    closed.desk_customization.tc_config.room_status = 'closed';
    const legacyOpen = openRoom(4, '2026-12-06T10:00:00Z', '2026-12-06', { room_open: null });
    legacyOpen.desk_customization.tc_config.room_status = 'OPEN';
    const absentFlag = openRoom(5, '2026-12-06T10:00:00Z', '2026-12-06', { room_open: undefined });
    absentFlag.desk_customization.tc_config.room_status = 'open';
    const tables = { commander_venue_settings: [explicitlyClosed, flagOpen, closed, legacyOpen, absentFlag] };
    const before = structuredClone(tables);
    const h = await loadCommanderRoomHealth(fakeSb(tables), NOW);
    assert.deepEqual(h.days_left_open, [2, 4, 5]);
    assert.equal(h.total, 3);
    assert.deepEqual(tables, before, 'the digest must not rewrite lifecycle state');
});

test('ended events stay excluded and a clock never determines an event outcome', async () => {
    const tables = { commander_tournaments: [
        { id: 'a', venue_id: 7, name: 'Cancelled fixture', status: 'cancelled', actual_start: '2026-01-01T10:00:00Z' },
        { id: 'b', venue_id: 7, name: 'Completed', status: 'completed', actual_start: '2026-01-01T10:00:00Z' },
        { id: 'c', venue_id: 7, name: 'Paused, outcome unknown', status: 'paused', actual_start: '2026-01-01T10:00:00Z' },
    ] };
    const before = structuredClone(tables);
    const h = await loadCommanderRoomHealth(fakeSb(tables), NOW);
    assert.deepEqual(h.unfinished_events, [{ venue_id: 7, name: 'Paused, outcome unknown' }]);
    assert.equal(commanderRoomHealthTitle(h), 'Club Commander rooms: 1 event needs result review');
    assert.deepEqual(tables, before);
});

test('a healthy fleet raises nothing, and a query error is reported, never thrown', async () => {
    const ok = await loadCommanderRoomHealth(fakeSb({}), NOW);
    assert.equal(ok.total, 0);
    const bad = await loadCommanderRoomHealth(fakeSb({}, 'commander_games'), NOW);
    assert.equal(bad.error, 'boom');
});

test('retired, inactive, suppressed and Commander-disabled poker_venues are excluded from room health', async () => {
    // Incident 2026-12-31: retired test account Club JAQK (venue 1996, retired_at set,
    // is_active=false, is_suppressed=true) still held an open room day from 2026-12-22,
    // 1 running tournament, 6 games, 29 sessions and 29 seats, firing "1 room open over 20 hours".
    const h = await loadCommanderRoomHealth(fakeSb({
        poker_venues: [
            { id: 1996, is_active: false, is_suppressed: true, retired_at: '2026-12-29T22:20:43Z', commander_enabled: true },
            { id: 2001, is_active: true, is_suppressed: true, retired_at: null, commander_enabled: true },
            { id: 2002, is_active: true, is_suppressed: false, retired_at: null, commander_enabled: false },
            { id: 7, is_active: true, is_suppressed: false, retired_at: null, commander_enabled: true },
        ],
        commander_tournaments: [
            { id: 'ret-t', venue_id: 1996, name: 'Retired Test Event', status: 'running', actual_start: '2026-12-01T10:00:00Z' },
            { id: 'live-t', venue_id: 7, name: 'Active Overdue Event', status: 'running', actual_start: '2026-12-06T20:00:00Z' },
        ],
        commander_venue_settings: [
            openRoom(1996, '2026-12-01T16:33:39Z', '2026-12-01'),
            openRoom(2001, '2026-12-01T16:33:39Z', '2026-12-01'),
            openRoom(2002, '2026-12-01T16:33:39Z', '2026-12-01'),
            openRoom(7, '2026-12-06T10:00:00Z', '2026-12-06'),
        ],
        commander_table_seats: [
            { venue_id: 1996, status: 'occupied' },
            { venue_id: 2001, status: 'occupied' },
            { venue_id: 7, status: 'occupied' },
        ],
        commander_games: [],
        commander_table_sessions: [],
    }), NOW);
    assert.deepEqual(h.unfinished_events, [{ venue_id: 7, name: 'Active Overdue Event' }]);
    assert.deepEqual(h.days_left_open, [7]);
    assert.equal(h.stranded_seats, 1);
    assert.deepEqual(h.stranded_seat_venues, [7]);
    assert.equal(h.total, 3);
});

test('loadUndeliveredTexts excludes synthetic inbound-stop-* suppression rows while counting real carrier failures', async () => {
    // Incident 2026-12-31: sid 'inbound-stop-SM66cbb4a282a359d8fc9ba1e1ab1238c5' (written by
    // inbound STOP webhook solely to trigger phone suppression) paged as "1 text did not reach the phone".
    const res = await loadUndeliveredTexts(fakeSb({
        sms_delivery_receipts: [
            {
                sid: 'inbound-stop-SM66cbb4a282a359d8fc9ba1e1ab1238c5',
                status: 'failed',
                error_code: 21610,
                updated_at: '2026-12-30T15:00:50.952Z',
            },
            {
                sid: 'SM99999999999999999999999999999999',
                status: 'undelivered',
                error_code: 30006,
                updated_at: '2026-12-30T18:00:00.000Z',
            },
            {
                sid: 'SM88888888888888888888888888888888',
                status: 'failed',
                error_code: 21610,
                updated_at: '2026-12-30T19:00:00.000Z',
            },
        ],
    }), '2026-12-30');
    assert.equal(res.total, 2);
    assert.deepEqual(res.by_code, { '30006': 1, '21610': 1 });

    const onlyInboundStop = await loadUndeliveredTexts(fakeSb({
        sms_delivery_receipts: [
            {
                sid: 'inbound-stop-SM66cbb4a282a359d8fc9ba1e1ab1238c5',
                status: 'failed',
                error_code: 21610,
                updated_at: '2026-12-30T15:00:50.952Z',
            },
        ],
    }), '2026-12-30');
    assert.equal(onlyInboundStop.total, 0);
    assert.deepEqual(onlyInboundStop.by_code, {});
});

test('both inbound Twilio webhooks guard owner handset from synthetic 21610 suppression receipts', () => {
    const mainInbound = readFileSync(new URL('../pages/api/webhooks/twilio-inbound.js', import.meta.url), 'utf8');
    const growthInbound = readFileSync(new URL('../pages/api/webhooks/growth-sms-inbound.js', import.meta.url), 'utf8');
    assert.match(mainInbound, /if\s*\(\s*optingOut\s*&&\s*!isOwnerHandset\s*\)/);
    assert.match(growthInbound, /if\s*\(\s*optingOut\s*&&\s*!isOwnerHandset\s*\)/);
});

test('the digest raises it as an attention item only when something is wrong', () => {
    const src = readFileSync(new URL('../src/lib/dailyDigest/assemble.mjs', import.meta.url), 'utf8');
    assert.match(src, /rule: 'commander_room_health'/);
    assert.match(src, /!commanderRoomHealth\.error && commanderRoomHealth\.total > 0/);
});

test('the existing required safety workflow executes the room-health regression suite', () => {
    const workflow = readFileSync(new URL('../.github/workflows/build-safety-gate.yml', import.meta.url), 'utf8');
    assert.match(workflow, /run: node --test __tests__\/digest-commander-room-health\.test\.mjs/);
});
