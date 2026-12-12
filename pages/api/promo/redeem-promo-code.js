import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
// Redeem a promo code after successful signup
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { claimPromoCode, releasePromoCode, recordRewardApplied, grantVipUntil } from '../../../src/lib/promo/promoRedemption';

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('promo/redeem-promo-code');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

export default async function handler(req, res) {
  try {
      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
          if (!applyRateLimit(req, res, LIMITS.write)) return;
      }

      if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method not allowed' });

      // Require JWT auth — promo codes credit real currency
      const token = req.headers.authorization?.replace('Bearer ', '');
      if (!token) return res.status(401).json({ success: false, error: 'Authentication required' });
      const { user: authUser, error: authErr } = await getServerUserWithFallback(req, getSupabase());
    const authData = { user: authUser };
      /* removed duplicate authUser */
      if (authErr || !authUser) return res.status(401).json({ success: false, error: 'Invalid token' });

      const { code } = req.body;
      const userId = authUser.id; // Always use verified user ID
      if (!code) {
          return res.status(400).json({ success: false, error: 'Code is required' });
      }

      try {
          // 1. Fetch the promo code
          const { data: promo, error: promoError } = await getSupabase()
              .from('promo_codes')
              .select('*')
              .eq('code', code.toUpperCase().trim())
              .maybeSingle();

          if (promoError || !promo) {
              return res.status(404).json({ success: false, error: 'Invalid promo code' });
          }

          // Validate again
          if (!promo.is_active) return res.status(400).json({ success: false, error: 'Code is no longer active' });
          if (promo.expires_at && new Date(promo.expires_at) < new Date()) return res.status(400).json({ success: false, error: 'Code has expired' });
          if (promo.max_uses !== null && promo.times_used >= promo.max_uses) return res.status(400).json({ success: false, error: 'Code usage limit reached' });

          // 2. Check if user already redeemed this code
          const { data: existing } = await getSupabase()
              .from('promo_code_redemptions')
              .select('id')
              .eq('promo_code_id', promo.id)
              .eq('user_id', userId)
              .maybeSingle();

          if (existing) {
              return res.status(400).json({ success: false, error: 'You have already used this promo code' });
          }

          // 2b. Phone verification gate for diamond promo codes
          const needsPhone = (type, value) => ['signup_bonus', 'diamonds'].includes(type) && value >= 500;
          const phoneRefusal = () => res.status(403).json({
              success: false,
              error: 'Phone verification required to redeem diamond promo codes. Please verify your phone number in Settings.',
              requiresPhoneVerification: true,
          });
          let phoneVerified = null;
          const readPhoneVerified = async () => {
              const { data: userProfile } = await getSupabase()
                  .from('profiles')
                  .select('phone_verified')
                  .eq('id', userId)
                  .maybeSingle();
              return userProfile?.phone_verified === true;
          };
          if (needsPhone(promo.reward_type, promo.reward_value)) {
              phoneVerified = await readPhoneVerified();
              if (!phoneVerified) return phoneRefusal();
          }

          // 3. Claim one use, in one transaction. The checks above answer the
          // common cases early (and decide whether the phone gate applies);
          // fn_promo_code_claim is the authority: it locks the code row,
          // refuses an inactive, expired, used-up or already redeemed code,
          // inserts the redemption row and increments times_used, all or
          // nothing (2026-12-10, WH-D4). The account is the verified one.
          const claim = await claimPromoCode(getSupabase(), promo.code, userId);
          if (!claim.ok) {
              switch (claim.reason) {
                  case 'not_found':
                      return res.status(404).json({ success: false, error: 'Invalid promo code' });
                  case 'inactive':
                      return res.status(400).json({ success: false, error: 'Code is no longer active' });
                  case 'expired':
                      return res.status(400).json({ success: false, error: 'Code has expired' });
                  case 'cap_reached':
                      return res.status(400).json({ success: false, error: 'Code usage limit reached' });
                  case 'already_redeemed':
                      return res.status(409).json({ success: false, error: 'You have already used this promo code' });
                  case 'account_required':
                  case 'account_not_found':
                      return res.status(401).json({ success: false, error: 'Invalid token' });
                  default:
                      console.warn('[redeem-promo] claim failed:', claim.error?.message || claim.error);
                      return res.status(503).json({ success: false, error: 'Promo code is busy - please retry' });
              }
          }
          // A reward that cannot be applied gives the claim back (the row and
          // the use, in one transaction), so the player can retry.
          const undoRedemption = (label) => releasePromoCode(getSupabase(), claim.promoCodeId, userId, label);

          // The reward granted is the one the locked row held at the claim. If
          // it was changed after the read above so that it now needs a
          // verified phone, the gate is applied to what will be paid.
          promo.reward_type = claim.rewardType;
          promo.reward_value = claim.rewardValue;
          if (phoneVerified !== true && needsPhone(promo.reward_type, promo.reward_value) && !(await readPhoneVerified())) {
              await undoRedemption('phone verification required');
              return phoneRefusal();
          }

          let bonusApplied = '';

          switch (promo.reward_type) {
              case 'signup_bonus':
              case 'diamonds': {
                  // BUG #262 FIX: Use add_diamonds_to_balance RPC for atomic balance update.
                  const { error: diamondErr } = await getSupabase().rpc('add_diamonds_to_balance', {
                      p_user_id: userId,
                      p_amount: promo.reward_value,
                      p_type: 'promo_code',
                      p_description: `Promo code: ${promo.code} - ${promo.description || 'Bonus diamonds'}`,
                      p_reference_id: `promo_${promo.id}_${userId}`,
                  });

                  if (diamondErr) {
                      // The previous "fallback" was a retry of the SAME RPC, which
                      // is essentially never useful. Roll back the redemption so the
                      // user can retry instead of being permanently locked out.
                      await undoRedemption('diamond credit failed');
                      console.warn('[redeem-promo] Diamond credit RPC failed (released so user can retry):', diamondErr);
                      return res.status(500).json({ success: false, error: 'Failed to credit diamonds - please retry' });
                  }

                  bonusApplied = `${promo.reward_value} diamonds added`;
                  break;
              }

              case 'vip_trial':
              case 'vip_days': {
                  // Grant VIP for X days (reward_value = number of days).
                  // Until 2026-12-10 this wrote "now plus N days" over whatever
                  // was there, which shortened a longer membership and put a
                  // date on a lifetime one. The later date is kept.
                  const trialEnd = new Date();
                  trialEnd.setDate(trialEnd.getDate() + promo.reward_value);
                  const vipGrant = await grantVipUntil(getSupabase(), userId, { until: trialEnd });
                  const vipErr = vipGrant.ok ? null : vipGrant.error;

                  if (vipErr) {
                      await undoRedemption('vip_trial/vip_days update failed');
                      console.warn('[redeem-promo] vip_days update failed (released so user can retry):', vipErr);
                      return res.status(500).json({ success: false, error: 'Failed to activate VIP - please retry' });
                  }

                  bonusApplied = `${promo.reward_value}-day VIP trial activated`;
                  break;
              }

              case 'lifetime_commander_club_vip': {
                  // Grant lifetime VIP status
                  const { error: lifeErr } = await getSupabase()
                      .from('profiles')
                      .update({
                          is_vip: true,
                          vip_expires_at: null, // null = no expiration = lifetime
                      })
                      .eq('id', userId);

                  if (lifeErr) {
                      await undoRedemption('lifetime_commander_club_vip update failed');
                      console.warn('[redeem-promo] lifetime VIP update failed (released so user can retry):', lifeErr);
                      return res.status(500).json({ success: false, error: 'Failed to activate lifetime VIP - please retry' });
                  }

                  bonusApplied = 'Lifetime VIP Card + Club Commander Club Level activated';
                  break;
              }

              case 'lifetime_commander_charity': {
                  bonusApplied = 'Lifetime Club Commander Charity Games pass activated';
                  break;
              }

              default:
                  bonusApplied = `Promo code ${promo.code} applied`;
          }

          // 4. What was granted goes on the redemption row the claim created.
          // Once it is there the release refuses, so a paid redemption is
          // never given back.
          await recordRewardApplied(getSupabase(), claim.redemptionId, {
              type: promo.reward_type,
              value: promo.reward_value,
              code: claim.code,
              description: claim.description,
              message: bonusApplied,
          });

          return res.status(200).json({
              success: true,
              message: bonusApplied,
              type: promo.reward_type,
              value: promo.reward_value,
          });
      } catch (err) {
          if (sendServiceKeyMissing(res, err)) return;
          console.warn('Redeem promo code error:', err);
          return res.status(500).json({ success: false, error: 'Server error' });
      }

  } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
