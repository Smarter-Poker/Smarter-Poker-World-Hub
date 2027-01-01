// The seat routes' database error mapper, pure so tests can import it
// (rpcBridge.js re-exports it). After the named outcomes, any other raised
// UPPER_CODE is a refusal with words (dbRefusal.mjs), never a 500.
import { mapRefusal } from './dbRefusal.mjs';

export function mapRpcError(err) {
  const code = err?.code || '';
  const raw  = (err?.message || err?.details || 'Internal Error').toString();
  const errName = raw.trim().split(/\s+/)[0] || raw;

  if (code === '23505') {
    return { status: 409, error: 'SEAT_ALREADY_TAKEN', message: 'That Seat Was Just Claimed By Someone Else.' };
  }
  if (code === '23514') {
    return { status: 400, error: 'VALIDATION_FAILED', message: raw };
  }

  switch (errName) {
    case 'AUTH_REQUIRED': return { status: 401, error: errName, message: 'Sign In To Continue.' };
    case 'UNAUTHORIZED': return { status: 401, error: errName, message: 'Sign In Again To Request A Seat.' };
    case 'MISSING_PARAMS': return { status: 400, error: errName, message: 'The Home Game And Event Are Required.' };

    // ── Seat-race and eligibility errors (audit 2026-08-14) ──────────────
    // The hardened claim/change/start RPCs raise these as P0001 domain
    // errors — including converting 23505 unique_violations into
    // 'SEAT_TAKEN' internally, which made the 23505 branch above dead for
    // claims. None of these were mapped, so every lost seat race surfaced
    // as HTTP 500 "Something went wrong." instead of the truth. These are
    // ordinary user-facing outcomes, not server faults; every one gets a
    // human sentence because toast.error(e.message) renders it verbatim.
    case 'SEAT_OFFER_REQUIRED':
      return { status: 409, error: errName, message: 'This Seat Is Held For The Waiting List. Accept Your Offer From The Game Lineup.' };
    case 'SEAT_TAKEN':
      return { status: 409, error: errName, message: 'That Seat Was Just Taken By Someone Else.' };
    case 'ALREADY_AT_TABLE':
      return { status: 409, error: errName, message: 'You Already Have A Seat At This Table.' };
    case 'GUESTS_DISABLED':
      return { status: 403, error: errName, message: 'Guest Seats Are Disabled For This Game.' };
    case 'GUEST_ALREADY_CLAIMED':
      return { status: 409, error: errName, message: 'You Have Already Claimed A Guest Seat At This Table.' };
    case 'GAME_NOT_ACTIVE':
      return { status: 409, error: errName, message: 'This Game Has Been Cancelled Or Has Already Finished.' };
    case 'WAITLISTED_CANNOT_SELF_SEAT':
      // One code, two situations, told apart by the hint: the host's waiting
      // list, or this player's own "no" (Not Coming, or a seat they released).
      if (err?.hint === 'no') return { status: 409, error: errName, message: 'You Are Marked Not Coming. Tap Coming First, Then Pick Your Seat.' };
      return { status: 403, error: errName, message: 'The Host Has You On The Waitlist - They Will Seat You When A Spot Opens.' };
    case 'TABLE_STATE_CHANGED':
      return { status: 409, error: errName, message: 'The Table Changed State Just Now - Refresh To See The Latest.' };

    case 'NOT_A_MEMBER':
      return { status: 403, error: errName, message: 'Join This Home Game To Grab A Seat.' };
    case 'NOT_GROUP_STAFF':
      return { status: 403, error: errName, message: 'Only The Host Or Group Staff Can Do That.' };
    case 'NOT_YOUR_RESERVATION':
      return { status: 403, error: errName, message: 'That Seat Belongs To Another Player.' };
    case 'MEMBER_WRONG_GROUP': return { status: 403, error: errName, message: raw };
    case 'MEMBERSHIP_BANNED':
      return { status: 403, error: errName, message: 'You Cannot Request A Seat In This Home Game.' };
    case 'MEMBERSHIP_DECLINED':
      return { status: 409, error: errName, message: 'The Host Has Declined This Membership Request.' };
    case 'PUBLIC_HOME_GAME_NOT_FOUND':
      return { status: 404, error: errName, message: 'Home Game Not Found.' };
    // The database also gives this answer to a player and host who blocked each
    // other. It must read exactly like a room that does not exist.
    case 'GROUP_NOT_FOUND': return { status: 404, error: errName, message: 'Home Game Not Found.' };
    case 'GAME_NOT_FOUND': return { status: 404, error: errName, message: 'This Game Is No Longer Available.' };
    case 'TABLE_NOT_FOUND': return { status: 404, error: errName, message: 'This Table Is No Longer Available.' };
    case 'MEMBER_NOT_FOUND': return { status: 404, error: errName, message: 'This Player Is No Longer Available.' };
    case 'RESERVATION_NOT_FOUND': return { status: 404, error: errName, message: 'That Reservation Is No Longer Available.' };
    // Table/RSVP state errors, each with a human sentence — the UI toasts
    // e.message verbatim, so a bare domain code here reads as a fault.
    // NOTE: no bare fall-through into a message that only fits one case; an
    // earlier edit briefly routed GAME_CANCELLED into the "not open for seat
    // claims" text via fall-through, which is exactly the wrong-message class
    // of bug this block exists to prevent.
    case 'TABLE_NOT_OPEN':
    case 'TABLE_NOT_OPEN_FOR_RSVP':
    case 'TABLE_NOT_IN_OPEN_STATE':
    case 'TABLE_NOT_CLAIMABLE':
      return { status: 409, error: errName, message: 'This Table Is Not Open For Seat Claims Right Now.' };
    case 'GAME_CANCELLED':
      return { status: 409, error: errName, message: 'This Game Has Been Cancelled.' };
    case 'GROUP_INACTIVE':
      return { status: 409, error: errName, message: 'This Home Game Is Not Accepting Seat Requests.' };
    case 'GAME_NOT_OPEN_FOR_RSVP':
      return { status: 409, error: errName, message: 'This Game Is Not Accepting Seat Requests.' };
    case 'TABLE_CANCELLED':
      return { status: 409, error: errName, message: 'This Table Has Been Cancelled.' };
    case 'TABLE_ENDED':
      return { status: 409, error: errName, message: 'This Table Has Already Ended.' };
    case 'TABLE_RUNNING':
      return { status: 409, error: errName, message: 'This Table Is Already Running.' };
    case 'RSVPS_CLOSED':
    case 'RSVP_DEADLINE_PASSED':
      return { status: 409, error: errName, message: 'RSVPs Are Closed For This Game.' };
    case 'GAME_START_TIME_PASSED':
    case 'GAME_ALREADY_STARTED':
      return { status: 409, error: errName, message: 'This Game Has Already Started.' };
    case 'MEMBERSHIP_CHANGED':
    case 'MEMBERSHIP_CONFLICT':
      return { status: 409, error: errName, message: 'Your Membership Changed While This Request Was Processed. Please Try Again.' };
    case 'MEMBERSHIP_STATE_INVALID':
      return { status: 409, error: errName, message: 'This Membership Cannot Request A Seat Right Now.' };
    case 'RESERVATION_INACTIVE':
    case 'RESERVATION_ALREADY_INACTIVE':
      return { status: 409, error: errName, message: 'That Reservation Is No Longer Active - Refresh To See The Latest.' };
    case 'CANNOT_DELETE_DEFAULT_TABLE_WITH_SIBLINGS': return { status: 409, error: errName, message: raw };
    case 'SEAT_OUT_OF_BOUNDS':
    case 'MAX_SEATS_OUT_OF_BOUNDS':
    case 'DISPLAY_NAME_INVALID': return { status: 400, error: errName, message: raw };
    default: {
      // Any other raised UPPER_CODE is a refusal, never a 500 (dbRefusal.mjs).
      const refusal = mapRefusal(err);
      if (refusal) return refusal;
      if (typeof console !== 'undefined') console.warn('[home-games rpcBridge] unmapped error', code, raw);
      return { status: 500, error: 'INTERNAL_ERROR', message: 'Something Went Wrong.' };
    }
  }
}
