/**
 * /api/poker/room-confirmation: "Was This Right?" after a check-in.
 *
 * GET  ?venue_id=1823        when a player last said the listing was right.
 * POST { venue_id, right }   one answer per signed-in player, room and day. Only a player
 *                            who checked in at the room in the last day may answer.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { serviceRoleKeyOrNull } from '../../../src/lib/server/serviceRoleKey';
import { isoDateInTimeZone } from '../../../src/lib/poker-near-me/pnmToday.mjs';
import { reportApiError } from '../../../src/lib/apiErrorHandler';

export const config = { api: { bodyParser: { sizeLimit: '1kb' } } };
const DAY = 24 * 60 * 60 * 1000;

let client = null;
function serviceClient() {
  const key = client ? null : serviceRoleKeyOrNull('poker/room-confirmation');
  if (key) client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co', key, { auth: { persistSession: false } });
  return client;
}

export default async function handler(req, res) {
  if (!['GET', 'POST'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, req.method === 'GET' ? LIMITS.read : LIMITS.write)) return undefined;
  res.setHeader('Cache-Control', 'private, no-store');
  const raw = req.method === 'GET' ? req.query.venue_id : req.body?.venue_id;
  const venue = /^[1-9]\d{0,8}$/.test(String(raw ?? '')) ? Number(raw) : null;
  if (!venue || (req.method === 'POST' && typeof req.body.right !== 'boolean')) return res.status(400).json({ success: false, error: 'Invalid request' });
  const db = serviceClient();
  if (!db) return res.status(503).json({ success: false, error: 'Not Available Right Now' });
  try {
    if (req.method === 'GET') {
      const { data, error } = await db.from('pnm_room_confirmations').select('created_at').eq('venue_id', venue).eq('is_right', true)
        .order('created_at', { ascending: false }).limit(1);
      if (error) throw error;
      res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300');
      return res.status(200).json({ success: true, confirmed_at: data?.[0]?.created_at || null });
    }
    const { user, error: authError } = await getServerUserWithFallback(req, db);
    if (authError || !user?.id) return res.status(401).json({ success: false, error: 'Please Sign In Again.' });
    const visit = await db.from('venue_checkins').select('id').eq('venue_id', venue).eq('user_id', user.id)
      .gte('created_at', new Date(Date.now() - DAY).toISOString()).limit(1);
    if (visit.error) throw visit.error;
    if (!visit.data?.length) return res.status(403).json({ success: false, error: 'Check In At The Room First.' });
    const { error } = await db.from('pnm_room_confirmations').upsert({
      venue_id: venue, user_id: user.id, answered_on: isoDateInTimeZone(new Date()), is_right: req.body.right, created_at: new Date().toISOString(),
    }, { onConflict: 'venue_id,user_id,answered_on' });
    if (error) throw error;
    return res.status(200).json({ success: true, right: req.body.right });
  } catch (error) {
    try { reportApiError(error, req); } catch { /* reporting is best effort */ }
    return res.status(500).json({ success: false, error: 'Not Saved. Please Try Again.' });
  }
}
