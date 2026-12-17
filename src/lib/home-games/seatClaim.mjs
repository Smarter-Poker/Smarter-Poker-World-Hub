// One seat claim, from the tap to a confirmed reservation.
//
// WHY (2026-12-17). A claim whose response was lost (signal drops after the
// commit, a timeout) used to leave the player with "Could Not Confirm" and a
// manual retry that the server refused as SEAT_TAKEN, because the seat was
// already theirs. Each request also minted a fresh X-Idempotency-Key, so the
// header could never tie a retry to its first attempt.
//
// Now one tap is one intent with one key. Every attempt for that intent sends
// the same key and the same table and seat. The server
// (rpc_hg_claim_seat, migration 20261217183409) answers a repeat of a claim
// the player already holds with the same reservation id, so a retry can never
// create a second reservation. The claim stays pending until the server
// returns a reservation id; only a network failure (no HTTP answer) is retried,
// never a refusal.

export const CLAIM_URL = '/api/home-games/seats/claim';
export const CLAIM_ATTEMPTS = 2;

function defaultKey() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return 'claim_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

/** One user action. The key is minted once and shared by every attempt. */
export function claimIntent({ tableId, seatNumber, isGuest = false }, makeKey = defaultKey) {
  return Object.freeze({ tableId: String(tableId), seatNumber: Number(seatNumber), isGuest: isGuest === true, key: String(makeKey()) });
}

/** The exact request for an attempt. Identical for every attempt of one intent. */
export function claimRequest(intent) {
  return {
    url: CLAIM_URL,
    method: 'POST',
    key: intent.key,
    body: JSON.stringify({ tableId: intent.tableId, seatNumber: intent.seatNumber, isGuest: intent.isGuest }),
  };
}

const TAKEN = new Set(['SEAT_TAKEN', 'SEAT_ALREADY_TAKEN', 'SEAT_OFFER_REQUIRED']);

/**
 * Maps one attempt to a state. 'confirmed' needs a reservation id from the
 * server; an HTTP refusal is final; anything without an HTTP answer is still
 * 'pending' (the claim may or may not have committed).
 */
export function claimOutcome(result) {
  if (result && result.ok === true && result.reservationId) return { state: 'confirmed', reservationId: result.reservationId };
  if (result && Number.isInteger(result.status) && result.status > 0) {
    return { state: TAKEN.has(result.code) ? 'taken' : 'refused', code: result.code || null, status: result.status, message: result.message || null };
  }
  return { state: 'pending' };
}

/**
 * Sends one intent. `send(request)` resolves the parsed body of a 2xx answer
 * or rejects; a rejection carrying an HTTP `status` is a refusal, any other
 * rejection is a network failure and is retried with the SAME request.
 */
export async function sendClaim(intent, send, { attempts = CLAIM_ATTEMPTS, onState = () => {} } = {}) {
  let outcome = { state: 'pending' };
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    onState({ state: 'pending', attempt });
    try {
      const body = await send(claimRequest(intent));
      outcome = claimOutcome({ ok: body?.success === true, reservationId: body?.reservationId });
      if (outcome.state === 'pending') outcome = { state: 'pending' };
    } catch (error) {
      outcome = claimOutcome({ status: error?.status, code: error?.code, message: error?.message });
    }
    if (outcome.state !== 'pending') break;
  }
  onState(outcome);
  return outcome;
}

export const CLAIM_LABELS = Object.freeze({
  pending: 'Pending',
  confirmed: 'Seat Locked Up',
  taken: 'That Seat Was Taken',
  refused: 'Seat Not Available',
});
