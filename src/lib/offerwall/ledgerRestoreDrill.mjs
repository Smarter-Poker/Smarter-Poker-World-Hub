/**
 * Backup and restore drill for the Diamond ledger and offer history.
 * Operates on copies only. A restore writes into an empty copy and refuses
 * to insert a row that is already present, so a Diamond cannot double.
 */

export function ledgerRowKey(row) {
  return `${String(row?.provider || '').trim().toLowerCase()}|${String(row?.transaction_id || '')}|${String(row?.kind || '')}`;
}

export function activityRowKey(row) {
  return String(row?.id || `${row?.user_id}|${row?.provider}|${row?.offer_id}|${row?.event}|${row?.created_at}`);
}

export function offerRowKey(row) {
  return String(row?.id || `${row?.provider}:${row?.offer_id}`);
}

export function diamondTotalsByUser(ledgerRows) {
  const totals = new Map();
  for (const row of Array.isArray(ledgerRows) ? ledgerRows : []) {
    const userId = String(row?.user_id || '');
    if (!userId) continue;
    const diamonds = Math.trunc(Number(row?.diamonds) || 0);
    totals.set(userId, (totals.get(userId) || 0) + diamonds);
  }
  return totals;
}

export function snapshotOwnerTables({ ledgerRows = [], activityRows = [], offerRows = [] } = {}) {
  return {
    ledgerRows: (Array.isArray(ledgerRows) ? ledgerRows : []).map((row) => ({ ...row })),
    activityRows: (Array.isArray(activityRows) ? activityRows : []).map((row) => ({ ...row })),
    offerRows: (Array.isArray(offerRows) ? offerRows : []).map((row) => ({ ...row })),
  };
}

function restoreUnique(backupRows, existingRows, keyFn) {
  const existing = new Set((Array.isArray(existingRows) ? existingRows : []).map(keyFn));
  const restored = [...(Array.isArray(existingRows) ? existingRows : [])];
  let inserted = 0;
  let skipped = 0;
  for (const row of Array.isArray(backupRows) ? backupRows : []) {
    const key = keyFn(row);
    if (existing.has(key)) {
      skipped += 1;
      continue;
    }
    existing.add(key);
    restored.push({ ...row });
    inserted += 1;
  }
  return { rows: restored, inserted, skipped };
}

export function restoreOwnerTables(backup, target = { ledgerRows: [], activityRows: [], offerRows: [] }) {
  const ledger = restoreUnique(backup?.ledgerRows, target.ledgerRows, ledgerRowKey);
  const activity = restoreUnique(backup?.activityRows, target.activityRows, activityRowKey);
  const offers = restoreUnique(backup?.offerRows, target.offerRows, offerRowKey);
  return {
    ledgerRows: ledger.rows,
    activityRows: activity.rows,
    offerRows: offers.rows,
    inserted: { ledger: ledger.inserted, activity: activity.inserted, offers: offers.inserted },
    skipped: { ledger: ledger.skipped, activity: activity.skipped, offers: offers.skipped },
  };
}

export function compareDiamondRestore(beforeLedger, afterLedger) {
  const before = diamondTotalsByUser(beforeLedger);
  const after = diamondTotalsByUser(afterLedger);
  const users = new Set([...before.keys(), ...after.keys()]);
  const mismatches = [];
  for (const userId of users) {
    const a = before.get(userId) || 0;
    const b = after.get(userId) || 0;
    if (a !== b) mismatches.push({ userId, before: a, after: b });
  }
  const beforeKeys = new Set((beforeLedger || []).map(ledgerRowKey));
  const afterKeys = new Set((afterLedger || []).map(ledgerRowKey));
  return {
    lostDiamonds: mismatches.some((row) => row.after < row.before),
    doubledDiamonds: mismatches.some((row) => row.after > row.before),
    lostRows: [...beforeKeys].filter((key) => !afterKeys.has(key)),
    extraRows: [...afterKeys].filter((key) => !beforeKeys.has(key)),
    mismatches,
    ok: mismatches.length === 0 && beforeKeys.size === afterKeys.size
      && [...beforeKeys].every((key) => afterKeys.has(key)),
  };
}

export function runLedgerRestoreDrill({ ledgerRows, activityRows, offerRows }) {
  const backup = snapshotOwnerTables({ ledgerRows, activityRows, offerRows });
  const emptied = { ledgerRows: [], activityRows: [], offerRows: [] };
  const restored = restoreOwnerTables(backup, emptied);
  const replay = restoreOwnerTables(backup, restored);
  const diamonds = compareDiamondRestore(ledgerRows, restored.ledgerRows);
  const doubledOnReplay = compareDiamondRestore(restored.ledgerRows, replay.ledgerRows);
  return {
    backup,
    restored,
    replay,
    diamonds,
    replayDidNotDouble: doubledOnReplay.ok && replay.inserted.ledger === 0,
    activityPreserved: restored.activityRows.length === (activityRows || []).length,
    offersPreserved: restored.offerRows.length === (offerRows || []).length,
    ok: diamonds.ok && doubledOnReplay.ok && replay.inserted.ledger === 0
      && restored.activityRows.length === (activityRows || []).length
      && restored.offerRows.length === (offerRows || []).length,
  };
}
