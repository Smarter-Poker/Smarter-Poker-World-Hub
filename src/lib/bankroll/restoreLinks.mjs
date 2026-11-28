// RESTORE PUTS BACK WHAT WAS ATTACHED (2026-11-28)
//
// Recently Deleted restores a ledger entry from its bankroll_ledger_changes
// DELETE row. Two things were attached to that entry and did not come back:
//
//  - receipts. deleteLedgerEntry sends each receipt filed to the entry back to
//    Receipts Waiting and records the entry on it (released_from_entry_id).
//    Restore files a receipt back when it is still waiting. One the player has
//    since filed somewhere else is left there, and the result says so.
//  - staking links. staking_sessions rows cascade away with their entry; the
//    trigger behind staking_session_changes keeps each one, stamped with the
//    same changed_at as the ledger DELETE row (one transaction, one now()).
//    Restore re-inserts the links of THAT delete, if the deal still exists and
//    the entry is still a poker session (STAKEABLE_CATEGORIES), then the deal
//    is replayed in played order so makeup and splits are right again.
//
// Everything is idempotent: a receipt is only re-filed while it is unassigned
// and still names this entry, and a staking link that is already there is
// refused by the primary key / UNIQUE(arrangement_id, ledger_entry_id) (23505)
// and counted as already linked. Restore twice never double-links.
//
// The decisions are pure (planReceiptRelinks, planStakingRelinks,
// sameInstant); restoreEntryLinks does the reads and writes through the
// client it is given, so node:test runs it against a fake.

import { rowsOf } from './leakMath.mjs';
import { isStakeableEntry } from './stakingMath.mjs';

/**
 * True when two Postgres timestamptz strings name the same microsecond.
 * Both come from PostgREST's own formatting, but a JS Date keeps only
 * milliseconds, so the fraction is compared as text.
 */
export function sameInstant(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  const canon = (value) => {
    const ms = Date.parse(value);
    if (!Number.isFinite(ms)) return null;
    const frac = (String(value).match(/T[\d:]+\.(\d+)/) || [])[1] || '';
    return `${Math.floor(ms / 1000)}.${frac.padEnd(6, '0').slice(0, 6)}`;
  };
  const x = canon(a);
  return x !== null && x === canon(b);
}

/**
 * Receipts released from this entry, sorted into what Restore does:
 *  relink        still waiting: file it back to the entry
 *  alreadyLinked already filed to this entry (a previous restore)
 *  elsewhere     filed somewhere else since: left there
 */
export function planReceiptRelinks(receipts, entryId) {
  const plan = { relink: [], alreadyLinked: [], elsewhere: [] };
  for (const r of Array.isArray(receipts) ? receipts : []) {
    if (!r || !r.id) continue;
    if (r.status === 'unassigned') plan.relink.push(r);
    else if (r.assigned_kind === 'ledger_entry' && r.assigned_id === entryId) plan.alreadyLinked.push(r);
    else plan.elsewhere.push(r);
  }
  return plan;
}

/** The staking_sessions row a history row's old_row puts back. */
export function stakingSessionInsert(oldRow) {
  const row = {
    id: oldRow.id,
    arrangement_id: oldRow.arrangement_id,
    ledger_entry_id: oldRow.ledger_entry_id,
    gross_result: oldRow.gross_result,
    player_share: oldRow.player_share,
    backer_share: oldRow.backer_share,
    makeup_before: oldRow.makeup_before ?? null,
    makeup_after: oldRow.makeup_after ?? null,
  };
  if (oldRow.created_at) row.created_at = oldRow.created_at;
  return row;
}

/**
 * Which deal links of THIS delete come back. `changes` are
 * staking_session_changes rows for the entry; only those stamped with the
 * delete's changed_at belong to it (an entry deleted, restored and deleted
 * again has two sets). One link per deal.
 *  insert   [{ arrangementId, row }]
 *  skipped  [{ arrangementId, reason: 'deal_deleted' | 'not_poker' }]
 */
export function planStakingRelinks(changes, { entry, deletedAt, dealIds }) {
  const plan = { insert: [], skipped: [] };
  const deals = dealIds instanceof Set ? dealIds : new Set(dealIds || []);
  const seen = new Set();
  const mine = (Array.isArray(changes) ? changes : [])
    .filter((c) => c && c.old_row && c.ledger_entry_id === entry?.id && sameInstant(c.changed_at, deletedAt))
    .sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
  for (const change of mine) {
    const arrangementId = change.arrangement_id || change.old_row.arrangement_id;
    if (!arrangementId || seen.has(arrangementId)) continue;
    seen.add(arrangementId);
    if (!deals.has(arrangementId)) plan.skipped.push({ arrangementId, reason: 'deal_deleted' });
    else if (!isStakeableEntry(entry)) plan.skipped.push({ arrangementId, reason: 'not_poker' });
    else plan.insert.push({ arrangementId, row: stakingSessionInsert(change.old_row) });
  }
  return plan;
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** What the player is told after a restore, in popup case. */
export function restoreLinksSummary(result) {
  if (!result) return { done: [], notRestored: [] };
  const done = [];
  const notRestored = [];
  const filed = (result.receiptsRelinked || 0) + (result.receiptsAlreadyLinked || 0);
  if (filed > 0) done.push(`${plural(filed, 'Receipt', 'Receipts')} Filed Back To It`);
  const linked = (result.dealsRelinked || 0) + (result.dealsAlreadyLinked || 0);
  if (linked > 0) done.push(`Linked Again To ${plural(linked, 'Staking Deal', 'Staking Deals')}`);
  if (result.receiptsElsewhere > 0) {
    notRestored.push(`${plural(result.receiptsElsewhere, 'Receipt Was', 'Receipts Were')} Already Filed Somewhere Else And Left There`);
  }
  if (result.dealsDeleted > 0) {
    notRestored.push(`${plural(result.dealsDeleted, 'Staking Link Was', 'Staking Links Were')} Not Restored Because The Deal Was Deleted`);
  }
  if (result.dealsNotPoker > 0) {
    notRestored.push(`${plural(result.dealsNotPoker, 'Staking Link Was', 'Staking Links Were')} Not Restored Because Only Poker Sessions Can Be Staked`);
  }
  for (const failure of result.failures || []) notRestored.push(failure);
  return { done, notRestored };
}

/** The popup after a restore: what came back with it, and what did not and why. */
export function restoredMessage(links) {
  const { done, notRestored } = restoreLinksSummary(links);
  const head = done.length ? `Entry Restored. ${done.join('. ')}.` : 'Entry Restored.';
  return { text: notRestored.length ? `${head} ${notRestored.join('. ')}.` : head, warn: notRestored.length > 0 };
}

const ID_BATCH = 100;

/**
 * Put back the receipts and deal links of one restored entry.
 * `deleteRow` is the bankroll_ledger_changes DELETE row (entry_id, changed_at,
 * old_row). `replayDeal(arrangement)` reloads a deal so its stored splits and
 * makeup are replayed in played order (loadStakingDeal); it is injected so
 * this module does not import the browser client.
 * Never throws: a step that fails is reported in `failures`, and the entry
 * stays restored either way.
 */
export async function restoreEntryLinks(client, userId, deleteRow, { replayDeal = null, now = new Date() } = {}) {
  const entry = deleteRow?.old_row || null;
  const entryId = deleteRow?.entry_id || entry?.id || null;
  const result = {
    receiptsRelinked: 0, receiptsAlreadyLinked: 0, receiptsElsewhere: 0,
    dealsRelinked: 0, dealsAlreadyLinked: 0, dealsDeleted: 0, dealsNotPoker: 0,
    failures: [],
  };
  if (!client || !userId || !entryId || !entry) return result;

  // Receipts
  try {
    const receipts = rowsOf(await client
      .from('bankroll_receipts')
      .select('id, status, assigned_kind, assigned_id')
      .eq('user_id', userId)
      .eq('released_from_entry_id', entryId), 'receipts');
    const plan = planReceiptRelinks(receipts, entryId);
    result.receiptsAlreadyLinked = plan.alreadyLinked.length;
    result.receiptsElsewhere = plan.elsewhere.length;
    for (let i = 0; i < plan.relink.length; i += ID_BATCH) {
      const ids = plan.relink.slice(i, i + ID_BATCH).map((r) => r.id);
      // Guarded on status and the release, so a receipt filed elsewhere a
      // moment ago, or re-filed by a second restore, is not touched again.
      const { data, error } = await client
        .from('bankroll_receipts')
        .update({
          status: 'assigned',
          assigned_kind: 'ledger_entry',
          assigned_id: entryId,
          assigned_at: new Date(now).toISOString(),
          released_from_entry_id: null,
          released_at: null,
        })
        .eq('user_id', userId)
        .eq('status', 'unassigned')
        .eq('released_from_entry_id', entryId)
        // in-list: one ID_BATCH slice of this entry's released receipts
        .in('id', ids)
        .select('id');
      if (error) throw error;
      result.receiptsRelinked += Array.isArray(data) ? data.length : 0;
    }
    // A receipt that was already re-filed and still names the entry (an
    // older client) is tidied so it is not offered again.
    if (plan.alreadyLinked.length > 0) {
      await client
        .from('bankroll_receipts')
        .update({ released_from_entry_id: null, released_at: null })
        .eq('user_id', userId)
        .eq('assigned_id', entryId)
        .eq('released_from_entry_id', entryId);
    }
  } catch (error) {
    result.failures.push(`Receipts Could Not Be Filed Back (${error?.message || error}). They Are In Receipts Waiting`);
  }

  // Staking links
  try {
    const changes = rowsOf(await client
      .from('staking_session_changes')
      .select('id, arrangement_id, ledger_entry_id, changed_at, old_row')
      .eq('user_id', userId)
      .eq('ledger_entry_id', entryId), 'staking history');
    const arrangementIds = [...new Set(changes.map((c) => c.arrangement_id).filter(Boolean))];
    const deals = new Map();
    for (let i = 0; i < arrangementIds.length; i += ID_BATCH) {
      const rows = rowsOf(await client
        .from('staking_arrangements')
        .select('*')
        .eq('user_id', userId)
        .in('id', arrangementIds.slice(i, i + ID_BATCH)), 'staking deals');
      for (const row of rows) deals.set(row.id, row);
    }
    const plan = planStakingRelinks(changes, { entry, deletedAt: deleteRow.changed_at, dealIds: new Set(deals.keys()) });
    for (const skip of plan.skipped) {
      if (skip.reason === 'deal_deleted') result.dealsDeleted += 1;
      else result.dealsNotPoker += 1;
    }
    const touched = [];
    for (const { arrangementId, row } of plan.insert) {
      const { error } = await client.from('staking_sessions').insert(row);
      if (error && error.code === '23505') { result.dealsAlreadyLinked += 1; touched.push(arrangementId); continue; }
      if (error) {
        result.failures.push(`A Staking Link Could Not Be Restored (${error.message || error}). Link It Again From The Staking Tracker`);
        continue;
      }
      result.dealsRelinked += 1;
      touched.push(arrangementId);
    }
    if (typeof replayDeal === 'function') {
      for (const id of touched) {
        try {
          await replayDeal(deals.get(id));
        } catch (error) {
          result.failures.push(`A Staking Deal Could Not Be Recalculated (${error?.message || error}). Open The Staking Tracker To Recalculate It`);
        }
      }
    }
  } catch (error) {
    result.failures.push(`Staking Links Could Not Be Restored (${error?.message || error}). Link It Again From The Staking Tracker`);
  }

  return result;
}
