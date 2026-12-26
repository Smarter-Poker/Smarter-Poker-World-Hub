import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
/**
 * Promo Code Redemption API
 * POST /api/promo/redeem
 * Body: { code: string }
 * Auth: Bearer token required
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, applyDurableRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { promoRedeemLimit } from '../../../src/lib/promo/promoGuessLimits.mjs';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { claimPromoCode, releasePromoCode, recordRewardApplied, promoRewardGrantsVip, phoneIsVerified, promoRewardNeedsPhone, PROMO_PHONE_REFUSAL, PROMO_REWARD_NOT_AVAILABLE_MESSAGE, VIP_IS_ONLY_BOUGHT_MESSAGE } from '../../../src/lib/promo/promoRedemption';

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('promo/redeem');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

export default async function handler(req, res) {
  try {
      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
          if (!applyRateLimit(req, res, LIMITS.write)) return;
      }

      if (req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
      }

      // ── AUTH CHECK ──
      const authHeader = req.headers.authorization;
      if (!authHeader?.startsWith('Bearer ')) {
          return res.status(401).json({ success: false, error: 'Not authenticated' });
      }

      const token = authHeader.replace('Bearer ', '');
      const { user: authUser, error: authErr } = await getServerUserWithFallback(req, getSupabase());
    const authData = { user: authUser };
      const user = authData?.user;

      if (authErr || !user) {
          return res.status(401).json({ success: false, error: 'Invalid token' });
      }

      // ── VALIDATE INPUT ──
      const { code } = req.body;
      if (!code || typeof code !== 'string') {
          return res.status(400).json({ success: false, error: 'Promo code is required' });
      }

      const normalizedCode = code.trim().toUpperCase();

      try {
          // Every attempt is counted per verified account in the database,
          // hit or miss, BEFORE the code is looked up (2026-12-20).
          if (!(await applyDurableRateLimit(getSupabase(), res, promoRedeemLimit(user.id)))) return;

          // ── CLAIM ONE USE, IN ONE TRANSACTION ──
          // fn_promo_code_claim locks the code row, refuses an inactive,
          // expired, used-up or already redeemed code, inserts the redemption
          // row and increments times_used, all or nothing (2026-12-10, WH-D4).
          // The account is the one verified from the session above.
          const claim = await claimPromoCode(getSupabase(), normalizedCode, user.id);
          if (!claim.ok) {
              switch (claim.reason) {
                  case 'not_found':
                      return res.status(404).json({ success: false, error: 'Invalid promo code' });
                  case 'inactive':
                      return res.status(400).json({ success: false, error: 'This promo code is no longer active' });
                  case 'expired':
                      return res.status(400).json({ success: false, error: 'This promo code has expired' });
                  case 'cap_reached':
                      return res.status(400).json({ success: false, error: 'This promo code has reached its maximum redemptions' });
                  case 'already_redeemed':
                      return res.status(400).json({ success: false, error: 'You have already redeemed this code' });
                  case 'account_required':
                  case 'account_not_found':
                      return res.status(401).json({ success: false, error: 'Invalid token' });
                  default:
                      console.warn('[Promo] claim failed:', claim.error?.message || claim.error);
                      return res.status(503).json({ success: false, error: 'Promo code is busy - please retry' });
              }
          }

          const promo = {
              id: claim.promoCodeId,
              code: claim.code,
              description: claim.description,
              reward_type: claim.rewardType,
              reward_value: claim.rewardValue,
          };
          const reward = {
              type: promo.reward_type,
              value: promo.reward_value,
              code: promo.code,
              description: promo.description
          };

          // A reward that cannot be applied gives the claim back (the row and
          // the use, in one transaction), so the player can retry.
          const undoRedemption = (label) => releasePromoCode(getSupabase(), promo.id, user.id, label);

          // A promo code never grants VIP (Dan, 2026-12-17: "$1 VIP ONLY COVERS
          // EVERYTHING"). A code still carrying a VIP reward is refused and
          // its use given back; nothing is written to the profile.
          if (promoRewardGrantsVip(promo.reward_type)) {
              await undoRedemption('vip reward retired: VIP is only ever bought');
              return res.status(410).json({ success: false, error: VIP_IS_ONLY_BOUGHT_MESSAGE, vipIsOnlyBought: true });
          }

          // Only Diamonds are paid here (sign-up codes are paid by redeem-promo-code.js).
          if (promo.reward_type !== 'diamonds') {
              await undoRedemption('this reward type pays nothing here');
              return res.status(400).json({ success: false, error: PROMO_REWARD_NOT_AVAILABLE_MESSAGE });
          }

          if (promoRewardNeedsPhone(promo.reward_type, promo.reward_value) && !(await phoneIsVerified(getSupabase(), user.id))) {
              await undoRedemption('phone verification required');
              return res.status(403).json(PROMO_PHONE_REFUSAL);
          }

          // BUG #264 FIX: Use atomic RPC instead of read-modify-write
          const { error: diamondErr } = await getSupabase().rpc('add_diamonds_to_balance', {
              p_user_id: user.id,
              p_amount: promo.reward_value,
              p_type: 'promo_code',
              p_description: `Promo code: ${promo.code} - ${promo.description || 'Bonus'}`,
              p_reference_id: `promo_${promo.id}_${user.id}`,
          });

          if (diamondErr) {
              await undoRedemption('diamond credit failed');
              console.warn('[Promo] Diamond RPC failed (released so user can retry):', diamondErr);
              return res.status(500).json({ success: false, error: 'Failed to credit diamonds - please retry' });
          }

          reward.message = `${promo.reward_value} diamonds added to your account!`;

          // What was granted goes on the redemption row the claim created.
          // Once it is there the release refuses, so a paid redemption is
          // never given back.
          await recordRewardApplied(getSupabase(), claim.redemptionId, reward);

          return res.status(200).json({
              success: true,
              reward
          });

      } catch (err) {
          if (sendServiceKeyMissing(res, err)) return;
          console.warn('[Promo] Redemption error:', err);
          return res.status(500).json({ success: false, error: 'Failed to redeem promo code' });
      }

  } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
