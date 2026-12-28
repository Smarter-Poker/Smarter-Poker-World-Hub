import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
/**
 * POST /api/club-arena/delete-club - RETIRED 2026-12-28 (issue 1607).
 *
 * A club is retired, never deleted. The database refuses to delete a real club
 * (fn_guard_club_lifecycle_write, CLUB_RECORD_RETAINED), but this route first
 * deleted the members, the agents and the club's money and audit records, one
 * statement at a time with the errors swallowed, and only then met the refusal.
 * Nothing it had removed came back. No screen called it.
 *
 * The supported action is Retire Club in Club Settings, which calls
 * fn_retire_settled_club. That keeps every record.
 *
 * The caller is still identified, so a stranger learns nothing. The client below
 * is used for that and nothing else.
 *
 * freeze-exempt: this route is retired and moves nothing.
 *
 * Do NOT reinstate.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';

export default async function handler(req, res) {
  res.setHeader('Allow', 'POST');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'POST only' });
  if (!req.headers.authorization) return res.status(401).json({ success: false, error: 'No auth token' });

  try {
    const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
    const { user, error } = await getServerUserWithFallback(req, db);
    if (error || !user) return res.status(401).json({ success: false, error: 'Invalid token' });
  } catch (err) {
    console.warn('[delete-club] sign-in could not be checked:', err?.message || err);
    return res.status(503).json({ success: false, error: 'Your Sign-In Could Not Be Checked. Nothing Was Changed.' });
  }

  return res.status(410).json({
    success: false,
    error: 'Clubs Are Retired, Not Deleted. Use Retire Club In Club Settings. Nothing Was Changed.',
    code: 'gone',
  });
}
