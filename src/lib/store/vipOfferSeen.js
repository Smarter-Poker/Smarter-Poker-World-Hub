/**
 * THE ONE RECORD OF "THIS PLAYER SAW THE $1 OFFER" (2026-12-23).
 *
 * The store funnel already counts views of the Sign Up For VIP row, but those
 * receipts carry a browser session and no player, so nobody could say how many
 * of the players who saw the offer paid it. This sends one more receipt down
 * the same path (POST /api/store/analytics-events), signed in, and the server
 * keeps it at most once per player per Chicago day whatever the browser does.
 * It carries the player's id and nothing else: no surface, no session.
 *
 * A surface calls useVipOfferSeen(true) while the $1 price is on screen for a
 * signed-in player. Signed-out visitors are never recorded.
 */
import { useEffect } from 'react';
import { getAuthUser, getFreshAccessToken } from '../authUtils';

export const VIP_OFFER_SEEN_EVENT = 'store_vip_offer_seen';
const SENT_KEY = 'sp-vip-offer-seen';
let inFlight = null;

export function chicagoDay(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
}

function alreadySent(mark) {
  try { return window.localStorage.getItem(SENT_KEY) === mark; } catch (_) { return false; }
}

export async function recordVipOfferSeen() {
  if (typeof window === 'undefined' || !window.crypto?.randomUUID) return;
  let mark = null;
  try {
    const userId = getAuthUser()?.id;
    if (!userId) return;
    mark = `${userId}:${chicagoDay()}`;
    // Several offer surfaces can be on screen at once.
    if (inFlight === mark || alreadySent(mark)) return;
    inFlight = mark;
    const token = await getFreshAccessToken();
    if (!token) return;
    const response = await fetch('/api/store/analytics-events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        eventId: window.crypto.randomUUID(),
        sessionId: window.crypto.randomUUID(),
        eventName: VIP_OFFER_SEEN_EVENT,
        route: 'vip',
      }),
      credentials: 'same-origin',
      keepalive: true,
    });
    if (response.ok) {
      try { window.localStorage.setItem(SENT_KEY, mark); } catch (_) { /* the server still keeps one a day */ }
    }
  } catch (_) {
    // A measurement never blocks a purchase, a route change or a render.
  } finally {
    if (inFlight === mark) inFlight = null;
  }
}

export function useVipOfferSeen(shown) {
  useEffect(() => {
    if (shown) void recordVipOfferSeen();
  }, [shown]);
}
