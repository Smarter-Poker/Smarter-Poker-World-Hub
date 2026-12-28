/**
 * /api/cron/owner-eod-signup-summary — End-of-Day Owner Signup Summary
 * ============================================================================
 * Sends ONE end-of-day notification (bell + push + email) to the owner showing
 * the day's Smarter.Poker signup totals and every player who signed up for
 * Smarter.Poker but did NOT join KINGS CLUB.
 *
 * Automated scheduling rides `/api/cron/daily-digest` (11:00 PM Central, with
 * catch-up through 12:59 AM Central) so no extra Vercel cron slot is consumed.
 * This endpoint provides authenticated manual/preview access:
 *   - ?day=YYYY-MM-DD (optional; defaults to current Central day)
 *   - &dry=1 (returns JSON preview without sending)
 *   - &force=1 (sends even if already sent for that day)
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { validateCronAuth } from '../../../src/utils/cron-auth';
import { withCronHealth } from '../../../src/lib/cronHealth';
import {
  resolveOwnerEodSignupTarget,
  runOwnerEndOfDaySignupSummary,
} from '../../../src/lib/acquisition/ownerEndOfDaySignupSummary.mjs';

export const config = { maxDuration: 60 };

function admin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

function chicagoNow() {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Chicago',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hour12: false,
    })
      .formatToParts(new Date())
      .map((p) => [p.type, p.value])
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) % 24 };
}

async function handler(req, res) {
  try {
    if (!validateCronAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
  } catch {
    return res.status(500).json({ error: 'Cron authentication is not configured' });
  }

  const sb = admin();
  if (!sb) return res.status(500).json({ error: 'Supabase service role not configured' });

  const now = chicagoNow();
  const manualDay =
    typeof req.query?.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.day)
      ? req.query.day
      : null;
  const force = req.query?.force === '1';
  const dry = req.query?.dry === '1';

  const target = dry && !manualDay
    ? { run: true, day: now.date, reason: 'dry_preview' }
    : resolveOwnerEodSignupTarget({ date: now.date, hour: now.hour, manualDay });

  if (!target.run) {
    return res.status(200).json({ ok: true, skipped: true, reason: target.reason });
  }

  const result = await runOwnerEndOfDaySignupSummary(sb, {
    day: target.day,
    force,
    dry,
  });

  if (!result.ok) {
    return res.status(500).json(result);
  }
  return res.status(200).json(result);
}

export default withCronHealth('owner-eod-signup-summary', handler);
