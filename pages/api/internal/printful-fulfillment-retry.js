/**
 * Idempotent Printful Fulfillment Retry & Reconciliation Drain (`/api/internal/printful-fulfillment-retry`).
 *
 * Lives under `pages/api/internal/` (preserving the `pages/api/cron/` cap per
 * CLAUDE.md section 11.3) and judges `CRON_SECRET` in constant time through
 * `validateCronAuth(req)`. Every candidate order in `retry_pending` or
 * `provider_unknown` first executes `GET /orders/@<external_id>` so an order
 * Printful already accepted is reconciled without duplicate submission.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { validateCronAuth } from '../../../src/utils/cron-auth.js';
import { drainPrintfulRetryQueue } from '../../../src/lib/store/printfulRetryQueue.mjs';

export const config = { maxDuration: 60 };

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  let authorised = false;
  try {
    authorised = validateCronAuth(req);
  } catch {
    return res.status(503).json({ error: 'Cron authentication is not configured' });
  }
  if (!authorised) return res.status(401).json({ error: 'Unauthorized' });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    return res.status(503).json({ error: 'Store database is not configured' });
  }

  try {
    const sb = createClient(url, key, { auth: { persistSession: false } });
    const limit = Math.min(Math.max(Number(req.query?.limit) || 10, 1), 25);
    const summary = await drainPrintfulRetryQueue(sb, { limit });
    return res.status(200).json({ ok: true, ...summary });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: String(err?.message || err).slice(0, 300),
    });
  }
}
