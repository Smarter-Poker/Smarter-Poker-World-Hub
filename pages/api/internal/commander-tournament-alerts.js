/**
 * GET /api/internal/commander-tournament-alerts - the Open Claw entry point
 * for Club Commander's tournament player reminders (2026-12-14, Phase 6).
 *
 * Commander reminds players who pre-registered for a tournament, and who left
 * "Remind Me Before It Starts" on, shortly before the event starts, by app
 * push, text or email (commander.smarter.poker/api/internal/tournament-alerts).
 * This every-five-minutes job is the scheduled sender.
 *
 * Same relay shape as commander-floor-call-alerts.js and the tournament watch
 * relay: the dispatcher authenticates here with the CRON_SECRET bearer every
 * route on this host checks, and this route calls Commander with a short-lived
 * relay ticket signed by SUPABASE_JWT_SECRET (both projects hold it by
 * construction), bound to this purpose and to the exact (empty) body. No
 * caller input reaches Commander. Commander's status passes through, so a
 * failing sender run counts toward the dispatcher's CRITICAL_JOBS page.
 *
 * Not under pages/api/cron/ on purpose: CLAUDE.md 11.3 freezes that directory.
 */
import crypto from 'crypto';
import { mintRelayTicket } from '../../../src/lib/relayTicket.js';
import { validateCronAuth } from '../../../src/utils/cron-auth.js';

// Must equal the purpose Commander's /api/internal/tournament-alerts verifies.
export const RELAY_PURPOSE_TOURNAMENT_ALERTS = 'commander-tournament-alerts';
const COMMANDER_ALERTS_URL =
  process.env.COMMANDER_TOURNAMENT_ALERTS_URL || 'https://commander.smarter.poker/api/internal/tournament-alerts';

// A sweep reads due reminders across rooms and sends a few messages: seconds.
export const config = { maxDuration: 30 };

function resolveRequestId(req) {
  const raw = req?.headers?.['x-request-id'];
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length > 0 && trimmed.length <= 128) return trimmed;
  }
  return crypto.randomUUID();
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const requestId = resolveRequestId(req);
  res.setHeader('x-request-id', requestId);

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  let authorised = false;
  try {
    authorised = validateCronAuth(req);
  } catch (_unset) {
    authorised = false;
  }
  if (!authorised) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const ticketSecret = process.env.SUPABASE_JWT_SECRET;
  if (!ticketSecret) {
    return res.status(503).json({ ok: false, error: 'SUPABASE_JWT_SECRET is not configured; cannot sign the relay ticket' });
  }

  const payload = '';
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 25_000);
  try {
    const upstream = await fetch(COMMANDER_ALERTS_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-relay-ticket': mintRelayTicket(ticketSecret, RELAY_PURPOSE_TOURNAMENT_ALERTS, payload),
        'x-request-id': requestId,
        accept: 'application/json',
        'user-agent': 'smarter-poker-hub/commander-tournament-alerts-relay',
      },
      body: JSON.stringify({ payload }),
      signal: ctl.signal,
    });
    const text = await upstream.text();
    let body;
    try { body = JSON.parse(text); } catch { body = { ok: false, error: 'commander returned non-JSON', body: text.slice(0, 300) }; }
    const normalizedBody = body && typeof body === 'object' && !Array.isArray(body) ? body : { ok: false, body };
    return res.status(upstream.status).json({
      ...normalizedBody,
      relay: 'hub',
      commander_status: upstream.status,
      request_id: requestId,
    });
  } catch (err) {
    const timedOut = err?.name === 'AbortError';
    return res.status(timedOut ? 504 : 502).json({
      ok: false,
      relay: 'hub',
      request_id: requestId,
      error: timedOut ? 'commander tournament alerts did not answer within 25s' : `commander tournament alerts unreachable: ${err?.message || err}`,
    });
  } finally {
    clearTimeout(timer);
  }
}
