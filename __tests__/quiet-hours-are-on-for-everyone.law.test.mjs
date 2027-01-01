/**
 * QUIET HOURS ARE ON FOR A PLAYER WHO NEVER CHOSE ANY (owner approved 2026-12-22)
 *
 * Quiet hours were opt-in, nobody opted in, and about 380 pushes a week landed
 * between 10 PM and 8 AM Central. The default must hold the routine ones and
 * must never hold a message, call, seat, tournament, cash-out, security notice
 * or a type nobody has classified.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { gateDecision } from '../src/lib/push/push-gate.js';
import {
    DEFAULT_QUIET_HOURS, HELD_UNTIL_MORNING_EVENTS, PUSH_TYPES, PUSH_TYPE_KEYS, URGENT_TYPES,
    WAITS_OVERNIGHT_EVENTS, WAITS_OVERNIGHT_TYPES, eventToTypeKey,
} from '../src/lib/push/push-prefs.js';
import { DEFAULT_QUIET_HOURS as SMS_DEFAULT } from '../src/config/smsBackupNotices.mjs';

const NIGHT = new Date('2026-12-23T08:00:00Z');   // 2 AM Central
const MORNING = new Date('2026-12-23T14:00:00Z'); // 8 AM Central
const EVENING = new Date('2026-12-23T03:59:00Z'); // 9:59 PM Central
const decide = (event, prefs = null, now = NIGHT, extra = {}) => gateDecision({ prefs, legacy: null, ...extra }, event, { now });
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('routine alerts wait from 10 PM to 8 AM Central, with or without a saved row', () => {
    for (const event of ['promo_play_through', 'rakeback_received', 'achievement', 'like', 'personal_assistant_review_due', 'page_completion_nudge']) {
        for (const prefs of [null, {}, { quiet_hours_start: null, quiet_hours_end: null }]) {
            assert.equal(decide(event, prefs).reason, 'quiet_hours', event);
            assert.equal(decide(event, prefs, MORNING).allowed, true, `${event} at 8 AM`);
            assert.equal(decide(event, prefs, EVENING).allowed, true, `${event} at 9:59 PM`);
        }
    }
});

test('what a player would want at night is never held by the default', () => {
    for (const event of [
        'new_message', 'incoming_call', 'missed_call', 'waitlist_seat_open', 'table_invite',
        'tournament_reminder_15m', 'tournament_favorite_3m', 'tournament_favorite_registered_3m', 'tournament_blinding_off', 'tournament_cash', 'late_reg', 'trivia_challenges',
        'cashout_approved', 'accounting_invoice', 'cashier', 'system', 'reliability_escalation',
        'home_game_reminder', 'home_game_cancelled', 'home_game_seat', 'self_test', 'an_event_added_next_year',
    ]) assert.equal(decide(event).allowed, true, event);
});

test('a zone moves the default window, and turning it off turns it off', () => {
    // 2 AM Central is midnight in Los Angeles; 8 AM Central is 6 AM there.
    const la = { quiet_hours_tz: 'America/Los_Angeles' };
    assert.equal(decide('bonus', la, MORNING).reason, 'quiet_hours');
    const off = { quiet_hours_start: 0, quiet_hours_end: 0, quiet_hours_tz: 'America/Chicago' };
    for (const event of ['promo_play_through', 'like', 'rakeback_received']) assert.equal(decide(event, off).allowed, true, event);
});

test("a player's own window is unchanged: it holds everything but urgent types", () => {
    const own = { quiet_hours_start: 1, quiet_hours_end: 3, quiet_hours_tz: 'America/Chicago' };
    assert.equal(decide('new_message', own).reason, 'quiet_hours');
    assert.equal(decide('waitlist_seat_open', own).allowed, true);
    assert.equal(decide('promo_play_through', own, new Date('2026-12-23T10:00:00Z')).allowed, true, 'the default never adds to it');
});

test('a failed preference read silences nobody, and a confirmed join keeps its own switches', () => {
    assert.equal(decide('promo_play_through', null, NIGHT, { unavailable: true }).allowed, true);
    assert.equal(gateDecision({ prefs: null }, 'club_invite_joined', { now: NIGHT, confirmedJoin: true }).allowed, true);
    assert.equal(gateDecision({ prefs: {} }, 'club_invite_joined', { now: NIGHT, confirmedJoin: true }).allowed, true);
    const own = { quiet_hours_start: 22, quiet_hours_end: 8, quiet_hours_tz: 'America/Chicago' };
    assert.equal(gateDecision({ prefs: own }, 'club_invite_joined', { now: NIGHT, confirmedJoin: true }).reason, 'quiet_hours');
});

test('an opt-out still wins over quiet hours', () => {
    assert.equal(decide('promo_play_through', { push_type_prefs: { bonus: false } }).reason, 'type_disabled:bonus');
    assert.equal(decide('promo_play_through', { mute_all: true }).reason, 'mute_all');
});

test('the lists name real types and never an urgent one', () => {
    for (const key of WAITS_OVERNIGHT_TYPES) {
        assert.ok(PUSH_TYPE_KEYS.has(key), key);
        assert.ok(!URGENT_TYPES.has(key), key);
    }
    for (const key of ['new_message', 'missed_call', 'table_invite', 'cashier', 'system', 'late_reg_closing', 'home_game_reminder', 'home_game_cancelled'])
        assert.ok(!WAITS_OVERNIGHT_TYPES.has(key), key);
    for (const event of WAITS_OVERNIGHT_EVENTS) assert.ok(eventToTypeKey(event), event);
    for (const event of HELD_UNTIL_MORNING_EVENTS)
        assert.ok(WAITS_OVERNIGHT_EVENTS.has(event) || WAITS_OVERNIGHT_TYPES.has(eventToTypeKey(event)), event);
    assert.ok(PUSH_TYPES.length > WAITS_OVERNIGHT_TYPES.size);
});

test('every acquisition notice belongs to a switch, so an opt-out and the night both apply', () => {
    // 2026-12-23: two Kings Club notices were filed under no switch. They
    // reached players who had turned Bonuses off, and rang at 12:17 AM.
    const dir = new URL('../src/lib/acquisition/', import.meta.url);
    const sent = new Set();
    for (const file of readdirSync(dir).filter((f) => /\.m?js$/.test(f)))
        for (const [, type] of readFileSync(new URL(file, dir), 'utf8').matchAll(/userId: \w+(?:\.\w+)*,\s*type: '([a-z0-9_]+)'/g)) sent.add(type);
    assert.ok(sent.has('kings_club_reload_ready'), 'the scan still finds the notices it guards');
    for (const type of sent) assert.ok(eventToTypeKey(type), `${type} is under no notification switch`);
    for (const type of ['kings_club_reload_ready', 'kings_club_ad_offer_unlocked']) {
        assert.equal(decide(type).reason, 'quiet_hours');
        assert.equal(decide(type, { push_type_prefs: { bonus: false } }).reason, 'type_disabled:bonus');
        assert.ok(HELD_UNTIL_MORNING_EVENTS.has(type), type);
    }
});

test('texts and pushes share one default', () => assert.equal(SMS_DEFAULT, DEFAULT_QUIET_HOURS));

test('the dispatcher holds only what it can send, and lets a held row through in the morning', () => {
    const cron = read('pages/api/cron/push-dispatch.js');
    assert.match(cron, /if \(holds && !holdable\.has\(row\.recipient_user_id\)\) \{ suppress\(row, 'no_subscription'\); continue; \}/);
    assert.match(cron, /heldOvernight \? MAX_OVERNIGHT_HOLD_MS : MAX_DELIVERY_AGE_MS/);
    assert.match(read('src/lib/push/push-enqueue.js'), /'quiet_hours' && HELD_UNTIL_MORNING_EVENTS\.has\(event\) \? 'pending' : 'skipped'/);
});

test('the settings screen shows the default, saves off as 0 to 0, and never hardens the default by accident', () => {
    const ui = read('src/components/notifications/PushNotificationToggle.jsx');
    assert.match(ui, /quiet_hours_start: next\.isDefault \? null : next\.start/);
    assert.match(ui, /\{ start: 0, end: 0, tz: quietHours\.tz, isDefault: false \}/);
    assert.match(ui, /quietHours\.start !== quietHours\.end/);
    assert.match(read('pages/api/notifications/push-types.js'), /isDefault: !choseQuietHours\(data\)/);
});
