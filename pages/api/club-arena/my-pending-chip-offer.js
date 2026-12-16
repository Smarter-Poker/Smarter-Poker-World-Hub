import { createClient } from '../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY not configured');
    _supabase = createClient(url, key);
  }
  return _supabase;
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ success: false, error: 'GET only' });
  }

  try {
    const authResult = await getServerUserWithFallback(req);
    const user = authResult?.user || null;
    if (!user?.id) {
      return res.status(401).json({ success: false, error: 'Authentication required' });
    }

    const supabase = getSupabase();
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
      inviteCode,
      claimUrl: `/i/${encodeURIComponent(inviteCode)}`,
    });
  } catch (err) {
    console.error('[my-pending-chip-offer]', err?.message || err);
    return res.status(500).json({ success: false, error: 'Internal error' });
  }
}
