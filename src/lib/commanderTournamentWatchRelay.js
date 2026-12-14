/**
 * Hub relay for Club Commander's tournament watch (2026-12-14).
 *
 * Open Claw fires two hub routes, pages/api/internal/commander-tournament-watch-live.js
 * (hourly) and -money.js (nightly). Each checks the CRON_SECRET bearer every
 * route on this host checks, then calls Commander's
 * /api/internal/tournament-watch with a short-lived relay ticket signed by
 * SUPABASE_JWT_SECRET, bound to the purpose `commander-tournament-watch` and to
 * the exact body - the same shape as commander-floor-call-alerts.js.
 * Commander answers 500 when a tournament check fails, and the relay passes
 * that status through so the dispatcher's CRITICAL_JOBS alert pages.
 */
import crypto from 'crypto';
import { mintRelayTicket } from './relayTicket.js';
import { validateCronAuth } from '../utils/cron-auth.js';

// Must equal RELAY_PURPOSE_TOURNAMENT_WATCH in Commander's
// src/lib/commander/tournamentWatch.js.
export const RELAY_PURPOSE_TOURNAMENT_WATCH = 'commander-tournament-watch';
const COMMANDER_WATCH_URL =
  process.env.COMMANDER_TOURNAMENT_WATCH_URL || 'https://commander.smarter.poker/api/internal/tournament-watch';

function resolveRequestId(req) {
  const raw = req?.headers?.['x-request-id'];
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length > 0 && trimmed.length <= 128) return trimmed;
  }
  return crypto.randomUUID();
}

export async function relayTournamentWatch(req, res, mode) {
  res.setHeader('Cache-Control', 'no-store');
  const requestId = resolveRequestId(req);
  res.setHeader('x-request-id', requestId);
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  let authorised = false;
  try { authorised = validateCronAuth(req); } catch (_unset) { authorised = false; }
  if (!authorised) return res.status(401).json({ error: 'Unauthorized' });

  const ticketSecret = process.env.SUPABASE_JWT_SECRET;
  if (!ticketSecret) {
    return res.status(503).json({ ok: false, error: 'SUPABASE_JWT_SECRET is not configured; cannot sign the relay ticket' });
  }

  const payload = JSON.stringify({ mode });
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 55_000);
  try {
    const upstream = await fetch(COMMANDER_WATCH_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-relay-ticket': mintRelayTicket(ticketSecret, RELAY_PURPOSE_TOURNAMENT_WATCH, payload),
        'x-request-id': requestId,
        accept: 'application/json',
        'user-agent': 'smarter-poker-hub/commander-tournament-watch-relay',
      },
      body: JSON.stringify({ payload }),
      signal: ctl.signal,
    });
    const text = await upstream.text();
    let body;
    try { body = JSON.parse(text); } catch { body = { ok: false, error: 'commander returned non-JSON', body: text.slice(0, 300) }; }
    const normalizedBody = body && typeof body === 'object' && !Array.isArray(body) ? body : { ok: false, body };
    return res.status(upstream.status).json({ ...normalizedBody, relay: 'hub', commander_status: upstream.status, request_id: requestId });
  } catch (err) {
    const timedOut = err?.name === 'AbortError';
    return res.status(timedOut ? 504 : 502).json({
      ok: false, relay: 'hub', request_id: requestId,
      error: timedOut ? 'commander tournament watch did not answer within 55s' : `commander tournament watch unreachable: ${err?.message || err}`,
    });
  } finally {
    clearTimeout(timer);
  }
}
