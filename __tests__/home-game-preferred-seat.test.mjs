/**
 * THE PREFERRED SEAT LIST FOLLOWS THE TABLE. It was a fixed ten seats, so a
 * six-handed game offered Seat 9 and a preference nobody could ever be given.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { preferredSeatChoices, seatCapacity } from '../src/lib/home-games/preferredSeat.mjs';

const seats = input => preferredSeatChoices(input).map(c => c.seat);

test('the list is as long as the largest table in the game', () => {
    assert.deepEqual(seats({ tables: [{ capacity: 6 }] }), [1, 2, 3, 4, 5, 6]);
    assert.equal(seatCapacity([{ capacity: 6 }, { capacity: 9 }, { capacity: 8 }], 30), 9);
    assert.equal(seats({ tables: [{ capacity: 6 }, { capacity: 9 }] }).length, 9);
});

test('without tables it falls back to the player cap, then to ten, and never exceeds ten', () => {
    assert.equal(seatCapacity([], 8), 8);
    assert.equal(seatCapacity(undefined, null), 10);
    assert.equal(seatCapacity([{ capacity: 0 }, { capacity: 'x' }, null], undefined), 10);
    assert.equal(seatCapacity([], 27), 10, 'a 27 player cap is several tables, not one 27 seat table');
    assert.equal(seatCapacity([{ capacity: 14 }], 0), 10);
});

test('a saved seat above the current size stays listed and marked so it can be changed', () => {
    const choices = preferredSeatChoices({ tables: [{ capacity: 6 }], preferred: 9 });
    assert.deepEqual(choices.map(c => c.seat), [1, 2, 3, 4, 5, 6, 9]);
    assert.deepEqual(choices.at(-1), { seat: 9, beyond: true });
    assert.equal(preferredSeatChoices({ tables: [{ capacity: 6 }], preferred: 4 }).some(c => c.beyond), false);
    assert.equal(preferredSeatChoices({ tables: [{ capacity: 6 }], preferred: null }).length, 6);
});

test('the lineup builds its preferred seat select from the game tables', () => {
    const lineup = fs.readFileSync(new URL('../src/components/home-games/HomeGameLineup.jsx', import.meta.url), 'utf8');
    assert.match(lineup, /import \{ preferredSeatChoices \} from '\.\.\/\.\.\/lib\/home-games\/preferredSeat\.mjs'/);
    assert.match(lineup, /preferredSeatChoices\(\{tables:game\.tables,maxPlayers:game\.capacity,preferred\}\)/);
    const select = lineup.slice(lineup.indexOf('Preferred Seat For This Home Game'), lineup.indexOf('Seat Preferences And Accessibility'));
    assert.doesNotMatch(select, /slots\(\{capacity:10\}\)/, 'the preferred seat list is no longer a fixed ten');
    assert.match(select, /<select value=\{preferred \|\| ''\}/);
    assert.doesNotMatch(lineup, /\p{Extended_Pictographic}/u);
});
