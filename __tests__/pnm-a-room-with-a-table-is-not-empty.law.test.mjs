// Wind Creek read "Approx. 1 Table" and, on the next line, "Estimated: Empty" (found on a phone, 2027-01-01).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/components/poker-near-me/pnm-utils.js', import.meta.url), 'utf8');
const body = source.slice(source.indexOf('export function getCrowdLevel'), source.indexOf('/**\n * Estimate wait time'));
const getCrowdLevel = new Function(`${body.replace('export ', '')}; return getCrowdLevel;`)();

test('a room with a table, a waiting player or a check-in is never called empty', () => {
  assert.equal(getCrowdLevel({ poker_tables: 200, live_data: { tables_running: 1 } }).label, 'Quiet');
  assert.equal(getCrowdLevel({ live_data: { players_waiting: 1 } }).label, 'Quiet');
  assert.equal(getCrowdLevel({}, 1).label, 'Quiet');
  assert.equal(getCrowdLevel({ live_data: { tables_running: 0 } }).label, 'Empty');
});

test('an estimated room does not repeat an unknown count under each game', () => {
  const card = readFileSync(new URL('../src/components/poker-near-me/VenueCard.js', import.meta.url), 'utf8');
  assert.match(card, /rowCountUnknown && \['catalog', 'unavailable', 'estimated'\]\.includes\(cashGameMode\)/);
});
