import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { seatAccessibleName, SEAT_STATE_MARK, contrastRatio, LOW_LIGHT_PALETTE, lowLightFailures } from '../src/lib/home-games/seatAccessibility.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('every seat has a name with number, status, visible player and whether it can be reserved', () => {
  assert.equal(seatAccessibleName({ seat: 3, state: 'Open', actionable: true }), 'Seat 3, Open, Select To Reserve');
  assert.equal(seatAccessibleName({ seat: 4, state: 'Playing', name: 'Alex', dealer: true, friend: true }),
    'Seat 4, Alex, Playing, Dealer, Friend, Not Available To Reserve');
  assert.equal(seatAccessibleName({ seat: 5, state: 'Reserved', name: 'Me', mine: true, accessible: true }),
    'Seat 5, Your Seat, Reserved, Accessible, Not Available To Reserve');
  assert.match(seatAccessibleName({ seat: 1 }), /Seat 1, Unknown/);
});

test('every state has a distinct non-colour mark', () => {
  const marks = Object.values(SEAT_STATE_MARK);
  assert.equal(new Set(marks).size, marks.length);
  for (const state of ['Open', 'Held', 'Empty', 'Reserved', 'En Route', 'Late', 'Here', 'Playing', 'Break']) assert.ok(SEAT_STATE_MARK[state], state);
});

test('the shared table uses the names, keeps every seat focusable and shows a text mark', () => {
  const table = read('src/components/home-games/HomePokerTable.jsx');
  assert.match(table, /aria-label=\{text\}/);
  assert.match(table, /const text = seatAccessibleName\(/);
  assert.match(table, /aria-disabled=\{!actionable\}/);
  assert.doesNotMatch(table, /\sdisabled=\{/, 'a disabled seat leaves the tab order');
  assert.match(table, /onClick=\{\(\) => \{ if \(actionable\) onSelect\(n\); \}\}/);
  assert.match(table, /SEAT_STATE_MARK\[state\]/);
  assert.match(table, /role="group" aria-label=\{'Table ' \+ number/);
  const css = read('src/components/home-games/HomePokerTable.module.css');
  assert.doesNotMatch(css, /\.chair:not\(:disabled\)/);
  assert.doesNotMatch(css, /container-type\s*:\s*inline-size/, 'inline-size containment drops offscreen Chromium seat buttons from layout and accessibility trees');
  assert.match(css, /\.chair:focus-visible/);
  assert.match(css, /\.chair\[data-state=Open\] \{ border-style:dashed/);
  assert.match(css, /\.felt\[data-compact=tight\]\[data-shape\] \.chair/);
});

test('the low-light palette meets 4.5:1 for every text colour', () => {
  assert.ok(contrastRatio('#ffffff', '#000000') > 20.9);
  assert.equal(Math.round(contrastRatio('#777777', '#ffffff') * 100) / 100, 4.48);
  assert.deepEqual(lowLightFailures(), []);
  assert.ok(lowLightFailures({ pairs: [{ use: 'faded', text: '#3a4b5c', on: '#030a13' }] }).length === 1);
});

test('the Game Night Mode stylesheet uses the palette colours in low light and no opacity fade', () => {
  const css = read('src/components/home-games/HomeCommunity.module.css');
  const palette = new Set(LOW_LIGHT_PALETTE.pairs.flatMap((p) => [p.text, p.on]).concat(['#fff', 'white']));
  assert.match(css, new RegExp('\\.night\\.dim\\{background:' + LOW_LIGHT_PALETTE.background));
  for (const rule of css.match(/[^}]*\.dim[^{]*\{[^}]*\}/g)) {
    for (const [, colour] of rule.matchAll(/(?:^|[;{])\s*color:\s*(#[0-9a-f]{3,6}|white)/gi)) {
      assert.ok(palette.has(colour.toLowerCase()), rule.trim() + ' uses ' + colour);
    }
  }
  assert.match(css, /\.dim button:disabled\{opacity:1;color:#9fb8cf\}/);
  for (const [, colour] of css.matchAll(/\.night[^{]*\{[^}]*?[;{]color:(#[0-9a-f]{6})/g)) {
    assert.ok(contrastRatio(colour, LOW_LIGHT_PALETTE.background) >= 4.5, colour + ' on the low-light background');
  }
});
