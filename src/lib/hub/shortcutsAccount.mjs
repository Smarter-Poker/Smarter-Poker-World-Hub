// The pins on this device and the pins on the account, brought together. Each
// step runs in its turn, so two tabs never both start from the old answer.
import { readHubPreferences, saveHubPreferences } from './preferencesSync.mjs';
import { accountCopy, cleanShortcuts, mergeShortcuts, readAccountChoices, readShortcuts, sameChoices, writeShortcuts } from './shortcuts.mjs';

/** Save what this device changed on top of what the account holds now. */
export function saveToAccount(db, userId, storage) {
  let sent;
  let held;
  return saveHubPreferences(db, userId, current => {
    sent = readShortcuts(userId, storage);
    held = accountCopy(mergeShortcuts(readAccountChoices(userId, storage), sent, cleanShortcuts(current.shortcuts)));
    return { shortcuts: held };
  }, () => {
    // Anything chosen while this was saving is kept, and is saved in its own turn.
    writeShortcuts(userId, mergeShortcuts(sent, readShortcuts(userId, storage), held), storage, held);
  });
}

/** Bring the account's choices to this device, and send any it never received. */
export async function syncFromAccount(db, userId, isLive = () => true, storage) {
  const unsent = await readHubPreferences(db, userId, saved => {
    if (!isLive()) return false;
    const account = cleanShortcuts(saved.shortcuts);
    const device = readShortcuts(userId, storage);
    // A device from before this was recorded follows an account that has choices.
    const base = readAccountChoices(userId, storage) ?? (saved.shortcuts ? device : null);
    const merged = mergeShortcuts(base, device, account);
    writeShortcuts(userId, merged, storage, account);
    return !sameChoices(merged, account);
  });
  if (unsent) await saveToAccount(db, userId, storage);
}

/** Make one choice: here at once, then on the account. `kept` is what stayed. */
export async function changeShortcuts(db, userId, edit, storage) {
  const before = readShortcuts(userId, storage);
  // Until the account has answered, what is here now is what a change is measured from.
  const next = writeShortcuts(userId, edit(before), storage, readAccountChoices(userId, storage) ?? before);
  const result = await saveToAccount(db, userId, storage);
  return { ...result, before, next, kept: readShortcuts(userId, storage) };
}
