/**
 * Poker Academy "Take Your First Seat" tracking (client side, 2026-12-11).
 *
 * The card (AcademyFirstSeatCard.jsx) reports two anonymous, zero-PII
 * events through the existing Academy telemetry path
 * (recordAcademyFunnelEvent -> /api/training/academy/telemetry ->
 * academy_funnel_events):
 *   first_seat_seen     the card was shown to a graduate
 *   first_seat_pressed  Take My Seat was pressed
 * Each is sent once per browser (localStorage), so the admin report counts
 * graduate browsers, not page loads or repeat presses. Whether the graduate
 * then took a Club Arena seat and finished twenty hands is read on the
 * server from the shared tables (academyGraduateFunnel.server.mjs), never
 * reported by the browser.
 *
 * Tracking never blocks the graduate: a press waits at most PRESS_WAIT_MS
 * before it navigates.
 */

export const FIRST_SEAT_SEEN_EVENT = 'first_seat_seen';
export const FIRST_SEAT_PRESSED_EVENT = 'first_seat_pressed';
export const FIRST_SEAT_EVENTS = Object.freeze([FIRST_SEAT_SEEN_EVENT, FIRST_SEAT_PRESSED_EVENT]);
export const FIRST_SEAT_SENT_KEY = 'sp_academy_first_seat_sent_v1';
export const PRESS_WAIT_MS = 400;

function localStore() {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function readSent(storage) {
  try {
    const parsed = JSON.parse(storage?.getItem(FIRST_SEAT_SENT_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter((e) => FIRST_SEAT_EVENTS.includes(e)) : [];
  } catch {
    return [];
  }
}

/**
 * Record one step once per browser. `record` is recordAcademyFunnelEvent
 * (injected for tests). Returns true when the event was handed to the
 * telemetry queue; never throws.
 */
export function recordFirstSeatStep(eventType, { record, storage = localStore() } = {}) {
  if (!FIRST_SEAT_EVENTS.includes(eventType) || typeof record !== 'function') return false;
  const sent = readSent(storage);
  if (sent.includes(eventType)) return false;
  try {
    storage?.setItem(FIRST_SEAT_SENT_KEY, JSON.stringify([...sent, eventType]));
  } catch { /* blocked storage: send anyway, at most once per mount by the caller */ }
  try {
    record({ eventType });
    return true;
  } catch {
    return false;
  }
}

/** Resolves after `ms` so a queued telemetry POST can leave before navigation. */
export function pause(ms = PRESS_WAIT_MS) {
  return new Promise((resolve) => { setTimeout(resolve, ms); });
}

/** A click that opens a new tab or window keeps its default behaviour. */
export function isPlainClick(event) {
  return Boolean(event) && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}
