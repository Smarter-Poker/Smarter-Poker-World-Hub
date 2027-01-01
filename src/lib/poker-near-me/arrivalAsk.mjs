/**
 * Who to ask how many tables are running: a player who opened directions to a room a while
 * ago, or has just checked in. Nobody had ever reported tables when this was built
 * (2027-01-01); the button was there, but only somebody already looking for it would find it.
 *
 * Kept on the phone only, one room at a time, and never asked twice for the same trip.
 */
const KEY = 'pnm_heading_to';
const SOON = 20 * 60 * 1000; // still driving
const LATE = 6 * 60 * 60 * 1000; // gone home

const box = (store) => { try { return store ?? window.localStorage; } catch { return null; } };

/** The player tapped Directions or a ride. */
export function rememberHeading(room, now = Date.now(), store) {
  if (!/^[1-9]\d{0,11}$/.test(String(room?.id ?? ''))) return;
  try { box(store)?.setItem(KEY, JSON.stringify({ id: String(room.id), name: String(room.name || '').slice(0, 80), at: now })); } catch { /* a full or private store asks nothing */ }
}

/** { id, name } when it is time to ask, else null. */
export function roomToAskAbout(now = Date.now(), store) {
  try {
    const trip = JSON.parse(box(store)?.getItem(KEY) || 'null');
    const age = now - Number(trip?.at);
    return trip?.id && trip.name && age >= SOON && age <= LATE ? { id: trip.id, name: trip.name } : null;
  } catch { return null; }
}

/** Answered, or not there. */
export function forgetHeading(store) {
  try { box(store)?.removeItem(KEY); } catch { /* nothing to forget */ }
}
