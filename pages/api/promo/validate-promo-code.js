// Validate a promo code — used by signup form for real-time checking
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, applyDurableRateLimit, durableCallerKey, verifiedAccountId } from '../../../src/lib/apiRateLimit';
import { PROMO_CODE_CHECK, countedCaller } from '../../../src/lib/requestPace/pacedRouteBudget.mjs';
import { promoCheckLimit, promoGuessingAllowed, countPromoWrongGuess } from '../../../src/lib/promo/promoGuessLimits.mjs';
import { PAID_PROMO_REWARD_TYPES, PROMO_REWARD_NOT_AVAILABLE_MESSAGE } from '../../../src/lib/promo/promoRedemption';
import { reportApiError } from '../../../src/lib/apiErrorHandler';

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('promo/validate-promo-code');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

function refuseGuessing(res, outcome) {
    if (outcome.unreadable) {
        return res.status(503).json({ valid: false, error: 'Request protection is temporarily unavailable' });
    }
    res.setHeader('Retry-After', String(outcome.retryAfter));
    return res.status(429).json({ valid: false, error: 'Too Many Wrong Codes From This Network. Try Again In A Few Minutes.', retryAfter: outcome.retryAfter });
}

export default async function handler(req, res) {
  try {
    if (['POST','PUT','PATCH','DELETE'].includes(req.method)) {
      const caller = countedCaller(req, PROMO_CODE_CHECK, verifiedAccountId(req));
      if (!applyRateLimit(caller.request, res, caller.limit)) return;
    }

      if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

      const { code } = req.body;
      if (!code || typeof code !== 'string') {
          return res.status(400).json({ error: 'Promo code is required' });
      }

      try {
          // Signed out, and the answer says whether a code exists and what it
          // pays: every check is counted per network address in the database
          // BEFORE the lookup (2026-12-20, src/lib/promo/promoGuessLimits.mjs).
          const callerKey = durableCallerKey(req);
          if (!(await applyDurableRateLimit(getSupabase(), res, promoCheckLimit(callerKey)))) return;
          // A locked-out address learns nothing, not even about a real code.
          const guessing = await promoGuessingAllowed(getSupabase(), callerKey);
          if (!guessing.ok) return refuseGuessing(res, guessing);

          const { data, error } = await getSupabase()
              .from('promo_codes')
              .select('id, code, description, reward_type, reward_value, max_uses, times_used, is_active, expires_at')
              .eq('code', code.toUpperCase().trim())
              .maybeSingle();

          if (error) {
              return res.status(503).json({ valid: false, error: 'Promo codes cannot be checked right now' });
          }
          if (!data) {
              // Only a code that does not exist is a guess, and it is answered
              // only once it is counted inside the allowance.
              const counted = await countPromoWrongGuess(getSupabase(), callerKey);
              if (!counted.ok) return refuseGuessing(res, counted);
              return res.status(404).json({ valid: false, error: 'Invalid promo code' });
          }

          // Check if active
          if (!data.is_active) {
              return res.status(400).json({ valid: false, error: 'This promo code is no longer active' });
          }

          // Check expiration
          if (data.expires_at && new Date(data.expires_at) < new Date()) {
              return res.status(400).json({ valid: false, error: 'This promo code has expired' });
          }

          // Check usage limit
          if (data.max_uses !== null && data.times_used >= data.max_uses) {
              return res.status(400).json({ valid: false, error: 'This promo code has reached its usage limit' });
          }

          // Sign-up must not accept a code the redeem route will refuse.
          if (!PAID_PROMO_REWARD_TYPES.includes(data.reward_type)) {
              return res.status(400).json({ valid: false, error: PROMO_REWARD_NOT_AVAILABLE_MESSAGE });
          }

          return res.status(200).json({
              valid: true,
              code: data.code,
              description: data.description,
              type: data.reward_type,
              value: data.reward_value,
          });
      } catch (err) {
          if (sendServiceKeyMissing(res, err)) return;
          console.warn('Validate promo code error:', err);
          return res.status(500).json({ error: 'Server error' });
      }

  } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
