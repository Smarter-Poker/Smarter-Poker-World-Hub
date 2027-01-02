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

const HOME = 3 * 60 * 60 * 1000; // long enough to have played
const FORGOTTEN = 48 * 60 * 60 * 1000;

const box = (store) => { try { return store ?? window.localStorage; } catch { return null; } };

/** The player tapped Directions or a ride. `picked` when it was our own "Where To Play" answer. */
export function rememberHeading(room, now = Date.now(), store, picked = false) {
  if (!/^[1-9]\d{0,11}$/.test(String(room?.id ?? ''))) return;
  try { box(store)?.setItem(KEY, JSON.stringify({ id: String(room.id), name: String(room.name || '').slice(0, 80), at: now, ...(picked && { picked: true }) })); } catch { /* a full or private store asks nothing */ }
}

/** { id, name } when it is time to ask, else null. */
export function roomToAskAbout(now = Date.now(), store) {
  try {
    const trip = JSON.parse(box(store)?.getItem(KEY) || 'null');
    const age = now - Number(trip?.at);
    return trip?.id && trip.name && !trip.told && age >= SOON && age <= LATE ? { id: trip.id, name: trip.name } : null;
  } catch { return null; }
}

/** The day after: the room a player went to, so the session can be logged while it is fresh. */
export function roomToLog(now = Date.now(), store) {
  try {
    const trip = JSON.parse(box(store)?.getItem(KEY) || 'null');
    const age = now - Number(trip?.at);
    const played = trip?.told ? age >= HOME : age > LATE;
    return trip?.id && trip.name && played && age <= FORGOTTEN ? { id: trip.id, name: trip.name } : null;
  } catch { return null; }
}

/** Was our pick right? Asked until answered, the next day too, and never for a room the player found alone. */
export function pickToCheck(now = Date.now(), store) {
  try {
    const trip = JSON.parse(box(store)?.getItem(KEY) || 'null');
    const age = now - Number(trip?.at);
    return trip?.id && trip.name && trip.picked === true && age >= SOON && age <= FORGOTTEN ? { id: trip.id, name: trip.name } : null;
  } catch { return null; }
}
export function pickChecked(store) {
  try {
    const trip = JSON.parse(box(store)?.getItem(KEY) || 'null');
    if (trip?.id) box(store)?.setItem(KEY, JSON.stringify({ ...trip, picked: 'answered' }));
  } catch { /* nothing to remember */ }
}

/** The tables were reported: that question is over, the session is still to come. */
export function tablesTold(now = Date.now(), store) {
  try {
    const trip = JSON.parse(box(store)?.getItem(KEY) || 'null');
    if (trip?.id) box(store)?.setItem(KEY, JSON.stringify({ ...trip, told: now }));
  } catch { /* nothing to remember */ }
}

/** Answered, or not there. */
export function forgetHeading(store) {
  try { box(store)?.removeItem(KEY); } catch { /* nothing to forget */ }
}
