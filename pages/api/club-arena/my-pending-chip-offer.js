import { createClient } from '../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
    const key = requireServiceRoleKey('club-arena/my-pending-chip-offer');
    _supabase = createClient(url, key);
  }
  return _supabase;
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ success: false, error: 'GET only' });
  }
  if (!applyRateLimit(req, res, LIMITS.read)) return;

  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Authorization, Cookie');

  try {
    const supabase = getSupabase();
    const authResult = await getServerUserWithFallback(req, supabase);
    const user = authResult?.user || null;
    if (!user?.id) {
      return res.status(401).json({ success: false, error: 'Authentication required' });
    }

    const { data: rows, error } = await supabase
      .from('club_invite_chip_offers')
      .select('id, amount, invite_code, status')
      .eq('user_id', user.id)
      .eq('status', 'pending')
      .order('created_at', { ascending: false })
      .limit(1);

    if (error) {
      return res.status(500).json({ success: false, error: 'Failed to check chip offers' });
    }

    const offer = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
    if (!offer) {
      return res.status(200).json({ success: true, hasOffer: false });
    }

    const chips = Number(offer.amount || 25);
    const inviteCode = String(offer.invite_code || 'ZG9YGMZ');
    return res.status(200).json({
      success: true,
      hasOffer: true,
      offerId: offer.id,
      chips,
      clubName: 'KINGS CLUB',
      clubCode: 25450,
      clubLobbyUrl: '/hub/club-arena/clubs/a41434bb-8d0c-400a-8f0d-e8b3d65afed4?welcome=chips',
      inviteCode,
      claimUrl: `/i/${encodeURIComponent(inviteCode)}`,
    });
  } catch (err) {
    if (sendServiceKeyMissing(res, err)) return;
    console.error('[my-pending-chip-offer]', err?.message || err);
    return res.status(500).json({ success: false, error: 'Internal error' });
  }
}
