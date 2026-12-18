// Home Game desk lifecycle (2026-12-17): the host desk names the phase a game
// is in and the player outlook from one pure module. These tests pin every
// phase and outlook, prove boundaries are instant arithmetic across daylight
// saving changes, and hold the desk to the module, the Open Seats label, the
// seating shortcuts and percentages that can never print a broken number.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import gamePhase, { gamePhase as named, openSeats, percent, PHASE_LABELS, OUTLOOK_LABELS, DOORS_OPEN_MS } from '../src/lib/home-games/gamePhase.mjs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const zone = 'America/Chicago';
const at = iso => Date.parse(iso);
const scheduled = { status: 'scheduled' };
const counts = (yes, minimum, max, waiting = 0, playing = 0) => ({ yes, minimum, max, waiting, playing });
const phase = (start, now, game = scheduled) => gamePhase({ game, start, zone, now: at(now), counts: counts(0, 0, 0) }).phase;

test('the default export is the named function', () => assert.equal(gamePhase, named));

test('no game or a cancelled game is between games, with no outlook', () => {
  for (const input of [undefined, {}, { game: null }, { game: { status: 'cancelled' }, start: '2026-12-20T01:00:00Z', now: at('2026-12-19T00:00:00Z') }]) {
    assert.deepEqual(gamePhase(input), { phase: 'between', outlook: null, atRisk: false, need: 0, open: null });
  }
});

test('completed is finished and in_progress is running, whatever the clock says', () => {
  const late = { start: '2026-12-01T01:00:00Z', decision: '2026-11-30T22:00:00Z', zone, now: at('2026-12-17T00:00:00Z'), counts: counts(2, 6, 9) };
  const done = gamePhase({ ...late, game: { status: 'completed' } });
  assert.equal(done.phase, 'finished'); assert.equal(done.outlook, null); assert.equal(done.atRisk, false);
  const live = gamePhase({ ...late, game: { status: 'in_progress' } });
  assert.equal(live.phase, 'running'); assert.equal(live.outlook, null); assert.equal(live.atRisk, false);
});

test('upcoming, game day and doors open follow the room calendar day and the sixty minute mark', () => {
  const start = '2026-12-19T01:00:00Z'; // 7:00 PM December 18 in Chicago
  assert.equal(phase(start, '2026-12-16T18:00:00Z'), 'upcoming');
  assert.equal(phase(start, '2026-12-18T05:59:00Z'), 'upcoming', '11:59 PM the night before is not game day, even inside 24 hours');
  assert.equal(phase(start, '2026-12-18T06:00:00Z'), 'game_day', 'midnight in the room starts game day');
  assert.equal(phase(start, '2026-12-18T23:59:00Z'), 'game_day', '61 minutes out');
  assert.equal(phase(start, '2026-12-19T00:00:00Z'), 'doors_open', 'exactly 60 minutes out');
  assert.equal(phase(start, '2026-12-19T00:59:59Z'), 'doors_open');
  assert.equal(phase(start, '2026-12-19T03:00:00Z'), 'doors_open', 'past start but not started');
  assert.equal(phase(start, '2026-12-19T03:00:00Z', { status: 'confirmed' }), 'doors_open');
  assert.equal(DOORS_OPEN_MS, 3600000);
});

test('the room day comes from the room zone, not UTC or the viewer', () => {
  // 9:00 PM December 18 in Los Angeles is already December 19 in UTC.
  const start = '2026-12-19T05:00:00Z', now = '2026-12-18T16:00:00Z';
  assert.equal(gamePhase({ game: scheduled, start, zone: 'America/Los_Angeles', now: at(now) }).phase, 'game_day');
  assert.equal(gamePhase({ game: scheduled, start: '2026-12-19T09:00:00Z', zone: 'America/Los_Angeles', now: at('2026-12-19T07:30:00Z') }).phase, 'upcoming',
    '1:00 AM tomorrow in the room viewed at 11:30 PM tonight');
});

test('a missing or unusable zone falls back to elapsed time and never to another zone', () => {
  const start = '2026-12-19T01:00:00Z';
  for (const bad of [undefined, null, '', 'Not/AZone', 42]) {
    assert.equal(gamePhase({ game: scheduled, start, zone: bad, now: at('2026-12-18T01:00:00Z') }).phase, 'upcoming', 'exactly 24 hours out');
    assert.equal(gamePhase({ game: scheduled, start, zone: bad, now: at('2026-12-18T01:00:01Z') }).phase, 'game_day');
    assert.equal(gamePhase({ game: scheduled, start, zone: bad, now: at('2026-12-19T00:30:00Z') }).phase, 'doors_open');
  }
});

test('an unknown start time stays upcoming instead of guessing', () => {
  for (const start of [undefined, null, '', 'soon']) assert.equal(gamePhase({ game: scheduled, start, zone, now: at('2026-12-18T00:00:00Z') }).phase, 'upcoming');
});

test('spring forward 2027-03-14 in Chicago: boundaries are instants on a 23 hour day', () => {
  const start = '2027-03-15T00:00:00Z'; // 7:00 PM CDT on March 14
  assert.equal(phase(start, '2027-03-14T05:59:00Z'), 'upcoming', '11:59 PM CST March 13, only 18 hours out');
  assert.equal(phase(start, '2027-03-14T06:00:00Z'), 'game_day', 'midnight CST March 14');
  assert.equal(phase(start, '2027-03-14T22:59:00Z'), 'game_day', '61 real minutes out');
  assert.equal(phase(start, '2027-03-14T23:00:00Z'), 'doors_open', '60 real minutes out');
  // A 3:30 AM CDT start is 90 real minutes after 1:00 AM CST although the wall clocks differ by 2.5 hours.
  const early = '2027-03-14T08:30:00Z';
  assert.equal(phase(early, '2027-03-14T07:00:00Z'), 'game_day', '1:00 AM CST, 90 real minutes out');
  assert.equal(phase(early, '2027-03-14T07:30:00Z'), 'doors_open', '1:30 AM CST, wall clock says two hours, the instant says sixty minutes');
});

test('fall back 2026-11-01 in Chicago: the repeated hour does not confuse the sixty minute mark', () => {
  const start = '2026-11-01T07:30:00Z'; // 1:30 AM CST, the second 1:30 that night
  assert.equal(phase(start, '2026-11-01T06:29:00Z'), 'game_day', '1:29 AM CDT, 61 real minutes out though the wall clock reads one minute');
  assert.equal(phase(start, '2026-11-01T06:31:00Z'), 'doors_open', '1:31 AM CDT reads later than 1:30 on the wall and is 59 real minutes before start');
  assert.equal(phase(start, '2026-11-01T04:59:00Z'), 'upcoming', '11:59 PM CDT October 31');
  assert.equal(phase(start, '2026-11-01T05:00:00Z'), 'game_day', 'midnight CDT November 1');
  const evening = '2026-11-02T01:00:00Z'; // 7:00 PM CST November 1, 20 hours into a 25 hour day
  assert.equal(phase(evening, '2026-11-01T05:00:00Z'), 'game_day', '20 hours out on the same room day');
  assert.equal(phase(evening, '2026-11-02T00:00:00Z'), 'doors_open');
});

test('every outlook', () => {
  const look = c => gamePhase({ game: scheduled, start: '2026-12-25T01:00:00Z', zone, now: at('2026-12-17T00:00:00Z'), counts: c });
  assert.deepEqual([look(counts(3, 6, 9)).outlook, look(counts(3, 6, 9)).need], ['needs_players', 3]);
  assert.deepEqual([look(counts(4, 6, 9)).outlook, look(counts(4, 6, 9)).need], ['needs_players', 2]);
  assert.deepEqual([look(counts(5, 6, 9)).outlook, look(counts(5, 6, 9)).need], ['one_more', 1]);
  assert.equal(look(counts(6, 6, 9)).outlook, 'minimum_reached');
  assert.equal(look(counts(8, 6, 9)).outlook, 'minimum_reached');
  assert.equal(look(counts(9, 6, 9)).outlook, 'full');
  assert.equal(look(counts(11, 6, 9)).outlook, 'full', 'over the cap is still full');
  assert.equal(look(counts(9, 6, 9, 3)).outlook, 'full', 'three waiting is not a table');
  assert.equal(look(counts(9, 6, 9, 4)).outlook, 'second_table');
  assert.equal(look(counts(8, 6, 9, 12)).outlook, 'minimum_reached', 'a waitlist without a full game is not a second table');
  assert.equal(look(counts(9, 10, 9, 6)).outlook, 'one_more', 'a minimum above the cap still reads as short');
});

test('missing and zero minimum and cap are handled without NaN', () => {
  const look = c => gamePhase({ game: scheduled, start: '2026-12-25T01:00:00Z', zone, now: at('2026-12-17T00:00:00Z'), counts: c });
  for (const c of [undefined, null, {}, { yes: 0 }, { yes: 0, minimum: 0, max: 0 }, { yes: null, minimum: null, max: null, waiting: null },
    { yes: 'x', minimum: NaN, max: -4 }]) {
    const v = look(c);
    assert.deepEqual(v, { phase: 'upcoming', outlook: 'minimum_reached', atRisk: false, need: 0, open: null });
  }
  assert.equal(look({ yes: 30, minimum: 0, max: 0, waiting: 9 }).outlook, 'minimum_reached', 'no cap means never full');
  assert.equal(look({ yes: 30, max: null, waiting: 9 }).open, null);
  assert.equal(look({ yes: 2, minimum: 4 }).outlook, 'needs_players');
  assert.equal(look({ minimum: 1 }).outlook, 'one_more');
  assert.equal(look({ yes: 9, max: 9, waiting: 4 }).outlook, 'second_table', 'no minimum, capped and waiting');
});

test('at risk only when the decision deadline has passed and the minimum is not met', () => {
  const base = { game: scheduled, start: '2026-12-19T01:00:00Z', decision: '2026-12-18T22:00:00Z', zone };
  assert.equal(gamePhase({ ...base, now: at('2026-12-18T21:59:59Z'), counts: counts(3, 6, 9) }).atRisk, false, 'before the deadline');
  assert.equal(gamePhase({ ...base, now: at('2026-12-18T22:00:00Z'), counts: counts(3, 6, 9) }).atRisk, true, 'at the deadline');
  assert.equal(gamePhase({ ...base, now: at('2026-12-19T00:30:00Z'), counts: counts(5, 6, 9) }).atRisk, true, 'one short with doors open');
  assert.equal(gamePhase({ ...base, now: at('2026-12-19T00:30:00Z'), counts: counts(6, 6, 9) }).atRisk, false, 'minimum met');
  assert.equal(gamePhase({ ...base, now: at('2026-12-19T00:30:00Z'), counts: counts(0, 0, 9) }).atRisk, false, 'no minimum set');
  assert.equal(gamePhase({ ...base, decision: null, now: at('2026-12-19T00:30:00Z'), counts: counts(3, 6, 9) }).atRisk, false, 'no deadline known');
  assert.equal(gamePhase({ ...base, decision: 'bad', now: at('2026-12-19T00:30:00Z'), counts: counts(3, 6, 9) }).atRisk, false);
  assert.equal(gamePhase({ ...base, game: { status: 'in_progress' }, now: at('2026-12-19T02:00:00Z'), counts: counts(3, 6, 9) }).atRisk, false, 'never once running');
});

test('open seats are never negative and count seated players once the game runs', () => {
  assert.equal(openSeats(counts(4, 6, 9)), 5);
  assert.equal(openSeats(counts(12, 6, 9)), 0);
  assert.equal(openSeats(counts(4, 6, 0)), null);
  assert.equal(openSeats(undefined), null);
  assert.equal(openSeats(counts(4, 6, 9, 0, 7)), 5, 'before the game only confirmed players hold seats');
  assert.equal(openSeats(counts(4, 6, 9, 0, 7), true), 2, 'running: seven seated beats four confirmed');
  assert.equal(openSeats(counts(8, 6, 9, 0, 3), true), 1, 'running: confirmed players still hold their seats');
  assert.equal(openSeats(counts(4, 6, 9, 0, 14), true), 0);
  assert.equal(gamePhase({ game: { status: 'in_progress' }, counts: counts(4, 6, 9, 0, 7), now: 0 }).open, 2);
  assert.equal(gamePhase({ game: scheduled, counts: counts(12, 6, 9), start: '2026-12-25T01:00:00Z', now: at('2026-12-17T00:00:00Z') }).open, 0);
});

test('percent returns a whole number or nothing, never NaN', () => {
  assert.equal(percent(1, 4), 25);
  assert.equal(percent(1, 3), 33);
  assert.equal(percent(0, 5), 0);
  assert.equal(percent(5, 5), 100);
  assert.equal(percent(9, 5), 100);
  for (const [a, b] of [[0, 0], [3, 0], [1, null], [null, null], [undefined, 4], ['x', 4], [1, -2], [-1, 4], [NaN, NaN]]) assert.equal(percent(a, b), null);
  assert.equal(percent(null, 4), 0);
});

test('labels are Title Case, plain and free of banned wording', () => {
  assert.deepEqual(Object.keys(PHASE_LABELS), ['between', 'upcoming', 'game_day', 'doors_open', 'running', 'finished']);
  assert.deepEqual(Object.keys(OUTLOOK_LABELS), ['needs_players', 'one_more', 'minimum_reached', 'full', 'second_table']);
  assert.equal(PHASE_LABELS.game_day, 'Game Day');
  assert.equal(PHASE_LABELS.doors_open, 'Doors Open');
  assert.equal(OUTLOOK_LABELS.one_more, 'One More Needed');
  assert.equal(OUTLOOK_LABELS.minimum_reached, 'Minimum Reached');
  assert.equal(OUTLOOK_LABELS.full, 'Full Game');
  assert.equal(OUTLOOK_LABELS.second_table, 'Second Table Opportunity');
  for (const label of [...Object.values(PHASE_LABELS), ...Object.values(OUTLOOK_LABELS)]) {
    assert.match(label, /^([A-Z][a-z]*)( [A-Z][a-z]*)*$/, label);
  }
});

test('the desk uses the module for its phase, outlook, seats and percentages', () => {
  const desk = read('src/components/home-games/GameDesk.jsx');
  assert.ok(desk.includes("from '../../lib/home-games/gamePhase.mjs'"));
  assert.ok(desk.includes('gamePhase({game,counts:c,start:row.start,decision:row.decision,zone:row.zone,now})'));
  assert.ok(desk.includes('PHASE_LABELS[view.phase]') && desk.includes('OUTLOOK_LABELS[view.outlook]'));
  assert.ok(desk.includes("[open,'Open Seats']"));
  assert.ok(desk.includes('const open=view.open;'));
  assert.ok(!desk.includes('Unconfirmed Seats'));
  assert.ok(!desk.includes('c.max-c.yes'), 'seat math lives in the module');
  assert.ok(!desk.includes('NaN'));
  // Since 2026-12-17 the Game Health lines are built in gameHealth.mjs, which
  // prints a percentage only through percent() (null without a denominator).
  const health = read('src/lib/home-games/gameHealth.mjs');
  assert.ok(desk.includes('gameHealthSections({metrics:m,recent:r'));
  assert.ok(health.includes("import { percent } from './gamePhase.mjs'"));
  assert.ok(health.includes('pct(m.cancelled, Number(m.completed) + Number(m.cancelled))'));
  assert.ok(health.includes('pct(r.returning, r.members)'));
  assert.ok(health.includes("return p == null ? '' :"), 'no figure is shown without a denominator');
  assert.ok(desk.includes('rows.filter(t=>t.games>=3).length>=2'), 'plain-language insights keep their minimum data rule');
});

test('the desk offers seating shortcuts that lead to the real host controls', () => {
  const desk = read('src/components/home-games/GameDesk.jsx');
  assert.ok(desk.includes('>Manage Seating</button>'));
  assert.ok(desk.includes('>Open Second Table</button>'));
  assert.ok(desk.includes("const secondTable=view.outlook==='second_table'||(running&&c.waiting>0);"));
  assert.ok(!desk.includes('Consider Opening Another Table In Seating.'));
  assert.ok(desk.includes('id="game-desk-seating" ref={lineup}'));
  assert.ok(desk.includes("'Host Seat Controls'") && desk.includes('scrollIntoView') && desk.includes('.focus('));
  const lineup = read('src/components/home-games/HomeGameLineup.jsx');
  assert.ok(lineup.includes('<summary>Host Seat Controls</summary>'), 'the summary the desk opens still exists');
  assert.ok(lineup.includes('<select name="capacity"'), 'the Open Table size field the desk focuses still exists');
});

test('a missed minimum groups the host choices and never cancels by itself', () => {
  const desk = read('src/components/home-games/GameDesk.jsx');
  const start = desk.indexOf('{view.atRisk&&<>'), end = desk.indexOf('</>}', start);
  assert.ok(start > 0 && end > start);
  const group = desk.slice(start, end);
  assert.ok(group.includes('<h3>Minimum Not Met</h3>'));
  const order = ['{fill}', '{message}', '{reschedule}', '{cancel}'].map(part => group.indexOf(part));
  assert.ok(order.every(i => i > 0) && order.join() === [...order].sort((a, b) => a - b).join(), 'Fill, Message, Delay Or Reschedule, Cancel');
  assert.ok(desk.includes('<summary>Delay Or Reschedule This Game</summary>'));
  assert.ok(desk.includes("row.floor?.canMove&&<details>"), 'reschedule keeps its existing permission');
  assert.equal(desk.split("act('cancel')").length - 1, 1, 'cancel is one button pressed by the host');
  assert.ok(desk.includes("cancel:'Cancel This Game And Notify Players?'"), 'cancel still asks first');
  const command = desk.slice(desk.indexOf('function Command'), desk.indexOf('export default'));
  assert.deepEqual(command.match(/useEffect\(.*/g), ['useEffect(()=>{const t=setInterval(()=>tick(Date.now()),15000);return ()=>clearInterval(t);},[]);'],
    'the only effect in the command panel is its clock, so nothing acts without the host');
});

test('quick actions change order with the phase', () => {
  const desk = read('src/components/home-games/GameDesk.jsx');
  assert.ok(desk.includes("const floorTime=running||view.phase==='doors_open';"));
  assert.ok(desk.includes('[toggle,seats,table,waitlist,stream,'));
  assert.ok(desk.includes('[invite,!view.atRisk&&fill,!view.atRisk&&message,confirm,'));
  assert.ok(desk.includes('PHASE_LABELS[gamePhase({game}).phase]'), 'the recap names the finished phase');
});

test('View As Player appears for a slug or a club code through the shared URL helper', () => {
  const page = read('pages/hub/commander/home-games/[id]/manage.js');
  assert.ok(page.includes("import {homeGameUrl} from '../../../../../src/lib/home-games/urls';"));
  assert.ok(page.includes('board={pageSlug||group.club_code?homeGameUrl({slug:pageSlug,club_code:group.club_code}):null}'));
  assert.ok(read('src/components/home-games/GameDesk.jsx').includes('{board&&<a href={board}>View As Player</a>}'));
});

test('the desk source has no emoji, em dashes or retired colors', () => {
  for (const file of ['src/components/home-games/GameDesk.jsx', 'src/lib/home-games/gamePhase.mjs']) {
    const text = read(file);
    assert.ok(!/\p{Extended_Pictographic}/u.test(text), file);
    assert.ok(!text.includes('\u2014'), file);
    assert.ok(!/yellow|gold|amber|purple|violet|pink|\.single\(/i.test(text), file);
  }
});
