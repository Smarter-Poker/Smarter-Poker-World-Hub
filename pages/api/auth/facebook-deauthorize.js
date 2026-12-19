/**
 * Facebook Deauthorize Callback
 *
 *   POST /api/auth/facebook-deauthorize
 *     Meta calls this endpoint with `signed_request=<sig>.<payload>` whenever
 *     a user removes Smarter Poker (App ID 838993589254717) in Facebook
 *     Settings -> Apps and Websites.
 *
 *     Verifies HMAC-SHA256 signature with `FACEBOOK_APP_SECRET`, records a
 *     durable compliance audit row in `meta_compliance_callbacks`, and logs out
 *     active sessions for the matched Facebook identity when found.
 */
import { randomBytes } from 'node:crypto';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey } from '../../../src/lib/server/serviceRoleKey';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { verifyMetaSignedRequest } from '../../../src/lib/meta/signedRequest.mjs';

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
    const key = requireServiceRoleKey('auth/facebook-deauthorize');
    _supabase = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }
  return _supabase;
}

function extractSignedRequest(req) {
  if (req.body && typeof req.body === 'object' && typeof req.body.signed_request === 'string') {
    return req.body.signed_request;
  }
  if (typeof req.body === 'string' && req.body.trim()) {
    try {
      const parsedJson = JSON.parse(req.body);
      if (parsedJson && typeof parsedJson.signed_request === 'string') {
        return parsedJson.signed_request;
      }
    } catch {
      const params = new URLSearchParams(req.body);
      const val = params.get('signed_request');
      if (val) return val;
    }
  }
  return '';
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  if (!applyRateLimit(req, res, LIMITS.write)) return;

  const appSecret = String(process.env.FACEBOOK_APP_SECRET || '').trim();
  if (!appSecret) {
    return res.status(503).json({ error: 'Facebook deauthorize callback is not configured.' });
  }

  const verified = verifyMetaSignedRequest(extractSignedRequest(req), appSecret);
  if (!verified.ok) {
    return res.status(400).json({ error: 'Invalid signed_request', reason: verified.reason });
  }

  const confirmationCode = `sp-deauth-${randomBytes(10).toString('hex')}`;

  try {
    const supabase = getSupabase();
    let matchedUserId = null;
    try {
      const { data: uid } = await supabase.rpc('fn_find_user_by_oauth_provider_id', {
        p_provider: 'facebook',
        p_provider_id: verified.userId,
      });
      if (typeof uid === 'string' && uid) matchedUserId = uid;
    } catch {
      /* non-blocking */
    }

    const detail = {
      issued_at: verified.issuedAt,
      account_matched: Boolean(matchedUserId),
    };

    if (matchedUserId && supabase.auth?.admin?.signOut) {
      try {
        await supabase.auth.admin.signOut(matchedUserId, 'global');
        detail.sessions_revoked = true;
      } catch {
        detail.sessions_revoked = false;
      }
    }

    const status = matchedUserId ? 'revoked' : 'no_account_found';
    const { error: insertErr } = await supabase.from('meta_compliance_callbacks').insert({
      confirmation_code: confirmationCode,
      callback_type: 'deauthorize',
      fb_user_id: verified.userId,
      matched_user_id: matchedUserId,
      status,
      detail,
      completed_at: new Date().toISOString(),
    });
    if (insertErr) {
      console.error('[facebook-deauthorize] persist failed:', insertErr.message);
      return res.status(503).json({ error: 'Unable to record deauthorize callback.' });
    }

    return res.status(200).json({ ok: true, confirmation_code: confirmationCode, status });
  } catch (err) {
    console.error('[facebook-deauthorize] unexpected error:', err?.message || err);
    return res.status(500).json({ error: 'Unable to process deauthorize callback.' });
  }
}
