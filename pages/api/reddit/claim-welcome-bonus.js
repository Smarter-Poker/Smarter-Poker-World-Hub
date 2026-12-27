/**
 * POST /api/reddit/claim-welcome-bonus
 *
 * Reddit-only welcome bonus claim route for users who signed up via Google or
 * Facebook OAuth from /start/signup. Authenticated by Bearer JWT; strictly
 * requires first-touch landing_path /start and utm_source=reddit.
 */

import { createClient as createSupabaseJsClient } from '@supabase/supabase-js';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import antiAbuse from '../../../src/lib/antiAbuse.js';
import { resolveAnonKey, SUPABASE_URL_FALLBACK } from '../../../src/lib/supabaseKeys.js';
import { grantRedditStartWelcomeBonus } from '../../../src/lib/redditStart/welcomeBonus.mjs';

const { extractClientIP } = antiAbuse;

let _supabaseAdmin = null;
function getSupabaseAdmin() {
  if (!_supabaseAdmin) _supabaseAdmin = createClient();
  return _supabaseAdmin;
}

function createUserScopedClient(accessToken) {
  const url = String(
    process.env.NEXT_PUBLIC_SUPABASE_URL
      || process.env.SUPABASE_URL
      || SUPABASE_URL_FALLBACK,
  ).trim();
  const anonKey = resolveAnonKey(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY).key;
  return createSupabaseJsClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Allow', 'POST');

  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.write)) return undefined;

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return res.status(500).json({ ok: false, error: 'Server Configuration Error' });
  }

  try {
    const supabaseAdmin = getSupabaseAdmin();
    const { user, error: authErr } = await getServerUserWithFallback(req, supabaseAdmin);
    if (authErr || !user?.id) {
      return res.status(401).json({ ok: false, error: 'Authentication Required' });
    }

    const authHeader = String(req.headers.authorization || '');
    const accessToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const meta = user.user_metadata && typeof user.user_metadata === 'object' ? user.user_metadata : {};
    const firstTouch = {
      ...(body.firstTouch && typeof body.firstTouch === 'object' ? body.firstTouch : {}),
      ...(meta.acquisition_utm_source ? { acquisition_utm_source: meta.acquisition_utm_source } : {}),
      ...(meta.acquisition_utm_medium ? { acquisition_utm_medium: meta.acquisition_utm_medium } : {}),
      ...(meta.acquisition_utm_campaign ? { acquisition_utm_campaign: meta.acquisition_utm_campaign } : {}),
      ...(meta.acquisition_utm_content ? { acquisition_utm_content: meta.acquisition_utm_content } : {}),
      ...(meta.acquisition_rdt_cid ? { acquisition_rdt_cid: meta.acquisition_rdt_cid } : {}),
      ...(meta.acquisition_landing_path ? { acquisition_landing_path: meta.acquisition_landing_path } : {}),
    };
    const deviceFingerprint = typeof body.deviceFingerprint === 'string'
      ? body.deviceFingerprint.trim().slice(0, 256)
      : '';

    const bonus = await grantRedditStartWelcomeBonus(supabaseAdmin, {
      userId: user.id,
      email: user.email || '',
      accessToken,
      firstTouch,
      query: body.query && typeof body.query === 'object' ? body.query : {},
      clientIp: extractClientIP(req),
      deviceFingerprint,
      userSupabaseFactory: createUserScopedClient,
    });
    // Paid here, so the welcome cards must not offer the same 500 Diamonds again.
    // The email form of this page writes the same mark (emailSignupMetadata).
    if (bonus?.granted && !meta.phone_prompt_dismissed_at) {
      const { error: markError } = await supabaseAdmin.auth.admin.updateUserById(user.id, {
        user_metadata: { phone_prompt_dismissed_at: new Date().toISOString() },
      });
      if (markError) console.warn('[RedditBonus] Welcome Mark Not Saved:', markError.message);
    }
    await import('../../../src/lib/push/fastClubJoin.mjs')
        .then(({ afterJoin }) => afterJoin(supabaseAdmin, user.id))
        .catch(() => console.warn('[JoinPush] Dispatch deferred'));


    return res.status(200).json({ ok: true, bonus });
  } catch (err) {
    try {
      reportApiError(err, req);
    } catch (_e) {
      /* noop */
    }
    if (!res.headersSent) {
      return res.status(500).json({ ok: false, error: 'Could Not Claim Welcome Bonus.' });
    }
    return undefined;
  }
}
