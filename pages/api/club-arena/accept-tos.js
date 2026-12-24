import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
const { applyRateLimit } = require('../../../src/lib/poker-engine/RateLimiter');

// The database independently checks its current revision, so a stale server
// cannot acknowledge an older document after a newer revision is installed.
// Two revisions are taken: the one the published Club Arena client sends and
// the one before it, so a tab loaded before a terms change is not locked out
// while either side is published. Anything older is told to refresh.
const TERMS_REVISION = '2026-12-24-8dec828dc0465029';
const PREVIOUS_TERMS_REVISION = '2026-12-23-18f2aacce0a36ac0';
const ACCEPTED_TERMS_REVISIONS = new Set([
  TERMS_REVISION,
  PREVIOUS_TERMS_REVISION,
]);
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

/** POST { termsRevision }. Acceptance is idempotent in the original DB RPC. */
export default async function handler(req, res) {
  try {
    if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'POST only' });
    if (!applyRateLimit(req, res, 'club-arena/accept-tos')) return;
    if (typeof req.headers.authorization !== 'string' || !/^Bearer\s+\S+$/i.test(req.headers.authorization)) {
      return res.status(401).json({ success: false, error: 'Not authenticated' });
    }
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body) || typeof req.body.termsRevision !== 'string') {
      return res.status(400).json({ success: false, error: 'Refresh Club Arena to accept the current terms', refreshRequired: true });
    }
    const requestedRevision = req.body.termsRevision;
    if (!ACCEPTED_TERMS_REVISIONS.has(requestedRevision)) {
      return res.status(409).json({ success: false, error: 'Terms have changed. Refresh Club Arena before accepting', refreshRequired: true });
    }

    const supabase = getSupabase();
    const { user, error, status } = await getServerUserWithFallback(req, supabase);
    if (error || !user?.id) {
      return res.status(status === 503 ? 503 : 401).json({ success: false, error: status === 503 ? 'Authentication unavailable' : 'Invalid token' });
    }
    // No process-local response cache can bypass current auth/revision checks.
    // The row-locked RPC binds this authenticated user and returns stored data.
    const { data, error: acceptanceError } = await supabase.rpc('fn_ca_accept_terms_revision', {
      p_user_id: user.id,
      p_terms_revision: requestedRevision,
    });
    if (acceptanceError?.code === '22023') {
      return res.status(409).json({ success: false, error: 'Terms have changed. Refresh Club Arena before accepting', refreshRequired: true });
    }
    if (acceptanceError?.code === 'P0002') {
      return res.status(409).json({ success: false, error: 'Your profile is unavailable for terms acceptance' });
    }
    if (acceptanceError || !data || typeof data !== 'object' || Array.isArray(data)
        || data.termsRevision !== requestedRevision || typeof data.acceptedAt !== 'string'
        || !Number.isFinite(Date.parse(data.acceptedAt))) {
      return res.status(503).json({ success: false, error: 'Terms acceptance could not be verified' });
    }
    return res.status(200).json({ success: true, termsRevision: data.termsRevision, acceptedAt: data.acceptedAt });
  } catch (error) {
    try { reportApiError(error, req); } catch (_reportError) { /* reporting cannot acknowledge acceptance */ }
    if (!res.headersSent) return res.status(503).json({ success: false, error: 'Terms acceptance could not be verified' });
  }
}
