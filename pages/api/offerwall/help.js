/**
 * POST /api/offerwall/help { provider, offerId, note, proof?: { dataUrl } }
 * Opens the platform's Help Ticket for one Micro Task. The server fills in the
 * task, its partner, when it was started and where it stands. A picture is kept
 * privately for staff (src/lib/offerwall/proof.mjs); when one was sent the answer
 * carries proof: { stored, note | error }.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { requireAuth } from '../../../src/lib/rewards/auth';
import { applyDurableRateLimit, applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { bugReportLimit } from '../../../src/lib/security/crossServerCaps.mjs';
import { stableOfferwallUserId } from '../../../src/lib/offerwall/providers.mjs';
import { openTaskHelpTicket } from '../../../src/lib/offerwall/helpTicket.mjs';

// A 3 MB picture is 4 MB as text. Vercel accepts 4.5 MB.
export const config = { api: { bodyParser: { sizeLimit: '4300kb' } } };

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.write)) return;

  let supabase;
  try {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('offerwall/help'));
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }
  const userId = await requireAuth(req, res, supabase);
  if (!userId) return;
  const stableId = stableOfferwallUserId(userId);
  if (!stableId) return res.status(400).json({ ok: false, ticket: null, error: 'Account id cannot be used with offerwalls' });

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  res.setHeader('Cache-Control', 'private, no-store');
  const result = await openTaskHelpTicket(supabase, {
    userId: stableId,
    provider: body.provider,
    offerId: body.offerId || body.offer_id,
    note: typeof body.note === 'string' ? body.note : '',
    proof: body.proof,
  }, {
    // Each ticket reaches a person, so the count that decides is the same one bug
    // reports are held to, kept in the database. A repeat press opens nothing and
    // is not counted.
    mayOpen: () => applyDurableRateLimit(supabase, res, bugReportLimit({ userId: stableId })),
  });
  if (!result) return undefined;
  return res.status(result.statusCode).json(result.body);
}
