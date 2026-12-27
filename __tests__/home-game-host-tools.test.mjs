// Flag underage, transfer group, roster export, my data (2026-12-18).
import assert from 'node:assert/strict';
import { readManageConsole } from './helpers/home-game-manage-source.mjs';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { csvCell, exportRoster, fileName, flagUnderage, myDataExport, rowsToCsv, transferCandidates, transferGroup } from '../src/lib/home-games/hostTools.mjs';

const db = (data = null) => { const calls = []; return { calls, rpc: async (n, a) => { calls.push([n, a]); return { data, error: null }; } }; };

test('each tool calls its RPC with the contract parameters', async () => {
  let d = db(); await flagUnderage(d, { group: 'g', user: 'u', note: ' looked young ' });
  assert.deepEqual(d.calls[0], ['hg_flag_underage', { p_group: 'g', p_user: 'u', p_note: 'looked young' }]);
  d = db(); await transferGroup(d, { group: 'g', to: 'u2' });
  assert.deepEqual(d.calls[0], ['hg_transfer_group', { p_group: 'g', p_to_user: 'u2' }]);
  d = db({ members: [{ name: 'Ann', games: 3 }] }); assert.equal(await exportRoster(d, 'g'), 'name,games\r\nAnn,3\r\n');
  assert.deepEqual(d.calls[0], ['hg_host_roster_export', { p_group: 'g' }]);
  await assert.rejects(exportRoster(db({ people: [] }), 'g'), /Unreadable/, 'an unknown shape is never an empty file');
  // 2026-12-22: the download also carries the player's saved searches, read
  // through their own function. A list this cannot read is an error.
  const answers = { hg_my_data_export: { groups: [] }, hg_my_saved_searches: { searches: [{ id: 's1', name: 'Friday Nearby',
    value: { search: '', sortBy: 'default', filters: { radius: 25 }, prefs: {} }, seen: ['x'], alerts: true, hasLocation: true, alertedAt: null }] } };
  d = { calls: [], rpc: async (n, a) => { d.calls.push([n, a]); return { data: answers[n], error: null }; } };
  const exported = JSON.parse(await myDataExport(d));
  assert.deepEqual(exported.groups, []);
  assert.deepEqual(exported.savedSearches, [{ name: 'Friday Nearby', search: answers.hg_my_saved_searches.searches[0].value,
    alerts: true, approximateLocationStored: true, lastAlertAt: null }]);
  assert.deepEqual(d.calls, [['hg_my_data_export', undefined], ['hg_my_saved_searches', undefined]]);
  await assert.rejects(myDataExport(db({ groups: [] })), /Unreadable Saved Searches/, 'the export never silently leaves the searches out');
});

test('a spreadsheet never runs a cell as a formula', () => {
  for (const evil of ['=HYPERLINK("x")', '+1', '-2', '@SUM(A1)']) assert.ok(csvCell(evil).replace(/^"/, '').startsWith("'"), evil);
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(rowsToCsv([]), '');
});

test('only approved co-hosts can receive a group, never the owner', () => {
  const members = [
    { user_id: 'o', role: 'owner', status: 'approved' },
    { user_id: 'c', role: 'admin', status: 'approved' },
    { user_id: 'p', role: 'admin', status: 'pending' },
    { user_id: 'h', role: 'member', can_host: true, status: 'approved' },
    { user_id: 'b', role: 'admin', status: 'approved', banned_at: '2026-01-01' },
    { user_id: 'm', role: 'member', status: 'approved' },
  ];
  assert.deepEqual(transferCandidates(members, 'o').map((m) => m.user_id), ['c', 'h']);
});

test('files get a safe dated name', () => {
  assert.equal(fileName('Friday Night Game!', 'csv', new Date('2026-12-18T00:00:00Z')), 'friday-night-game-2026-12-18.csv');
});

test('the tools are wired where hosts and players find them', () => {
  const manage = readManageConsole();
  assert.match(manage, /<ExportRoster groupId=\{id\}/);
  assert.match(manage, /\{isGroupOwner && <div id="transfer-group"><TransferGroup /);
  assert.match(manage, /flagGroupId=\{isGroupStaff \? id : undefined\}/);
  assert.match(manage, /!isPending && !isHost && flagGroupId && member\.user_id && <FlagUnderage/);
  assert.match(readFileSync(new URL('../pages/hub/my-poker-nights.js', import.meta.url), 'utf8'), /<MyHomeGamesData\/>/);
});
