/**
 * Admin Poker Near Me Directory Hygiene & Duplicate/Closure Detector API
 * GET /api/admin/directory-hygiene
 *
 * Read-only audit for platform admins (is_admin=true OR admin/superadmin/god role).
 * Flags coordinate collisions (< 0.15 mi), stale schedules (> 30d), broken URLs,
 * and missing operating hours/phone/games/stakes across listed poker venues.
 */
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { fetchAllRows } from '../../../src/lib/poker-near-me/dailyTournamentData.mjs';
import { applyListedRoomFilter } from '../../../src/lib/poker-near-me/listedRooms.mjs';
import { analyzeDirectoryHygiene } from '../../../src/lib/poker-near-me/directoryHygiene.mjs';

const ADMIN_ROLES = new Set(['admin', 'superadmin', 'god']);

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

async function requirePlatformAdmin(req, res, supabase) {
  const authResult = await getServerUserWithFallback(req, supabase);
  if (authResult?.unavailable) {
    res.status(503).json({ success: false, error: 'Authentication service temporarily unavailable' });
    return null;
  }
  const user = authResult?.user;
  if (!user) {
    res.status(401).json({ success: false, error: 'Authentication required' });
    return null;
  }
  const { data: profile, error } = await supabase
    .from('profiles')
    .select('role, is_admin')
    .eq('id', user.id)
    .maybeSingle();
  const isRoleAdmin = profile?.role && ADMIN_ROLES.has(String(profile.role).toLowerCase());
  if (error || !profile || (!profile.is_admin && !isRoleAdmin)) {
    res.status(403).json({ success: false, error: 'Platform admin privileges required' });
    return null;
  }
  return user;
}

async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET') {
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.read)) return;

  try {
    const supabase = getSupabase();
    const admin = await requirePlatformAdmin(req, res, supabase);
    if (!admin) return;

    const { rows, error } = await fetchAllRows(() =>
      applyListedRoomFilter(
        supabase
          .from('poker_venues')
          .select('id, slug, name, city, state, phone, website, logo_url, scrape_status, hours, hours_weekday, hours_weekend, games_offered, stakes_cash, latitude, longitude, schedule_last_scraped_at, last_scraped')
          .order('id', { ascending: true }),
      ),
    );
    if (error) throw error;

    const report = analyzeDirectoryHygiene(rows || []);
    return res.status(200).json({
      success: true,
      generated_at: new Date().toISOString(),
      ...report,
    });
  } catch (err) {
    try { reportApiError(err, req); } catch (_) { /* ignore */ }
    console.warn('[admin/directory-hygiene] Error:', err?.message || err);
    return res.status(500).json({ success: false, error: 'Unable to compute directory hygiene report' });
  }
}

export default withAdminSecondFactor(handler);
