/**
 * POST /api/admin/micro-task-claim-resolve
 * Operator action on one Missing Diamonds claim from /admin/micro-task-health.
 *   action "consolation": pay the 50% screen-out consolation through
 *     fn_offerwall_settle (idempotent on the claim transaction id).
 *   action "resolve": close the claim without a credit ("Mark Resolved").
 * Both write a claim_resolved activity row so the queue hides the claim.
 */
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { stableOfferwallUserId } from '../../../src/lib/offerwall/providers.mjs';
import { settleWithDatabase } from '../../../src/lib/offerwall/settle.mjs';
import { recordOfferwallActivity } from '../../../src/lib/offerwall/activity.mjs';
import { claimResolveTransactionId } from '../../../src/lib/offerwall/feedIntelligence.mjs';

async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.write)) return;

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const userId = stableOfferwallUserId(body.userId || body.user_id);
  const provider = String(body.provider || '').trim().toLowerCase();
  const rawOffer = String(body.offerId || body.offer_id || '').trim();
  const offerId = provider && rawOffer.startsWith(`${provider}:`) ? rawOffer.slice(provider.length + 1) : rawOffer;
  const action = String(body.action || '').trim().toLowerCase();
  if (!userId || !provider || !offerId || !['consolation', 'resolve'].includes(action)) {
    return res.status(400).json({ ok: false, error: 'userId, provider, offerId and a valid action are required' });
  }

  let supabase;
  try {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('admin/micro-task-claim-resolve'));
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }

  const { data: claim, error: claimError } = await supabase
    .from('offerwall_user_activity')
    .select('diamonds, listed_diamonds, title, category')
    .eq('user_id', userId)
    .eq('provider', provider)
    .eq('offer_id', offerId)
    .eq('event', 'missing_claim')
    .limit(1)
    .maybeSingle();
  if (claimError) {
    return res.status(500).json({ ok: false, error: 'Could Not Load Missing Claim' });
  }
  if (!claim) {
    return res.status(404).json({ ok: false, error: 'No open missing claim for that player and offer' });
  }

  const transactionId = claimResolveTransactionId({ userId, provider, offerId });
  const listedDiamonds = Math.max(0, Math.trunc(Number(claim.listed_diamonds || claim.diamonds) || 0));
  let credited = 0;
  let status = 'resolved';

  if (action === 'consolation') {
    if (listedDiamonds <= 0) {
      return res.status(422).json({ ok: false, error: 'Claim has no listed Diamonds to base a consolation on' });
    }
    const result = await settleWithDatabase(supabase, {
      provider,
      userId,
      offerId,
      transactionId,
      kind: 'screenout',
      diamonds: 0,
      listedDiamonds,
      payoutUsd: 0,
      raw: { source: 'admin_claim_resolve', listedDiamonds },
    }, process.env);
    if (!result.ok && result.status !== 'duplicate') {
      if (result.status === 'db_error') {
        return res.status(500).json({ ok: false, error: 'Settlement failed, nothing was recorded' });
      }
      return res.status(409).json({
        ok: false,
        status: result.status,
        error: 'Consolation Could Not Be Settled',
      });
    }
    credited = result.diamonds || 0;
    status = result.status || 'screened_out';
  }

  const recorded = await recordOfferwallActivity(supabase, {
    userId,
    provider,
    offerId,
    event: action === 'consolation' ? 'screened_out' : 'payout',
    transactionId,
    diamonds: credited,
    title: claim.title || '',
    category: claim.category || '',
  });
  if (!recorded?.ok) {
    return res.status(500).json({ ok: false, error: 'Could Not Record Claim Resolution' });
  }

  res.setHeader('Cache-Control', 'private, no-store');
  return res.status(200).json({ ok: true, action, status, diamonds: credited, transactionId });
}

export default withAdminSecondFactor(handler);
