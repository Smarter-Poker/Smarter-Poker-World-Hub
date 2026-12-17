/**
 * THE HUB'S HOME GAMES CARD SAYS "YOU'RE PLAYING TONIGHT" ONLY WHEN IT IS
 * TONIGHT WHERE THE GAME IS. The decision is made on the game's calendar in
 * the game's own time zone, so a player travelling (or with a phone set to
 * another zone) sees the same card as the host.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { hubNightCard, playingTonight, wallClock, zoneDateKey } from '../src/lib/home-games/tonightCard.mjs';

const read = file => fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const game = {
    title: 'Friday Night Poker', name: 'Oak Lawn Regulars', status: 'confirmed', my_rsvp: 'yes',
    scheduled_date: '2026-12-18', start_time: '23:30:00', timezone: 'America/Chicago',
    game_type: 'nlh', stakes: '1/2', coming: 7, friends: 2, spot: { table: 2, seat: 5, status: 'reserved' },
};
// 7:00 PM Friday in Chicago. It is already 1:00 AM Saturday in UTC and London.
const fridayEvening = new Date('2026-12-19T01:00:00Z');

test('a confirmed game late tonight is tonight, with its name, start time, table and seat', () => {
    assert.equal(zoneDateKey('America/Chicago', fridayEvening), '2026-12-18');
    assert.equal(zoneDateKey('Europe/London', fridayEvening), '2026-12-19');
    const card = hubNightCard(game, fridayEvening);
    assert.equal(card.heading, 'You’re Playing Tonight');
    assert.equal(card.tonight, true);
    assert.equal(card.name, 'Friday Night Poker');
    assert.equal(card.when, 'Tonight · 11:30 PM · Table 2 · Seat 5');
    assert.equal(card.detail, 'NLH 1/2 · 7 Coming · 2 Friends');
    assert.equal(hubNightCard({ ...game, friends: 1 }, fridayEvening).detail, 'NLH 1/2 · 7 Coming · 1 Friend');
});

test('a game just after midnight is not tonight on the evening before it', () => {
    const afterMidnight = { ...game, scheduled_date: '2026-12-19', start_time: '00:15:00' };
    const card = hubNightCard(afterMidnight, fridayEvening);
    assert.equal(card.heading, 'My Poker Nights');
    assert.equal(card.tonight, false);
    assert.equal(card.when, '12-19 · 00:15 · Table 2 · Seat 5');
    // Once the game's own calendar turns over, the same game is today's game.
    assert.equal(playingTonight(afterMidnight, new Date('2026-12-19T06:05:00Z')), true);
    assert.equal(playingTonight(game, new Date('2026-12-19T06:05:00Z')), false);
});

test('the game time zone decides, never the zone the code runs in', () => {
    // The same instant is Saturday in Tokyo: a Tokyo game dated Friday is over,
    // and a Tokyo game dated Saturday is today.
    const tokyo = { ...game, timezone: 'Asia/Tokyo' };
    assert.equal(playingTonight(tokyo, fridayEvening), false);
    assert.equal(playingTonight({ ...tokyo, scheduled_date: '2026-12-19' }, fridayEvening), true);
    // The group's zone is used when the event row carries none.
    assert.equal(playingTonight({ ...game, timezone: undefined, commander_home_groups: { timezone: 'America/Chicago' } }, fridayEvening), true);
    // A missing or invalid zone never guesses from the device.
    assert.equal(playingTonight({ ...game, timezone: undefined }, fridayEvening), false);
    assert.equal(playingTonight({ ...game, timezone: 'Not/AZone' }, fridayEvening), false);
});

test('an open seat offer keeps the heading, and a game the player has not committed to is not tonight', () => {
    assert.equal(hubNightCard({ ...game, queue: 'offered' }, fridayEvening).heading, 'Seat Offer');
    assert.equal(hubNightCard({ queue: 'offered' }, fridayEvening).heading, 'Seat Offer');
    assert.equal(hubNightCard({ ...game, my_rsvp: 'maybe', spot: null }, fridayEvening).heading, 'My Poker Nights');
    assert.equal(hubNightCard({ ...game, status: 'cancelled' }, fridayEvening).heading, 'My Poker Nights');
    assert.equal(hubNightCard({ ...game, my_rsvp: null }, fridayEvening).heading, 'You’re Playing Tonight', 'a reserved seat counts');
    assert.equal(hubNightCard(null), null);
    const live = hubNightCard({ ...game, status: 'in_progress', spot: null }, fridayEvening);
    assert.equal(live.heading, 'You’re Playing Tonight');
    assert.equal(live.when, 'Live');
});

test('the start time is the room wall clock in twelve-hour form', () => {
    assert.equal(wallClock('00:15:00'), '12:15 AM');
    assert.equal(wallClock('12:00'), '12:00 PM');
    assert.equal(wallClock('19:05:00'), '7:05 PM');
    assert.equal(wallClock(''), '');
    assert.equal(wallClock('25:00'), '');
});

test('the hub card renders the decision and the hub still asks for the compact night', () => {
    const card = read('src/world/RecentWorldCards.jsx');
    assert.match(card, /import \{ hubNightCard \} from '\.\.\/lib\/home-games\/tonightCard\.mjs'/);
    assert.match(card, /const night = hubNightCard\(upcoming\);/);
    assert.match(card, /<strong>\{night\.heading\}<\/strong>/);
    assert.match(card, /href="\/hub\/my-poker-nights"/);
    assert.doesNotMatch(card, /\p{Extended_Pictographic}/u);
    const hub = read('src/world/WorldHub.tsx');
    assert.match(hub, /usePokerNights\(section \? null : avatarUser\?\.id, true\)/);
    assert.match(hub, /upcoming=\{nextNight\}/);
    const copy = read('src/lib/home-games/tonightCard.mjs');
    assert.doesNotMatch(copy, /\u2014/, 'no em dash in card copy');
});
