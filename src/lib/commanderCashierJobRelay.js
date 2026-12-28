/**
 * Hub relay for Club Commander's internal scheduled jobs (2026-12-27):
 * cashier-probe, cage-reconciliation, telemetry-retention,
 * credential-expiry-watch, and sandbox-lifecycle-canary.
 *
 * The same shape as pages/api/internal/login-bridge-probe.js: Open Claw calls
 * this host with the CRON_SECRET bearer every job uses, and this host calls
 * Commander with a short-lived probe ticket signed by SUPABASE_JWT_SECRET,
 * which both projects hold by construction. Commander runs the job, writes its
 * own cron_execution_log row and answers 500 when a step fails; that status is
 * passed through so CRITICAL_JOBS pages.
 */
import crypto from 'crypto';
import { mintProbeTicket } from './probeTicket.js';
import { validateCronAuth } from '../utils/cron-auth.js';

const COMMANDER_ORIGIN = 'https://commander.smarter.poker';
export const COMMANDER_CASHIER_JOBS = Object.freeze([
  'cashier-probe',
  'cage-reconciliation',
  'telemetry-retention',
  'credential-expiry-watch',
  'sandbox-lifecycle-canary',
]);
export const COMMANDER_INTERNAL_JOBS = COMMANDER_CASHIER_JOBS;

function resolveRequestId(req) {
  const raw = req?.headers?.['x-request-id'];
  const value = String((Array.isArray(raw) ? raw[0] : raw) || '').trim();
  return value.length > 0 && value.length <= 128 ? value : crypto.randomUUID();
}

export async function relayCommanderCashierJob(req, res, job) {
  if (!COMMANDER_CASHIER_JOBS.includes(job)) throw new Error(`unknown Commander cashier job: ${job}`);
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
    return res.status(503).json({ ok: false, error: 'SUPABASE_JWT_SECRET is not configured; cannot sign the probe ticket' });
  }

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 55_000);
  try {
    const upstream = await fetch(`${COMMANDER_ORIGIN}/api/internal/${job}`, {
      method: 'GET',
      headers: {
        'x-probe-ticket': mintProbeTicket(ticketSecret),
        'x-request-id': requestId,
        accept: 'application/json',
        'user-agent': `smarter-poker-hub/${job}-relay`,
      },
      signal: ctl.signal,
    });
    const text = await upstream.text();
    let body;
    try { body = JSON.parse(text); } catch { body = { ok: false, error: 'commander returned non-JSON', body: text.slice(0, 300) }; }
    const answer = body && typeof body === 'object' && !Array.isArray(body) ? body : { ok: false, body };
    return res.status(upstream.status).json({ ...answer, relay: 'hub', commander_status: upstream.status, request_id: requestId });
  } catch (err) {
    const timedOut = err?.name === 'AbortError';
    return res.status(timedOut ? 504 : 502).json({
      ok: false, relay: 'hub', request_id: requestId,
      error: timedOut ? `commander ${job} did not answer within 55s` : `commander ${job} unreachable: ${err?.message || err}`,
    });
  } finally {
    clearTimeout(timer);
  }
}
