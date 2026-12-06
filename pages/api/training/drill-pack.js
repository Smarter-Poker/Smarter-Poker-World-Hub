/**
 * GET / POST /api/training/drill-pack
 * -----------------------------------------------------------------------------
 * Shareable HMAC-SHA256 signed Custom Drill Packs for study groups & coaches.
 *   POST: mints a tamper-evident signed drill-pack token + shareable URL
 *   GET ?pack=<token>: verifies signature and returns decoded drill configuration
 */

import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { withTiming } from '../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import TRAINING_LIBRARY from '../../../src/data/TRAINING_LIBRARY';
import { signDrillPackToken, verifyDrillPackToken } from '../../../src/lib/training/drillPackSigner.mjs';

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
      if (!applyRateLimit(req, res, LIMITS.write)) return;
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
        creatorName: body.creatorName,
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
