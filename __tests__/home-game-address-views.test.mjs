// Who has seen a game's address (2026-12-18).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { readAddressViews, summarizeAddressViews } from '../src/lib/home-games/addressViews.mjs';

test('one line per viewer, newest first, with a count', () => {
  const out = summarizeAddressViews([
    { viewer: 'a', name: 'Ann', viewedAt: '2026-12-18T01:00:00Z' },
    { viewer: 'b', name: 'Bo', viewedAt: '2026-12-18T03:00:00Z' },
    { viewer: 'a', name: 'Ann', viewedAt: '2026-12-18T02:00:00Z' },
  ], new Set(['a']));
  assert.deepEqual(out.map((r) => [r.name, r.views, r.approved]), [['Bo', 1, false], ['Ann', 2, true]]);
  assert.throws(() => summarizeAddressViews([{ viewer: 'c', viewed_at: '2026-12-18T01:00:00Z' }]), /Unreadable/, 'a renamed field is an error, never "No One Has Opened The Address"');
  assert.equal(summarizeAddressViews([{ viewer: 'a', viewedAt: '2026-12-18T01:00:00Z' }])[0].approved, null, 'unknown membership marks nobody');
});

test('only the desk host sees it, through hg_address_view_log', () => {
  const desk = readFileSync(new URL('../src/components/home-games/GameDesk.jsx', import.meta.url), 'utf8');
  assert.match(desk, /\{canManage&&<AddressViews gameId=\{gameId\} groupId=\{groupId\}\/>\}/);
});

test('the desk asks who is an approved member, and an unreadable log is an error', async () => {
  const db = (data, members) => ({ rpc: async () => ({ data, error: null }), from: () => { const q = { select: () => q, eq: () => q, in: async () => members }; return q; } });
  const rows = [{ viewer: 'a', name: 'Ann', viewedAt: '2026-12-18T01:00:00Z' }, { viewer: 'b', name: 'Bo', viewedAt: '2026-12-18T02:00:00Z' }];
  assert.deepEqual((await readAddressViews(db(rows, { data: [{ user_id: 'a' }], error: null }), { game: 'g', group: 'x' })).map((r) => [r.name, r.approved]), [['Bo', false], ['Ann', true]]);
  assert.deepEqual((await readAddressViews(db(rows, { data: null, error: {} }), { game: 'g', group: 'x' })).map((r) => r.approved), [null, null], 'a failed member read accuses nobody');
  await assert.rejects(readAddressViews(db({ rows: [] }), { game: 'g' }));
});
