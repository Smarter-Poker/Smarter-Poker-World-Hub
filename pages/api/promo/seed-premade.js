import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
/**
 * Seed Pre-Made Promotions
 * POST /api/promo/seed-premade — Creates the pre-made promo codes
 * Owner/Manager only. Each promo has a configurable code name and max reuses.
 * Only creates promos that don't already exist (idempotent).
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('promo/seed-premade');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

// Only rewards the redeem routes pay (PAID_PROMO_REWARD_TYPES). Twenty-three more
// were listed here until 2026-12-26: free hours, rebuys and doubled earnings that
// nothing ever gave. The words name no condition the redeem route does not check.
const PREMADE_PROMOS = [
    { code: 'WELCOME50', description: 'Welcome Bonus - 50 Diamonds', reward_type: 'signup_bonus', reward_value: 50, max_uses: 500 },
    { code: 'NEWMEMBER', description: 'New Member Bonus - 100 Diamonds', reward_type: 'signup_bonus', reward_value: 100, max_uses: 300 },
];

export default async function handler(req, res) {
  try {
    if (['POST','PUT','PATCH','DELETE'].includes(req.method)) {
      if (!applyRateLimit(req, res, LIMITS.write)) return;
    }

      if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'POST only' });

      // Auth check
      const authHeader = req.headers.authorization;
      if (!authHeader) return res.status(401).json({ success: false, error: 'Unauthorized' });
      const token = authHeader.replace('Bearer ', '');
      const { user: authUser, error: authErr } = await getServerUserWithFallback(req, getSupabase());
    const authData = { user: authUser };
      const user = authData?.user;
      if (authErr || !user) return res.status(401).json({ success: false, error: 'Unauthorized' });

      // Verify user is owner or manager
      const { data: staff } = await getSupabase()
          .from('commander_staff')
          .select('id, role, venue_id')
          .eq('user_id', user.id)
          .in('role', ['owner', 'manager'])
          .eq('is_active', true)
          .limit(1)
          .maybeSingle();

      if (!staff) {
          return res.status(403).json({ success: false, error: 'Only owners and managers can seed promo codes' });
      }

      try {
          // Check existing codes to avoid duplicates
          const { data: existing, error: existingErr } = await getSupabase()
              .from('promo_codes')
              .select('code');
          if (existingErr) throw existingErr;
          const existingCodes = new Set((existing || []).map(c => c.code));

          const toInsert = PREMADE_PROMOS
              .filter(p => !existingCodes.has(p.code))
              .map(p => ({
                  ...p,
                  is_active: false, // Owner must manually activate each one
                  created_at: new Date().toISOString(),
              }));

          if (toInsert.length === 0) {
              return res.status(200).json({ success: true, message: 'All Pre-Made Promotions Already Exist', created: 0 });
          }

          const { data, error } = await getSupabase()
              .from('promo_codes')
              .insert(toInsert)
              .select();

          if (error) throw error;

          return res.status(201).json({
              success: true,
              message: `Created ${data.length} pre-made promotions`,
              created: data.length,
              promos: data.map(p => ({ code: p.code, description: p.description })),
          });
      } catch (err) {
          if (sendServiceKeyMissing(res, err)) return;
          console.warn('Seed promos error:', err);
          return res.status(500).json({ success: false, error: 'Failed to seed promotions' });
      }

  } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
