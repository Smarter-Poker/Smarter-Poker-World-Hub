/**
 * Poker Action Clock (shot clock): the one place its state rules live.
 *
 * The page (pages/tools/shot-clock.js) and the share card
 * (src/lib/seo/solvedSpotEngine.js) import this module. Everything here is a
 * pure function, so the time-bank rule can be tested without a browser.
 *
 * Rule: a time-bank card adds its seconds to the running clock and costs the
 * seat one card. A seat holding zero cards cannot extend: nothing is added.
 *
 * Not modelled: dealer discretion, clock calls by other players, and the
 * hand-is-dead ruling when the clock expires.
 */

export const SHOT_CLOCK_DEFAULTS = Object.freeze({ primary: 30, bank: 30 });

export const SHOT_CLOCK_LIMITS = Object.freeze({
  primary: Object.freeze([5, 180]),
  bank: Object.freeze([10, 300]),
  cards: Object.freeze([0, 20]),
});

function clampSeconds(key, value) {
  const [min, max] = SHOT_CLOCK_LIMITS[key];
  if (value === undefined || value === null || String(value).trim() === '') return SHOT_CLOCK_DEFAULTS[key];
  const n = Number(value);
  if (!Number.isFinite(n)) return SHOT_CLOCK_DEFAULTS[key];
  return Math.round(Math.max(min, Math.min(max, n)));
}

/** Primary decision window in whole seconds, inside the supported range. */
export const normalizePrimarySeconds = (value) => clampSeconds('primary', value);

/** Seconds one time-bank card adds, inside the supported range. */
export const normalizeTimeBankSeconds = (value) => clampSeconds('bank', value);

/**
 * Spend one time-bank card for a seat.
 *
 * Returns the next seats array and clock. When the seat has no card left (or
 * does not exist) nothing changes and `burned` is false: no card, no time.
 */
export function burnTimeBankCard({ seats, seatNum, secondsLeft, timeBankSec }) {
  const list = Array.isArray(seats) ? seats : [];
  const seat = list.find((s) => s.seat === seatNum);
  if (!seat || !(Number(seat.cards) > 0)) {
    return { burned: false, seats: list, secondsLeft };
  }
  return {
    burned: true,
    seats: list.map((s) => (s.seat === seatNum ? { ...s, cards: s.cards - 1 } : s)),
    secondsLeft: Math.max(0, Number(secondsLeft) || 0) + normalizeTimeBankSeconds(timeBankSec),
  };
}

/** Cards a seat holds, by seat number (0 when the seat is unknown). */
export function timeBankCardsFor(seats, seatNum) {
  const seat = (Array.isArray(seats) ? seats : []).find((s) => s.seat === seatNum);
  return seat ? Math.max(0, Number(seat.cards) || 0) : 0;
}

/** Share of the primary window still on the clock, 0 to 100. */
export function shotClockProgressPct(secondsLeft, primarySec) {
  const pct = Math.round((Math.max(0, Number(secondsLeft) || 0) / Math.max(1, Number(primarySec) || 0)) * 100);
  return Math.max(0, Math.min(100, pct));
}

/** Clock text as M:SS. */
export function formatShotClock(secondsLeft) {
  const s = Math.max(0, Math.round(Number(secondsLeft) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export const SHOT_CLOCK_MODEL_LINE =
  'Rule: One Time-Bank Card Adds Its Seconds And Costs The Seat One Card. A Seat With Zero Cards Cannot Extend. Not Modelled: Floor Rulings And Clock Calls.';
