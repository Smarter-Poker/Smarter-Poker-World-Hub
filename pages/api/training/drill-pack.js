/**
 * GET / POST /api/training/drill-pack
 * -----------------------------------------------------------------------------
 * Shareable HMAC-SHA256 signed Custom Drill Packs for study groups & coaches.
 *   POST: mints a tamper-evident signed drill-pack token + shareable URL
 *   GET ?pack=<token>: verifies signature and returns decoded drill configuration
 */

import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { withTiming, withTrainingQueryTimeout } from '../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import TRAINING_LIBRARY from '../../../src/data/TRAINING_LIBRARY';
import { signDrillPackToken, verifyDrillPackToken } from '../../../src/lib/training/drillPackSigner.mjs';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { callerSupabase } from '../../../src/lib/server/callerSupabase';

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) return null;
    _supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  }
  return _supabase;
}

// The pack names who made it. That name comes from the signed-in creator's
// own profile, never from the request body: a signed share link that says
// "made by <anyone>" for any anonymous caller was content spoofing under our
// signature (security review WH-D7, 2026-12-10).
async function creatorNameFor(supabase, userId) {
  try {
    const { data } = await withTrainingQueryTimeout(
      supabase
        .from('profiles')
        .select('display_name, username')
        .eq('id', userId)
        .maybeSingle(),
      4_000,
      'TRAINING_DRILL_PACK_TIMEOUT',
    );
    const name = String(data?.display_name || data?.username || '').trim();
    return name || 'Smarter.Poker Player';
  } catch (_profileError) {
    return 'Smarter.Poker Player';
  }
}

const VALID_GAME_IDS = new Set(
  (Array.isArray(TRAINING_LIBRARY) ? TRAINING_LIBRARY : [])
    .map((g) => g?.id)
    .filter((id) => typeof id === 'string' && id.length > 0),
);
const RAW_TOKEN_RE = /^[A-Za-z0-9_.-]{16,1024}$/;

export default async function handler(req, res) {
  try {
    withTiming(res);

    if (req.method === 'GET') {
      if (!applyRateLimit(req, res, LIMITS.read)) return;
      const rawToken = typeof req.query.pack === 'string' ? req.query.pack.trim() : '';
      if (!rawToken || !RAW_TOKEN_RE.test(rawToken)) {
        res.setHeader('Cache-Control', 'no-store');
        return res.status(400).json({ success: false, error: 'Missing or malformed pack token' });
      }
      const verified = verifyDrillPackToken(rawToken);
      if (!verified.ok) {
        res.setHeader('Cache-Control', 'no-store');
        return res.status(400).json({ success: false, error: `Invalid drill pack (${verified.reason})` });
      }
      if (typeof res.removeHeader === 'function') res.removeHeader('Vary');
      res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
      return res.status(200).json({
        success: true,
        pack: verified.pack,
        arenaHref: `/hub/training/arena/${encodeURIComponent(verified.pack.gameId)}?pack=${encodeURIComponent(rawToken)}`,
      });
    }

    if (req.method === 'POST') {
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('Vary', 'Authorization');
      if (!applyRateLimit(req, res, LIMITS.write)) return;
      const supabase = getSupabase();
      if (!supabase) {
        return res.status(503).json({ success: false, error: 'Drill packs are unavailable right now' });
      }
      const { user, error: authError } = await getServerUserWithFallback(req, supabase);
      if (authError || !user?.id) {
        return res.status(401).json({ success: false, error: 'Sign in to create a drill pack' });
      }
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const gameId = typeof body.gameId === 'string' ? body.gameId.trim() : 'cash-002';
      if (VALID_GAME_IDS.size > 0 && !VALID_GAME_IDS.has(gameId)) {
        return res.status(400).json({ success: false, error: `Unknown training gameId: ${gameId}` });
      }
      const token = signDrillPackToken({
        title: body.title,
        gameId,
        street: body.street,
        position: body.position,
        stackDepth: body.stackDepth,
        handCount: body.handCount,
        mode: body.mode,
        variant: body.variant,
        format: body.format,
        // [2026-12-11, security wave 2] The creator's own name is read with the
        // creator's token: profiles_select lets authenticated read rows and the
        // column grants include display_name and username (pg_policies and
        // column_privileges, 2026-12-11). The service role only checks the token.
        creatorName: await creatorNameFor(callerSupabase(req), user.id),
      });
      const verified = verifyDrillPackToken(token);
      if (!verified.ok) {
        return res.status(500).json({ success: false, error: 'Failed to verify minted drill pack' });
      }
      const arenaHref = `/hub/training/arena/${encodeURIComponent(verified.pack.gameId)}?pack=${encodeURIComponent(token)}`;
      return res.status(200).json({
        success: true,
        token,
        pack: verified.pack,
        arenaHref,
        shareUrl: `https://smarter.poker${arenaHref}`,
      });
    }

    res.setHeader('Allow', 'GET, POST');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  } catch (err) {
    reportApiError(err, req);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
