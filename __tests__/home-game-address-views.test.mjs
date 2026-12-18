// Who has seen a game's address (2026-12-18).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { summarizeAddressViews } from '../src/lib/home-games/addressViews.mjs';

test('one line per viewer, newest first, with a count', () => {
  const out = summarizeAddressViews([
    { viewer: 'a', name: 'Ann', viewed_at: '2026-12-18T01:00:00Z', approved: true },
    { viewer: 'b', name: 'Bo', viewed_at: '2026-12-18T03:00:00Z', approved: false },
    { viewer: 'a', name: 'Ann', viewed_at: '2026-12-18T02:00:00Z', approved: true },
    { viewer: 'c', viewed_at: 'not a date' },
  ]);
  assert.deepEqual(out.map((r) => [r.name, r.views, r.approved]), [['Bo', 1, false], ['Ann', 2, true]]);
  assert.deepEqual(summarizeAddressViews(null), []);
});

test('only the desk host sees it, through hg_address_view_log', () => {
  const desk = readFileSync(new URL('../src/components/home-games/GameDesk.jsx', import.meta.url), 'utf8');
  assert.match(desk, /\{canManage&&<AddressViews gameId=\{gameId\}\/>\}/);
  assert.match(readFileSync(new URL('../src/components/home-games/AddressViews.jsx', import.meta.url), 'utf8'), /rpc\('hg_address_view_log', \{ p_game: gameId \}\)/);
});
