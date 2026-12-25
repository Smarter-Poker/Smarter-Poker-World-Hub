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
import { closeForDataDeletion, reportQueuedDataDeletion } from '../../../src/lib/account/dataDeletion.mjs';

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
    let lookupFailed = null;
    try {
      const { data: uid, error: lookupErr } = await supabase.rpc('fn_find_user_by_oauth_provider_id', {
        p_provider: 'facebook',
        p_provider_id: verified.userId,
      });
      if (lookupErr) lookupFailed = lookupErr.message || 'lookup refused';
      else if (typeof uid === 'string' && uid) matchedUserId = uid;
    } catch (err) {
      lookupFailed = err?.message || 'lookup failed';
    }

    // A lookup that failed is not proof that there is no account.
    let status = matchedUserId || lookupFailed ? 'queued' : 'no_account_found';
    const detail = {
      issued_at: verified.issuedAt,
      account_matched: Boolean(matchedUserId),
      ...(lookupFailed ? { closure_deferred: `account_lookup_failed: ${lookupFailed}` } : {}),
    };

    // Written down before anything is closed. Closing cannot be undone, and until
    // 2026-12-25 the record came last, so an account could be erased with
    // nothing left to say who asked. A request that cannot be recorded closes
    // nothing: Meta gets a 503 and sends it again.
    const { error: insertErr } = await supabase.from('meta_compliance_callbacks').insert({
      confirmation_code: confirmationCode,
      callback_type: 'data_deletion',
      fb_user_id: verified.userId,
      matched_user_id: matchedUserId,
      status: matchedUserId ? 'received' : status,
      detail,
      completed_at: status === 'no_account_found' ? new Date().toISOString() : null,
    });
    if (insertErr) {
      console.error('[facebook-data-deletion] persist failed:', insertErr.message);
      return res.status(503).json({ error: 'Unable to record deletion request.' });
    }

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

      const closure = await closeForDataDeletion(supabase, matchedUserId);
      status = closure.status;
      Object.assign(detail, closure.detail);

      const { error: outcomeErr } = await supabase
        .from('meta_compliance_callbacks')
        .update({ status, detail, completed_at: status === 'completed' ? new Date().toISOString() : null })
        .eq('confirmation_code', confirmationCode);
      if (outcomeErr) {
        // The request is on record as received; a person has to finish the line.
        console.error('[facebook-data-deletion] outcome not recorded:', confirmationCode, outcomeErr.message);
        if (status === 'completed') detail.closure_deferred = 'closed_but_outcome_not_recorded';
        status = 'queued';
      }
    }

    // `queued` promises the person that someone finishes it, so someone is told.
    if (status === 'queued') {
      try {
        await reportQueuedDataDeletion({ confirmationCode, detail });
      } catch (alertErr) {
        console.error('[facebook-data-deletion] queued request not alerted:', confirmationCode, alertErr?.message || alertErr);
      }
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
