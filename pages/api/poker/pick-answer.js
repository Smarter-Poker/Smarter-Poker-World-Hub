/**
 * POST { venue_id, running }: "Was The Game Running?", from a signed-in player we sent to a room.
 * One answer per player, room and day; a second the same day replaces it. Nothing is read back:
 * live-tables leaves a room out of "Where To Play" when enough players say no (pickAnswers.mjs).
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { serviceRoleKeyOrNull } from '../../../src/lib/server/serviceRoleKey';
import { isoDateInTimeZone } from '../../../src/lib/poker-near-me/pnmToday.mjs';
import { reportApiError } from '../../../src/lib/apiErrorHandler';

export const config = { api: { bodyParser: { sizeLimit: '1kb' } } };

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.write)) return undefined;
  const venue = /^[1-9]\d{0,8}$/.test(String(req.body?.venue_id ?? '')) ? Number(req.body.venue_id) : null;
  if (!venue || typeof req.body.running !== 'boolean') return res.status(400).json({ success: false, error: 'Invalid request' });
  const key = serviceRoleKeyOrNull('poker/pick-answer');
  if (!key) return res.status(503).json({ success: false, error: 'Not Available Right Now' });
  try {
    const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co', key, { auth: { persistSession: false } });
    const { user, error: authError } = await getServerUserWithFallback(req, db);
    if (authError || !user?.id) return res.status(401).json({ success: false, error: 'Please Sign In Again.' });
    const { error } = await db.from('pnm_pick_answers').upsert({
      venue_id: venue, user_id: user.id, answered_on: isoDateInTimeZone(new Date()), was_running: req.body.running, created_at: new Date().toISOString(),
    }, { onConflict: 'venue_id,user_id,answered_on' });
    // A room that is not in the directory: the answer has nowhere to go.
    if (error?.code === '23503') return res.status(404).json({ success: false, error: 'That Room Is Not Listed Any More' });
    if (error) throw error;
    return res.status(200).json({ success: true });
  } catch (error) {
    try { reportApiError(error, req); } catch { /* reporting is best effort */ }
    return res.status(500).json({ success: false, error: 'Not Saved. Please Try Again.' });
  }
}
