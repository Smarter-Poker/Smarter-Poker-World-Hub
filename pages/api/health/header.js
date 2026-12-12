// Health Check Endpoint: Header Stats
// Ping this from uptime monitors to alert when header is broken
// GET /api/health/header

import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { reportApiError } from '../../../src/lib/apiErrorHandler';

// NOTE: Removed edge runtime — this handler uses Node.js Pages Router API (req.query/res.status/etc)
// and cannot run on Vercel Edge Runtime. Keep as Node.js runtime.

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('health/header');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

// Known test user with profile data (Danny Bek)
const TEST_USER_ID = '3bb71bfe-f723-427c-aac7-a853ba04a014';

export default async function handler(req, res) {
  try {
      const startTime = Date.now();

      // Allow GET for easy monitoring
      if (req.method !== 'GET' && req.method !== 'HEAD') {
          return res.status(405).json({ status: 'error', message: 'Method not allowed' });
      }

      if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
          return res.status(500).json({
              status: 'error',
              message: 'Service key not configured',
              latency_ms: Date.now() - startTime
          });
      }

      try {
          // Test profile fetch with known user
          const { data: profile, error } = await getSupabase()
              .from('profiles')
              .select('id, diamonds')
              .eq('id', TEST_USER_ID)
              .maybeSingle();

          const latency = Date.now() - startTime;

          if (error) {
              console.warn('[health/header] Database error:', error);
              return res.status(500).json({
                  status: 'error',
                  message: 'Database query failed',
                  latency_ms: latency
              });
          }

          if (!profile) {
              return res.status(500).json({
                  status: 'error',
                  message: 'Test user profile not found',
                  latency_ms: latency
              });
          }

          // Health check passed. Only whether the balance column could be
          // read is reported - never the balance itself, since this endpoint
          // is anonymous and the balance belongs to a real account.
          return res.status(200).json({
              status: 'ok',
              message: 'Header stats API is healthy',
              latency_ms: latency,
              test_data: {
                  diamonds_readable: profile.diamonds !== undefined
              }
          });

      } catch (e) {
          if (sendServiceKeyMissing(res, e)) return;
          console.warn('[health/header] Exception:', e);
          return res.status(500).json({
              status: 'error',
              message: 'Header health check failed',
              latency_ms: Date.now() - startTime
          });
      }

  } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
