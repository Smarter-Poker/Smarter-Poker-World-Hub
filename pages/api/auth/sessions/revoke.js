import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../../src/lib/server/serviceRoleKey';
import { getServerUserWithFallback } from '../../../../src/lib/serverAuth';
/* ═══════════════════════════════════════════════════════════════════════════
   SESSION REVOKE API - Revoke a Specific Session
   POST /api/auth/sessions/revoke
   ═══════════════════════════════════════════════════════════════════════════ */

import { createClient } from '../../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';
import { callerSupabase } from '../../../../src/lib/server/callerSupabase';

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('auth/sessions/revoke');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

export default async function handler(req, res) {
  if (!applyRateLimit(req, res, LIMITS.write)) return;
  try {
      if (req.method !== 'POST') {
          return res.status(405).json({ error: 'Method not allowed' });
      }

      try {
          const { sessionId } = req.body;

          if (!sessionId) {
              return res.status(400).json({ error: 'Session ID required' });
          }

          // Get authenticated user from session
          const authHeader = req.headers.authorization;
          if (!authHeader) {
              return res.status(401).json({ error: 'Not authenticated' });
          }

          const token = authHeader.replace('Bearer ', '');
          const { user: authUser, error: authErr } = await getServerUserWithFallback(req, getSupabase());
    const authData = { user: authUser };
          const user = authData?.user;

          if (authErr || !user) {
              return res.status(401).json({ error: 'Invalid session' });
          }

          // Delete the session (RLS ensures user can only delete their own)
          const { error: deleteError } = await callerSupabase(req)
              .from('user_sessions')
              .delete()
              .eq('id', sessionId)
              .eq('user_id', user.id); // Double-check ownership

          if (deleteError) {
              console.warn('Error revoking session:', deleteError);
              return res.status(500).json({ error: 'Failed to revoke session' });
          }

          // Honesty: this removes the device from the tracked list only.
          // Supabase does not expose per-device token revocation here, so
          // the other device's tokens remain valid until expiry. Do NOT tell
          // the user their session was "revoked" — that's a false security
          // promise (the exact wording a phished user relies on).
          return res.status(200).json({
              success: true,
              tokensInvalidated: false,
              message: 'Device removed from your session list. Its sign-in remains valid until it expires - change your password to force sign-out everywhere.'
          });

      } catch (error) {
          if (sendServiceKeyMissing(res, error)) return;
          console.warn('Session revoke error:', error);
          return res.status(500).json({ error: 'Internal server error' });
      }

  } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
