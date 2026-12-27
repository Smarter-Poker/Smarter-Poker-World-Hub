/**
 * POST /api/offerwall/spend { optionId, requestId, itemId? }
 * Chip packs convert through fn_earn_diamonds_convert_chips.
 * Perks go through the existing club-shop diamond purchase.
 * Tournament entry is not charged here: the trivia nightly door owns that debit.
 */
import { randomUUID } from 'node:crypto';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { requireAuth } from '../../../src/lib/rewards/auth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { packById } from '../../../src/lib/offerwall/chipMilestones.mjs';
import { convertDiamondsToPromoChips } from '../../../src/lib/offerwall/convertChips.mjs';
import { CLUB_SHOP_PURCHASE_PATH, TRIVIA_TOURNAMENTS_HREF } from '../../../src/lib/offerwall/diamondSpendOptions.mjs';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.write)) return;
  let supabase;
  try {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('offerwall/spend'));
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }
  const userId = await requireAuth(req, res, supabase);
  if (!userId) return;
  const optionId = String(req.body?.optionId || '').trim();
  const requestId = String(req.body?.requestId || randomUUID());
  res.setHeader('Cache-Control', 'private, no-store');

  if (optionId === 'trivia_nightly_entry') {
    return res.status(200).json({
      ok: true,
      charged: false,
      href: TRIVIA_TOURNAMENTS_HREF,
      note: 'Enter From The Trivia Tournaments Page. That Page Owns The Diamond Entry.',
    });
  }

  const pack = packById(optionId);
  if (pack) {
    const data = await convertDiamondsToPromoChips(supabase, {
      userId, diamonds: pack.diamonds, optionId: pack.id, requestId,
    });
    if (data?.success !== true) {
      return res.status(400).json({ ok: false, error: data?.error || 'Conversion Failed' });
    }
    return res.status(200).json({ ok: true, ...data });
  }

  if (optionId.startsWith('perk_')) {
    return res.status(200).json({
      ok: true,
      charged: false,
      href: '/hub/diamond-store?tab=club-shop',
      purchasePath: CLUB_SHOP_PURCHASE_PATH,
      itemId: optionId.slice(5),
      note: 'Buy This Kings Club Perk In The Club Shop. That Checkout Owns The Diamond Debit.',
    });
  }

  return res.status(400).json({ ok: false, error: 'Choose A Spend Option.' });
}
