/**
 * The player's hold screen is the ledger, not a guess.
 *
 * A reward of 5,000 Diamonds or more is written as held with a release date.
 * Pending and reversed rows stay on the same list so the player can see what
 * is waiting, what is held, and what the partner took back.
 */

import { cleanMicroTaskTitle } from './ratings.mjs';

const HOLD_SCREEN_STATUSES = new Set(['held', 'pending', 'reversed', 'already_reversed']);

function offerIdOf(row) {
  const payload = row?.raw_payload && typeof row.raw_payload === 'object' ? row.raw_payload : {};
  return String(
    payload.offer_id || payload.offerId || payload.of_id || payload.oid || row?.offer_id || '',
  ).trim();
}

function titleOf(row, catalogByKey) {
  const payload = row?.raw_payload && typeof row.raw_payload === 'object' ? row.raw_payload : {};
  const provider = String(row?.provider || '').trim().toLowerCase();
  const offerId = offerIdOf(row);
  const catalog = catalogByKey.get(`${provider}:${offerId}`) || null;
  return cleanMicroTaskTitle(
    catalog?.title || payload.offerName || payload.of_name || payload.o_name || `${provider} Offer`,
  );
}

/**
 * @param {object[]} ledgerRows player's offerwall_ledger rows
 * @param {object[]} catalogRows micro_task_offers rows, for titles
 * @returns {object[]}
 */
export function holdRowsFromLedger(ledgerRows, catalogRows = []) {
  const catalogByKey = new Map();
  for (const row of Array.isArray(catalogRows) ? catalogRows : []) {
    const provider = String(row?.provider || '').trim().toLowerCase();
    const offerId = String(row?.offer_id || '').trim();
    if (provider && offerId) catalogByKey.set(`${provider}:${offerId}`, row);
  }

  const holds = [];
  for (const row of Array.isArray(ledgerRows) ? ledgerRows : []) {
    const status = String(row?.status || '').trim().toLowerCase();
    if (!HOLD_SCREEN_STATUSES.has(status)) continue;
    const diamonds = Math.max(0, Math.floor(Number(row?.diamonds) || 0));
    const provider = String(row?.provider || '').trim().toLowerCase();
    const offerId = offerIdOf(row);
    const reversed = status === 'reversed' || status === 'already_reversed';
    holds.push({
      id: `${provider}:${row?.transaction_id || offerId || holds.length}`,
      provider,
      offerId,
      title: titleOf(row, catalogByKey),
      diamonds,
      status: reversed ? 'reversed' : status,
      releaseAt: status === 'held' ? (row?.release_at || null) : null,
      createdAt: row?.created_at || '',
      transactionId: String(row?.transaction_id || ''),
    });
  }

  holds.sort((a, b) => {
    const rank = (status) => (status === 'held' ? 0 : status === 'pending' ? 1 : 2);
    const byStatus = rank(a.status) - rank(b.status);
    if (byStatus) return byStatus;
    return (Date.parse(a.releaseAt || a.createdAt || '') || 0) - (Date.parse(b.releaseAt || b.createdAt || '') || 0);
  });
  return holds;
}

export function holdStatusWords(row) {
  if (row?.status === 'held') {
    return row.releaseAt ? 'On Hold' : 'On Hold';
  }
  if (row?.status === 'pending') return 'Pending';
  if (row?.status === 'reversed') return 'Reversed';
  return '';
}
