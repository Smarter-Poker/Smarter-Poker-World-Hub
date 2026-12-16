/**
 * /api/training/academy/certificate-share
 * ===========================================================================
 * POST (signed in): make a share link for the caller's own verified Course 1
 * certificate, printing only the display name they chose (or none).
 * GET ?token= (public): the share page's public view.
 * Logic, token format and privacy rules: src/lib/academy/certificateShare.server.mjs.
 * ===========================================================================
 */

import { getServerUserWithFallback } from '../../../../src/lib/serverAuth';
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';
import { withTiming } from '../../../../src/utils/trainingApiUtils';
import { loadCertificateDetails } from '../../../../src/lib/academy/certificateDetails.server.mjs';
import { createCertificateShareHandler } from '../../../../src/lib/academy/certificateShare.server.mjs';

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    _supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY
    );
  }
  return _supabase;
}

export default function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('Vary', 'Authorization');
  return createCertificateShareHandler({
    supabase: getSupabase(),
    getUser: getServerUserWithFallback,
    loadDetails: loadCertificateDetails,
    rateLimitFn: applyRateLimit,
    readLimit: LIMITS.read,
    writeLimit: LIMITS.write,
    origin: 'https://smarter.poker',
    reportError: reportApiError,
    timing: withTiming,
  })(req, res);
}
