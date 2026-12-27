/**
 * GET /api/offerwall/chip-milestones
 * POST /api/offerwall/chip-milestones { milestoneId, requestId }
 */
import { randomUUID } from 'node:crypto';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { requireAuth } from '../../../src/lib/rewards/auth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { loadLedgerRows } from '../../../src/lib/offerwall/playerRows.mjs';
import {
  lifetimeTaskDiamonds, milestoneById, milestoneState, loadClaimedMilestoneIds, readLiveChipRate,
} from '../../../src/lib/offerwall/chipMilestones.mjs';
import { convertDiamondsToPromoChips } from '../../../src/lib/offerwall/convertChips.mjs';

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, req.method === 'GET' ? LIMITS.read : LIMITS.write)) return;
  let supabase;
  try {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('offerwall/chip-milestones'));
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }
  const userId = await requireAuth(req, res, supabase);
  if (!userId) return;
  res.setHeader('Cache-Control', 'private, no-store');

  const ledgerRows = await loadLedgerRows(supabase, userId);
  const earned = lifetimeTaskDiamonds(ledgerRows || []);
  const claimed = await loadClaimedMilestoneIds(supabase, userId);
  const rate = await readLiveChipRate(supabase);

  if (req.method === 'GET') {
    return res.status(200).json({
      rate,
      earned,
      milestones: milestoneState({ earned, claimedIds: claimed }),
      documented: {
        rateNote: '100 Diamonds = 1 chip at the live bridge rate (1 Diamond = $0.01, 1 chip = $1.00).',
        levels: [500, 2000, 5000, 10000],
      },
    });
  }

  const milestone = milestoneById(String(req.body?.milestoneId || ''));
  if (!milestone) return res.status(400).json({ ok: false, error: 'Choose A Milestone.' });
  if (earned < milestone.earned) {
    return res.status(400).json({ ok: false, error: 'That Milestone Is Not Unlocked Yet.' });
  }
  const requestId = String(req.body?.requestId || randomUUID());
  const data = await convertDiamondsToPromoChips(supabase, {
    userId, diamonds: milestone.diamonds, optionId: milestone.id, requestId,
  });
  if (data?.success !== true) {
    return res.status(400).json({ ok: false, error: data?.error || 'Conversion Failed' });
  }
  return res.status(200).json({ ok: true, ...data });
}
