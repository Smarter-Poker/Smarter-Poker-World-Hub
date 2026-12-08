// Keep a receipt usable in this tab when a browser denies persistent storage.
// The WeakMap also isolates separate windows and server-side rendering.
const transient = new WeakMap();
const prefix = 'sp_academy_guest_topic_receipt_v1:';
export const latestGuestCompletion = 'latest-completed';

export function readGuestItem(key) {
  if (typeof window === 'undefined') return null;
  const pending = transient.get(window);
  if (pending?.has(key)) return pending.get(key);
  try { return window.localStorage.getItem(key); } catch { return null; }
}

export function writeGuestItem(key, value) {
  if (typeof window === 'undefined') return;
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
    transient.get(window)?.delete(key);
  } catch {
    if (!transient.has(window)) transient.set(window, new Map());
    transient.get(window).set(key, value);
  }
}

export function readGuestReceipt(id) {
  try {
    const receipt = JSON.parse(readGuestItem(prefix + id));
    return typeof receipt?.guestProof === 'string' && receipt.guestProof.length &&
      Number.isSafeInteger(receipt.readerPage) && receipt.readerPage >= 1 ? receipt : null;
  } catch { return null; }
}

export function saveGuestReceipt(lessonId, lessonNumber, response) {
  const previous = readGuestReceipt(lessonId);
  if (previous && (previous.readerPage > response.readerPage || (previous.completed && !response.completed))) return previous;
  const receipt = { lessonId, lessonNumber, readerPage: response.readerPage, guestProof: response.guestProof, completed: response.completed === true };
  const serialized = JSON.stringify(receipt);
  writeGuestItem(prefix + lessonId, serialized);
  if (receipt.completed && lessonNumber >= (readGuestReceipt(latestGuestCompletion)?.lessonNumber || 0)) {
    writeGuestItem(prefix + latestGuestCompletion, serialized);
  }
  return receipt;
}

export function forgetGuestReceipt(id, expectedProof) {
  if (!expectedProof || readGuestReceipt(id)?.guestProof === expectedProof) writeGuestItem(prefix + id, null);
}
