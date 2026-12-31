/**
 * LAW: a page the server draws and the CDN keeps never carries a live clock.
 * "Closes In 38m" was in the cached HTML of a room page; minutes later the
 * browser computed another number, and React threw the page away and drew it
 * again (errors 418, 423 and 425, seen on an iPhone browser on December 31, 2026).
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { getClockedOpenStatus } from '../src/lib/poker-near-me/openNow.mjs';

const room = { timezone: 'America/Chicago', hours: 'Daily 10am-1am' };

test('without a clock only a room that never closes has a status', () => {
  assert.equal(getClockedOpenStatus(room, null), null);
  assert.equal(getClockedOpenStatus(null, new Date()), null);
  const always = getClockedOpenStatus({ timezone: 'America/Chicago', hours: '24/7' }, null);
  assert.ok(always === null || always.label === 'Open 24 Hours');
  assert.match(getClockedOpenStatus(room, new Date('2026-12-31T06:22:00Z')).label, /^Closes In 38m$/);
});

test('cached Poker Near Me pages use the clocked status', () => {
  const pages = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (
    e.isDirectory() ? pages(new URL(`${e.name}/`, dir)) : /\.jsx?$/.test(e.name) ? [new URL(e.name, dir)] : []));
  const files = [...pages(new URL('../pages/hub/venues/', import.meta.url)), ...pages(new URL('../pages/hub/poker-near-me/in/', import.meta.url)),
    new URL('../src/components/poker-near-me/PokerNearMeIntentPage.jsx', import.meta.url),
    new URL('../src/components/poker-near-me/PokerNearMeLocationPage.jsx', import.meta.url)];
  for (const file of files) assert.doesNotMatch(readFileSync(file, 'utf8'), /\bgetVenueOpenStatus\b/, file.pathname);
});
