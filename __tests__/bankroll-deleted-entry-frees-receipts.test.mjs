import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RECEIPT_UNASSIGN, receiptReleaseFromEntry } from '../src/lib/bankroll/receiptGallery.mjs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('deleting a ledger entry sends receipts filed to it back to Receipts Waiting', () => {
  const source = read('src/lib/bankroll/bankrollSelectors.ts');
  const start = source.indexOf('export async function deleteLedgerEntry');
  assert.ok(start >= 0, 'deleteLedgerEntry exists');
  const body = source.slice(start, source.indexOf('\n}\n', start));
  const deleteAt = body.indexOf(".delete()");
  const releaseAt = body.indexOf(".from('bankroll_receipts')");
  assert.ok(deleteAt >= 0 && releaseAt > deleteAt, 'receipts are released after the entry delete succeeds');
  // It records the entry it came from, so Recently Deleted -> Restore can file it back.
  assert.match(body.slice(releaseAt), /\.update\(receiptReleaseFromEntry\(entryId\)\)[\s\S]*\.eq\('user_id', userId\)[\s\S]*\.eq\('assigned_id', entryId\)/);
  assert.deepEqual({ ...RECEIPT_UNASSIGN }, { status: 'unassigned', assigned_kind: null, assigned_id: null, assigned_at: null });
  assert.deepEqual(receiptReleaseFromEntry('e1', new Date('2026-11-28T12:00:00Z')), {
    status: 'unassigned', assigned_kind: null, assigned_id: null, assigned_at: null,
    released_from_entry_id: 'e1', released_at: '2026-11-28T12:00:00.000Z',
  });
  assert.throws(() => receiptReleaseFromEntry(null), /needs the deleted entry id/);
});

test('the log form "new trip" link opens a view the page actually resolves', () => {
  const modal = read('src/components/bankroll/LogEntryModal.jsx');
  const views = [...modal.matchAll(/bankroll-manager\?view=([a-z-]+)/g)].map((m) => m[1]);
  assert.ok(views.includes('trips'));
  const page = read('pages/hub/bankroll-manager.js');
  for (const view of views) assert.match(page, new RegExp("id: '" + view + "'"), view + ' is a real section');
});
