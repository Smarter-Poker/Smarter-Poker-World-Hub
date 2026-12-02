/**
 * GET / POST /api/training/drill-pack
 * -----------------------------------------------------------------------------
 * Shareable HMAC-SHA256 signed Custom Drill Packs for study groups & coaches.
 *   POST: mints a tamper-evident signed drill-pack token + shareable URL
 *   GET ?pack=<token>: verifies signature and returns decoded drill configuration
 */

import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { sanitizeParam } from '../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { signDrillPackToken, verifyDrillPackToken } from '../../../src/lib/training/drillPackSigner.mjs';

export default async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      if (!applyRateLimit(req, res, LIMITS.read)) return;
      const token = sanitizeParam(req.query.pack, 1024);
      if (!token) {
        return res.status(400).json({ success: false, error: 'Missing pack token' });
      }
      const verified = verifyDrillPackToken(token);
      if (!verified.ok) {
        return res.status(400).json({ success: false, error: `Invalid drill pack (${verified.reason})` });
      }
      res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
      return res.status(200).json({
        success: true,
        pack: verified.pack,
        arenaHref: `/hub/training/arena/${encodeURIComponent(verified.pack.gameId)}?pack=${encodeURIComponent(token)}`,
      });
    }

    if (req.method === 'POST') {
      if (!applyRateLimit(req, res, LIMITS.write)) return;
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const token = signDrillPackToken({
        title: body.title,
        gameId: body.gameId,
        street: body.street,
        position: body.position,
        stackDepth: body.stackDepth,
        handCount: body.handCount,
        mode: body.mode,
        creatorName: body.creatorName,
      });
      const verified = verifyDrillPackToken(token);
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
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  } catch (err) {
    reportApiError(err, req);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
