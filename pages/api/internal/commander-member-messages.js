/**
 * GET /api/internal/commander-member-messages - the Open Claw entry point
 * for Club Commander's automated member retention notifications (2026-12-14).
 *
 * Sweeps opted-in rooms hourly for almost-next-tier nudges, tier-up
 * congratulations, and membership expiring reminders, honoring Responsible
 * Gaming (RG) suppression and member opt-outs
 * (commander.smarter.poker/api/internal/member-messages).
 *
 * Same relay shape as commander-floor-call-alerts.js: the dispatcher
 * authenticates here with the CRON_SECRET bearer, and this route calls
 * Commander with a short-lived relay ticket signed by SUPABASE_JWT_SECRET
 * bound to purpose commander-member-messages and the exact body. Commander
 * records each run in cron_execution_log as
 * /commander/internal/member-messages and deduplicates sends in
 * commander_member_message_log.
 *
 * Not under pages/api/cron/ on purpose: CLAUDE.md 11.3 freezes that directory.
 */
import crypto from 'crypto';
import { mintRelayTicket } from '../../../src/lib/relayTicket.js';
import { validateCronAuth } from '../../../src/utils/cron-auth.js';

// Must equal RELAY_PURPOSE_MEMBER_MESSAGES in Commander's
// src/lib/commander/memberMessages.js.
export const RELAY_PURPOSE_MEMBER_MESSAGES = 'commander-member-messages';
const COMMANDER_MEMBER_MESSAGES_URL =
  process.env.COMMANDER_MEMBER_MESSAGES_URL || 'https://commander.smarter.poker/api/internal/member-messages';

export const config = { maxDuration: 60 };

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
    return res.status(405).json({ error: 'Method Not Allowed' });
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
    return res.status(503).json({ ok: false, error: 'SUPABASE_JWT_SECRET Is Not Configured; Cannot Sign The Relay Ticket' });
  }

  const payload = '';
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 55_000);
  try {
    const upstream = await fetch(COMMANDER_MEMBER_MESSAGES_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-relay-ticket': mintRelayTicket(ticketSecret, RELAY_PURPOSE_MEMBER_MESSAGES, payload),
        'x-request-id': requestId,
        accept: 'application/json',
        'user-agent': 'smarter-poker-hub/commander-member-messages-relay',
      },
      body: JSON.stringify({ payload }),
      signal: ctl.signal,
    });
    const text = await upstream.text();
    let body;
    try { body = JSON.parse(text); } catch { body = { ok: false, error: 'Commander Returned Non-JSON', body: text.slice(0, 300) }; }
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
      error: timedOut ? 'Commander Member Messages Did Not Answer Within 55s' : `Commander Member Messages Unreachable: ${err?.message || err}`,
    });
  } finally {
    clearTimeout(timer);
  }
}
