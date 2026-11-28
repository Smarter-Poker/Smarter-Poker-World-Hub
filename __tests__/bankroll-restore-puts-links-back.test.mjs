// Recently Deleted -> Restore puts back what was attached to the entry
// (2026-11-28): receipts the delete sent to Receipts Waiting, and the entry's
// staking deal links, then the deal is replayed. Idempotent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import {
  planReceiptRelinks,
  planStakingRelinks,
  restoreEntryLinks,
  restoreLinksSummary,
  restoredMessage,
  sameInstant,
  stakingSessionInsert,
} from '../src/lib/bankroll/restoreLinks.mjs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

const UID = 'u1';
const ENTRY = 'e1';
const AT = '2026-11-28T10:18:05.123456+00:00';
const deleteRow = (category = 'poker_cash') => ({
  id: 7, entry_id: ENTRY, user_id: UID, op: 'DELETE', changed_at: AT,
  old_row: { id: ENTRY, user_id: UID, category, net_result: 100 },
});
const linkOld = (arrangement, extra = {}) => ({
  id: `s-${arrangement}`, arrangement_id: arrangement, ledger_entry_id: ENTRY,
  gross_result: 100, player_share: 50, backer_share: 50, makeup_before: 0, makeup_after: 0,
  created_at: '2026-11-20T00:00:00+00:00', ...extra,
});

test('sameInstant compares to the microsecond, across formats', () => {
  assert.equal(sameInstant(AT, AT), true);
  assert.equal(sameInstant('2026-11-28T10:18:05.123456+00:00', '2026-11-28T10:18:05.123456Z'), true);
  assert.equal(sameInstant('2026-11-28T04:18:05.123456-06:00', '2026-11-28T10:18:05.123456+00:00'), true);
  assert.equal(sameInstant('2026-11-28T10:18:05.123456+00:00', '2026-11-28T10:18:05.123457+00:00'), false, 'a later delete in the same millisecond is a different delete');
  assert.equal(sameInstant('2026-11-28T10:18:05.12+00:00', '2026-11-28T10:18:05.120000+00:00'), true);
  assert.equal(sameInstant(null, AT), false);
  assert.equal(sameInstant('not a date', 'not a date '), false);
});

test('receipts: waiting ones are filed back, ones filed elsewhere are left there', () => {
  const plan = planReceiptRelinks([
    { id: 'r1', status: 'unassigned', assigned_id: null },
    { id: 'r2', status: 'assigned', assigned_kind: 'ledger_entry', assigned_id: ENTRY },
    { id: 'r3', status: 'assigned', assigned_kind: 'ledger_entry', assigned_id: 'other' },
    { id: 'r4', status: 'assigned', assigned_kind: 'w2g_form', assigned_id: ENTRY },
    null,
  ], ENTRY);
  assert.deepEqual(plan.relink.map((r) => r.id), ['r1']);
  assert.deepEqual(plan.alreadyLinked.map((r) => r.id), ['r2']);
  assert.deepEqual(plan.elsewhere.map((r) => r.id), ['r3', 'r4'], 'a W-2G with the same uuid is not this entry');
});

test('staking: only the links of THIS delete come back, deal must exist, poker only', () => {
  const changes = [
    { id: 1, arrangement_id: 'dealOld', ledger_entry_id: ENTRY, changed_at: '2026-11-01T00:00:00.000001+00:00', old_row: linkOld('dealOld') },
    { id: 2, arrangement_id: 'dealA', ledger_entry_id: ENTRY, changed_at: AT, old_row: linkOld('dealA') },
    { id: 3, arrangement_id: 'dealGone', ledger_entry_id: ENTRY, changed_at: AT, old_row: linkOld('dealGone') },
    { id: 4, arrangement_id: 'dealA', ledger_entry_id: ENTRY, changed_at: AT, old_row: linkOld('dealA', { id: 'dup' }) },
    { id: 5, arrangement_id: 'dealA', ledger_entry_id: 'someone-else', changed_at: AT, old_row: linkOld('dealA') },
  ];
  const plan = planStakingRelinks(changes, { entry: deleteRow().old_row, deletedAt: AT, dealIds: ['dealA', 'dealOld'] });
  assert.deepEqual(plan.insert.map((i) => i.arrangementId), ['dealA'], 'the earlier delete (dealOld) is not this one');
  assert.equal(plan.insert[0].row.id, 'dup', 'one link per deal, the latest row');
  assert.deepEqual(plan.skipped, [{ arrangementId: 'dealGone', reason: 'deal_deleted' }]);

  const notPoker = planStakingRelinks(changes, { entry: deleteRow('slots').old_row, deletedAt: AT, dealIds: new Set(['dealA']) });
  assert.deepEqual(notPoker.insert, []);
  assert.deepEqual(notPoker.skipped.map((s) => s.reason).sort(), ['deal_deleted', 'not_poker']);
});

test('the re-inserted staking row is the original row, not a new one', () => {
  const row = stakingSessionInsert(linkOld('dealA'));
  assert.deepEqual(Object.keys(row).sort(), ['arrangement_id', 'backer_share', 'created_at', 'gross_result', 'id', 'ledger_entry_id', 'makeup_after', 'makeup_before', 'player_share']);
  assert.equal(row.id, 's-dealA');
});

// A small in-memory PostgREST stand-in.
function fakeDb(seed) {
  const tables = structuredClone(seed);
  const log = [];
  const client = {
    from(table) {
      const filters = [];
      let op = 'select';
      let payload = null;
      const rows = () => (tables[table] = tables[table] || []);
      const match = (r) => filters.every((f) => f(r));
      const chain = {
        select() { return chain; },
        update(p) { op = 'update'; payload = p; return chain; },
        insert(p) { op = 'insert'; payload = p; return chain; },
        delete() { op = 'delete'; return chain; },
        eq(c, v) { filters.push((r) => r[c] === v); return chain; },
        in(c, v) { filters.push((r) => v.includes(r[c])); return chain; },
        then(resolve, reject) {
          log.push([table, op]);
          let result;
          if (op === 'insert') {
            const dup = rows().some((r) => r.id === payload.id
              || (r.arrangement_id === payload.arrangement_id && r.ledger_entry_id === payload.ledger_entry_id));
            if (dup) result = { data: null, error: { code: '23505', message: 'duplicate key' } };
            else { rows().push({ ...payload }); result = { data: null, error: null }; }
          } else if (op === 'update') {
            const hit = rows().filter(match);
            for (const r of hit) Object.assign(r, payload);
            result = { data: hit.map((r) => ({ id: r.id })), error: null };
          } else {
            result = { data: rows().filter(match).map((r) => ({ ...r })), error: null };
          }
          return Promise.resolve(result).then(resolve, reject);
        },
      };
      return chain;
    },
  };
  return { client, tables, log };
}

const seed = () => ({
  bankroll_receipts: [
    { id: 'r1', user_id: UID, status: 'unassigned', assigned_kind: null, assigned_id: null, released_from_entry_id: ENTRY, released_at: AT },
    { id: 'r2', user_id: UID, status: 'assigned', assigned_kind: 'ledger_entry', assigned_id: 'other', released_from_entry_id: ENTRY, released_at: AT },
    { id: 'r3', user_id: 'u2', status: 'unassigned', assigned_kind: null, assigned_id: null, released_from_entry_id: ENTRY, released_at: AT },
  ],
  staking_session_changes: [
    { id: 1, user_id: UID, arrangement_id: 'dealA', ledger_entry_id: ENTRY, changed_at: AT, old_row: linkOld('dealA') },
    { id: 2, user_id: UID, arrangement_id: 'dealGone', ledger_entry_id: ENTRY, changed_at: AT, old_row: linkOld('dealGone') },
  ],
  staking_arrangements: [{ id: 'dealA', user_id: UID, split_percentage: 50 }],
  staking_sessions: [],
});

test('restore files receipts back, re-links the deal and replays it; twice changes nothing', async () => {
  const { client, tables } = fakeDb(seed());
  const replayed = [];
  const replayDeal = async (deal) => { replayed.push(deal.id); };
  const now = new Date('2026-11-28T12:00:00Z');

  const first = await restoreEntryLinks(client, UID, deleteRow(), { replayDeal, now });
  assert.deepEqual(first, {
    receiptsRelinked: 1, receiptsAlreadyLinked: 0, receiptsElsewhere: 1,
    dealsRelinked: 1, dealsAlreadyLinked: 0, dealsDeleted: 1, dealsNotPoker: 0, failures: [],
  });
  const r1 = tables.bankroll_receipts.find((r) => r.id === 'r1');
  assert.deepEqual(r1, {
    id: 'r1', user_id: UID, status: 'assigned', assigned_kind: 'ledger_entry', assigned_id: ENTRY,
    assigned_at: '2026-11-28T12:00:00.000Z', released_from_entry_id: null, released_at: null,
  });
  assert.equal(tables.bankroll_receipts.find((r) => r.id === 'r2').assigned_id, 'other', 'filed elsewhere is left there');
  assert.equal(tables.bankroll_receipts.find((r) => r.id === 'r3').status, 'unassigned', 'another player is untouched');
  assert.deepEqual(tables.staking_sessions.map((s) => [s.id, s.arrangement_id]), [['s-dealA', 'dealA']]);
  assert.deepEqual(replayed, ['dealA']);

  const second = await restoreEntryLinks(client, UID, deleteRow(), { replayDeal, now });
  assert.equal(second.receiptsRelinked, 0);
  assert.equal(second.dealsRelinked, 0);
  assert.equal(second.dealsAlreadyLinked, 1, 'the duplicate insert is refused and counted as already linked');
  assert.equal(tables.staking_sessions.length, 1, 'never double-linked');
  assert.equal(tables.bankroll_receipts.filter((r) => r.assigned_id === ENTRY).length, 1);

  const msg = restoredMessage(first);
  assert.equal(msg.warn, true);
  assert.match(msg.text, /^Entry Restored\. 1 Receipt Filed Back To It\. Linked Again To 1 Staking Deal\./);
  assert.match(msg.text, /1 Receipt Was Already Filed Somewhere Else And Left There/);
  assert.match(msg.text, /1 Staking Link Was Not Restored Because The Deal Was Deleted/);
  assert.doesNotMatch(msg.text, /—/, 'no em dashes in popups');
});

test('a not-poker entry is restored without its deal link, and says why', async () => {
  const { client, tables } = fakeDb(seed());
  const result = await restoreEntryLinks(client, UID, deleteRow('slots'), {});
  assert.equal(result.dealsNotPoker, 1);
  assert.equal(tables.staking_sessions.length, 0);
  assert.match(restoreLinksSummary(result).notRestored.join(' '), /Only Poker Sessions Can Be Staked/);
});

test('a failed read is reported, never treated as nothing to restore, and never throws', async () => {
  const client = {
    from() {
      const chain = { select: () => chain, eq: () => chain, in: () => chain, then: (res) => res({ data: null, error: { message: 'offline' } }) };
      return chain;
    },
  };
  const result = await restoreEntryLinks(client, UID, deleteRow(), {});
  assert.equal(result.failures.length, 2);
  assert.match(result.failures[0], /Receipts Could Not Be Filed Back \(Could not read the receipts: offline\)/);
  assert.equal(restoredMessage(result).warn, true);
  assert.equal(restoredMessage({ receiptsRelinked: 0 }).text, 'Entry Restored.');
});

test('the delete path records which entry released each receipt', () => {
  const sel = read('src/lib/bankroll/bankrollSelectors.ts');
  const start = sel.indexOf('export async function deleteLedgerEntry');
  const body = sel.slice(start, sel.indexOf('\n}\n', start));
  assert.match(body, /\.update\(receiptReleaseFromEntry\(entryId\)\)/);
  const gallery = read('src/lib/bankroll/receiptGallery.mjs');
  assert.match(gallery, /released_from_entry_id: entryId/);
});

test('Recently Deleted restores the links, replays through loadStakingDeal, and Delete Forever clears them', () => {
  const src = read('src/components/bankroll/RecentlyDeleted.jsx');
  assert.match(src, /await restoreEntryLinks\(client, userId, row, \{ replayDeal \}\)/);
  assert.match(src, /replayDeal: \(deal\) => loadStakingDeal\(userId, deal, \[deal\.id\]\)/);
  assert.match(src, /\.from\('staking_session_changes'\)\s*\.delete\(\)/);
  assert.match(src, /\.update\(\{ released_from_entry_id: null, released_at: null \}\)/);
  assert.doesNotMatch(src, /Is Not Linked To A Staking Deal Again/, 'the old "not restored" note is gone');
  const io = read('src/lib/bankroll/bankrollDataIo.mjs');
  assert.match(io, /key: 'staking_session_changes', table: 'staking_session_changes'/);
});

test('the schema this relies on is a migration in the repo', () => {
  const dir = new URL('../supabase/migrations/', import.meta.url);
  const files = readdirSync(dir).filter((f) => /^20261128\d{6}_bankroll_restore_puts_links_back\.sql$/.test(f));
  assert.equal(files.length, 1, 'exactly one restore-links migration');
  const sql = readFileSync(new URL(files[0], dir), 'utf8');
  assert.match(sql, /ADD COLUMN released_from_entry_id uuid/);
  assert.match(sql, /CREATE TABLE public\.staking_session_changes/);
  assert.match(sql, /IF EXISTS \(SELECT 1 FROM public\.bankroll_ledger l WHERE l\.id = OLD\.ledger_entry_id\) THEN\s*RETURN NULL;/, 'unlinks and deal deletes are not recorded');
  assert.match(sql, /REVOKE ALL ON TABLE public\.staking_session_changes FROM PUBLIC, anon, authenticated, service_role;/);
});
