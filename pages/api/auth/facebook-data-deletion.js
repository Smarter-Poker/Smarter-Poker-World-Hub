/**
 * Facebook Data Deletion Request Callback & Status Lookup
 *
 *   POST /api/auth/facebook-data-deletion
 *     Meta sends `signed_request=<sig>.<payload>` (application/x-www-form-urlencoded
 *     or JSON) when a user requests data deletion for App 838993589254717 in
 *     Facebook Settings -> Apps and Websites.
 *     Responds with Meta's required JSON contract:
 *       { url: "https://smarter.poker/data-deletion?code=<confirmation_code>", confirmation_code }
 *
 *   GET /api/auth/facebook-data-deletion?code=<confirmation_code>
 *     Non-PII status check consumed by `pages/data-deletion.js`. Returns only
 *     confirmation_code, status, requested_at, and completed_at (never user_id
 *     or email).
 */
import { randomBytes } from 'node:crypto';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey } from '../../../src/lib/server/serviceRoleKey';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { verifyMetaSignedRequest } from '../../../src/lib/meta/signedRequest.mjs';

const CODE_RE = /^sp-del-[a-f0-9]{16,32}$/i;

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
    const key = requireServiceRoleKey('auth/facebook-data-deletion');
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

  if (req.method === 'GET') {
    if (!applyRateLimit(req, res, LIMITS.read)) return;
    const rawCode = Array.isArray(req.query?.code) ? req.query.code[0] : req.query?.code;
    const code = typeof rawCode === 'string' ? rawCode.trim().toLowerCase() : '';
    if (!CODE_RE.test(code)) {
      return res.status(400).json({ found: false, error: 'Invalid confirmation code format.' });
    }
    try {
      const supabase = getSupabase();
      const { data, error } = await supabase
        .from('meta_compliance_callbacks')
        .select('confirmation_code, status, created_at, completed_at')
        .eq('confirmation_code', code)
        .eq('callback_type', 'data_deletion')
        .maybeSingle();
      if (error) {
        return res.status(503).json({ found: false, error: 'Status lookup temporarily unavailable.' });
      }
      if (!data) {
        return res.status(404).json({ found: false, confirmation_code: code });
      }
      return res.status(200).json({
        found: true,
        confirmation_code: data.confirmation_code,
        status: data.status,
        requested_at: data.created_at,
        completed_at: data.completed_at || null,
      });
    } catch {
      return res.status(503).json({ found: false, error: 'Status lookup temporarily unavailable.' });
    }
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  if (!applyRateLimit(req, res, LIMITS.write)) return;

  const appSecret = String(process.env.FACEBOOK_APP_SECRET || '').trim();
  if (!appSecret) {
    return res.status(503).json({ error: 'Facebook data deletion callback is not configured.' });
  }

  const signedRequest = extractSignedRequest(req);
  const verified = verifyMetaSignedRequest(signedRequest, appSecret);
  if (!verified.ok) {
    return res.status(400).json({ error: 'Invalid signed_request', reason: verified.reason });
  }

  const confirmationCode = `sp-del-${randomBytes(10).toString('hex')}`;
  const statusUrl = `https://smarter.poker/data-deletion?code=${encodeURIComponent(confirmationCode)}`;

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
      /* lookup failure still records the compliance callback for manual fulfillment */
    }

    let status = matchedUserId ? 'queued' : 'no_account_found';
    const detail = {
      issued_at: verified.issuedAt,
      account_matched: Boolean(matchedUserId),
    };

    if (matchedUserId) {
      // Remove any mirrored Facebook OAuth avatars immediately from the avatars bucket
      try {
        const bucket = supabase.storage.from('avatars');
        const { data: files } = await bucket.list(matchedUserId, { limit: 50 });
        const fbFiles = (Array.isArray(files) ? files : [])
          .filter((f) => f && typeof f.name === 'string' && f.name.startsWith('oauth-facebook.'))
          .map((f) => `${matchedUserId}/${f.name}`);
        if (fbFiles.length > 0) {
          await bucket.remove(fbFiles);
          detail.removed_oauth_avatars = fbFiles.length;
        }
      } catch {
        /* non-blocking */
      }

      // Attempt transactional account closure through the authoritative financial-safe RPC.
      // If financial balances/seats/ownership exist, fn_close_account refuses safely and the
      // request remains `queued` for support review while preserving financial integrity.
      try {
        const { data: closeRes, error: closeErr } = await supabase.rpc('fn_close_account', {
          p_user_id: matchedUserId,
          p_reason: `meta_data_deletion:${confirmationCode}`,
        });
        if (!closeErr && closeRes && closeRes.ok !== false && !closeRes.refusal) {
          status = 'completed';
          detail.closure = 'completed_via_fn_close_account';
        } else {
          detail.closure_deferred = closeRes?.refusal || closeErr?.message || 'requires_review';
        }
      } catch (err) {
        detail.closure_deferred = err?.message || 'requires_review';
      }
    }

    const { error: insertErr } = await supabase.from('meta_compliance_callbacks').insert({
      confirmation_code: confirmationCode,
      callback_type: 'data_deletion',
      fb_user_id: verified.userId,
      matched_user_id: matchedUserId,
      status,
      detail,
      completed_at: status === 'completed' || status === 'no_account_found' ? new Date().toISOString() : null,
    });
    if (insertErr) {
      console.error('[facebook-data-deletion] persist failed:', insertErr.message);
      return res.status(503).json({ error: 'Unable to record deletion request.' });
    }

    return res.status(200).json({
      url: statusUrl,
      confirmation_code: confirmationCode,
    });
  } catch (err) {
    console.error('[facebook-data-deletion] unexpected error:', err?.message || err);
    return res.status(500).json({ error: 'Unable to process deletion request.' });
  }
}
